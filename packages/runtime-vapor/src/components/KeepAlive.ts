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
  isVNode,
  matches,
  onBeforeUnmount,
  onMounted,
  queuePostRenderEffect,
  warn,
} from '@vue/runtime-dom'
import { EffectFlags, EffectScope, ReactiveEffect } from '@vue/reactivity'
import { ShapeFlags, invokeArrayFns, isArray, isFunction } from '@vue/shared'
import {
  type Block,
  EMPTY_BLOCK,
  findBlockBoundary,
  move,
  remove,
} from '../block'
import {
  type VaporComponent,
  type VaporComponentInstance,
  invokeComponentVNodeHook,
  isVaporComponent,
} from '../component'
import type { DefineVaporComponent } from '../apiDefineComponent'
import { flushPendingSetRef } from '../refCleanup'
import {
  type RenderContextFragment,
  type VaporFragment,
  getFragmentKey,
  isFragment,
  isInteropFragment,
  isSlotOutletFragment,
} from '../fragment'
import { LEAVING, UNCACHED } from '../fragmentFlags'
import { isInteropEnabled } from '../vdomInteropState'
import { isHydrating } from '../dom/hydrationState'
import { isTeleportEnabled, isTeleportFragment } from '../teleport'
import { isAsyncComponentEnabled } from '../asyncComponentState'
import { isSlotOutletEnabled } from '../slotState'
import { isTransitionModeEnabled } from '../transition'
import { type VaporKeepAliveContext, withKeepAliveEnabled } from '../keepAlive'

export interface KeepAliveInstance extends VaporComponentInstance {
  ctx: VaporKeepAliveContext & {
    deactivateInterop?: (block: CacheRoot) => boolean
    isCached: (block: CacheRoot) => boolean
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
const KEEP_ALIVE_FLAGS =
  ShapeFlags.COMPONENT_SHOULD_KEEP_ALIVE | ShapeFlags.COMPONENT_KEPT_ALIVE

interface KeepAliveFilter {
  shouldCacheType: (
    type: GenericComponent & AsyncComponentInternalOptions,
    props: KeepAliveProps,
  ) => boolean
  shouldCache: (root: CacheRoot, props: KeepAliveProps) => boolean
  watch: (
    props: KeepAliveProps,
    instance: KeepAliveInstance,
    prune: () => void,
  ) => void
}

let keepAliveFilter: KeepAliveFilter | undefined

function setupKeepAlive(
  props: KeepAliveProps,
  { slots, expose }: { slots: any; expose: (exposed: any) => void },
  withFilter?: boolean,
): Block {
  // for e2e test
  if (__E2E_TEST__) {
    expose({ getStorageContainer: () => storageContainer })
  }

  if (!slots.default) {
    return EMPTY_BLOCK
  }

  const keepAliveInstance = currentInstance! as KeepAliveInstance
  const cache = new Map<CacheKey, CacheRoot>()
  const keys = new Set<CacheKey>()
  const storageContainer = document.createElement('div')

  let current: CacheRoot | undefined
  let currentBranchKey: any
  // the outgoing branch's deferred removal, while the incoming one renders
  let removeOutgoing: (() => void) | undefined

  if (__DEV__ || __FEATURE_PROD_DEVTOOLS__) {
    ;(keepAliveInstance as any).__v_cache = cache
  }

  const addCacheKey = (key: CacheKey): void => {
    const { max } = props
    keys.add(key)
    if (max && keys.size > parseInt(max as string, 10)) {
      pruneCacheEntry(keys.values().next().value!)
    }
  }

  const isCached = (root: CacheRoot): boolean => {
    if (
      current &&
      (current === root ||
        (isInteropEnabled && getInstanceFromCache(current) === root))
    ) {
      return true
    }
    for (const cached of cache.values()) {
      if (
        cached === root ||
        (isInteropEnabled && getInstanceFromCache(cached) === root)
      ) {
        return true
      }
    }
    return false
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
    if (
      (isAsyncComponentEnabled || isInteropEnabled) &&
      target &&
      (!entry || entry[0] !== target)
    ) {
      if (keepAliveFilter) {
        // Offscreen async component resolved: prune if it no longer matches.
        for (const [key, cached] of cache) {
          if (cached === target) {
            if (!keepAliveFilter.shouldCache(target as CacheRoot, props)) {
              // Re-check identity: a user RegExp filter may have mutated cache.
              if (cache.get(key) === target) pruneCacheEntry(key)
            }
            break
          }
        }
      }
      return
    }
    if (!entry) return
    const root = entry[0]
    const cacheKey = cacheKeyOf(root, entry[1])
    if (keepAliveFilter && !keepAliveFilter.shouldCache(root, props)) {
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

  // Marks the cache root below `block` to be kept alive and returns
  // `[root, cacheKey]`, or `undefined` when there is none to keep.
  const processShapeFlag = (
    block: Block,
  ): [CacheRoot, CacheKey] | undefined => {
    const entry = resolveCacheRoot(block, currentBranchKey)
    if (
      !entry ||
      (keepAliveFilter && !keepAliveFilter.shouldCache(entry[0], props))
    ) {
      return
    }

    const root = entry[0]
    const cacheKey = cacheKeyOf(root, entry[1])
    // Hydration mounts the root before the KeepAlive marks it, so its
    // activated hooks are queued here instead of by the mount.
    const hydrated =
      isHydrating && !isKeptAlive(root) ? getInstanceFromCache(root) : undefined
    setShapeFlag(root, cache.get(cacheKey) === root)
    if (hydrated && hydrated.isMounted && hydrated.a) {
      queuePostRenderEffect(hydrated.a, undefined, hydrated.suspense)
    }
    return [root, cacheKey]
  }

  const unmountCached = (cached: CacheRoot): void => {
    unsetShapeFlag(cached)
    // It may still be leaving in its live parent, not yet in storageContainer.
    const parentNode = findBlockBoundary(cached).parentNode
    remove(cached, (parentNode as ParentNode | null) || undefined)
  }

  const pruneCacheEntry = (key: CacheKey) => {
    const cached = cache.get(key)
    if (cached) {
      // Don't unmount if the instance is the current one; just clear its
      // flag so it unmounts when switched away.
      if (cached !== current) {
        unmountCached(cached)
      } else {
        unsetShapeFlag(cached)
        current = undefined
      }
    }
    cache.delete(key)
    keys.delete(key)
  }

  if (keepAliveFilter && withFilter) {
    keepAliveFilter.watch(props, keepAliveInstance, () => {
      cache.forEach((cached, key) => {
        if (!keepAliveFilter!.shouldCache(cached, props)) {
          pruneCacheEntry(key)
        }
      })
      // VDOM re-renders on prop change and caches the current branch, which
      // may match now.
      cacheBlock()
    })
  }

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
          da && queuePostRenderEffect(da, undefined, keepAliveInstance.suspense)
        }
        return
      }
      unmountCached(cached)
    })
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
          !!((block as RenderContextFragment).__vf & UNCACHED)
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
      if (
        (isAsyncComponentEnabled || isInteropEnabled) &&
        !cached &&
        branchKey == null
      ) {
        // An async component is cached as its wrapper when it entered
        // pending, and as its resolved component when it was created resolved.
        const resolved = (comp as AsyncComponentInternalOptions).__asyncResolved
        if (resolved) {
          cacheKey = resolved
          cached = cache.get(cacheKey)
        }
      }
      if (cached) {
        const compType = comp as GenericComponent &
          AsyncComponentInternalOptions
        const cachedType = flagsHost(cached).type
        if (
          (cachedType !== compType &&
            (!(isAsyncComponentEnabled || isInteropEnabled) ||
              cachedType !== compType.__asyncResolved)) ||
          (keepAliveFilter && !keepAliveFilter.shouldCacheType(compType, props))
        ) {
          return undefined
        }
        // Still shown by the outgoing branch: that one leaves first so
        // deactivation runs before the incoming branch rebinds inputs/refs.
        if (cached === current && removeOutgoing) removeOutgoing()
      }
      return cached
    },
    isCached,
    activate: (instance, parentNode, anchor, parentSuspense) => {
      current = instance
      activate(instance, parentNode, anchor, parentSuspense)
    },
    deactivate: (instance, parentSuspense) => {
      if (current === instance) current = undefined
      deactivate(instance, storageContainer, parentSuspense)
    },
    shouldDeferRemoval(frag) {
      if (resolveChainKey(frag) === NOT_ON_CHAIN) return false
      const entry = resolveCacheRoot(frag.nodes)
      return !!entry && isKeptAlive(entry[0]) && isCached(entry[0])
    },
    runBranchRender(frag, fn, useScope, removePrevious) {
      const prevBranchKey = currentBranchKey
      const ownKey = getFragmentKey(frag)
      const chainKey = resolveChainKey(frag)
      const onChain = chainKey !== NOT_ON_CHAIN
      currentBranchKey = ownKey ?? (onChain ? chainKey : prevBranchKey)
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
        const incoming = onChain ? processShapeFlag(frag.nodes) : undefined
        if (removePrevious && incoming) {
          const [root, key] = incoming
          const previous = cache.get(key)
          if (previous && previous !== root) {
            pruneCacheEntry(key)
          }
          if (!cache.has(key)) {
            // Apply the cache limit before removing the outgoing branch, but
            // do not expose the incoming block through the cache before mount.
            addCacheKey(key)
          }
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
    // Interop bypasses ctx.deactivate(): clear `current` when the entry is
    // owned by the cache, or clear its keep-alive flags so VDOM unmount does
    // not try to deactivate an uncommitted entry.
    keepAliveCtx.deactivateInterop = block => {
      if (!isCached(block)) {
        unsetShapeFlag(block)
        return false
      }
      if (current === block) current = undefined
      return true
    }
  }

  keepAliveInstance.ctx = keepAliveCtx
  const children = slots.default()

  if (isArray(children)) {
    if (__DEV__ && children.length > 1) {
      warn(`KeepAlive should contain exactly one component child.`)
    }
    return children
  }

  // The root rendered here mounts after setup: mark it now, as the vdom
  // render marks the child vnode before the renderer mounts it.
  processShapeFlag(children)
  return children
}

// Prune cache post-render on include/exclude prop changes without pulling
// in `watch` (and reactive/collection handlers) into pure Vapor bundles.
function watchKeepAliveFilter(
  props: KeepAliveProps,
  keepAliveInstance: KeepAliveInstance,
  prune: () => void,
): void {
  const pruneJob: SchedulerJob = () => {
    if (propsEffect.active && propsEffect.dirty) {
      propsEffect.run()
      prune()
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
}

const fullKeepAliveFilter: KeepAliveFilter = {
  shouldCacheType,
  shouldCache,
  watch: watchKeepAliveFilter,
}

const defineKeepAlive = (
  props: Record<string, any>,
  setup: (props: KeepAliveProps, ctx: any) => Block,
): DefineVaporComponent<{}, string, KeepAliveProps> =>
  withKeepAliveEnabled({
    name: 'VaporKeepAlive',
    __isKeepAlive: true,
    __vapor: true,
    props,
    setup,
  } as any)

// Compiler-emitted variant for non-root <KeepAlive> without include/exclude:
// leaves `keepAliveFilter` unset so pattern matching, name lookup, and the
// reactive filter-pruning watcher tree-shake out.
export const VaporSimpleKeepAlive: DefineVaporComponent<
  {},
  string,
  KeepAliveProps
> = /*@__PURE__*/ defineKeepAlive({ max: [String, Number] }, setupKeepAlive)

export const VaporKeepAlive: DefineVaporComponent<{}, string, KeepAliveProps> =
  /*@__PURE__*/ defineKeepAlive(
    {
      include: [String, RegExp, Array],
      exclude: [String, RegExp, Array],
      max: [String, Number],
    },
    (props, ctx) => {
      keepAliveFilter = fullKeepAliveFilter
      return setupKeepAlive(props, ctx, true)
    },
  )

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

function shouldCacheType(
  type: GenericComponent & AsyncComponentInternalOptions,
  props: KeepAliveProps,
): boolean {
  const { include, exclude } = props
  if (!include && !exclude) return true

  // Match VDOM KeepAlive behavior for unresolved async wrappers:
  // cache them unless include needs a resolved name match.
  if (
    (isAsyncComponentEnabled || isInteropEnabled) &&
    type.__asyncLoader &&
    !type.__asyncResolved
  ) {
    return !include
  }

  const name = getComponentName(
    (isAsyncComponentEnabled || isInteropEnabled) && type.__asyncLoader
      ? type.__asyncResolved!
      : type,
  )
  return !(
    (include && (!name || !matches(include, name))) ||
    (exclude && name && matches(exclude, name))
  )
}

function shouldCache(root: CacheRoot, props: KeepAliveProps): boolean {
  return shouldCacheType(
    flagsHost(root).type as GenericComponent & AsyncComponentInternalOptions,
    props,
  )
}

function setShapeFlag(root: CacheRoot, cached: boolean): void {
  const host = flagsHost(root)
  if (isInteropEnabled && host !== root) {
    host.shapeFlag! |= cached
      ? KEEP_ALIVE_FLAGS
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
  host.shapeFlag! &= ~KEEP_ALIVE_FLAGS
  if (isInteropEnabled && host !== cached) {
    const inner = (host as VNode).component as any
    if (isVaporComponent(inner)) {
      // Vapor VNodes copy their keep-alive flags to the inner instance.
      inner.shapeFlag! &= ~KEEP_ALIVE_FLAGS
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
      !((block as RenderContextFragment).__vf & UNCACHED)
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
function cacheKeyOf(root: CacheRoot, branchKey: any): CacheKey {
  const host = flagsHost(root)
  return (
    root.$key ??
    (isInteropEnabled ? (host as VNode).key : undefined) ??
    branchKey ??
    host.type
  )
}

// The step a fragment takes down the cache-root chain. None for content that
// is no cache position, a Teleport, a slot outlet, a leaving out-in branch, or
// vdom content (a leaf its vnode decides).
function rootChainChild(frag: VaporFragment): Block | undefined {
  const vf = (frag as RenderContextFragment).__vf
  if (
    vf & UNCACHED ||
    (isTransitionModeEnabled && vf & LEAVING) ||
    (isTeleportEnabled && isTeleportFragment(frag)) ||
    ((isSlotOutletEnabled || isInteropEnabled) && isSlotOutletFragment(frag)) ||
    (isInteropEnabled && isInteropFragment(frag))
  ) {
    return undefined
  }
  return frag.nodes
}

function getInstanceFromCache(
  cached: CacheRoot,
): GenericComponentInstance | undefined {
  if (!isInteropEnabled || isVaporComponent(cached)) {
    return cached as VaporComponentInstance
  }
  // vdom interop
  return cached.vnode!.component as GenericComponentInstance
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
  anchor: Node | null = null,
): void {
  if (instance.isMounted) {
    instance.shapeFlag! |= ShapeFlags.COMPONENT_KEPT_ALIVE
  }
  const inputScope = instance.inputScope
  if (inputScope) inputScope.pause()

  invalidateMount(instance.m)
  invalidateMount(instance.a)

  move(instance, container, anchor, MoveType.LEAVE, instance, parentSuspense)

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
