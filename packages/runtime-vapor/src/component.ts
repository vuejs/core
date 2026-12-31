import {
  type AppConfig,
  type AsyncComponentInternalOptions,
  type ComponentCustomElementInterface,
  type ComponentInternalOptions,
  type ComponentObjectPropsOptions,
  type ComponentPropsOptions,
  EffectScope,
  type EmitFn,
  type EmitsOptions,
  type EmitsToProps,
  ErrorCodes,
  type ExtractPropTypes,
  type GenericAppContext,
  type GenericComponentInstance,
  type LifecycleHook,
  NULL_DYNAMIC_COMPONENT,
  type NormalizedPropsOptions,
  type ObjectEmitsOptions,
  type SchedulerJob,
  SchedulerJobFlags,
  type ShallowUnwrapRef,
  type SuspenseBoundary,
  type VNode,
  callWithAsyncErrorHandling,
  callWithErrorHandlingOnce,
  collectHydrationElements,
  currentInstance,
  devtoolsComponentAdded,
  devtoolsComponentRemoved,
  endMeasure,
  expose,
  getComponentName,
  getFunctionalFallthrough,
  handleError,
  hasInstanceInfo,
  hasServerPrefetch,
  invalidateMount,
  isAsyncWrapper,
  isCustomElementDefined,
  isKeepAlive,
  markAsyncBoundary,
  mergeProps,
  nextUid,
  performTransitionLeave,
  popWarningContext,
  pushWarningContext,
  queuePostRenderEffect,
  registerHMR,
  resolveComponent,
  restoreCurrentInstance,
  setCurrentInstance,
  simpleSetCurrentInstance,
  startMeasure,
  svgNS,
  unregisterHMR,
  warn,
  warnExtraneousAttributes,
} from '@vue/runtime-dom'
import {
  type Block,
  type TransitionOptions,
  findBlockBoundary,
  findLastChild,
  getBlockFirstNode,
  insert,
  isBlock,
  registerNestedVDOMCleanup,
  remove,
  unmountVDOM,
} from './block'
import {
  getCurrentScope,
  isProxy,
  isRef,
  markRaw,
  onScopeDispose,
  proxyRefs,
  setActiveSub,
  setCurrentScope,
  toRaw,
  unref,
} from '@vue/reactivity'
import {
  EMPTY_OBJ,
  NOOP,
  type Namespace,
  Namespaces,
  type Prettify,
  ShapeFlags,
  VaporComponentFlags,
  hasOwn,
  invokeArrayFns,
  isArray,
  isFunction,
  isOn,
  isPromise,
  isReservedProp,
  isString,
} from '@vue/shared'
import {
  FallthroughKind,
  INITIAL_RAW_VALUES,
  type NormalizedVaporPropsOptions,
  type PropsDeps,
  type PropsEffect,
  type RawProps,
  attrsProxyHandlers,
  evalProps,
  initInputs,
  normalizePropsOptions,
  propsProxyHandlers,
  readFallthroughAttrs,
  stabilizeDynamicSourceValue,
} from './componentProps'
import {
  type BaseRenderEffect,
  RenderEffect,
  capturingBranch,
  renderEffect,
  setCapturingBranch,
} from './renderEffect'
import { flushPendingSetRef } from './refCleanup'
import { emit, normalizeEmitsOptions } from './componentEmits'
import { adoptRoot, patchDynamicProps, syncSelectValue } from './dom/prop'
import { getEmptyRootMeta } from './dom/template'
import {
  type LooseRawSlots,
  type RawSlots,
  type SlotSourceCell,
  type StaticSlots,
  type VaporSlot,
  dynamicSlotsProxyHandlers,
  getRawSlotsOwner,
  getScopeOwner,
  getSlot,
  normalizeRawSlots,
  withSlotOwner,
} from './componentSlots'
import {
  isDynamicSlotSourcesEnabled,
  isDynamicSlotsEnabled,
  isolateSlotSourcesImpl,
} from './slotState'
import {
  currentRenderContext,
  deriveHmrSlot,
  deriveRenderContext,
  deriveSlotBoundary,
  deriveSuspense,
  hmrSlotOwners,
  setRenderContext,
} from './renderContext'
import { inOnce, runWithOnce } from './once'
import { hmrReload, hmrRerender } from './hmr'
import {
  type ComponentRange,
  type HydrationCursor,
  adoptElement,
  advanceHydrationNode,
  claimAnchor,
  collectUnitNodes,
  currentHydrationNode,
  currentHydrationParent,
  currentMismatch,
  enterComponentRange,
  enterHydrationCursor,
  exitComponentRange,
  exitHydrationCursor,
  hydrateBlockWithErrorHandling,
  hydrateElementChildren,
  hydrateNode,
  isClaimedAnchor,
  isComment,
  isHydrating,
  isRangeEnd,
  isRecreatedNode,
  isSingleRootHere,
  locateEndAnchor,
  locateSharedRange,
  queueAfterHydration,
  recoverBlockMismatch,
  releaseSharedRange,
  runWithoutHydration,
  trimHydrationBoundary,
} from './dom/hydration'
import { createComment, createElement, createTextNode } from './dom/node'
import {
  isTeleportEnabled,
  isTeleportFragment,
  isVaporTeleport,
} from './teleport'
import type { KeepAliveInstance } from './components/KeepAlive'
import type { TeleportFragment } from './components/Teleport'
import { getKeepAliveContext, isKeepAliveEnabled } from './keepAlive'
import { isAsyncComponentEnabled } from './asyncComponentState'
import { enableCustomElementProp } from './customElementState'
import {
  insertionAnchor,
  insertionParent,
  pendingRowScope,
  resetInsertionState,
  setPendingRowScope,
} from './insertionState'
import type {
  DefineVaporComponent,
  VaporRenderResult,
} from './apiDefineComponent'
import {
  DynamicFragment,
  type InteropFragment,
  type SlotFragment,
  type VaporFragment,
  endsRootChain,
  ensureCapturedScope,
  finishBlockCreation,
  isDynamicFragment,
  isFragment,
  isInteropFragment,
  isSlotOutletFragment,
  isTransitionChildRoot,
  nestedContentContext,
  resolveFragmentAnchor,
} from './fragment'
import { SLOT, SLOT_FLATTENED } from './fragmentFlags'
import {
  currentUnmountSuspense,
  isSuspenseEnabled,
  resolveUnmountSuspense,
  runWithUnmountSuspense,
} from './suspense'
import {
  enableVdomInVapor,
  interopKey,
  isInteropEnabled,
  isVdomFragmentEnabled,
  isVdomInVaporEnabled,
} from './vdomInteropState'
import { setElementScopeIds } from './dom/scopeIdStamp'
import { applyRootScopeIds, getCurrentScopeIds } from './scopeId'
import { isScopeIdEnabled } from './scopeIdState'
import {
  hasTagNs,
  isTransitionDefined,
  isTransitionEnabled,
  isVaporTransition,
  tagNsKey,
} from './transition'

export { currentInstance } from '@vue/runtime-dom'

export type VaporComponent =
  | FunctionalVaporComponent<any>
  | VaporComponentOptions
  | DefineVaporComponent

export type FunctionalVaporComponent<
  Props = {},
  Emits extends EmitsOptions = {},
  Slots extends StaticSlots = StaticSlots,
  Exposed extends Record<string, any> = Record<string, any>,
> = ((
  props: Props & EmitsToProps<Emits>,
  ctx: {
    emit: EmitFn<Emits>
    slots: Slots
    attrs: Record<string, any>
    expose: (exposed: Exposed) => void
  },
) => VaporRenderResult) &
  Omit<
    VaporComponentOptions<ComponentPropsOptions<Props>, Emits, string, Slots>,
    'setup'
  > & {
    displayName?: string
  } & SharedInternalOptions

export interface VaporComponentOptions<
  Props = {},
  Emits extends EmitsOptions = {},
  RuntimeEmitsKeys extends string = string,
  Slots extends StaticSlots = StaticSlots,
  Exposed extends Record<string, any> = Record<string, any>,
  TypeBlock extends Block = Block,
  InferredProps = ComponentObjectPropsOptions extends Props
    ? {}
    : ExtractPropTypes<Props>,
>
  extends
    ComponentInternalOptions,
    AsyncComponentInternalOptions<
      VaporComponentOptions,
      VaporComponentInstance
    >,
    SharedInternalOptions {
  inheritAttrs?: boolean
  props?: Props
  emits?: Emits | RuntimeEmitsKeys[]
  slots?: Slots
  setup?: (
    props: Readonly<InferredProps>,
    ctx: {
      emit: EmitFn<Emits>
      slots: Slots
      attrs: Record<string, any>
      expose: (exposed: Exposed) => void
    },
  ) => VaporRenderResult<TypeBlock> | Exposed | Promise<Exposed> | void
  render?(
    ctx: Exposed extends VaporRenderResult
      ? Record<string, any>
      : ShallowUnwrapRef<Exposed>,
    props: Readonly<InferredProps>,
    emit: EmitFn<Emits>,
    attrs: any,
    slots: Slots,
    setup?: Exposed extends VaporRenderResult
      ? Record<string, any>
      : ShallowUnwrapRef<Exposed>,
  ): VaporRenderResult<TypeBlock> | void

  name?: string
  vapor?: boolean
  components?: Record<string, VaporComponent>
}

interface SharedInternalOptions {
  /**
   * Cached normalized props options.
   * In vapor mode there are no mixins so normalized options can be cached
   * directly on the component
   */
  __propsOptions?: NormalizedVaporPropsOptions
  /**
   * Cached normalized emits options.
   */
  __emitsOptions?: ObjectEmitsOptions
}

// Not an explicit vapor component: mounted through vdom interop.
function useVdomInterop(
  component: VaporComponent,
  appContext: GenericAppContext,
): boolean {
  return !!appContext.vdom && !component.__vapor
}

// What a block inherits fallthrough attrs from: a component instance, or
// under vdom interop a clone of a vapor slot vnode (SlotFallthroughOwner)
export interface FallthroughOwner {
  type: VaporComponent
  attrs: Record<string, any>
  accessedAttrs?: boolean
  hasFallthrough?: FallthroughKind
  // interop only
  instance?: GenericComponentInstance | null
}

// The owner whose fallthrough attrs a block created right now inherits: the
// instance for its single root, the child of a Transition (whatever its
// content renders at a root position, not below an element or in a Teleport)
// or the body root of a KeepAlive (which pass attrs through), the slot vnode's
// clone for the single root of a slot body.
export function resolveFallthroughOwner(
  flags: number = 0,
  insertionParent?: ParentNode,
): FallthroughOwner | undefined {
  if (
    isInteropEnabled &&
    isVdomInVaporEnabled &&
    flags & VaporComponentFlags.SLOT_SINGLE_ROOT
  ) {
    const boundary = currentRenderContext.slotBoundary
    const owner = boundary && boundary.fallthroughOwner
    // the body's own render only: an outlet forwarding the boundary inside
    // it renders its content under its own component
    if (owner && owner.instance === currentInstance) return owner
  }
  const instance = currentInstance
  if (isVaporComponent(instance) && instance.hasFallthrough) {
    if (flags & VaporComponentFlags.SINGLE_ROOT) {
      return instance
    }
    if (isTransitionDefined && isTransitionChildRoot(insertionParent)) {
      return instance
    }
    // the single root of the KeepAlive's own body (a dynamic reference
    // compiles it as SLOT_SINGLE_ROOT, a literal one as SINGLE_ROOT), not
    // content an outlet in that body renders: vdom stops at the slot fragment
    if (
      isKeepAliveEnabled &&
      flags & VaporComponentFlags.SLOT_SINGLE_ROOT &&
      isKeepAlive(instance) &&
      currentRenderContext.slotOwner === getRawSlotsOwner(instance.rawSlots)
    ) {
      return instance
    }
  }
}

// Injects the attrs as a dynamic props source. The owner is captured because
// sources resolve from read paths that do not restore it as currentInstance.
export function withFallthroughSource(
  rawProps: RawProps | null | undefined,
  owner: FallthroughOwner,
): RawProps {
  const wrapped: RawProps = () => {
    const inner = (isFunction(rawProps) ? rawProps() : rawProps) || EMPTY_OBJ
    const attrs = resolveFallthroughAttrs(owner)
    return attrs === EMPTY_OBJ ? inner : mergeProps(inner, attrs)
  }
  if (hasTagNs && rawProps && (rawProps as any)[tagNsKey]) {
    ;(wrapped as any)[tagNsKey] = (rawProps as any)[tagNsKey]
  }
  return wrapped
}

export function createComponent(
  component: VaporComponent,
  rawProps?: RawProps | null,
  rawSlots?: LooseRawSlots | null,
  flags: number = 0,
  once?: boolean,
  appContext?: GenericAppContext,
  managedMount = false,
  ce?: (instance: VaporComponentInstance) => void,
): VaporComponentInstance | VaporFragment {
  enableVdomInVapor()
  return createComponentInternal(
    component,
    rawProps,
    rawSlots,
    flags,
    once,
    appContext,
    managedMount,
    ce,
  )
}

/**
 * Internal entry point for callers that already verified `component.__vapor`
 * (vdom interop mount), keeping VDOM-in-Vapor paths tree-shakable when no
 * Vapor template mounts child components.
 */
export function createComponentInternal(
  component: VaporComponent,
  rawProps?: RawProps | null,
  rawSlots?: LooseRawSlots | null,
  flags: number = 0,
  once?: boolean,
  appContext: GenericAppContext = (currentInstance &&
    currentInstance.appContext) ||
    emptyContext,
  // set by non-compiled callers (app, vdom interop, custom element, HMR): the
  // caller owns its mount, unmount, and inputs, so it neither self-mounts,
  // registers scope-driven unmount, inherits an ambient v-once region, nor
  // takes a KeepAlive cache hit (vdom interop resolved it already; a lookup by
  // type would return another entry)
  managedMount = false,
  ce?: (instance: VaporComponentInstance) => void,
): VaporComponentInstance | VaporFragment {
  // Consume one-shot enclosing scopes immediately so nested components (slots,
  // Teleports, setup children) can never inherit an enclosing ForBlock or
  // no-scope DynamicFragment.
  let rowScope = pendingRowScope
  if (rowScope) setPendingRowScope()
  const ownedFrag = capturingBranch
  if (ownedFrag) setCapturingBranch()

  if (__DEV__ && isProxy(component)) {
    component = toRaw(component)
    warn(
      `Vue received a Component that was made a reactive object. This can ` +
        `lead to unnecessary performance overhead and should be avoided by ` +
        `marking the component with \`markRaw\` or using \`shallowRef\` ` +
        `instead of \`ref\`.`,
      `\nComponent that was made reactive: `,
      component,
    )
  }

  if (__DEV__ && !managedMount) {
    const transform = appContext.transformVaporComponent
    if (transform) {
      component = transform(component, getScopeOwner()) as VaporComponent
    }
  }

  // A component created while rendering a v-once region receives frozen
  // parent inputs, but its own render effects stay live.
  const wasInOnce = inOnce
  if (wasInOnce && !managedMount) once = true

  const _insertionParent = insertionParent
  const _insertionAnchor = insertionAnchor
  let hydration: ComponentRange | null = null
  let pendingAsyncHydration = false
  if (isHydrating) {
    // a vdom component, or a runtime wrapper of a user component: a range
    // at the cursor is the component's inside, for that one to claim
    const wraps = wrapsComponent(component)
    const vdom =
      isVdomInVaporEnabled &&
      isInteropEnabled &&
      useVdomInterop(component, appContext)
    hydration = enterComponentHydration(
      !wraps && !vdom,
      (flags &
        (VaporComponentFlags.SINGLE_ROOT |
          VaporComponentFlags.WITH_COMMENTS)) ===
        VaporComponentFlags.SINGLE_ROOT,
      wraps,
    )
    if (vdom && hydration.shared) releaseSharedRange()
  } else {
    resetInsertionState()
  }

  const prevCtx = currentRenderContext
  try {
    if (
      __FEATURE_SUSPENSE__ &&
      isSuspenseEnabled &&
      !prevCtx.suspense &&
      currentInstance &&
      currentInstance.suspense
    ) {
      setRenderContext(deriveSuspense(prevCtx, currentInstance.suspense))
    }

    // a static key arrives as a prop, where KeepAlive reads it before the
    // component exists (a dynamic key keys a fragment around it instead); only
    // KeepAlive and transitions read it
    const key =
      (isKeepAliveEnabled || isTransitionEnabled) && rawProps
        ? (rawProps as any).key
        : undefined

    // props delivered by vdom are plain values, not fallthrough sources
    const owner =
      !(isInteropEnabled && rawProps && rawProps[interopKey]) &&
      resolveFallthroughOwner(flags, _insertionParent)
    if (owner) rawProps = withFallthroughSource(rawProps, owner)

    // keep-alive: only a root position of the KeepAlive content is a cache
    // position; below an element a component is created as usual (vdom
    // caches the direct child vnode only)
    const kaCtx =
      isKeepAliveEnabled &&
      !_insertionParent &&
      !isFunction(component) &&
      !(component as any).__isTeleport
        ? (getKeepAliveContext(currentInstance) as
            | KeepAliveInstance['ctx']
            | null)
        : null
    const keepAliveCtx = kaCtx && !kaCtx.inUncachedBranch ? kaCtx : null
    if (keepAliveCtx) {
      const cached =
        !managedMount && keepAliveCtx.getCachedComponent(component, key)
      if (cached) {
        if (isVaporComponent(cached)) {
          // Rebind cache-owned inputs to the current call site's getters.
          if (cached.inputScope) {
            cached.rawProps = rawProps || EMPTY_OBJ
            initInputs(cached)
          }
          // a nested branch teardown stops the branch scope that unmounts the
          // cached component, so the scope re-entering it takes over
          registerScopedUnmount(cached, ownedFrag)
        }
        return cached
      }
    }

    // A resolved async component is created as its resolved component: with
    // no diffing there is nothing for a wrapper to be the stable identity of.
    // Hydration keeps the wrapper so the lazy path owns the adopted DOM, and
    // so does an inner mounted through vdom interop, whose useId boundary is
    // the wrapper. So does a component transform: the wrapper creates the
    // transformed inner under the KeepAlive identity looked up above.
    let asyncBoundary = false
    if (
      isAsyncComponentEnabled &&
      !isHydrating &&
      !(__DEV__ && appContext.transformVaporComponent)
    ) {
      const resolved = component.__asyncResolved
      if (
        resolved &&
        !(isInteropEnabled && useVdomInterop(resolved, appContext))
      ) {
        component = resolved
        asyncBoundary = true
      }
    }

    // teleport
    if (isTeleportEnabled && isVaporTeleport(component)) {
      const frag = component.process(
        rawProps!,
        normalizeRawSlots(rawSlots),
        _insertionParent,
        _insertionAnchor,
        key,
      )
      if (__DEV__ || __FEATURE_PROD_DEVTOOLS__) {
        trackDevtoolsTeleport(frag)
        onScopeDispose(() => untrackDevtoolsTeleport(frag), true)
      }
      if (isInteropEnabled && _insertionParent) {
        registerNestedVDOMCleanup(frag)
      }
      return frag
    }

    let inputScope: EffectScope | undefined
    if (keepAliveCtx && !once && !managedMount) {
      inputScope = new EffectScope(true)
    }

    if (hasServerPrefetch && currentInstance) {
      ensureSetupBoundary(currentInstance)
    }

    // The VDOM bridge delivers inputs through the same cache-owned scope.
    if (
      isVdomInVaporEnabled &&
      isInteropEnabled &&
      useVdomInterop(component, appContext)
    ) {
      const mountInterop = () =>
        appContext.vdom!.mount(
          component as any,
          currentInstance as any,
          rawProps,
          normalizeRawSlots(rawSlots),
          once,
          inputScope,
        )
      const frag = ownedFrag
        ? ensureCapturedScope(ownedFrag).run(mountInterop)!
        : mountInterop()
      // the explicit key wins over one merged in from a spread object
      if (key !== undefined) {
        frag.$key = key
        if (frag.vnode) frag.vnode.key = key
      }
      if (_insertionParent) registerNestedVDOMCleanup(frag)
      if (!isHydrating) {
        if (_insertionParent) {
          insert(
            frag,
            _insertionParent,
            _insertionAnchor,
            currentRenderContext.suspense,
          )
        }
      } else {
        frag.hydrate()
      }
      return frag
    }

    let hmrSlot =
      __DEV__ && isInteropEnabled && !managedMount
        ? currentRenderContext.hmrSlot
        : undefined
    // For a single-component v-for row or no-scope DynamicFragment branch, the
    // container owns teardown directly (except KeepAlive / managed mounts).
    if (managedMount || kaCtx || (__DEV__ && hmrSlot)) rowScope = undefined
    const instance = new VaporComponentInstance(
      component,
      rawProps,
      rawSlots,
      appContext,
      ce,
      rowScope,
    )
    if (owner || inputScope || flags & VaporComponentFlags.DYNAMIC_PROPS)
      instance.vf |= VaporInstanceFlags.HAS_DYNAMIC_KEYS
    // a managed mount has no place in a template: vdom hands over its vnode's
    if (isScopeIdEnabled && !managedMount) {
      instance.rootScopeIds = getCurrentScopeIds()
    }
    if (hydration) instance.hydrationStart = hydration.start
    if (key !== undefined) instance.$key = key
    if (inputScope) instance.inputScope = inputScope
    if (asyncBoundary) markAsyncBoundary(instance)
    // marked at creation, in tree order: a hydrating wrapper sets up only
    // after its loader resolves
    if (isAsyncComponentEnabled && isAsyncWrapper(instance)) {
      markAsyncBoundary(instance)
    }

    try {
      // HMR
      if (__DEV__) {
        registerHMR(instance)
        if (hmrSlot) hmrSlotOwners!.set(instance, hmrSlot)
        instance.componentFlags = flags
        instance.hmrRerender = hmrRerender.bind(null, instance)
        instance.hmrReload = hmrReload.bind(null, instance)

        pushWarningContext(instance)
        startMeasure(instance, `init`)

        // cache normalized options for dev only emit check
        instance.propsOptions = normalizePropsOptions(component)
        instance.emitsOptions = normalizeEmitsOptions(component)
      }

      try {
        initInputs(instance, once)
      } catch (error) {
        // Inputs can fail before the teardown below is registered.
        if (__DEV__) unregisterHMR(instance)
        instance.scope.stop()
        if (inputScope) inputScope.stop()
        throw error
      }

      // The slot owner and slot scope ids stop at component boundaries: setup
      // must not see the parent's slot context (the instance captured the ids
      // above for root-only application). The inputs are the parent's
      // expressions and were evaluated under it.
      const outerCtx = currentRenderContext
      if (outerCtx.slotOwner || outerCtx.slotScopeIds) {
        setRenderContext(
          deriveRenderContext(
            outerCtx,
            null,
            outerCtx.slotBoundary,
            null,
            outerCtx.suspense,
          ),
        )
      }
      if (__DEV__ && currentRenderContext.hmrSlot) {
        setRenderContext(deriveHmrSlot(currentRenderContext, null))
      }

      // hydrating async component
      if (isHydrating && isAsyncComponentEnabled && isAsyncWrapper(instance)) {
        // the range the wrapper shares goes back to the component holding
        // it, as its unit: the deferred render claims it like any other
        if (hydration!.shared) releaseSharedRange()
        const target = ensureDeferredHydrationNode(currentHydrationNode)
        const setup = () => setupComponent(instance, component)
        component.__asyncHydrate!(
          target as Element,
          instance,
          // Async hydration re-enters setup later, so preserve the component
          // boundary rule above when the delayed setup actually runs.
          wasInOnce ? () => runWithOnce!(setup, false) : setup,
        )
      } else {
        if (wasInOnce) {
          runWithOnce!(() => setupComponent(instance, component), false)
        } else {
          setupComponent(instance, component)
        }

        if (
          isHydrating &&
          __FEATURE_SUSPENSE__ &&
          isSuspenseEnabled &&
          instance.suspense &&
          instance.asyncDep
        ) {
          // Async setup cannot create `block` yet. Capture the adopted SSR
          // range for pending move/removal before hydration advances past it.
          let node = hydration!.start
          if (hydration!.shared) {
            releaseSharedRange()
            node = currentHydrationNode
          }
          node = ensureDeferredHydrationNode(node)
          if (node) {
            const pending = (instance.pendingBlock = collectUnitNodes(node))
            advanceHydrationNode(
              isArray(pending) ? pending[pending.length - 1] : pending,
            )
          }
          pendingAsyncHydration = true
        }
      }
      if (__DEV__) hmrSlot = undefined
    } finally {
      if (hydration) instance.hydrationStart = undefined
      if (__DEV__) {
        if (hmrSlot && instance.scope.active) hmrSlot.hmrFailed = instance
        popWarningContext()
        endMeasure(instance, 'init')
      }
    }
    if (!managedMount) {
      if (!rowScope && (!ownedFrag || kaCtx)) {
        // under a KeepAlive (through async wrappers): a cache hit re-entering a
        // torn-down branch takes over the scope that unmounts the instance
        if (isKeepAliveEnabled && getKeepAliveContext(currentInstance)) {
          registerScopedUnmount(instance, ownedFrag)
        } else {
          registerUnmount(instance)
        }
      }

      if (isHydrating || _insertionParent) {
        mountComponent(instance, _insertionParent!, _insertionAnchor)
      }
    }

    return instance
  } finally {
    setRenderContext(prevCtx)
    // A pending async setup owns its range until its deferred render
    // re-enters it, so only the cursor is handed back here.
    if (hydration) exitComponentHydration(hydration, !pendingAsyncHydration)
  }
}

function ensureDeferredHydrationNode(node: Node | null): Node | null {
  return (
    node ||
    (currentHydrationParent &&
      currentHydrationParent.appendChild(createTextNode()))
  )
}

/**
 * Open a component's SSR range. The server renders several roots in a range,
 * `<!--[$-->`, and a sole root as it is, so the single root of a component
 * (`single`: the only node its template renders) renders where that
 * component does: in the range it claimed, or as the same unit. Any other
 * component, if it `claims`, takes a range under the cursor with its close,
 * or else the node there as the one unit of its render.
 */
function enterComponentHydration(
  claims: boolean,
  single: boolean,
  wraps: boolean,
): ComponentRange {
  const cursor = enterHydrationCursor()
  let start = currentHydrationNode
  let close: Node | null = null
  let unit: Node | null = null
  single = isSingleRootHere(single)
  const shared = single && !!locateSharedRange()
  // its roots are read from the open of the range: the first one can replace
  // the node after it
  if (shared) start = start ? start.previousSibling : null
  if (claims && !shared && start) {
    if (isComment(start, '[$')) {
      advanceHydrationNode(start)
      if ((close = locateEndAnchor(start))) claimAnchor(close)
    } else if (!isClaimedAnchor(start) && !isRangeEnd(start)) {
      unit = start
    }
  }
  const hydration: ComponentRange = {
    cursor,
    start,
    close,
    unit,
    single: wraps ? single : undefined,
    depth: 0,
    stackLen: 0,
    prev: null,
    shared,
  }
  enterComponentRange(hydration)
  return hydration
}

/**
 * A runtime wrapper around a user component (the async wrapper, KeepAlive,
 * Transition): its server render is the component's inside.
 */
function wrapsComponent(component: VaporComponent): boolean {
  return (
    (isAsyncComponentEnabled && !!component.__asyncLoader) ||
    (isKeepAliveEnabled && !!component.__isKeepAlive) ||
    (isTransitionDefined && isVaporTransition(component))
  )
}

/**
 * Hand the cursor back; with `finalizeBoundary` the unclaimed tail of the
 * range is trimmed first and the cursor moves past the close marker.
 */
function exitComponentHydration(
  hydration: ComponentRange,
  finalizeBoundary: boolean,
): void {
  exitComponentRange(hydration)
  const close = hydration.close
  if (finalizeBoundary) {
    trimHydrationBoundary(close)
    if (close && currentHydrationNode === close) advanceHydrationNode(close)
  }
  exitHydrationCursor(hydration.cursor)
}

function setupComponent(
  instance: VaporComponentInstance,
  component: VaporComponent,
): void {
  const prevInstance = currentInstance
  const prevScope = setCurrentScope(instance.scope)
  simpleSetCurrentInstance(instance)
  const prevSub = setActiveSub()

  const setupFn = isFunction(component) ? component : component.setup
  // an inline-compiled setup renders the block itself: a root mismatch inside
  // turns the rest of it into a client render (hydrateBlockWithErrorHandling)
  const setupResult = setupFn
    ? (isHydrating
        ? hydrateBlockWithErrorHandling(
            setupFn,
            instance,
            ErrorCodes.SETUP_FUNCTION,
            [instance.props, instance],
          )
        : callWithErrorHandlingOnce(
            setupFn,
            instance,
            ErrorCodes.SETUP_FUNCTION,
            instance.props as any,
            instance,
          )) || EMPTY_OBJ
    : // a template-only component reads `<style module>` names off its
      // render context, like the vdom render proxy does
      (component as VaporComponentOptions).__cssModules || EMPTY_OBJ

  const isAsyncSetup = isPromise(setupResult)

  if ((hasServerPrefetch && instance.sp) || isAsyncSetup) {
    // async setup / serverPrefetch, mark as async boundary for useId()
    markSetupBoundary(instance)
  }

  if (isAsyncSetup) {
    if (__FEATURE_SUSPENSE__) {
      // async setup returned Promise.
      // bail here and wait for re-entry.
      instance.asyncDep = setupResult
      if (__DEV__ && !instance.suspense) {
        const name = getComponentName(component) ?? 'Anonymous'
        warn(
          `Component <${name}>: setup function returned a promise, but no ` +
            `<Suspense> boundary was found in the parent component tree. ` +
            `A component with async setup() must be nested in a <Suspense> ` +
            `in order to be rendered.`,
        )
      }
    } else if (__DEV__) {
      warn(
        `setup() returned a Promise, but the version of Vue you are using ` +
          `does not support it yet.`,
      )
    }
  } else {
    handleSetupResult(setupResult, component, instance)
  }

  setActiveSub(prevSub)
  setCurrentScope(prevScope)
  simpleSetCurrentInstance(prevInstance)
}

function markSetupBoundary(instance: VaporComponentInstance): void {
  if (
    !(instance.vf & VaporInstanceFlags.SETUP_BOUNDARY_MARKED) &&
    !(isAsyncComponentEnabled && isAsyncWrapper(instance))
  ) {
    markAsyncBoundary(instance)
    instance.vf |= VaporInstanceFlags.SETUP_BOUNDARY_MARKED
  }
}

/**
 * On the server, a component with `onServerPrefetch` is the `useId` boundary
 * of its children after its setup. An inline template creates the children
 * inside setup, so the boundary is marked before the first of them, vapor or
 * vdom, takes the `useId` state of its parent.
 */
export function ensureSetupBoundary(parent: GenericComponentInstance): void {
  if (parent.sp && isVaporComponent(parent)) markSetupBoundary(parent)
}

export let isApplyingFallthroughProps = false

export function shouldUseFunctionalFallthrough(
  component: VaporComponent,
): boolean {
  return (
    isFunction(component) &&
    // functional components that declare props receive full fallthrough,
    // matching vdom (`Component.props ? attrs : getFunctionalFallthrough`)
    !component.props
  )
}

/**
 * The single source of truth for the attrs a component may fall through to
 * its effective root — used both for the root element render effect and for
 * forwarding into a root component's props. Functional components without
 * declared props only pass class / style / event listeners; v-model
 * listeners with a corresponding declared prop never fall through (the
 * component handles the v-model itself — #1543, #1643, #1989). Never
 * returns undefined so consumers can always diff away stale keys.
 *
 * VDOM decides whether to merge props before filtering model listeners.
 * EMPTY_OBJ skips merging; an empty filtered object still requires it.
 */
export function resolveFallthroughAttrs(
  owner: FallthroughOwner,
): Record<string, any> {
  // not through the proxy: this is not the component reading its attrs
  const attrs =
    isInteropEnabled && !isVaporComponent(owner)
      ? owner.attrs
      : readFallthroughAttrs(owner as VaporComponentInstance)
  return shouldUseFunctionalFallthrough(owner.type)
    ? getFunctionalFallthrough(attrs) || EMPTY_OBJ
    : attrs
}

export function applyFallthroughProps(
  el: Element,
  attrs: Record<string, any>,
): void {
  isApplyingFallthroughProps = true
  try {
    patchDynamicProps(el, attrs, el.namespaceURI === svgNS)
  } finally {
    isApplyingFallthroughProps = false
  }
}

/**
 * dev only
 */
function createDevSetupStateProxy(
  setupState: Record<string, any>,
  instance: VaporComponentInstance,
): Record<string, any> {
  const config = instance.appContext.config as AppConfig
  return new Proxy(setupState, {
    get(target, key: string | symbol) {
      if (
        isString(key) &&
        !key.startsWith('__v') &&
        !hasOwn(toRaw(setupState), key)
      ) {
        // a prop the compiler couldn't see, e.g. `defineProps({ ...base })`
        if (hasOwn(instance.props, key)) return instance.props[key]
        warn(
          config.globalProperties && hasOwn(config.globalProperties, key)
            ? `Property ${JSON.stringify(key)} is provided via app.config.globalProperties, ` +
                `which is not supported in Vapor components.`
            : `Property ${JSON.stringify(key)} was accessed during render ` +
                `but is not defined on instance.`,
        )
      }

      return Reflect.get(target, key)
    },
  })
}

function callRender(
  render: NonNullable<VaporComponentOptions['render']>,
  instance: VaporComponentInstance,
  ctx: Record<string, any>,
  setupState: Record<string, any> = ctx,
) {
  const args = [
    ctx,
    instance.props,
    instance.emit,
    instance.attrs,
    instance.slots,
    setupState,
  ]
  return isHydrating
    ? hydrateBlockWithErrorHandling(
        render,
        instance,
        ErrorCodes.RENDER_FUNCTION,
        args,
      )
    : callWithErrorHandlingOnce(
        render,
        instance,
        ErrorCodes.RENDER_FUNCTION,
        args,
      )
}

/**
 * dev only
 * Runs devRender with everything it creates owned by a fresh per-render
 * scope, so HMR rerender can tear down one generation by stopping the
 * scope - including components nested inside elements, which the block
 * graph cannot reach.
 */
export function runDevRender(instance: VaporComponentInstance): void {
  // reset per-render dev state, preserving the optional-props marker
  // (attrs === props installs no tracking proxy)
  instance.accessedAttrs = isFunction(instance.type) && !instance.type.props
  const scope = (instance.renderScope = new EffectScope())
  scope.run(() => devRender(instance))
}

/**
 * dev only
 */
function devRender(instance: VaporComponentInstance): void {
  if (instance.type.render) {
    const setupState = instance.setupState || EMPTY_OBJ
    instance.block =
      callRender(
        instance.type.render,
        instance,
        createDevSetupStateProxy(setupState, instance),
        setupState,
      ) || []
  } else {
    instance.block =
      callWithErrorHandlingOnce(
        isFunction(instance.type) ? instance.type : instance.type.setup!,
        instance,
        ErrorCodes.SETUP_FUNCTION,
        [instance.props, instance],
      ) || []
  }
}

export const emptyContext: GenericAppContext = {
  app: null as any,
  config: {},
  provides: /*@__PURE__*/ Object.create(null),
}

export const enum VaporInstanceFlags {
  HAS_DYNAMIC_PROPS = 1 << 0,
  HAS_VNODE_HOOKS = 1 << 1,
  IS_UPDATING = 1 << 2,
  SETUP_BOUNDARY_MARKED = 1 << 3,
  ASYNC_DEP_REGISTERED = 1 << 4,
  HAS_DYNAMIC_KEYS = 1 << 5,
}

export class VaporComponentInstance<
  Props extends Record<string, any> = {},
  Emits extends EmitsOptions = {},
  Slots extends StaticSlots = StaticSlots,
  Exposed extends Record<string, any> = Record<string, any>,
  TypeBlock extends Block = Block,
  TypeRefs extends Record<string, any> = Record<string, any>,
> implements GenericComponentInstance {
  vapor: true
  propsValues: Record<string, any>
  rawValues: Record<string, any>
  inputEffect?: PropsEffect
  /**
   * @internal
   */
  propsDeps: PropsDeps | undefined
  /**
   * @internal
   */
  slotSources?: SlotSourceCell[]
  // internal VaporInstanceFlags bitmask
  vf: number
  uid: number
  type: VaporComponent
  root: GenericComponentInstance | null
  parent: GenericComponentInstance | null
  appContext: GenericAppContext

  block: TypeBlock
  /**
   * @internal
   * Dev / devtools only: teleports rendered by this instance.
   */
  teleports?: Set<TeleportFragment>
  // VDOM can identify adopted SSR DOM with a placeholder VNode. Vapor adopts
  // raw nodes, so storing them in `block` would make logical consumers treat
  // them as rendered output. Keep temporary hydration ownership separate.
  pendingBlock?: Node | Node[]
  scope: EffectScope

  rawProps: RawProps
  rawSlots: RawSlots

  props: Readonly<Props>
  private _attrs?: Record<string, any>
  get attrs(): Record<string, any> {
    if (
      __DEV__ &&
      !this._attrs &&
      !(isFunction(this.type) && !this.type.props)
    ) {
      const attrs = new Proxy({ i: this }, attrsProxyHandlers)
      return (this._attrs = new Proxy(attrs, {
        get: (target, key, receiver) => {
          this.accessedAttrs = true
          return Reflect.get(target, key, receiver)
        },
      }))
    }
    return (
      this._attrs || (this._attrs = new Proxy({ i: this }, attrsProxyHandlers))
    )
  }
  propsDefaults: Record<string, any> | null

  private _slots?: Slots
  get slots(): Slots {
    return (
      this._slots ||
      (this._slots = (
        this.rawSlots === EMPTY_OBJ
          ? EMPTY_OBJ
          : new Proxy(this.rawSlots, dynamicSlotsProxyHandlers)
      ) as Slots)
    )
  }

  // The scope ids its effective root takes from where the component is used
  // (see applyRootScopeIds), not from its own template.
  rootScopeIds: string[] | null

  applyCssVars?: (nodes: Block, outlet?: VaporFragment) => void
  cssVarOutlets?: VaporFragment[]

  // Current VDOM input for event dispatch and raw-key checks.
  interopVNode?: VNode

  private _emit?: EmitFn<Emits>
  get emit(): EmitFn<Emits> {
    return this._emit || (this._emit = emit.bind(null, this) as EmitFn<Emits>)
  }
  // a custom element replaces it
  set emit(value: EmitFn<Emits>) {
    this._emit = value
  }
  emitted: Record<string, boolean> | null

  private _expose?: any
  get expose(): (<T extends Record<string, any> = Exposed>(
    exposed: T,
  ) => void) &
    // compatible with vdom components
    string[] {
    return this._expose || (this._expose = exposeVapor.bind(null, this))
  }
  exposed: Exposed | null
  exposeProxy: Prettify<ShallowUnwrapRef<Exposed>> | null

  // for useTemplateRef()
  refs: TypeRefs
  // for provide / inject
  provides: Record<string, any>
  // for useId
  ids: [string, number, number]
  slotOwner?: GenericComponentInstance | null
  // for suspense
  suspense: SuspenseBoundary | null
  suspenseId: number
  asyncDep: Promise<any> | null
  asyncResolved: boolean

  hasFallthrough: FallthroughKind

  // for keep-alive
  shapeFlag?: number
  // Owns raw prop/slot isolation effects for cached components.
  inputScope?: EffectScope
  // The branch scope that unmounts a cached component when disposed.
  unmountScope?: EffectScope
  $key?: any
  // Updates held back while the component-root chain ends in a pending async
  // setup child, shared by the async roots on the chain, matching VDOM.
  deferredRootUpdates?: DeferredRootUpdates

  ce?: ComponentCustomElementInterface

  // lifecycle hooks
  isMounted: boolean
  isUnmounted: boolean
  isDeactivated: boolean

  bc?: LifecycleHook // LifecycleHooks.BEFORE_CREATE
  c?: LifecycleHook // LifecycleHooks.CREATED
  bm?: LifecycleHook // LifecycleHooks.BEFORE_MOUNT
  m?: LifecycleHook // LifecycleHooks.MOUNTED
  bu?: LifecycleHook // LifecycleHooks.BEFORE_UPDATE
  u?: LifecycleHook // LifecycleHooks.UPDATED
  bum?: LifecycleHook // LifecycleHooks.BEFORE_UNMOUNT
  um?: LifecycleHook // LifecycleHooks.UNMOUNTED
  da?: LifecycleHook // LifecycleHooks.DEACTIVATED
  a?: LifecycleHook // LifecycleHooks.ACTIVATED
  rtg?: LifecycleHook // LifecycleHooks.RENDER_TRIGGERED
  rtc?: LifecycleHook // LifecycleHooks.RENDER_TRACKED
  ec?: LifecycleHook // LifecycleHooks.ERROR_CAPTURED
  sp?: LifecycleHook<() => Promise<unknown>> // LifecycleHooks.SERVER_PREFETCH

  // renderEffect creation counter for scheduler ordering.
  effectCount = 0
  // hydration: start node of this component's SSR output while its block fn
  // is running, read by useInstanceInfo().el
  hydrationStart?: Node | null

  // dev only
  setupState?: Exposed extends VaporRenderResult
    ? Record<string, any>
    : ShallowUnwrapRef<Exposed>
  devtoolsRawSetupState?: any
  hmrRerender?: () => void
  hmrReload?: (newComp: VaporComponent) => void
  propsOptions?: NormalizedPropsOptions
  emitsOptions?: ObjectEmitsOptions | null
  componentFlags?: number
  // for HMR rerender
  renderScope?: EffectScope
  // root-chain state ancestors apply through this component (v-show,
  // directives): an HMR rerender replaces the root and re-applies it before
  // the new one is inserted
  hmrRootHooks?: ((block: Block) => void)[]

  /**
   * dev only flag to track whether $attrs was used during render.
   * If $attrs was used during render then the warning for failed attrs
   * fallthrough can be suppressed.
   */
  accessedAttrs?: boolean

  // type only
  /**
   * @deprecated only used for JSX to detect props types.
   */
  declare $props: Props

  constructor(
    comp: VaporComponent,
    rawProps?: RawProps | null,
    rawSlots?: LooseRawSlots | null,
    appContext?: GenericAppContext,
    ce?: (instance: VaporComponentInstance) => void,
    scope?: EffectScope,
  ) {
    this.vapor = true
    this.uid = nextUid()
    this.type = comp
    this.parent = currentInstance

    if (currentInstance) {
      this.root = currentInstance.root
      this.appContext = currentInstance.appContext
      this.provides = currentInstance.provides
      this.ids = currentInstance.ids
    } else {
      this.root = this
      this.appContext = appContext || emptyContext
      this.provides = Object.create(this.appContext.provides)
      this.ids = ['', 0, 0]
    }

    this.block = null! // to be set
    this.scope = scope || new EffectScope(true)

    this.refs = EMPTY_OBJ as TypeRefs
    this.emitted =
      this.exposed =
      this.exposeProxy =
      this.propsDefaults =
      this.rootScopeIds =
      this.suspense =
      this.asyncDep =
        null

    // suspense related
    this.suspenseId = 0
    if (__FEATURE_SUSPENSE__ && isSuspenseEnabled) {
      const suspense = (this.suspense = currentRenderContext.suspense)
      this.suspenseId = suspense ? suspense.pendingId : 0
    }

    this.asyncResolved =
      this.isMounted =
      this.isUnmounted =
      this.isDeactivated =
        false

    // Track through the public proxies to avoid pulling generic reactive
    // handlers into pure Vapor bundles.
    this.propsValues = EMPTY_OBJ
    this.rawValues = INITIAL_RAW_VALUES
    this.propsDeps = undefined
    this.vf = VaporInstanceFlags.HAS_DYNAMIC_PROPS
    this.rawProps = rawProps || EMPTY_OBJ
    this.hasFallthrough = FallthroughKind.NONE
    this.props = (
      comp.props
        ? new Proxy({ i: this }, propsProxyHandlers)
        : isFunction(comp)
          ? this.attrs
          : EMPTY_OBJ
    ) as Props
    if (__DEV__ && isFunction(comp) && !comp.props) {
      this.accessedAttrs = true
    }

    // init slots
    const slots = normalizeRawSlots(rawSlots)
    const isolated =
      isDynamicSlotSourcesEnabled && slots
        ? isolateSlotSourcesImpl!(slots)
        : undefined
    this.rawSlots = isolated ? isolated[0] : slots || EMPTY_OBJ
    if (isolated) this.slotSources = isolated[1]

    // apply custom element special handling
    if (ce) {
      ce(this)
    }
  }

  // Parent-provided keys are needed by APIs such as useModel.
  rawKeys(): string[] {
    const vnode = isInteropEnabled && this.interopVNode
    return Object.keys(vnode ? vnode.props || EMPTY_OBJ : this.rawValues)
  }

  // Read by useInstanceInfo. `block` is not set while the block fn runs.
  rootEls(roots: Element[]): void {
    if (hasInstanceInfo) {
      if (this.block) collectRootElements(this.block, roots)
      else if (isHydrating && this.hydrationStart) {
        collectHydrationElements(this.hydrationStart, roots)
      }
    }
  }

  hydrating(): boolean {
    return hasInstanceInfo ? isHydrating && !this.isMounted : false
  }
}

export function isVaporComponent(
  value: unknown,
): value is VaporComponentInstance {
  return value instanceof VaporComponentInstance
}

function collectRootElements(block: Block, roots: Element[]): void {
  if (block instanceof Element) {
    roots.push(block)
  } else if (isVaporComponent(block)) {
    collectRootElements(block.block, roots)
  } else if (isArray(block)) {
    for (let i = 0; i < block.length; i++) collectRootElements(block[i], roots)
  } else if (
    isFragment(block) &&
    !(isTeleportEnabled && isTeleportFragment(block))
  ) {
    collectRootElements(block.nodes, roots)
  }
}

/**
 * Resolve an asset component by name before passing it to the fallback helper;
 * a string passed directly to `createComponentWithFallback` is plain element
 * fallback, not a component name.
 */
export function createAssetComponent(
  name: string,
  rawProps?: RawProps | null,
  rawSlots?: LooseRawSlots | null,
  flags?: number,
  once?: boolean,
  maybeSelfReference?: boolean,
  ns?: Namespace,
): Node | VaporComponentInstance | VaporFragment {
  return createComponentWithFallback(
    resolveComponent(name, maybeSelfReference) as VaporComponent | string,
    rawProps,
    rawSlots,
    flags,
    once,
    ns,
  )
}

/**
 * Used when a component cannot be resolved at compile time
 * and needs rely on runtime resolution - where it might fallback to a plain
 * element if the resolution fails.
 */
export function createComponentWithFallback(
  comp: VaporComponent | typeof NULL_DYNAMIC_COMPONENT | string,
  rawProps?: RawProps | null,
  rawSlots?: LooseRawSlots | null,
  flags?: number,
  once?: boolean,
  ns?: Namespace,
): Node | VaporComponentInstance | VaporFragment {
  if (comp === NULL_DYNAMIC_COMPONENT) {
    if (
      isHydrating &&
      currentHydrationNode &&
      isComment(currentHydrationNode, '')
    ) {
      const node = currentHydrationNode
      advanceHydrationNode(node)
      return node
    }
    return resolveFragmentAnchor(undefined, __DEV__ ? 'ndc' : undefined)
  }

  if (!isString(comp)) {
    return createComponent(comp, rawProps, rawSlots, flags, once)
  }

  if (comp.includes('-')) enableCustomElementProp()
  return createPlainElement(comp, rawProps, rawSlots, flags, once, ns)
}

export function createCustomElement(
  comp: string,
  rawProps?: RawProps | null,
  rawSlots?: LooseRawSlots | null,
  flags?: number,
  once?: boolean,
  ns?: Namespace,
): Element {
  enableCustomElementProp()
  return createPlainElement(comp, rawProps, rawSlots, flags, once, ns)
}

export function createPlainElement(
  comp: string,
  rawProps?: RawProps | null,
  rawSlots?: LooseRawSlots | null,
  flags: number = 0,
  once?: boolean,
  ns?: Namespace,
): Element {
  // Clear any pending v-for row scope or captured branch before rendering fallback slot children.
  setPendingRowScope()
  if (capturingBranch) setCapturingBranch()
  if (comp === 'svg') {
    ns = Namespaces.SVG
  } else if (comp === 'math') {
    ns = Namespaces.MATH_ML
  }
  const slots = isFunction(rawSlots) ? rawSlots : normalizeRawSlots(rawSlots)
  const _insertionParent = insertionParent
  const _insertionAnchor = insertionAnchor
  let hydrationCursor: HydrationCursor = false
  let el: Element
  if (isHydrating) {
    hydrationCursor = enterHydrationCursor()
    el = adoptElement(currentHydrationNode, comp, ns, !!_insertionParent)
    if (!isHydrating) {
      exitHydrationCursor(hydrationCursor)
      hydrationCursor = false
    }
  } else {
    resetInsertionState()
    el = createElement(comp, ns)
  }

  if (el.tagName === 'SELECT') syncSelectValue(el)

  // Both SINGLE_ROOT and WITH_COMMENTS inherit fallthrough attrs.
  if (flags & VaporComponentFlags.SINGLE_ROOT) {
    ;(el as any).$root = getEmptyRootMeta
  }
  if ((isKeepAliveEnabled || isTransitionEnabled) && rawProps) {
    const key = (rawProps as any).key
    if (key !== undefined) (el as any).$key = key
  }

  if (isScopeIdEnabled && (!isHydrating || isRecreatedNode(el))) {
    const ids = getCurrentScopeIds()
    if (ids) setElementScopeIds(el, ids)
  }

  if (rawProps) {
    const isSVG = ns === Namespaces.SVG
    const isFn = isFunction(rawProps)
    const inPlace = !(flags & VaporComponentFlags.DYNAMIC_PROPS)
    const staticKeys: string[] | boolean | 0 | undefined =
      isHydrating && isFn ? ((rawProps as any)._d ?? inPlace) : undefined
    let warned = false
    const setFn = () => {
      const resolved = evalProps(rawProps, undefined, inPlace)
      if (__DEV__ && !warned) {
        for (const key in resolved) {
          if (isOn(key) && isReservedProp(key)) {
            warned = true
            warn(
              `@vue:xxx per-element lifecycle events are not supported in ` +
                `Vapor mode and will be ignored on <${comp}>.`,
            )
            break
          }
        }
      }
      patchDynamicProps(el, resolved, isSVG, staticKeys)
    }
    if (once || !isFn) setFn()
    else renderEffect(setFn)
  }

  if (slots) {
    // a recreated child element (a static `is`, a custom element) has no
    // server children: they mount on the client
    if (isHydrating && isRecreatedNode(el)) {
      runWithoutHydration(() => renderPlainElementChildren(el, slots))
    } else {
      renderPlainElementChildren(el, slots)
    }
  }

  finishBlockCreation(
    el,
    undefined,
    hydrationCursor,
    _insertionParent,
    _insertionAnchor,
  )

  return el
}

function mountPlainElementChildren(
  el: Element,
  rawSlots: VaporSlot | RawSlots,
): void {
  const isFn = isFunction(rawSlots)
  let slot: VaporSlot | undefined
  if (isFn) {
    slot = rawSlots
  } else if (isDynamicSlotsEnabled && rawSlots.$) {
    const frag = new DynamicFragment(0, __DEV__ ? 'slot' : undefined)
    const prevSlots: unknown[] = []
    renderEffect(() =>
      frag.update(
        getSlot(
          rawSlots,
          'default',
          (source, i) =>
            (prevSlots[i] = stabilizeDynamicSourceValue(
              prevSlots[i] as any,
              source(),
            )),
        ),
      ),
    )
    if (!isHydrating) insert(frag, el)
    registerNestedVDOMCleanup(frag)
    return
  } else if (hasOwn(rawSlots, 'default')) {
    slot = rawSlots.default
  }
  if (slot) {
    const hydrating = isHydrating
    const block = isFn ? slot() : withSlotOwner(rawSlots, slot)
    if (hydrating) {
      if (currentMismatch) recoverBlockMismatch(block)
    } else {
      insert(block, el)
    }
    registerNestedVDOMCleanup(block)
  }
}

function renderPlainElementChildren(
  el: Element,
  rawSlots: VaporSlot | RawSlots,
): void {
  // No outlet renders an element's children: nothing inside reports to,
  // or is held by, the enclosing outlet. Nor is it a root position of the
  // Transition rendering the element.
  const outerCtx = setRenderContext(
    deriveSlotBoundary(
      isTransitionEnabled ? nestedContentContext() : currentRenderContext,
      null,
    ),
  )
  if (isHydrating) {
    hydrateElementChildren(el, mountPlainElementChildren, rawSlots)
  } else {
    mountPlainElementChildren(el, rawSlots)
  }
  setRenderContext(outerCtx)
}

export function mountComponent(
  instance: VaporComponentInstance,
  parent: ParentNode,
  anchor?: Node | null,
): void {
  if (
    __FEATURE_SUSPENSE__ &&
    isSuspenseEnabled &&
    instance.suspense &&
    instance.asyncDep &&
    !instance.asyncResolved
  ) {
    // Moving a still-pending instance, such as a keyed reorder, retries
    // `mountComponent`. `insert` relocates its already-mounted DOM without
    // registering the async dependency again.
    if (instance.vf & VaporInstanceFlags.ASYNC_DEP_REGISTERED) {
      if (instance.pendingBlock) {
        insert(instance.pendingBlock, parent, anchor)
      } else if (instance.block) {
        insert(instance.block, parent, anchor)
      }
      return
    }

    const suspense = instance.suspense
    const hydrating = isHydrating
    if (!hydrating) {
      // Keep a placeholder in the DOM while async setup is pending so
      // sibling insertion and moves use the component's current position.
      instance.block = createComment('')
      insert(instance.block, parent, anchor)
    }

    instance.vf |= VaporInstanceFlags.ASYNC_DEP_REGISTERED
    // as vdom: a ref on a component whose setup is pending does not wait
    if (flushPendingSetRef) flushPendingSetRef(instance)
    const component = instance.type
    const finishAsyncSetup = (setupResult: any): void => {
      instance.asyncResolved = true
      // handleSetupResult may invoke the render function, which creates
      // render effects that must be owned by this instance and its scope.
      const handleResult = () => {
        const prevInstance = setCurrentInstance(instance)
        const prevSub = setActiveSub()
        try {
          handleSetupResult(setupResult, component, instance)
        } finally {
          setActiveSub(prevSub)
          restoreCurrentInstance(prevInstance)
        }
      }
      try {
        const pendingBlock = hydrating ? instance.pendingBlock! : instance.block
        // Use the pending DOM's live boundary because it may have moved while
        // setup was suspended.
        const { parentNode, nextNode } = findBlockBoundary(pendingBlock)
        const renderAndMount = () => {
          handleResult()
          if (hydrating) instance.pendingBlock = undefined
          mountComponent(instance, parentNode as ParentNode, nextNode)
        }
        if (hydrating) {
          // Render in a pass of its own over the pending SSR range, the way
          // vdom hydrates an async subtree once its setup settles, so no
          // hydration state has to survive the setup's microtasks.
          hydrateNode(
            getBlockFirstNode(pendingBlock)!,
            () => {
              const hydration = enterComponentHydration(true, false, false)
              instance.hydrationStart = hydration.start
              try {
                renderAndMount()
              } finally {
                instance.hydrationStart = undefined
                exitComponentHydration(hydration, true)
              }
            },
            isInteropEnabled
              ? getInteropHydrationBoundary(instance, parentNode)
              : null,
          )
        } else {
          renderAndMount()
          if (findLastChild(instance.block)) {
            remove(pendingBlock, parentNode as ParentNode)
          } else {
            // An enclosing lazy fragment still needs an insertion point
            // when the resolved component renders no DOM.
            instance.block = [instance.block, pendingBlock]
          }
        }
      } finally {
        if (hydrating) instance.pendingBlock = undefined
      }
    }

    let state: DeferredRootUpdates | undefined
    // Owners with nothing held back are released when the root resolves.
    // Held back updates wait for one flush of the whole async root chain,
    // gated on the nearest boundary like VDOM's deferred retry.
    const release = () => {
      if (!state || state.pendingRoot !== instance) return
      state.pendingRoot = undefined
      if (!state.effects.length) {
        settleDeferredRootUpdates(state)
      } else {
        queuePostRenderEffect(state.flushJob, undefined, suspense)
      }
    }
    let parked = false
    suspense.registerDep(instance, setupResult => {
      // VDOM's retry lands ahead of the effects the root's render queues,
      // unless the boundary parked that render: then it lands behind them.
      if (parked) {
        finishAsyncSetup(setupResult)
        release()
      } else {
        release()
        finishAsyncSetup(setupResult)
      }
    })

    // a hydrating root chain is complete once its pass has committed it
    queueAfterHydration(() => {
      if ((state = deferRootChainRenderEffects(instance))) {
        instance.asyncDep!.catch(NOOP).then(() => {
          // past the callback above, unless the boundary parked it
          parked = true
          // a root that will never render still releases its owners
          if (!instance.scope.active || suspense.isUnmounted) release()
        })
      }
    })
    return
  }

  // A pending async component may be cached before its initial mount.
  if (
    isKeepAliveEnabled &&
    instance.shapeFlag! & ShapeFlags.COMPONENT_KEPT_ALIVE &&
    instance.isMounted
  ) {
    ;(instance.parent as KeepAliveInstance)!.ctx.activate(
      instance,
      parent,
      anchor,
    )
    return
  }

  // custom element style injection
  if (isCustomElementDefined) {
    const { root, type } = instance as GenericComponentInstance
    if (root!.ce && root!.ce._hasShadowRoot()) {
      root!.ce._injectChildStyle(
        type,
        instance.parent ? instance.parent.type : undefined,
      )
    }
  }

  if (__DEV__) {
    startMeasure(instance, `mount`)
  }
  if (instance.bm) invokeArrayFns(instance.bm)
  if (instance.vf & VaporInstanceFlags.HAS_VNODE_HOOKS)
    invokeComponentVNodeHook(instance, 'onVnodeBeforeMount')
  if (!isHydrating) {
    // pass the owning suspense so enter transitions are skipped while
    // mounting into a pending suspense's hidden container (vdom parity);
    // the enter runs when the resolved branch is moved into the real tree.
    insert(instance.block, parent, anchor, instance.suspense)
  }
  if (instance.m) {
    queuePostRenderEffect(instance.m!, undefined, instance.suspense)
  }
  if (instance.vf & VaporInstanceFlags.HAS_VNODE_HOOKS) {
    queuePostRenderEffect(
      () => invokeComponentVNodeHook(instance, 'onVnodeMounted'),
      undefined,
      instance.suspense,
    )
  }
  if (
    isKeepAliveEnabled &&
    instance.a &&
    (instance.shapeFlag! & ShapeFlags.COMPONENT_SHOULD_KEEP_ALIVE ||
      ((isAsyncComponentEnabled || isInteropEnabled) &&
        isKeptAliveAsyncWrapper(instance.parent)))
  ) {
    queuePostRenderEffect(instance.a, undefined, instance.suspense)
  }
  instance.isMounted = true
  if (flushPendingSetRef) flushPendingSetRef(instance)
  if (__DEV__) {
    endMeasure(instance, `mount`)
  }
  if (__DEV__ || __FEATURE_PROD_DEVTOOLS__) {
    devtoolsComponentAdded(instance)
  }
}

// A vdom KeepAlive marks the async wrapper it renders, of either mode, not
// the component the wrapper resolves to, whose activated hooks are still due
// on its first mount.
function isKeptAliveAsyncWrapper(
  parent: GenericComponentInstance | null,
): boolean {
  return !!(
    parent &&
    isAsyncWrapper(parent) &&
    (parent.vapor
      ? (parent as VaporComponentInstance).shapeFlag!
      : parent.vnode!.shapeFlag) & ShapeFlags.COMPONENT_SHOULD_KEEP_ALIVE
  )
}

/**
 * Fires a `@vue:xxx` listener of the component. It is read on firing, like
 * an emit listener. A vapor parent has no vnode to pass; a vdom parent's
 * hooks get the vnode it rendered.
 */
export function invokeComponentVNodeHook(
  instance: VaporComponentInstance,
  name: string,
): void {
  const hook = instance.rawValues[name]
  if (hook) {
    let vnode = isInteropEnabled && instance.interopVNode
    if (isInteropEnabled && isAsyncComponentEnabled) {
      // async wrappers leave their vnode to the component they resolve to
      let parent = instance.parent
      while (!vnode && parent && parent.vapor && isAsyncWrapper(parent)) {
        vnode = (parent as VaporComponentInstance).interopVNode
        parent = parent.parent
      }
    }
    callWithAsyncErrorHandling(
      hook,
      instance.parent,
      ErrorCodes.VNODE_HOOK,
      vnode ? [vnode] : undefined,
    )
  }
}

function trackDevtoolsTeleport(frag: TeleportFragment): void {
  const owner = frag.renderInstance
  if (!owner || !owner.vapor) return
  const teleports = ((owner as VaporComponentInstance).teleports ||= new Set())
  teleports.add(frag)
}

function untrackDevtoolsTeleport(frag: TeleportFragment): void {
  const owner = frag.renderInstance as VaporComponentInstance | null
  if (owner && owner.teleports) owner.teleports.delete(frag)
}

function registerUnmount(instance: VaporComponentInstance): void {
  const scope = isKeepAliveEnabled && instance.unmountScope
  onScopeDispose(() => {
    if (scope && instance.unmountScope === scope) {
      instance.unmountScope = undefined
    }
    unmountComponent(
      instance,
      undefined,
      __FEATURE_SUSPENSE__ && isSuspenseEnabled && isInteropEnabled
        ? resolveUnmountSuspense(instance.suspense)
        : instance.suspense,
    )
  }, true)
}

// Has the scope of the branch being rendered unmount the instance.
function registerScopedUnmount(
  instance: VaporComponentInstance,
  frag: DynamicFragment | undefined,
): void {
  const scope = frag ? ensureCapturedScope(frag) : getCurrentScope()
  if (instance.unmountScope === scope) return
  instance.unmountScope = scope
  if (frag) scope!.run(() => registerUnmount(instance))
  else registerUnmount(instance)
}

export function unmountComponent(
  instance: VaporComponentInstance,
  parentNode?: ParentNode,
  parentSuspense: SuspenseBoundary | null = instance.suspense,
): void {
  if (
    __FEATURE_SUSPENSE__ &&
    isSuspenseEnabled &&
    isInteropEnabled &&
    currentUnmountSuspense !== parentSuspense
  ) {
    runWithUnmountSuspense(parentSuspense, () =>
      unmountComponent(instance, parentNode, parentSuspense),
    )
    return
  }

  // Skip unmount for kept-alive components - deactivate if called from remove()
  if (
    isKeepAliveEnabled &&
    instance.shapeFlag! & ShapeFlags.COMPONENT_SHOULD_KEEP_ALIVE
  ) {
    const keepAliveCtx = getKeepAliveContext(instance.parent) as
      | KeepAliveInstance['ctx']
      | null
    if (keepAliveCtx && keepAliveCtx.isCached(instance)) {
      if (parentNode) {
        keepAliveCtx.deactivate(instance, parentSuspense)
      }
      return
    }
  }

  const pendingAsyncSetup =
    __FEATURE_SUSPENSE__ && isSuspenseEnabled
      ? !!instance.asyncDep && !instance.asyncResolved
      : false

  // the scope stops at once, while `isUnmounted` waits for the post flush
  if (instance.scope.active) {
    // Unmount hooks belong to mounted instances, plus async setup ones torn
    // down before they finish mounting (a later resolution must see the
    // stopped scope). A created but never mounted instance still owns its
    // setup effects, so disposal itself is unconditional.
    const hasLifecycle = instance.isMounted || pendingAsyncSetup
    if (__DEV__) {
      unregisterHMR(instance)
    }
    if (hasLifecycle) {
      invalidateMount(instance.m)
      if (isKeepAliveEnabled) invalidateMount(instance.a)
      if (instance.vf & VaporInstanceFlags.HAS_VNODE_HOOKS) {
        invokeComponentVNodeHook(instance, 'onVnodeBeforeUnmount')
      }
      if (instance.bum) {
        invokeArrayFns(instance.bum)
      }
    }

    if (isKeepAliveEnabled) {
      const inputScope = instance.inputScope
      if (inputScope) inputScope.stop()
    }
    instance.scope.stop()
    // vdom components in the block unmount with the vapor ones the scope
    // just unmounted: block removal only removes their DOM
    if (isInteropEnabled && isVdomFragmentEnabled) unmountVDOM(instance.block)

    if (hasLifecycle) {
      if (instance.um) {
        queuePostRenderEffect(instance.um, undefined, parentSuspense)
      }
      if (instance.vf & VaporInstanceFlags.HAS_VNODE_HOOKS) {
        queuePostRenderEffect(
          () => invokeComponentVNodeHook(instance, 'onVnodeUnmounted'),
          undefined,
          parentSuspense,
        )
      }
    }
    // as vdom: emits and error capture stay live for the unmounted hooks
    const markUnmounted: SchedulerJob = () => (instance.isUnmounted = true)
    markUnmounted.flags = SchedulerJobFlags.REQUEUE_ON_SUSPENSE_DISCARD
    queuePostRenderEffect(markUnmounted, undefined, parentSuspense)

    if ((__DEV__ || __FEATURE_PROD_DEVTOOLS__) && instance.isMounted) {
      devtoolsComponentRemoved(instance)
    }
  }

  if (__FEATURE_SUSPENSE__ && isSuspenseEnabled && pendingAsyncSetup) {
    if (instance.pendingBlock) {
      // Without parentNode this is state-only teardown. Leave the DOM intact
      // for its enclosing owner, and retain the descriptor in case a
      // subsequent Vapor block removal needs it.
      if (parentNode) {
        const pendingBlock = instance.pendingBlock
        const { parentNode: blockParent } = findBlockBoundary(pendingBlock)
        const removePending = () =>
          blockParent && remove(pendingBlock, blockParent as ParentNode)
        // as vdom removes its interrupted hydration placeholder: the adopted
        // range takes the hooks its root would, an element leaves with them
        const hooks =
          isTransitionEnabled &&
          ((instance as TransitionOptions).$transition ||
            (isInteropEnabled &&
              instance.interopVNode &&
              instance.interopVNode.transition))
        if (hooks) {
          performTransitionLeave(
            pendingBlock,
            hooks,
            removePending,
            pendingBlock instanceof Element,
          )
        } else {
          removePending()
        }
        instance.pendingBlock = undefined
      }
    } else if (instance.block instanceof Comment) {
      // CSR placeholders are component-owned, so always detach them from their
      // live parent even when VDOM owns an enclosing removal.
      const blockParent = instance.block.parentNode
      if (blockParent) {
        remove(instance.block, blockParent)
      }
    }
  } else if (parentNode && instance.block) {
    remove(instance.block, parentNode)
  }
}

function exposeVapor(
  instance: VaporComponentInstance,
  exposed: Record<string, any>,
): void {
  // a ref resolved while an async setup was pending cached the empty fallback
  instance.exposeProxy = null
  expose(instance, exposed)
}

const exposeProxyHandlers: ProxyHandler<Record<string, any>> = {
  get: (target, key) => unref(target[key as any]),
  // same as proxyRefs in vdom: assigning to an exposed ref sets its value
  set: (target, key, value, receiver) => {
    const oldValue = target[key as any]
    if (isRef(oldValue) && !isRef(value)) {
      oldValue.value = value
      return true
    }
    return Reflect.set(target, key, value, receiver)
  },
}

export function getExposed(
  instance: GenericComponentInstance,
): Record<string, any> {
  return (
    instance.exposeProxy ||
    // nothing exposed: never hand out the instance itself
    (instance.exposeProxy = new Proxy(
      markRaw(instance.exposed || {}),
      exposeProxyHandlers,
    ))
  )
}

/**
 * The shared traversal of the effective-root chain — root element
 * resolution, root scope ids, fallthrough root resolution, root-chain
 * component lookup — encoding the chain rules (teleport exclusion, slot
 * outlet breaks, comment-filtered arrays, component descent or stop) once.
 */
export interface RootChainVisitor {
  // Returning true ends the descent at this fragment.
  onDynamicFragment?: (frag: DynamicFragment) => boolean | void
  // Fired on component descent, including an entry block that is itself a
  // component. Returning true ends the descent there.
  onComponent?: (instance: VaporComponentInstance) => boolean | void
  // Fired at an interop fragment; a vnode-backed one carries the chain across
  // into vdom. Returning true ends the descent there.
  onInteropFragment?: (frag: InteropFragment) => boolean | void
  // Slot outlets break the effective-root chain (see endsRootChain).
  excludeSlotOutlets?: boolean
}

export function getRootElement(
  block: Block,
  visitor?: RootChainVisitor,
): Element | undefined {
  if (block instanceof Element) {
    return block
  }

  if (isVaporComponent(block)) {
    if (visitor) {
      if (visitor.onComponent && visitor.onComponent(block)) return
    }
    return getRootElement(block.block, visitor)
  }

  if (isFragment(block) && !(isTeleportEnabled && isTeleportFragment(block))) {
    if (visitor) {
      if (
        isInteropEnabled &&
        visitor.excludeSlotOutlets &&
        endsRootChain(block)
      ) {
        return
      }
      if (
        isDynamicFragment(block) &&
        visitor.onDynamicFragment &&
        visitor.onDynamicFragment(block)
      ) {
        return
      }
    }
    if (isInteropEnabled && isVdomFragmentEnabled && isInteropFragment(block)) {
      if (
        visitor &&
        visitor.onInteropFragment &&
        visitor.onInteropFragment(block)
      ) {
        return
      }
      // A dynamic Vapor VNode's nodes include its end anchor, which isn't
      // a second root. Follow the mounted component for the effective root.
      const vnode = block.patchVNode && block.vnode
      if (vnode && isVaporComponent(vnode.component)) {
        return getRootElement(vnode.component, visitor)
      }
    }
    return getRootElement(block.nodes, visitor)
  }

  if (isArray(block)) {
    // A multi-root array has no effective root; only a lone block alongside
    // comments can hold one (vdom comment-filtering alignment). Decided before
    // any visit: a visit to a branch has side effects.
    let single: Block | undefined
    let hasComment = false
    for (const b of block) {
      if (b instanceof Comment) hasComment = true
      else if (single) return
      else single = b
    }
    if (hasComment && single) return getRootElement(single, visitor)
  }
}

/**
 * Hooks a disposed binding left on its root chain. A kept-alive chain outlives
 * the branch render that bound it, so the next binding to register takes
 * their place.
 */
export const staleRootHooks: WeakSet<object> = new WeakSet()

export function registerRootHook<T extends object>(hooks: T[], hook: T): void {
  if (hooks.includes(hook)) return
  // replaced in place: the array may be running its hooks
  const i = isKeepAliveEnabled
    ? hooks.findIndex(h => staleRootHooks.has(h))
    : -1
  if (i < 0) hooks.push(hook)
  else hooks[i] = hook
}

function handleSetupResult(
  setupResult: any,
  component: VaporComponent,
  instance: VaporComponentInstance,
) {
  if (__DEV__) {
    pushWarningContext(instance)
  }

  if (isBlock(setupResult)) {
    instance.block = setupResult as Block
  } else if (
    __FEATURE_SUSPENSE__ &&
    isSuspenseEnabled &&
    isFunction(setupResult) &&
    instance.asyncDep
  ) {
    // An async setup hands its template back as a render closure (compiled
    // output, or hand-written like vdom) since it cannot render in a
    // continuation; render now, under the instance.
    instance.block =
      (isHydrating
        ? hydrateBlockWithErrorHandling(
            setupResult,
            instance,
            ErrorCodes.RENDER_FUNCTION,
          )
        : callWithErrorHandlingOnce(
            setupResult,
            instance,
            ErrorCodes.RENDER_FUNCTION,
          )) || []
  } else {
    if (isFunction(component) || !component.render) {
      if (__DEV__) {
        warn(
          isFunction(component)
            ? `Functional vapor component must return a block directly.`
            : `Vapor component setup() returned non-block value, and has no render function.`,
        )
      }
      // setup either threw or returned a non-block value: fall back to an
      // empty block so mount / unmount can proceed and the error can
      // propagate to parent error boundaries
      instance.block = []
    } else {
      if (__DEV__ || __FEATURE_PROD_DEVTOOLS__) {
        instance.devtoolsRawSetupState = setupResult
      }
      if (__DEV__) {
        instance.setupState = proxyRefs(setupResult)
        runDevRender(instance)
      } else {
        const setupState = component.setup
          ? proxyRefs(setupResult)
          : setupResult
        instance.block =
          callRender(component.render, instance, setupState) || []
      }
    }
  }

  applyComponentFallthrough(instance)
  if (isScopeIdEnabled && instance.rootScopeIds) {
    applyRootScopeIds(instance.block, instance.rootScopeIds)
    // only an HMR rerender takes them again
    if (!__DEV__) instance.rootScopeIds = null
  }

  if (__DEV__) {
    popWarningContext()
  }
}

// single root, inherit attrs. Gate on fallthrough *potential* only:
// attrs may be empty now and gain keys later, so emptiness is handled
// reactively inside the render effect.
export function applyComponentFallthrough(
  instance: VaporComponentInstance,
): void {
  if (instance.hasFallthrough) {
    // the debug hooks report an effect from the start
    if (__DEV__ && (instance.rtc || instance.rtg)) {
      instance.hasFallthrough = FallthroughKind.REACTIVE
    }
    // attach attrs to the root element, or to root dynamic fragments so they
    // can be (re-)applied during each branch update
    applyFallthroughAttrs(
      instance.block,
      instance,
      __DEV__ ? instance.renderScope : undefined,
    )
  }
}

// An attr applied without an effect changed: from now on, an effect applies them.
export function activateFallthroughEffect(
  instance: VaporComponentInstance,
): void {
  instance.hasFallthrough = FallthroughKind.REACTIVE
  const el = instance.block as any
  if (!el.$dprops$) el.$dprops$ = EMPTY_OBJ
  const prev = setCurrentInstance(
    instance,
    __DEV__ ? instance.renderScope : undefined,
  )
  const effect = new RenderEffect(() =>
    applyFallthroughProps(el, resolveFallthroughAttrs(instance)),
  )
  restoreCurrentInstance(prev)
  // The component's own root never lives inside a parent's slot context.
  effect.ctx = null
  effect.notify()
}

// Attach fallthrough attrs to the single root element. When the root sits
// under dynamic fragments (e.g. v-if), the attrs are (re-)applied on each
// branch update via the fragments' `fallthrough`. Slots (a Transition's
// aside) and teleports warn instead of receiving the attrs, consistent with
// VDOM behavior.
export function applyFallthroughAttrs(
  block: Block,
  owner: FallthroughOwner,
  scope?: EffectScope,
): void {
  let root: Element | undefined
  let frag: DynamicFragment | undefined
  let enclosingScope: EffectScope | undefined
  let hasSlotOutlet = false
  if (block instanceof Element) {
    root = block
  } else {
    fallthroughOwner = owner
    fallthroughScope = scope
    fallthroughFrag = undefined
    if (isInteropEnabled && isVdomFragmentEnabled) {
      fallthroughVisitor.onInteropFragment = fallthroughOnInteropFragment
    }
    if (__DEV__) fallthroughHasSlotOutlet = false
    root = getRootElement(block, fallthroughVisitor)
    frag = fallthroughFrag
    enclosingScope = fallthroughScope
    fallthroughOwner = fallthroughScope = fallthroughFrag = undefined
    if (__DEV__) hasSlotOutlet = fallthroughHasSlotOutlet
  }
  if (root) {
    if (frag) {
      // A compiler-proven no-scope branch may have rendered without a scope;
      // create one so the effect dies with the branch — parented under the
      // nearest enclosing branch scope so hierarchical pause/resume
      // (KeepAlive caching) reaches it. A slot fallback has its own scope.
      scope =
        isTransitionEnabled &&
        frag.nodes === (frag as SlotFragment).activeFallback
          ? (frag as SlotFragment).fallbackScope
          : (frag.scope ||= enclosingScope
              ? enclosingScope.run(() => new EffectScope())!
              : new EffectScope())
    }
    // slot content, which its template did not mark; the server merges the
    // attrs of a vnode clone into it, not those of a Transition
    if (isInteropEnabled && isVdomInVaporEnabled && !isVaporComponent(owner)) {
      adoptRoot(root, owner.attrs)
    } else if (isTransitionDefined && isVaporTransition(owner.type)) {
      adoptRoot(root)
    }
    // No effect for attrs that never change, nor yet for those of a direct
    // element root: `updateProps` creates it when one changes.
    if (
      owner.hasFallthrough! > FallthroughKind.REACTIVE &&
      (root === (owner as VaporComponentInstance).block ||
        !(
          (owner as VaporComponentInstance).vf &
          VaporInstanceFlags.HAS_DYNAMIC_PROPS
        ))
    ) {
      if (owner.hasFallthrough === FallthroughKind.PLAIN) {
        applyFallthroughProps(root, resolveFallthroughAttrs(owner))
      }
    } else {
      const run = () =>
        renderEffect(() =>
          applyFallthroughProps(root, resolveFallthroughAttrs(owner)),
        )
      scope ? scope.run(run) : run()
    }
  } else if (__DEV__) {
    if (
      Object.keys(resolveFallthroughAttrs(owner)).length &&
      (hasSlotOutlet ||
        // a multi-root branch
        (frag &&
          isArray(frag.nodes) &&
          frag.nodes.some(child => !(child instanceof Comment))) ||
        (isTeleportEnabled && containsTeleportFragment(block)) ||
        (!owner.accessedAttrs &&
          (block instanceof Text || (isArray(block) && block.length))))
    ) {
      warnExtraneousAttributes(owner.attrs)
    }
  }
}

let fallthroughOwner: FallthroughOwner | undefined
let fallthroughScope: EffectScope | undefined
let fallthroughFrag: DynamicFragment | undefined
let fallthroughHasSlotOutlet = false

// Shared visitor: `getRootElement` is synchronous and non-reentrant.
const fallthroughVisitor: RootChainVisitor = {
  onDynamicFragment: fallthroughOnDynamicFragment,
  // attrs fold at a component's own creation boundary
  onComponent: () => true,
}

function fallthroughOnDynamicFragment(frag: DynamicFragment): boolean | void {
  // Slot outlets warn instead of inheriting attrs, and the descent stops
  // there: slot content is rendered by the parent, so fragments inside it
  // must not take the owner — a later branch switch would re-apply from the
  // branch alone, with the slot boundary out of view.
  if (endsRootChain(frag)) {
    if (__DEV__) fallthroughHasSlotOutlet = true
    return true
  }
  // Kept even when the current branch has no element root, for future
  // branches. Attrs fold at component boundaries, so only the first owner
  // can sit on this fragment's chain.
  frag.fallthrough ||= fallthroughOwner
  if (fallthroughFrag && fallthroughFrag.scope) {
    fallthroughScope = fallthroughFrag.scope
  }
  fallthroughFrag = frag
}

// A vnode-backed child folds like a vapor component: it took the attrs as
// props at creation, and the vdom renderer owns the element they land on
// (a KeepAlive reactivation would otherwise re-apply onto cached nodes).
// A vdom-fed slot outlet is a fragment boundary like a vapor one, unless
// flattened into a Transition's child: it took the attrs at creation too.
function fallthroughOnInteropFragment(frag: InteropFragment): boolean {
  if (isSlotOutletFragment(frag)) {
    if (__DEV__ && !(frag.__vf & SLOT_FLATTENED)) {
      fallthroughHasSlotOutlet = true
    }
    return true
  }
  return !!frag.vnode
}

function containsTeleportFragment(block: Block): boolean {
  if (isTeleportFragment(block)) return true
  if (isArray(block)) {
    return block.some(
      child => !(child instanceof Comment) && containsTeleportFragment(child),
    )
  }
  return isFragment(block) && containsTeleportFragment(block.nodes)
}

interface DeferredRootUpdates {
  effects: BaseRenderEffect[]
  owners: VaporComponentInstance[]
  pendingRoot?: VaporComponentInstance
  flushJob: SchedulerJob
}

function settleDeferredRootUpdates(state: DeferredRootUpdates): void {
  const { effects, owners } = state
  state.effects = []
  state.owners = []
  for (let i = 0; i < owners.length; i++) {
    if (owners[i].deferredRootUpdates === state) {
      owners[i].deferredRootUpdates = undefined
    }
  }
  // Replay in scheduler order - an outer removal must still precede a
  // buffered inner update; stopped jobs no-op on their dirty check.
  if (effects.length > 1) {
    effects.sort((a, b) =>
      a.order !== b.order
        ? a.order - b.order
        : a.subOrder === b.subOrder
          ? 0
          : a.subOrder - b.subOrder,
    )
  }
  for (let i = 0; i < effects.length; i++) {
    const effect = effects[i]
    try {
      effect.flush()
    } catch (err) {
      handleError(
        err,
        effect.i,
        effect.i ? ErrorCodes.COMPONENT_UPDATE : ErrorCodes.SCHEDULER,
      )
    }
  }
}

function deferRootChainRenderEffects(
  instance: VaporComponentInstance,
): DeferredRootUpdates | undefined {
  const suspense = instance.suspense!
  const owners: VaporComponentInstance[] = []
  let child: Block = instance
  let owner = instance.parent
  while (owner && owner.vapor && owner.suspense === suspense) {
    const vaporOwner = owner as VaporComponentInstance
    let root = vaporOwner.block
    // Dynamic component and v-if roots use fragments in Vapor where VDOM
    // exposes the active component directly as `subTree.component`.
    while (isDynamicFragment(root) && !(root.__vf & SLOT)) {
      root = root.nodes
    }
    if (root !== child) break

    owners.push(vaporOwner)
    child = vaporOwner
    owner = vaporOwner.parent
  }

  if (!owners.length) return
  // the outermost owner holds the state, so nested async roots share it
  const holder = owners[owners.length - 1]
  let deferred = holder.deferredRootUpdates
  if (!deferred) {
    // Runs when the boundary resolves (or on the resolving tick when it
    // has no pending branch), ahead of setup-created Suspense effects.
    const flushJob: SchedulerJob = () => {
      // requeued by a discarded cycle while another one is pending
      if (suspense.pendingBranch && !suspense.isUnmounted) {
        queuePostRenderEffect(flushJob, undefined, suspense)
        return
      }
      // A resolved root may synchronously mount another pending async root.
      if (holder.deferredRootUpdates !== state || state.pendingRoot) {
        return
      }
      settleDeferredRootUpdates(state)
    }
    flushJob.flags =
      SchedulerJobFlags.REQUEUE_ON_SUSPENSE_DISCARD |
      SchedulerJobFlags.FLUSH_ON_SUSPENSE_RESOLVE
    const state: DeferredRootUpdates = {
      effects: [],
      owners: [],
      flushJob,
    }
    deferred = state
  }
  deferred.pendingRoot = instance

  for (let i = 0; i < owners.length; i++) {
    const owner = owners[i]
    if (owner.deferredRootUpdates !== deferred) {
      owner.deferredRootUpdates = deferred
      deferred.owners.push(owner)
    }
  }
  return deferred
}

// A deferred child can share the boundary held by a synchronous Vapor root.
export function getInteropHydrationBoundary(
  instance: VaporComponentInstance,
  parent: Node | null,
): Node | null {
  let owner: GenericComponentInstance | null = instance
  while (owner && owner.vapor) {
    const vnode = (owner as VaporComponentInstance).interopVNode
    if (vnode) {
      const anchor = vnode.anchor as Node
      return anchor.parentNode === parent ? anchor : null
    }
    owner = owner.parent
  }
  return null
}
