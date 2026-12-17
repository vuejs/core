import {
  type BaseTransitionProps,
  ErrorCodes,
  type GenericComponentInstance,
  type SuspenseBoundary,
  type TransitionElement,
  type TransitionHooks,
  type TransitionHooksContext,
  type TransitionProps,
  TransitionPropsValidators,
  type TransitionState,
  type VShowElement,
  baseResolveTransitionHooks,
  callWithErrorHandling,
  checkTransitionMode,
  currentInstance,
  enterCbKey,
  isAsyncWrapper,
  isKeepAlive,
  isTemplateNode,
  leaveCbKey,
  queuePostFlushCb,
  queuePostRenderEffect,
  resolveTransitionProps,
  restoreCurrentInstance,
  setCurrentInstance,
  vShowHidden,
  warn,
} from '@vue/runtime-dom'
import {
  type Block,
  type BlockFn,
  EMPTY_BLOCK,
  type TransitionOptions,
  VShowFlags,
  type VaporTransitionHooks,
  type VaporTransitionState,
  isValidBlock,
  remove,
  settleMountShown,
} from '../block'
import {
  displayName,
  enableTransition,
  hasSlotFallbackBlock,
  isSlotFallbackBlock,
  isTransitionModeEnabled,
  isVaporTransition,
  isVaporTransitionHooks,
  markTransitionDefined,
  registerTransitionHooks,
  setSettlingNotify,
} from '../transition'
import {
  type FunctionalVaporComponent,
  type VaporComponentInstance,
  VaporInstanceFlags,
  isVaporComponent,
} from '../component'
import { adoptRoot } from '../dom/prop'
import {
  getAsyncWrapperInner,
  isAsyncComponentEnabled,
} from '../asyncComponentState'
import { ShapeFlags, extend, isArray, isObject } from '@vue/shared'
import { renderEffect } from '../renderEffect'
import {
  DynamicFragment,
  type VaporFragment,
  getFragmentKey,
  isForFragment,
  isFragment,
  isSlotOutletFragment,
  runWithRenderCtx,
} from '../fragment'
import { isKeepAliveEnabled } from '../keepAlive'
import { isSuspenseEnabled } from '../suspense'
import { DYNAMIC, LEAVING, SLOT_ROOT, TELEPORT } from '../fragmentFlags'
import type { SlotResolutionState } from '../slotFragment'
import {
  currentHydrationNode,
  isClaimedAnchor,
  locateHydrationNode,
  replaceComponentUnit,
  setCurrentHydrationNode,
} from '../dom/hydration'
import { isHydrating } from '../dom/hydrationState'
import { updateLastLocatedLogicalChild } from '../dom/node'
import { isInteropEnabled } from '../vdomInteropState'
import { isDynamicSlotsEnabled, isSlotOutletEnabled } from '../slotState'
import { isVShowEnabled } from '../vShowState'

export type ResolvedTransitionBlock = (
  | Element
  | VaporFragment
  | DynamicFragment
) &
  TransitionOptions

type HookTarget = VaporFragment | (VaporComponentInstance & TransitionOptions)

let registered = false
export const ensureTransitionHooksRegistered = (): void => {
  if (!registered) {
    registered = true
    registerTransitionHooks(
      applyTransitionHooksImpl,
      applyTransitionLeaveHooksImpl,
      deferBranchUpdateDuringLeaveImpl,
      removeBranchWithLeaveImpl,
      awaitLeavingRootImpl,
    )
  }
}

// Adopts the <template> the server wraps an appearing Transition's content in;
// returns the appear to perform once the content's hooks are applied.
export const hydrateTransitionImpl = (
  suspense: SuspenseBoundary | null,
  hasFallthrough?: boolean,
): ((block: Block, hooks?: TransitionHooks) => void) | undefined => {
  if (!currentHydrationNode || !isTemplateNode(currentHydrationNode)) return
  const templateNode = currentHydrationNode
  const { content, parentNode } = templateNode
  const { firstChild } = content
  if (firstChild) {
    parentNode!.insertBefore(content, templateNode)
    parentNode!.removeChild(templateNode)
    updateLastLocatedLogicalChild(parentNode!, templateNode, firstChild)
    replaceComponentUnit(templateNode, firstChild)
    setCurrentHydrationNode(firstChild)

    return (block: Block, fallbackHooks?: TransitionHooks) => {
      const child = findTransitionBlock(block)
      if (!child) return
      const hooks = child.$transition || fallbackHooks
      if (!hooks) return
      const el = getTransitionElement(child)
      if (!(el instanceof HTMLElement || el instanceof SVGElement)) return
      if (isVShowEnabled || isInteropEnabled) {
        const flags = isVShowEnabled ? (el as TransitionOptions).$vshow! : 0
        const mountHidden = flags & VShowFlags.MOUNT_HIDDEN
        if (mountHidden) {
          ;(el as TransitionOptions).$vshow = flags & ~VShowFlags.MOUNT_HIDDEN
        }
        if (
          (el as VShowElement)[vShowHidden] &&
          (hooks.persisted ||
            mountHidden ||
            !isVaporTransitionHooks(child.$transition) ||
            !(flags & VShowFlags.APPLIED))
        ) {
          return
        }
      }
      if (hasFallthrough) adoptRoot(el)
      const display = el.style.display
      el.style.display = 'none'
      hooks.beforeEnter(el)
      el.style.display = display
      queuePostRenderEffect(() => hooks.enter(el), undefined, suspense)
    }
  }
}

export function createTransitionState(
  instance: VaporComponentInstance,
): VaporTransitionState {
  const state: VaporTransitionState = {
    isMounted: false,
    isLeaving: false,
    isUnmounting: false,
    leavingNodes: new Map(),
  }
  ;(instance.m ||= []).push(() => {
    state.isMounted = true
  })
  ;(instance.bum ||= []).push(() => {
    state.isUnmounting = true
  })
  return state
}

const decorate = (t: FunctionalVaporComponent<TransitionProps>) => {
  markTransitionDefined()
  t.displayName = displayName
  t.props = TransitionPropsValidators
  t.__vapor = true
  return t
}

function setupTransition(
  props: TransitionProps,
  { slots }: { slots: any },
): Block {
  enableTransition(applyTransitionHooksImpl)

  const instance = currentInstance! as VaporComponentInstance
  // Always unwrap SSR <template> even if `appear` is falsy; only run the
  // appear callback when `props.appear` is truthy.
  const appear = isHydrating
    ? hydrateTransitionImpl(instance.suspense, !!instance.hasFallthrough)
    : undefined

  const state: VaporTransitionState = createTransitionState(instance)
  const ownerHooks = {
    __vapor: true,
    state,
    instance,
  } as VaporTransitionHooks

  const syncProps = () => {
    const resolved = (state.props = resolveTransitionProps(props))
    __DEV__ && checkTransitionMode(resolved.mode)
    ownerHooks.props = resolved
    ownerHooks.persisted = !!resolved.persisted
  }

  if (__DEV__) {
    state.refresh = hooks =>
      applyTransitionHooksImpl(state.root!, hooks, undefined, true)
  }

  let res: Block
  let appearHooks: TransitionHooks | undefined
  if (isDynamicSlotsEnabled && instance.rawSlots.$) {
    const frag =
      (res =
      state.root =
        new DynamicFragment(0, __DEV__ ? 'transition' : undefined))
    if (isHydrating) locateHydrationNode()
    let isMounted = false
    renderEffect(() => {
      syncProps()
      if (!frag.$transition) frag.$transition = ownerHooks
      const prevNodes = frag.nodes
      frag.update(slots.default)
      if (
        isMounted &&
        frag.nodes === prevNodes &&
        (!isTransitionModeEnabled || !state.isLeaving)
      ) {
        frag.$transition = applyTransitionHooksImpl(
          frag.nodes,
          frag.$transition,
          undefined,
          true,
        )
      }
      isMounted = true
    })
    appearHooks = frag.$transition
  } else {
    res = state.root = ((slots.default && slots.default()) ||
      EMPTY_BLOCK) as Block
    if (
      instance.vf & VaporInstanceFlags.HAS_DYNAMIC_PROPS ||
      isObject(props.duration)
    ) {
      let isMounted = false
      renderEffect(() => {
        syncProps()
        applyTransitionHooksImpl(res, ownerHooks, undefined, isMounted)
        isMounted = true
      })
    } else {
      syncProps()
      applyTransitionHooksImpl(res, ownerHooks)
    }
  }
  if (isHydrating && props.appear) {
    if (appear) {
      appear(res, appearHooks)
    } else if (isVShowEnabled) {
      const child = findTransitionBlock(res)
      if (child && child.$vshow) child.$vshow &= ~VShowFlags.MOUNT_HIDDEN
    }
  }
  return res
}

// Compiler-emitted variant for non-root <Transition> known to use default
// mode (no `out-in` / `in-out`): leaves `isTransitionModeEnabled` false so
// mode sequencing and leave-queueing machinery tree-shake out.
export const VaporDefaultTransition: FunctionalVaporComponent<TransitionProps> =
  /*@__PURE__*/ decorate((props, ctx) => setupTransition(props, ctx))

export const VaporTransition: FunctionalVaporComponent<TransitionProps> =
  /*@__PURE__*/ decorate((props, ctx) => {
    ensureTransitionHooksRegistered()
    return setupTransition(props, ctx)
  })

function getTransitionType(block: ResolvedTransitionBlock): any {
  const type = block.$ttype
  if (type !== undefined) return type
  if (block instanceof Element) return block.localName
  if (isInteropEnabled && isFragment(block) && block.getTransitionType) {
    return block.getTransitionType()
  }
}

function getLeavingNodesForType(
  state: TransitionState,
  type: any,
): Record<string, ResolvedTransitionBlock> {
  const { leavingNodes } = state
  let nodes = leavingNodes.get(type) as Record<string, ResolvedTransitionBlock>
  if (!nodes) {
    nodes = Object.create(null)
    leavingNodes.set(type, nodes)
  }
  return nodes
}

export function markLeavingBlock(
  block: ResolvedTransitionBlock,
  state: TransitionState,
): void {
  markLeaving(
    getLeavingNodesForType(state, getTransitionType(block)),
    block,
    block.$tkey,
  )
}

function markLeaving(
  leavingNodes: Record<string, ResolvedTransitionBlock>,
  el: ResolvedTransitionBlock,
  rawKey: any,
): void {
  leavingNodes[String(rawKey)] = el
  el.$lkey = rawKey
}

function createTransitionHooks(
  type: any,
  rawKey: any,
  props: BaseTransitionProps<Element>,
  state: VaporTransitionState,
  instance: GenericComponentInstance,
  vaporOwned: boolean,
): VaporTransitionHooks {
  const leavingNodes = getLeavingNodesForType(state, type)
  const key = String(rawKey)
  const hooks = baseResolveTransitionHooks(
    {
      setLeavingNodeCache: el => markLeaving(leavingNodes, el, rawKey),
      unsetLeavingNodeCache: el => {
        if (leavingNodes[key] === el) delete leavingNodes[key]
      },
      earlyRemove: () => {
        const leavingEl = leavingNodes[key] as
          | (ResolvedTransitionBlock & TransitionElement)
          | undefined
        if (leavingEl && leavingEl.$lkey === rawKey && leavingEl[leaveCbKey]) {
          leavingEl[leaveCbKey]!()
        }
      },
    } as TransitionHooksContext,
    props,
    state,
    instance,
  ) as VaporTransitionHooks
  if (vaporOwned) hooks.__vapor = true
  else {
    hooks.$ttype = type
    hooks.$tkey = rawKey
  }
  hooks.state = state
  hooks.props = props
  hooks.instance = instance as VaporComponentInstance
  return hooks
}

export function resolveTransitionHooks(
  block: ResolvedTransitionBlock,
  props: TransitionProps,
  state: VaporTransitionState,
  instance: GenericComponentInstance,
  vaporOwned = true,
): VaporTransitionHooks {
  return createTransitionHooks(
    getTransitionType(block),
    block.$tkey,
    props,
    state,
    instance,
    vaporOwned,
  )
}

function attachPendingSetupHook(
  comp: VaporComponentInstance & TransitionOptions,
  relayed: VaporTransitionHooks,
  allowMountHidden = true,
): void {
  if (!comp.$transition) {
    ;(comp.bm ||= []).push(() => {
      const h = comp.$transition
      if (h) {
        comp.$transition = undefined
        relayTransitionHooks(comp.block, h, false, allowMountHidden)
      }
    })
  }
  comp.$transition = relayed
}

export function applyTransitionHooksImpl(
  block: Block,
  hooks: VaporTransitionHooks,
  owner?: VaporFragment,
  refresh = false,
): VaporTransitionHooks {
  if (hooks.g) {
    hooks.g(block)
    return hooks
  }

  if (block instanceof Comment) {
    if (isTransitionModeEnabled && !refresh && isVaporTransitionHooks(hooks)) {
      releaseDelayedLeave(hooks)
    }
    return hooks
  }

  if (!isVaporTransitionHooks(hooks)) {
    const relayed = hooks as VaporTransitionHooks
    const liveProps = relayed.state && relayed.state.props
    if (liveProps && relayed.props !== liveProps) {
      const delayed = isTransitionModeEnabled ? relayed.delayedLeave : undefined
      hooks = createTransitionHooks(
        relayed.$ttype,
        relayed.$tkey,
        liveProps,
        relayed.state,
        relayed.instance,
        false,
      )
      if (isTransitionModeEnabled) hooks.delayedLeave = delayed
    }
    relayTransitionHooks(block, hooks, refresh)
    return hooks
  }

  const { state, instance } = hooks
  const delayedLeave = isTransitionModeEnabled ? hooks.delayedLeave : undefined
  const props = state.props || hooks.props
  const ownerHooks: VaporTransitionHooks =
    delayedLeave || hooks.props !== props
      ? extend({}, hooks, {
          props,
          persisted: !!props.persisted,
          delayedLeave: undefined,
        })
      : hooks

  let fragments: VaporFragment[] | undefined
  const trackMountHidden =
    isVShowEnabled || (__FEATURE_SUSPENSE__ && isSuspenseEnabled)
  let hasNonSlotFrag =
    trackMountHidden &&
    !!(
      owner &&
      (!(isSlotOutletEnabled || isInteropEnabled) ||
        !isSlotOutletFragment(owner))
    )
  let preservedDelayed: (() => void) | undefined
  let compRoot: ResolvedTransitionBlock | 1 | undefined
  let compRelayed: VaporTransitionHooks | undefined
  let compEntering = false
  let emptyRelayed: VaporTransitionHooks | undefined
  let hasUnresolvedAsync = false

  const baseCtx = owner
    ? withDefaultKey(owner.$keyCtx || ROOT_KEY_CONTEXT, getFragmentKey(owner))
    : ROOT_KEY_CONTEXT
  const startCtx =
    isSlotOutletEnabled || isInteropEnabled
      ? enterSlotKeyContext(
          baseCtx,
          owner,
          hasSlotFallbackBlock && isSlotFallbackBlock(block),
        )
      : baseCtx

  const child = walkTransition(
    block,
    target => {
      const frag = target as VaporFragment
      ;(fragments || (fragments = [])).push(frag)
      if (
        trackMountHidden &&
        (!(isSlotOutletEnabled || isInteropEnabled) ||
          !isSlotOutletFragment(frag))
      ) {
        hasNonSlotFrag = true
      }
      if (
        isTransitionModeEnabled &&
        refresh &&
        frag.$transition &&
        frag.$transition.delayedLeave
      ) {
        preservedDelayed = frag.$transition.delayedLeave
      }
    },
    startCtx,
    false,
    (comp, key, compBlock) => {
      if (isAsyncComponentEnabled && compBlock === false) {
        if (isTransitionModeEnabled) hasUnresolvedAsync = true
        return
      }
      const relayed = createTransitionHooks(
        transitionTypeOf(comp),
        key,
        props,
        state,
        instance,
        false,
      )
      let root: ResolvedTransitionBlock | 1 | undefined
      let entering = !refresh
      if (
        __FEATURE_SUSPENSE__ &&
        isSuspenseEnabled &&
        compBlock === undefined
      ) {
        if (isTransitionModeEnabled) {
          const prev = (comp as TransitionOptions).$transition
          if (refresh && prev && prev.delayedLeave) {
            relayed.delayedLeave = prev.delayedLeave
          }
        }
        attachPendingSetupHook(comp, relayed, !hasNonSlotFrag)
        root = 1
      } else {
        root = relayTransitionHooks(
          compBlock as Block,
          relayed,
          refresh,
          !hasNonSlotFrag,
        )
        if (isTransitionModeEnabled && root) {
          const rootEl = getTransitionElement(root)
          entering =
            !refresh &&
            (!rootEl ||
              !rootEl.parentNode ||
              !comp.isMounted ||
              (isKeepAliveEnabled &&
                !!(comp.shapeFlag! & ShapeFlags.COMPONENT_KEPT_ALIVE)))
        }
      }
      if (root) {
        if (!compRoot) {
          compRoot = root
          if (isTransitionModeEnabled) {
            compRelayed = relayed
            compEntering = entering
          }
        }
        return root
      }
      if (isTransitionModeEnabled) emptyRelayed = relayed
    },
  )

  let fragHooks = ownerHooks
  const isCompRoot = !!(child && child === compRoot)
  if (isTransitionModeEnabled && (isCompRoot || (!child && emptyRelayed))) {
    const relayedTarget = isCompRoot ? compRelayed! : emptyRelayed!
    const claim = child ? compEntering : !refresh
    relayedTarget.delayedLeave =
      (claim ? claimPendingLeave(state) : undefined) ||
      relayedTarget.delayedLeave ||
      delayedLeave
  } else if (child && !isCompRoot) {
    if (refresh && child.$removing) return ownerHooks
    const resolvedHooks = resolveTransitionHooks(child, props, state, instance)
    if (isTransitionModeEnabled) {
      const existingDelayed =
        refresh && child.$transition
          ? child.$transition.delayedLeave
          : undefined
      const pendingLeave =
        !refresh && child instanceof Element && !child.parentNode
          ? claimPendingLeave(state)
          : undefined
      resolvedHooks.delayedLeave =
        pendingLeave || existingDelayed || delayedLeave
    }
    setChildTransitionHooks(child, resolvedHooks)
    if (isVShowEnabled) settleMountShown(child, resolvedHooks, !hasNonSlotFrag)
  } else if (isTransitionModeEnabled && !child) {
    if (!refresh) {
      if (hasUnresolvedAsync) {
        const handoff = claimPendingLeave(state) || delayedLeave
        if (handoff)
          fragHooks = extend({}, ownerHooks, { delayedLeave: handoff })
      } else {
        releaseDelayedLeave(hooks)
      }
    } else if (preservedDelayed) {
      fragHooks = extend({}, ownerHooks, { delayedLeave: preservedDelayed })
    }
  }
  if (fragments) {
    for (let i = 0; i < fragments.length; i++) {
      fragments[i].$transition = fragHooks
    }
  }
  return fragHooks
}

export function setChildTransitionHooks(
  child: ResolvedTransitionBlock,
  hooks: VaporTransitionHooks,
): void {
  child.$transition = hooks
  if (isInteropEnabled && isFragment(child) && child.syncTransitionHooks) {
    child.syncTransitionHooks()
  }
}

export function relayTransitionHooks(
  block: Block,
  hooks: TransitionHooks,
  refresh = false,
  allowMountHidden = true,
): ResolvedTransitionBlock | undefined {
  const relayed = hooks as VaporTransitionHooks
  let existingDelayed: (() => void) | undefined
  const child = walkTransition(
    block,
    target => {
      if (
        isTransitionModeEnabled &&
        refresh &&
        target.$transition &&
        target.$transition.delayedLeave
      ) {
        existingDelayed = target.$transition.delayedLeave
      }
      if (
        __FEATURE_SUSPENSE__ &&
        isSuspenseEnabled &&
        isVaporComponent(target)
      ) {
        attachPendingSetupHook(target, relayed, allowMountHidden)
      } else {
        target.$transition = relayed
      }
    },
    undefined,
    true,
  )
  if (child) {
    if (refresh && child.$removing) return child
    if (
      isTransitionModeEnabled &&
      refresh &&
      child.$transition &&
      child.$transition.delayedLeave
    ) {
      existingDelayed = child.$transition.delayedLeave
    }
    if (relayed.$ttype !== undefined) {
      child.$ttype = relayed.$ttype
      child.$tkey = relayed.$tkey
    }
    setChildTransitionHooks(child, relayed)
    if (isVShowEnabled) settleMountShown(child, relayed, allowMountHidden)
  }
  if (isTransitionModeEnabled && existingDelayed && !relayed.delayedLeave) {
    relayed.delayedLeave = existingDelayed
  }
  return child
}

export function applyTransitionLeaveHooksImpl(
  block: Block,
  enterHooks: VaporTransitionHooks,
  afterLeaveCb: () => void,
  unpaired = false,
  owner?: VaporFragment,
): boolean {
  const leavingBlock = findTransitionBlock(block)
  if (!leavingBlock) return false
  const el = getTransitionElement(leavingBlock)
  if (!el || !el.parentNode) return false

  const { state, instance } = enterHooks
  const props = state.props || enterHooks.props
  const { mode } = props
  const pairedState = unpaired ? undefined : state

  const runningLeave = leavingBlock.$removing
  if (runningLeave && (unpaired || mode === 'out-in')) {
    if (unpaired) {
      const next = state.leavingFrag && state.leavingFrag.pending
      if (!(next && next.render)) return false
    }
    chainAfterLeave(runningLeave, afterLeaveCb, pairedState)
    return true
  }

  const leavingHooks = resolveTransitionHooks(
    leavingBlock,
    props,
    state,
    instance,
  )
  leavingBlock.$transition = leavingHooks

  if (mode === 'out-in') {
    chainAfterLeave(
      leavingHooks,
      () => {
        afterLeaveCb()
        leavingBlock.$transition = undefined
        delete leavingHooks.afterLeave
      },
      pairedState,
    )
  } else if (mode === 'in-out') {
    leavingHooks.delayLeave = (
      leavingEl: ResolvedTransitionBlock & TransitionElement,
      earlyRemove,
      delayedLeave,
    ) => {
      const leavingNodes = getLeavingNodesForType(
        state,
        getTransitionType(leavingBlock),
      )
      const leavingKey = String(leavingBlock.$tkey)
      markLeaving(leavingNodes, leavingEl, leavingBlock.$tkey)
      const delayedLeaveCb = createDelayedLeave(leavingBlock, delayedLeave)
      leavingEl[leaveCbKey] = () => {
        delayedLeaveCb(true)
        earlyRemove()
        leavingEl[leaveCbKey] = undefined
        leavingBlock.$transition = undefined
        if (leavingNodes[leavingKey] === leavingEl) {
          delete leavingNodes[leavingKey]
        }
      }
      if (unpaired) {
        if (!leavingEl[enterCbKey]) releaseDelayedLeave(enterHooks)
        queuePendingLeave(state, delayedLeaveCb)
      } else {
        // KeepAlive defers outgoing removal until after the incoming branch
        // renders; attach directly to the already-rendered incoming root then.
        const target =
          owner!.nodes !== block ? findTransitionBlock(owner!.nodes) : undefined
        ;((target && target.$transition) || owner!.$transition!).delayedLeave =
          delayedLeaveCb
      }
    }
  }
  return true
}

function releaseDelayedLeave(hooks: VaporTransitionHooks): void {
  const delayedLeave = hooks.delayedLeave
  if (delayedLeave) {
    hooks.delayedLeave = undefined
    queuePendingLeave(hooks.state, delayedLeave)
  }
}

export function queuePendingLeave(
  state: VaporTransitionState,
  leave: () => void,
): void {
  const pending = state.pendingLeave
  const next = pending ? () => (pending(), leave()) : leave
  state.pendingLeave = next
  queuePostFlushCb(() => {
    if (state.pendingLeave === next) {
      state.pendingLeave = undefined
      next()
    }
  })
}

export function claimPendingLeave(
  state: VaporTransitionState,
): (() => void) | undefined {
  const leave = state.pendingLeave
  state.pendingLeave = undefined
  return leave
}

function createDelayedLeave(
  block: ResolvedTransitionBlock | undefined,
  leave: (() => void) | undefined,
): (cancelled?: boolean) => void {
  return cancelled => {
    if (!leave) return
    const cb = leave
    const leavingBlock = block!
    leave = block = undefined
    if (!cancelled) {
      cb()
      leavingBlock.$transition = undefined
    }
  }
}

function deferBranchUpdateDuringLeaveImpl(
  frag: DynamicFragment,
  render: BlockFn | undefined,
  key: any,
  noScope: boolean,
  branchKey: any,
  prevKey: any,
  renderArg?: any,
): boolean {
  if (!frag.$transition!.state.isLeaving) {
    if (frag.pending && !(frag.__vf & LEAVING)) frag.pending = undefined
    return false
  }
  const pending = frag.pending
  if (pending) {
    if (key === pending.prevKey && !(frag.__vf & LEAVING)) {
      frag.pending = undefined
    } else {
      pending.render = render
      pending.key = key
      pending.noScope = noScope
      pending.branchKey = branchKey
      pending.renderArg = renderArg
    }
  } else {
    frag.pending = { render, key, noScope, branchKey, renderArg, prevKey }
  }
  return true
}

function awaitLeavingRootImpl(
  fallback: Block,
  slotState: SlotResolutionState,
  cb: () => void,
): boolean {
  const awaitLeave =
    isInteropEnabled && slotState.awaitLeavingRoot
      ? slotState.awaitLeavingRoot
      : slotState.$transition && slotState.$transition.state.awaitLeave
  return !!(
    awaitLeave &&
    walkTransition(fallback, undefined, undefined, false, () => 1) &&
    awaitLeave(cb)
  )
}

function chainAfterLeave(
  hooks: VaporTransitionHooks,
  cb: () => void,
  state?: TransitionState,
): void {
  if (state) state.isLeaving = true
  const prevAfterLeave = hooks.afterLeave
  hooks.afterLeave = () => {
    if (state) state.isLeaving = false
    if (prevAfterLeave) prevAfterLeave()
    cb()
  }
}

function resumeBranch(
  frag: DynamicFragment,
  instance: GenericComponentInstance | null,
  render: () => void,
): void {
  const boundary = frag.ctx.slotBoundary
  callWithErrorHandling(
    () => {
      const prevNotify = setSettlingNotify(boundary && boundary.markDirty)
      try {
        render()
      } finally {
        setSettlingNotify(prevNotify)
      }
      if (boundary) boundary.markDirty()
    },
    instance,
    ErrorCodes.COMPONENT_UPDATE,
  )
}

function removeBranchWithLeaveImpl(
  frag: DynamicFragment,
  transition: VaporTransitionHooks,
  parent: ParentNode,
  render: BlockFn | undefined,
  key: any,
  noScope: boolean,
  branchKey: any,
  renderArg?: any,
): boolean {
  const { state } = transition
  const mode = (state.props || transition.props).mode
  const emptySlotRoot = !render && !!(frag.__vf & SLOT_ROOT)
  if (
    (mode !== 'out-in' && mode !== 'in-out') ||
    transition.persisted ||
    (mode === 'in-out' && !render && !emptySlotRoot) ||
    (mode === 'out-in' && !isValidBlock(frag.nodes))
  ) {
    return false
  }
  const instance = currentInstance
  let enterHooks = transition
  if (mode === 'in-out' && render) {
    enterHooks = frag.$transition = extend({}, transition)
  }
  let own: DynamicFragment['pending']
  let awaitOwn: ((cb: () => void) => boolean) | undefined
  const afterLeave = () => {
    const current = frag.pending === own
    if (current) frag.__vf &= ~LEAVING
    if (state.leavingFrag === frag) state.leavingFrag = undefined
    if (awaitOwn && state.awaitLeave === awaitOwn) {
      state.awaitLeave = undefined
    }
    if (state.isUnmounting) return
    const pending = current ? frag.pending : undefined
    if (pending) frag.nodes = EMPTY_BLOCK
    walkTransition(
      state.root!,
      f => {
        const switched = f as DynamicFragment
        if (
          switched.pending &&
          switched !== frag &&
          !(switched.__vf & LEAVING) &&
          !state.isLeaving
        ) {
          const p = switched.pending
          if (!switched.anchor.parentNode) return
          switched.pending = undefined
          switched.current = p.prevKey
          resumeBranch(switched, switched.renderInstance, () =>
            runWithRenderCtx(switched, () =>
              switched.update(
                p.render,
                p.key,
                p.noScope,
                p.branchKey,
                p.renderArg,
              ),
            ),
          )
        }
      },
      undefined,
      false,
      () => undefined,
    )
    if (pending) {
      frag.pending = undefined
      const liveParent = frag.anchor.parentNode
      if (liveParent) {
        const prevInstance = setCurrentInstance(instance)
        try {
          resumeBranch(frag, instance, () =>
            frag.renderBranch(
              pending.render,
              transition,
              liveParent,
              pending.key,
              pending.noScope,
              true,
              undefined,
              pending.branchKey,
              pending.renderArg,
            ),
          )
        } finally {
          restoreCurrentInstance(prevInstance)
        }
      }
    }
  }
  const unpaired = !render
  if (
    applyTransitionLeaveHooksImpl(
      frag.nodes,
      enterHooks,
      afterLeave,
      unpaired,
      frag,
    ) &&
    mode === 'out-in'
  ) {
    frag.__vf |= LEAVING
    state.leavingFrag = frag
    frag.pending = own = { render, key, noScope, branchKey, renderArg }
    if (unpaired) {
      awaitOwn = cb => {
        if (!(frag.__vf & LEAVING)) return false
        const root = findTransitionBlock(frag.nodes)
        const running =
          root && (root instanceof Element ? root.$removing : root.$transition)
        if (!running) return false
        chainAfterLeave(
          running,
          cb,
          running.instance.vapor ? running.state : undefined,
        )
        return true
      }
      state.awaitLeave = awaitOwn
    }
    remove(frag.nodes, parent)
    if (emptySlotRoot) frag.ctx.slotBoundary!.markDirty()
    return true
  }
  return false
}

export interface KeyContext {
  key: any
  type?: any
  slot?: boolean
  index?: number
}
export const ROOT_KEY_CONTEXT: KeyContext = { key: undefined }
const KEY_CONTEXT_OWNER = DYNAMIC | TELEPORT

export function transitionTypeOf(block: VaporComponentInstance): any {
  return (
    (isAsyncComponentEnabled && (block.type as any).__asyncResolved) ||
    block.type
  )
}

export function enterSlotKeyContext(
  ctx: KeyContext,
  outlet: VaporFragment | undefined,
  fallback: boolean,
): KeyContext {
  if (ctx.type) return ctx
  const name = outlet && outlet.slotName
  if (name === undefined && !fallback) return ctx
  const key = (name === undefined ? '' : '_' + name) + (fallback ? '_fb' : '')
  return { key: ownKey(ctx, key), slot: true }
}

export function ownKey(ctx: KeyContext, key: any): any {
  if (key == null) {
    return ctx.index === undefined ? ctx.key : ctx.key + '.' + ctx.index
  }
  return ctx.slot ? ctx.key + String(key) : key
}

export function withDefaultKey(ctx: KeyContext, key: any): KeyContext {
  return ctx.type || key == null
    ? ctx
    : { key: ownKey(ctx, key), slot: ctx.slot }
}

export function enterFragmentKeyContext(
  frag: VaporFragment,
  ctx: KeyContext,
): KeyContext {
  if (frag.__vf & KEY_CONTEXT_OWNER) frag.$keyCtx = ctx
  return withDefaultKey(ctx, getFragmentKey(frag))
}

export function resolveTransitionBlock(
  block: Block,
  owner?: VaporFragment,
): ResolvedTransitionBlock | undefined {
  return walkTransition(
    block,
    undefined,
    enterSlotKeyContext(
      owner
        ? withDefaultKey(
            owner.$keyCtx || ROOT_KEY_CONTEXT,
            getFragmentKey(owner),
          )
        : ROOT_KEY_CONTEXT,
      owner,
      hasSlotFallbackBlock && isSlotFallbackBlock(block),
    ),
  )
}

export function findTransitionBlock(
  block: Block,
  inComponent = false,
): ResolvedTransitionBlock | undefined {
  return walkTransition(block, undefined, undefined, inComponent)
}

function warnNonElementRoot(): void {
  warn(
    `Component inside <Transition> renders non-element root node ` +
      `that cannot be animated.`,
  )
}

// Unified Transition block walker.
// - `inComponent === false`: walks Transition's direct children (`findNonCommentChild`).
//   When `onComp` is set, delegates component boundaries to `onComp` so hooks
//   are resolved once and relayed down in a single pass.
// - `inComponent === true`: walks inside a component child (`filterSingleRoot`),
//   warning on multi-root / text roots like VDOM's `renderComponentRoot`.
function walkTransition(
  block: Block,
  onTarget?: (target: HookTarget) => void,
  ctx?: KeyContext,
  inComponent = false,
  onComp?: (
    comp: VaporComponentInstance,
    key: any,
    compBlock?: Block | false,
  ) => ResolvedTransitionBlock | 1 | undefined,
): ResolvedTransitionBlock | undefined {
  if (block instanceof Node) {
    if (block instanceof Element) {
      if (ctx) {
        ;(block as ResolvedTransitionBlock).$tkey = ownKey(
          ctx,
          (block as ResolvedTransitionBlock).$key,
        )
      }
      return block
    }
    if (
      __DEV__ &&
      inComponent &&
      onTarget &&
      !(block instanceof Comment) &&
      !isClaimedAnchor(block)
    ) {
      warnNonElementRoot()
    }
    return
  }
  if (isVaporComponent(block)) {
    if (isKeepAliveEnabled && isKeepAlive(block)) {
      return walkTransition(block.block, onTarget, ctx, inComponent, onComp)
    }
    if (isVaporTransition(block.type)) return
    const key = ctx ? ownKey(ctx, block.$key) : block.$key
    if (
      __FEATURE_SUSPENSE__ &&
      isSuspenseEnabled &&
      block.asyncDep &&
      !block.asyncResolved
    ) {
      if (inComponent) {
        if (onTarget) onTarget(block)
      } else if (onComp) {
        return onComp(block, key) as ResolvedTransitionBlock | undefined
      }
      return
    }
    const async = isAsyncComponentEnabled && isAsyncWrapper(block)
    const compBlock = async ? getAsyncWrapperInner(block) : block.block
    if (async && compBlock === undefined) {
      if (isFragment(block.block)) {
        if (onTarget) onTarget(block.block)
        if (ctx) block.block.$keyCtx = withDefaultKey(ctx, block.$key)
      }
      if (onComp) {
        return onComp(block, undefined, false) as
          | ResolvedTransitionBlock
          | undefined
      }
      return
    }
    if (onComp) {
      return onComp(block, key, compBlock) as
        | ResolvedTransitionBlock
        | undefined
    }
    const root = walkTransition(compBlock!, onTarget, undefined, true)
    if (!inComponent && ctx && root) {
      root.$ttype = transitionTypeOf(block)
      root.$tkey = key
    }
    return root
  }
  if (isArray(block)) {
    if (inComponent) {
      let single: Block | undefined
      for (let i = 0; i < block.length; i++) {
        const c = block[i]
        if (c instanceof Comment || (c instanceof Node && isClaimedAnchor(c))) {
          continue
        }
        if (single) {
          if (__DEV__ && onTarget) warnNonElementRoot()
          return
        }
        single = c
      }
      return single
        ? walkTransition(single, onTarget, undefined, true)
        : undefined
    }
    let found: ResolvedTransitionBlock | undefined
    const isSlotted = !!(
      (isSlotOutletEnabled || isInteropEnabled) &&
      ctx &&
      ctx.slot
    )
    const rootKey = isSlotted ? ownKey(ctx!, undefined) : undefined
    for (let i = 0; i < block.length; i++) {
      const c = block[i]
      if (c instanceof Comment) continue
      const child = walkTransition(
        c,
        onTarget,
        isSlotted ? { key: rootKey, slot: true, index: i } : ctx,
        false,
        onComp,
      )
      if (!child) continue
      if (found) {
        if (__DEV__) {
          warn(
            '<transition> can only be used on a single element or component. ' +
              'Use <transition-group> for lists.',
          )
        }
        break
      }
      found = child
    }
    return found
  }
  if (isFragment(block)) {
    if (isInteropEnabled && block.vnode) {
      if (ctx) {
        block.$tkey = ownKey(ctx, block.$key)
        const type = block.getTransitionType!()
        if (type !== undefined) block.$ttype = type
      }
      return block
    }
    if (inComponent && isForFragment(block)) {
      if (__DEV__ && onTarget) warnNonElementRoot()
      const rows = block.nodes[0]
      return isArray(rows) && rows.length === 1
        ? walkTransition(rows[0], onTarget, undefined, true)
        : undefined
    }
    if (onTarget) onTarget(block)
    let contentCtx = ctx && enterFragmentKeyContext(block, ctx)
    if (
      (isSlotOutletEnabled || isInteropEnabled) &&
      contentCtx &&
      isSlotOutletFragment(block)
    ) {
      contentCtx = enterSlotKeyContext(
        contentCtx,
        block,
        hasSlotFallbackBlock && isSlotFallbackBlock(block.nodes),
      )
    }
    return walkTransition(
      block.nodes,
      onTarget,
      contentCtx,
      inComponent,
      onComp,
    )
  }
}

export function isValidTransitionBlock(
  block: Block,
): block is ResolvedTransitionBlock {
  return (
    block instanceof Element ||
    !!(isInteropEnabled && isFragment(block) && block.vnode)
  )
}

export function getTransitionElement(
  block: ResolvedTransitionBlock,
): Element | undefined {
  if (block instanceof Element) return block
  if (isInteropEnabled && isFragment(block) && block.getTransitionElement) {
    return block.getTransitionElement()
  }
}
