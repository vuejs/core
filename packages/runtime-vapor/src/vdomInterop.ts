import {
  type App,
  type ComponentInternalInstance,
  type ConcreteComponent,
  type DirectiveBinding,
  type ElementNamespace,
  Fragment,
  type FunctionalComponent,
  type GenericComponentInstance,
  type HydrationRenderer,
  type KeepAliveContext,
  MoveType,
  type ObjectDirective,
  type Plugin,
  type RendererInternals,
  type SchedulerJob,
  SchedulerJobFlags,
  type ShallowRef,
  type Slot,
  type Slots,
  Static,
  type SuspenseBoundary,
  type TransitionHooks,
  type TransitionState,
  type VNode,
  type VNodeArrayChildren,
  Comment as VNodeComment,
  type VNodeHook,
  type VNodeNormalizedRef,
  type VShowElement,
  type VaporInVdomInterface,
  VaporSlot as VaporSlotVNode,
  type VdomInVaporInterface,
  type VdomSlotOptions,
  type VdomSlotOutlet,
  cloneVNode,
  collectDeferredEnters,
  createCommentVNode,
  createInternalObject,
  createVNode,
  currentInstance,
  ensureHydrationRenderer,
  ensureRenderer,
  ensureValidVNode,
  filterSingleRoot,
  getComponentPublicInstance,
  getContainerType,
  getInheritedScopeIds,
  getTransitionRawChildren,
  invokeDirectiveHook,
  invokeSlotFallback,
  invokeVNodeHook,
  isAsyncWrapper,
  isEmitListener,
  isKeepAlive,
  isTeleportDisabled,
  isVNode,
  isCssVarsEnabled as isVdomCssVarsEnabled,
  isDirectivesEnabled as isVdomDirectivesEnabled,
  isHydratingEnabled as isVdomHydratingEnabled,
  isKeepAliveEnabled as isVdomKeepAliveEnabled,
  isSuspenseEnabled as isVdomSuspenseEnabled,
  isTransitionEnabled as isVdomTransitionEnabled,
  normalizeRef,
  normalizeVNode,
  onScopeDispose,
  prepareTransitionLeave,
  prepareTransitionSwitch,
  queueJob,
  queuePostFlushCb,
  queuePostRenderEffect,
  rawVaporSlotKey,
  renderSlot,
  resolveOriginalDisplay,
  resolveTransitionChild,
  resolveTransitionHooks as resolveVNodeTransitionHooks,
  restoreCurrentInstance,
  setCurrentInstance,
  setCurrentRenderingInstance,
  setTransitionHooks as setVNodeTransitionHooks,
  setVaporInteropEnabled,
  shallowReactive,
  shallowRef,
  shouldUpdateComponent,
  simpleSetCurrentInstance,
  updateHOCHostEl,
  vShowHidden,
  vShowOriginalDisplay,
  activate as vdomActivate,
  deactivate as vdomDeactivate,
  setRef as vdomSetRef,
  warn,
  warnExtraneousAttributes,
  withCtx,
} from '@vue/runtime-dom'
import {
  type EffectScope,
  effectScope,
  endBatch,
  getCurrentScope,
  setActiveSub,
  setCurrentScope,
  startBatch,
} from '@vue/reactivity'
import {
  type FallthroughOwner,
  type RootChainVisitor,
  type VaporComponent,
  VaporComponentInstance,
  VaporInstanceFlags,
  applyFallthroughAttrs,
  createComponentInternal,
  ensureSetupBoundary,
  getExposed,
  getRootElement,
  isVaporComponent,
  mountComponent,
  registerRootHook,
  resolveFallthroughAttrs,
  resolveFallthroughOwner,
  staleRootHooks,
  unmountComponent,
  withFallthroughSource,
} from './component'
import { normalizeEmitsOptions } from './componentEmits'
import { enableScopeId } from './scopeIdState'
import { isVShowEnabled } from './vShowState'
import {
  applyRootScopeIds,
  getCurrentScopeId,
  setVNodeVaporScopeIds,
} from './scopeId'
import { setVarsOnBlock } from './helpers/useCssVars'
import {
  type Block,
  type BlockFn,
  EMPTY_BLOCK,
  type TransitionBlock,
  type VaporTransitionHooks,
  getBlockFirstNode,
  insert,
  isValidBlock,
  isValidSlot,
  keepRenderedHooks,
  move,
  remove,
  unmountVDOM,
} from './block'
import {
  EMPTY_ARR,
  EMPTY_OBJ,
  NOOP,
  PatchFlags,
  ShapeFlags,
  VaporComponentFlags,
  VaporSlotFlags,
  extend,
  hasOwn,
  invokeArrayFns,
  isArray,
  isForwardedSlot,
  isFunction,
  isObject,
  isReservedProp,
  isString,
  remove as removeItem,
} from '@vue/shared'
import {
  type RawProps,
  collectInputs,
  deliverInputs,
  evalProps,
  registerAttrsProto,
} from './componentProps'
import type { RawSlots, SlotSourceCell, VaporSlot } from './componentSlots'
import {
  collectSlotSources,
  dynamicSlotsProxyHandlers,
  enableInteropDynamicSlots,
  getScopeOwner,
  getSlot,
  getSlotPropsProto,
  isolateSlotSources,
} from './componentSlots'
import { inOnce, runWithOnce, withOnce } from './once'
import {
  type BaseRenderEffect,
  RenderEffect,
  createRawRenderEffect,
  renderEffect,
} from './renderEffect'
import { initVdomOwner, runVdomOwnerContent } from './vdomSlotOwner'
import {
  createTextNode,
  parentNode,
  updateLastLocatedLogicalChild,
} from './dom/node'
import { optimizePropertyLookup } from './dom/prop'
import { hydrateVShowDisplay } from './directives/vShow'
import {
  advanceHydrationNode,
  claimAnchor,
  claimUntrackedAnchor,
  currentHydrationNode,
  currentHydrationParent,
  hydrateBlock,
  hydratingSlotFallback,
  isComment,
  isHydrating,
  isHydratingEnabled,
  isRangeEnd,
  isRangeStart,
  isRecreatedNode,
  isSingleRootHere,
  locateEndAnchor,
  locateHydrationNode,
  markUntrackedRange,
  releaseSharedRange,
  replaceComponentUnit,
  runWithoutHydration,
  setCurrentHydrationNode,
  hydrateNode as vaporHydrateNode,
  warnHydrationNodeMismatch,
} from './dom/hydration'
import {
  type DynamicFragment,
  RenderContextFragment,
  type VaporFragment,
  createSlotBoundary,
  endsRootChain,
  isDynamicFragment,
  isFragment,
  isInteropFragment,
  isSlotOutletFragment,
  isTransitionChildRoot,
  resolveFragmentAnchor,
  runWithRenderCtx,
} from './fragment'
import { SLOT_FLATTENED, SLOT_OUTLET, VDOM } from './fragmentFlags'
import { withSlotBoundary } from './slotBoundary'
import { enableSlotFragment } from './slotState'
import {
  type SlotResolutionState,
  clearSlotFallback,
  disposeSlotResolution,
  insertActiveSlotFallback,
  isHoldingSlotContent,
  leaveSlotFallback,
  markSlotResolutionDirty,
  placeSlotContent,
  recheckSlotResolution,
  resolveExposedSlotNodes,
} from './slotFragment'
import {
  type SlotFallbackRange,
  hydrateSlotFallbackRange,
  locateSlotEndAnchor,
  withHydratingSlotBoundary,
} from './dom/hydrateFragment'
import type { NodeRef } from './apiTemplateRef'
import {
  type ResolvedTransitionBlock,
  applyTransitionHooksImpl,
  claimPendingLeave,
  ensureTransitionHooksRegistered,
  findTransitionBlock,
  getTransitionElement,
  hydrateTransitionImpl,
  isValidTransitionBlock,
  markLeavingBlock,
  queuePendingLeave,
  relayTransitionHooks,
  resolveTransitionHooks,
  resumeDeferredBranches,
} from './components/Transition'
import {
  enableRelayedTransition,
  isTransitionDefined,
  isTransitionEnabled,
  isVaporTransitionHooks,
  setApplyTransitionHooks,
} from './transition'
import {
  applyGroupTransitionHooks,
  resolveTransitionBlocks,
} from './components/TransitionGroup'
import {
  interopKey,
  interopSlotsKey,
  isDynamicComponentEnabled,
  isVaporSlotOutletEnabled,
  isVdomFragmentEnabled,
  isVdomInVaporEnabled,
  setInteropEnabled,
} from './vdomInteropState'
import {
  type KeepAliveInstance,
  activate,
  deactivate,
} from './components/KeepAlive'
import {
  enableKeepAlive,
  getKeepAliveContext,
  isKeepAliveEnabled,
} from './keepAlive'
import {
  currentUnmountSuspense,
  enableSuspense,
  isSuspenseEnabled,
  resolveUnmountSuspense,
  runWithUnmountSuspense,
  takeDeferredEnters,
} from './suspense'
import {
  getAsyncWrapperInner,
  isAsyncComponentEnabled,
} from './asyncComponentState'
import { AsyncBranch } from './apiDefineAsyncComponent'
import {
  currentRenderContext,
  deriveHmrSlot,
  deriveRenderContext,
  deriveSlotBoundary,
  deriveSlotScopeIds,
  deriveSuspense,
  hmrSlotOwners,
  setRenderContext,
  withRenderContext,
} from './renderContext'

const EMPTY_VNODES = EMPTY_ARR as unknown as VNode[]

function getRawTransitionChild(vnode: VNode): VNode | undefined {
  const children = getTransitionRawChildren([vnode])
  return children.length === 1 ? children[0] : undefined
}

// runtime-core types `vnode.component` as its own instance; on a vapor vnode
// it holds the vapor instance, and that union is not nameable cross-package.
// The one cast, named.
function getVaporInstance(vnode: VNode): VaporComponentInstance {
  return vnode.component as any
}

type DirtyComponents = Map<ConcreteComponent, Set<GenericComponentInstance>>

function hasDirtySlotContent(
  slot: VNode,
  dirty: DirtyComponents,
  includeForwarded = false,
): boolean {
  const state = slot.vs && (slot.vs.state as InteropVaporSlotState | undefined)
  if (!state) return false
  for (const instances of dirty.values()) {
    for (const instance of instances) {
      if (instance.scope.active && hmrSlotOwners!.get(instance) === state) {
        return true
      }
    }
  }
  // A forwarded slot can itself contain a VNode that patches in place.
  if (includeForwarded && state.hmrUpdaters) {
    for (const frag of state.hmrUpdaters.keys()) {
      if (hasDirtyVNode(frag.vnode, dirty)) return true
    }
  }
  return false
}

function isDirtyComponent(vnode: VNode, dirty: DirtyComponents): boolean {
  const comp = vnode.component
  if (!comp || !comp.scope.active) return false
  const instances = dirty.get(vnode.type as ConcreteComponent)
  return !!instances && instances.has(comp)
}

function hasDirtyVNode(
  vnode: VNode | null | undefined,
  dirty: DirtyComponents,
): boolean {
  if (!vnode) return false
  if (vnode.type === VaporSlotVNode) {
    return hasDirtySlotContent(vnode, dirty, true)
  }
  if (isDirtyComponent(vnode, dirty)) return true
  if (vnode.shapeFlag & ShapeFlags.ARRAY_CHILDREN) {
    const children = vnode.children as VNodeArrayChildren
    for (let i = 0; i < children.length; i++) {
      const child = children[i]
      if (isVNode(child) && hasDirtyVNode(child, dirty)) return true
    }
  }
  if (__FEATURE_SUSPENSE__ && vnode.suspense) {
    return (
      hasDirtyVNode(vnode.suspense.activeBranch, dirty) ||
      hasDirtyVNode(vnode.suspense.pendingBranch, dirty)
    )
  }
  return false
}

// The renderer normalizes children in place. A shallow clone would overwrite
// the old keyed children before the diff can replace the dirty instances.
function cloneHmrChildren(children: VNodeArrayChildren): VNodeArrayChildren {
  return children.map(child => {
    if (!isVNode(child) || !isArray(child.children)) return child
    const next = cloneVNode(child)
    next.children = cloneHmrChildren(child.children)
    return next
  })
}

function clearVNodeTransition(vnode: VNode | null | undefined): void {
  if (!vnode) return
  vnode.transition = null
  const comp = vnode.component
  if (comp && !isVaporComponent(comp)) {
    clearVNodeTransition(comp.subTree)
  }
  if (vnode.shapeFlag & ShapeFlags.ARRAY_CHILDREN) {
    const children = vnode.children as VNodeArrayChildren
    for (let i = 0; i < children.length; i++) {
      const child = children[i]
      if (isVNode(child)) clearVNodeTransition(child)
    }
  }
  if (__FEATURE_SUSPENSE__ && vnode.suspense) {
    clearVNodeTransition(vnode.suspense.activeBranch)
    clearVNodeTransition(vnode.suspense.pendingBranch)
  }
}

function clearTransitionHooks(block: Block): void {
  if (isArray(block)) {
    for (let i = 0; i < block.length; i++) clearTransitionHooks(block[i])
  } else if (isVaporComponent(block)) {
    if (block.block) clearTransitionHooks(block.block)
  } else {
    ;(block as TransitionBlock).$transition = undefined
    if (isInteropFragment(block) && block.vnode) {
      clearVNodeTransition(block.vnode)
    }
    if (isFragment(block)) {
      clearTransitionHooks(block.nodes)
      if (block.getContent) {
        const content = block.getContent()
        if (content !== block.nodes) clearTransitionHooks(content)
      }
    }
  }
}

function withVdomBoundary<R>(fn: () => R): R {
  return __DEV__ && currentRenderContext.hmrSlot
    ? withRenderContext(
        deriveHmrSlot(deriveSlotBoundary(currentRenderContext, null), null),
        fn,
      )
    : withSlotBoundary(null, fn)
}

function withClearedHmrSlot<R>(fn: () => R): R {
  return __DEV__ && currentRenderContext.hmrSlot
    ? withRenderContext(deriveHmrSlot(currentRenderContext, null), fn)
    : fn()
}

function prepareInteropSlotTransition(
  frag: RenderContextFragment,
  vnode: VNode,
  previous: VNode | undefined,
  resumeAfterLeave: () => void,
  inherit?: (child: VNode) => VNode,
  delayedLeaveSource?: TransitionHooks,
): VNode | undefined {
  const transition = frag.$transition as TransitionHooks | undefined
  // TransitionGroup owns list resolution; never collapse its VDOM fragment
  // into the single branch expected by BaseTransition.
  if (transition && (transition as VaporTransitionHooks).g) return
  // Hooks inherited from VDOM BaseTransition (or across a vapor component
  // boundary) already belong to their owning Transition. Forward them through
  // the Vapor slot boundary as-is.
  if (transition && !isVaporTransitionHooks(transition)) {
    setVNodeTransitionHooks(vnode, transition)
    return
  }

  if (!transition) return
  const branch = resolveTransitionChild([vnode], true)!

  return (
    prepareTransitionSwitch(
      previous,
      // ahead of the hooks, which hold on to the vnode they are set on
      inherit ? inherit(branch) : branch,
      transition.state.props || transition.props,
      transition.state,
      transition.instance,
      resumeAfterLeave,
      delayedLeaveSource || transition,
    ) || createCommentVNode()
  )
}

// A vapor slot under a vdom Transition is the Transition's child: its
// blocks resolve their own hooks from the Transition's props/state/instance
// carried by the vnode's hooks, like a VaporTransition root does. Re-applied
// on patch (`refresh`) since the resolved hooks capture props eagerly.
function applyVaporSlotTransition(
  vnode: VNode,
  block: Block,
  refresh?: boolean,
): VaporTransitionHooks | undefined {
  if (!isTransitionEnabled) return
  if (vnode.vs && vnode.vs.group) {
    // a refresh is the group's own render's (`forEachGroupChild`)
    if (!refresh) applyGroupHooks(vnode, block)
    return
  }
  const hooks = vnode.transition
  if (!hooks) return
  if (isVaporTransitionHooks(hooks)) {
    if (!(refresh && hooks.state.isLeaving)) {
      hooks.state.root = block
      return applyTransitionHooksImpl(block, hooks, undefined, refresh)
    }
  } else {
    relayTransitionHooks(block, hooks, refresh)
  }
}

// The rows a vapor slot renders under a vdom TransitionGroup are children of
// the group: their hooks resolve from the group's props and state, keyed
// under the slot's key as vdom keys the rows of a slot fragment.
function applyGroupHooks(
  vnode: VNode,
  block: Block,
): ResolvedTransitionBlock[] {
  const { props, state, instance } = vnode.vs!.group!
  return applyGroupTransitionHooks(block, props, state, instance, undefined, {
    key: groupOwnerKey(vnode),
    slot: true,
  })
}

// vdom keys an unkeyed slot's fragment `_<name>`
function groupOwnerKey(vnode: VNode): any {
  return vnode.key != null ? vnode.key : '_' + vnode.vs!.name
}

type VaporSlotGroup = NonNullable<NonNullable<VNode['vs']>['group']>

// the vdom rows of such a slot's fallback are children of the group too
function applyGroupRowHooks(rows: VNode[], group: VaporSlotGroup): void {
  const { props, state, instance } = group
  for (let i = 0; i < rows.length; i++) {
    setVNodeTransitionHooks(
      rows[i],
      resolveVNodeTransitionHooks(rows[i], props, state, instance),
    )
  }
}

// The hooks performing a leave the vdom Transition drives keep their own
// identity (a re-entering copy early-removes the leaving one through it);
// only the mode handoff (out-in `afterLeave`, in-out `delayLeave`) is the
// vdom Transition's. Its `delayLeave` registers the leaving vnode for that
// early removal, so `markLeaving` registers what the copy looks for instead;
// a fragment relays the handoff to the vnodes performing the leave.
function forwardLeaveHandoff(
  hooks: TransitionHooks,
  from: TransitionHooks,
  markLeaving?: () => void,
): void {
  hooks.afterLeave = from.afterLeave
  const delayLeave = from.delayLeave
  hooks.delayLeave =
    delayLeave && markLeaving
      ? (el, earlyRemove, delayedLeave) => {
          delayLeave(el, earlyRemove, delayedLeave)
          markLeaving()
        }
      : delayLeave
}

// as a vdom in-out `delayLeave` registers its vnode: by type and key
function markLeavingVNode(vnode: VNode, state: TransitionState): void {
  const { leavingNodes } = state
  let nodes = leavingNodes.get(vnode.type)
  if (!nodes) {
    nodes = Object.create(null)
    leavingNodes.set(vnode.type, nodes!)
  }
  nodes![String(vnode.key)] = vnode
}

function getInteropTransitionType(vnode: VNode): VNode['type'] | undefined {
  const child = getRawTransitionChild(vnode)
  return child && child.type
}

// vdom represents an absent key as null, vapor as undefined
function vnodeKeyOf(vnode: VNode): VNode['key'] | undefined {
  return vnode.key ?? undefined
}

function getInteropTransitionElement(
  vnode: VNode | null | undefined,
): Element | undefined {
  if (!(isTransitionEnabled || isVdomTransitionEnabled) || !vnode) return
  const component = vnode.component as
    | ComponentInternalInstance
    | VaporComponentInstance
    | null
  if (isVaporComponent(component)) {
    const block = component.block && findTransitionBlock(component.block, true)
    return block && getTransitionElement(block)
  }
  // a component vnode keeps its old root in `el` while it is patched to a new
  // one, which a Transition's early leave removal relies on (as in vdom)
  if (vnode.el instanceof Element) {
    return vnode.el
  }
  if (component) {
    return getInteropTransitionElement(component.subTree)
  }
  if (vnode.type === Fragment) {
    const child = getRawTransitionChild(vnode)
    if (child) return getInteropTransitionElement(child)
  } else if (vnode.shapeFlag & ShapeFlags.TELEPORT && isArray(vnode.children)) {
    const child = resolveTransitionChild(vnode.children as VNode[])
    if (child) return getInteropTransitionElement(child)
  }
}

// The vnode's evaluated props as the child's raw props: marked for
// initInputs, and replaced on every patch so no first frame is retained.
// The hooks kept here are the ones the component fires itself; an async
// wrapper hands all its mount hooks to the component it renders.
function interopRawProps(vnode: VNode): RawProps {
  const rawProps: RawProps = {}
  const props = vnode.props
  for (const key in props) {
    if (
      !isReservedProp(key) ||
      key === 'onVnodeMounted' ||
      key === 'onVnodeBeforeUnmount' ||
      key === 'onVnodeUnmounted' ||
      (key === 'onVnodeBeforeMount' && isAsyncWrapper(vnode))
    ) {
      rawProps[key] = props[key]
    }
  }
  rawProps[interopKey] = true
  return rawProps
}

// Relayed hooks from a vdom Transition onto a vapor component (and group hooks
// from VaporTransitionGroup): keeps applyTransitionHooksImpl and transition
// mode sequencing tree-shakable when neither VaporTransition nor VaporSlot
// transitions are in the bundle.
function applyRelayedTransitionHooks(
  block: Block,
  hooks: VaporTransitionHooks,
): VaporTransitionHooks {
  if (hooks.g) {
    hooks.g(block)
    return hooks
  }
  relayTransitionHooks(block, hooks)
  return hooks
}

// mounting vapor components and slots in vdom
const vaporInteropImpl = {
  applyCssVars(vnode, vars) {
    if (!isVdomCssVarsEnabled) return
    // a vapor slot rendered in vdom holds its block on the vnode
    setVarsOnBlock(
      (isVdomInVaporEnabled && vnode.vb) || getVaporInstance(vnode).block,
      vars,
    )
  },
  mount(
    vnode,
    container: ParentNode,
    anchor: Node | null,
    parentComponent,
    parentSuspense,
  ) {
    const selfAnchor = (vnode.anchor = createTextNode())
    vnode.el = selfAnchor
    container.insertBefore(selfAnchor, anchor)
    const prev = currentInstance
    simpleSetCurrentInstance(parentComponent)

    const rawProps = interopRawProps(vnode)
    const slotsRef = shallowRef(normalizeInteropSlots(vnode.children))
    // `interopSlotsKey` keeps direct <slot> outlets on the VDOM slot path
    // (createSlot reads it); `$` exposes live slot keys to Vapor useSlots() /
    // dynamic forwarding. The symbol key is invisible to string-keyed slot
    // enumeration, so no defineProperty hiding is needed.
    const rawSlots = {
      $: [new Proxy(slotsRef, interopSlotsSourceHandlers)],
      [interopSlotsKey]: slotsRef,
    } as any as RawSlots

    const prevCtx = currentRenderContext
    if (__FEATURE_SUSPENSE__ && isSuspenseEnabled && parentSuspense) {
      setRenderContext(deriveSuspense(prevCtx, parentSuspense))
    }
    // A vdom Transition's hooks reach vapor: register the transition runtime
    // they apply through (`isTransitionEnabled` from here on, under which
    // every transition path below runs). Before the block renders: its
    // outlets sequence under the hooks.
    if (isVdomTransitionEnabled && vnode.transition) {
      enableRelayedTransition(applyRelayedTransitionHooks)
    }

    // @ts-expect-error
    const instance = (vnode.component = createComponentInternal(
      vnode.type as any as VaporComponent,
      rawProps,
      rawSlots,
      VaporComponentFlags.DYNAMIC_PROPS,
      undefined,
      (parentComponent ? parentComponent.appContext : vnode.appContext) as any,
      true,
    ) as VaporComponentInstance)
    // read by vdom's shouldUpdateComponent to skip listener-only prop changes
    instance.emitsOptions = normalizeEmitsOptions(instance.type)
    const vnodeHookState = ensureVNodeHookState(instance, vnode)
    const scopeIds = getInheritedScopeIds(vnode, parentComponent)
    if (vnode.slotScopeIds) scopeIds.unshift(...vnode.slotScopeIds)
    if (vnode.scopeId) scopeIds.unshift(vnode.scopeId)
    if (scopeIds.length) applyRootScopeIds(instance, scopeIds)

    // copy the shape flag from the vdom component if inside a keep-alive
    if (isKeepAliveEnabled && parentComponent && isKeepAlive(parentComponent)) {
      instance.shapeFlag = vnode.shapeFlag
    }

    if (isTransitionEnabled && vnode.transition) {
      // Async setup resolves the block after interop mount. Apply the latest
      // hooks once the block exists, before it is inserted by mountComponent.
      ;(instance.bm ||= []).push(() => {
        const transition = instance.interopVNode!.transition
        if (transition) relayTransitionHooks(instance.block, transition)
      })
    }

    setRenderContext(prevCtx)

    // a pending async setup mounts once it settles, with whatever the parent
    // handed it meanwhile
    const pendingSetup = isPendingInteropSetup(instance)
    // vdom resolves a template ref through `exposed` and otherwise falls back
    // to the public proxy, which a vapor instance does not have. An async
    // setup may still call `expose()` until it settles.
    registerAfterInteropSetup(instance, pendingSetup, () => {
      if (!instance.exposed) instance.exposed = {}
    })
    setVNodeEl(vnode, instance, !pendingSetup && resolveInteropRootEl(instance))
    const asyncWrapper = isAsyncWrapper(vnode)
    const vnodeHooks = asyncWrapper ? null : vnode.props
    if (
      pendingSetup ||
      ((isVdomDirectivesEnabled || isVShowEnabled) && vnode.dirs) ||
      (vnodeHooks && vnodeHooks.onVnodeBeforeMount)
    ) {
      registerAfterInteropSetup(instance, pendingSetup, () => {
        // `bm` runs after the component's own beforeMount hooks, once the
        // block exists and before it is inserted
        ;(instance.bm ||= []).push(() => {
          // the input the component mounts with
          const mountVNode = instance.interopVNode!
          const hooks = asyncWrapper ? null : mountVNode.props
          if (pendingSetup) syncVNodeEl(mountVNode, instance)
          // align with VDOM: vnode beforeMount runs before directive created/beforeMount.
          invokeInteropVNodeHook(
            instance,
            hooks && hooks.onVnodeBeforeMount,
            mountVNode,
          )
          if (!(isVdomDirectivesEnabled || isVShowEnabled) || !mountVNode.dirs)
            return
          const [owner, el, handed] = resolveInteropDirsRoot(
            instance,
            vnodeHookState,
            instance,
            getInteropDirsOwner(vnodeHookState, instance, mountVNode),
          )
          if (el) {
            mountInteropDirsRoot(instance, owner, el)
            setVNodeEl(mountVNode, instance, el)
          } else if (
            __DEV__ &&
            !handed &&
            !isPendingInteropDirsRoot(owner.comp)
          ) {
            warnNonElementRootDirs()
          }
        })
        if (
          (isVdomDirectivesEnabled || isVShowEnabled) &&
          instance.interopVNode!.dirs
        ) {
          ;(instance.bum ||= []).push(() =>
            unmountInteropDirs(instance, vnodeHookState, instance),
          )
        }
      })
    }

    mountComponent(instance, container, selfAnchor)

    simpleSetCurrentInstance(prev)
  },

  update(n1, n2, shouldUpdate) {
    n2.component = n1.component
    n2.el = n1.el
    n2.anchor = n1.anchor

    const instance = getVaporInstance(n2)
    const vnodeHookState = ensureVNodeHookState(instance, n2)

    if (shouldUpdate) {
      setVNodeEl(n2, instance, getRootElement(instance))
      if (isVdomTransitionEnabled && n2.transition) {
        enableRelayedTransition(applyRelayedTransitionHooks)
      }
      if (isTransitionEnabled && n2.transition && instance.block) {
        // vdom: the patched root takes the new hooks, while one this update
        // replaces leaves with the ones it rendered with, under the old vnode
        // (which has no element for a fragment root, a slot outlet)
        const root = findTransitionBlock(instance.block, true)
        const rendered = root && root.$transition
        if (root && rendered && rendered !== n2.transition) {
          keepRenderedHooks(root, rendered)
        }
        relayTransitionHooks(instance.block, n2.transition)
        n1.el =
          getRootElement(instance, { excludeSlotOutlets: true }) || n1.anchor
      }
      updateInteropVNode(instance, vnodeHookState, n2, n1)
    }
  },

  unmount(vnode, doRemove, parentSuspense) {
    if (
      __FEATURE_SUSPENSE__ &&
      isSuspenseEnabled &&
      currentUnmountSuspense !== parentSuspense
    ) {
      runWithUnmountSuspense(parentSuspense, () =>
        vaporInteropImpl.unmount(vnode, doRemove, parentSuspense),
      )
      return
    }

    const container = doRemove ? vnode.anchor!.parentNode : undefined
    const instance = getVaporInstance(vnode)
    // removed after this, by removeUnmountedVNode
    const deferred =
      isVdomFragmentEnabled &&
      !doRemove &&
      !!deferredRoots &&
      deferredRoots.includes(vnode)
    let startAnchor: Node | undefined
    if (instance) {
      startAnchor = componentStartAnchors.get(instance)
      if (isTransitionEnabled && vnode.transition) {
        // vdom finds the leave callback of a leaving child on its `el`, to
        // remove it early: a slot root has no element of its own
        vnode.el = getInteropTransitionElement(vnode) || vnode.el
      }
      const prevSub = setActiveSub()
      try {
        unmountComponent(instance, container, parentSuspense)
      } finally {
        setActiveSub(prevSub)
      }
      if (!doRemove && !instance.block && !deferred) {
        // VDOM retains the enclosing range through vnode.el and vnode.anchor.
        instance.pendingBlock = undefined
      }
    } else if (isVdomInVaporEnabled && vnode.vb) {
      if (deferred) {
        // only the state of what the slot rendered: the outlet itself stays
        // for the removal, with the leave it runs
        stopVaporSlotScope(vnode)
        const vb = vnode.vb
        if (isFragment(vb)) {
          // hidden while a fallback shows
          const content = vb.getContent!()
          if (content !== vb.nodes) unmountVDOM(content)
          unmountVDOM(vb.nodes)
        }
        return
      }
      const anchor = vnode.anchor as Node | null
      // The slot's own start node, or the opening marker `hydrateSlot()`
      // records for VDOM SSR slot fragments, while vnode.anchor points at the
      // closing one.
      if (vnode.el && vnode.el !== anchor) {
        startAnchor = vnode.el as Node
      }
      // Fragment child unmounts invoke VaporSlot with doRemove = false, so the
      // renderer does not pass us a container. Most slot blocks can still
      // clean themselves up without it, but KeepAlive needs the host container
      // to remove its current block and reach nested Teleport cleanup.
      const blockContainer =
        container ||
        (isKeepAliveEnabled && needsHostParentForRemove(vnode.vb)
          ? ((anchor && anchor.parentNode) as ParentNode)
          : undefined)
      // a leave driven by the vdom Transition: the vnode's hooks carry its
      // mode handoff
      const transition = isTransitionEnabled ? vnode.transition : undefined
      const child = transition && findTransitionBlock(vnode.vb)
      const hooks = child && child.$transition
      if (hooks) {
        forwardLeaveHandoff(
          hooks,
          transition,
          // hooks relayed through a vdom component carry no state: the
          // Transition registers the vnode of that component itself
          child instanceof Element && hooks.state
            ? () => markLeavingBlock(child, hooks.state)
            : undefined,
        )
      }
      if (!doRemove && isTransitionEnabled && vnode.vs!.group) {
        // The removal of the group's element takes the rows in it along, as
        // it does vdom's, without a leave; a row rendered elsewhere (a
        // Teleport's) still leaves. Before the scope stops, which may already
        // remove rows.
        const parent = anchor && anchor.parentNode
        const rows = resolveTransitionBlocks(
          vnode.vb,
          undefined,
          undefined,
          true,
        )
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i]
          if (row instanceof Element && row.parentNode === parent) {
            row.$transition = undefined
          }
        }
      }
      if (isVdomDirectivesEnabled || isVShowEnabled) unmountVaporSlotDirs(vnode)
      stopVaporSlotScope(vnode)
      remove(vnode.vb, blockContainer)
      // the record vdom's in-out `delayLeave` kept for this vnode: nothing
      // early-removes through it, the leaver registered itself
      if (hooks && isVaporTransitionHooks(transition)) {
        const record = transition.state.leavingNodes.get(vnode.type)
        const key = String(vnode.key)
        if (record && record[key] === vnode) delete record[key]
      }
    }
    if (doRemove) {
      if (startAnchor) {
        const parent = startAnchor.parentNode
        if (parent) {
          remove(startAnchor, parent)
        }
      }
      const anchor = vnode.anchor as Node
      // `container` is captured before unmount starts, but the unmount above
      // may already remove or move this anchor. Only remove it if it is still
      // attached, using its current parent instead of the stale snapshot.
      const parent = anchor.parentNode
      if (parent) {
        remove(anchor, parent)
      }
    }
  },

  /**
   * vapor slot in vdom
   */
  slot(
    n1: VNode | null,
    n2: VNode,
    container: ParentNode,
    anchor: Node | null,
    parentComponent,
    parentSuspense,
    slotScopeIds,
  ) {
    if (!isVdomInVaporEnabled) return
    if (!n1) {
      // mount
      const slotBlock = renderVaporSlot(
        n2,
        parentComponent,
        parentSuspense,
        slotScopeIds,
      )
      const selfAnchor = createTextNode()
      // Like a vdom Fragment, the vnode starts on a node of its own: vdom
      // places a sibling entering ahead of it before `el`.
      insert((n2.el = createTextNode()), container, anchor)
      insert((n2.anchor = selfAnchor), container, anchor)
      applyVaporSlotTransition(n2, (n2.vb = slotBlock))
      insert(slotBlock, container, selfAnchor, parentSuspense)
    } else {
      // update
      // An outlet and its flattened content can share the same slot function.
      // Only content has attrs (even when empty), and component roots bind
      // their fallthrough source at mount.
      const dirty =
        __DEV__ && ensureRenderer().internals.getHmrDirtyComponents!()
      const isHmrRemount = __DEV__ && dirty && hasDirtySlotContent(n1, dirty)
      const needsRemount =
        !n1.vs ||
        !n2.vs ||
        !n1.vs.slot ||
        !n2.vs.slot ||
        n2.vs.slot !== n1.vs.slot ||
        !!n1.vs.attrs !== !!n2.vs.attrs ||
        isHmrRemount
      if (needsRemount) {
        const selfAnchor = n1.anchor as Node
        const parent = selfAnchor.parentNode as ParentNode
        // remove old vapor block
        if (isVdomDirectivesEnabled || isVShowEnabled) unmountVaporSlotDirs(n1)
        stopVaporSlotScope(n1)
        if (isHmrRemount && isTransitionEnabled) {
          clearTransitionHooks(n1.vb!)
        }
        remove(n1.vb!, parent)
        const slotBlock = renderVaporSlot(
          n2,
          parentComponent,
          parentSuspense,
          slotScopeIds,
        )
        n2.el = n1.el
        n2.anchor = selfAnchor
        n2.vb = slotBlock
        if (isHmrRemount) {
          insert(slotBlock, parent, selfAnchor, parentSuspense)
          applyVaporSlotTransition(n2, slotBlock)
        } else {
          applyVaporSlotTransition(n2, slotBlock)
          insert(slotBlock, parent, selfAnchor, parentSuspense)
        }
      } else {
        const vs1 = n1.vs!
        const vs2 = n2.vs!
        n2.el = n1.el
        n2.anchor = n1.anchor
        n2.vb = n1.vb
        vs2.scope = vs1.scope
        if (isVdomDirectivesEnabled || isVShowEnabled)
          updateVaporSlotDirs(n1, n2)
        runVdomOwnerContent(parentComponent, () => {
          ;(vs2.ref = vs1.ref)!.value = vs2.props || n2.props
          syncInteropVaporSlotState(n1, n2)
        })
        if (__DEV__ && dirty) {
          const updaters = (vs2.state as InteropVaporSlotState).hmrUpdaters
          if (updaters && updaters.size) {
            queueJob(
              () => {
                for (const [frag, update] of updaters) {
                  if (hasDirtyVNode(frag.vnode, dirty)) update()
                }
              },
              parentComponent ? parentComponent.uid : undefined,
              false,
              Infinity,
            )
          }
        }
        applyVaporSlotTransition(n2, n2.vb, true)
      }
    }
  },

  move(
    vnode,
    container: ParentNode,
    anchor: Node | null,
    moveType,
    parentSuspense,
  ) {
    const block = (isVdomInVaporEnabled && vnode.vb) || (vnode.component as any)
    const endAnchor = vnode.anchor as Node
    // A slot's own start node or the opening marker of its hydrated range, or
    // the start node of a component without a single root element
    const startAnchor =
      isVdomInVaporEnabled && vnode.vb
        ? vnode.el
        : componentStartAnchors.get(block)
    if (startAnchor && startAnchor !== endAnchor) {
      move(
        startAnchor as Node,
        container,
        anchor,
        moveType,
        undefined,
        parentSuspense,
      )
    }
    // Moving a slot can create a start anchor. setVNodeEl uses the end
    // anchor's parent to place it, so move the end into the destination first.
    move(endAnchor, container, anchor, moveType, undefined, parentSuspense)
    move(block, container, endAnchor, moveType, undefined, parentSuspense)
  },

  hydrate(
    vnode,
    node: Node,
    container: ParentNode,
    anchor: Node | null,
    parentComponent,
    parentSuspense,
  ) {
    // Only createVaporSSRApp / createSSRApp enable hydration (deferred
    // hydration included). In CSR (createApp/createVaporApp +
    // vaporInteropPlugin) both stay false, so this logic is tree-shaken.
    if (!isHydratingEnabled && !isVdomHydratingEnabled) return
    vaporHydrateNode(node, () => {
      this.mount(vnode, container, anchor, parentComponent, parentSuspense)
    })
    // bounds the component's own hydration, then holds no SSR position
    claimUntrackedAnchor(vnode.anchor as Node)
    // the vdom components this one is the root of adopted the node the server
    // rendered first, which can be a marker before the root
    updateHOCHostEl(
      { vnode, parent: parentComponent, suspense: parentSuspense },
      vnode.el,
    )
  },

  hydrateSlot(
    vnode,
    node: Node,
    parentComponent,
    parentSuspense,
    slotScopeIds,
  ) {
    if (
      !isVdomInVaporEnabled ||
      (!isHydratingEnabled && !isVdomHydratingEnabled)
    )
      return node
    // `<!--[!-->`: the server rendered the fallback of the slot's own outlet in
    // its place. Otherwise it may have rendered nothing for the slot: the
    // cursor rests on the close marker of the slot's own empty range, or of
    // the vdom fragment it ends. Either way the slot itself has nothing to
    // adopt, and an empty branch inside must not take that marker for its own
    // anchor: mount in place.
    const isFallbackRange = isComment(node, '[!')
    const close = isFallbackRange
      ? locateEndAnchor(node)!
      : isRangeEnd(node)
        ? node
        : isRangeStart(node) && node.nextSibling && isRangeEnd(node.nextSibling)
          ? node.nextSibling
          : null
    if (close) {
      const ownsRange = close !== node
      mountSlotWithoutHydration(
        vnode,
        ownsRange ? node : null,
        close,
        parentComponent,
        parentSuspense,
        slotScopeIds,
        isFallbackRange ? { first: node.nextSibling!, close } : undefined,
      )
      return ownsRange ? close.nextSibling : close
    }
    const container = parentNode(node)!
    let createdAnchor = false
    let resumeNode: Node | null = null
    // content rendered bare starts on a node of its own, as a mounted slot's
    const start = isRangeStart(node)
      ? null
      : claimUntrackedAnchor(createTextNode())
    if (start) container.insertBefore(start, node)
    vaporHydrateNode(node, () => {
      if (isVdomTransitionEnabled && vnode.transition) {
        ensureTransitionHooksRegistered()
      }
      const performAppear =
        isTransitionEnabled && vnode.transition
          ? hydrateTransitionImpl(parentSuspense)
          : undefined
      vnode.vb = renderVaporSlot(
        vnode,
        parentComponent,
        parentSuspense,
        slotScopeIds,
      )
      const hooks = applyVaporSlotTransition(vnode, vnode.vb)
      if (performAppear && hooks) performAppear(vnode.vb, hooks)
      let anchor = currentHydrationNode
      // a range around the slot's content only: a bare slot's content may
      // open with a range of its own, and the cursor rest on a close outside
      // the slot's host
      const wrapped =
        isRangeStart(node) &&
        !!anchor &&
        isRangeEnd(anchor) &&
        locateEndAnchor(node) === anchor
      // An unwrapped slot has no SSR-owned boundary. The hydration cursor is
      // only where VDOM should resume and may belong to the next sibling, so
      // create a dedicated self anchor matching the mount path.
      if (!wrapped) {
        createdAnchor = true
        resumeNode = anchor && parentNode(anchor) === container ? anchor : null
        anchor = claimUntrackedAnchor(createTextNode())
        container.insertBefore(anchor, resumeNode)
      }
      // VDOM SSR wraps slot output in fragment anchors. Keep that range on the
      // VaporSlot vnode so enabled Teleport removal can dispose both anchors.
      vnode.el = wrapped ? node : start || anchor
      vnode.anchor = anchor
    })
    // The created anchor is a client-only node; returning it would make
    // hydrateChildren() treat it as an unclaimed server-rendered child.
    if (createdAnchor) return resumeNode
    // For fragment-wrapped slot content (`<!--[-->...<!--]-->`), return the
    // node after the end anchor to avoid hydrateChildren() treating `<!--]-->`
    // as an extra child of the current container.
    return (vnode.anchor as Node).nextSibling
  },

  hydrateSlotOutlet(
    outlet,
    open: Comment,
    parentComponent,
    parentSuspense,
    slotScopeIds,
  ) {
    if (
      !isVdomInVaporEnabled ||
      (!isHydratingEnabled && !isVdomHydratingEnabled)
    ) {
      return open.nextSibling
    }
    return hydrateOutletFallback(
      outlet.children as VNode[],
      open.nextSibling!,
      locateEndAnchor(open)!,
      0,
      parentComponent,
      parentSuspense,
      slotScopeIds,
    )
  },

  attachSlotOutlet,

  // reached through runtime-core's `setTransitionHooks`: by a vdom Transition
  // (registering the vapor transition runtime, see `mount`), or by the interop
  // relaying a VaporTransition's hooks through a vdom component
  setTransitionHooks(component, hooks) {
    if (isVdomTransitionEnabled) {
      enableRelayedTransition(applyRelayedTransitionHooks)
    }
    if (!isTransitionEnabled) return
    const root = relayTransitionHooks((component as any).block, hooks)
    // a handoff the vdom Transition installs supersedes what it rendered with
    if (root) root.$rendered = undefined
  },

  getTransitionElement: getInteropTransitionElement,

  setSlotRef: setVaporSlotRef,

  // only vdom's TransitionGroup calls it: dead under the flag its export sets
  forEachGroupChild(vnode, cb) {
    if (!isVdomTransitionEnabled) return
    if (vnode.component) {
      // VDOM wrappers share the Vapor root's start anchor. Only follow the
      // component chain: a VDOM fragment or Teleport isn't a row element.
      let component: ComponentInternalInstance | null = vnode.component
      while (component) {
        if (isVaporComponent(component)) {
          const el = getRootElement(component)
          if (el) cb(el, vnode)
          return
        }
        component = component.subTree.component
      }
      return
    }
    if (!isVdomInVaporEnabled) return
    ensureTransitionHooksRegistered()
    const handOver = (el: Node | null | undefined) => {
      if (el && el.nodeType === 1) cb(el)
    }
    const children = applyGroupHooks(vnode, vnode.vb)
    for (let i = 0; i < children.length; i++) {
      const child = children[i]
      if (
        isInteropFragment(child) &&
        child.vnode &&
        child.vnode.type === Fragment
      ) {
        // the rows of the slot's fallback, vdom children of the group
        const rows = child.vnode.children as VNode[]
        applyGroupRowHooks(rows, vnode.vs!.group!)
        for (let j = 0; j < rows.length; j++) handOver(rows[j].el as Node)
      } else if (isValidTransitionBlock(child) && child.$transition) {
        handOver(getTransitionElement(child))
      }
    }
  },

  hasTransitionChild(vnode) {
    return (
      (isTransitionEnabled || isVdomTransitionEnabled) &&
      !!(isVdomInVaporEnabled && vnode.vb
        ? findTransitionBlock(vnode.vb)
        : findTransitionBlock(getVaporInstance(vnode).block, true))
    )
  },

  // only vdom's Suspense calls it: dead under the flag its export sets
  enterDeferred(suspense, enters) {
    if (!isVdomSuspenseEnabled) return
    const targets = takeDeferredEnters(suspense)
    if (!targets) return
    // the pending branch sits in the hidden container until the move; what
    // left it was unmounted, what sits right under it is a root the move
    // enters itself (vdom's isRoot)
    const container = suspense.hiddenContainer as ParentNode
    for (const target of targets) {
      if (target instanceof Element) {
        const transition = (target as TransitionBlock).$transition
        if (
          transition &&
          !transition.persisted &&
          target.parentNode !== container &&
          container.contains(target)
        ) {
          transition.beforeEnter(target)
          enters.push(() => transition.enter(target))
        }
      } else {
        const vnode = target.vnode
        const el = vnode && (vnode.el as Node | null)
        if (el && container.contains(el)) {
          collectDeferredEnters(vnode, enters, el.parentNode === container)
        }
      }
    }
  },

  // only vdom's KeepAlive calls these: dead under the flag its export sets
  activate(
    vnode,
    container: ParentNode,
    anchor: Node | null,
    parentComponent,
    parentSuspense,
  ) {
    if (!isVdomKeepAliveEnabled) return
    const cached = (parentComponent.ctx as KeepAliveContext).getCachedComponent(
      vnode,
    )
    vnode.el = cached.el
    vnode.component = cached.component
    vnode.anchor = cached.anchor
    const instance = getVaporInstance(vnode)
    const vnodeHookState = ensureVNodeHookState(instance, vnode)
    const rootEl = getRootElement(instance)
    setVNodeEl(vnode, instance, rootEl)
    if (
      __DEV__ &&
      (isVdomDirectivesEnabled || isVShowEnabled) &&
      vnode.dirs &&
      !rootEl
    )
      warnNonElementRootDirs()
    const shouldUpdate = shouldUpdateComponent(cached, vnode)
    if (shouldUpdate) {
      updateInteropVNode(instance, vnodeHookState, vnode, cached)
    }
    const endAnchor = vnode.anchor as Node
    const startAnchor = componentStartAnchors.get(instance)
    if (startAnchor) insert(startAnchor, container, anchor)
    insert(endAnchor, container, anchor)
    activate(instance, container, endAnchor, parentSuspense)
  },

  deactivate(vnode, container: ParentNode, parentSuspense) {
    if (!isVdomKeepAliveEnabled) return
    const instance = getVaporInstance(vnode)
    const endAnchor = vnode.anchor as Node
    const startAnchor = componentStartAnchors.get(instance)
    if (startAnchor) insert(startAnchor, container)
    insert(endAnchor, container)
    deactivate(instance, container, parentSuspense, endAnchor)
  },
} satisfies VaporInVdomInterface

const vaporSlotPropsProxyHandler: ProxyHandler<
  ShallowRef<Record<string, any>>
> = {
  getPrototypeOf: getSlotPropsProto,
  get(target, key: any) {
    return target.value[key]
  },
  has(target, key: any) {
    return key in target.value
  },
  ownKeys(target) {
    return Reflect.ownKeys(target.value)
  },
  getOwnPropertyDescriptor(target, key: any) {
    if (hasOwn(target.value, key)) {
      return {
        enumerable: true,
        configurable: true,
      }
    }
  },
}

// getSlot already gives each name and owner a stable function. Cache its
// VDOM adapter there so that replacing the slot also releases the adapter.
function getVDOMSlot(target: RawSlots, key: string): Slot | undefined {
  const slot = getSlot(target, key) as (VaporSlot & { vdom?: Slot }) | undefined
  if (!slot) return
  if (slot.vdom) return slot.vdom

  const wrapped = (props?: Record<string, any>): VNode[] => {
    const vnode = renderSlot({ [key]: wrapped }, key, props)
    const vs = vnode.vs!
    // A manual call exposes content. Clone attrs fall through to the root
    // while the slot props stay with the slot.
    vs.props = vnode.props!
    vnode.props = vnode.key != null ? { key: vnode.key } : null
    vs.attrs = EMPTY_OBJ
    return [vnode]
  }
  ;(wrapped as any)[rawVaporSlotKey] = slot
  // already normalized, so VDOM slot normalization keeps it as is
  ;(wrapped as any)._n = true
  return (slot.vdom = wrapped)
}

const vaporSlotsProxyHandler: ProxyHandler<RawSlots> = {
  // normalized like VDOM slots, so passing them on as children of another
  // vnode doesn't write `_ctx` into them
  getPrototypeOf: getSlotPropsProto,
  get(target, key: string) {
    if (!isString(key) || isInternalSlotKey(key)) return target[key]
    return getVDOMSlot(target, key) || (Object.prototype as any)[key]
  },
  has(target, key) {
    return dynamicSlotsProxyHandlers.has!(target, key)
  },
  ownKeys(target) {
    return (dynamicSlotsProxyHandlers.ownKeys!(target) as string[]).filter(
      key => !isInternalSlotKey(key),
    )
  },
  getOwnPropertyDescriptor(target, key) {
    if (!isString(key) || isInternalSlotKey(key)) return
    const slot = getVDOMSlot(target, key)
    if (slot) return { configurable: true, enumerable: true, value: slot }
  },
}

let vdomHydrateNode: HydrationRenderer['hydrateNode'] | undefined

function resolveVNodeNodes(vnode: VNode, liveSlot?: boolean): Block {
  // a Suspense el is one node of its active branch: resolve the whole branch
  const branch =
    __FEATURE_SUSPENSE__ && vnode.suspense && vnode.suspense.activeBranch
  if (branch) return resolveVNodeNodes(branch)
  // Vapor component VNodes expose only their first root on `vnode.el`.
  // Use the mounted block so multi-root output keeps slot anchors and other
  // trailing anchors in the resolved block shape.
  if (vnode.component && isVaporComponent(vnode.component)) {
    const block = (vnode.component as any).block as Block | undefined
    if (block) {
      const anchor = vnode.anchor
      if (anchor) return [block, anchor as Node]
      return block
    }
  }
  // Resolve through the live block so slot content and dynamic fragments stay
  // visible. Hydrated slots also retain a VDOM-owned opening marker.
  if (isVdomInVaporEnabled && vnode.type === VaporSlotVNode && vnode.vb) {
    const { el, anchor, vb } = vnode
    if (!anchor) return vb

    return el && el !== anchor
      ? [el as Node, vb, anchor as Node]
      : [vb, anchor as Node]
  }
  // Component roots can update internally, so resolve through the current
  // subtree: a root fragment holding a vapor slot resolves live like a
  // top-level one.
  if (vnode.shapeFlag & ShapeFlags.COMPONENT) {
    const subTree = vnode.component && vnode.component.subTree
    if (subTree) {
      return resolveVNodeNodes(subTree)
    }
  }
  // Static/Fragment/Teleport vnodes represent a root range [el..anchor].
  // Empty Fragments can expose only an anchor; include it so invalid VNode
  // slot content can be removed from the DOM as a whole.
  const { type, el, anchor } = vnode
  if (
    anchor &&
    (type === Static ||
      type === Fragment ||
      (vnode.shapeFlag & ShapeFlags.TELEPORT && el && el !== anchor))
  ) {
    const start = (el && el !== anchor ? el : anchor) as Node
    // A range containing a vapor slot keeps the slot's block rather than the
    // nodes it exposes right now: what it exposes later travels with the
    // content.
    if (
      type === Fragment &&
      start !== anchor &&
      (liveSlot === undefined ? hasVaporSlot(vnode) : liveSlot)
    ) {
      const blocks: Block[] = [start]
      const children = vnode.children as VNodeArrayChildren
      for (let i = 0; i < children.length; i++) {
        blocks.push(resolveVNodeNodes(children[i] as VNode))
      }
      blocks.push(anchor as Node)
      return blocks
    }
    const nodeRange: Node[] = []
    let n: Node | null = start
    while (n) {
      nodeRange.push(n)
      if (n === anchor) break
      n = n.nextSibling
    }
    return nodeRange
  }
  return el as Block
}

// Shallow on purpose: interop node snapshots (resolveVNodeNodes) can embed
// live vapor component/fragment entries whose DOM teardown belongs to their
// own owners (the VDOM renderer / block removal). This detaches only loose
// top-level DOM nodes, recursing through arrays — never into block structures.
function removeAttachedNodes(block: Block, parent: ParentNode): void {
  if (block instanceof Node) {
    if (block.parentNode === parent) {
      remove(block, parent)
    }
  } else if (isArray(block)) {
    for (let i = 0; i < block.length; i++) {
      removeAttachedNodes(block[i], parent)
    }
  }
}

// The removal roots of the vnode unmountVNode is unmounting ahead of its DOM:
// the vapor slots and components among them keep their DOM, and its leave, for
// removeUnmountedVNode.
let deferredRoots: VNode[] | undefined

// The vnodes vdom's removal of `vnode` reaches, through components, suspense
// boundaries and a disabled Teleport, whose children stay in place.
function forEachRemovalRoot(vnode: VNode, fn: (root: VNode) => void): void {
  const { shapeFlag, component, suspense } = vnode
  if (
    shapeFlag & ShapeFlags.COMPONENT &&
    component &&
    !isVaporComponent(component)
  ) {
    forEachRemovalRoot(component.subTree, fn)
  } else if (__FEATURE_SUSPENSE__ && shapeFlag & ShapeFlags.SUSPENSE) {
    if (suspense) {
      const { activeBranch, pendingBranch } = suspense
      if (activeBranch) forEachRemovalRoot(activeBranch, fn)
      // in the DOM as well while it hydrates
      if (pendingBranch) forEachRemovalRoot(pendingBranch, fn)
    }
  } else {
    if (
      shapeFlag & ShapeFlags.TELEPORT &&
      shapeFlag & ShapeFlags.ARRAY_CHILDREN &&
      isTeleportDisabled(vnode.props)
    ) {
      const children = vnode.children as VNode[]
      for (let i = 0; i < children.length; i++) {
        forEachRemovalRoot(children[i], fn)
      }
    }
    fn(vnode)
  }
}

// Without `doRemove` only the state goes, with the vapor component rendering
// the vnode: its DOM goes with the block, through removeUnmountedVNode.
function unmountVNode(
  internals: RendererInternals,
  vnode: VNode,
  parentComponent: object | null,
  parentSuspense: SuspenseBoundary | null,
  doRemove: boolean,
): void {
  const prev = deferredRoots
  if (!doRemove) {
    const roots: VNode[] = []
    forEachRemovalRoot(vnode, root => roots.push(root))
    deferredRoots = roots
  }
  try {
    internals.um(vnode, parentComponent as any, parentSuspense, doRemove)
  } finally {
    deferredRoots = prev
  }
}

// What vdom's own removal would do, leave included.
function removeUnmountedVNode(
  internals: RendererInternals,
  vnode: VNode,
  parentNode: ParentNode,
  transition?: TransitionHooks,
): void {
  if (isTransitionEnabled && transition) {
    setVNodeTransitionHooks(vnode, transition)
  }
  forEachRemovalRoot(vnode, root => {
    const { shapeFlag } = root
    if (
      (isVdomInVaporEnabled && root.type === VaporSlotVNode) ||
      shapeFlag & ShapeFlags.COMPONENT
    ) {
      if (root.vb || root.component) {
        vaporInteropImpl.unmount(root, true, resolveUnmountSuspense(null))
      }
    } else if (shapeFlag & ShapeFlags.TELEPORT) {
      removeAttachedNodes([root.el, root.anchor] as Block, parentNode)
    } else if (root.el) {
      internals.r(root)
    }
  })
}

function trackFragmentVNodeUpdates(
  frag: VaporFragment,
  vnode: VNode,
  syncNodes: () => void,
): void {
  // an interop v-show binding exists only once a vapor v-show ran
  if (isVShowEnabled) {
    const dirs = frag.vnode && frag.vnode.dirs
    const vShow =
      dirs &&
      dirs.find(
        binding => binding.dir === interopVShow && binding.value.frag === frag,
      )
    if (vShow && (!vnode.dirs || !vnode.dirs.includes(vShow))) {
      vnode.dirs = vnode.dirs ? vnode.dirs.concat(vShow) : [vShow]
    }
  }
  // `ibu`/`iu` are the interop-internal notification channel the renderer
  // fires alongside the public vnode hooks. Assignment (never append) keeps
  // the channel single-owner: re-tracking replaces a stale callback instead
  // of accumulating, and user props stay untouched. Fresh per vnode: the
  // renderer also queues `iu` itself, and the scheduler dedupes one callback.
  vnode.ibu = () => {
    if (frag.bu) {
      invokeArrayFns(frag.bu, frag.nodes)
    }
  }
  vnode.iu = () => {
    syncNodes()
    if (frag.u) {
      invokeArrayFns(frag.u, frag.nodes)
    }
  }
}

const vShowMountPending: unique symbol = Symbol('vShowMountPending')

const enum VShowMountState {
  PENDING = 1,
  PREPARED = 1 << 1,
}

type InteropVShowElement = VShowElement & {
  [vShowMountPending]?: VShowMountState
}

type InteropVShowFragment = VaporFragment & {
  getMountSuspense?: () => SuspenseBoundary | null | undefined
}

export function isInteropVShowPending(el: VShowElement): boolean {
  return !!(
    (el as InteropVShowElement)[vShowMountPending]! & VShowMountState.PENDING
  )
}

const interopVShow: ObjectDirective<
  InteropVShowElement,
  { frag: InteropVShowFragment; apply: (nodes: Block) => void }
> & { name: 'show' } = {
  // used for prop mismatch check during hydration
  name: 'show',
  beforeMount(el, { value: { frag, apply } }, { shapeFlag, transition }) {
    if (shapeFlag & ShapeFlags.ELEMENT) {
      el[vShowMountPending] = VShowMountState.PENDING
      if (__FEATURE_SUSPENSE__) {
        const instance = frag.vnode!.component
        const suspense = instance ? instance.suspense : frag.getMountSuspense!()
        if (suspense && suspense.pendingBranch) {
          // The native mounted job may be discarded while this root stays active.
          // Keep beforeEnter's preparation if that job does run after this one.
          const release: SchedulerJob = () => {
            el[vShowMountPending]! &= ~VShowMountState.PENDING
          }
          release.flags = SchedulerJobFlags.REQUEUE_ON_SUSPENSE_DISCARD
          queuePostRenderEffect(release, undefined, suspense)
        }
      }
    }
    // Follow async and HOC roots before mounted is released by Suspense, so
    // the Vapor effect can still toggle a root in a pending hidden tree.
    frag.nodes = resolveVNodeNodes(frag.vnode!)
    apply(el)
    // A Vapor root reached through VDOM still owns enter in insertNode.
    if (
      shapeFlag & ShapeFlags.ELEMENT &&
      transition &&
      transition.persisted &&
      !el[vShowHidden]
    ) {
      el[vShowMountPending]! |= VShowMountState.PREPARED
      transition.beforeEnter(el)
    }
  },
  mounted(el, _binding, { shapeFlag, transition }) {
    if (!(shapeFlag & ShapeFlags.ELEMENT)) return
    const prepared = el[vShowMountPending]! & VShowMountState.PREPARED
    delete el[vShowMountPending]
    if (transition && transition.persisted && !el[vShowHidden]) {
      if (!prepared) transition.beforeEnter(el)
      transition.enter(el)
    }
  },
}

export function setInteropVShow(
  frag: VaporFragment,
  apply: (nodes: Block) => void,
): void {
  const vnode = frag.vnode!
  const dirs = vnode.dirs
  const owner =
    dirs &&
    dirs.find(
      binding => binding.dir === interopVShow && binding.value.frag === frag,
    )
  if (owner) {
    // every copy of the vnode shares this binding: the next v-show to resolve
    // through a slot whose owner was disposed takes it over
    if (staleRootHooks.has(owner.value.apply)) owner.value.apply = apply
    return
  }
  const binding = {
    dir: interopVShow,
    instance: null,
    value: { frag, apply },
    oldValue: undefined,
    modifiers: EMPTY_OBJ,
  }
  vnode.dirs = dirs ? dirs.concat(binding) : [binding]
  // Eager creation and hydration already rendered the root. Update the
  // renderer's copy without adding inherited bindings to render caches.
  const instance = vnode.component
  if (instance && !isVaporComponent(instance)) {
    instance.subTree = cloneVShowRoot(instance.subTree, binding)
  }
}

// The vdom root hydrated before this v-show bound to it: its style's display,
// lost to the server's `display: none`, is still in the root vnode.
export function hydrateInteropVShowDisplay(
  el: VShowElement,
  vnode: VNode,
): void {
  let instance
  while ((instance = vnode.component) && !isVaporComponent(instance)) {
    vnode = instance.subTree
    if (
      __DEV__ &&
      vnode.patchFlag > 0 &&
      vnode.patchFlag & PatchFlags.DEV_ROOT_FRAGMENT
    ) {
      vnode = filterSingleRoot(vnode.children as VNodeArrayChildren) || vnode
    }
  }
  if (vnode.el === el) {
    el[vShowOriginalDisplay] = resolveOriginalDisplay(el, vnode)
  }
}

function cloneVShowRoot(vnode: VNode, binding: DirectiveBinding): VNode {
  const cloned = cloneVNode(vnode, null, false, true)
  if (
    __DEV__ &&
    vnode.patchFlag > 0 &&
    vnode.patchFlag & PatchFlags.DEV_ROOT_FRAGMENT
  ) {
    const children = vnode.children as VNodeArrayChildren
    const root = filterSingleRoot(children, false)
    if (root) {
      const child = cloneVShowRoot(root, binding)
      cloned.children = children.map(vnode => (vnode === root ? child : vnode))
      if (vnode.dynamicChildren) {
        cloned.dynamicChildren = vnode.dynamicChildren.map(vnode =>
          vnode === root ? child : vnode,
        )
        cloned.dynamicChildren.hasOnce = vnode.dynamicChildren.hasOnce
      }
      return cloned
    }
  }
  cloned.dirs = cloned.dirs ? cloned.dirs.concat(binding) : [binding]
  const instance = cloned.component
  if (instance) {
    if (isVaporComponent(instance)) {
      ensureVNodeHookState(instance, cloned)
    } else {
      instance.vnode = cloned
      instance.subTree = cloneVShowRoot(instance.subTree, binding)
    }
  }
  return cloned
}

// The vnode takes the hooks its Transition resolves for the fragment, as a
// vdom Transition sets them on its child on every render: place() only hands
// over the ones it inserts with, and the vnode's own root changes run on
// them. A hydrating vnode takes them once mounted: the Transition performs
// the appear itself, and a directive's mounted hook would enter again.
function syncVNodeTransitionHooks(this: VaporFragment): void {
  const sync = () => {
    this.syncTransitionHooks = syncVNodeTransitionHooks
    // a leave that finished meanwhile released them
    const hooks = this.$transition
    if (hooks) setVNodeTransitionHooks(this.vnode!, hooks)
  }
  if (isHydrating) {
    // off until then: a Suspense can hold the mounted hooks past the hydration
    this.syncTransitionHooks = undefined
    const { component } = this.vnode!
    // reads the hooks current by then: a refresh may have come in meanwhile
    queuePostRenderEffect(sync, undefined, component && component.suspense)
  } else {
    sync()
  }
}

function createVNodeFragment(vnode: VNode): {
  frag: RenderContextFragment<Block>
  syncNodes: () => void
} {
  const frag = createInteropFragment(vnode)
  frag.$key = vnodeKeyOf(vnode)
  if (isTransitionEnabled || isVdomTransitionEnabled || isTransitionDefined) {
    frag.syncTransitionHooks = syncVNodeTransitionHooks
  }
  // optimistic: valid until the first sync resolves the nodes (hydration
  // starts resolved), so a host boundary never mounts its fallback ahead of
  // the content
  let resolved = isHydrating
  // reads `frag.vnode` rather than the captured argument so it follows a
  // re-clone with extra props (see mountVNode)
  const syncNodes = () => {
    frag.nodes = resolveVNodeNodes(frag.vnode!)
    resolved = true
  }
  frag.isBlockValid = componentAsValid =>
    (componentAsValid && !!(frag.vnode!.shapeFlag & ShapeFlags.COMPONENT)) ||
    (resolved ? isValidBlock(frag.nodes, componentAsValid) : true)
  trackFragmentVNodeUpdates(frag, vnode, syncNodes)
  return { frag, syncNodes }
}

/**
 * Mount a vnode as a dynamic component branch (`<component :is="vnode">`
 * in a vapor template). The KeepAlive lookup, fallthrough and hydration of
 * the vnode live here so the dynamic component only sees a block.
 */
function mountDynamicVNode(
  internals: RendererInternals,
  vnode: VNode,
  parentComponent: VaporComponentInstance | null,
  flags?: number,
  rawProps?: RawProps | null,
  once?: boolean,
): VaporFragment {
  if (!isDynamicComponentEnabled) return undefined as any
  if (parentComponent) ensureSetupBoundary(parentComponent)
  const keepAliveCtx = isKeepAliveEnabled
    ? (getKeepAliveContext(parentComponent) as KeepAliveInstance['ctx'] | null)
    : null
  if (
    keepAliveCtx &&
    !keepAliveCtx.inUncachedBranch &&
    vnode.shapeFlag & (ShapeFlags.STATEFUL_COMPONENT | ShapeFlags.SUSPENSE)
  ) {
    const cached = keepAliveCtx.getCachedComponent(
      vnode.type,
      vnode.key,
    ) as VaporFragment
    if (cached) {
      if (cached.patchVNode) cached.patchVNode(vnode)
      return cached
    }
  }
  return mountVNode(internals, vnode, parentComponent, flags, rawProps, once)
}

// Its own function so that a KeepAlive cache hit returns before the closure
// context of a mount is allocated.
function mountVNode(
  internals: RendererInternals,
  vnode: VNode,
  parentComponent: VaporComponentInstance | null,
  flags: number = 0,
  rawProps?: RawProps | null,
  once?: boolean,
): VaporFragment {
  // Props on the component merge into the vnode like vdom's
  // `createVNode(vnode, props)`; a vnode standing in as the parent's effective
  // root also inherits fallthrough attrs, as an extra source (see
  // createComponent).
  // v-once freezes the component's own props; inherited attrs stay live
  const owner = resolveFallthroughOwner(flags)
  let getExtraProps: (() => Record<string, any> | undefined) | undefined
  if (once && rawProps) {
    const frozen = collectInputs(rawProps, undefined)
    rawProps = owner ? frozen : undefined
    if (!owner) getExtraProps = () => frozen
  }
  if (owner) {
    if (rawProps) {
      rawProps = withFallthroughSource(rawProps, owner)
    } else {
      getExtraProps = () => {
        const attrs = resolveFallthroughAttrs(owner)
        return attrs === EMPTY_OBJ ? undefined : attrs
      }
    }
  }
  if (rawProps) {
    const props = rawProps
    getExtraProps = () => evalProps(props)
  }
  let suspense =
    currentRenderContext.suspense ||
    (parentComponent && parentComponent.suspense)
  // Extra props (the component's own props and inherited fallthrough attrs)
  // merge into the vnode's props the same way VDOM does it (`cloneVNode` ->
  // `mergeProps`), so mount and patch apply them natively instead of writing
  // the DOM behind the renderer's back.
  let baseVNode = vnode
  const withExtraProps = (base: VNode): VNode => {
    const cloned = cloneVNode(base, getExtraProps && getExtraProps(), true)
    // the dynamic component's key decided the branch and the KeepAlive
    // lookup; a spread `key` must not re-key the vnode behind them
    if (cloned.key !== base.key) {
      cloned.key = base.key
      cloned.props!.key = base.key ?? undefined
    }
    // a spread `ref` has no owner here either (see createVDOMComponent)
    cloned.ref = base.ref
    return cloned
  }
  // The caller can reuse this VNode; interop hooks belong to this mount only.
  const hasReactiveExtraProps = !!(getExtraProps && !(once && !owner))
  vnode = hasReactiveExtraProps
    ? cloneVNode(baseVNode)
    : withExtraProps(baseVNode)
  const { frag, syncNodes } = createVNodeFragment(vnode)
  if (__FEATURE_SUSPENSE__ && vnode.shapeFlag & ShapeFlags.ELEMENT) {
    ;(frag as InteropVShowFragment).getMountSuspense = () => suspense
  }

  const hmrSlot = __DEV__
    ? (currentRenderContext.hmrSlot as InteropVaporSlotState | null | undefined)
    : undefined
  let isMounted = false
  let mountedParentNode: ParentNode | undefined
  let mountedAnchor: Node | null = null
  // The insertion container is the authority for the element namespace: it sees
  // through component boundaries and runtime-resolved targets, which neither a
  // compile-time constant nor a plumbed parameter can. Captured once at mount
  // and reused for later patches, mirroring how VDOM closes the mount-time
  // namespace over a component's render effect.
  let namespace: ElementNamespace
  let isUnmounted = false
  // unmounted with its DOM left for the block's removal
  let isDomPending = false
  // the vnode's keep-alive flag outlives the activation, and place() also moves
  let isDeactivated = false
  const unmount = (parentNode?: ParentNode, transition?: TransitionHooks) => {
    // scope disposal and block removal can both reach this
    if (isUnmounted) {
      if (parentNode) {
        if (isDomPending) {
          isDomPending = false
          removeUnmountedVNode(internals, vnode, parentNode, transition)
        } else {
          removeAttachedNodes(resolveVNodeNodes(vnode), parentNode)
        }
        if (vnode.anchor && vnode.anchor.parentNode === parentNode) {
          remove(vnode.anchor as Node, parentNode)
        }
      }
      return
    }
    if (isTransitionEnabled && transition) {
      setVNodeTransitionHooks(vnode, transition)
    }
    const parentSuspense = resolveUnmountSuspense(suspense)
    const keepAliveCtx = isKeepAliveEnabled
      ? (getKeepAliveContext(parentComponent) as
          | KeepAliveInstance['ctx']
          | null)
      : null
    if (
      keepAliveCtx &&
      vnode.shapeFlag & ShapeFlags.COMPONENT_SHOULD_KEEP_ALIVE &&
      keepAliveCtx.deactivateInterop!(frag)
    ) {
      isDeactivated = true
      if (frag.inputScope) frag.inputScope.pause()
      const storageContainer = keepAliveCtx.getStorageContainer()
      if ((vnode.type as any).__vapor) {
        const instance = getVaporInstance(vnode)
        const endAnchor = vnode.anchor as Node
        const startAnchor = componentStartAnchors.get(instance)
        if (startAnchor) insert(startAnchor, storageContainer)
        insert(endAnchor, storageContainer)
        deactivate(instance, storageContainer, parentSuspense, endAnchor)
      } else {
        vdomDeactivate(
          vnode,
          storageContainer,
          internals,
          parentComponent as any,
          parentSuspense,
        )
      }
    } else {
      isUnmounted = true
      if (__DEV__ && hmrSlot && hmrSlot.hmrUpdaters) {
        hmrSlot.hmrUpdaters.delete(frag)
      }
      if (frag.inputScope) frag.inputScope.stop()
      // never placed: its vapor parent was discarded before it mounted
      if (!isMounted) return
      isDomPending = !parentNode
      unmountVNode(
        internals,
        vnode,
        parentComponent,
        parentSuspense,
        !!parentNode,
      )
    }

    if (vnode.anchor && parentNode && vnode.anchor.parentNode === parentNode) {
      remove(vnode.anchor as Node, parentNode)
    }
  }

  const place = (
    parentNode: ParentNode,
    anchor: Node | null,
    parentSuspense: SuspenseBoundary | null | undefined,
    transition: TransitionHooks | undefined,
    moveType = MoveType.REORDER,
  ) => {
    if (isHydrating) return
    if (parentSuspense !== undefined) suspense = parentSuspense
    const operationSuspense = suspense
    if (isKeepAliveEnabled && isDeactivated) {
      isDeactivated = false
      // entering under the hooks resolved for this switch, as vdom sets them
      // on every render: an in-out leave handed to them runs after the enter
      if (isTransitionEnabled && transition) {
        setVNodeTransitionHooks(vnode, transition)
      }
      if (frag.inputScope) frag.inputScope.resume()
      if ((vnode.type as any).__vapor) {
        const instance = getVaporInstance(vnode)
        const endAnchor = vnode.anchor as Node
        const startAnchor = componentStartAnchors.get(instance)
        if (startAnchor) insert(startAnchor, parentNode, anchor)
        insert(endAnchor, parentNode, anchor)
        activate(instance, parentNode, endAnchor, operationSuspense)
      } else {
        vdomActivate(
          vnode,
          parentNode,
          anchor,
          internals,
          parentComponent as any,
          operationSuspense,
          undefined,
          false,
        )
      }
      return
    } else {
      const prev = currentInstance
      // vdom renders with no current instance, so that `inject` in a
      // functional child falls back to its rendering instance
      simpleSetCurrentInstance(null)
      if (!isMounted) {
        if (isTransitionEnabled && transition) {
          setVNodeTransitionHooks(vnode, transition)
        }
        namespace = getContainerType(parentNode as Element)
        withClearedHmrSlot(() =>
          internals.p(
            null,
            vnode,
            parentNode,
            anchor,
            parentComponent as any,
            operationSuspense,
            namespace,
            frag.ctx.slotScopeIds,
          ),
        )
        isMounted = true
      } else {
        // move
        if (
          isTransitionEnabled &&
          transition &&
          moveType !== MoveType.REORDER
        ) {
          setVNodeTransitionHooks(vnode, transition)
        }
        internals.m(
          vnode,
          parentNode,
          anchor,
          moveType,
          parentComponent as any,
          operationSuspense,
        )
      }
      simpleSetCurrentInstance(prev)
      mountedParentNode = parentNode
      mountedAnchor = anchor
    }
    syncNodes()
    if (isMounted && frag.u) invokeArrayFns(frag.u, frag.nodes)
  }
  frag.insert = place
  frag.move = (
    parentNode,
    anchor,
    moveType,
    _parentComponent,
    parentSuspense,
    transition,
  ) => place(parentNode, anchor, parentSuspense, transition, moveType)

  const update = () => {
    // merging the extra props reads them, which the effect below tracks
    const next = withExtraProps(baseVNode)
    if (!mountedParentNode) {
      vnode = next
      trackFragmentVNodeUpdates(frag, vnode, syncNodes)
      frag.vnode = vnode
      frag.$key = vnodeKeyOf(vnode)
      return
    }
    const previous = vnode
    const dirty = __DEV__ && hmrSlot && internals.getHmrDirtyComponents!()
    const replacing = __DEV__ && dirty && isDirtyComponent(previous, dirty)
    if (__DEV__ && dirty && isArray(next.children)) {
      next.children = cloneHmrChildren(next.children)
    }
    // Like a vdom parent re-rendering it, the fresh vnode gets what vapor set
    // on the mounted one after creation; every such writer belongs here.
    if (isTransitionEnabled && frag.$transition) {
      if (__DEV__ && replacing) {
        clearVNodeTransition(previous)
        clearTransitionHooks(frag.nodes)
      } else {
        setVNodeTransitionHooks(
          next,
          contentTransitionHooks(frag, previous, next),
        )
      }
    }
    if (previous.vaporScopeIds) {
      setVNodeVaporScopeIds(next, previous.vaporScopeIds)
    }
    next.shapeFlag |=
      previous.shapeFlag &
      (ShapeFlags.COMPONENT_SHOULD_KEEP_ALIVE | ShapeFlags.COMPONENT_KEPT_ALIVE)
    vnode = next
    trackFragmentVNodeUpdates(frag, vnode, syncNodes)
    frag.vnode = vnode
    frag.$key = vnodeKeyOf(vnode)
    const prevInstance = currentInstance
    simpleSetCurrentInstance(null)
    withClearedHmrSlot(() =>
      internals.p(
        previous,
        vnode,
        mountedParentNode!,
        mountedAnchor,
        parentComponent as any,
        suspense,
        namespace,
        frag.ctx.slotScopeIds,
      ),
    )
    simpleSetCurrentInstance(prevInstance)
    syncNodes()
    if (__DEV__ && replacing) {
      if (isTransitionEnabled && frag.$transition) {
        setVNodeTransitionHooks(vnode, frag.$transition)
      }
      // A replacement mounts the new root without firing the VNode update hook.
      if (frag.u) invokeArrayFns(frag.u, frag.nodes)
    }
  }
  if (__DEV__ && hmrSlot) {
    const updaters = (hmrSlot.hmrUpdaters ||= new Map())
    updaters.set(frag, () => {
      if (isMounted && !isUnmounted && !isDeactivated) update()
    })
    onScopeDispose(() => {
      if (!isMounted) updaters.delete(frag)
    }, true)
  }
  let updateEffect: RenderEffect | undefined
  // `<component :is="vnode">` handing down a fresh vnode of its branch:
  // patch it into the mounted one, the way VDOM diffs it. A KeepAlive hit can
  // be another type (an async wrapper of the cached component); that one is
  // reused as is.
  frag.patchVNode = next => {
    if (next.type !== baseVNode.type) return
    baseVNode = next
    // the caller's effect tracks only its vnode; extra props track their own
    const prevSub = setActiveSub()
    try {
      if (updateEffect && updateEffect.active) {
        updateEffect.run()
      } else {
        update()
      }
    } finally {
      setActiveSub(prevSub)
    }
  }

  // v-once with no inherited attrs: the props never change
  if (hasReactiveExtraProps) {
    // Re-clone and let VDOM patch the change through, mirroring how a VDOM
    // parent re-renders with fresh props and fallthrough attrs. The first run
    // happens before the mount and produces the initial vnode while
    // establishing the dependency.
    // A KeepAlive hit reuses this fragment without rebinding, so the effect
    // is detached from the branch render; unmount() stops it once mounted.
    const inputScope = (frag.inputScope = effectScope(true))
    try {
      inputScope.run(() => {
        if (inOnce) {
          update()
        } else {
          updateEffect = new RenderEffect(update)
          updateEffect.run()
        }
      })
    } catch (err) {
      inputScope.stop()
      throw err
    }
    onScopeDispose(() => {
      if (!isMounted) inputScope.stop()
    }, true)
  }

  frag.remove = unmount
  if (isHydrating) {
    // a range under the cursor is the content's to read
    locateHydrationNode()
    if (
      isSingleRootHere(
        (flags &
          (VaporComponentFlags.SINGLE_ROOT |
            VaporComponentFlags.WITH_COMMENTS)) ===
          VaporComponentFlags.SINGLE_ROOT,
      )
    )
      releaseSharedRange()
    withClearedHmrSlot(() =>
      hydrateVNode(
        vnode,
        parentComponent as any,
        frag.ctx.slotScopeIds,
        suspense,
      ),
    )
    isMounted = true
    // a hydrated vnode never goes through place(), so record what a later
    // patch needs from the claimed SSR nodes
    const anchorNode = (vnode.anchor || vnode.el) as Node | null
    if (anchorNode && anchorNode.parentNode) {
      mountedParentNode = anchorNode.parentNode
      namespace = getContainerType(mountedParentNode as Element)
    }
    syncNodes()
  }
  return frag
}

// The hooks of a vnode fragment are keyed by its content's type (a raw
// fragment's single child, as vdom flattens it): content of another type takes
// that identity and resolves its own, as vdom's Transition does per render.
function contentTransitionHooks(
  frag: VaporFragment,
  previous: VNode,
  next: VNode,
): TransitionHooks {
  const hooks = frag.$transition!
  // only a fragment's content can change type under the vnode type the patch
  // keeps; relayed vdom hooks resolve nothing
  if (!(hooks as VaporTransitionHooks).state || previous.type !== Fragment) {
    return hooks
  }
  const type = getInteropTransitionType(previous)
  const nextType = getInteropTransitionType(next)
  if (type !== nextType) {
    // the identity resolved from the content, not from a component root
    if (frag.$ttype === type) frag.$ttype = nextType
    frag.vnode = next
    const fresh = resolveTransitionHooks(
      frag,
      hooks.state.props || hooks.props,
      hooks.state,
      hooks.instance,
      isVaporTransitionHooks(hooks),
    )
    fresh.delayedLeave = hooks.delayedLeave
    return (frag.$transition = fresh)
  }
  return hooks
}

/**
 * Mount vdom component in vapor
 */
interface InteropRefSlot {
  key: unknown
  rawRef: VNodeNormalizedRef | null | undefined
  // as vdom: what a function ref reads is tracked, by an effect of its own
  // that each call runs in; the effect binding the ref tracks none of it
  refEffect?: BaseRenderEffect
  refOp?: () => void
  // the ref a re-render sets on the deactivated child, until it is moved back
  pending?: () => void
}

function createVDOMComponent(
  internals: RendererInternals,
  component: ConcreteComponent,
  parentComponent: VaporComponentInstance | null,
  rawProps?: RawProps | null,
  rawSlots?: RawSlots | null,
  once?: boolean,
  inputScope?: EffectScope,
): VaporFragment {
  if (!isVdomInVaporEnabled) return undefined as any
  const hmrSlot = __DEV__ ? currentRenderContext.hmrSlot : undefined
  let suspense =
    currentRenderContext.suspense ||
    (parentComponent && parentComponent.suspense)
  // Teleport/Suspense are renderer primitives, not components with a render
  // pipeline of their own: a functional bridge (cached, a stable type) passes
  // them through the component mount path with their built-in vnode semantics
  const useBridge = !!(
    (component as any).__isTeleport || (component as any).__isSuspense
  )
  const comp = useBridge ? ensureRendererBridge(component) : component
  let propsInstance: VaporComponentInstance | undefined
  let rawValues: Record<string, any> = EMPTY_OBJ
  let refSlots: InteropRefSlot[] | undefined
  let shouldRefreshRef = false
  let refreshRefJob: SchedulerJob | undefined
  let isMounted = false
  let isUnmounted = false
  // the vnode's keep-alive flag outlives the activation, and place() also moves
  let isDeactivated = false
  const hasActiveRef = (): boolean => {
    if (refSlots) {
      for (let i = 0; i < refSlots.length; i++) {
        if (refSlots[i].rawRef) return true
      }
    }
    return false
  }
  let cells: SlotSourceCell[] | undefined
  const isolated = rawSlots && isolateSlotSources(rawSlots)
  if (isolated) {
    rawSlots = isolated[0]
    cells = isolated[1]
  }
  // inputs that can never change are delivered once, as in initInputs; a
  // kept-alive vdom child is not rebound on a cache hit
  let hasDynamicProps = !once && (!!cells || isFunction(rawProps))
  if (hasDynamicProps) inputScope ||= effectScope(true)
  const prevInstance = setCurrentInstance(parentComponent, inputScope)
  let vnode: VNode
  try {
    if (!hasDynamicProps) {
      rawValues = collectInputs(rawProps || EMPTY_OBJ, cells)
      if (cells) deliverInputs(undefined, undefined, cells)
    } else {
      const effect = createRawRenderEffect(() => {
        const prevInner = setCurrentInstance(parentComponent, inputScope)
        try {
          rawValues = evalProps(rawProps || EMPTY_OBJ, rawValues.style)
          if (cells) collectSlotSources(cells)
        } finally {
          restoreCurrentInstance(prevInner)
        }
        if (effect.active && (propsInstance || cells)) {
          const changed = deliverInputs(propsInstance, rawValues, cells)
          if (changed && hasActiveRef()) {
            shouldRefreshRef = true
            // Commit after child patches, but before ordinary post watchers.
            queuePostFlushCb(
              (refreshRefJob ||= () => {
                if (shouldRefreshRef) {
                  shouldRefreshRef = false
                  if (refSlots) {
                    const length = refSlots.length
                    const slots = length > 1 ? refSlots.slice() : refSlots
                    for (let i = 0; i < length; i++) {
                      const slot = slots[i]
                      if (slot.rawRef) {
                        trackSetRef(slot, slot.rawRef, suspense, vnode)
                      }
                    }
                  }
                }
              }),
              -1,
            )
          }
          // an async wrapper forwards props and slots only when it renders, and
          // a deferred hydration renders untracked, so re-render it like VDOM
          if (
            changed &&
            propsInstance &&
            (component as any).__asyncLoader &&
            vnode.component!.isMounted
          ) {
            vnode.component!.update()
          }
        }
      })
      effect.run()
      // every getter and descriptor turned out to be constant
      if (!effect.deps) {
        effect.stop()
        hasDynamicProps = false
      }
    }
    vnode = createVNode(comp, rawValues)
    // a `ref` in a `v-bind` object is not a template ref in Vapor, and has no
    // rendering instance to own it here; only `frag.setRef` sets one. An async
    // wrapper's is an array from the start: what it forwards the ref to
    // carries that array, an error component does not. `frag.setRef` replaces
    // it, so what was rendered keeps the ref it got; the probe of a slot ref
    // goes in and out in place (see `setVaporSlotRef`).
    vnode.ref = isAsyncWrapper(vnode) ? [] : null
  } catch (error) {
    if (inputScope) inputScope.stop()
    throw error
  } finally {
    restoreCurrentInstance(prevInstance)
  }
  const { frag, syncNodes } = createVNodeFragment(vnode)
  frag.inputScope = inputScope
  // Before mounting there is no VDOM instance scope to own these inputs.
  onScopeDispose(() => {
    if (!isMounted && inputScope) inputScope.stop()
  }, true)
  const keepAliveCtx = isKeepAliveEnabled
    ? (getKeepAliveContext(parentComponent) as KeepAliveInstance['ctx'] | null)
    : null

  // for VDOM async components, trigger cacheBlock after resolution
  if (keepAliveCtx && (component as any).__asyncLoader) {
    // a deactivated child still resolves into the cache; one torn down
    // without being kept alive, or pruned, is unmounted and stays out
    ;(component as any)
      .__asyncLoader()
      .then(() => {
        if (!isUnmounted) keepAliveCtx.cacheBlock(frag)
      })
      .catch(NOOP)
  }

  // overwrite how the vdom instance handles props
  vnode.vi = (instance: ComponentInternalInstance) => {
    if (__DEV__ && hmrSlot) {
      hmrSlotOwners!.set(instance, hmrSlot)
    }
    // The props wrapper must inherit from the Vapor parent while VDOM renders
    // without a current instance.
    const prev = currentInstance
    simpleSetCurrentInstance(parentComponent)
    // Reuse VDOM's normalized options so Options API merging stays in VDOM.
    const wrapper = (propsInstance = new VaporComponentInstance<
      Record<string, unknown>
    >(
      useBridge
        ? (comp as any)
        : {
            props: instance.propsOptions[0],
            __propsOptions: instance.propsOptions[0]
              ? instance.propsOptions
              : undefined,
          },
      undefined,
      undefined,
      parentComponent ? parentComponent.appContext : undefined,
    ))
    simpleSetCurrentInstance(prev)
    wrapper.interopVNode = vnode
    wrapper.vf |= VaporInstanceFlags.HAS_DYNAMIC_KEYS
    if (!hasDynamicProps) {
      wrapper.vf &= ~VaporInstanceFlags.HAS_DYNAMIC_PROPS
    }
    // The detached input scope follows the rendered component's lifetime.
    instance.scope.run(() => {
      onScopeDispose(() => {
        if (inputScope) inputScope.stop()
        wrapper.scope.stop()
      })
    })
    try {
      deliverInputs(wrapper, rawValues)
    } catch (error) {
      if (inputScope) inputScope.stop()
      wrapper.scope.stop()
      throw error
    }

    const attrs = createInternalObject()
    const isFilteredAttr = (key: string | symbol): boolean =>
      typeof key === 'string' &&
      (isReservedProp(key) || isEmitListener(instance.emitsOptions, key))
    instance.attrs = new Proxy(attrs, {
      get(_, key: string | symbol) {
        if (isFilteredAttr(key)) return
        return wrapper.attrs[key as any]
      },
      has(_, key: string | symbol) {
        return !isFilteredAttr(key) && key in wrapper.attrs
      },
      ownKeys() {
        return Reflect.ownKeys(wrapper.attrs).filter(
          key => !isFilteredAttr(key),
        )
      },
      getOwnPropertyDescriptor(_, key: string | symbol) {
        if (!isFilteredAttr(key) && key in wrapper.attrs) {
          return {
            enumerable: true,
            configurable: true,
          }
        }
      },
    })

    // Match VDOM's optional props behavior for functional components.
    instance.props =
      vnode.shapeFlag & ShapeFlags.FUNCTIONAL_COMPONENT && !comp.props
        ? instance.attrs
        : shallowReactive(wrapper.props)

    // like VDOM, use an internal object so the slots can be passed on as
    // children of another vnode
    instance.slots = rawSlots
      ? new Proxy(rawSlots, vaporSlotsProxyHandler)
      : createInternalObject()

    // async wrappers create the inner component with `vnode.children`
    if ((component as any).__asyncLoader && rawSlots) {
      vnode.children = instance.slots
      vnode.shapeFlag |= ShapeFlags.SLOTS_CHILDREN
    }
  }

  let isDomRemoved = false
  // unmounted with its DOM left for the block's removal
  let isDomPending = false
  const removeDom = (parentNode?: ParentNode): void => {
    if (!parentNode || isDomRemoved) {
      return
    }
    removeAttachedNodes(resolveVNodeNodes(vnode), parentNode)
    isDomRemoved = true
  }
  const unmount = (parentNode?: ParentNode, transition?: TransitionHooks) => {
    shouldRefreshRef = false
    if (refSlots) {
      for (let i = 0; i < refSlots.length; i++) {
        refSlots[i].pending = undefined
      }
    }
    if (isUnmounted) {
      if (isDomPending && parentNode) {
        isDomPending = false
        removeUnmountedVNode(internals, vnode, parentNode, transition)
      }
      if (!transition) removeDom(parentNode)
      return
    }
    if (isTransitionEnabled && transition) {
      setVNodeTransitionHooks(vnode, transition)
    }
    const parentSuspense = resolveUnmountSuspense(suspense)
    if (
      isKeepAliveEnabled &&
      keepAliveCtx &&
      vnode.shapeFlag & ShapeFlags.COMPONENT_SHOULD_KEEP_ALIVE &&
      keepAliveCtx.deactivateInterop!(frag)
    ) {
      // unset ref (`um` unsets `vnode.ref` otherwise)
      if (refSlots) {
        for (let i = 0; i < refSlots.length; i++) {
          const slot = refSlots[i]
          if (slot.rawRef) vdomSetRef(slot.rawRef, null, null, vnode, true)
          // as a new vnode in vdom: no ref, unless what renders the child next
          // binds one
          slot.pending = () =>
            setRefSlot(slot, null, null, false, undefined, true)
        }
      }
      // A deactivated child is no longer patched by its parent in VDOM, so
      // pause the commit of the raw sources it reads from this Vapor parent.
      if (frag.inputScope) frag.inputScope.pause()
      isDeactivated = true
      vdomDeactivate(
        vnode,
        keepAliveCtx!.getStorageContainer(),
        internals,
        parentComponent as any,
        parentSuspense,
      )
      return
    }
    isUnmounted = true
    if (inputScope) inputScope.stop()
    if (refSlots) {
      for (let i = 0; i < refSlots.length; i++) {
        const effect = refSlots[i].refEffect
        if (effect) effect.stop()
      }
    }
    // never placed: its vapor parent was discarded before it mounted
    if (!isMounted) return
    isMounted = false
    isDomPending = !parentNode
    unmountVNode(
      internals,
      vnode,
      parentComponent,
      parentSuspense,
      !!parentNode,
    )
    // VDOM transitions own their leaving DOM until the leave finishes.
    if (!transition) removeDom(parentNode)
  }

  // The vdom tree is a component to the enclosing vapor outlet: the vapor
  // slots its own outlets render join no fallback resolution out there.
  frag.hydrate = () => {
    if (!isHydrating) return
    withVdomBoundary(() =>
      hydrateVNode(
        vnode,
        parentComponent as any,
        frag.ctx.slotScopeIds,
        suspense,
      ),
    )
    isMounted = true
    syncNodes()
  }

  vnode.scopeId = getCurrentScopeId() || null
  vnode.slotScopeIds = currentRenderContext.slotScopeIds

  const place = (
    parentNode: ParentNode,
    anchor: Node | null,
    parentSuspense: SuspenseBoundary | null | undefined,
    transition: TransitionHooks | undefined,
    moveType = MoveType.REORDER,
  ) => {
    if (isHydrating) return
    if (parentSuspense !== undefined) suspense = parentSuspense
    const operationSuspense = suspense
    if (isKeepAliveEnabled && isDeactivated) {
      isDeactivated = false
      // An activated child re-enters with the inputs its parent holds now, so
      // catch the commit up with the sources before activating.
      if (frag.inputScope) frag.inputScope.resume()
      // entering under the hooks resolved for this switch, as vdom sets them
      // on every render: an in-out leave handed to them runs after the enter
      if (isTransitionEnabled && transition) {
        setVNodeTransitionHooks(vnode, transition)
      }
      withVdomBoundary(() =>
        vdomActivate(
          vnode,
          parentNode,
          anchor,
          internals,
          parentComponent as any,
          operationSuspense,
          undefined,
          false,
        ),
      )
      // set ref
      if (refSlots) {
        const slots = refSlots.slice()
        for (let i = 0; i < slots.length; i++) {
          const pending = slots[i].pending
          if (pending) {
            slots[i].pending = undefined
            pending()
          }
        }
      }
    } else {
      const prev = currentInstance
      simpleSetCurrentInstance(null)
      if (!isMounted) {
        if (isTransitionEnabled && transition) {
          // entering, the leave waiting on the Transition is the component's
          // to run from the root it renders, as under vdom's delayLeave; its
          // enter reads it off these hooks, resolved for this fragment
          if (isVaporTransitionHooks(transition)) {
            const pendingLeave = claimPendingLeave(transition.state)
            if (pendingLeave) transition.delayedLeave = pendingLeave
          }
          setVNodeTransitionHooks(vnode, transition)
        }
        withVdomBoundary(() =>
          internals.mt(
            vnode,
            parentNode,
            anchor,
            parentComponent as any,
            operationSuspense,
            getContainerType(parentNode as Element),
            false,
          ),
        )
        // set ref
        if (refSlots) {
          const slots = refSlots.slice()
          for (let i = 0; i < slots.length; i++) {
            const slot = slots[i]
            if (slot.rawRef) {
              trackSetRef(slot, null, operationSuspense, vnode)
            }
          }
        }
        isMounted = true
      } else {
        // move
        if (
          isTransitionEnabled &&
          transition &&
          moveType !== MoveType.REORDER
        ) {
          setVNodeTransitionHooks(vnode, transition)
        }
        internals.m(
          vnode,
          parentNode,
          anchor,
          moveType,
          parentComponent as any,
          operationSuspense,
        )
      }
      simpleSetCurrentInstance(prev)
    }

    syncNodes()
    if (isMounted && frag.u) invokeArrayFns(frag.u, frag.nodes)
  }
  frag.insert = place
  frag.move = (
    parentNode,
    anchor,
    moveType,
    _parentComponent,
    parentSuspense,
    transition,
  ) => place(parentNode, anchor, parentSuspense, transition, moveType)

  frag.remove = unmount

  const runRef = (slot: InteropRefSlot): void => {
    const effect = slot.refEffect!
    const op = slot.refOp
    slot.refOp = undefined
    const prevScope = setCurrentScope(
      effect.subs ? (effect.subs.sub as EffectScope) : undefined,
    )
    try {
      if (op) {
        op()
      } else if (slot.rawRef && !shouldRefreshRef && !isDeactivated) {
        // what it read changed: called again where the parent would re-render,
        // unless a changed input sets it once the child is patched
        vdomSetRef(
          slot.rawRef,
          slot.rawRef,
          suspense,
          (component as any).__asyncResolved &&
            vnode.component!.subTree.component
            ? vnode.component!.subTree
            : vnode,
        )
      }
    } finally {
      setCurrentScope(prevScope)
    }
  }

  const trackSetRef = (
    slot: InteropRefSlot,
    oldRef: VNodeNormalizedRef | null,
    s: SuspenseBoundary | null,
    target: VNode,
  ): void => {
    if (slot.refEffect) {
      slot.refOp = () => vdomSetRef(slot.rawRef!, oldRef, s, target)
      slot.refEffect.run()
    } else {
      vdomSetRef(slot.rawRef!, oldRef, s, target)
    }
  }

  // `unset`: the child was deactivated since `slot.rawRef` was set, which unset it
  const setRefSlot = (
    slot: InteropRefSlot,
    instance: VaporComponentInstance | null,
    ref: NodeRef | null,
    refFor: boolean,
    refKey: string | undefined,
    unset?: boolean,
  ): void => {
    const scope = getCurrentScope()
    if (!isFunction(ref)) {
      if (slot.refEffect) slot.refEffect.stop()
    } else if (
      !once &&
      !(
        slot.refEffect &&
        slot.refEffect.active &&
        (slot.refEffect.subs && slot.refEffect.subs.sub) === scope
      )
    ) {
      // created here, in the context of the effect binding the ref; a cached
      // child is bound again from the scope that renders it next
      if (slot.refEffect) slot.refEffect.stop()
      slot.refEffect = createRawRenderEffect(() => runRef(slot))
    }
    if (isKeepAliveEnabled && isDeactivated) {
      // as vdom: set once the child is moved back, in the scope that bound it
      slot.pending = () => {
        const prevScope = setCurrentScope(scope)
        try {
          setRefSlot(slot, instance, ref, refFor, refKey, true)
        } finally {
          setCurrentScope(prevScope)
        }
      }
      return
    }
    const oldRawRef = slot.rawRef
    const rawRef = (slot.rawRef = normalizeRef(
      {
        ref: ref as any,
        ref_for: refFor,
        ref_key: refKey,
      },
      instance as any,
    ))
    // as in VDOM: `um` unsets it, async wrappers forward it to the inner comp
    // (in a new array, see where the vnode is created)
    const refs = vnode.ref
    if (isArray(refs)) {
      const next = refs.filter(r => r !== oldRawRef)
      if (rawRef) {
        // VDOM matches forwarded refs by index. Keep the binding order even
        // when a ref was cleared and is now being set again.
        let index = 0
        for (const other of refSlots!) {
          if (other === slot) break
          if (other.rawRef) index++
        }
        next.splice(index, 0, rawRef)
      }
      vnode.ref = next
    } else if (refs && refs !== oldRawRef) {
      vnode.ref = rawRef ? [refs, rawRef] : refs
    } else {
      vnode.ref = rawRef
    }

    if (isMounted) {
      // The first synchronous mount may have already created a loading
      // component. Later pending updates (including KeepAlive reuse) leave
      // ref forwarding to the async wrapper, which may also render an error.
      let target = vnode
      if (
        ((component as any).__asyncResolved ||
          (oldRawRef === undefined &&
            isAsyncWrapper(vnode) &&
            !(vnode.shapeFlag & ShapeFlags.COMPONENT_KEPT_ALIVE))) &&
        vnode.component!.subTree.component
      ) {
        target = vnode.component!.subTree
        target.ref = vnode.ref
      } else if (
        (unset || oldRawRef === undefined) &&
        isAsyncWrapper(vnode) &&
        isArray(refs)
      ) {
        // under KeepAlive vdom renders a pending wrapper again when its ref
        // changes: what it rendered (the loading component) carries the ref
        const sub = vnode.component!.subTree
        if (sub.component && sub.ref === refs) (target = sub).ref = vnode.ref
      }
      if (rawRef) {
        trackSetRef(slot, oldRawRef || null, suspense, target)
      } else if (
        oldRawRef &&
        // the deactivation has called a function ref with null already
        !(unset && !isArray(oldRawRef) && isFunction(oldRawRef.r))
      ) {
        vdomSetRef(oldRawRef, null, null, target, true)
      }
    }
    if (unset && !rawRef && !slot.pending && refSlots) {
      removeItem(refSlots, slot)
    }
  }

  frag.setRef = (
    instance: VaporComponentInstance,
    ref: NodeRef,
    refFor: boolean,
    refKey: string | undefined,
    key: unknown = instance,
  ): void => {
    let slot: InteropRefSlot | undefined
    if (refSlots) {
      for (let i = 0; i < refSlots.length; i++) {
        if (refSlots[i].key === key) {
          slot = refSlots[i]
          break
        }
      }
    }
    if (!slot) {
      slot = { key, rawRef: undefined }
      if (refSlots) refSlots.push(slot)
      else refSlots = [slot]
    }
    setRefSlot(slot, instance, ref, refFor, refKey)
  }

  return frag
}

const rendererBridgeCache = new WeakMap<
  ConcreteComponent,
  FunctionalComponent
>()

// Module scope on purpose: created inside createVDOMComponent, the cached
// bridge would share that call's closure context and keep its parent alive.
function ensureRendererBridge(
  component: ConcreteComponent,
): FunctionalComponent {
  let bridge = rendererBridgeCache.get(component)
  if (!bridge) {
    rendererBridgeCache.set(
      component,
      (bridge = (props, { slots }) => createVNode(component, props, slots)),
    )
  }
  return bridge
}

function isValidVNodeChild(vnode: VNode): boolean {
  if (vnode.type === VNodeComment) return false
  if (vnode.type === Fragment) {
    const children = vnode.children as VNodeArrayChildren
    for (let i = 0; i < children.length; i++) {
      const child = children[i]
      if (!isVNode(child) || isValidVNodeChild(child)) return true
    }
    return false
  }
  return (
    !(isVdomInVaporEnabled && vnode.vs && vnode.vb) || isValidSlot(vnode.vb)
  )
}

// renderSlot's output: a slot fragment, or a vapor slot not yet rendered
function isValidSlotContent(vnode: VNode): boolean {
  return vnode.type !== Fragment || isValidVNodeChild(vnode)
}

function trackSlotVNodeUpdatesWithRefresh(
  vnode: VNode,
  refresh: () => void,
  beforeUpdate: () => void,
): void {
  // The host refreshes the snapshot after each patch of its own, the only
  // one an element or a fragment gets. A component child also updates by
  // itself, which must still refresh the snapshot: subscribe the top-level
  // ones. cloneVNode carries the fields so renderer-internal clones of
  // mounted children keep notifying.
  if (vnode.shapeFlag & ShapeFlags.COMPONENT) {
    vnode.ibu = beforeUpdate
    vnode.iu = refresh
  } else if (vnode.type === Fragment && isArray(vnode.children)) {
    // a loop, not a callback: a closure would allocate a context per child
    const children = vnode.children
    for (let i = 0; i < children.length; i++) {
      const child = children[i]
      if (isVNode(child)) {
        trackSlotVNodeUpdatesWithRefresh(child, refresh, beforeUpdate)
      }
    }
  }
}

/**
 * Exposes `$transition` through the outlet fragment so BaseTransition state
 * stays on the fragment; hooks inherited from VDOM BaseTransition are
 * filtered out on read because they belong to its own state machine.
 * Enumerable + configurable to match an object-literal accessor pair.
 */
function installInteropTransitionAccessor(
  state: SlotResolutionState,
  frag: VaporFragment,
): void {
  Object.defineProperty(state, '$transition', {
    enumerable: true,
    configurable: true,
    get(): VaporTransitionHooks | undefined {
      const transition = frag.$transition
      return transition &&
        (isVaporTransitionHooks(transition) ||
          (transition as VaporTransitionHooks).g)
        ? transition
        : undefined
    },
    set(transition: VaporTransitionHooks | undefined) {
      frag.$transition = transition
    },
  })
}

interface PendingOutIn {
  content: VNode
  placeholder: VNode | null
}

/**
 * Mount vdom slot in vapor.
 *
 * The outlet's mutable state lives in locals and its units in inner
 * functions — deliberately not class members: member names are string
 * properties the minifier cannot mangle, and a class method's body survives
 * DCE even when every call site is dead (locals and inner functions mangle
 * and tree-shake fully). The flow splits along its natural axes:
 * - `renderContent` — reactive content resolution and the CSR apply paths
 * - `applyVNodeContent` / `resumeOutIn` — BaseTransition mode arbitration
 *   (out-in / in-out) between slot content and the fallback chain
 * - `hydrateContent` — the one-shot SSR range claimer
 * - fallback plumbing through slotFragment's SlotResolutionState protocol
 */
function renderVDOMSlot(
  internals: RendererInternals,
  slotsRef: ShallowRef<Slots>,
  name: string | (() => string),
  props: Record<string, any>,
  parentComponent: VaporComponentInstance,
  options: VdomSlotOptions = EMPTY_OBJ,
): VaporFragment {
  if (!isVaporSlotOutletEnabled) return undefined as any
  const { fallback, flags = 0, adoptAnchor, insertionParent } = options
  const once = !!(flags & VaporSlotFlags.ONCE)
  const forwarded = isForwardedSlot(flags)
  let suspense = currentRenderContext.suspense || parentComponent.suspense
  // content mounts under the component rendering the outlet, like renderSlot
  const mountParent = currentInstance || parentComponent
  ensureSetupBoundary(mountParent)
  // as createSlot decides for a vapor outlet
  const flattened =
    isTransitionEnabled && isTransitionChildRoot(insertionParent)
  const frag = createInteropFragment(
    null,
    flattened ? SLOT_OUTLET | SLOT_FLATTENED : SLOT_OUTLET,
    insertionParent,
  )
  // the Transition whose fallthrough attrs its child takes, resolved as for a
  // block created here
  const attrsOwner = flattened
    ? resolveFallthroughOwner(undefined, insertionParent)
    : undefined
  let rootAttrs: Record<string, any> = EMPTY_OBJ
  // reports validity to the enclosing outlet; forwarded v-once content
  // resolves after creation too
  const slotBoundary = frag.ctx.slotBoundary
  let contentNodes: Block = EMPTY_BLOCK
  let contentValid = false
  let contentResolved = isHydrating
  const scope = effectScope()
  // the root of a flattened outlet's fallback inherits the ids the vnode
  // content it stands in for would
  const localFallback: BlockFn | undefined =
    fallback && flattened
      ? () => {
          const block = fallback()
          applyRootScopeIds(block, frag.rootScopeIds)
          return block
        }
      : fallback

  let rendered: VNode | null = null
  let isMounted = false
  let currentParentNode: ParentNode | null = null
  let slotNamespace: ElementNamespace
  let currentAnchor: Node | null = null
  // disposed with its DOM left for the block's removal
  let isDomPending = false
  // the content is being patched: an out-in leave ending meanwhile resumes
  // after the patch
  let isPatching = false
  // in-out: receives the leave of the content going invalid, which waits on
  // the Transition for the fallback to enter
  let inOutLeave: TransitionHooks | undefined
  // valid content waiting for the enclosing outlet holding this one to place it
  let heldContent: VNode | undefined
  let pendingOutIn: PendingOutIn | undefined
  // out-in: what follows the leave of the content root leaving on its own
  // (it left to a fallback, as vdom's comment child), and the Transition's
  // state once its own branches wait on it (a vdom Transition's re-renders
  // on it: left to it)
  let contentLeave: (() => void)[] | undefined
  let contentLeaveState: TransitionState | undefined
  // `own` is the ending leave's: one the content rendered past holds nothing
  // any more, what waits is the leave of the root after it
  const endContentLeave = (own: (() => void)[]): void => {
    if (contentLeave !== own) return
    const state = contentLeaveState
    contentLeave = contentLeaveState = undefined
    const hooks = slotResolutionState.$transition
    if (hooks && hooks.state.awaitLeave === awaitLeavingRoot) {
      hooks.state.awaitLeave = undefined
    }
    if (state) {
      state.isLeaving = false
      resumeDeferredBranches(state)
    }
    invokeArrayFns(own)
  }
  const awaitLeavingRoot = (cb: () => void): boolean => {
    if (!contentLeave) return false
    // paired after all: the Transition's other branches wait on the leave
    // as well, as under vdom's out-in, until it ends
    const hooks = slotResolutionState.$transition
    if (hooks && hooks.instance.vapor) {
      ;(contentLeaveState = hooks.state).isLeaving = true
    }
    contentLeave.push(cb)
    return true
  }
  let isContentUpdateRecheck = false
  let wasExposedValid: boolean | undefined
  // The committed vnode while it contains a vapor slot: what it exposes is
  // read live, not from the patch-time snapshot.
  let liveVNode: VNode | null = null
  // A vapor slot inside reports through the boundary, not through a patch.
  // `contentValid` keeps the patch-time value the patch paths rely on.
  const isContentValid = (): boolean =>
    liveVNode && rendered === liveVNode
      ? isValidVNodeChild(liveVNode)
      : contentValid

  // `isBlockValid` reports the content's live validity, not
  // `isValidBlock(frag.nodes)`: `frag.nodes` tracks the active fallback
  // when one is shown.
  frag.isBlockValid = componentAsValid => {
    if (!contentResolved) return true
    return slotResolutionState.activeFallback
      ? isValidBlock(slotResolutionState.activeFallback, componentAsValid)
      : isContentValid()
  }
  const boundary = createSlotBoundary(frag, () =>
    markSlotResolutionDirty(slotResolutionState),
  )
  // Mirrors the vapor fast path: an outlet joining no fallback arbitration
  // renders its content under no boundary, so nested outlets classify
  // identically under both hosts and validity flips inside the content
  // never notify the dead-end own boundary.
  const contentBoundary = forwarded || fallback ? boundary : null
  // the context the content renders and patches in: a vapor slot mounted by
  // a patch captures the boundary it reports to
  let contentCtx = deriveSlotBoundary(frag.ctx, contentBoundary)
  if (__DEV__ && contentCtx.hmrSlot) {
    contentCtx = deriveHmrSlot(contentCtx, null)
  }
  if (__DEV__ && frag.ctx.hmrSlot && !mountParent.vapor) {
    const slotState = frag.ctx.hmrSlot as InteropVaporSlotState
    const updaters = (slotState.hmrUpdaters ||= new Map())
    updaters.set(frag, renderContent)
    scope.run(() => onScopeDispose(() => updaters.delete(frag)))
  }
  frag.getContent = () => contentNodes
  const slotResolutionState: SlotResolutionState = {
    boundary,
    ownerScope: scope,
    fallback: localFallback,
    activeFallback: null,
    getContent: frag.getContent,
    getParentNode: () => currentParentNode,
    getAnchor: () => currentAnchor,
    isContentValid,
    syncNodes: () => {
      frag.nodes = resolveExposedSlotNodes(slotResolutionState)
      // a Transition reaches through to an exposed fallback, its child
      if (isTransitionEnabled) {
        const exposed = frag.nodes === contentNodes ? rendered : null
        if (frag.vnode !== exposed) setVNode(exposed)
      }
    },
    // the fallback takes them as a vapor outlet's does, vnode content as props
    // (inheritRoot)
    fallthrough: attrsOwner,
    awaitLeavingRoot: isTransitionEnabled ? awaitLeavingRoot : undefined,
    notifyParent:
      slotBoundary &&
      (() => {
        if (!isContentUpdateRecheck) slotBoundary.markDirty()
      }),
  }
  if (isTransitionEnabled) {
    installInteropTransitionAccessor(slotResolutionState, frag)
    // the hooks a vdom Transition relayed are not the state's to resolve
    // from: the fallback enters under them as the vnode content does
    if (localFallback) {
      slotResolutionState.bm = [
        block => {
          const hooks = frag.$transition
          if (
            hooks &&
            !slotResolutionState.$transition &&
            block === slotResolutionState.activeFallback
          ) {
            relayTransitionHooks(block, hooks)
          }
        },
      ]
    }
  }
  frag.slotState = slotResolutionState

  // Under a TransitionGroup the rows of the content are the group's children:
  // out of the content's fragments, each with hooks of its own, as in vdom.
  let isGrouped = false
  const getGroup = (): VaporTransitionHooks | undefined => {
    const hooks = isTransitionEnabled ? frag.$transition : undefined
    return hooks && hooks.g ? hooks : undefined
  }
  const flattenRows = (content: VNode, group: VaporTransitionHooks): void => {
    isGrouped = content.type === Fragment
    if (!isGrouped) return
    const rows = getTransitionRawChildren([content], false, group.$tkey)
    applyGroupRowHooks(rows, group)
    // the rows are diffed whichever slot function rendered them
    content.key = null
    content.children = rows
    content.dynamicChildren = null
  }
  const getGroupRows = (): VNode[] | undefined =>
    isGrouped && rendered ? (rendered.children as VNode[]) : undefined
  if (isTransitionEnabled) {
    frag.syncTransitionHooks = () => {
      const group = getGroup()
      if (!group || !rendered) return
      if (isGrouped) {
        applyGroupRowHooks(rendered.children as VNode[], group)
        return
      }
      // hydrated ahead of the group's hooks: the mounted rows are handed over
      flattenRows(rendered, group)
      const rows = getGroupRows() || []
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]
        const instance = row.component as
          | ComponentInternalInstance
          | VaporComponentInstance
          | null
        if (isVaporComponent(instance)) instance.interopVNode = row
        else if (instance) instance.vnode = row
      }
    }
    frag.getGroupElements = () => {
      if (slotResolutionState.activeFallback) return
      // a row has no element while its async setup is pending
      return (getGroupRows() || [])
        .map(row => row.el as Element)
        .filter(el => el instanceof Element)
    }
  }

  const place = (
    parentNode: ParentNode,
    anchor: Node | null,
    parentSuspense: SuspenseBoundary | null | undefined,
    moveType?: MoveType,
  ) => {
    if (isHydrating) return
    if (parentSuspense !== undefined) suspense = parentSuspense
    // A local fallback enters later, at the outlet's own anchor: the one
    // passed in belongs to whatever follows the outlet.
    if (localFallback && !frag.anchor) {
      frag.anchor = resolveFragmentAnchor(adoptAnchor, undefined)
      if (frag.anchor !== adoptAnchor) {
        parentNode.insertBefore(frag.anchor, anchor)
      }
      anchor = frag.anchor
    }
    currentParentNode = parentNode
    currentAnchor = anchor

    if (!isMounted) {
      slotNamespace = getContainerType(parentNode as Element)
      scope.run(render)
      isMounted = true
    } else {
      if (rendered && (moveType !== undefined || rendered !== liveVNode)) {
        // move vdom content
        internals.m(
          rendered,
          parentNode,
          anchor,
          moveType === undefined ? MoveType.REORDER : moveType,
          mountParent as any,
          suspense,
        )
        insertActiveSlotFallback(
          slotResolutionState,
          moveType,
          parentNode,
          anchor,
        )
      } else {
        // vapor content, or vdom content placed by the outlet that held it
        // back: a vapor slot inside kept its held roots out of the DOM, which
        // a vdom move leaves there
        placeSlotContent(
          slotResolutionState,
          parentNode,
          anchor,
          suspense,
          moveType,
        )
      }
      // the enclosing outlet places the content it held back
      if (isTransitionEnabled && heldContent) {
        const held = heldContent
        heldContent = undefined
        inContentContext(() => applyVNodeContent(held, true))
      }
    }

    notifyUpdated()
  }
  frag.insert = (parentNode, anchor, parentSuspense) =>
    place(parentNode, anchor, parentSuspense)
  frag.move = (
    parentNode,
    anchor,
    moveType,
    _parentComponent,
    parentSuspense,
  ) => place(parentNode, anchor, parentSuspense, moveType)

  const removeContent = (vnode: VNode, parentNode: ParentNode): void => {
    const rows = vnode === rendered && getGroup() && getGroupRows()
    if (rows) {
      // the rows leave one by one, not with the range of their fragment
      for (let i = 0; i < rows.length; i++) removeContent(rows[i], parentNode)
      removeAttachedNodes([vnode.el, vnode.anchor] as Block, parentNode)
    } else if (isDomPending) {
      removeUnmountedVNode(internals, vnode, parentNode)
    } else {
      removeRenderedContent(vnode)
    }
  }

  frag.remove = (parentNode, transitionHooks) => {
    if (parentNode) currentParentNode = parentNode
    scope.stop()
    const wasDisposed = slotResolutionState.disposed
    slotResolutionState.disposed = true
    if (isTransitionEnabled) pendingOutIn = undefined
    if (!parentNode) {
      // only the state: the block's removal takes the DOM, if it is not an
      // enclosing element's
      if (wasDisposed) return
      isDomPending = true
      if (rendered) removeRenderedContent(rendered, false)
      const { fallbackScope, activeFallback } = slotResolutionState
      if (fallbackScope) fallbackScope.stop()
      if (activeFallback) unmountVDOM(activeFallback)
      return
    }
    if (rendered) {
      // the enclosing branch leaves with the hooks its Transition resolved
      // for this fragment (an out-in swap waits on their afterLeave), not
      // the ones the vnode was patched with; a fragment between the
      // Transition and its child only carries the unresolved hooks. A
      // fallback hydrated in the vnode's place leaves with them itself.
      if (
        isTransitionEnabled &&
        transitionHooks &&
        'leave' in transitionHooks &&
        frag.vnode
      ) {
        setVNodeTransitionHooks(rendered, transitionHooks)
      }
      removeContent(rendered, parentNode)
    }
    isDomPending = false
    disposeSlotResolution(slotResolutionState, parentNode)
  }

  frag.hydrate = () => {
    if (!isHydrating) return
    const open = currentHydrationNode
    if (open && isRangeEnd(open)) {
      // An enclosing outlet found all of its content empty and rendered its
      // own range alone: nothing of this one is in the DOM.
      runWithoutHydration(() => place(open.parentNode!, open, undefined))
      return
    }
    if (open && isComment(open, '[!')) {
      // the server rendered the local fallback: mount as on the client
      const close = (frag.anchor = claimAnchor(locateEndAnchor(open)!))
      hydrateSlotFallbackRange(
        { first: open.nextSibling!, close, boundary },
        () => place(close.parentNode!, close, undefined),
      )
      // As hydrating content does behind a fallback: a Transition applying its
      // hooks afterwards has to reach through to the fallback.
      if (slotResolutionState.activeFallback) setVNode(null)
      advanceHydrationNode(close)
      return
    }
    scope.run(render)
    if (!currentParentNode) {
      currentAnchor = locateSlotEndAnchor() || currentHydrationNode
      currentParentNode = (
        currentAnchor ? parentNode(currentAnchor) : currentHydrationParent
      ) as ParentNode
    }
    slotNamespace = getContainerType(currentParentNode as Element)
    if (contentValid && localFallback && !frag.anchor) {
      // The outlet owns this anchor; as an untracked anchor it is invisible
      // to hydration traversal, so it cannot shift hydration indices.
      const outletAnchor = claimUntrackedAnchor(createTextNode())
      currentParentNode.insertBefore(outletAnchor, currentAnchor)
      frag.anchor = currentAnchor = outletAnchor
    }
    isMounted = true
  }

  return frag

  function notifyUpdated(): void {
    if (isMounted) {
      // a forwarded root reports its validity flips to the enclosing outlet;
      // the first placement reports v-once content, which resolves late
      if (slotBoundary && isValidSlot(frag) !== wasExposedValid) {
        slotBoundary.markDirty()
      }
      if (frag.u) invokeArrayFns(frag.u, frag.nodes)
    }
    // after the hooks: an enclosing outlet they notify can swap what the root
    // exposes
    syncInteropRoot(parentComponent)
  }

  function notifyBeforeUpdate(ofRow?: boolean): void {
    if (isMounted) {
      if (slotBoundary) wasExposedValid = isValidSlot(frag)
      // a TransitionGroup measures its own updates, not those of a row
      if (frag.bu && !(ofRow && getGroup())) {
        invokeArrayFns(frag.bu, frag.nodes)
      }
    }
  }

  function notifyBeforeRowUpdate(): void {
    notifyBeforeUpdate(true)
  }

  function recheckAfterContentUpdate(): void {
    isContentUpdateRecheck = true
    try {
      recheckSlotResolution(slotResolutionState)
    } finally {
      isContentUpdateRecheck = false
    }
  }

  function finishContentUpdate(): void {
    recheckAfterContentUpdate()
    notifyUpdated()
  }

  function patchSlotVNode(
    previous: VNode | null,
    next: VNode,
    slotScopeIds: string[] | null,
    valid: boolean,
    // `next` copies the hydrated `previous`
    hydrated?: boolean,
  ): void {
    // a Suspense copy carries copies of its branches: patched in, they would
    // replace the mounted ones and the hooks just set on those
    if (hydrated && next.suspense) {
      const vnode = next.suspense.vnode
      next.ssContent = vnode.ssContent
      next.ssFallback = vnode.ssFallback
    }
    setVNode(next)
    const refreshSlotVNode = () => {
      const prevValid = contentValid
      const prevOutput = frag.nodes
      setRendered(next)
      recheckAfterContentUpdate()
      if (
        contentValid !== prevValid ||
        !isSameResolvedOutput(prevOutput, frag.nodes)
      ) {
        notifyUpdated()
      }
    }
    trackSlotVNodeUpdatesWithRefresh(
      next,
      refreshSlotVNode,
      notifyBeforeRowUpdate,
    )
    if (frag.rootScopeIds) setVNodeVaporScopeIds(next, frag.rootScopeIds)
    const scopeIds = concatInteropScopeIds(frag.ctx.slotScopeIds, slotScopeIds)
    const instance = next.component
    if (
      hydrated &&
      previous &&
      next.el === previous.el &&
      rootAttrs === EMPTY_OBJ &&
      next.dirs === previous.dirs &&
      (next.shapeFlag & ShapeFlags.ELEMENT ||
        (instance && !isVaporComponent(instance)))
    ) {
      // nothing to patch, which would update the content: a component reads
      // the hooks and the ids off the vnode it is handed
      if (instance) {
        next.slotScopeIds = scopeIds
        instance.vnode = next
      }
    } else {
      const prev = currentInstance
      simpleSetCurrentInstance(null)
      internals.p(
        previous,
        next,
        currentParentNode!,
        currentAnchor,
        mountParent as any,
        suspense,
        slotNamespace,
        scopeIds,
        // the children the two share need no diff
        hydrated,
      )
      simpleSetCurrentInstance(prev)
    }
    if (isTransitionEnabled && inOutLeave) {
      const leaving = inOutLeave
      inOutLeave = undefined
      if (leaving.delayedLeave) {
        // read back when it runs: an early removal takes it off the holder
        queuePendingLeave(
          (slotResolutionState.$transition as VaporTransitionHooks).state,
          () => leaving.delayedLeave && leaving.delayedLeave(),
        )
      }
    }
    setRendered(next, valid)
    finishContentUpdate()
  }

  function removeRenderedContent(vnode: VNode, doRemove = true): void {
    unmountVNode(
      internals,
      vnode,
      mountParent,
      resolveUnmountSuspense(suspense),
      doRemove,
    )
  }

  function resumeOutIn(): void {
    const resume: SchedulerJob = () => {
      // an enclosing branch switched meanwhile takes this outlet with it
      const hooks = slotResolutionState.$transition
      if (hooks) resumeDeferredBranches(hooks.state)
      const pending = pendingOutIn
      pendingOutIn = undefined
      if (!pending || slotResolutionState.disposed || !currentParentNode) {
        return
      }

      const pendingContent = pending.content
      const nextVNode =
        prepareInteropSlotTransition(
          frag,
          pendingContent,
          undefined,
          NOOP,
          inheritRoot,
        ) || pendingContent
      inContentContext(() =>
        patchSlotVNode(
          pending.placeholder,
          nextVNode,
          pendingContent.slotScopeIds,
          isValidSlotContent(pendingContent),
        ),
      )
    }
    // A user leave hook may finish synchronously while the renderer is still
    // patching the placeholder: resume after that patch, in a job ahead of
    // the post-flush hooks of the branch that left. Otherwise resume at once.
    // Both as vdom does: the next branch enters before the afterLeave hook
    // of the one that left.
    if (isPatching) {
      resume.i = parentComponent
      queueJob(resume)
    } else {
      resume()
    }
  }

  function render(): void {
    const prev = currentInstance
    simpleSetCurrentInstance(frag.renderInstance)
    try {
      once ? renderContent() : renderEffect(renderContent)
    } finally {
      simpleSetCurrentInstance(prev)
    }
  }

  function inContentContext(fn: () => void): void {
    isPatching = true
    try {
      withRenderContext(contentCtx, fn)
    } finally {
      isPatching = false
    }
  }

  // What the Transition's child inherits as the root of a vdom component
  // does (renderComponentRoot): the fallthrough attrs, and the directives of
  // a vdom parent (see VaporFragment.rootDirs).
  function inheritRoot(child: VNode): VNode {
    const attrs = rootAttrs === EMPTY_OBJ ? null : rootAttrs
    const owner =
      isVdomDirectivesEnabled || isVShowEnabled ? frag.rootDirs : undefined
    let dirs = owner && owner.vnode.dirs
    const prev = rendered
    // a root hydrated ahead of the hand-over takes the directives as a vapor
    // root does (registerInteropDirsOutlet): patched in place it keeps to
    // that, replaced it is released ahead of the patch
    if (owner && owner.el && isVNode(prev) && prev.el === owner.el) {
      if (prev.type === child.type && prev.key === child.key) dirs = null
      else unmountInteropDirsRoot(parentComponent, owner)
    }
    if (!attrs && !dirs) return child
    if (child.shapeFlag & (ShapeFlags.ELEMENT | ShapeFlags.COMPONENT)) {
      // a clone: the content may be a hoisted vnode
      child = cloneVNode(child, attrs)
      if (dirs) child.dirs = child.dirs ? child.dirs.concat(dirs) : dirs
    } else if (__DEV__ && child.type !== VNodeComment) {
      if (attrs) warnExtraneousAttributes(attrs)
      if (dirs) warnNonElementRootDirs()
    }
    return child
  }

  function renderContent(): void {
    notifyBeforeUpdate()
    // tracked on every run: one that only stores content while an out-in
    // leave runs reads them nowhere else, and the resumed patch is untracked
    if (isTransitionEnabled && attrsOwner) {
      rootAttrs = resolveFallthroughAttrs(attrsOwner)
    }
    inContentContext(() => {
      const render = () => {
        const slotName = isFunction(name) ? String(name()) : name
        if (slotResolutionState.activeFallback && frag.slotName !== slotName) {
          slotResolutionState.fallbackDirty = true
        }
        frag.slotName = slotName
        return renderSlot(slotsRef.value, slotName, props)
      }
      const slotContent = once ? withOnce(render) : render()
      const slotContentValid = isValidSlotContent(slotContent)
      const group = getGroup()
      if (group) flattenRows(slotContent, group)

      if (isHydrating) {
        hydrateContent(slotContent, slotContentValid)
      } else if (isTransitionEnabled && pendingOutIn) {
        pendingOutIn.content = slotContent
      } else {
        applyVNodeContent(slotContent, slotContentValid)
      }
    })
  }

  // BaseTransition mode arbitration between slot content, the previous
  // content, and the local fallback, then the plain patch.
  function applyVNodeContent(
    slotContent: VNode,
    slotContentValid: boolean,
    hydrated?: boolean,
  ): void {
    if (!isTransitionEnabled) {
      patchSlotVNode(
        rendered,
        slotContent,
        slotContent.slotScopeIds,
        slotContentValid,
        hydrated,
      )
      return
    }
    const rawTransition = slotResolutionState.$transition
    const transition =
      rawTransition && !rawTransition.g ? rawTransition : undefined
    // Hydration precedes root hook propagation. Once this outlet is known to
    // be the Transition root, adopt its hydrated branch without remounting it.
    if (
      (isHydratingEnabled || isVdomHydratingEnabled) &&
      transition &&
      !slotResolutionState.activeFallback &&
      isVNode(rendered) &&
      rendered.type === Fragment
    ) {
      const wrapper = rendered
      const branch = resolveTransitionChild([wrapper])
      if (branch) {
        currentAnchor =
          frag.anchor || (frag.anchor = claimAnchor(wrapper.anchor as Node))
        // The branch takes over the SSR nodes, but not its Fragment wrappers.
        // Keep the outlet anchor and discard the wrappers around that branch.
        let node = wrapper.el as Node
        while (node !== branch.el) {
          const next = node.nextSibling!
          currentParentNode!.removeChild(node)
          node = next
        }
        node = internals.n(branch) as Node
        const end = (wrapper.anchor as Node).nextSibling
        while (node !== end) {
          const next = node.nextSibling!
          if (node !== currentAnchor) currentParentNode!.removeChild(node)
          node = next
        }
      } else {
        removeRenderedContent(wrapper)
      }
      setVNode(branch || null)
      setRendered(branch || null, contentValid)
    }
    // A root of content an enclosing outlet holds back: valid content waits
    // for that outlet to place it (`place`), once its fallback is out of the
    // way and its Transition hooks sequence the two.
    if (
      slotBoundary &&
      slotContentValid &&
      (heldContent || !contentValid) &&
      slotBoundary.isHolding()
    ) {
      heldContent = slotContent
      if (!contentValid) {
        contentValid = true
        finishContentUpdate()
      }
      return
    }
    heldContent = undefined
    const transitionProps =
      transition && (transition.state.props || transition.props)
    const mode = transitionProps && transitionProps.mode
    let delayedLeaveSource: TransitionHooks | undefined
    // the previous vnode stays in the DOM while a fallback shows: patch it
    let prevVNode = rendered
    if (
      slotResolutionState.activeFallback &&
      slotContentValid &&
      (transition || frag.$transition)
    ) {
      if (slotResolutionState.held === 'entering' && contentLeave) {
        // the fallback waiting on the content root's leave never shows: the
        // content enters once that leave ends, as vdom's latest child
        clearSlotFallback(slotResolutionState)
        pendingOutIn = { content: slotContent, placeholder: prevVNode }
        contentValid = true
        contentLeave.push(resumeOutIn)
        finishContentUpdate()
        return
      }
      if (!transition) {
        // hooks an enclosing vdom Transition relayed: it sequences the swap
        // on its own state, the fallback leaving as its old child
        clearSlotFallback(slotResolutionState)
      } else if (mode === 'out-in') {
        pendingOutIn = { content: slotContent, placeholder: prevVNode }
        if (leaveSlotFallback(slotResolutionState, transition, resumeOutIn)) {
          return
        }
        pendingOutIn = undefined
      } else if (mode === 'in-out') {
        // the fallback leaves once the content has entered: the content
        // claims the leave below, as a vapor outlet's does (exposeSlotContent)
        leaveSlotFallback(slotResolutionState, transition, NOOP, true)
      } else {
        // the fallback leaves before the content enters, as vdom unmounts
        // the old child first
        leaveSlotFallback(slotResolutionState, transition, NOOP)
      }
      // The content mounts where the vdom child replacing the fallback would:
      // after it. The invalid vnode ahead of it goes rather than being
      // patched.
      if (prevVNode) {
        removeContent(prevVNode, currentParentNode!)
        prevVNode = null
      }
    }
    if (
      slotContentValid &&
      transition &&
      mode === 'in-out' &&
      !(prevVNode && isValidVNodeChild(prevVNode))
    ) {
      // in-out: content entering under the Transition runs the leave left on
      // it, that of this outlet's fallback or an enclosing outlet's
      const pendingLeave = claimPendingLeave(transition.state)
      if (pendingLeave) {
        delayedLeaveSource = { delayedLeave: pendingLeave } as TransitionHooks
      }
    }
    // valid content leaving to a fallback: the outlet's own, or one of an
    // enclosing outlet a forwarded root reports to (its boundary chain holds
    // only the providers of its own host; the hosts above decide)
    let leaving = false
    if (
      prevVNode &&
      !slotContentValid &&
      transition &&
      isContentValid() &&
      (localFallback || slotBoundary)
    ) {
      if (mode === 'out-in') {
        // vdom's comment child: out-in holds nothing for it, the content
        // leaves on its own and the outlet resolves the fallback at once; a
        // fallback with a child to animate waits on that leave
        // (commitSlotFallback, awaitLeavingRoot)
        const own: (() => void)[] = []
        if (
          prepareTransitionLeave(
            prevVNode,
            undefined,
            transitionProps!,
            transition.state,
            transition.instance,
            () => endContentLeave(own),
          )
        ) {
          contentLeave = own
          transition.state.awaitLeave = awaitLeavingRoot
          leaving = true
        }
      } else if (mode === 'in-out') {
        // the leave waits for the fallback to enter; see patchSlotVNode
        prepareTransitionLeave(
          prevVNode,
          (inOutLeave = {} as TransitionHooks),
          transitionProps!,
          transition.state,
          transition.instance,
          NOOP,
        )
        leaving = true
      }
    }
    const transitionChild = prepareInteropSlotTransition(
      frag,
      slotContent,
      // its leave is prepared already
      leaving ? undefined : prevVNode || undefined,
      resumeOutIn,
      inheritRoot,
      delayedLeaveSource,
    )
    const nextVNode = transitionChild || slotContent
    if (
      prevVNode &&
      transitionChild &&
      transition &&
      transition.state.isLeaving
    ) {
      // Suspend the incoming content while the outgoing vnode's leave
      // finishes: the renderer owns the placeholder meanwhile, and
      // resumeOutIn completes the switch.
      pendingOutIn = { content: slotContent, placeholder: nextVNode }
      setVNode(nextVNode)
      rendered = nextVNode
      internals.p(
        prevVNode,
        nextVNode,
        currentParentNode!,
        currentAnchor,
        mountParent as any,
        suspense,
        slotNamespace,
        null,
      )
      // the leave waited on is the content root's own (paired after all, see
      // awaitLeavingRoot): it resumes this swap. One the content rendered
      // past is not: the swap's own leave resumes it.
      if (contentLeaveState) contentLeave!.push(resumeOutIn)
      return
    }
    // Preserve the original slot wrapper's scope IDs for :slotted
    // styles.
    patchSlotVNode(
      prevVNode,
      nextVNode,
      slotContent.slotScopeIds,
      slotContentValid,
      hydrated,
    )
  }

  // `vnode` and `$key` move together: the key identifies the exposed vnode.
  function setVNode(vnode: VNode | null): void {
    frag.vnode = vnode
    const child = vnode && getRawTransitionChild(vnode)
    frag.$key = child ? vnodeKeyOf(child) : undefined
  }

  /** Commit rendered output, deriving the content nodes and validity. */
  function setRendered(
    renderedContent: VNode | null,
    knownValid?: boolean,
  ): void {
    const prevRendered = rendered
    rendered = renderedContent
    if (renderedContent) {
      // a vnode's tree is fixed once patched: child self-updates refresh the
      // same one
      if (renderedContent !== prevRendered) {
        liveVNode = hasVaporSlot(renderedContent) ? renderedContent : null
      }
      contentNodes = resolveVNodeNodes(
        renderedContent,
        renderedContent === liveVNode,
      )
      contentValid =
        knownValid === undefined
          ? isValidVNodeChild(renderedContent)
          : knownValid
    } else {
      liveVNode = null
      contentNodes = EMPTY_BLOCK
      contentValid = false
    }
    contentResolved = true
  }

  /**
   * One-shot hydration claimer: adopts the SSR-rendered slot content instead
   * of mounting. Runs only on the first render pass under an active hydration
   * cursor; later passes take the CSR paths above.
   */
  function hydrateContent(slotContent: VNode, slotContentValid: boolean): void {
    // Self-containment guard, and the DCE gate: everything below is
    // hydration-only, so with no SSR entry bundled `isHydrating` folds to
    // false and this body drops out of CSR bundles.
    if (!isHydrating) return
    // An empty VDOM slot fragment is still the hydration owner of the
    // SSR fragment markers when no fallback takes over. Keep hydrating
    // that content so later updates can patch inside the existing
    // range instead of mounting before it.
    if (slotContentValid || !localFallback) {
      setVNode(slotContent)
      const refreshSlotVNode = () => {
        contentNodes = resolveVNodeNodes(slotContent, slotContent === liveVNode)
        slotResolutionState.syncNodes()
        notifyUpdated()
      }
      trackSlotVNodeUpdatesWithRefresh(
        slotContent,
        refreshSlotVNode,
        notifyBeforeRowUpdate,
      )
      const hydrationParent =
        (currentHydrationNode && parentNode(currentHydrationNode)) ||
        currentHydrationParent!
      hydrateVNode(
        slotContent,
        mountParent as any,
        frag.ctx.slotScopeIds,
        suspense,
      )
      // Remember the slot outlet insertion point outside the hydrated VNode range.
      // The hydrated content itself may be removed by later VDOM patches before the
      // fallback is inserted.
      currentParentNode = hydrationParent
      currentAnchor = internals.n(slotContent) as Node | null
      setRendered(slotContent, slotContentValid)
      // the content hydrates ahead of the Transition's hooks and the root
      // scope ids reaching the outlet: a pass of its own makes its root the
      // Transition's child, which takes them and the attrs (`inheritRoot`)
      if (flattened) {
        queuePostFlushCb(() => {
          if (!slotResolutionState.disposed && rendered === slotContent) {
            inContentContext(() =>
              applyVNodeContent(slotContent, slotContentValid, true),
            )
          }
        })
      }
    } else {
      setVNode(null)
      setRendered(null)
    }
    finishContentUpdate()
  }
}

// VDOM fragment unmount can ask Vapor to dispose a block with doRemove=false,
// leaving no container from the renderer. Most blocks clean up without it, but
// nested KeepAlive branches need the current host parent to remove their live
// block and let deeper cleanup such as Teleport teardown run.
function needsHostParentForRemove(block: Block): boolean {
  if (isVaporComponent(block)) {
    return isKeepAlive(block) || needsHostParentForRemove(block.block)
  }
  if (isArray(block)) {
    return block.some(needsHostParentForRemove)
  }
  if (isFragment(block)) {
    return needsHostParentForRemove(block.nodes)
  }
  return false
}

export const vaporInteropPlugin: Plugin = app => {
  // vdom Suspense boundaries reach vapor through the interop: the vapor
  // suspense paths run whenever the bundle holds the component
  if (__FEATURE_SUSPENSE__ && isVdomSuspenseEnabled) {
    enableSuspense()
  }
  // likewise for a vdom KeepAlive
  if (isVdomKeepAliveEnabled) enableKeepAlive()
  setInteropEnabled()
  registerAttrsProto(getSlotPropsProto)
  enableInteropDynamicSlots()
  enableScopeId()
  setApplyTransitionHooks(applyRelayedTransitionHooks)
  setVaporInteropEnabled()
  app._context.vapor = vaporInteropImpl
  const internals = ensureRenderer().internals
  app._context.vdom = {
    mount: createVDOMComponent.bind(null, internals),
    slot: renderVDOMSlot.bind(null, internals),
    mountVNode: mountDynamicVNode.bind(null, internals),
  } satisfies VdomInVaporInterface
  const mount = app.mount
  app.mount = ((...args) => {
    optimizePropertyLookup()
    return mount(...args)
  }) satisfies App['mount']
}

function hydrateVNode(
  vnode: VNode,
  parentComponent: ComponentInternalInstance | null,
  slotScopeIds: string[] | null = null,
  parentSuspense: SuspenseBoundary | null = null,
) {
  const node = currentHydrationNode
  if (!node) {
    const parent = currentHydrationParent!
    if (!isRecreatedNode(parent)) {
      warnHydrationNodeMismatch(
        null,
        vnode.type,
        parent instanceof Element ? parent : null,
      )
    }
    const prev = currentInstance
    simpleSetCurrentInstance(null)
    runWithoutHydration(() =>
      ensureRenderer().internals.p(
        null,
        vnode,
        parent as any,
        null,
        parentComponent,
        parentSuspense,
        getContainerType(parent as Element),
        slotScopeIds,
      ),
    )
    simpleSetCurrentInstance(prev)
    return
  }
  // the vdom hydrator may replace `node` (an appearing Transition's <template>)
  const parent = parentNode(node)!
  const prevSibling = node.previousSibling
  if (!vdomHydrateNode) vdomHydrateNode = ensureHydrationRenderer().hydrateNode!
  const prev = currentInstance
  simpleSetCurrentInstance(null)
  const nextNode = vdomHydrateNode(
    node,
    vnode,
    parentComponent,
    parentSuspense,
    slotScopeIds,
    false,
  )
  simpleSetCurrentInstance(prev)
  // replaced: keep the first replacement node in the replaced logical slot and
  // mark any extra siblings before `nextNode` untracked so sibling indexing
  // stays aligned with the server tree
  if (parentNode(node) !== parent) {
    const first = prevSibling ? prevSibling.nextSibling : parent.firstChild
    if (first && first !== nextNode) {
      updateLastLocatedLogicalChild(parent as ParentNode, node, first)
      replaceComponentUnit(node, first)
      markUntrackedRange(first.nextSibling, nextNode)
    }
  }
  setCurrentHydrationNode(nextNode, parent)
}

// The fallback block of the outlet at `depth` on the slot's chain (0 is the
// outlet that rendered the slot, then each enclosing one); its boundary hands
// it out only while that outlet is on the chain.
function createFallback(
  state: InteropVaporSlotState,
  depth: number,
  parentComponent: ComponentInternalInstance | null,
  // the slot's vnode as mounted: its group and key hold for the slot's life
  vnode: VNode,
): BlockFn {
  const outlets = (state.outletsRef ||= shallowRef(state.outlets))
  const internals = ensureRenderer().internals
  const group = isTransitionEnabled ? vnode.vs!.group : undefined
  // under a TransitionGroup every row is a child of the group, keyed under
  // the fallback's key, as vdom renders the rows of its slot fragment (the
  // fragments of a v-for flattened)
  const fallbackKey = group && groupOwnerKey(vnode) + '_fb'
  return () => {
    const frag = createVNodeChildrenFragment(
      internals,
      () => {
        // through the ref: an owner re-render swaps the fallback body, and
        // the effect patches it in place
        const outlet = outlets.value[depth]
        const children =
          outlet && invokeSlotFallback(outlet.fallback, outlet.owner)
        if (children == null) return EMPTY_VNODES
        const rows = normalizeInteropSlotValue(children)
        // the clone attrs of the slot's vnode reach the fallback showing in
        // place of its content, inherited as by the root of a vdom component
        const fallthrough = state.fallthrough
        const attrs = fallthrough && fallthrough.attrs
        const root =
          attrs && attrs !== EMPTY_OBJ && filterSingleRoot(rows, false)
        if (
          root &&
          root.shapeFlag & (ShapeFlags.ELEMENT | ShapeFlags.COMPONENT)
        ) {
          rows[rows.indexOf(root)] = cloneVNode(root, attrs)
        }
        return group ? getTransitionRawChildren(rows, false, fallbackKey) : rows
      },
      parentComponent,
      group,
    )
    return frag
  }
}

// Mounts a slot the server rendered nothing of, as on the client and ahead of
// `close`: the end of the range the slot owns from `open` on, or a marker of
// something else. A fallback the server rendered in its place
// (`fallbackRange`) is adopted where it is.
function mountSlotWithoutHydration(
  vnode: VNode,
  open: Node | null,
  close: Node,
  parentComponent: ComponentInternalInstance | null,
  parentSuspense: SuspenseBoundary | null,
  slotScopeIds: string[] | null,
  fallbackRange?: SlotFallbackRange,
): void {
  const container = parentNode(close)!
  const mount = () => {
    // the slot's own start node as on mount, ahead of a fallback adopted in
    // place (its nodes may be replaced as they are adopted)
    const start = open || createTextNode()
    if (!open) {
      insert(start, container, fallbackRange ? fallbackRange.first : close)
    }
    const block = (vnode.vb = renderVaporSlot(
      vnode,
      parentComponent,
      parentSuspense,
      slotScopeIds,
      fallbackRange,
    ))
    let anchor = close
    if (!open) {
      // a self anchor as on mount
      anchor = createTextNode()
      insert(anchor, container, close)
    }
    vnode.el = start
    vnode.anchor = anchor
    insert(block, container, anchor, parentSuspense)
  }
  if (fallbackRange) hydrateSlotFallbackRange(fallbackRange, mount)
  else runWithoutHydration(mount)
}

// The server rendered the fallback of this outlet in place of its content, the
// slot and what is around it. Only the slot has anything to adopt, that
// fallback, where it is: the slot, the fragments down to it and what is beside
// it mount around it, as on the client. All of them are vnodes, or no outlet
// would have been attached.
function hydrateOutletFallback(
  children: VNode[],
  node: Node,
  close: Node,
  // outlets between this one and the slot: its index among the slot's
  depth: number,
  parentComponent: ComponentInternalInstance | null,
  parentSuspense: SuspenseBoundary | null,
  slotScopeIds: string[] | null,
): Node {
  const container = parentNode(node)!
  const internals = ensureRenderer().internals
  // the fallback is ahead until the slot has adopted it, behind after
  let next: Node = node
  for (let i = 0; i < children.length; i++) {
    const child = children[i]
    if (child.vs) {
      const outlets = child.vs.outlets
      mountSlotWithoutHydration(
        child,
        null,
        close,
        parentComponent,
        parentSuspense,
        slotScopeIds,
        {
          // the slot's own outlet comes first among them, and is no fragment
          depth: outlets && outlets[0].innerIds == null ? depth + 1 : depth,
          first: node,
          close,
        },
      )
      next = close
    } else if (hasVaporSlot(child)) {
      insert((child.el = createTextNode()), container, next)
      next = hydrateOutletFallback(
        child.children as VNode[],
        node,
        close,
        child.vo ? depth + 1 : depth,
        parentComponent,
        parentSuspense,
        concatInteropScopeIds(slotScopeIds, child.slotScopeIds),
      )
      insert((child.anchor = createTextNode()), container, next)
    } else {
      runWithoutHydration(() =>
        internals.p(
          null,
          child,
          container as any,
          next as any,
          parentComponent,
          parentSuspense,
          getContainerType(container as Element),
          slotScopeIds,
        ),
      )
    }
  }
  return next
}

function hasVaporSlot(vnode: VNode): boolean {
  return (
    isVdomInVaporEnabled &&
    (!!vnode.vs ||
      (vnode.type === Fragment &&
        isArray(vnode.children) &&
        (vnode.children as VNode[]).some(hasVaporSlot)))
  )
}

// Hands the fallback of a vdom outlet over to the vapor slot its content
// consists of, if it is that one slot: the slot resolves it once it renders
// empty. Lives here rather than beside `renderSlot` so that vdom-only bundles
// carry none of it.
function attachSlotOutlet(
  content: VNodeArrayChildren,
  fallback: () => VNodeArrayChildren,
  owner: ComponentInternalInstance | null,
): boolean {
  if (!isVdomInVaporEnabled) return false
  let slot = findLoneSlot(content, 0) ? loneSlot : null
  if (slot) {
    slot = copyKeptPath(content)
    // never written in place: clones share the records
    const vs = slot.vs!
    const outlet = { fallback, owner, innerIds: loneSlotInnerIds }
    vs.outlets = vs.outlets ? vs.outlets.concat(outlet) : [outlet]
  }
  loneSlot = null
  return !!slot
}

// A vnode its owner keeps (`<slot v-once/>`, the slot or a fragment around
// it) is every placement's: the record goes on copies taking its place, from
// the first kept vnode down to the slot, whose copy is returned.
function copyKeptPath(vnodes: VNodeArrayChildren, kept = false): VNode {
  const i = (vnodes as VNode[]).findIndex(hasVaporSlot)
  let child = vnodes[i] as VNode
  if (kept || child.cacheIndex != null) {
    kept = true
    child = vnodes[i] = cloneVNode(child)
    if (!child.vs) child.children = (child.children as VNode[]).slice()
  }
  return child.vs ? child : copyKeptPath(child.children as VNode[], kept)
}

// scratch of the walk below, which runs no user code and cannot re-enter
let loneSlot: VNode | null = null
let loneSlotInnerIds = 0

// Looks for the vapor slot in outlet content through fragments (an outlet
// inside renders one) and past comments, the way `ensureValidVNode` does, and
// leaves it in the scratch above. False once the content cannot be that one
// slot: valid vdom content, a second slot, or a list.
function findLoneSlot(vnodes: VNodeArrayChildren, pathIds: number): boolean {
  for (let i = 0; i < vnodes.length; i++) {
    const child = vnodes[i]
    if (!isVNode(child)) return false
    if (child.vs) {
      if (loneSlot) return false
      loneSlot = child
      loneSlotInnerIds = pathIds
    } else if (child.type === Fragment) {
      if (
        (child.patchFlag > 0 &&
          child.patchFlag &
            (PatchFlags.KEYED_FRAGMENT | PatchFlags.UNKEYED_FRAGMENT)) ||
        !findLoneSlot(
          child.children as VNodeArrayChildren,
          // what the renderer appends to the patch context on the way in
          pathIds + (child.slotScopeIds ? child.slotScopeIds.length : 0),
        )
      ) {
        return false
      }
    } else if (child.type !== VNodeComment) {
      return false
    }
  }
  return true
}

interface InteropVaporSlotState {
  // Innermost first. Only mounted fallback bodies need to track patches.
  outlets: readonly VdomSlotOutlet[]
  outletsRef?: ShallowRef<readonly VdomSlotOutlet[]>
  // the content vnode's clone attrs (see VNode.vs.attrs)
  fallthrough?: SlotFallthroughOwner
  dirs?: VaporSlotDirs
  ref?: {
    update(vnode: VNode, ref: VNodeNormalizedRef): void
    stop(): void
  }
  // dev only: in-place HMR updaters for dynamic vnodes / forwarded vdom slots
  hmrUpdaters?: Map<VaporFragment, () => void>
}

function resolveInteropVaporSlotState(vnode: VNode): InteropVaporSlotState {
  const slot = vnode.vs!
  let state = slot.state as InteropVaporSlotState | undefined
  if (!state) {
    state = { outlets: slot.outlets || EMPTY_ARR }
    slot.state = state
  }
  return state
}

function syncInteropVaporSlotState(n1: VNode, n2: VNode): void {
  const prevState = n1.vs!.state as InteropVaporSlotState
  n2.vs!.state = prevState
  const prev = prevState.outlets
  const outlets = (prevState.outlets = n2.vs!.outlets || EMPTY_ARR)
  if (prevState.outletsRef) prevState.outletsRef.value = outlets
  // A new fallback body patches in place. Only adding or removing an
  // outlet needs a recheck, after this owner's slot props have taken effect.
  if (prev.length !== outlets.length) {
    const frag = n2.vb as RenderContextFragment
    const state = frag.slotState!
    state.fallbackDirty = true
    const owner = frag.renderInstance
    queueJob(
      state.boundary.markDirty,
      owner ? owner.uid : undefined,
      false,
      Infinity,
    )
  }
  const fallthrough = prevState.fallthrough
  if (fallthrough) {
    fallthrough.attrsRef.value = n2.vs!.attrs || EMPTY_OBJ
    applySlotFallthrough(fallthrough)
  }
}

function setVaporSlotRef(
  vnode: VNode,
  rawRef: VNodeNormalizedRef,
  suspense: SuspenseBoundary | null,
  isUnmount: boolean,
): void {
  if (!isVdomInVaporEnabled) return
  const state = resolveInteropVaporSlotState(vnode)
  if (isUnmount) {
    if (state.ref) state.ref.stop()
    return
  }
  if (state.ref) {
    state.ref.update(vnode, rawRef)
    return
  }

  // Keep the last assigned target separate from the slot's range anchors.
  // The ordinary VDOM setter owns ref arrays, setup refs and pending jobs.
  const target = createVNode(Fragment)
  let assigned: VNodeNormalizedRef | undefined
  // what the component the root chain ends at exposes: its ref, as in VDOM
  let exposed: object | null | undefined
  // the chain goes through an async component: while it renders nothing the
  // ref stays unset, as in VDOM
  let asyncRoot = false
  // A probe ref in a vdom async wrapper's array (see `createVDOMComponent`)
  // reports what vdom sets it to and when, a first mount under Suspense or a
  // deferred hydration too.
  let probed: VNode | undefined
  let probe!: { i: ComponentInternalInstance; r: (value: any) => void }
  let probing = false
  let forwarded: object | null | undefined
  const unprobe = () => {
    if (probed) {
      // what the wrapper rendered may keep a copy
      probe.r = NOOP
      removeItem(probed.ref as (typeof probe)[], probe)
      probed = undefined
    }
  }
  const probeAsyncWrapper = (wrapper: VNode) => {
    probing = true
    if (probed === wrapper) return forwarded
    unprobe()
    probed = wrapper
    forwarded = undefined
    const ref = wrapper.ref
    // a `<component :is="vnode">` one comes with a ref of its own
    const refs = isArray(ref) ? ref : (wrapper.ref = ref ? [ref] : [])
    refs.push(
      (probe = {
        i: isArray(rawRef) ? rawRef[0].i : rawRef.i,
        r: (value: any) => {
          if (value !== forwarded) {
            forwarded = value
            queueUpdate()
          }
        },
      }),
    )
    // What the wrapper rendered before, if it forwarded this ref to it,
    // re-pointed to the array so that vdom diffs it against itself on the
    // next patch.
    let inner = wrapper.component && wrapper.component.subTree
    while (inner && inner.ref === ref && inner.component) {
      inner.ref = refs
      if (!isAsyncWrapper(inner)) {
        forwarded =
          inner.shapeFlag & ShapeFlags.STATEFUL_COMPONENT
            ? getComponentPublicInstance(inner.component)
            : inner.el
        break
      }
      inner = inner.component.subTree
    }
    return forwarded
  }
  // VDOM sets the ref again on every patch of the vnode
  let patched = true
  const hooks: Function[][] = []
  const clearHooks = () => {
    for (const list of hooks) removeItem(list, queueUpdate)
    hooks.length = 0
  }
  const unset = () => {
    if (assigned) {
      const ref = assigned
      assigned = undefined
      vdomSetRef(ref, null, suspense, target, true)
    }
  }
  const update: SchedulerJob = () => {
    clearHooks()
    const block = vnode.vb
    exposed = undefined
    asyncRoot = probing = false
    const el =
      (vnode.vs!.attrs &&
        isFragment(block) &&
        getRootElement(block.nodes, visitor)) ||
      exposed ||
      (asyncRoot ? null : vnode.el)
    // the root moved off the wrapper
    if (!probing) unprobe()
    if (el !== target.el) {
      // a replaced root is the old one's unmount
      unset()
      if (update.flags! & SchedulerJobFlags.DISPOSED) return
    } else if (!patched) {
      return
    }
    patched = false
    target.el = el
    if (!el) return
    const oldRef = assigned
    assigned = rawRef
    vdomSetRef(rawRef, oldRef || null, suspense, target)
  }
  // The VDOM owner patches before the slot's effects. Resolve after those
  // effects, including for function refs, and before mounted/updated hooks.
  const queueUpdate = () => queuePostFlushCb(update, -1)
  const track = (list: Function[]) => {
    registerRootHook(list, queueUpdate)
    hooks.push(list)
  }
  const visitor: RootChainVisitor = {
    excludeSlotOutlets: true,
    onDynamicFragment: frag => track((frag.u ||= [])),
    onInteropFragment: frag => {
      track((frag.u ||= []))
      const content = frag.vnode
      if (content && content.shapeFlag & ShapeFlags.STATEFUL_COMPONENT) {
        if (isAsyncWrapper(content)) {
          asyncRoot = true
          exposed = probeAsyncWrapper(content)
        } else {
          exposed = getComponentPublicInstance(content.component!)
        }
        return true
      }
    },
    onComponent: comp => {
      if (__DEV__) track((comp.hmrRootHooks ||= []))
      if (isPendingInteropSetup(comp)) track((comp.bm ||= []))
      // a functional component's ref is its root element
      if (isAsyncComponentEnabled && isAsyncWrapper(comp)) {
        asyncRoot = true
        const block = comp.block
        // As in vdom, the ref goes to the component it loads or to the
        // loading one, not to the error component. Until it renders, a
        // deferred hydration holds the server's nodes.
        if (
          isDynamicFragment(block) &&
          getAsyncWrapperInner(comp) === undefined &&
          block.current !== AsyncBranch.LOADING
        ) {
          track((block.u ||= []))
          return true
        }
      } else if (!isFunction(comp.type)) {
        exposed = getExposed(comp)
        return true
      }
    },
  }
  state.ref = {
    update(next, ref) {
      vnode = next
      rawRef = ref
      patched = true
      queueUpdate()
    },
    stop() {
      update.flags! |= SchedulerJobFlags.DISPOSED
      clearHooks()
      unprobe()
      state.ref = undefined
      unset()
    },
  }
  update()
}

// The vdom directives of the slot's vnode (`withDirectives` on a clone of the
// content, element-plus `ElOnlyChild`) go with the root element of the
// content, as with the element a vdom slot hands out, and follow its branch
// switches as that element's unmount and mount.
interface VaporSlotDirs {
  el: Element | null
  vnode: VNode
  // the bindings `el` was mounted or last updated with
  carried: VNode
  parent: ComponentInternalInstance | null
  suspense: SuspenseBoundary | null
}

function mountVaporSlotDirs(
  vnode: VNode,
  block: Block,
  parent: ComponentInternalInstance | null,
  suspense: SuspenseBoundary | null,
): void {
  const dirs: VaporSlotDirs = {
    el: null,
    vnode,
    carried: vnode,
    parent,
    suspense,
  }
  ;(vnode.vs!.state as InteropVaporSlotState).dirs = dirs
  // a fragment off the chain (a deactivated KeepAlive branch) keeps it
  const release = (nodes: Block) => {
    if (getRootElement(nodes) === dirs.el) releaseVaporSlotDirs(dirs)
  }
  const mount = () => {
    const el = getRootElement(block, visitor)
    if (el === dirs.el) return
    // vdom content replaced or dropped its root
    releaseVaporSlotDirs(dirs)
    if (!el) return
    dirs.el = el
    const vnode = (dirs.carried = dirs.vnode)
    invokeInteropDirsHook(dirs, el, vnode, 'created')
    invokeInteropDirsHook(dirs, el, vnode, 'beforeMount')
    queuePostRenderEffect(
      () => invokeInteropDirsHook(dirs, el, dirs.vnode, 'mounted'),
      undefined,
      suspense,
    )
  }
  const visitor: RootChainVisitor = {
    onDynamicFragment: frag => {
      registerRootHook((frag.bu ||= []), release)
      registerRootHook((frag.bm ||= []), mount)
    },
    // vdom content mounts once inserted
    onInteropFragment: frag => registerRootHook((frag.u ||= []), mount),
    onComponent: comp => {
      if (__DEV__) registerRootHook((comp.hmrRootHooks ||= []), mount)
      // an async setup mounts its root once it settles
      if (isPendingInteropSetup(comp)) registerRootHook((comp.bm ||= []), mount)
    },
  }
  mount()
}

function updateVaporSlotDirs(n1: VNode, n2: VNode): void {
  const dirs = (n1.vs!.state as InteropVaporSlotState).dirs
  if (!dirs) return
  dirs.vnode = n2
  const el = dirs.el
  if (!el) return
  invokeInteropDirsHook(dirs, el, n2, 'beforeUpdate', n1)
  queuePostRenderEffect(
    () => {
      // a root the update replaced was mounted, not patched
      if (dirs.el !== el) return
      dirs.carried = n2
      invokeInteropDirsHook(dirs, el, n2, 'updated', n1)
    },
    undefined,
    dirs.suspense,
  )
}

function unmountVaporSlotDirs(vnode: VNode): void {
  const state = vnode.vs && (vnode.vs.state as InteropVaporSlotState)
  if (state && state.dirs) releaseVaporSlotDirs(state.dirs)
}

function releaseVaporSlotDirs(dirs: VaporSlotDirs): void {
  const el = dirs.el
  if (!el) return
  const vnode = dirs.carried
  dirs.el = null
  invokeInteropDirsHook(dirs, el, vnode, 'beforeUnmount')
  queuePostRenderEffect(
    () => invokeInteropDirsHook(dirs, el, vnode, 'unmounted'),
    undefined,
    dirs.suspense,
  )
}

// The fallthrough owner for the single root of the content a vdom slot
// function call returned: a vdom `cloneVNode` of that content vnode adds the
// attrs, as an `asChild`-style component does.
interface SlotFallthroughOwner extends FallthroughOwner {
  attrsRef: ShallowRef<Record<string, any>>
  // Attaches the attrs to an element root (a component root took them at its
  // creation). Deferred until there are attrs: most content is never cloned.
  apply?: () => void
}

function createSlotFallthroughOwner(
  attrs: Record<string, any>,
  instance: ComponentInternalInstance | null,
): SlotFallthroughOwner {
  const attrsRef = shallowRef(attrs)
  return {
    type: EMPTY_OBJ as VaporComponent,
    get attrs() {
      const attrs = attrsRef.value
      return Object.keys(attrs).length ? attrs : EMPTY_OBJ
    },
    attrsRef,
    instance,
  }
}

function applySlotFallthrough(owner: SlotFallthroughOwner): void {
  const apply = owner.apply
  if (apply && owner.attrs !== EMPTY_OBJ) {
    owner.apply = undefined
    apply()
  }
}

function renderVaporSlot(
  vnode: VNode,
  parentComponent: ComponentInternalInstance | null,
  parentSuspense: SuspenseBoundary | null,
  // the raw slot patch context; kept off the vnode so cached/cloned VaporSlot
  // vnodes never accumulate it
  contextSlotScopeIds: string[] | null,
  fallbackRange?: SlotFallbackRange,
): Block {
  const prev = currentInstance
  const prevCtx = currentRenderContext
  simpleSetCurrentInstance(parentComponent)
  if (__FEATURE_SUSPENSE__ && isSuspenseEnabled && parentSuspense) {
    setRenderContext(deriveSuspense(prevCtx, parentSuspense))
  }
  if (parentComponent && !parentComponent.vapor) initVdomOwner(parentComponent)
  // Forwarded vapor `<slot>` outlets inside a vapor slot rendered by vdom must
  // use SlotFragment to report validity flips to this host's boundary.
  enableSlotFragment()
  // a vdom Transition's or TransitionGroup's hooks reach vapor (see `mount`);
  // before the slot's boundaries are created: they hold under the hooks
  if (
    isVdomTransitionEnabled &&
    (vnode.transition || (vnode.vs && vnode.vs.group))
  ) {
    ensureTransitionHooksRegistered()
  }
  try {
    if (!vnode.vs || !vnode.vs.slot) {
      return EMPTY_BLOCK
    }
    const slotState = resolveInteropVaporSlotState(vnode)
    const frag = createInteropFragment(null, SLOT_OUTLET)
    // The vnode-derived slot context becomes the creation ambient for the
    // vapor-rendered content, restored via the fragment's render seam. The
    // slot owner stops at the component, as in createComponent: the slot
    // function restores its author.
    // raw patch context, the vnode's own ids, then deep slot-content
    // inheritance (root-only excluded)
    const inherited = getInheritedScopeIds(vnode, parentComponent, false)
    const inheritedIds = inherited.length ? inherited : null
    const outerCtx = frag.ctx
    frag.ctx = deriveRenderContext(
      outerCtx,
      null,
      outerCtx.slotBoundary,
      concatInteropScopeIds(
        concatInteropScopeIds(contextSlotScopeIds, vnode.slotScopeIds),
        inheritedIds,
      ),
      outerCtx.suspense,
    )
    if (__DEV__) frag.ctx = deriveHmrSlot(frag.ctx, slotState)
    let contentNodes: Block = EMPTY_BLOCK
    const slotBoundary = frag.ctx.slotBoundary
    let slotResolutionState!: SlotResolutionState
    const markDirty = () => markSlotResolutionDirty(slotResolutionState)
    const rootBoundary = createSlotBoundary(
      frag,
      markDirty,
      isTransitionEnabled
        ? () => isHoldingSlotContent(slotResolutionState)
        : undefined,
    )
    // All forwarding outlets share one host and notification boundary.
    // Only their fallback bodies and slotted scope ids differ.
    const getFallback = (depth: number): BlockFn | undefined => {
      const outlet = slotState.outlets[depth]
      if (!outlet) return
      const render = createFallback(slotState, depth, parentComponent, vnode)
      const inner = outlet.innerIds
      if (inner == null) return render
      // Strip the inner fragments' slotted ids and the slot vnode's own.
      const kept =
        contextSlotScopeIds && inner
          ? contextSlotScopeIds.slice(0, -inner)
          : contextSlotScopeIds
      const scopeIds = concatInteropScopeIds(
        kept && kept.length ? kept : null,
        inheritedIds,
      )
      return () =>
        withRenderContext(
          deriveSlotScopeIds(currentRenderContext, scopeIds),
          render,
        )
    }
    // A consumer may first clone the content on a later render. Component
    // roots need the owner at creation, even before any attrs arrive.
    const fallthrough = vnode.vs.attrs
      ? (slotState.fallthrough = rootBoundary.fallthroughOwner =
          createSlotFallthroughOwner(vnode.vs.attrs, parentComponent))
      : undefined
    frag.getContent = () => contentNodes
    frag.slotState = slotResolutionState = {
      boundary: rootBoundary,
      getFallback,
      activeFallback: null,
      getContent: frag.getContent,
      // the slot's own end anchor, wherever vdom has placed it by now (a
      // patch carries the node over, a remount renders anew)
      getParentNode: () => (vnode.anchor ? vnode.anchor.parentNode : null),
      getAnchor: () => vnode.anchor as Node | null,
      isUpdating: true,
      isContentValid: () => isValidSlot(contentNodes),
      syncNodes: () => {
        frag.nodes = resolveExposedSlotNodes(slotResolutionState)
      },
      notifyParent: slotBoundary && slotBoundary.markDirty,
    }
    // under a vdom Transition (the hooks are on the vnode before the slot
    // renders), a fallback committed later transitions with the hooks the
    // Transition applied to the fragment; under a vdom TransitionGroup, the
    // content and the fallback swap in sequence under the group's
    if (isTransitionEnabled && (vnode.transition || vnode.vs.group)) {
      installInteropTransitionAccessor(slotResolutionState, frag)
    }
    const dispose = (parentNode?: ParentNode): void => {
      if (slotResolutionState.disposed) return
      slotResolutionState.disposed = true
      disposeSlotResolution(slotResolutionState, parentNode)
    }

    try {
      const renderContent = (): void => {
        contentNodes =
          runWithRenderCtx(frag, () =>
            withSlotBoundary(rootBoundary, () => invokeVaporSlot(vnode)),
          ) || EMPTY_BLOCK
        slotResolutionState.ownerScope = vnode.vs!.scope
        if (fallthrough) {
          const scope = vnode.vs!.scope
          fallthrough.apply = () =>
            rootBoundary.run(() =>
              applyFallthroughAttrs(contentNodes, fallthrough, scope),
            )
          applySlotFallthrough(fallthrough)
        }
        recheckSlotResolution(slotResolutionState)
      }
      if (fallbackRange) {
        fallbackRange.boundary = rootBoundary
        fallbackRange.getContent = frag.getContent
      }
      if (isHydrating) {
        withHydratingSlotBoundary(renderContent)
      } else {
        renderContent()
      }
      slotResolutionState.isUpdating = false
      frag.insert = (parentNode, anchor, parentSuspense) =>
        placeSlotContent(
          slotResolutionState,
          parentNode,
          anchor,
          parentSuspense,
        )
      frag.move = (
        parentNode,
        anchor,
        moveType,
        parentComponent,
        parentSuspense,
      ) =>
        placeSlotContent(
          slotResolutionState,
          parentNode,
          anchor,
          parentSuspense,
          moveType,
          parentComponent,
        )
      frag.remove = parentNode => {
        remove(contentNodes, parentNode)
        dispose(parentNode)
      }
      if ((isVdomDirectivesEnabled || isVShowEnabled) && vnode.dirs) {
        mountVaporSlotDirs(vnode, frag, parentComponent, parentSuspense)
      }

      return frag
    } catch (e) {
      dispose()
      stopVaporSlotScope(vnode)
      throw e
    }
  } finally {
    setRenderContext(prevCtx)
    simpleSetCurrentInstance(prev)
  }
}

function stopVaporSlotScope(vnode: VNode): void {
  const state =
    vnode.vs && (vnode.vs.state as InteropVaporSlotState | undefined)
  if (state && state.ref) state.ref.stop()
  if (vnode.vs && vnode.vs.scope) {
    const scope = vnode.vs.scope
    vnode.vs.scope = undefined
    const prevSub = setActiveSub()
    try {
      scope.stop()
    } finally {
      setActiveSub(prevSub)
    }
  }
}

/**
 * Slot functions can create renderEffects while evaluating their block.
 * Those effects live in this detached scope, which only the vnode's re-mount
 * and unmount stop: after the vapor component passing the slot unmounted, not
 * with the scope that happens to render the vdom outlet.
 */
function invokeVaporSlot(vnode: VNode): Block {
  const propsRef = (vnode.vs!.ref = shallowRef(vnode.vs!.props || vnode.props))
  const scope = effectScope(true)
  vnode.vs!.scope = scope
  try {
    const invoke = () =>
      vnode.vs!.slot(new Proxy(propsRef, vaporSlotPropsProxyHandler))
    const run = isHydrating ? () => hydrateBlock(invoke) : invoke
    // vdom is a boundary: the slot it invokes runs live even when the vdom
    // render sits inside a v-once extent.
    return (
      inOnce ? runWithOnce!(() => scope.run(run), false) : scope.run(run)
    )!
  } catch (e) {
    vnode.vs!.scope = undefined
    scope.stop()
    throw e
  }
}

// The tracking callback keeps el-sync registered on any dynamic fragments
// along the effective-root chain, including ones a root switch introduced.
function resolveInteropRootEl(
  instance: VaporComponentInstance,
): Element | undefined {
  const visitor: RootChainVisitor = {
    onDynamicFragment: frag => registerInteropRootSync(instance, frag),
    onComponent: comp => registerInteropComponentRootSync(instance, comp),
  }
  // under a Transition a slot root keeps to its start anchor, as a vdom
  // fragment root: what leaves inside it is not the component leaving
  if (isTransitionEnabled && instance.interopVNode!.transition) {
    visitor.excludeSlotOutlets = true
  }
  return getRootElement(instance, visitor)
}

function syncVNodeEl(vnode: VNode, instance: VaporComponentInstance): void {
  setVNodeEl(vnode, instance, resolveInteropRootEl(instance))
  // as vdom does after a root update: the vdom components this one is the
  // root of share its `el`
  updateHOCHostEl(
    { vnode, parent: instance.parent, suspense: instance.suspense },
    vnode.el,
  )
}

// A component vnode whose root is not a single element leading its block
// starts on a node of its own, like a vdom Fragment: vdom places a sibling
// entering ahead of the vnode before `el`.
const componentStartAnchors = new WeakMap<VaporComponentInstance, Node>()

function setVNodeEl(
  vnode: VNode,
  instance: VaporComponentInstance,
  rootEl: Element | false | undefined,
): void {
  let startAnchor = componentStartAnchors.get(instance)
  const first = rootEl ? getBlockFirstNode(instance.block) : undefined
  if (rootEl && (!first || first === rootEl)) {
    if (startAnchor) {
      componentStartAnchors.delete(instance)
      const parent = startAnchor.parentNode
      if (parent) remove(startAnchor, parent)
    }
    vnode.el = rootEl
    return
  }
  if (!startAnchor) {
    componentStartAnchors.set(instance, (startAnchor = createTextNode()))
  }
  if (vnode.el !== startAnchor) {
    // right before the block: vdom may have placed siblings before the root
    // element this replaces
    const anchor = vnode.anchor as Node
    const parent = anchor.parentNode
    const target = getBlockFirstNode(instance)
    if (parent) {
      parent.insertBefore(
        startAnchor,
        target && target.parentNode === parent ? target : anchor,
      )
    }
    vnode.el = startAnchor
  }
}

function syncInteropRoot(instance: VaporComponentInstance): void {
  if (vnodeHookStateMap.has(instance)) {
    syncVNodeEl(instance.interopVNode!, instance)
  }
}

// VDOM inherits a component vnode's directives onto the rendered root vnode:
// every component on the root chain re-renders with the bindings it last
// received, and the one rendering the root element mounts, patches and
// unmounts them with it. A vapor child renders past the renderer, so interop
// keeps that record per root-chain component (the instance included).
export interface InteropDirsOwner {
  comp: VaporComponentInstance
  // bindings last received down the chain (vdom: `instance.vnode`)
  vnode: VNode
  // the root element this component renders, and the bindings it carries: a
  // renderer-driven update only lands there with its `updated`, so a root
  // replaced mid-update still unmounts with the bindings it was mounted with
  el: Element | null
  carried: VNode
  // the re-render that owes this root its `updated`, and the root this
  // component's own re-render is patching
  updating: VaporComponentInstance | null
  patching: InteropDirsOwner | null
  // the bindings a reactivated root still carries; its activation patch has
  // not run `updated` yet
  pending: VNode | null
}

function invokeInteropDirsHook(
  owner: VaporComponentInstance | VaporSlotDirs,
  el: Element,
  vnode: VNode,
  name: Parameters<typeof invokeDirectiveHook>[3],
  prevVNode: VNode | null = null,
): void {
  if (!vnode.dirs) return
  invokeDirectiveHook(
    // hooks are handed `vnode.el`, which moves on with the root; a fresh copy
    // also keeps the pending-mount chain the helper records on the vnode off
    // the component vnode, which several roots mount with
    extend({}, vnode, { el }),
    prevVNode,
    owner.parent as ComponentInternalInstance | null,
    name,
  )
}

function queueInteropDirsJob(
  instance: VaporComponentInstance,
  job: () => void,
  suspense: SuspenseBoundary | null = instance.suspense,
): void {
  queuePostRenderEffect(job, undefined, suspense)
}

function warnNonElementRootDirs(): void {
  warn(
    `Runtime directive used on component with non-element root node. ` +
      `The directives will not function as intended.`,
  )
}

// The record of `comp`, handed `vnode` as the bindings it receives.
function getInteropDirsOwner(
  state: VNodeHookState,
  comp: VaporComponentInstance,
  vnode: VNode,
): InteropDirsOwner {
  const owners = (state.dirsOwners ||= new WeakMap())
  let owner = owners.get(comp)
  if (owner) {
    owner.vnode = vnode
  } else {
    owners.set(
      comp,
      (owner = {
        comp,
        vnode,
        el: null,
        carried: vnode,
        updating: null,
        patching: null,
        pending: null,
      }),
    )
  }
  return owner
}

// Walks the root chain from `block`, handing `inherit`'s bindings down to the
// components on it (vdom: the parent patch every chain component re-renders
// from) and returns the innermost one with the element it renders.
function resolveInteropDirsRoot(
  instance: VaporComponentInstance,
  state: VNodeHookState,
  block: Block,
  inherit: InteropDirsOwner,
): [InteropDirsOwner, Element | undefined, boolean] {
  let owner = inherit
  let handed = false
  const el = getRootElement(block, {
    // a slot outlet is a fragment root in vdom: nothing for directives to
    // land on
    onDynamicFragment: frag => {
      if (endsRootChain(frag)) return true
      registerInteropDirsFragment(instance, state, frag, owner)
    },
    onInteropFragment: frag => {
      // ...unless flattened into a Transition's child: the vnode content it
      // patches in takes them on its root, its vapor fallback as a vapor root
      if (isTransitionEnabled && frag.__vf & SLOT_FLATTENED) {
        frag.rootDirs = owner
        handed = true
        registerInteropDirsOutlet(instance, state, frag, owner)
      }
      return endsInteropDirsChain(frag)
    },
    onComponent: comp => {
      registerInteropDirsComponent(instance, state, comp)
      owner = getInteropDirsOwner(state, comp, inherit.vnode)
    },
  })
  return [owner, el, handed]
}

function isPendingInteropSetup(comp: VaporComponentInstance): boolean {
  return (
    __FEATURE_SUSPENSE__ &&
    isSuspenseEnabled &&
    !!comp.asyncDep &&
    !comp.asyncResolved
  )
}

// Hooks registered while a setup is pending would run ahead of the ones its
// `<script setup>` registers after a top-level await; `bm` runs once setup has
// settled, and hooks appended during the pass still run in it.
function registerAfterInteropSetup(
  comp: VaporComponentInstance,
  pending: boolean,
  register: () => void,
): void {
  if (pending) {
    ;(comp.bm ||= []).push(register)
  } else {
    register()
  }
}

// The chain ends in a root that does not exist yet, not in a non-element
// root: an async setup mounts once it settles, an async component renders its
// branch once it loads.
function isPendingInteropDirsRoot(comp: VaporComponentInstance): boolean {
  if (isPendingInteropSetup(comp)) return true
  const block = comp.block
  return (
    isAsyncComponentEnabled &&
    isAsyncWrapper(comp) &&
    isFragment(block) &&
    block.nodes === EMPTY_BLOCK
  )
}

// The innermost root-chain component below `comp`, visiting every one on the
// way down.
function innerInteropDirsOwner(
  state: VNodeHookState,
  comp: VaporComponentInstance,
  visit?: (owner: InteropDirsOwner) => void,
): InteropDirsOwner | undefined {
  const owners = state.dirsOwners
  let owner: InteropDirsOwner | undefined
  if (!owners) return
  getRootElement(comp, {
    onDynamicFragment: endsRootChain,
    onInteropFragment: endsInteropDirsChain,
    onComponent: comp => {
      const next = owners.get(comp)
      if (next) {
        owner = next
        if (visit) visit(next)
      }
    },
  })
  return owner
}

// A renderer-driven update hands its bindings down the active chain before
// the render; a component that render deactivates never received them (vdom
// does not patch it), so it gets its last bindings back once the chain has
// settled.
function settleInteropDirsReceived(
  instance: VaporComponentInstance,
  state: VNodeHookState,
): void {
  const received = state.dirsReceived
  if (!received) return
  state.dirsReceived = null
  const active = new Set<InteropDirsOwner>()
  innerInteropDirsOwner(state, instance, owner => active.add(owner))
  received.forEach(([owner, vnode]) => {
    if (!active.has(owner)) owner.vnode = vnode
  })
}

// vdom mount of the inherited root vnode
function mountInteropDirsRoot(
  instance: VaporComponentInstance,
  owner: InteropDirsOwner,
  el: Element,
): void {
  const vnode = (owner.carried = owner.vnode)
  owner.el = el
  invokeInteropDirsHook(instance, el, vnode, 'created')
  const hidden =
    isHydrating &&
    !(vShowOriginalDisplay in el) &&
    (el as HTMLElement).style.display === 'none'
  invokeInteropDirsHook(instance, el, vnode, 'beforeMount')
  // a vdom v-show claims the root after its own style hydrated, see
  // `setDisplay`
  if (hidden) hydrateVShowDisplay(el, true)
  queueInteropDirsJob(instance, () =>
    invokeInteropDirsHook(
      instance,
      el,
      owner.el === el ? owner.vnode : vnode,
      'mounted',
    ),
  )
}

// vdom unmount of the inherited root vnode; `comp` goes with its root, after
// its own `bum`, and `unmounted` follows the boundary of the unmount pass
function unmountInteropDirs(
  instance: VaporComponentInstance,
  state: VNodeHookState,
  comp: VaporComponentInstance,
): void {
  const owners = state.dirsOwners
  const owner = owners && owners.get(comp)
  if (!owner) return
  owners.delete(comp)
  if (owner.el) {
    unmountInteropDirsRoot(
      instance,
      owner,
      resolveUnmountSuspense(instance.suspense),
    )
  }
}

function unmountInteropDirsRoot(
  instance: VaporComponentInstance,
  owner: InteropDirsOwner,
  suspense?: SuspenseBoundary | null,
): void {
  const el = owner.el!
  const vnode = owner.carried
  owner.el = null
  owner.updating = owner.pending = null
  invokeInteropDirsHook(instance, el, vnode, 'beforeUnmount')
  queueInteropDirsJob(
    instance,
    () => invokeInteropDirsHook(instance, el, vnode, 'unmounted'),
    suspense,
  )
}

// renderer-driven update of the inherited root vnode
function updateInteropDirs(
  instance: VaporComponentInstance,
  state: VNodeHookState,
  vnode: VNode,
  prevVNode: VNode,
): void {
  if ((!isVdomDirectivesEnabled && !isVShowEnabled) || !state.dirsOwners) return
  settleInteropDirsReceived(instance, state)
  const owner = innerInteropDirsOwner(state, instance, owner => {
    // only a component below the instance can leave its root chain
    if (owner.comp !== instance) {
      ;(state.dirsReceived ||= []).push([owner, owner.vnode])
    }
    owner.vnode = vnode
  })
  const el = owner && owner.el
  if (el) invokeInteropDirsHook(instance, el, vnode, 'beforeUpdate', prevVNode)
  queueInteropDirsJob(instance, () => {
    settleInteropDirsReceived(instance, state)
    // a root the update replaced was mounted, not patched; one it
    // deactivated was not patched either
    if (
      !el ||
      owner!.el !== el ||
      innerInteropDirsOwner(state, instance) !== owner
    ) {
      return
    }
    owner!.carried = vnode
    invokeInteropDirsHook(instance, el, vnode, 'updated', prevVNode)
  })
}

// Whether the re-render that marked `owner` still renders its root: a mark
// left by a component that switched the root out since is stale.
function isInteropDirsUpdating(
  state: VNodeHookState,
  owner: InteropDirsOwner,
): boolean {
  return (
    !!owner.updating && innerInteropDirsOwner(state, owner.updating) === owner
  )
}

// `source` re-renders: vdom patches the inherited root vnode below it again,
// and that root's `updated` is owed to this re-render.
function beforeInteropDirsSelfUpdate(
  instance: VaporComponentInstance,
  state: VNodeHookState,
  source: VaporComponentInstance,
): void {
  if (!isVdomDirectivesEnabled && !isVShowEnabled) return
  const owners = state.dirsOwners
  const self = owners && owners.get(source)
  if (!self) return
  // the renderer-driven update in flight already patched the active chain
  if (state.pendingVNodeUpdate && isOnInteropRootChain(instance, source)) return
  const owner = self.el ? self : innerInteropDirsOwner(state, source)
  if (!owner || !owner.el || isInteropDirsUpdating(state, owner)) return
  owner.updating = source
  self.patching = owner
  invokeInteropDirsHook(
    instance,
    owner.el,
    owner.vnode,
    'beforeUpdate',
    owner.pending || owner.carried,
  )
}

function afterInteropDirsSelfUpdate(
  instance: VaporComponentInstance,
  state: VNodeHookState,
  source: VaporComponentInstance,
): void {
  if (!isVdomDirectivesEnabled && !isVShowEnabled) return
  const owners = state.dirsOwners
  const self = owners && owners.get(source)
  const owner = self && self.patching
  if (!owner) return
  self.patching = null
  // another re-render took the root over, or replaced or deactivated it
  if (owner.updating !== source) return
  owner.updating = null
  if (owner.el && innerInteropDirsOwner(state, source) === owner) {
    const prevVNode = owner.pending || owner.carried
    owner.pending = null
    owner.carried = owner.vnode
    invokeInteropDirsHook(instance, owner.el, owner.vnode, 'updated', prevVNode)
  }
}

function invokeInteropVNodeHook(
  instance: VaporComponentInstance,
  hook: VNodeHook | null | undefined,
  vnode: VNode,
  prevVNode: VNode | null = null,
): void {
  if (hook) invokeVNodeHook(hook, instance.parent, vnode, prevVNode)
}

function invokeInteropVNodeBeforeUpdate(
  instance: VaporComponentInstance,
  vnode: VNode,
  prevVNode: VNode,
): void {
  invokeInteropVNodeHook(
    instance,
    vnode.props && vnode.props.onVnodeBeforeUpdate,
    vnode,
    prevVNode,
  )
  if (vnode.ibu) vnode.ibu()
}

function invokeInteropVNodeUpdated(
  instance: VaporComponentInstance,
  vnode: VNode,
  prevVNode: VNode,
): void {
  invokeInteropVNodeHook(
    instance,
    vnode.props && vnode.props.onVnodeUpdated,
    vnode,
    prevVNode,
  )
  if (vnode.iu) vnode.iu()
}

// Renderer-driven update: props first, then the hooks, as in VDOM.
function updateInteropVNode(
  instance: VaporComponentInstance,
  state: VNodeHookState,
  vnode: VNode,
  prevVNode: VNode,
): void {
  state.pendingVNodeUpdate = vnode
  const rawProps = (instance.rawProps = interopRawProps(vnode))
  // props and slots reach sync watchers together, outside the renderer's
  // update effect
  const prevSub = setActiveSub()
  startBatch()
  try {
    deliverInputs(instance, rawProps)
    ;(instance.rawSlots as any)[interopSlotsKey].value = normalizeInteropSlots(
      vnode.children,
    )
  } finally {
    try {
      endBatch()
    } finally {
      setActiveSub(prevSub)
    }
  }
  // align with VDOM: vnode beforeUpdate runs before directive beforeUpdate.
  invokeInteropVNodeBeforeUpdate(instance, vnode, prevVNode)
  updateInteropDirs(instance, state, vnode, prevVNode)
  queuePostFlushCb(() => {
    syncVNodeEl(vnode, instance)
    // The ref writes scheduled no render effect (no `u` will consume the
    // token) when the instance is not mid-update by post-flush time; a
    // newer driven update owns the slot if the token is no longer ours.
    if (
      state.pendingVNodeUpdate === vnode &&
      !(instance.vf & VaporInstanceFlags.IS_UPDATING)
    ) {
      state.pendingVNodeUpdate = null
    }
  })
  if ((vnode.props && vnode.props.onVnodeUpdated) || vnode.iu) {
    queuePostRenderEffect(
      () => invokeInteropVNodeUpdated(instance, vnode, prevVNode),
      undefined,
      instance.suspense,
    )
  }
}

interface VNodeHookState {
  // The vnode whose renderer-driven update is in flight. Its vapor flush must
  // not re-fire the vnode hooks the renderer already owns for that patch:
  // `bu` skips while it is set and `u` consumes it. The post-flush fallback
  // in update()/activate() clears only its own token — identity, not timing,
  // decides — covering ref writes that scheduled no render effect.
  pendingVNodeUpdate: VNode | null
  dirsOwners: WeakMap<VaporComponentInstance, InteropDirsOwner> | null
  // bindings a renderer-driven update handed down, with what each component
  // had, until the chain settles
  dirsReceived: [InteropDirsOwner, VNode][] | null
}

const vnodeHookStateMap = new WeakMap<VaporComponentInstance, VNodeHookState>()

function ensureVNodeHookState(
  instance: VaporComponentInstance,
  vnode: VNode,
): VNodeHookState {
  // Publish current event inputs even when the component update is skipped.
  instance.interopVNode = vnode

  let state = vnodeHookStateMap.get(instance)
  if (!state) {
    state = {
      pendingVNodeUpdate: null,
      dirsOwners: null,
      dirsReceived: null,
    }
    vnodeHookStateMap.set(instance, state)
    ;(instance.bu ||= []).push(() => {
      if (state!.pendingVNodeUpdate) return
      // align with VDOM: vnode beforeUpdate runs before directive beforeUpdate.
      const current = instance.interopVNode!
      invokeInteropVNodeBeforeUpdate(instance, current, current)
      beforeInteropDirsSelfUpdate(instance, state!, instance)
    })

    // Sync the outer component vnode before running any updated hooks. Hooks
    // that depend on the latest root, like scoped CSS interop, run immediately
    // after the sync and before component updated hooks / onVnodeUpdated.
    ;(instance.u ||= []).unshift(() => {
      syncInteropRoot(instance)
      // align with VDOM: directive updated runs before the component's own
      // updated hooks, vnode updated after them.
      afterInteropDirsSelfUpdate(instance, state!, instance)
    })
    instance.u.push(() => {
      if (state!.pendingVNodeUpdate) {
        state!.pendingVNodeUpdate = null
        return
      }
      const current = instance.interopVNode!
      invokeInteropVNodeUpdated(instance, current, current)
    })
  }
  return state
}

function createVNodeChildrenFragment(
  internals: RendererInternals,
  render: () => VNode[],
  parentComponent: ComponentInternalInstance | null,
  // the group of the vapor slot whose fallback this renders
  group?: VaporSlotGroup,
): VaporFragment {
  let suspense =
    currentRenderContext.suspense ||
    (parentComponent && parentComponent.suspense)
  const frag = createInteropFragment()
  if (__DEV__ && frag.ctx.hmrSlot) {
    frag.ctx = deriveHmrSlot(frag.ctx, null)
  }
  let contentValid = false
  let contentResolved = isHydrating
  // `isBlockValid` reports `contentValid` (VDOM-side `ensureValidVNode`), not
  // `isValidBlock(frag.nodes)`.
  frag.isBlockValid = () => (contentResolved ? contentValid : true)
  // the fragment's vnode: Transition resolves the fragment as one vdom block,
  // with its own identity
  let currentChildren: VNode[] = EMPTY_VNODES
  let currentParentNode: ParentNode | null = null
  // Captured once from the real DOM container, mirroring how VDOM closes the
  // mount-time namespace over a component's render effect.
  let childrenNamespace: ElementNamespace
  let currentAnchor: Node | null = null
  let isMounted = false
  // unmounted with its DOM left for the block's removal
  let isDomPending = false
  const scope = effectScope()
  const syncResolvedNodes = (
    children: VNode[] = currentChildren,
    mounted = true,
  ): boolean => {
    const prevValid = contentResolved ? contentValid : true
    contentValid = !!ensureValidVNode(children)
    // nothing of an unmounted fragment is in the DOM: placed later, it
    // resolves its nodes again
    if (!mounted || children.length === 0) {
      frag.nodes = EMPTY_BLOCK
    } else if (children.length === 1) {
      frag.nodes = resolveVNodeNodes(children[0])
    } else {
      frag.nodes = children.map(child => resolveVNodeNodes(child)) as Block[]
    }
    contentResolved = true
    return prevValid !== contentValid
  }
  // the fallback of a transitioned slot: while it shows, its children are the
  // Transition's child, each with hooks of its own, as a vdom child's would be
  const setChildrenTransition = (): void => {
    if (!isTransitionEnabled) return
    if (group) {
      applyGroupRowHooks(currentChildren, group)
      return
    }
    const transition = frag.$transition
    if (isVaporTransitionHooks(transition)) {
      const { state, instance } = transition
      const props = state.props || transition.props
      currentChildren.forEach((vnode, i) => {
        // the renderer mounts a cached vnode as a fresh clone the hooks would
        // not know: clone it here with extra props, which drops the cached
        // flag, so the clone mounts as it is
        if (vnode.patchFlag === PatchFlags.CACHED) {
          vnode = currentChildren[i] = cloneVNode(vnode, {})
        }
        const hooks = resolveVNodeTransitionHooks(vnode, props, state, instance)
        // an in-out handoff the fragment's hooks received on entering
        hooks.delayedLeave = transition.delayedLeave
        setVNodeTransitionHooks(vnode, hooks)
      })
    }
  }

  const notifyUpdated = (validityChanged = false): void => {
    if (validityChanged && frag.ctx.slotBoundary) {
      frag.ctx.slotBoundary.markDirty()
    }
    if (isMounted && frag.u) {
      invokeArrayFns(frag.u, frag.nodes)
    }
  }
  const notifyBeforeUpdate = (): void => {
    if (isMounted && frag.bu) {
      invokeArrayFns(frag.bu, frag.nodes)
    }
  }

  const renderContent = () => {
    const prev = currentInstance
    simpleSetCurrentInstance(parentComponent)
    try {
      renderEffect(() => {
        withRenderContext(frag.ctx, () => {
          const nextChildren = render()
          notifyBeforeUpdate()
          if (isHydrating) {
            nextChildren.forEach(vnode =>
              hydrateVNode(
                vnode,
                parentComponent,
                frag.ctx.slotScopeIds,
                suspense,
              ),
            )
            currentChildren = nextChildren
            frag.vnode = createVNode(Fragment, null, nextChildren)
            currentParentNode = ((currentHydrationNode &&
              parentNode(currentHydrationNode)) ||
              currentHydrationParent) as ParentNode
            childrenNamespace = getContainerType(currentParentNode as Element)
            currentAnchor = currentHydrationNode
          } else if (!isMounted) {
            currentChildren = nextChildren
            frag.vnode = createVNode(Fragment, null, nextChildren)
            const wasResolved = contentResolved
            const validityChanged = syncResolvedNodes(nextChildren, false)
            if (wasResolved) {
              notifyUpdated(validityChanged)
            }
            return
          } else {
            const nextVNode = createVNode(Fragment, null, nextChildren)
            trackSlotVNodeUpdatesWithRefresh(
              nextVNode,
              () => {
                notifyUpdated(syncResolvedNodes(nextChildren))
              },
              notifyBeforeUpdate,
            )
            currentChildren = nextChildren
            setChildrenTransition()
            const prevInstance = currentInstance
            simpleSetCurrentInstance(null)
            internals.pc(
              frag.vnode!,
              nextVNode,
              currentParentNode!,
              currentAnchor,
              parentComponent,
              suspense,
              childrenNamespace,
              frag.ctx.slotScopeIds,
              false,
            )
            simpleSetCurrentInstance(prevInstance)
            frag.vnode = nextVNode
          }

          const validityChanged = syncResolvedNodes()
          notifyUpdated(!isHydrating && validityChanged)
        })
      })
    } finally {
      simpleSetCurrentInstance(prev)
    }
  }

  scope.run(renderContent)
  if (isHydrating) isMounted = true

  const place = (
    parentNode: ParentNode,
    anchor: Node | null,
    parentSuspense: SuspenseBoundary | null | undefined,
    moveType = MoveType.REORDER,
  ) => {
    if (isHydrating) return
    if (parentSuspense !== undefined) suspense = parentSuspense
    currentParentNode = parentNode
    // the first placement's anchor is the outlet's own and travels with the
    // fragment; a move lands ahead of a sibling this once, later patches keep
    // inserting at the outlet's
    if (!isMounted) {
      currentAnchor = anchor
      childrenNamespace = getContainerType(parentNode as Element)
      trackSlotVNodeUpdatesWithRefresh(
        frag.vnode!,
        () => {
          notifyUpdated(syncResolvedNodes(currentChildren))
        },
        notifyBeforeUpdate,
      )
      if (currentChildren.length) {
        setChildrenTransition()
        const prevInstance = currentInstance
        simpleSetCurrentInstance(null)
        internals.mc(
          currentChildren,
          currentParentNode,
          currentAnchor,
          parentComponent,
          suspense,
          childrenNamespace,
          frag.ctx.slotScopeIds,
          false,
        )
        simpleSetCurrentInstance(prevInstance)
      }
      syncResolvedNodes()
      isMounted = true
    } else if (!hydratingSlotFallback) {
      // adopted from the server: it stays where it is
      currentChildren.forEach(vnode => {
        internals.m(
          vnode,
          parentNode,
          anchor,
          moveType,
          parentComponent as any,
          suspense,
        )
      })
    }
  }
  frag.insert = (parentNode, anchor, parentSuspense) =>
    place(parentNode, anchor, parentSuspense)
  frag.move = (
    parentNode,
    anchor,
    moveType,
    _parentComponent,
    parentSuspense,
  ) => place(parentNode, anchor, parentSuspense, moveType)

  frag.remove = (parentNode, transition) => {
    scope.stop()
    // never placed (a fallback discarded while it waited to enter), or
    // removed already
    if (!isMounted) return
    const removeOnly = isDomPending
    if (removeOnly && !parentNode) return
    isDomPending = !parentNode
    if (parentNode) isMounted = false
    const parentSuspense = resolveUnmountSuspense(suspense)
    currentChildren.forEach(vnode => {
      // the mode handoff of a leave the slot's removal drives
      const hooks = isTransitionEnabled && vnode.transition
      if (hooks && isVaporTransitionHooks(transition)) {
        forwardLeaveHandoff(hooks, transition, () =>
          markLeavingVNode(vnode, transition.state),
        )
      }
      if (removeOnly) {
        removeUnmountedVNode(internals, vnode, parentNode!)
      } else {
        unmountVNode(
          internals,
          vnode,
          parentComponent,
          parentSuspense,
          !!parentNode,
        )
      }
    })
  }

  return frag
}

function isSameResolvedOutput(prev: Block, next: Block): boolean {
  return (
    prev === next ||
    (isArray(prev) &&
      isArray(next) &&
      prev.length === next.length &&
      prev.every((node, index) => node === next[index]))
  )
}

const interopSlotMetaKeys = ['_', '_ctx', '$stable']

function normalizeInteropSlots(rawSlots: any): any {
  if (rawSlots == null) return EMPTY_OBJ
  // VDOM children bypass runtime-core's component slot initialization here,
  // so normalize raw children into a callable default slot first.
  if (!isObject(rawSlots) || isArray(rawSlots) || isVNode(rawSlots)) {
    return normalizeInteropDefaultSlot(rawSlots)
  }

  // VDOM render-function slots can return a single VNode, but renderSlot()
  // consumes normalized slots that return VNode arrays.
  const normalized = createInternalObject() as any
  for (const key in rawSlots) {
    if (isInternalSlotKey(key)) continue

    const slot = rawSlots[key]
    if (isFunction(slot)) {
      // getVDOMSlot also marks wrapped Vapor slots as normalized.
      normalized[key] = (slot as any)._n
        ? slot
        : normalizeInteropSlot(slot, rawSlots._ctx)
    } else if (slot != null) {
      normalized[key] = () => normalizeInteropSlotValue(slot)
    }
  }
  // Preserve VDOM slot metadata for renderSlot() while keeping it hidden from
  // Vapor useSlots() enumeration.
  for (const key of interopSlotMetaKeys) {
    const descriptor = Object.getOwnPropertyDescriptor(rawSlots, key)
    if (descriptor) {
      Object.defineProperty(normalized, key, descriptor)
    }
  }
  return normalized
}

type InteropSlotCacheEntry = {
  noCtx?: Slot
  ctx?: WeakMap<ComponentInternalInstance, Slot>
}
const interopSlotCache = new WeakMap<Function, InteropSlotCacheEntry>()

function normalizeInteropSlot(
  rawSlot: Function,
  ctx: ComponentInternalInstance | null | undefined,
): Slot {
  let cache = interopSlotCache.get(rawSlot)
  if (!cache) {
    interopSlotCache.set(rawSlot, (cache = {}))
  }
  if (ctx) {
    let ctxCache = cache.ctx
    if (!ctxCache) {
      cache.ctx = ctxCache = new WeakMap()
    }
    const cached = ctxCache.get(ctx)
    if (cached) return cached
    const normalized = createNormalizedInteropSlot(rawSlot, ctx)
    ctxCache.set(ctx, normalized)
    return normalized
  }
  if (cache.noCtx) return cache.noCtx
  return (cache.noCtx = createNormalizedInteropSlot(rawSlot, ctx))
}

function createNormalizedInteropSlot(
  rawSlot: Function,
  ctx: ComponentInternalInstance | null | undefined,
): Slot {
  const normalized = (
    ctx
      ? withCtx(
          (...args: any[]) => normalizeInteropSlotValue(rawSlot(...args)),
          ctx,
        )
      : (...args: any[]) => {
          // no render function owns this slot: as in vdom, the component
          // that renders the outlet owns its content
          const prev = setCurrentRenderingInstance(
            getScopeOwner() as ComponentInternalInstance | null,
          )
          try {
            return normalizeInteropSlotValue(rawSlot(...args))
          } finally {
            setCurrentRenderingInstance(prev)
          }
        }
  ) as Slot
  ;(normalized as any)._c = false
  return normalized
}

// Its own function: a slot closure created in normalizeInteropSlots would
// share that context and keep the raw children alive.
function normalizeInteropDefaultSlot(value: unknown): Slots {
  const normalized = createInternalObject() as any
  const normalizedValue = normalizeInteropSlotValue(value)
  normalized.default = () => normalizedValue
  return normalized
}

function normalizeInteropSlotValue(value: unknown): VNode[] {
  if (!isArray(value)) return [normalizeVNode(value as any)]
  const normalized = value.map(child => normalizeVNode(child as any))
  // keep the branch key `createSlots` attaches to conditional slot content,
  // so `renderSlot` keys each branch differently
  const key = (value as any).key
  if (key != null) (normalized as any).key = key
  return normalized
}

const isInternalSlotKey = (key: string): boolean =>
  key === '_' || key === '_ctx' || key === '$stable' || key === '$'

const interopSlotsSourceHandlers: ProxyHandler<ShallowRef<Slots>> = {
  get(target, key: any) {
    return target.value[key]
  },
  ownKeys(target) {
    return Object.keys(target.value).filter(key => !isInternalSlotKey(key))
  },
  getOwnPropertyDescriptor(target, key: any) {
    const descriptor = Object.getOwnPropertyDescriptor(target.value, key)
    if (descriptor && descriptor.enumerable && !isInternalSlotKey(key)) {
      return {
        enumerable: true,
        configurable: true,
        value: descriptor.value,
      }
    }
  },
}

// vnode.el of an interop-mounted vapor component must follow its dynamic
// root across branch switches.
const interopRootSyncProducers = new WeakMap<
  DynamicFragment | VaporComponentInstance,
  VaporComponentInstance
>()

function registerInteropRootSync(
  instance: VaporComponentInstance,
  frag: DynamicFragment,
): void {
  if (interopRootSyncProducers.get(frag) === instance) return
  interopRootSyncProducers.set(frag, instance)
  ;(frag.u ||= []).push(() => syncInteropRoot(instance))
  // A slot outlet is vdom's fragment root, whose transition root is the
  // branch entering: a relayed vdom Transition's early removal reads it
  // through `vnode.el` before the update ends.
  if (frag.__vf & SLOT_OUTLET) {
    ;(frag.bm ||= []).push(nodes => {
      const hooks = isTransitionEnabled && frag.$transition
      const el =
        hooks && !isVaporTransitionHooks(hooks) && getRootElement(nodes)
      if (el && vnodeHookStateMap.has(instance)) instance.interopVNode!.el = el
    })
  }
}

// across a pending async setup or (dev only) HMR rerender on the root chain
function registerInteropComponentRootSync(
  instance: VaporComponentInstance,
  comp: VaporComponentInstance,
): void {
  if (interopRootSyncProducers.get(comp) === instance) return
  interopRootSyncProducers.set(comp, instance)
  if (__DEV__) {
    ;(comp.hmrRootHooks ||= []).push(() => syncInteropRoot(instance))
  }
  if (isPendingInteropSetup(comp)) {
    ;(comp.bm ||= []).push(() => syncInteropRoot(instance))
  }
}

// Registered on demand: only instances whose vnode carries directives
// resolve through `resolveInteropDirsRoot`.
const interopDirsProducers = new WeakSet<
  VaporFragment | VaporComponentInstance
>()

// A vdom-fed outlet ends the chain interop directives resolve their root on,
// unless it was handed them and shows its vapor fallback.
function endsInteropDirsChain(frag: VaporFragment): boolean {
  return (
    isSlotOutletFragment(frag) &&
    !(isTransitionEnabled && frag.rootDirs && frag.slotState!.activeFallback)
  )
}

// A flattened vdom-fed outlet hands the directives to its vnode content
// (VaporFragment.rootDirs). What cannot take them on a vnode takes them as a
// vapor root does: its vapor fallback, mounted as it is exposed and released
// with its scope, and a content root hydrated ahead of the hand-over, which
// `inheritRoot` releases once it is replaced.
function registerInteropDirsOutlet(
  instance: VaporComponentInstance,
  state: VNodeHookState,
  frag: VaporFragment,
  owner: InteropDirsOwner,
): void {
  if (interopDirsProducers.has(frag)) return
  interopDirsProducers.add(frag)
  const slotState = frag.slotState!
  const releaseWithFallback = () =>
    slotState.fallbackScope!.run(() =>
      onScopeDispose(() => {
        if (owner.el) unmountInteropDirsRoot(instance, owner)
      }),
    )
  ;(slotState.bm ||= []).push(nodes => {
    if (nodes !== slotState.activeFallback || !owner.vnode.dirs) return
    releaseWithFallback()
    const [inner, el] = resolveInteropDirsRoot(instance, state, nodes, owner)
    if (el) mountInteropDirsRoot(instance, inner, el)
  })
  if (slotState.activeFallback) {
    releaseWithFallback()
  } else if (isHydratingEnabled || isVdomHydratingEnabled) {
    const el = getInteropTransitionElement(frag.vnode)
    if (el) mountInteropDirsRoot(instance, owner, el)
  }
}

// A branch switch is the vdom unmount + mount of the inherited root vnode: a
// root directly in the old branch is released while still in the DOM (`bu`),
// the new one is mounted before it is inserted (`bm`). A root rendered by a
// nested component goes with that component instead, which keeps it across a
// KeepAlive deactivation. `inherit` is the record of the component the
// fragment renders in; the fragment dies with that component.
function registerInteropDirsFragment(
  instance: VaporComponentInstance,
  state: VNodeHookState,
  frag: DynamicFragment,
  inherit: InteropDirsOwner,
): void {
  registerInteropRootSync(instance, frag)
  if (interopDirsProducers.has(frag)) return
  interopDirsProducers.add(frag)
  let reactivated: InteropDirsOwner | null = null
  ;(frag.bu ||= []).push(() => {
    if (inherit.el && inherit.el === getRootElement(frag.nodes)) {
      unmountInteropDirsRoot(instance, inherit)
    }
  })
  ;(frag.bm ||= []).push(nodes => {
    if (!inherit.vnode.dirs || !isOnInteropRootChain(inherit.comp, frag)) return
    const [owner, el] = resolveInteropDirsRoot(instance, state, nodes, inherit)
    if (!el) return
    if (owner.el === el) {
      // a reactivated root: vdom patches it once it is back in the DOM
      if (!owner.pending) owner.pending = owner.carried
      reactivated = owner
    } else {
      mountInteropDirsRoot(instance, owner, el)
    }
  })
  ;(frag.u ||= []).push(() => {
    // the branch switch is done: the chain has settled
    settleInteropDirsReceived(instance, state)
    const owner = reactivated
    reactivated = null
    if (
      !owner ||
      !owner.el ||
      !owner.pending ||
      isInteropDirsUpdating(state, owner)
    ) {
      return
    }
    // the activation patch is owed to the component's own re-render when it
    // has one (new props), and runs on its own otherwise
    owner.updating = owner.comp
    owner.patching = owner
    invokeInteropDirsHook(
      instance,
      owner.el,
      owner.vnode,
      'beforeUpdate',
      owner.pending,
    )
    queueInteropDirsJob(instance, () =>
      afterInteropDirsSelfUpdate(instance, state, owner.comp),
    )
  })
}

function registerInteropDirsComponent(
  instance: VaporComponentInstance,
  state: VNodeHookState,
  comp: VaporComponentInstance,
): void {
  // the instance itself is a producer only through an HMR rerender
  if ((!__DEV__ && comp === instance) || interopDirsProducers.has(comp)) return
  interopDirsProducers.add(comp)
  if (__DEV__) {
    // an HMR rerender is the vdom unmount + mount of the inherited root
    // vnode; a root rendered by a nested component went with that component
    ;(comp.hmrRootHooks ||= []).push(() => {
      const owners = state.dirsOwners
      const owner = owners && owners.get(comp)
      if (!owner) return
      if (owner.el) unmountInteropDirsRoot(instance, owner)
      if (!owner.vnode.dirs) return
      const [inner, el] = resolveInteropDirsRoot(
        instance,
        state,
        comp.block,
        owner,
      )
      if (el) {
        // swapped in place: a vdom v-show must not enter the new root
        const vnode = inner.vnode
        inner.vnode = extend({}, vnode, { el, transition: null })
        mountInteropDirsRoot(instance, inner, el)
        inner.vnode = inner.carried = vnode
      }
    })
    if (comp === instance) return
  }
  const pending = isPendingInteropSetup(comp)
  registerAfterInteropSetup(comp, pending, () => {
    ;(comp.bu ||= []).push(() =>
      beforeInteropDirsSelfUpdate(instance, state, comp),
    )
    // align with VDOM: directive updated runs before the component's own
    ;(comp.u ||= []).unshift(() =>
      afterInteropDirsSelfUpdate(instance, state, comp),
    )
    ;(comp.bum ||= []).push(() => unmountInteropDirs(instance, state, comp))
    if (pending) {
      // a pending async setup renders its root once it settles; `bm` runs
      // before that root is inserted
      ;(comp.bm ||= []).push(() => {
        const owners = state.dirsOwners
        const owner = owners && owners.get(comp)
        if (!owner || owner.el || !owner.vnode.dirs) return
        const [inner, el] = resolveInteropDirsRoot(
          instance,
          state,
          comp.block!,
          owner,
        )
        if (el) mountInteropDirsRoot(instance, inner, el)
      })
    }
  })
}

function isOnInteropRootChain(
  from: VaporComponentInstance,
  producer: DynamicFragment | VaporComponentInstance,
): boolean {
  let found = false
  getRootElement(from, {
    // mid-render `frag.nodes` is still the previous branch: stop at the match
    onDynamicFragment: frag =>
      endsRootChain(frag) || (frag === producer && (found = true)),
    onInteropFragment: endsInteropDirsChain,
    onComponent: comp => comp === producer && (found = true),
  })
  return found
}

function concatInteropScopeIds(
  base: string[] | null,
  own: string[] | null | undefined,
): string[] | null {
  // identity guard: a content vnode's recorded context can BE the base cell
  // (stored by reference through the patch context) — self-concat would
  // duplicate every id
  return base
    ? own && own.length && own !== base
      ? base.concat(own)
      : base
    : own || null
}

// Interop fragment protocol: shared implementations (no per-fragment
// closures) over the backing vnode. All report "nothing" while the fragment
// exposes vapor fallback content (vnode === null).
function interopGetTransitionType(this: VaporFragment): any {
  return isTransitionEnabled && this.vnode
    ? getInteropTransitionType(this.vnode)
    : undefined
}

function interopGetTransitionElement(this: VaporFragment): Element | undefined {
  return getInteropTransitionElement(this.vnode)
}

function createInteropFragment(
  vnode: VNode | null = null,
  extraFlags = 0,
  insertionParent?: ParentNode,
): RenderContextFragment<Block> {
  const frag = new RenderContextFragment<Block>(
    EMPTY_BLOCK,
    VDOM | extraFlags,
    insertionParent,
  )
  frag.vnode = vnode
  frag.getTransitionType = interopGetTransitionType
  frag.getTransitionElement = interopGetTransitionElement
  return frag
}
