import {
  type AsyncComponentInternalOptions,
  type GenericComponent,
  type GenericComponentInstance,
  type KeepAliveProps,
  MoveType,
  type SchedulerJob,
  SchedulerJobFlags,
  type SuspenseBoundary,
  type VNode,
  currentInstance,
  devtoolsComponentAdded,
  getComponentName,
  invalidateMount,
  isAsyncWrapper,
  isVNode,
  matches,
  onBeforeUnmount,
  onMounted,
  queuePostRenderEffect,
  resetShapeFlag,
  warn,
} from '@vue/runtime-dom'
import { EffectFlags, EffectScope, ReactiveEffect } from '@vue/reactivity'
import { ShapeFlags, invokeArrayFns, isArray, isFunction } from '@vue/shared'
import { type Block, findBlockBoundary, move, remove } from '../block'
import {
  type VaporComponent,
  type VaporComponentInstance,
  invokeComponentVNodeHook,
  isVaporComponent,
} from '../component'
import {
  type DefineVaporComponent,
  defineVaporComponent,
} from '../apiDefineComponent'
import { createElement } from '../dom/node'
import { flushPendingSetRef, unsetRef } from '../refCleanup'
import {
  type DynamicFragment,
  type RenderContextFragment,
  type VaporFragment,
  getFragmentKey,
  isDynamicFragment,
  isFragment,
  isInteropFragment,
  isSlotOutletFragment,
} from '../fragment'
import { isInteropEnabled } from '../vdomInteropState'
import { isHydrating } from '../dom/hydrationState'
import { isTeleportEnabled, isTeleportFragment } from '../teleport'
import { type VaporKeepAliveContext, withKeepAliveEnabled } from '../keepAlive'

export interface KeepAliveInstance extends VaporComponentInstance {
  ctx: VaporKeepAliveContext & {
    clearCurrent?: (block: CacheRoot) => void
    activate: (
      instance: VaporComponentInstance,
      parentNode: ParentNode,
      anchor?: Node | null,
      parentSuspense?: SuspenseBoundary | null,
    ) => void
    deactivate: (
      instance: VaporComponentInstance,
      parentSuspense?: SuspenseBoundary | null,
    ) => void
    getCachedComponent: (
      comp: VaporComponent | VNode['type'] | VNode,
      key?: any,
    ) => CacheRoot | undefined
  }
}

type CacheKey = any
// a vapor component, or the fragment of a vdom component
type CacheRoot = VaporComponentInstance | VaporFragment
// A cache root and the branch key it sits in.
type CacheRootEntry = [root: CacheRoot, branchKey: any]

const NOT_ON_CHAIN = {}

const VaporKeepAliveImpl = defineVaporComponent({
  name: 'VaporKeepAlive',
  __isKeepAlive: true,
  props: {
    include: [String, RegExp, Array],
    exclude: [String, RegExp, Array],
    max: [String, Number],
  },
  setup(props: KeepAliveProps, { slots, expose }) {
    // for e2e test
    if (__E2E_TEST__) {
      expose({ getStorageContainer: () => storageContainer })
    }

    if (!slots.default) {
      return undefined
    }

    const keepAliveInstance = currentInstance! as KeepAliveInstance
    const cache = new Map<CacheKey, CacheRoot>()
    const keys = new Set<CacheKey>()
    const storageContainer = createElement('div')
    const keptAliveScopes = new Map<any, EffectScope>()

    let current: CacheRoot | undefined
    let currentBranchKey: any
    // the outgoing branch's deferred removal, while the incoming one renders
    let removeOutgoing: (() => void) | undefined

    if (__DEV__ || __FEATURE_PROD_DEVTOOLS__) {
      ;(keepAliveInstance as any).__v_cache = cache
      ;(keepAliveInstance as any).__v_keptAliveScopes = keptAliveScopes
    }

    const addCacheKey = (key: CacheKey): void => {
      const { max } = props
      keys.add(key)
      if (max && keys.size > parseInt(max as string, 10)) {
        pruneCacheEntry(keys.values().next().value!)
      }
    }

    // Walks from KeepAlive's root block down to `target` along the cache-root
    // chain, collecting the innermost enclosing branch key. Content below an
    // element, a v-for or another component is never cached (vdom caches a
    // component or Suspense root vnode only). Returns `NOT_ON_CHAIN` if
    // `target` is not on the chain.
    const resolveChainKey = (target: Block): any => {
      let node: Block | undefined = keepAliveInstance.block
      let branchKey: any
      while (node && node !== target) {
        if (!isFragment(node)) return NOT_ON_CHAIN
        branchKey = getFragmentKey(node) ?? branchKey
        node = rootChainChild(node)
      }
      return node === target ? branchKey : NOT_ON_CHAIN
    }

    const cacheBlock = (target?: Block) => {
      const entry = resolveCacheRoot(keepAliveInstance.block!)
      if (target && (!entry || entry[0] !== target)) {
        // Offscreen async component resolved: prune if it no longer matches.
        for (const [key, cached] of cache) {
          if (cached === target) {
            if (!shouldCache(target as CacheRoot, props)) {
              // Re-check identity: a user RegExp filter may have mutated cache.
              if (cache.get(key) === target) pruneCacheEntry(key)
            }
            break
          }
        }
        return
      }
      if (!entry) return
      const root = entry[0]
      const cacheKey = cacheKeyOf(entry)
      if (!shouldCache(root, props)) {
        if (cache.get(cacheKey) === root) {
          pruneCacheEntry(cacheKey)
        } else {
          unsetShapeFlag(root)
        }
        return
      }

      // Read after shouldCache: a filter is user code and may change the cache.
      const previous = cache.get(cacheKey)
      const cached = previous === root
      if (previous && !cached) {
        pruneCacheEntry(cacheKey)
      }
      setShapeFlag(root, cached)
      if (!cached) {
        addCacheKey(cacheKey)
      } else {
        keys.delete(cacheKey)
        keys.add(cacheKey)
      }
      cache.set(cacheKey, root)
      current = root
    }

    // Marks the cache root below `block` to be kept alive and returns its
    // cache key, or false when there is none to keep.
    const processShapeFlag = (
      block: Block,
      requireKeptAlive = false,
      branchKey: any = currentBranchKey,
    ): CacheKey | false => {
      const entry = resolveCacheRoot(block, branchKey)
      if (
        !entry ||
        (requireKeptAlive && !isKeptAlive(entry[0])) ||
        !shouldCache(entry[0], props)
      ) {
        return false
      }

      const root = entry[0]
      const cacheKey = cacheKeyOf(entry)
      // Hydration mounts the root before the KeepAlive marks it, so its
      // activated hooks are queued here instead of by the mount.
      const hydrated =
        isHydrating && !isKeptAlive(root)
          ? getInstanceFromCache(root)
          : undefined
      setShapeFlag(root, cache.get(cacheKey) === root)
      if (hydrated && hydrated.isMounted && hydrated.a) {
        queuePostRenderEffect(hydrated.a, undefined, hydrated.suspense)
      }
      return cacheKey
    }

    const pruneCache = (filter: (name: string) => boolean) => {
      cache.forEach((cached, key) => {
        const instance = getInstanceFromCache(cached)
        if (!instance) return
        const name = getComponentName(
          isAsyncWrapper(instance)
            ? (instance.type as any).__asyncResolved || {}
            : instance.type,
        )
        if (name && !filter(name)) {
          pruneCacheEntry(key)
        }
      })
    }

    const stopScope = (key: CacheKey): void => {
      const scope = keptAliveScopes.get(key)
      if (scope) {
        keptAliveScopes.delete(key)
        scope.stop()
      }
    }

    const unmountCached = (cached: CacheRoot): void => {
      unsetShapeFlag(cached)
      // It may still be leaving in its live parent, not yet in storageContainer.
      const parentNode = findBlockBoundary(cached).parentNode
      remove(cached, (parentNode as ParentNode | null) || undefined)
    }

    const pruneCacheEntry = (key: CacheKey) => {
      const cached = cache.get(key)

      // don't unmount if the instance is the current one
      if (cached && cached !== current) {
        unmountCached(cached)
      } else if (current) {
        unsetShapeFlag(current)
      }
      cache.delete(key)
      keys.delete(key)
      stopScope(key)
    }

    // Prune cache post-render on include/exclude prop changes without pulling
    // in `watch` (and reactive/collection handlers) into pure Vapor bundles.
    const pruneJob: SchedulerJob = () => {
      if (propsEffect.active && propsEffect.dirty) {
        propsEffect.run()
        const { include, exclude } = props
        include && pruneCache(name => matches(include, name))
        exclude && pruneCache(name => !matches(exclude, name))
        // VDOM re-renders on prop change and caches the current branch, which
        // may match now.
        cacheBlock()
      }
    }
    pruneJob.flags = SchedulerJobFlags.ALLOW_RECURSE
    pruneJob.i = keepAliveInstance
    const propsEffect = new ReactiveEffect(() => {
      trackPattern(props.include)
      trackPattern(props.exclude)
    })
    propsEffect.flags |= EffectFlags.ALLOW_RECURSE
    propsEffect.notify = () => {
      if (!(propsEffect.flags & EffectFlags.PAUSED)) {
        queuePostRenderEffect(pruneJob, undefined, keepAliveInstance.suspense)
      }
    }
    propsEffect.run()

    onMounted(() => cacheBlock())

    onBeforeUnmount(() => {
      const currentEntry = resolveCacheRoot(keepAliveInstance.block!)
      const currentRoot = currentEntry && currentEntry[0]
      if (currentRoot) unsetShapeFlag(currentRoot)
      cache.forEach(cached => {
        // Current instance will be unmounted as part of keep-alive's unmount.
        if (currentRoot === cached) {
          const instance = getInstanceFromCache(cached)
          if (instance) {
            const da = instance.da
            da &&
              queuePostRenderEffect(da, undefined, keepAliveInstance.suspense)
          }
          return
        }
        unmountCached(cached)
      })
      keptAliveScopes.forEach(scope => scope.stop())
      keptAliveScopes.clear()
    })

    const keepAliveCtx: KeepAliveInstance['ctx'] = {
      inUncachedBranch: false,
      getStorageContainer: () => storageContainer,
      uncached: render => () => {
        if (keepAliveCtx.inUncachedBranch) return render()
        keepAliveCtx.inUncachedBranch = true
        try {
          const block = render()
          return !block ||
            isArray(block) ||
            block instanceof Node ||
            (block as RenderContextFragment).uncached
            ? block
            : [block]
        } finally {
          keepAliveCtx.inUncachedBranch = false
        }
      },
      getCachedComponent: (comp, key) => {
        if (isInteropEnabled && isVNode(comp)) {
          key ??= comp.key
          comp = comp.type
        }
        const branchKey = key ?? currentBranchKey
        let cacheKey: CacheKey = branchKey ?? comp
        let cached = cache.get(cacheKey)
        if (!cached && branchKey == null) {
          // An async component is cached as its wrapper when it entered
          // pending, and as its resolved component when it was created resolved.
          const resolved = (comp as AsyncComponentInternalOptions)
            .__asyncResolved
          if (resolved) {
            cacheKey = resolved
            cached = cache.get(cacheKey)
          }
        }
        if (cached) {
          const compType = comp as GenericComponent &
            AsyncComponentInternalOptions
          if (!shouldCacheType(compType, props)) {
            return undefined
          }
          // Still shown by the outgoing branch: that one leaves first so
          // deactivation runs before the incoming branch rebinds inputs/refs.
          if (cached === current && removeOutgoing) removeOutgoing()
          // The incoming branch recreates every branch-owned effect on this
          // cached root: stop the scope its previous branch left paused.
          stopScope(cacheKey)
        }
        return cached
      },
      activate: (instance, parentNode, anchor, parentSuspense) => {
        current = instance
        activate(instance, parentNode, anchor, parentSuspense)
      },
      deactivate: (instance, parentSuspense) => {
        if (current === instance) current = undefined
        deactivate(instance, storageContainer, parentSuspense)
      },
      prepareBranchRemoval(frag, scope) {
        if (frag !== keepAliveInstance.block) {
          scope.stop()
          return false
        }
        const fragKey = getFragmentKey(frag)
        // Like VDOM, a branch rendered while not matching include/exclude is
        // not kept alive, even if it matches by the time it is removed.
        const cacheKey = processShapeFlag(frag.nodes, true, fragKey)
        if (cacheKey === false) {
          scope.stop()
          return false
        }
        if (isDynamicFragment(frag.nodes)) {
          scope.stop()
          return true
        }
        scope.pause()
        const prevScope = keptAliveScopes.get(cacheKey)
        keptAliveScopes.set(cacheKey, scope)
        if (prevScope && prevScope !== scope) prevScope.stop()
        return true
      },
      runBranchRender(frag, fn, useScope, removePrevious) {
        const prevBranchKey = currentBranchKey
        const ownKey = getFragmentKey(frag)
        const chainKey = resolveChainKey(frag)
        const onChain = chainKey !== NOT_ON_CHAIN
        currentBranchKey =
          ownKey !== undefined ? ownKey : onChain ? chainKey : prevBranchKey
        frag.scope = useScope ? new EffectScope() : undefined
        if (removePrevious) {
          removeOutgoing = () => {
            removeOutgoing = undefined
            removePrevious()
          }
        }
        // Unlike VDOM, Vapor has no incoming VNode to identify the cache entry
        // before rendering, so incoming setup runs before cache pruning decides
        // whether the outgoing branch is deactivated or unmounted.
        try {
          fn()
          const incomingCacheKey = onChain
            ? processShapeFlag(frag.nodes)
            : false
          if (
            removePrevious &&
            incomingCacheKey !== false &&
            !cache.has(incomingCacheKey)
          ) {
            // Apply the cache limit before removing the outgoing branch, but do
            // not expose the incoming block through the cache before mount.
            addCacheKey(incomingCacheKey)
          }
        } finally {
          currentBranchKey = prevBranchKey
          // A nested fragment's render leaves the root's removal pending.
          if (removePrevious && removeOutgoing) removeOutgoing()
        }
      },
      cacheBlock,
    }

    if (isInteropEnabled) {
      // Interop bypasses ctx.deactivate(), so clear current only for its block.
      keepAliveCtx.clearCurrent = block => {
        if (current === block) current = undefined
      }
    }

    keepAliveInstance.ctx = keepAliveCtx
    let children = slots.default()

    if (isArray(children)) {
      children = children.filter(child => !(child instanceof Comment))
      if (children.length > 1) {
        if (__DEV__) {
          warn(`KeepAlive should contain exactly one component child.`)
        }
        return children
      }
    }

    // The root rendered here mounts after setup: mark it now, as the vdom
    // render marks the child vnode before the renderer mounts it.
    processShapeFlag(children)
    return children
  },
})

export const VaporKeepAlive: DefineVaporComponent<{}, string, KeepAliveProps> =
  /*@__PURE__*/ withKeepAliveEnabled(VaporKeepAliveImpl)

function trackPattern(pattern: unknown): void {
  if (isArray(pattern)) {
    for (let i = 0; i < pattern.length; i++) {
      trackPattern(pattern[i])
    }
  }
}

// What carries the shape flags and the type of a cache root.
const flagsHost = (root: CacheRoot): VaporComponentInstance | VNode =>
  isInteropEnabled && !isVaporComponent(root)
    ? root.vnode!
    : (root as VaporComponentInstance)

const isKeptAlive = (root: CacheRoot): boolean =>
  !!(flagsHost(root).shapeFlag! & ShapeFlags.COMPONENT_SHOULD_KEEP_ALIVE)

const shouldCacheType = (
  type: GenericComponent & AsyncComponentInternalOptions,
  props: KeepAliveProps,
) => {
  const { include, exclude } = props
  if (!include && !exclude) return true

  // Match VDOM KeepAlive behavior for unresolved async wrappers:
  // cache them unless include needs a resolved name match.
  if (type.__asyncLoader && !type.__asyncResolved) {
    return !include
  }

  const name = getComponentName(
    type.__asyncLoader ? type.__asyncResolved! : type,
  )
  return !(
    (include && (!name || !matches(include, name))) ||
    (exclude && name && matches(exclude, name))
  )
}

const shouldCache = (root: CacheRoot, props: KeepAliveProps) =>
  shouldCacheType(
    flagsHost(root).type as GenericComponent & AsyncComponentInternalOptions,
    props,
  )

function setShapeFlag(root: CacheRoot, cached: boolean): void {
  const host = flagsHost(root)
  if (isInteropEnabled && host !== root) {
    host.shapeFlag! |= cached
      ? ShapeFlags.COMPONENT_SHOULD_KEEP_ALIVE | ShapeFlags.COMPONENT_KEPT_ALIVE
      : ShapeFlags.COMPONENT_SHOULD_KEEP_ALIVE
    // A vapor vnode's instance reads the flags itself (unmountComponent); the
    // interop copies them when it mounts, which hydration does before the mark.
    const inner = (host as VNode).component as any
    if (isVaporComponent(inner)) {
      inner.shapeFlag! |= ShapeFlags.COMPONENT_SHOULD_KEEP_ALIVE
    }
  } else {
    host.shapeFlag! |= ShapeFlags.COMPONENT_SHOULD_KEEP_ALIVE
  }
}

const unsetShapeFlag = (cached: CacheRoot) => {
  const host = flagsHost(cached)
  resetShapeFlag(host)
  if (isInteropEnabled && host !== cached) {
    const inner = (host as VNode).component
    if (isVaporComponent(inner)) {
      // Vapor VNodes copy their keep-alive flags to the inner instance.
      resetShapeFlag(inner)
    }
  }
}

// The cache root below `block`, with the branch key it sits in: the innermost
// fragment declaring one wins, the ambient key seeds a walk starting below
// the fragment being rendered.
function resolveCacheRoot(
  block: Block,
  branchKey?: any,
): CacheRootEntry | undefined {
  if (isVaporComponent(block)) {
    // As vdom, which keeps a stateful component alive only: a function
    // component (Transition is one) is not.
    return isFunction(block.type) ? undefined : [block, branchKey]
  } else if (isFragment(block)) {
    const next = rootChainChild(block)
    if (next) return resolveCacheRoot(next, getFragmentKey(block) ?? branchKey)
    // As vdom: only a component (or Suspense) vnode is kept alive.
    if (
      isInteropEnabled &&
      isInteropFragment(block) &&
      !(block as RenderContextFragment).uncached
    ) {
      const vnode = block.vnode
      if (
        vnode &&
        vnode.shapeFlag & (ShapeFlags.STATEFUL_COMPONENT | ShapeFlags.SUSPENSE)
      ) {
        return [block, branchKey]
      }
    }
  }
}

// The key a cache root is cached under: its own, its branch key, or its type.
function cacheKeyOf([root, branchKey]: CacheRootEntry): CacheKey {
  const host = flagsHost(root)
  return root.$key ?? (host as VNode).key ?? branchKey ?? host.type
}

// The step a fragment takes down the cache-root chain. None for content that
// is no cache position, a Teleport, a slot outlet, a leaving out-in branch, or
// vdom content (a leaf its vnode decides).
function rootChainChild(frag: VaporFragment): Block | undefined {
  if (
    (frag as RenderContextFragment).uncached ||
    (frag as DynamicFragment).leaving ||
    (isTeleportEnabled && isTeleportFragment(frag)) ||
    isSlotOutletFragment(frag) ||
    (isInteropEnabled && isInteropFragment(frag))
  ) {
    return undefined
  }
  return frag.nodes
}

function getInstanceFromCache(
  cached: CacheRoot,
): GenericComponentInstance | undefined {
  if (isVaporComponent(cached)) {
    return cached
  }
  // vdom interop
  if (isInteropEnabled) {
    return cached.vnode!.component as GenericComponentInstance
  }
}

export function activate(
  instance: VaporComponentInstance,
  parentNode: ParentNode,
  anchor?: Node | null,
  parentSuspense: SuspenseBoundary | null = instance.suspense,
): void {
  instance.shapeFlag! &= ~ShapeFlags.COMPONENT_KEPT_ALIVE
  const inputScope = instance.inputScope
  if (inputScope) inputScope.resume()
  move(instance, parentNode, anchor, MoveType.ENTER, instance, parentSuspense)
  if (flushPendingSetRef) flushPendingSetRef(instance)

  queuePostRenderEffect(
    () => {
      instance.isDeactivated = false
      if (instance.a) invokeArrayFns(instance.a)
      // the cached component fires, an async wrapper included
      invokeComponentVNodeHook(instance, 'onVnodeMounted')
    },
    undefined,
    parentSuspense,
  )

  if (__DEV__ || __FEATURE_PROD_DEVTOOLS__) {
    devtoolsComponentAdded(instance)
  }
}

export function deactivate(
  instance: VaporComponentInstance,
  container: ParentNode,
  parentSuspense: SuspenseBoundary | null = instance.suspense,
): void {
  if (instance.isMounted) {
    instance.shapeFlag! |= ShapeFlags.COMPONENT_KEPT_ALIVE
  }
  const inputScope = instance.inputScope
  if (inputScope) inputScope.pause()
  // Clear refs before deactivation, matching VDOM core's unmount path
  // which calls setRef(null) before the deactivation check.
  unsetRef(instance, true)

  invalidateMount(instance.m)
  invalidateMount(instance.a)

  move(instance, container, null, MoveType.LEAVE, instance, parentSuspense)

  queuePostRenderEffect(
    () => {
      if (instance.da) invokeArrayFns(instance.da)
      invokeComponentVNodeHook(instance, 'onVnodeUnmounted')
      instance.isDeactivated = true
    },
    undefined,
    parentSuspense,
  )

  if (__DEV__ || __FEATURE_PROD_DEVTOOLS__) {
    devtoolsComponentAdded(instance)
  }
}
