import {
  type AsyncComponentInternalOptions,
  type GenericComponent,
  type GenericComponentInstance,
  type KeepAliveProps,
  MoveType,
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
  onUpdated,
  queuePostRenderEffect,
  resetShapeFlag,
  warn,
  watch,
} from '@vue/runtime-dom'
import { type Block, findBlockBoundary, move, remove } from '../block'
import { isVaporTransitionHooks } from '../transition'
import {
  type VaporComponent,
  type VaporComponentInstance,
  invokeComponentVNodeHook,
  isVaporComponent,
} from '../component'
import { isAsyncComponentEnabled } from '../asyncComponentState'
import {
  type DefineVaporComponent,
  defineVaporComponent,
} from '../apiDefineComponent'
import { ShapeFlags, invokeArrayFns, isArray } from '@vue/shared'
import { createElement } from '../dom/node'
import { flushPendingSetRef, unsetRef } from '../refCleanup'
import {
  type DynamicFragment,
  type VaporFragment,
  getFragmentKey,
  isDynamicFragment,
  isFragment,
  isInteropFragment,
  isSlotResolver,
} from '../fragment'
import { IF, SLOT_OUTLET } from '../fragmentFlags'
import { clearSlotFallback, resolveExposedSlotNodes } from '../slotFragment'
import { EffectScope } from '@vue/reactivity'
import { isInteropEnabled } from '../vdomInteropState'
import { isHydrating } from '../dom/hydrationState'
import { isTeleportEnabled, isTeleportFragment } from '../teleport'
import {
  type VaporKeepAliveContext,
  currentCacheKey,
  withCurrentCacheKey,
  withKeepAliveEnabled,
} from '../keepAlive'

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
    isDifferentSite: (root: CacheRoot) => boolean
  }
}

type CacheKey = any
// a vapor component, or the fragment of a vdom component
type CacheRoot = VaporComponentInstance | VaporFragment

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
    const sites = new WeakMap<object, any>()

    let current: CacheRoot | undefined
    let rootFragment: DynamicFragment | undefined
    // the outgoing branch's deferred removal, while the incoming one renders
    let removeOutgoing: (() => void) | undefined
    let activeSite: any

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

    // Whether `block` is on the chain from the KeepAlive block down to the
    // cache root: through fragments (rootChainChild), and on
    // through an async wrapper (the cache entry) into its block, so the
    // wrapper's own fragment renders a marked inner. Content below an
    // element, a v-for or another component is never cached: vdom caches a
    // component or Suspense root vnode only.
    const isOnCacheRootChain = (block: Block): boolean => {
      let node: Block | undefined = keepAliveInstance.block
      while (node && node !== block) {
        node = isFragment(node)
          ? rootChainChild(node)
          : isAsyncComponentEnabled &&
              isVaporComponent(node) &&
              isAsyncWrapper(node)
            ? node.block
            : undefined
      }
      return !!node
    }

    const cacheBlock = (block: Block = keepAliveInstance.block!) => {
      // TODO suspense
      // Skip caching during out-in transition leaving phase.
      // The correct component will be cached after renderBranch completes
      // via the Fragment's updated hook.
      if (isDynamicFragment(block)) {
        const transition = block.$transition
        if (
          // relayed vdom hooks sequence no branch of their own
          isVaporTransitionHooks(transition) &&
          transition.mode === 'out-in' &&
          transition.state.isLeaving
        ) {
          return
        }
      }
      const entry = resolveCacheRoot(block)
      if (!entry) return
      const root = entry[0]

      // The key an entry sits under belongs to the cache: the current root's
      // is resolved below the KeepAlive block (its branch key), an offscreen
      // entry's (an async component resolving in the background) by identity;
      // anything else, e.g. a block below an element, is not cached.
      const currentEntry =
        block === keepAliveInstance.block
          ? entry
          : resolveCacheRoot(keepAliveInstance.block!)
      const currentKey = currentEntry && cacheKeyOf(currentEntry)
      let cacheKey: CacheKey | false = false
      if (currentEntry && currentEntry[0] === root) {
        cacheKey = currentKey
      } else {
        for (const [key, cached] of cache) {
          if (cached === root) {
            cacheKey = key
            break
          }
        }
      }
      if (cacheKey === false) return
      // Align with VDOM KeepAlive behavior: async wrappers can enter the cache
      // before they resolve, and a later async update may resolve the same
      // branch to a component name that no longer matches include/exclude.
      // Prune that stale entry instead of keeping it.
      if (!shouldCache(root, props)) {
        if (cache.has(cacheKey)) pruneCacheEntry(cacheKey)
        return
      }

      // read after shouldCache: a filter is user code and may change the cache
      const cached = cache.has(cacheKey)
      setShapeFlag(root, cached)
      const isCurrent = currentKey === cacheKey
      if (!cached) {
        addCacheKey(cacheKey)
      } else if (isCurrent) {
        // Only active branches should refresh their recency. Background
        // async resolves may update a cached offscreen branch, but that
        // should not make it the freshest entry.
        keys.delete(cacheKey)
        keys.add(cacheKey)
      }
      cache.set(cacheKey, root)
      if (isCurrent) current = root
    }

    // Marks the cache root below `block` to be kept alive and returns its
    // cache key, or false when there is none to keep.
    const processShapeFlag = (
      block: Block,
      requireKeptAlive = false,
    ): CacheKey | false => {
      const entry = resolveCacheRoot(block)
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
      setShapeFlag(root, cache.has(cacheKey))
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

    // prune cache on include/exclude prop change
    watch(
      () => [props.include, props.exclude],
      ([include, exclude]) => {
        include && pruneCache(name => matches(include, name))
        exclude && pruneCache(name => !matches(exclude, name))
        // VDOM re-renders on prop change and caches the current branch, which
        // may match now
        cacheBlock()
      },
      // prune post-render after `current` has been updated
      { flush: 'post', deep: true },
    )

    onMounted(cacheBlock)
    onUpdated(cacheBlock)

    onBeforeUnmount(() => {
      const currentEntry = resolveCacheRoot(keepAliveInstance.block!)
      const currentKey = currentEntry && cacheKeyOf(currentEntry)
      let matched = false
      cache.forEach((cached, key) => {
        // current instance will be unmounted as part of keep-alive's unmount
        if (currentKey === key) {
          matched = true
          unsetShapeFlag(cached)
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

      // Same-tick branch switches can tear down KeepAlive after the next branch
      // has already been marked with COMPONENT_SHOULD_KEEP_ALIVE in
      // processShapeFlag(), but before cacheBlock() stores it in cache.
      // An uncached child is unmounted, not deactivated.
      if (!matched && currentEntry) {
        unsetShapeFlag(currentEntry[0])
      }

      keptAliveScopes.forEach(scope => scope.stop())
      keptAliveScopes.clear()
    })

    const keepAliveCtx: KeepAliveInstance['ctx'] = {
      inUncachedBranch: false,
      getStorageContainer: () => storageContainer,
      getCachedComponent: (comp, key) => {
        const branchKey = key ?? currentCacheKey
        const isVNodeComp = isInteropEnabled && isVNode(comp)
        let cacheKey: CacheKey =
          // a vnode bound to a component tag, cached under its own key
          isVNodeComp
            ? (comp.key ?? currentCacheKey ?? comp.type)
            : branchKey != null
              ? branchKey
              : comp
        let cached = cache.get(cacheKey)
        if (!cached && branchKey == null && !isVNodeComp) {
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
          // still shown by the outgoing branch: that one leaves first, or its
          // removal would unset the `ref` the incoming branch binds (or a slot
          // fallback clearing afterward would deactivate the reactivated root)
          if (cached === current) {
            if (removeOutgoing) {
              removeOutgoing()
            } else {
              clearActiveFallback(rootFragment || keepAliveInstance.block)
            }
          }
          // the incoming branch recreates every branch-owned effect on this
          // cached root: stop the scope its previous branch left paused
          stopScope(cacheKey)
        }
        return cached
      },
      isDifferentSite: root => {
        const site = activeSite === undefined ? keepAliveInstance : activeSite
        if (sameSite(sites.get(root), site)) return false
        sites.set(root, site)
        return true
      },
      activate: (instance, parentNode, anchor, parentSuspense) => {
        current = instance
        activate(instance, parentNode, anchor, parentSuspense)
      },
      deactivate: (instance, parentSuspense) => {
        current = undefined
        deactivate(instance, storageContainer, parentSuspense)
      },
      prepareBranchRemoval(frag, scope) {
        // Async-wrapper internals share this context but are not themselves
        // KeepAlive cache roots.
        if (frag !== rootFragment) {
          scope.stop()
          return false
        }
        const fragKey = getFragmentKey(frag)
        // Like VDOM, a branch rendered while not matching include/exclude is
        // not kept alive, even if it matches by the time it is removed.
        const cacheKey = withCurrentCacheKey(fragKey, () =>
          processShapeFlag(frag.nodes, true),
        )
        if (cacheKey === false) {
          scope.stop()
          return false
        }
        if (isDynamicFragment(frag.nodes)) {
          // The branch root is a fragment itself (the rest of a v-else-if
          // chain, `<component :is>`): what the branch bound on it (`:ref`)
          // is out of deactivate()'s reach, so its effects go with it now.
          // The cached component is kept alive by its shape flag.
          scope.stop()
          return true
        }
        // Component and KeepAlive input scopes are detached from this
        // DynamicFragment scope, so this only pauses branch-owned effects.
        // Their cleanups (directives) wait until the branch is re-entered,
        // pruned or unmounted.
        scope.pause()
        const prevScope = keptAliveScopes.get(cacheKey)
        keptAliveScopes.set(cacheKey, scope)
        if (prevScope && prevScope !== scope) prevScope.stop()
        return true
      },
      runBranchRender(frag, fn, useScope, removePrevious) {
        const fragKey = getFragmentKey(frag)
        frag.scope = useScope ? new EffectScope() : undefined
        if (removePrevious) {
          removeOutgoing = () => {
            removeOutgoing = undefined
            removePrevious()
          }
        }
        let incomingCacheKey: CacheKey | false = false
        const run = () => {
          const prevSite = activeSite
          const parentSite =
            prevSite === undefined
              ? sites.get(frag)
              : (sites.set(frag, prevSite), prevSite)
          activeSite =
            frag.__vf & SITE_BRANCH
              ? [
                  parentSite,
                  frag.branchKey !== undefined ? frag.branchKey : frag.current,
                ]
              : parentSite
          try {
            fn()
          } finally {
            activeSite = prevSite
            // Mark the rendered root before it mounts, inside the keyed
            // cache-key context so its key resolves as on a cache lookup. A
            // fragment off the cache-root chain renders plain content.
            incomingCacheKey = isOnCacheRootChain(frag)
              ? processShapeFlag(frag.nodes)
              : false
          }
        }
        // Unlike VDOM, Vapor has no incoming VNode to identify the cache entry
        // before rendering, so incoming setup runs before cache pruning decides
        // whether the outgoing branch is deactivated or unmounted.
        try {
          withCurrentCacheKey(fragKey, run)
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
          // a nested fragment's render leaves the root's removal pending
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
    rootFragment = registerDynamicFragmentHooks(children, keepAliveCtx)

    if (isArray(children)) {
      children = children.filter(child => !(child instanceof Comment))
      if (children.length === 1) {
        rootFragment = registerDynamicFragmentHooks(children[0], keepAliveCtx)
      }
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

function registerDynamicFragmentHooks(
  block: Block,
  keepAliveCtx: VaporKeepAliveContext,
): DynamicFragment | undefined {
  if (!isDynamicFragment(block)) return

  ;(block.u ||= []).unshift(() => {
    const transition = block.$transition
    if (isVaporTransitionHooks(transition) && transition.mode === 'out-in') {
      // For out-in transition, call cacheBlock after renderBranch completes
      // because KeepAlive's updated hook fires before the deferred rendering finishes.
      keepAliveCtx.cacheBlock(block)
    }
  })
  return block
}

// What carries the shape flags and the type of a cache root.
const flagsHost = (root: CacheRoot): VaporComponentInstance | VNode =>
  isInteropEnabled && !isVaporComponent(root)
    ? root.vnode!
    : (root as VaporComponentInstance)

const isKeptAlive = (root: CacheRoot): boolean =>
  !!(flagsHost(root).shapeFlag! & ShapeFlags.COMPONENT_SHOULD_KEEP_ALIVE)

const shouldCache = (root: CacheRoot, props: KeepAliveProps) => {
  const host = flagsHost(root)
  const isAsync = isAsyncWrapper(host)
  const type = host.type as GenericComponent & AsyncComponentInternalOptions

  // Match VDOM KeepAlive behavior for unresolved async wrappers:
  // cache them unless include needs a resolved name match.
  if (isAsync && !type.__asyncResolved) {
    return !props.include
  }

  const { include, exclude } = props
  const name = getComponentName(isAsync ? type.__asyncResolved! : type)
  return !(
    (include && (!name || !matches(include, name))) ||
    (exclude && name && matches(exclude, name))
  )
}

function setShapeFlag(root: CacheRoot, cached: boolean): void {
  const flags = cached
    ? ShapeFlags.COMPONENT_SHOULD_KEEP_ALIVE | ShapeFlags.COMPONENT_KEPT_ALIVE
    : ShapeFlags.COMPONENT_SHOULD_KEEP_ALIVE
  if (isInteropEnabled && !isVaporComponent(root)) {
    const vnode = root.vnode!
    vnode.shapeFlag |= flags
    // A vapor vnode's instance reads the flags itself (unmountComponent); the
    // interop copies them when it mounts, which hydration does before the mark.
    const inner = vnode.component as any
    if (isVaporComponent(inner)) inner.shapeFlag! |= flags
  } else {
    ;(root as VaporComponentInstance).shapeFlag! |= flags
  }
}

const unsetShapeFlag = (cached: CacheRoot) => {
  if (isVaporComponent(cached)) {
    resetShapeFlag(cached)
    // for async components, also reset the inner resolved component's
    // shapeFlag.
    if (isAsyncComponentEnabled && isAsyncWrapper(cached)) {
      const inner = resolveCacheRoot(cached.block)
      if (inner && isVaporComponent(inner[0])) {
        resetShapeFlag(inner[0])
      }
    }
  } else if (isInteropEnabled) {
    const vnode = cached.vnode!
    resetShapeFlag(vnode)
    if (isVaporComponent(vnode.component)) {
      // Vapor VNodes copy their keep-alive flags to the inner instance.
      unsetShapeFlag(vnode.component)
    }
  }
}

// A cache root and the branch key it sits in.
type CacheRootEntry = [root: CacheRoot, branchKey: any]

// The cache root below `block`, with the branch key it sits in: the innermost
// fragment declaring one wins, the ambient key seeds a walk starting below
// the fragment being rendered.
function resolveCacheRoot(
  block: Block,
  branchKey: any = currentCacheKey,
): CacheRootEntry | undefined {
  if (isVaporComponent(block)) {
    return [block, branchKey]
  } else if (isFragment(block)) {
    const next = rootChainChild(block)
    if (next) return resolveCacheRoot(next, getFragmentKey(block) ?? branchKey)
    // as vdom: only a component (or Suspense) vnode is kept alive; a vdom
    // slot's element content is not, and its type is no cache key
    if (isInteropEnabled && isInteropFragment(block)) {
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
function cacheKeyOf(entry: CacheRootEntry): CacheKey {
  const root = entry[0]
  const branchKey = entry[1]
  if (isInteropEnabled && !isVaporComponent(root)) {
    // vnode.key is null when absent
    return root.$key ?? root.vnode!.key ?? branchKey ?? root.vnode!.type
  }
  return (
    (root as VaporComponentInstance).$key ??
    branchKey ??
    (root as VaporComponentInstance).type
  )
}

// The step a fragment takes down the cache-root chain. None for a Teleport
// (as vdom, its root is not kept alive) and for vdom content, a leaf its
// vnode decides. A slot outlet steps into the branch it exposes: its `nodes`
// follow only after a recheck, and a vdom-fed one exposes a vapor fallback.
function rootChainChild(frag: VaporFragment): Block | undefined {
  if (isTeleportEnabled && isTeleportFragment(frag)) return undefined
  if (isSlotResolver(frag)) return resolveExposedSlotNodes(frag)
  if (isInteropEnabled && isInteropFragment(frag)) {
    const state = frag.slotState
    if (state) {
      const exposed = resolveExposedSlotNodes(state)
      if (exposed === state.activeFallback) return exposed
    }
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

const SITE_BRANCH = IF | SLOT_OUTLET

const sameSite = (a: any, b: any): boolean =>
  a === b || (isArray(a) && isArray(b) && a[1] === b[1] && sameSite(a[0], b[0]))

function clearActiveFallback(block: Block | undefined): void {
  while (block && isFragment(block)) {
    if (isSlotResolver(block) && block.activeFallback) {
      clearSlotFallback(block)
      return
    }
    block = rootChainChild(block)
  }
}

export function activate(
  instance: VaporComponentInstance,
  parentNode: ParentNode,
  anchor?: Node | null,
  parentSuspense: SuspenseBoundary | null = instance.suspense,
): void {
  instance.needsActivation = false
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
  instance.needsActivation = true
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
