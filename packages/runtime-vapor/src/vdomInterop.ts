import {
  type App,
  type ComponentInternalInstance,
  type ConcreteComponent,
  type DirectiveBinding,
  type ElementNamespace,
  Fragment,
  type FunctionalComponent,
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
  isHydrating as isVdomHydrating,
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
  EffectFlags,
  type EffectScope,
  effectScope,
  endBatch,
  setActiveSub,
  startBatch,
} from '@vue/reactivity'
import {
  type FallthroughOwner,
  type RootChainVisitor,
  type VaporComponent,
  VaporComponentInstance,
  applyFallthroughAttrs,
  createComponent,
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
} from './component'
import { normalizeEmitsOptions } from './componentEmits'
import {
  collectRootScopeIds,
  getCurrentScopeId,
  setPublishInteropScopeIds,
} from './scopeId'
import { setVarsOnBlock } from './helpers/useCssVars'
import type { LooseRawSlots } from './componentSlots'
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
  NO,
  NOOP,
  PatchFlags,
  ShapeFlags,
  type VaporSingleRoot,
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
  type PropsProxyTarget,
  type RawProps,
  collectInputs,
  collectProps,
  collectSlotSources,
  deliverInputs,
  hasDynamicPropsSource,
  rawPropsProxyHandlers,
  snapshotRawProps,
} from './componentProps'
import type { RawSlots, SlotSourceCell, VaporSlot } from './componentSlots'
import {
  dynamicSlotsProxyHandlers,
  getScopeOwner,
  getSlot,
  getSlotPropsProto,
  isolateSlotSources,
  trackSlots,
} from './componentSlots'
import { inOnce, withOnce } from './once'
import { RenderEffect, renderEffect } from './renderEffect'
import { initVdomOwner, patchVdomSlot } from './vdomSlotOwner'
import {
  createTextNode,
  parentNode,
  updateLastLocatedLogicalChild,
} from './dom/node'
import {
  adoptRoot,
  hydrateVShowDisplay,
  optimizePropertyLookup,
} from './dom/prop'
import {
  advanceHydrationNode,
  claimAnchor,
  claimUntrackedAnchor,
  currentHydrationNode,
  hydrateBlock,
  isComment,
  isHydrating,
  isHydratingEnabled,
  isHydratingSlotFallback,
  isRangeEnd,
  isRangeStart,
  isSingleRootHere,
  locateEndAnchor,
  locateFragmentEnd,
  locateHydrationNode,
  releaseSharedRange,
  replaceComponentUnit,
  runWithoutHydration,
  setCurrentHydrationNode,
  hydrateNode as vaporHydrateNode,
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
} from './fragment'
import { SLOT_FLATTENED, SLOT_OUTLET, VDOM } from './fragmentFlags'
import { setElementScopeIds } from './dom/scopeIdStamp'
import { type SlotBoundaryContext, withSlotBoundary } from './slotBoundary'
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
  insertUntrackedAnchor,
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
} from './components/Transition'
import { isTransitionEnabled, isVaporTransitionHooks } from './transition'
import {
  applyGroupTransitionHooks,
  resolveTransitionBlocks,
} from './components/TransitionGroup'
import {
  interopKey,
  interopSlotsKey,
  setInteropEnabled,
} from './vdomInteropState'
import {
  type KeepAliveInstance,
  activate,
  deactivate,
} from './components/KeepAlive'
import {
  type SlotSiteNode,
  enableKeepAlive,
  getCurrentSlotSite,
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
import { isAsyncComponentEnabled } from './asyncComponentState'
import { AsyncBranch, getAsyncWrapperInner } from './apiDefineAsyncComponent'
import {
  currentRenderContext,
  deriveRenderContext,
  deriveSlotBoundary,
  deriveSuspense,
  setRenderContext,
  withRenderContext,
} from './renderContext'

const EMPTY_VNODES = EMPTY_ARR as unknown as VNode[]

function getRawTransitionChild(vnode: VNode | undefined): VNode | undefined {
  if (!vnode) return
  const children = getTransitionRawChildren([vnode])
  return children.length === 1 ? children[0] : undefined
}

// runtime-core types `vnode.component` as its own instance; on a vapor vnode
// it holds the vapor instance, and that union is not nameable cross-package.
// The one cast, named.
function getVaporInstance(vnode: VNode): VaporComponentInstance {
  return vnode.component as any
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
  // Hooks inherited from VDOM BaseTransition already belong to its state
  // machine. Only forward them through the Vapor slot boundary, as a child
  // of its own: to the Transition the vapor component's vnode is the
  // fallback leaving, and this content re-entering it would end that leave.
  if (transition && !isVaporTransitionHooks(transition)) {
    setVNodeTransitionHooks(vnode, transition.clone(vnode))
    return
  }
  // TransitionGroup owns list resolution; never collapse its VDOM fragment
  // into the single branch expected by BaseTransition.
  if (transition && transition.applyGroup) return

  if (!transition) return
  const branch = resolveTransitionChild([vnode], true)!

  return (
    prepareTransitionSwitch(
      previous,
      // ahead of the hooks, which hold on to the vnode they are set on
      inherit ? inherit(branch) : branch,
      transition.props,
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
  if (isVaporTransitionHooks(hooks) && !(refresh && hooks.state.isLeaving)) {
    hooks.state.root = block
    return applyTransitionHooksImpl(block, hooks, undefined, refresh)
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
function forwardLeaveHandoff<T extends TransitionHooks>(
  hooks: T,
  from: TransitionHooks,
  markLeaving?: () => void,
): T {
  hooks.afterLeave = from.afterLeave
  const delayLeave = from.delayLeave
  hooks.delayLeave =
    delayLeave && markLeaving
      ? (el, earlyRemove, delayedLeave) => {
          delayLeave(el, earlyRemove, delayedLeave)
          markLeaving()
        }
      : delayLeave
  return hooks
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

function getVNodeKey(vnode: VNode | undefined): VNode['key'] | undefined {
  const child = getRawTransitionChild(vnode)
  return child && vnodeKeyOf(child)
}

function getInteropTransitionElement(
  vnode: VNode | undefined,
): Element | undefined {
  if (!isTransitionEnabled || !vnode) return
  const component = vnode.component as
    | ComponentInternalInstance
    | VaporComponentInstance
    | null
  if (isVaporComponent(component)) {
    const block = component.block && findTransitionBlock(component.block)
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

// mounting vapor components and slots in vdom
const vaporInteropImpl = {
  applyCssVars(vnode, vars) {
    // a vapor slot rendered in vdom holds its block on the vnode
    setVarsOnBlock(vnode.vb || getVaporInstance(vnode).block, vars)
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
    const rawSlots = createInteropRawSlots(slotsRef)

    const prevCtx = currentRenderContext
    if (__FEATURE_SUSPENSE__ && isSuspenseEnabled && parentSuspense) {
      setRenderContext(deriveSuspense(prevCtx, parentSuspense))
    }
    // A vdom Transition's hooks reach vapor: register the transition runtime
    // they apply through (`isTransitionEnabled` from here on, under which
    // every transition path below runs). Before the block renders: its
    // outlets sequence under the hooks.
    if (isVdomTransitionEnabled && vnode.transition) {
      ensureTransitionHooksRegistered()
    }

    // @ts-expect-error
    const instance = (vnode.component = createComponent(
      vnode.type as any as VaporComponent,
      rawProps,
      rawSlots,
      undefined,
      undefined,
      (parentComponent ? parentComponent.appContext : vnode.appContext) as any,
      true,
    ) as VaporComponentInstance)
    instance.rawSlotsRef = slotsRef
    // read by vdom's shouldUpdateComponent to skip listener-only prop changes
    instance.emitsOptions = normalizeEmitsOptions(instance.type)
    const vnodeHookState = ensureVNodeHookState(instance, vnode)
    setInteropComponentScopeIds(instance, vnode)

    // copy the shape flag from the vdom component if inside a keep-alive
    if (
      isVdomKeepAliveEnabled &&
      parentComponent &&
      isKeepAlive(parentComponent)
    ) {
      enableKeepAlive()
      instance.shapeFlag = vnode.shapeFlag
    }

    if (isTransitionEnabled && vnode.transition) {
      // Async setup resolves the block after interop mount. Apply the latest
      // hooks once the block exists, before it is inserted by mountComponent.
      ;(instance.bm ||= []).push(() => {
        const transition = vnodeHookState.vnode.transition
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
      vnode.dirs ||
      (vnodeHooks && vnodeHooks.onVnodeBeforeMount)
    ) {
      registerAfterInteropSetup(instance, pendingSetup, () => {
        // `bm` runs after the component's own beforeMount hooks, once the
        // block exists and before it is inserted
        ;(instance.bm ||= []).push(() => {
          // the input the component mounts with
          const mountVNode = vnodeHookState.vnode
          const hooks = asyncWrapper ? null : mountVNode.props
          if (pendingSetup) syncVNodeEl(mountVNode, instance)
          // align with VDOM: vnode beforeMount runs before directive created/beforeMount.
          invokeInteropVNodeHook(
            instance,
            hooks && hooks.onVnodeBeforeMount,
            mountVNode,
          )
          if (!mountVNode.dirs) return
          const [owner, el, handed] = resolveInteropDirsRoot(
            instance,
            vnodeHookState,
            instance,
            getInteropDirsOwner(vnodeHookState, instance, mountVNode),
          )
          if (el) {
            mountInteropDirsRoot(instance, owner, el)
            mountVNode.el = el
          } else if (
            __DEV__ &&
            !handed &&
            !isPendingInteropDirsRoot(owner.comp)
          ) {
            warnNonElementRootDirs()
          }
        })
        if (vnodeHookState.vnode.dirs) {
          ;(instance.bum ||= []).push(() =>
            unmountInteropDirs(instance, vnodeHookState, instance),
          )
        }
      })
    }

    mountComponent(instance, container, selfAnchor)

    simpleSetCurrentInstance(prev)
    return instance
  },

  update(n1, n2, shouldUpdate) {
    n2.component = n1.component
    n2.el = n1.el
    n2.anchor = n1.anchor

    const instance = getVaporInstance(n2)
    const vnodeHookState = ensureVNodeHookState(instance, n2)

    if (shouldUpdate) {
      const rootEl = getRootElement(instance)
      if (rootEl) {
        n2.el = rootEl
      }
      if (isVdomTransitionEnabled && n2.transition) {
        ensureTransitionHooksRegistered()
      }
      if (isTransitionEnabled && n2.transition && instance.block) {
        // vdom: the patched root takes the new hooks, while one this update
        // replaces leaves with the ones it rendered with, under the old vnode
        // (which has no element for a fragment root, a slot outlet)
        const root = findTransitionBlock(instance.block)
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
      !doRemove && !!deferredRoots && deferredRoots.includes(vnode)
    let startAnchor: Node | undefined
    if (instance) {
      startAnchor = componentStartAnchors.get(instance)
      unmountComponent(instance, container, parentSuspense)
      if (!doRemove && !instance.block && !deferred) {
        // VDOM retains the enclosing range through vnode.el and vnode.anchor.
        instance.pendingBlock = undefined
      }
    } else if (vnode.vb) {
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
          child instanceof Element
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
      unmountVaporSlotDirs(vnode)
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
    if (!n1) {
      // mount
      const slotBlock = renderVaporSlot(
        n2,
        parentComponent,
        parentSuspense,
        slotScopeIds,
      )
      const selfAnchor =
        // use fragment's anchor when possible
        (isFragment(slotBlock) ? slotBlock.anchor : undefined) ||
        createTextNode()
      // Like a vdom Fragment, the vnode starts on a node of its own: vdom
      // places a sibling entering ahead of it before `el`.
      insert((n2.el = createTextNode()), container, anchor)
      insert((n2.anchor = selfAnchor), container, anchor)
      applyVaporSlotTransition(n2, (n2.vb = slotBlock))
      insert(slotBlock, container, selfAnchor, parentSuspense)
    } else {
      // update
      // slot function changed (e.g. dynamic slots from _createForSlots),
      // need to re-mount the vapor block
      const needsRemount =
        !n1.vs ||
        !n2.vs ||
        !n1.vs.slot ||
        !n2.vs.slot ||
        n2.vs.slot !== n1.vs.slot
      if (needsRemount) {
        const selfAnchor = n1.anchor as Node
        const parent = selfAnchor.parentNode as ParentNode
        const nextSibling = selfAnchor.nextSibling
        const rangeStartAnchor =
          n1.el && n1.el !== selfAnchor ? (n1.el as Node) : undefined
        const oldBlockOwnsAnchor =
          isFragment(n1.vb!) && n1.vb!.anchor === selfAnchor
        // remove old vapor block
        unmountVaporSlotDirs(n1)
        stopVaporSlotScope(n1)
        remove(n1.vb!, parent)
        const slotBlock = renderVaporSlot(
          n2,
          parentComponent,
          parentSuspense,
          slotScopeIds,
        )
        let newAnchor = isFragment(slotBlock) ? slotBlock.anchor : undefined
        let insertAnchor = nextSibling as Node
        if (newAnchor) {
          if (!oldBlockOwnsAnchor) {
            remove(selfAnchor, parent)
          }
        } else if (oldBlockOwnsAnchor) {
          newAnchor = createTextNode()
        } else {
          newAnchor = selfAnchor
          insertAnchor = selfAnchor
        }
        insert((n2.anchor = newAnchor), parent, insertAnchor)
        n2.el = rangeStartAnchor || newAnchor
        applyVaporSlotTransition(n2, (n2.vb = slotBlock))
        insert(slotBlock, parent, newAnchor, parentSuspense)
      } else {
        const vs1 = n1.vs!
        const vs2 = n2.vs!
        n2.el = n1.el
        n2.anchor = n1.anchor
        n2.vb = n1.vb
        vs2.scope = vs1.scope
        updateVaporSlotDirs(n1, n2)
        patchVdomSlot(parentComponent, () => {
          ;(vs2.ref = vs1.ref)!.value = vs2.props || n2.props
          syncInteropVaporSlotState(n1, n2)
        })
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
    const block = vnode.vb || (vnode.component as any)
    // A slot's own start node or the opening marker of its hydrated range, or
    // the start node of a component without a single root element
    const startAnchor = vnode.vb ? vnode.el : componentStartAnchors.get(block)
    if (startAnchor && startAnchor !== vnode.anchor) {
      move(
        startAnchor as any,
        container,
        anchor,
        moveType,
        undefined,
        parentSuspense,
      )
    }
    move(block, container, anchor, moveType, undefined, parentSuspense)
    move(
      vnode.anchor as any,
      container,
      anchor,
      moveType,
      undefined,
      parentSuspense,
    )
  },

  hydrate(
    vnode,
    node: Node,
    container: ParentNode,
    anchor: Node | null,
    parentComponent,
    parentSuspense,
  ) {
    // Check vapor's isHydrating (for createVaporSSRApp) and VDOM's
    // isVdomHydrating (for createSSRApp). isHydratingEnabled and
    // isVdomHydratingEnabled cover deferred hydration (async chunks, lazy
    // hydration strategies, Suspense) in each kind of app, which runs after
    // the root hydration pass has reset isHydrating and isVdomHydrating.
    // In CSR (createApp/createVaporApp + vaporInteropPlugin), all are false,
    // so this logic is tree-shaken.
    if (
      !isHydrating &&
      !isHydratingEnabled &&
      !isVdomHydrating &&
      !isVdomHydratingEnabled
    ) {
      return node
    }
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
    return anchor
  },

  hydrateSlot(
    vnode,
    node: Node,
    parentComponent,
    parentSuspense,
    slotScopeIds,
  ) {
    if (
      !isHydrating &&
      !isHydratingEnabled &&
      !isVdomHydrating &&
      !isVdomHydratingEnabled
    ) {
      return node
    }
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
        isFallbackRange
          ? { depth: 0, first: node.nextSibling!, close }
          : undefined,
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
      const fragmentAnchor = isFragment(vnode.vb) && vnode.vb.anchor
      let anchor = fragmentAnchor || currentHydrationNode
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
      if (!fragmentAnchor && !wrapped) {
        createdAnchor = true
        resumeNode = anchor && parentNode(anchor) === container ? anchor : null
        anchor = claimUntrackedAnchor(createTextNode())
        container.insertBefore(anchor, resumeNode)
      }
      // VDOM SSR wraps slot output in fragment anchors. Keep that range on the
      // VaporSlot vnode so enabled Teleport removal can dispose both anchors.
      vnode.el = wrapped ? node : start || anchor
      vnode.anchor = anchor
      if (__DEV__ && !vnode.anchor) {
        throw new Error(
          `Failed to locate slot anchor. this is likely a Vue internal bug.`,
        )
      }
    })
    // The created anchor is a client-only node; returning it would make
    // hydrateChildren() treat it as an unclaimed server-rendered child.
    if (createdAnchor) return resumeNode
    // For fragment-wrapped slot content (`<!--[-->...<!--]-->`), return the
    // node after the end anchor to avoid hydrateChildren() treating `<!--]-->`
    // as an extra child of the current container.
    return isRangeStart(node)
      ? (vnode.anchor as Node).nextSibling
      : (vnode.anchor as Node)
  },

  hydrateSlotOutlet(
    outlet,
    open: Comment,
    parentComponent,
    parentSuspense,
    slotScopeIds,
  ) {
    if (
      !isHydrating &&
      !isHydratingEnabled &&
      !isVdomHydrating &&
      !isVdomHydratingEnabled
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
    if (isVdomTransitionEnabled) ensureTransitionHooksRegistered()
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
    ensureTransitionHooksRegistered()
    const handOver = (el: Node | null | undefined) => {
      // a hidden v-show row has no box to move from
      if (el && el.nodeType === 1 && !(el as VShowElement)[vShowHidden]) cb(el)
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
      isTransitionEnabled &&
      !!findTransitionBlock(vnode.vb || getVaporInstance(vnode).block)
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
    if (rootEl) {
      vnode.el = rootEl
    }
    if (__DEV__ && vnode.dirs && !rootEl) warnNonElementRootDirs()
    const shouldUpdate = shouldUpdateComponent(cached, vnode)
    if (shouldUpdate) {
      updateInteropVNode(instance, vnodeHookState, vnode, cached)
    }
    const startAnchor = componentStartAnchors.get(instance)
    if (startAnchor) insert(startAnchor, container, anchor)
    activate(instance, container, anchor, parentSuspense)
    insert(vnode.anchor as any, container, anchor)
  },

  deactivate(vnode, container: ParentNode, parentSuspense) {
    if (!isVdomKeepAliveEnabled) return
    const instance = getVaporInstance(vnode)
    const startAnchor = componentStartAnchors.get(instance)
    if (startAnchor) insert(startAnchor, container)
    deactivate(instance, container, parentSuspense)
    insert(vnode.anchor as any, container)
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

// Cache wrappers per raw slots object so repeated `slots.default` access keeps
// a stable function identity
const vaporSlotWrappersCache = new WeakMap<
  object,
  Map<PropertyKey, { slot: Function; wrapped: Function }>
>()

const vaporSlotsProxyHandler: ProxyHandler<any> = {
  // normalized like VDOM slots, so passing them on as children of another
  // vnode doesn't write `_ctx` into them
  getPrototypeOf: getSlotPropsProto,
  get(target, key) {
    const slot =
      isString(key) && !isInternalSlotKey(key)
        ? getSlot(target, key)
        : target[key]
    if (isFunction(slot)) {
      ;(slot as any)[rawVaporSlotKey] = slot
      let wrappers = vaporSlotWrappersCache.get(target)
      if (!wrappers) vaporSlotWrappersCache.set(target, (wrappers = new Map()))
      const cached = wrappers.get(key)
      if (cached && cached.slot === slot) {
        return cached.wrapped
      }

      // Create a wrapper that internally uses renderSlot for proper vapor slot handling
      // This ensures that calling slots.default() works the same as renderSlot(slots, 'default')
      const wrapped = (props?: Record<string, any>) => {
        const vnode = renderSlot({ [key]: slot }, key as string, props)
        // called from a slot called by hand: the content, out of its fragment
        if (vnode.type === Fragment) return vnode.children
        const vs = vnode.vs!
        // content rather than an outlet (as `renderSlot` hands it out to a
        // slot called by hand): what `cloneVNode` adds to it falls through to
        // the content root, and the slot props stay as given, not as props of
        // the root a clone merges in
        vs.props = vnode.props!
        vnode.props = vnode.key != null ? { key: vnode.key } : null
        vs.attrs = EMPTY_OBJ
        return [vnode]
      }
      ;(wrapped as any)[rawVaporSlotKey] = slot
      // already normalized, so VDOM slot normalization keeps it as is
      ;(wrapped as any)._n = true
      wrappers.set(key, { slot, wrapped })
      return wrapped
    }
    return slot || (Object.prototype as any)[key]
  },
  ownKeys(target) {
    return Array.from(dynamicSlotsProxyHandlers.ownKeys!(target)).filter(
      key => isString(key) && !isInternalSlotKey(key),
    )
  },
  getOwnPropertyDescriptor(target, key) {
    if (!isString(key) || isInternalSlotKey(key)) return
    return dynamicSlotsProxyHandlers.getOwnPropertyDescriptor!(target, key)
  },
}

const rebindableVaporSlotsProxyHandler: ProxyHandler<PropsProxyTarget> = {
  getPrototypeOf: getSlotPropsProto,
  get(target, key, receiver) {
    if (isString(key) && !isInternalSlotKey(key)) {
      trackSlots(target.i)
    }
    return vaporSlotsProxyHandler.get!(target.i.rawSlots, key, receiver)
  },
  has(target, key) {
    if (!isString(key) || isInternalSlotKey(key)) return false
    trackSlots(target.i)
    return !!getSlot(target.i.rawSlots, key)
  },
  ownKeys(target) {
    trackSlots(target.i)
    return vaporSlotsProxyHandler.ownKeys!(target.i.rawSlots)
  },
  getOwnPropertyDescriptor(target, key) {
    if (!isString(key) || isInternalSlotKey(key)) return
    trackSlots(target.i)
    return vaporSlotsProxyHandler.getOwnPropertyDescriptor!(
      target.i.rawSlots,
      key,
    )
  },
  set: NO,
  deleteProperty: NO,
}

let vdomHydrateNode: HydrationRenderer['hydrateNode'] | undefined

// Static/Fragment/Teleport vnodes represent a root range [el..anchor].
function resolveVNodeRange(vnode: VNode): [Node, Node] | undefined {
  const { type, shapeFlag, el, anchor } = vnode
  if (shapeFlag & ShapeFlags.TELEPORT && el && anchor && anchor !== el) {
    return [el as Node, anchor as Node]
  }

  // Empty Fragments can expose only an anchor; include it so invalid VNode
  // slot content can be removed from the DOM as a whole.
  if ((type === Static || type === Fragment) && anchor) {
    return el && anchor !== el
      ? [el as Node, anchor as Node]
      : [anchor as Node, anchor as Node]
  }
}

function resolveVNodeNodes(vnode: VNode, liveSlot?: boolean): Block {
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
  if (vnode.type === VaporSlotVNode && vnode.vb) {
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
  const vnodeRange = resolveVNodeRange(vnode)
  if (vnodeRange) {
    // A range containing a vapor slot keeps the slot's block rather than the
    // nodes it exposes right now: what it exposes later travels with the
    // content.
    if (
      vnode.type === Fragment &&
      vnodeRange[0] !== vnodeRange[1] &&
      (liveSlot === undefined ? hasVaporSlot(vnode) : liveSlot)
    ) {
      const blocks: Block[] = [vnodeRange[0]]
      const children = vnode.children as VNodeArrayChildren
      for (let i = 0; i < children.length; i++) {
        blocks.push(resolveVNodeNodes(children[i] as VNode))
      }
      blocks.push(vnodeRange[1])
      return blocks
    }
    const nodeRange: Node[] = []
    let n: Node | null = vnodeRange[0]
    while (n) {
      nodeRange.push(n)
      if (n === vnodeRange[1]) break
      n = n.nextSibling
    }
    return nodeRange
  }
  return vnode.el as Block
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
    if (root.type === VaporSlotVNode || shapeFlag & ShapeFlags.COMPONENT) {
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
  const dirs = frag.vnode && frag.vnode.dirs
  const vShow =
    dirs &&
    dirs.find(
      binding => binding.dir === interopVShow && binding.value.frag === frag,
    )
  if (vShow && (!vnode.dirs || !vnode.dirs.includes(vShow))) {
    vnode.dirs = vnode.dirs ? vnode.dirs.concat(vShow) : [vShow]
  }
  // `ibu`/`iu` are the interop-internal notification channel the renderer
  // fires alongside the public vnode hooks. Assignment (never append) keeps
  // the channel single-owner: re-tracking replaces a stale callback instead
  // of accumulating, and user props stay untouched.
  vnode.ibu = () => {
    if (frag.bu) {
      frag.bu.forEach(hook => hook(frag.nodes))
    }
  }
  vnode.iu = () => {
    syncNodes()
    if (frag.u) {
      frag.u.forEach(hook => hook(frag.nodes))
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

/**
 * Shared content cell for interop fragments. Hosts write the subset they
 * own — do not read a field the host does not maintain (`valid` stays false
 * where validity is derived live from the nodes; `nodes` stays EMPTY_BLOCK
 * where the fragment's own `nodes` is the snapshot).
 *
 * `resolved` implements the optimistic-validity rule every interop fragment
 * shares: nodes stay unresolved until the first sync (on insert / after
 * patch), and validity reports true until then to keep a host boundary from
 * mounting its fallback before the content exists. This keeps the common
 * (valid) case free — an empty result is corrected later when the resolve
 * path notifies the boundary to recheck; starting invalid would instead
 * mount-then-teardown the fallback on every interop mount. Hydration starts
 * resolved (SSR nodes exist).
 */
class InteropContentState {
  nodes: Block = EMPTY_BLOCK
  valid = false
  resolved = isHydrating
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
  const frag = createInteropFragment(EMPTY_BLOCK, vnode)
  frag.$key = vnodeKeyOf(vnode)
  frag.syncTransitionHooks = syncVNodeTransitionHooks
  const content = new InteropContentState()
  // reads `frag.vnode` rather than the captured argument so it follows a
  // re-clone with extra props (see mountVNode)
  const syncNodes = () => {
    frag.nodes = resolveVNodeNodes(frag.vnode!)
    content.resolved = true
  }
  frag.isBlockValid = componentAsValid =>
    (componentAsValid && !!(frag.vnode!.shapeFlag & ShapeFlags.COMPONENT)) ||
    (content.resolved ? isValidBlock(frag.nodes, componentAsValid) : true)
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
  isSingleRoot?: boolean | VaporSingleRoot,
  rawProps?: RawProps | null,
  once?: boolean,
): VaporFragment {
  if (parentComponent) ensureSetupBoundary(parentComponent)
  const keepAliveCtx =
    isKeepAliveEnabled && parentComponent && isKeepAlive(parentComponent)
      ? (parentComponent as KeepAliveInstance).ctx
      : null
  if (keepAliveCtx && !keepAliveCtx.inUncachedBranch) {
    const cached = keepAliveCtx.getCachedComponent(
      vnode.type,
      vnode.key,
    ) as VaporFragment
    if (cached) {
      if (cached.patchVNode) cached.patchVNode(vnode)
      return cached
    }
  }
  // Props on the component merge into the vnode like vdom's
  // `createVNode(vnode, props)`; a vnode standing in as the parent's effective
  // root also inherits fallthrough attrs, as an extra source (see
  // createComponent).
  // v-once freezes the component's own props; inherited attrs stay live
  if (once && rawProps) rawProps = snapshotRawProps(rawProps)
  const owner = resolveFallthroughOwner(isSingleRoot)
  let getExtraProps: (() => Record<string, any> | undefined) | undefined
  if (owner) {
    if (rawProps) {
      const source = () => resolveFallthroughAttrs(owner)
      const sources = rawProps.$
      rawProps = extend({}, rawProps, {
        $: sources ? sources.concat(source) : [source],
      })
    } else {
      getExtraProps = () => {
        const attrs = resolveFallthroughAttrs(owner, true)
        return attrs === EMPTY_OBJ ? undefined : attrs
      }
    }
  }
  if (rawProps) {
    const props = new Proxy(rawProps, rawPropsProxyHandlers)
    getExtraProps = () => props
  }
  const frag = mountVNode(
    internals,
    vnode,
    parentComponent,
    getExtraProps,
    once && !owner,
  )
  if (isHydrating) {
    if (isSingleRootHere(isSingleRoot === true)) releaseSharedRange()
    // a range under the cursor is the content's to read
    locateHydrationNode()
    frag.hydrate!()
  }
  return frag
}

/**
 * Mount VNode in vapor
 */
function mountVNode(
  internals: RendererInternals,
  vnode: VNode,
  parentComponent: VaporComponentInstance | null,
  getExtraProps?: () => Record<string, any> | undefined,
  staticExtraProps?: boolean,
): VaporFragment {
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
  vnode = withExtraProps(baseVNode)
  const { frag, syncNodes } = createVNodeFragment(vnode)
  if (__FEATURE_SUSPENSE__ && vnode.shapeFlag & ShapeFlags.ELEMENT) {
    ;(frag as InteropVShowFragment).getMountSuspense = () => suspense
  }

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
    if (
      isKeepAliveEnabled &&
      vnode.shapeFlag & ShapeFlags.COMPONENT_SHOULD_KEEP_ALIVE
    ) {
      const keepAliveCtx = (parentComponent as KeepAliveInstance).ctx
      keepAliveCtx.clearCurrent!(frag)
      isDeactivated = true
      if (frag.inputScope) frag.inputScope.pause()
      const storageContainer = keepAliveCtx.getStorageContainer()
      if ((vnode.type as any).__vapor) {
        deactivate(vnode.component as any, storageContainer, parentSuspense)
        // Move the VNode-owned end anchor with the inner Vapor block.
        insert(vnode.anchor as Node, storageContainer)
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

  frag.hydrate = () => {
    if (!isHydrating) return
    hydrateVNode(vnode, parentComponent as any, frag.slotScopeIds, suspense)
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
        activate(vnode.component as any, parentNode, anchor, operationSuspense)
        insert(vnode.anchor as Node, parentNode, anchor)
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
        internals.p(
          null,
          vnode,
          parentNode,
          anchor,
          parentComponent as any,
          operationSuspense,
          namespace,
          frag.slotScopeIds,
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
    if (isMounted && frag.u) frag.u.forEach(hook => hook(frag.nodes))
  }
  frag.insert = (parentNode, anchor, parentSuspense, transition) =>
    place(parentNode, anchor, parentSuspense, transition)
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
    if (!mountedParentNode) return
    const previous = vnode
    // Like a vdom parent re-rendering it, the fresh vnode gets what vapor set
    // on the mounted one after creation; every such writer belongs here.
    if (isTransitionEnabled && frag.$transition) {
      setVNodeTransitionHooks(
        next,
        contentTransitionHooks(frag, previous, next),
      )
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
    internals.p(
      previous,
      vnode,
      mountedParentNode,
      mountedAnchor,
      parentComponent as any,
      suspense,
      namespace,
      frag.slotScopeIds,
    )
    simpleSetCurrentInstance(prevInstance)
    syncNodes()
  }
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
      update()
    } finally {
      setActiveSub(prevSub)
    }
  }

  if (getExtraProps && !staticExtraProps) {
    // Re-clone and let VDOM patch the change through, mirroring how a VDOM
    // parent re-renders with fresh props and fallthrough attrs. The first run
    // happens before the mount and only establishes the dependency.
    // A KeepAlive hit reuses this fragment without rebinding, so the effect
    // is detached from the branch render; unmount() stops it once mounted.
    const inputScope = (frag.inputScope = effectScope(true))
    inputScope.run(() => renderEffect(update))
    onScopeDispose(() => {
      if (!isMounted) inputScope.stop()
    }, true)
  }

  frag.remove = unmount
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
  if (!isVaporTransitionHooks(hooks) || previous.type !== Fragment) return hooks
  const type = getInteropTransitionType(previous)
  const nextType = getInteropTransitionType(next)
  if (type !== nextType) {
    // the identity resolved from the content, not from a component root
    if (frag.$ttype === type) frag.$ttype = nextType
    frag.vnode = next
    const fresh = resolveTransitionHooks(
      frag,
      hooks.props,
      hooks.state,
      hooks.instance,
    )
    fresh.delayedLeave = hooks.delayedLeave
    return (frag.$transition = fresh)
  }
  return hooks
}

/**
 * Mount vdom component in vapor
 */
function createVDOMComponent(
  internals: RendererInternals,
  component: ConcreteComponent,
  parentComponent: VaporComponentInstance | null,
  rawProps?: RawProps | null,
  rawSlots?: LooseRawSlots | null,
  once?: boolean,
  inputScope?: EffectScope,
): VaporFragment {
  let suspense =
    currentRenderContext.suspense ||
    (parentComponent && parentComponent.suspense)
  const useBridge = shouldUseRendererBridge(component)
  const comp = useBridge ? ensureRendererBridge(component) : component
  let propsInstance: VaporComponentInstance | undefined
  let rawValues: Record<string, any> = EMPTY_OBJ
  let rawRef: VNodeNormalizedRef | null | undefined
  let shouldRefreshRef = false
  let refreshRefJob: SchedulerJob | undefined
  let isMounted = false
  let isUnmounted = false
  // the vnode's keep-alive flag outlives the activation, and place() also moves
  let isDeactivated = false
  const keepAliveCtx = isKeepAliveEnabled
    ? (getKeepAliveContext(parentComponent) as KeepAliveInstance['ctx'] | null)
    : null
  const canRebind = isKeepAliveEnabled && !!inputScope
  let currentSlotSite =
    canRebind && keepAliveCtx ? getCurrentSlotSite(keepAliveCtx) : undefined
  let currentRawProps = rawProps || EMPTY_OBJ
  let currentRawSlots: RawSlots = (rawSlots as RawSlots) || EMPTY_OBJ
  let cells: SlotSourceCell[] | undefined
  const isolated =
    currentRawSlots !== EMPTY_OBJ && isolateSlotSources(currentRawSlots)
  if (isolated) {
    currentRawSlots = isolated[0]
    cells = isolated[1]
  }
  // inputs that can never change are delivered once, as in initInputs; a
  // kept-alive vdom child can be rebound to another call site on a cache hit
  let hasDynamicProps =
    !once && (canRebind || !!cells || hasDynamicPropsSource(currentRawProps))
  if (hasDynamicProps) inputScope ||= effectScope(true)
  let inputEffect: RenderEffect | undefined
  let vnode: VNode
  const bindInputs = (
    nextRawProps: RawProps,
    nextRawSlots?: RawSlots,
    nextSlotSite?: SlotSiteNode,
  ) => {
    const isRebind = !!inputEffect
    if (inputEffect) inputEffect.stop()
    currentRawProps = nextRawProps
    let targetRawSlots = nextRawSlots
    let nextCells: SlotSourceCell[] | undefined
    if (nextRawSlots) {
      const isolatedNext = isolateSlotSources(nextRawSlots)
      if (isolatedNext) {
        targetRawSlots = isolatedNext[0]
        nextCells = isolatedNext[1]
      }
    } else {
      nextCells = cells
    }
    const prev = setCurrentInstance(parentComponent, inputScope)
    try {
      let hasDelivered = false
      const effect = new RenderEffect(() => {
        const prevInner = setCurrentInstance(parentComponent, inputScope)
        try {
          rawValues = collectProps(currentRawProps, rawValues.style)
          if (nextCells) collectSlotSources(nextCells)
        } finally {
          restoreCurrentInstance(prevInner)
        }
        if (effect.active && (propsInstance || nextCells)) {
          const slotTarget = hasDelivered ? undefined : targetRawSlots
          hasDelivered = false
          const changed = deliverInputs(
            propsInstance,
            rawValues,
            nextCells,
            undefined,
            slotTarget,
            nextSlotSite,
          )
          if (slotTarget) {
            cells = nextCells
            currentRawSlots = propsInstance
              ? propsInstance.rawSlots
              : slotTarget
            currentSlotSite = nextSlotSite
            if (
              propsInstance &&
              (component as any).__asyncLoader &&
              vnode.component
            ) {
              if (propsInstance.rawSlots === EMPTY_OBJ) {
                vnode.children = null
                vnode.shapeFlag &= ~ShapeFlags.SLOTS_CHILDREN
              } else {
                vnode.children = vnode.component.slots
                vnode.shapeFlag |= ShapeFlags.SLOTS_CHILDREN
              }
            }
          }
          hasDelivered = true
          if (changed && rawRef) {
            shouldRefreshRef = true
            // Commit after child patches, but before ordinary post watchers.
            queuePostFlushCb(
              (refreshRefJob ||= () => {
                if (shouldRefreshRef) {
                  shouldRefreshRef = false
                  if (rawRef) vdomSetRef(rawRef, rawRef, suspense, vnode)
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
      }, true)
      inputEffect = effect
      if (!isRebind) {
        effect.run()
        // every getter and descriptor turned out to be constant
        if (!effect.deps && !canRebind) {
          effect.stop()
          hasDynamicProps = false
        }
      } else {
        if (inputScope!.flags & EffectFlags.PAUSED) effect.pause()
        effect.notify()
      }
    } finally {
      restoreCurrentInstance(prev)
    }
  }
  const prevInstance = setCurrentInstance(parentComponent, inputScope)
  try {
    if (!hasDynamicProps) {
      rawValues = collectInputs(currentRawProps, cells)
      if (cells) deliverInputs(undefined, undefined, cells)
    } else {
      bindInputs(currentRawProps)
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
  if (canRebind) {
    frag.rebindInputs = (nextRawProps, nextRawSlots, nextSlotSite) => {
      const shouldRebindSlots = nextSlotSite !== currentSlotSite
      bindInputs(
        nextRawProps || EMPTY_OBJ,
        shouldRebindSlots ? nextRawSlots || EMPTY_OBJ : undefined,
        shouldRebindSlots ? nextSlotSite : undefined,
      )
    }
  }
  // Before mounting there is no VDOM instance scope to own these inputs.
  onScopeDispose(() => {
    if (!isMounted && inputScope) inputScope.stop()
  }, true)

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
            __propsOptions: instance.propsOptions,
          },
      undefined,
      currentRawSlots,
      parentComponent ? parentComponent.appContext : undefined,
    ))
    simpleSetCurrentInstance(prev)
    wrapper.slotSite = currentSlotSite
    wrapper.interopVNode = vnode
    wrapper.hasDynamicProps = hasDynamicProps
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
    instance.slots = canRebind
      ? new Proxy({ i: wrapper }, rebindableVaporSlotsProxyHandler)
      : wrapper.rawSlots === EMPTY_OBJ
        ? createInternalObject()
        : new Proxy(wrapper.rawSlots, vaporSlotsProxyHandler)

    // async wrappers create the inner component with `vnode.children`
    if ((component as any).__asyncLoader && wrapper.rawSlots !== EMPTY_OBJ) {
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
      vnode.shapeFlag & ShapeFlags.COMPONENT_SHOULD_KEEP_ALIVE
    ) {
      // unset ref (`um` unsets `vnode.ref` otherwise)
      if (rawRef) vdomSetRef(rawRef, null, null, vnode, true)
      // A deactivated child is no longer patched by its parent in VDOM, so
      // pause the commit of the raw sources it reads from this Vapor parent.
      if (frag.inputScope) frag.inputScope.pause()
      keepAliveCtx!.clearCurrent!(frag)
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
    withSlotBoundary(null, () =>
      hydrateVNode(vnode, parentComponent as any, frag.slotScopeIds, suspense),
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
      withSlotBoundary(null, () =>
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
        withSlotBoundary(null, () =>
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
        if (rawRef) vdomSetRef(rawRef, null, operationSuspense, vnode)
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
    if (isMounted && frag.u) frag.u.forEach(hook => hook(frag.nodes))
  }
  frag.insert = (parentNode, anchor, parentSuspense, transition) =>
    place(parentNode, anchor, parentSuspense, transition)
  frag.move = (
    parentNode,
    anchor,
    moveType,
    _parentComponent,
    parentSuspense,
    transition,
  ) => place(parentNode, anchor, parentSuspense, transition, moveType)

  frag.remove = unmount

  frag.setRef = (
    instance: VaporComponentInstance,
    ref: NodeRef,
    refFor: boolean,
    refKey: string | undefined,
  ): void => {
    const oldRawRef = rawRef
    rawRef = normalizeRef(
      {
        ref: ref as any,
        ref_for: refFor,
        ref_key: refKey,
      },
      instance as any,
    )
    // as in VDOM: `um` unsets it, async wrappers forward it to the inner comp
    // (in a new array, see where the vnode is created)
    const refs = vnode.ref
    vnode.ref = isArray(refs)
      ? (rawRef ? [rawRef] : []).concat(refs.filter(r => r !== oldRawRef))
      : rawRef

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
      }
      if (rawRef) {
        vdomSetRef(rawRef, oldRawRef || null, suspense, target)
      } else if (oldRawRef) {
        vdomSetRef(oldRawRef, null, null, target, true)
      }
    }
  }

  return frag
}

const rendererBridgeCache = new WeakMap<
  ConcreteComponent,
  FunctionalComponent
>()

/**
 * Teleport/Suspense are renderer primitives (`__isTeleport` / `__isSuspense`),
 * not regular components with their own render pipeline.
 *
 * We wrap them with a tiny functional bridge so they can pass through the
 * interop component mount path while preserving built-in vnode semantics.
 */
function shouldUseRendererBridge(
  component: ConcreteComponent & {
    __isTeleport?: boolean
    __isSuspense?: boolean
  },
): boolean {
  return !!(component.__isTeleport || component.__isSuspense)
}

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

function isValidVNodeContent(vnodes: VNodeArrayChildren): boolean {
  for (let i = 0; i < vnodes.length; i++) {
    const child = vnodes[i]
    if (!isVNode(child) || isValidVNodeChild(child)) return true
  }
  return false
}

function isValidVNodeChild(vnode: VNode): boolean {
  if (vnode.type === VNodeComment) return false
  if (vnode.type === Fragment) {
    return isValidVNodeContent(vnode.children as VNodeArrayChildren)
  }
  return !vnode.vs || !vnode.vb || isValidSlot(vnode.vb)
}

function trackSlotVNodeUpdatesWithRefresh(
  vnode: VNode,
  refresh: () => void,
  beforeUpdate?: () => void,
): void {
  // The host refreshes the snapshot after each patch of its own, the only
  // one an element or a fragment gets. A component child also updates by
  // itself, which must still refresh the snapshot: subscribe the top-level
  // ones. cloneVNode carries the fields so renderer-internal clones of
  // mounted children keep notifying.
  const track = (node: VNode) => {
    if (node.shapeFlag & ShapeFlags.COMPONENT) {
      if (beforeUpdate) node.ibu = beforeUpdate
      node.iu = refresh
    } else if (node.type === Fragment && isArray(node.children)) {
      node.children.forEach(child => {
        if (isVNode(child)) track(child)
      })
    }
  }

  track(vnode)
}

type SlotResolutionHooks = Pick<
  SlotResolutionState,
  | 'getContent'
  | 'getParentNode'
  | 'getAnchor'
  | 'isBusy'
  | 'isDisposed'
  | 'isContentValid'
  | 'syncNodes'
  | 'notifyExposedValidityChange'
  | 'awaitLeavingRoot'
>

/**
 * Construction point for the interop hosts' resolution state — the shared
 * bookkeeping fields plus the host-specific hooks. (SlotFragment, the third
 * host, implements SlotResolutionState directly as a class.)
 */
function createSlotResolutionState(
  boundary: SlotBoundaryContext,
  hooks: SlotResolutionHooks,
): SlotResolutionState {
  const state: SlotResolutionState = extend(
    {
      boundary,
      activeFallback: null,
      pendingRecheck: false,
      isReconciling: false,
    },
    hooks,
  )
  return state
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
      return transition && isVaporTransitionHooks(transition)
        ? transition
        : undefined
    },
    set(transition: VaporTransitionHooks | undefined) {
      frag.$transition = transition
    },
  })
}

interface PendingOutIn {
  content: VNode | Block | undefined
  placeholder: VNode | null
  contentValid: boolean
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
interface VaporVdomSlotOptions extends VdomSlotOptions {
  fallback?: VaporSlot
}

function renderVDOMSlot(
  internals: RendererInternals,
  slotsRef: ShallowRef<Slots>,
  name: string | (() => string),
  props: Record<string, any>,
  parentComponent: VaporComponentInstance,
  options: VaporVdomSlotOptions = EMPTY_OBJ,
): VaporFragment {
  const { fallback, flags = 0, adoptAnchor, insertionParent } = options
  const once = !!(flags & VaporSlotFlags.ONCE)
  const forwarded = isForwardedSlot(flags)
  let suspense = currentRenderContext.suspense || parentComponent.suspense
  // content mounts under the component rendering the outlet, like renderSlot
  const mountParent = currentInstance || parentComponent
  ensureSetupBoundary(mountParent)
  // frag.slotScopeIds is the outlet's id cell (the ambient createSlot
  // establishes around this call) — the base patch context for content
  // patches.
  // as createSlot decides for a vapor outlet
  const flattened =
    isTransitionEnabled && isTransitionChildRoot(insertionParent)
  const frag = createInteropFragment(
    EMPTY_BLOCK,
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
  const slotBoundary = frag.slotBoundary
  const content = new InteropContentState()
  const scope = effectScope()

  let localFallback: BlockFn | undefined
  let rendered: VNode | Block | null = null
  let isMounted = false
  let currentParentNode: ParentNode | null = null
  let slotNamespace: ElementNamespace
  let currentAnchor: Node | null = null
  let disposed = false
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
    if (state) state.isLeaving = false
    invokeArrayFns(own)
  }
  const awaitLeavingRoot = (cb: () => void): boolean => {
    if (!isTransitionEnabled || !contentLeave) return false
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
  // forwarded v-once content resolves after creation too: it reports as well
  const reportsValidity = !!slotBoundary
  let wasExposedValid: boolean | undefined
  // The committed vnode while it contains a vapor slot: what it exposes is
  // read live, not from the patch-time snapshot.
  let liveVNode: VNode | null = null
  let slotResolutionState!: SlotResolutionState
  // A vapor slot inside reports through the boundary, not through a patch.
  // `content.valid` keeps the patch-time value the patch paths rely on.
  const isContentValid = (): boolean =>
    liveVNode && rendered === liveVNode
      ? isValidVNodeChild(liveVNode)
      : content.valid

  // `isBlockValid` reports the content's live validity, not
  // `isValidBlock(frag.nodes)`: `frag.nodes` tracks the active fallback
  // when one is shown.
  frag.isBlockValid = componentAsValid => {
    if (!content.resolved) return true
    return slotResolutionState.activeFallback
      ? isValidBlock(slotResolutionState.activeFallback, componentAsValid)
      : isContentValid()
  }
  const boundary = createSlotBoundary(
    frag,
    (): BlockFn | undefined => localFallback,
    () => markSlotResolutionDirty(slotResolutionState),
  )
  // Mirrors the vapor fast path: an outlet joining no fallback arbitration
  // renders its content under no boundary, so nested outlets classify
  // identically under both hosts and validity flips inside the content
  // never notify the dead-end own boundary.
  const contentBoundary = forwarded || fallback ? boundary : null
  // the context the content renders and patches in: a vapor slot mounted by
  // a patch captures the boundary it reports to
  const contentCtx = deriveSlotBoundary(frag.ctx, contentBoundary)
  frag.getContent = () => content.nodes
  frag.awaitLeavingRoot = awaitLeavingRoot
  slotResolutionState = createSlotResolutionState(boundary, {
    getContent: frag.getContent,
    getParentNode: () => currentParentNode,
    getAnchor: () => currentAnchor,
    isBusy: NO,
    isDisposed: () => disposed,
    isContentValid,
    syncNodes: () => {
      frag.nodes = resolveExposedSlotNodes(slotResolutionState)
    },
    awaitLeavingRoot,
    notifyExposedValidityChange: () => {
      if (reportsValidity && !isContentUpdateRecheck) {
        slotBoundary!.markDirty()
      }
    },
  })
  installInteropTransitionAccessor(slotResolutionState, frag)
  frag.slotState = slotResolutionState
  if (attrsOwner) {
    // the fallback takes them as a vapor outlet's does, vnode content as
    // props (inheritRoot)
    slotResolutionState.fallthrough = (nodes, scope) => {
      if (nodes === slotResolutionState.activeFallback) {
        applyFallthroughAttrs(nodes, attrsOwner, scope)
      }
    }
  }
  slotResolutionState.keepAliveCtx = frag.keepAliveCtx
  const renderFallback =
    fallback &&
    (flattened
      ? withRootScopeIds(frag, () => fallback(internals, parentComponent))
      : () => fallback(internals, parentComponent))
  localFallback = renderFallback
    ? once
      ? () => withOnce(renderFallback)
      : renderFallback
    : undefined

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
      if (
        isVNode(rendered) &&
        (moveType !== undefined || rendered !== liveVNode)
      ) {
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
      const held = heldContent
      if (held) {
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

  frag.remove = (parentNode, transitionHooks) => {
    if (parentNode) currentParentNode = parentNode
    scope.stop()
    const wasDisposed = disposed
    disposed = true
    pendingOutIn = undefined
    if (!parentNode) {
      // only the state: the block's removal takes the DOM, if it is not an
      // enclosing element's
      if (wasDisposed) return
      isDomPending = true
      if (rendered) removeRenderedContent(rendered)
      const { fallbackScope, activeFallback } = slotResolutionState
      if (fallbackScope) fallbackScope.stop()
      if (activeFallback) unmountVDOM(activeFallback)
      return
    }
    if (rendered) {
      // the enclosing branch leaves with the hooks its Transition resolved
      // for this fragment (an out-in swap waits on their afterLeave), not
      // the ones the vnode was patched with; a fragment between the
      // Transition and its child only carries the unresolved hooks
      if (
        isTransitionEnabled &&
        transitionHooks &&
        'leave' in transitionHooks &&
        isVNode(rendered)
      ) {
        const branch =
          rendered.type === Fragment
            ? getRawTransitionChild(rendered)
            : rendered
        if (branch) setVNodeTransitionHooks(branch, transitionHooks)
      }
      if (isDomPending && isVNode(rendered)) {
        removeUnmountedVNode(internals, rendered, parentNode)
      } else {
        removeRenderedContent(rendered, parentNode)
      }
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
      currentParentNode = currentAnchor!.parentNode as ParentNode
    }
    slotNamespace = getContainerType(currentParentNode as Element)
    if (content.valid && localFallback && !frag.anchor) {
      // The outlet owns this anchor; as an untracked anchor it is invisible
      // to hydration traversal, so it cannot shift hydration indices.
      const outletAnchor = claimUntrackedAnchor(createTextNode())
      insertUntrackedAnchor(currentParentNode, currentAnchor, outletAnchor)
      frag.anchor = currentAnchor = outletAnchor
    }
    isMounted = true
  }

  return frag

  function notifyUpdated(): void {
    if (isMounted) {
      // a forwarded root reports its validity flips to the enclosing outlet;
      // the first placement reports v-once content, which resolves late
      if (reportsValidity && isValidSlot(frag) !== wasExposedValid) {
        slotBoundary!.markDirty()
      }
      if (frag.u) frag.u.forEach(hook => hook(frag.nodes))
    }
    // after the hooks: an enclosing outlet they notify can swap what the root
    // exposes
    syncInteropRoot(parentComponent)
  }

  function notifyBeforeUpdate(): void {
    if (isMounted) {
      if (reportsValidity) wasExposedValid = isValidSlot(frag)
      if (frag.bu) frag.bu.forEach(hook => hook(frag.nodes))
    }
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
      const prevValid = content.valid
      const prevOutput = frag.nodes
      setRendered(next)
      recheckAfterContentUpdate()
      if (
        content.valid !== prevValid ||
        !isSameResolvedOutput(prevOutput, frag.nodes)
      ) {
        notifyUpdated()
      }
    }
    trackSlotVNodeUpdatesWithRefresh(next, refreshSlotVNode, notifyBeforeUpdate)
    if (frag.rootScopeIds) setVNodeVaporScopeIds(next, frag.rootScopeIds)
    const scopeIds = concatInteropScopeIds(frag.slotScopeIds, slotScopeIds)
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
    const leaving = inOutLeave
    inOutLeave = undefined
    if (isTransitionEnabled && leaving && leaving.delayedLeave) {
      // read back when it runs: an early removal takes it off the holder
      queuePendingLeave(
        (slotResolutionState.$transition as VaporTransitionHooks).state,
        () => leaving.delayedLeave && leaving.delayedLeave(),
      )
    }
    setRendered(next, valid)
    finishContentUpdate()
  }

  function removeRenderedContent(
    renderedContent: VNode | Block,
    parentNode?: ParentNode,
  ): void {
    if (isVNode(renderedContent)) {
      unmountVNode(
        internals,
        renderedContent,
        mountParent,
        resolveUnmountSuspense(suspense),
        !!parentNode,
      )
    } else if (parentNode) {
      remove(renderedContent, parentNode)
    } else {
      unmountVDOM(renderedContent)
    }
  }

  function resumeOutIn(): void {
    const resume: SchedulerJob = () => {
      const pending = pendingOutIn
      pendingOutIn = undefined
      if (!pending || disposed || !currentParentNode) {
        return
      }

      const pendingContent = pending.content
      if (isVNode(pendingContent)) {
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
            pending.contentValid,
          ),
        )
      } else {
        setVNode(null)
        if (pending.placeholder) {
          removeRenderedContent(pending.placeholder, currentParentNode)
        }
        if (pendingContent) {
          insert(pendingContent, currentParentNode, currentAnchor, suspense)
        }
        setRendered(pendingContent || null, pending.contentValid)
        finishContentUpdate()
      }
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
    const owner = frag.rootDirs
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
    if (attrsOwner) rootAttrs = resolveFallthroughAttrs(attrsOwner, true)
    inContentContext(() => {
      const { content: slotContent, valid: slotContentValid } =
        resolveSlotContent()

      if (isHydrating) {
        hydrateContent(slotContent, slotContentValid)
        return
      }

      if (pendingOutIn) {
        pendingOutIn.content = slotContent
        pendingOutIn.contentValid = slotContentValid
        return
      }

      if (isVNode(slotContent)) {
        applyVNodeContent(slotContent, slotContentValid)
        return
      }

      if (slotContent) {
        applyBlockContent(slotContent, slotContentValid)
        return
      }

      applyEmptyContent()
    })
  }

  function resolveSlotContent(): {
    content: VNode | Block | undefined
    valid: boolean
  } {
    let slotContent: VNode | Block | undefined
    let slotContentValid = false

    if (slotsRef.value) {
      const renderContent = () => {
        const slotName = isFunction(name) ? name() : name
        frag.slotName = slotName
        return renderSlot(slotsRef.value, slotName, props)
      }
      slotContent = once ? withOnce(renderContent) : renderContent()

      if (isVNode(slotContent)) {
        slotContentValid =
          slotContent.type !== Fragment || isValidVNodeChild(slotContent)
      } else if (slotContent) {
        slotContentValid = isValidSlot(slotContent)
      }
    }

    return { content: slotContent, valid: slotContentValid }
  }

  // BaseTransition mode arbitration between slot content, the previous
  // content, and the local fallback, then the plain patch.
  function applyVNodeContent(
    slotContent: VNode,
    slotContentValid: boolean,
    hydrated?: boolean,
  ): void {
    const transition = isTransitionEnabled
      ? slotResolutionState.$transition
      : undefined
    // Hydration precedes root hook propagation. Once this outlet is known to
    // be the Transition root, adopt its hydrated branch without remounting it.
    if (
      (isHydratingEnabled || isVdomHydratingEnabled) &&
      transition &&
      !transition.applyGroup &&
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
        removeRenderedContent(wrapper, currentParentNode!)
      }
      setVNode(branch || null)
      setRendered(branch || null, content.valid)
    }
    // A root of content an enclosing outlet holds back: valid content waits
    // for that outlet to place it (`place`), once its fallback is out of the
    // way and its Transition hooks sequence the two.
    if (
      reportsValidity &&
      slotContentValid &&
      (heldContent || !content.valid) &&
      slotBoundary!.isHolding()
    ) {
      heldContent = slotContent
      if (!content.valid) {
        content.valid = true
        finishContentUpdate()
      }
      return
    }
    heldContent = undefined
    const prevRendered = rendered
    const mode = transition && transition.props.mode
    let delayedLeaveSource: TransitionHooks | undefined
    // the previous vnode stays in the DOM while a fallback shows: patch it
    let prevVNode = isVNode(prevRendered) ? prevRendered : null
    if (
      slotResolutionState.activeFallback &&
      slotContentValid &&
      (transition || (isTransitionEnabled && frag.$transition))
    ) {
      if (slotResolutionState.held === 'entering' && contentLeave) {
        // the fallback waiting on the content root's leave never shows: the
        // content enters once that leave ends, as vdom's latest child
        clearSlotFallback(slotResolutionState)
        pendingOutIn = {
          content: slotContent,
          placeholder: prevVNode,
          contentValid: true,
        }
        content.valid = true
        contentLeave.push(resumeOutIn)
        finishContentUpdate()
        return
      }
      if (!transition) {
        // hooks an enclosing vdom Transition relayed: it sequences the swap
        // on its own state, the fallback leaving as its old child
        clearSlotFallback(slotResolutionState)
      } else if (mode === 'out-in') {
        pendingOutIn = {
          content: slotContent,
          placeholder: prevVNode,
          contentValid: true,
        }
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
        removeRenderedContent(prevVNode, currentParentNode!)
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
      (localFallback || reportsValidity)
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
            transition.props,
            transition.state,
            transition.instance,
            () => endContentLeave(own),
          )
        ) {
          contentLeave = own
          leaving = true
        }
      } else if (mode === 'in-out') {
        // the leave waits for the fallback to enter; see patchSlotVNode
        prepareTransitionLeave(
          prevVNode,
          (inOutLeave = {} as TransitionHooks),
          transition.props,
          transition.state,
          transition.instance,
          NOOP,
        )
        leaving = true
      }
    }
    const transitionChild = isTransitionEnabled
      ? prepareInteropSlotTransition(
          frag,
          slotContent,
          // its leave is prepared already
          leaving ? undefined : prevVNode || undefined,
          resumeOutIn,
          inheritRoot,
          delayedLeaveSource,
        )
      : undefined
    const nextVNode = transitionChild || slotContent
    if (
      prevVNode &&
      transitionChild &&
      transition &&
      transition.state.isLeaving
    ) {
      suspendForOutIn(prevVNode, nextVNode, slotContent, slotContentValid)
      // the leave waited on is the content root's own (paired after all, see
      // awaitLeavingRoot): it resumes this swap. One the content rendered
      // past is not: the swap's own leave resumes it.
      if (contentLeaveState) contentLeave!.push(resumeOutIn)
      return
    }
    if (prevRendered && !isVNode(prevRendered)) {
      removeRenderedContent(prevRendered, currentParentNode!)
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

  function applyBlockContent(
    slotContent: Block,
    slotContentValid: boolean,
  ): void {
    setVNode(null)
    const prevRendered = rendered
    if (prevRendered) {
      removeRenderedContent(prevRendered, currentParentNode!)
    }
    insert(slotContent, currentParentNode!, currentAnchor, suspense)
    setRendered(slotContent, slotContentValid)
    finishContentUpdate()
  }

  function applyEmptyContent(): void {
    if (rendered) {
      removeRenderedContent(rendered, currentParentNode!)
    }
    setVNode(null)
    setRendered(null)
    finishContentUpdate()
  }

  // `vnode` and `$key` move together: the key identifies the exposed vnode.
  function setVNode(vnode: VNode | null): void {
    frag.vnode = vnode
    frag.$key = vnode ? getVNodeKey(vnode) : undefined
  }

  /** Commit rendered output, deriving the content nodes and validity. */
  function setRendered(
    renderedContent: VNode | Block | null,
    knownValid?: boolean,
  ): void {
    const prevRendered = rendered
    rendered = renderedContent
    if (isVNode(renderedContent)) {
      // a vnode's tree is fixed once patched: child self-updates refresh the
      // same one
      if (renderedContent !== prevRendered) {
        liveVNode = hasVaporSlot(renderedContent) ? renderedContent : null
      }
      content.nodes = resolveVNodeNodes(
        renderedContent,
        renderedContent === liveVNode,
      )
      content.valid =
        knownValid === undefined
          ? isValidVNodeChild(renderedContent)
          : knownValid
    } else if (renderedContent) {
      liveVNode = null
      content.nodes = renderedContent
      content.valid =
        knownValid === undefined ? isValidSlot(renderedContent) : knownValid
    } else {
      liveVNode = null
      content.nodes = EMPTY_BLOCK
      content.valid = false
    }
    content.resolved = true
  }

  // Suspend the incoming content while the outgoing VNode's leave finishes:
  // the renderer patches to the placeholder, and resumeOutIn completes the
  // switch.
  function suspendForOutIn(
    prevVNode: VNode,
    placeholder: VNode,
    slotContent: VNode | Block,
    contentValid: boolean,
  ): void {
    pendingOutIn = {
      content: slotContent,
      placeholder,
      contentValid,
    }
    setVNode(placeholder)
    // The renderer owns the placeholder while the outgoing VNode remains in
    // the DOM until its leave finishes.
    rendered = placeholder
    internals.p(
      prevVNode,
      placeholder,
      currentParentNode!,
      currentAnchor,
      mountParent as any,
      suspense,
      slotNamespace,
      null,
    )
  }

  /**
   * One-shot hydration claimer: adopts the SSR-rendered slot content instead
   * of mounting. Runs only on the first render pass under an active hydration
   * cursor; later passes take the CSR paths above.
   */
  function hydrateContent(
    slotContent: VNode | Block | undefined,
    slotContentValid: boolean,
  ): void {
    // Self-containment guard, and the DCE gate: everything below is
    // hydration-only, so with no SSR entry bundled `isHydrating` folds to
    // false and this body drops out of CSR bundles.
    if (!isHydrating) return
    // An empty VDOM slot fragment is still the hydration owner of the
    // SSR fragment markers when no fallback takes over. Keep hydrating
    // that content so later updates can patch inside the existing
    // range instead of mounting before it.
    const hydratedContent =
      slotContent && (slotContentValid || !localFallback)
        ? slotContent
        : undefined
    if (isVNode(hydratedContent)) {
      const transitionChild = isTransitionEnabled
        ? prepareInteropSlotTransition(frag, hydratedContent, undefined, NOOP)
        : undefined
      const hydrationVNode = transitionChild || hydratedContent
      setVNode(hydrationVNode)
      const refreshSlotVNode = () => {
        content.nodes = resolveVNodeNodes(
          hydrationVNode,
          hydrationVNode === liveVNode,
        )
        slotResolutionState.syncNodes()
        notifyUpdated()
      }
      trackSlotVNodeUpdatesWithRefresh(
        hydrationVNode,
        refreshSlotVNode,
        notifyBeforeUpdate,
      )
      const hydrationParent = parentNode(currentHydrationNode!)!
      // A transition child is taken out of the slot's fragment, whose range
      // the server still rendered: the child hydrates inside it.
      const close = transitionChild && locateFragmentEnd(currentHydrationNode)
      if (close) setCurrentHydrationNode(currentHydrationNode!.nextSibling)
      hydrateVNode(
        hydrationVNode,
        mountParent as any,
        concatInteropScopeIds(
          frag.slotScopeIds,
          hydrationVNode === hydratedContent
            ? null
            : hydratedContent.slotScopeIds,
        ),
        suspense,
      )
      if (close) {
        frag.anchor = claimAnchor(close)
        advanceHydrationNode(close)
      }
      // Remember the slot outlet insertion point outside the hydrated VNode range.
      // The hydrated content itself may be removed by later VDOM patches before the
      // fallback is inserted.
      currentParentNode = hydrationParent
      currentAnchor = internals.n(hydrationVNode) as Node | null
      setRendered(hydrationVNode, slotContentValid)
      // the content hydrates ahead of the Transition's hooks and the root
      // scope ids reaching the outlet: a pass of its own makes its root the
      // Transition's child, which takes them and the attrs (`inheritRoot`)
      if (flattened) {
        queuePostFlushCb(() => {
          if (!disposed && rendered === hydrationVNode) {
            inContentContext(() =>
              applyVNodeContent(hydratedContent, slotContentValid, true),
            )
          }
        })
      }
    } else if (hydratedContent) {
      setVNode(null)
      setRendered(hydratedContent as Block, slotContentValid)
    } else {
      setVNode(null)
      setRendered(null)
    }
    finishContentUpdate()
  }
}

// The vapor fallback of a flattened vdom-fed outlet: its root inherits the
// root-only scope ids published to the outlet, like the vnode content it
// stands in for, and so does every root the fallback switches to on its own.
function withRootScopeIds(frag: VaporFragment, render: BlockFn): BlockFn {
  const apply = (nodes: Block): void => {
    const root = getRootElement(nodes, visitor)
    const scopeIds = frag.rootScopeIds
    // a hydrated root keeps the ids the server rendered
    if (root && scopeIds && !isHydrating) setElementScopeIds(root, scopeIds)
  }
  const visitor: RootChainVisitor = {
    excludeSlotOutlets: true,
    onDynamicFragment: root => registerRootHook((root.bm ||= []), apply),
  }
  return () => {
    const block = render()
    apply(block)
    return block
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
  setInteropEnabled()
  setVaporInteropEnabled()
  setPublishInteropScopeIds(publishVaporScopeIds)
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
  const node = currentHydrationNode!
  // the vdom hydrator may replace `node` (an appearing Transition's <template>)
  const parent = parentNode(node)!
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
  // replaced: what holds `node` as a unit takes the new one, and what
  // located it goes on from the last node standing in for it
  const el = vnode.el as Node | null
  if (el && el !== node && parentNode(node) !== parent) {
    updateLastLocatedLogicalChild(
      parent as ParentNode,
      node,
      nextNode ? nextNode.previousSibling : parent.lastChild,
    )
    replaceComponentUnit(node, el)
  }
  // no next node: the vnode ends its parent, move on from there
  if (nextNode) setCurrentHydrationNode(nextNode)
  else advanceHydrationNode(parent)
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
        const outlet = state.outletsRef.value[depth]
        const children =
          outlet && invokeSlotFallback(outlet.fallback, outlet.owner)
        if (children == null) return EMPTY_VNODES
        const rows = normalizeInteropSlotValue(children)
        // the clone attrs of the slot's vnode reach the fallback showing in
        // place of its content, inherited as by the root of a vdom component
        const fallthrough = state.fallthrough
        const attrs = fallthrough && fallthrough.attrs
        const root =
          attrs && Object.keys(attrs).length && filterSingleRoot(rows, false)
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
    if (isHydrating && frag.hydrate) {
      frag.hydrate()
    }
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
  fallbackRange?: OutletFallbackRange,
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
      anchor = (isFragment(block) && block.anchor) || createTextNode()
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
        child.slotScopeIds
          ? concatInteropScopeIds(slotScopeIds, child.slotScopeIds)
          : slotScopeIds,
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
    !!vnode.vs ||
    (vnode.type === Fragment &&
      isArray(vnode.children) &&
      (vnode.children as VNode[]).some(hasVaporSlot))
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
  // vdom outlets whose fallback this slot resolves, innermost first. Chain
  // walks read the plain list; only fallback bodies track the ref, so a walk
  // inside some effect does not subscribe it to every patch of the slot.
  outlets: readonly VdomSlotOutlet[]
  outletsRef: ShallowRef<readonly VdomSlotOutlet[]>
  // the content vnode's clone attrs (see VNode.vs.attrs)
  fallthrough?: SlotFallthroughOwner
  dirs?: VaporSlotDirs
  ref?: {
    update(vnode: VNode, ref: VNodeNormalizedRef): void
    stop(): void
  }
}

function resolveInteropVaporSlotState(vnode: VNode): InteropVaporSlotState {
  const slot = vnode.vs!
  let state = slot.state as InteropVaporSlotState | undefined
  if (!state) {
    const outlets = slot.outlets || EMPTY_ARR
    state = { outlets, outletsRef: shallowRef(outlets) }
    slot.state = state
  }
  return state
}

function syncInteropVaporSlotState(n1: VNode, n2: VNode): void {
  const prevState = n1.vs!.state as InteropVaporSlotState | undefined
  if (!prevState) {
    return
  }
  n2.vs!.state = prevState
  prevState.outletsRef.value = prevState.outlets = n2.vs!.outlets || EMPTY_ARR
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
    invokeVaporSlotDirsHook(dirs, vnode, el, 'created')
    invokeVaporSlotDirsHook(dirs, vnode, el, 'beforeMount')
    queuePostRenderEffect(
      () => invokeVaporSlotDirsHook(dirs, dirs.vnode, el, 'mounted'),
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
  const state = n1.vs!.state as InteropVaporSlotState | undefined
  const dirs = state && state.dirs
  if (!dirs) return
  dirs.vnode = n2
  const el = dirs.el
  if (!el) return
  invokeVaporSlotDirsHook(dirs, n2, el, 'beforeUpdate', n1)
  queuePostRenderEffect(
    () => {
      // a root the update replaced was mounted, not patched
      if (dirs.el !== el) return
      dirs.carried = n2
      invokeVaporSlotDirsHook(dirs, n2, el, 'updated', n1)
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
  invokeVaporSlotDirsHook(dirs, vnode, el, 'beforeUnmount')
  queuePostRenderEffect(
    () => invokeVaporSlotDirsHook(dirs, vnode, el, 'unmounted'),
    undefined,
    dirs.suspense,
  )
}

function invokeVaporSlotDirsHook(
  dirs: VaporSlotDirs,
  vnode: VNode,
  el: Element,
  name: Parameters<typeof invokeDirectiveHook>[3],
  prevVNode: VNode | null = null,
): void {
  if (vnode.dirs) {
    invokeDirectiveHook(extend({}, vnode, { el }), prevVNode, dirs.parent, name)
  }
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
      return attrsRef.value
    },
    attrsRef,
    instance,
    adoptRoot: el => adoptRoot(el, attrsRef.value),
  }
}

function applySlotFallthrough(owner: SlotFallthroughOwner): void {
  const apply = owner.apply
  if (apply && Object.keys(owner.attrs).length) {
    owner.apply = undefined
    apply()
  }
}

function trackInteropFallbackChanges(
  scope: ReturnType<typeof effectScope> | undefined,
  state: InteropVaporSlotState,
  onChange: () => void,
): void {
  if (!scope) return
  let trackedDepth = state.outlets.length
  scope.run(() => {
    renderEffect(() => {
      // Only an outlet joining or leaving the chain re-resolves it: a
      // fallback body swapped for another (compiled fallbacks are fresh
      // closures per owner render) patches in place through its own
      // fragment effect.
      const nextDepth = state.outletsRef.value.length
      if (nextDepth !== trackedDepth) {
        trackedDepth = nextDepth
        onChange()
      }
    }, true)
  })
}

interface OutletFallbackRange extends SlotFallbackRange {
  // which of the slot's outlets
  depth: number
}

function renderVaporSlot(
  vnode: VNode,
  parentComponent: ComponentInternalInstance | null,
  parentSuspense: SuspenseBoundary | null,
  // the raw slot patch context; kept off the vnode so cached/cloned VaporSlot
  // vnodes never accumulate it
  contextSlotScopeIds: string[] | null,
  fallbackRange?: OutletFallbackRange,
): Block {
  const prev = currentInstance
  const prevCtx = currentRenderContext
  simpleSetCurrentInstance(parentComponent)
  if (__FEATURE_SUSPENSE__ && isSuspenseEnabled && parentSuspense) {
    setRenderContext(deriveSuspense(prevCtx, parentSuspense))
  }
  if (parentComponent && !parentComponent.vapor) initVdomOwner(parentComponent)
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
    const frag = createInteropFragment(EMPTY_BLOCK, null, SLOT_OUTLET)
    // The vnode-derived slot context becomes the creation ambient for the
    // vapor-rendered content, restored via the fragment's render seam. The
    // slot owner stops at the component, as in createComponent: the slot
    // function restores its author.
    const inherited = getInheritedScopeIds(vnode, parentComponent, false)
    const outerCtx = frag.ctx
    frag.ctx = deriveRenderContext(
      outerCtx,
      null,
      outerCtx.slotBoundary,
      getInteropVaporSlotScopeIds(
        contextSlotScopeIds,
        vnode.slotScopeIds,
        inherited,
      ),
      outerCtx.suspense,
    )
    const content = new InteropContentState()
    frag.isBlockValid = componentAsValid =>
      content.resolved ? isValidBlock(frag.nodes, componentAsValid) : true
    const slotBoundary = frag.slotBoundary
    let isResolvingContent = false
    let disposed = false
    let slotResolutionState!: SlotResolutionState
    const markDirty = () => markSlotResolutionDirty(slotResolutionState)
    // One boundary per vdom outlet on the chain, innermost first, built as
    // the chain is walked. The chain follows the outlets recorded on the
    // latest vnode; it is this slot's own, so it ends there.
    const outletBoundaries: SlotBoundaryContext[] = []
    const createOutletBoundary = (depth: number): SlotBoundaryContext => {
      let fallback: BlockFn | undefined
      return createSlotBoundary(
        frag,
        () =>
          slotState.outlets[depth]
            ? (fallback ||= createFallback(
                slotState,
                depth,
                parentComponent,
                vnode,
              ))
            : undefined,
        markDirty,
        // the slot's own content renders held while its fallback shows
        depth === 0
          ? () => isHoldingSlotContent(slotResolutionState)
          : undefined,
        () => {
          const outlet = slotState.outlets[depth]
          // the vnode's own outlet renders under the vnode's own cell
          return outlet && outlet.innerIds != null
            ? getEnclosingOutletScopeIds(
                contextSlotScopeIds,
                outlet.innerIds,
                inherited,
              )
            : frag.slotScopeIds
        },
        () => getOutletBoundary(depth + 1),
      )
    }
    const getOutletBoundary = (depth: number): SlotBoundaryContext | null =>
      depth < slotState.outlets.length
        ? (outletBoundaries[depth] ||= createOutletBoundary(depth))
        : null
    const rootBoundary = (outletBoundaries[0] = createOutletBoundary(0))
    // only content a `cloneVNode` touched can carry attrs for its root (a
    // clone may add them later): plain `slots.x()` consumers cost nothing
    const fallthrough =
      vnode.vs.attrs && vnode.vs.attrs !== EMPTY_OBJ
        ? (slotState.fallthrough = rootBoundary.fallthroughOwner =
            createSlotFallthroughOwner(vnode.vs.attrs, parentComponent))
        : undefined
    frag.getContent = () => content.nodes
    slotResolutionState = createSlotResolutionState(rootBoundary, {
      getContent: frag.getContent,
      // the slot's own end anchor, wherever vdom has placed it by now (a
      // patch carries the node over, a remount renders anew)
      getParentNode: () => (vnode.anchor ? vnode.anchor.parentNode : null),
      getAnchor: () => vnode.anchor as Node | null,
      isBusy: () => isResolvingContent,
      isDisposed: () => disposed,
      isContentValid: () => isValidSlot(content.nodes),
      syncNodes: () => {
        frag.nodes = resolveExposedSlotNodes(slotResolutionState)
        content.resolved = true
      },
      notifyExposedValidityChange: () => {
        if (slotBoundary) {
          slotBoundary.markDirty()
        }
      },
    })
    slotResolutionState.holdsContent = true
    // under a vdom Transition (the hooks are on the vnode before the slot
    // renders), a fallback committed later transitions with the hooks the
    // Transition applied to the fragment; under a vdom TransitionGroup, the
    // content and the fallback swap in sequence under the group's
    if (isTransitionEnabled && (vnode.transition || vnode.vs.group)) {
      installInteropTransitionAccessor(slotResolutionState, frag)
    }
    const dispose = (parentNode?: ParentNode): void => {
      if (disposed) return
      disposed = true
      disposeSlotResolution(slotResolutionState, parentNode)
    }

    try {
      const renderContent = (): void => {
        content.nodes =
          withRenderContext(frag.ctx, () =>
            withSlotBoundary(rootBoundary, () => invokeVaporSlot(vnode)),
          ) || EMPTY_BLOCK
        if (fallthrough) {
          const scope = vnode.vs!.scope
          fallthrough.apply = () =>
            rootBoundary.run(() =>
              applyFallthroughAttrs(content.nodes, fallthrough, scope),
            )
          applySlotFallthrough(fallthrough)
        }
        recheckSlotResolution(slotResolutionState)
      }
      isResolvingContent = true
      try {
        if (fallbackRange) {
          ;(fallbackRange.boundary = getOutletBoundary(
            fallbackRange.depth,
          )!).adoptFallback = fallbackRange.adopt
          fallbackRange.getContent = frag.getContent
        }
        if (isHydrating) {
          withHydratingSlotBoundary(renderContent)
        } else {
          renderContent()
        }
      } finally {
        isResolvingContent = false
      }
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
        remove(content.nodes, parentNode)
        dispose(parentNode)
      }
      trackInteropFallbackChanges(vnode.vs!.scope, slotState, () => {
        slotResolutionState.fallbackChainStale = true
        markDirty()
      })
      if (vnode.dirs) {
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
    vnode.vs.scope.stop()
    vnode.vs.scope = undefined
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
    return (inOnce ? withOnce(() => scope.run(run), false) : scope.run(run))!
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
  return getRootElement(instance, {
    onDynamicFragment: frag => registerInteropRootSync(instance, frag),
    onComponent: comp => registerInteropComponentRootSync(instance, comp),
  })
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

// A component vnode whose root is not a single element starts on a node of its
// own, like a vdom Fragment: vdom places a sibling entering ahead of the vnode
// before `el`.
const componentStartAnchors = new WeakMap<VaporComponentInstance, Node>()

function setVNodeEl(
  vnode: VNode,
  instance: VaporComponentInstance,
  rootEl: Element | false | undefined,
): void {
  let startAnchor = componentStartAnchors.get(instance)
  if (rootEl) {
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
    const first = getBlockFirstNode(instance)
    if (parent) {
      parent.insertBefore(
        startAnchor,
        first && first.parentNode === parent ? first : anchor,
      )
    }
    vnode.el = startAnchor
  }
}

function syncInteropRoot(instance: VaporComponentInstance): void {
  const state = vnodeHookStateMap.get(instance)
  if (!state) return
  syncVNodeEl(state.vnode, instance)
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
  instance: VaporComponentInstance,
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
    instance.parent as ComponentInternalInstance | null,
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
  if (!state.dirsOwners) return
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
  const owners = state.dirsOwners
  const self = owners && owners.get(source)
  if (!self) return
  // the renderer-driven update in flight already patched the active chain
  if (
    state.pendingVNodeUpdate &&
    (source === instance || isOnInteropRootChain(instance, source))
  ) {
    return
  }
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
    instance.rawSlotsRef!.value = normalizeInteropSlots(vnode.children)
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
    if (state.pendingVNodeUpdate === vnode && !instance.isUpdating) {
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
  vnode: VNode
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
      vnode,
      pendingVNodeUpdate: null,
      dirsOwners: null,
      dirsReceived: null,
    }
    vnodeHookStateMap.set(instance, state)
    ;(instance.bu ||= []).push(() => {
      if (state!.pendingVNodeUpdate) return
      // align with VDOM: vnode beforeUpdate runs before directive beforeUpdate.
      invokeInteropVNodeBeforeUpdate(instance, state!.vnode, state!.vnode)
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
      invokeInteropVNodeUpdated(instance, state!.vnode, state!.vnode)
    })
  } else {
    state.vnode = vnode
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
  const content = new InteropContentState()
  // `isBlockValid` reports `content.valid` (VDOM-side `ensureValidVNode`), not
  // `isValidBlock(frag.nodes)`.
  frag.isBlockValid = () => (content.resolved ? content.valid : true)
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
  let isRenderEffectStarted = false
  const scope = effectScope()
  const syncResolvedNodes = (
    children: VNode[] = currentChildren,
    mounted = true,
  ): boolean => {
    const prevValid = content.resolved ? content.valid : true
    content.valid = !!ensureValidVNode(children)
    // nothing of an unmounted fragment is in the DOM: placed later, it
    // resolves its nodes again
    if (!mounted || children.length === 0) {
      frag.nodes = EMPTY_BLOCK
    } else if (children.length === 1) {
      frag.nodes = resolveVNodeNodes(children[0])
    } else {
      frag.nodes = children.map(child => resolveVNodeNodes(child)) as Block[]
    }
    content.resolved = true
    return prevValid !== content.valid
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
      const { props, state, instance } = transition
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
    if (validityChanged && frag.slotBoundary) {
      frag.slotBoundary.markDirty()
    }
    if (isMounted && frag.u) {
      frag.u.forEach(hook => hook(frag.nodes))
    }
  }
  const notifyBeforeUpdate = (): void => {
    if (isMounted && frag.bu) {
      frag.bu.forEach(hook => hook(frag.nodes))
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
              hydrateVNode(vnode, parentComponent, frag.slotScopeIds, suspense),
            )
            currentChildren = nextChildren
            frag.vnode = createVNode(Fragment, null, nextChildren)
            currentParentNode = currentHydrationNode!.parentNode as ParentNode
            childrenNamespace = getContainerType(currentParentNode as Element)
            currentAnchor = currentHydrationNode
          } else if (!isMounted) {
            currentChildren = nextChildren
            frag.vnode = createVNode(Fragment, null, nextChildren)
            const wasResolved = content.resolved
            const validityChanged = syncResolvedNodes(nextChildren, false)
            if (wasResolved) {
              notifyUpdated(validityChanged)
            }
            return
          } else if (!frag.vnode) {
            currentChildren = nextChildren
            const vnode = (frag.vnode = createVNode(
              Fragment,
              null,
              nextChildren,
            ))
            trackSlotVNodeUpdatesWithRefresh(
              vnode,
              () => {
                notifyUpdated(syncResolvedNodes(nextChildren))
              },
              notifyBeforeUpdate,
            )
            if (nextChildren.length) {
              setChildrenTransition()
              const prevInstance = currentInstance
              simpleSetCurrentInstance(null)
              internals.mc(
                nextChildren,
                currentParentNode!,
                currentAnchor,
                parentComponent,
                suspense,
                childrenNamespace,
                frag.slotScopeIds,
                false,
              )
              simpleSetCurrentInstance(prevInstance)
            }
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
              frag.vnode,
              nextVNode,
              currentParentNode!,
              currentAnchor,
              parentComponent,
              suspense,
              childrenNamespace,
              frag.slotScopeIds,
              false,
            )
            simpleSetCurrentInstance(prevInstance)
            frag.vnode = nextVNode
          }

          const validityChanged = syncResolvedNodes()
          if (isHydrating) {
            if (isMounted && frag.u) {
              frag.u.forEach(hook => hook(frag.nodes))
            }
          } else {
            notifyUpdated(validityChanged)
          }
        })
      })
    } finally {
      simpleSetCurrentInstance(prev)
    }
  }

  const startRenderEffect = (): void => {
    if (isRenderEffectStarted) {
      return
    }
    isRenderEffectStarted = true
    scope.run(renderContent)
  }

  if (!isHydrating) {
    startRenderEffect()
  }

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
      startRenderEffect()
      if (frag.vnode) {
        trackSlotVNodeUpdatesWithRefresh(
          frag.vnode,
          () => {
            notifyUpdated(syncResolvedNodes(currentChildren))
          },
          notifyBeforeUpdate,
        )
      }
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
          frag.slotScopeIds,
          false,
        )
        simpleSetCurrentInstance(prevInstance)
      }
      syncResolvedNodes()
      isMounted = true
    } else if (!isHydratingSlotFallback) {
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

  frag.hydrate = () => {
    if (!isHydrating) return
    startRenderEffect()
    isMounted = true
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
      // Already-normalized VDOM slots and Vapor slots carry their own runtime
      // protocol markers, so keep them intact.
      normalized[key] =
        (slot as any)[rawVaporSlotKey] || (slot as any)._n
          ? slot
          : normalizeInteropSlot(slot, rawSlots._ctx)
    } else if (slot != null) {
      normalized[key] = () => normalizeInteropSlotValue(slot)
    }
  }
  // Preserve VDOM slot metadata for renderSlot() while keeping it hidden from
  // Vapor useSlots() enumeration.
  ;(['_', '_ctx', '$stable'] as const).forEach(key => {
    const descriptor = Object.getOwnPropertyDescriptor(rawSlots, key)
    if (descriptor) {
      Object.defineProperty(normalized, key, descriptor)
    }
  })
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
    const slots = target.value
    return slots && slots[key]
  },
  has(target, key: any) {
    const slots = target.value
    return !!slots && key in slots
  },
  ownKeys(target) {
    const slots = target.value
    return slots
      ? Object.keys(slots).filter(key => !isInternalSlotKey(key))
      : EMPTY_ARR
  },
  getOwnPropertyDescriptor(target, key: any) {
    const slots = target.value
    const descriptor = slots && Object.getOwnPropertyDescriptor(slots, key)
    if (descriptor && descriptor.enumerable && !isInternalSlotKey(key)) {
      return {
        enumerable: true,
        configurable: true,
        value: descriptor.value,
      }
    }
  },
}

function createInteropRawSlots(slotsRef: ShallowRef<Slots>): RawSlots {
  // `interopSlotsKey` keeps direct <slot> outlets on the VDOM slot path
  // (createSlot reads it); `$` exposes live slot keys to Vapor useSlots() /
  // dynamic forwarding. The symbol key is invisible to string-keyed slot
  // enumeration, so no defineProperty hiding is needed.
  return {
    $: [new Proxy(slotsRef, interopSlotsSourceHandlers)],
    [interopSlotsKey]: slotsRef,
  } as any as RawSlots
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
      const state = el && vnodeHookStateMap.get(instance)
      if (state) state.vnode.el = el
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
    const el = getInteropTransitionElement(frag.vnode || undefined)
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

/**
 * Stores the vnode-derived root-only ids on the instance. Metadata only:
 * mountComponent and dynamic branch renders apply them pre-insert to roots
 * that mount afterwards; kept roots keep their mount-time ids (VDOM parity).
 */
function setInteropComponentScopeIds(
  instance: VaporComponentInstance,
  vnode: VNode,
): void {
  instance.scopeId = vnode.scopeId
  const inherited = getInheritedScopeIds(
    vnode,
    instance.parent as ComponentInternalInstance | null,
  )
  instance.slotScopeIds = concatInteropScopeIds(
    vnode.slotScopeIds,
    inherited.length ? inherited : null,
  )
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

/**
 * Publishes root-only ids onto the interop vnode backing a vapor component's
 * effective root, for core to apply at its own pre-insertion mount. A nested
 * component crossed during the descent re-collects canonically — its climb
 * carries every ancestor's contribution — superseding the caller's subset.
 */
function publishVaporScopeIds(block: Block, scopeIds: string[]): void {
  let currentScopeIds = scopeIds
  getRootElement(block, {
    onComponent: instance => {
      currentScopeIds = collectRootScopeIds(instance) || []
    },
    onDynamicFragment: endsRootChain,
    onInteropFragment: frag => {
      if (isSlotOutletFragment(frag)) {
        // vdom slot content is patched in later, one vnode per render
        if (frag.__vf & SLOT_FLATTENED) frag.rootScopeIds = currentScopeIds
        return true
      }
      if (frag.vnode) {
        setVNodeVaporScopeIds(frag.vnode, currentScopeIds)
        return true
      }
    },
  })
}

function setVNodeVaporScopeIds(vnode: VNode, scopeIds: string[]): void {
  vnode.vaporScopeIds = scopeIds
  // Pending suspense branches mount through core with no vapor seam between;
  // forward so both branches inherit at their own mount.
  if (vnode.ssContent) setVNodeVaporScopeIds(vnode.ssContent, scopeIds)
  if (vnode.ssFallback) setVNodeVaporScopeIds(vnode.ssFallback, scopeIds)
}

// The single merge point for a vapor slot's id cell: raw patch context, the
// vnode's own ids, then deep slot-content inheritance (root-only excluded).
function getInteropVaporSlotScopeIds(
  contextSlotScopeIds: string[] | null,
  own: string[] | null,
  inherited: string[],
): string[] | null {
  return concatInteropScopeIds(
    concatInteropScopeIds(contextSlotScopeIds, own),
    inherited.length ? inherited : null,
  )
}

// The cell of an outlet enclosing the slot: the patch context without the ids
// of the `innerIds` fragments inside that outlet, nor the slot vnode's own.
function getEnclosingOutletScopeIds(
  context: string[] | null,
  innerIds: number,
  inherited: string[],
): string[] | null {
  const kept = context && innerIds ? context.slice(0, -innerIds) : context
  return getInteropVaporSlotScopeIds(
    kept && kept.length ? kept : null,
    null,
    inherited,
  )
}

// Interop fragment protocol: shared implementations (no per-fragment
// closures) over the backing vnode. All report "nothing" while the fragment
// exposes vapor fallback content (vnode === null).
function interopHasVDOMContent(this: VaporFragment): boolean {
  return !!this.vnode
}

function interopSetKey(this: VaporFragment, key: any): void {
  if (this.vnode) this.vnode.key = key
}

function interopGetTransitionType(this: VaporFragment): any {
  return isTransitionEnabled && this.vnode
    ? getInteropTransitionType(this.vnode)
    : undefined
}

function interopGetTransitionElement(this: VaporFragment): Element | undefined {
  return isTransitionEnabled && this.vnode
    ? getInteropTransitionElement(this.vnode)
    : undefined
}

function createInteropFragment(
  nodes: Block = EMPTY_BLOCK,
  vnode: VNode | null = null,
  extraFlags = 0,
  insertionParent?: ParentNode,
): RenderContextFragment<Block> {
  const frag = new RenderContextFragment<Block>(
    nodes,
    VDOM | extraFlags,
    insertionParent,
  )
  frag.vnode = vnode
  frag.hasVDOMContent = interopHasVDOMContent
  frag.setKey = interopSetKey
  frag.getTransitionType = interopGetTransitionType
  frag.getTransitionElement = interopGetTransitionElement
  return frag
}
