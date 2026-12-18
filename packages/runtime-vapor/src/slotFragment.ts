import { EffectScope } from '@vue/reactivity'
import { NOOP, extend } from '@vue/shared'
import type { MoveType, SuspenseBoundary } from '@vue/runtime-dom'
import {
  type Block,
  type BlockFn,
  EMPTY_BLOCK,
  type VaporTransitionHooks,
  insert,
  isValidSlot,
  move,
  remove,
} from './block'
import {
  hydrateBlock,
  hydratingSlotFallback,
  isHydrating,
} from './dom/hydration'
import { applyRootScopeIds } from './scopeId'
import { isScopeIdEnabled } from './scopeIdState'
import { type SlotBoundaryContext, withSlotBoundary } from './slotBoundary'
import {
  applyTransitionHooks,
  applyTransitionLeaveHooks,
  awaitLeavingRoot,
  isTransitionEnabled,
  isTransitionModeEnabled,
  isVaporTransitionHooks,
  markSlotFallbackBlock,
  settlingNotify,
} from './transition'
import {
  type FallthroughOwner,
  type VaporComponentInstance,
  applyFallthroughAttrs,
} from './component'
import { type SlotFragment, isInteropFragment } from './fragment'
import { isInteropEnabled } from './vdomInteropState'

// Each outlet exposes its content or its own fallback. Invalid content
// (comments and anchors) stays mounted ahead of the fallback so a root
// v-if or v-for can become valid again. A forwarded outlet reports changes
// in its exposed validity to the enclosing outlet through its boundary.
//
// SlotFragment owns this state directly. The two interop hosts keep it
// alongside the fragment that exposes their nodes.
export interface SlotResolutionState {
  boundary: SlotBoundaryContext
  // Scope the outlet belongs to: `fallbackScope` attaches as a child so
  // disposal and pause/resume cascade automatically.
  ownerScope?: EffectScope
  fallback?: BlockFn
  activeFallback?: Block | null
  fallbackScope?: EffectScope
  // The outlet name or the list of forwarding VDOM outlets changed.
  fallbackDirty?: boolean
  // Only a Vapor slot rendered by VDOM can have multiple fallback providers.
  // Earlier invalid fallbacks stay live and may take over from the active one.
  getFallback?: (depth: number) => BlockFn | undefined
  skippedFallbacks?: Block[]
  // out-in: the fallback leaves on its own first (`leaving`: rechecks wait,
  // roots render held), then the held roots are placed (`placing`); or the
  // fallback waits to enter until the content root's own leave ends
  // (`entering`).
  held?: 'leaving' | 'placing' | 'entering'
  // Only forwarded roots need to compare and report exposed validity.
  lastNodesValid?: boolean
  // A dirty notification arrived during reconciliation or a host update;
  // folded into the recheck that completes that operation.
  pendingRecheck?: boolean
  // Reentrancy guard for one atomic content/fallback reconciliation.
  isReconciling?: boolean
  $transition?: VaporTransitionHooks

  getContent(): Block
  getParentNode(): ParentNode | null
  getAnchor(): Node | null
  // Whether the host is mid content update; rechecks must be deferred until
  // the update's own recheck runs.
  isUpdating?: boolean
  disposed?: boolean
  isContentValid(): boolean
  // Points the host's exposed nodes at the winning branch
  // (activeFallback || content).
  syncNodes(): void
  notifyParent?: (() => void) | null
  // beforeMount hooks, handed every block about to be exposed
  bm?: ((nodes: Block) => void)[]
  // a Transition, whose attrs every exposed block takes (see
  // DynamicFragment.fallthrough)
  fallthrough?: FallthroughOwner
  // An interop host patching vnode content: `cb` follows the leave its
  // content root is running on its own, if any. A vapor root is found
  // through the content block instead.
  awaitLeavingRoot?(cb: () => void): boolean
}

// The outlet places content when it replaces a fallback under Transition
// or TransitionGroup. Only Transition can defer the swap in out-in mode.
export function isHoldingSlotContent(state: SlotResolutionState): boolean {
  return (
    !!state.$transition &&
    (!!state.activeFallback ||
      (isTransitionModeEnabled &&
        (state.held === 'leaving' || state.held === 'entering')))
  )
}

// The host places its content, in the DOM even while invalid, and the
// machine the fallback after it.
export function placeSlotContent(
  state: SlotResolutionState,
  parent: ParentNode,
  anchor: Node | null,
  parentSuspense?: SuspenseBoundary | null,
  moveType?: MoveType,
  parentComponent?: VaporComponentInstance,
): void {
  const content = state.getContent()
  if (moveType === undefined) {
    insert(content, parent, anchor, parentSuspense)
  } else {
    move(content, parent, anchor, moveType, parentComponent, parentSuspense)
  }
  insertActiveSlotFallback(
    state,
    moveType,
    parent,
    anchor,
    parentComponent,
    parentSuspense,
  )
}

function beforeExpose(state: SlotResolutionState, block: Block): void {
  // As in a branch render, a vapor outlet's nodes lead the placement: what
  // resolves a root through them meanwhile finds the block being exposed.
  const outlet = ownerFragment(state)
  if (outlet) outlet.nodes = block
  // a Transition's attrs move to the exposed branch, a fallback's effects
  // living in its own scope; vnode content takes them as props instead
  const owner = isTransitionEnabled && state.fallthrough
  const isFallback = isTransitionEnabled && block === state.activeFallback
  if (owner && (outlet || isFallback)) {
    const scope = isFallback ? state.fallbackScope : outlet!.scope
    state.boundary.run(() => applyFallthroughAttrs(block, owner, scope))
  }
  // ...and so do the root scope ids it passes down
  if (isScopeIdEnabled && isTransitionEnabled && outlet) {
    applyRootScopeIds(block, outlet.rootScopeIds)
  }
  const bm = state.bm
  if (bm) {
    for (let i = 0; i < bm.length; i++) bm[i](block)
  }
}

/**
 * The winning exposed branch for a slot host: the committed fallback while one
 * is active, the resolved content otherwise. Every host's `syncNodes` points
 * its exposed nodes here.
 */
export function resolveExposedSlotNodes(state: SlotResolutionState): Block {
  // a fallback waiting to enter is not in the DOM yet: until then the root
  // leaving ahead of it is what the host exposes
  if (isTransitionModeEnabled && state.held === 'entering') {
    return state.getContent()
  }
  return state.activeFallback || state.getContent()
}

// Entry point for validity-change notifications (boundary.markDirty). During
// reconciliation or a host content update, fold notifications into the
// in-flight operation instead of recursing.
export function markSlotResolutionDirty(state: SlotResolutionState): void {
  if (state.disposed || (state.ownerScope && !state.ownerScope.active)) return
  if (
    state.isUpdating ||
    (isTransitionModeEnabled && state.boundary.markDirty === settlingNotify)
  ) {
    state.pendingRecheck = true
    return
  }
  recheckSlotResolution(state)
}

export function clearSlotFallback(
  state: SlotResolutionState,
  parentNode: ParentNode | null = state.getParentNode(),
): void {
  if (state.fallbackScope) {
    state.fallbackScope.stop()
    state.fallbackScope = undefined
  }
  const fallback = state.activeFallback
  if (fallback) {
    remove(fallback, parentNode || undefined)
    state.activeFallback = null
  }
  if (isInteropEnabled && state.skippedFallbacks)
    state.skippedFallbacks = undefined
}

// The fallback leaves under `hooks`, with `afterLeave` following. False when
// there is nothing to animate: it is gone at once. The caller owns placing
// the content.
export function leaveSlotFallback(
  state: SlotResolutionState,
  hooks: VaporTransitionHooks,
  afterLeave: () => void,
  unpaired?: boolean,
): boolean {
  const fallback = state.activeFallback
  const leaving =
    isTransitionModeEnabled &&
    !!fallback &&
    applyTransitionLeaveHooks(fallback, hooks, afterLeave, unpaired)
  clearSlotFallback(state)
  return leaving
}

// A fallback is placed even while invalid: its anchors have to be live for it
// to update in place. It goes after the content, at the placement's own
// target: the host's anchor may still be on its way when a move places it.
export function insertActiveSlotFallback(
  state: SlotResolutionState,
  moveType: MoveType | undefined,
  parentNode: ParentNode | null,
  anchor: Node | null,
  parentComponent?: VaporComponentInstance,
  parentSuspense?: SuspenseBoundary | null,
): void {
  const fallback = state.activeFallback
  if (isHydrating || !fallback || !parentNode) return
  // waiting to enter: the recheck at the end of the leave places it
  if (isTransitionModeEnabled && state.held === 'entering') return
  // hydration: the fallback adopted from the server is in the DOM already
  // and stays where the server put it. A vdom one keeps its own record of
  // where that is.
  if (hydratingSlotFallback && hydratingSlotFallback.adopted === fallback) {
    if (isInteropEnabled && isInteropFragment(fallback)) {
      fallback.insert!(parentNode, anchor)
    }
    return
  }
  if (moveType === undefined) {
    insert(fallback, parentNode, anchor, parentSuspense)
  } else {
    move(
      fallback,
      parentNode,
      anchor,
      moveType,
      parentComponent,
      parentSuspense,
    )
  }
}

function renderAndCommitSlotFallback(state: SlotResolutionState): void {
  const getFallback = isInteropEnabled && state.getFallback
  const first = getFallback ? getFallback(0) : state.fallback
  if (state.fallbackDirty) state.fallbackDirty = false
  if (!first) {
    if (state.activeFallback) clearSlotFallback(state)
    return
  }

  // Parented to the outlet's owner scope so disposal and pause/resume cascade
  // automatically, while staying isolated from content branch switches.
  const owner = state.ownerScope
  const scope =
    owner && owner.active
      ? owner.run(() => new EffectScope())!
      : new EffectScope(true)
  const boundary = state.boundary
  const body =
    isTransitionEnabled && boundary.isHolding !== boundary.isHeld
      ? extend({}, boundary, { isHolding: boundary.isHeld })
      : boundary
  let block: Block
  let skipped: Block[] | undefined
  try {
    block = renderFallback(first, 0)
    if (getFallback) {
      for (let depth = 1; !isValidSlot(block); depth++) {
        const next = getFallback(depth)
        if (!next) break
        ;(skipped ||= []).push(block)
        block = renderFallback(next, depth)
      }
    }
  } catch (err) {
    scope.stop()
    throw err
  }

  function renderFallback(render: BlockFn, depth: number): Block {
    const range = hydratingSlotFallback
    const adopt =
      range &&
      range.boundary === boundary &&
      (!isInteropEnabled || depth === (range.depth || 0)) &&
      range.adopt
    const run = adopt
      ? () => adopt(render)
      : isHydrating
        ? () => hydrateBlock(render)
        : render
    return boundary.run(() => withSlotBoundary(body, run), scope)
  }

  if (state.activeFallback) clearSlotFallback(state)
  state.activeFallback = block
  state.fallbackScope = scope
  if (skipped) state.skippedFallbacks = skipped
  if (isTransitionEnabled) {
    // before Transition applies its hooks, which can come after a
    // mount-time fallback
    if (block !== EMPTY_BLOCK) markSlotFallbackBlock(block)
    // held by an enclosing outlet: that one places and animates the
    // fallback with its own content
    if (state.boundary.isHeld()) return
    const hooks = state.$transition
    if (hooks) {
      applySlotTransitionHooks(state, block, hooks)
      // out-in: a content root still leaving on its own (it left empty, as
      // vdom's comment child) is what a fallback with a child to animate
      // swaps in for: it enters once that leave ends
      if (
        isTransitionModeEnabled &&
        isVaporTransitionHooks(hooks) &&
        (hooks.state.props || hooks.props).mode === 'out-in' &&
        awaitLeavingRoot(block, state, () => placeAfterLeave(state))
      ) {
        state.held = 'entering'
        return
      }
    }
  }
  exposeSlotFallback(state, block)
}

function exposeSlotFallback(state: SlotResolutionState, block: Block): void {
  beforeExpose(state, block)
  insertActiveSlotFallback(
    state,
    undefined,
    state.getParentNode(),
    state.getAnchor(),
  )
}

// The hooks resolved for the exposed branch become the outlet's, except a
// TransitionGroup's, which apply to every block as they are. A vapor-content
// interop outlet owns no key context: the group keys the branch where it
// collected the outlet (its fallback is vdom, keyed apart there). The other
// outlets key their fallback apart on this path; the group collector does not.
function applySlotTransitionHooks(
  state: SlotResolutionState,
  block: Block,
  hooks: VaporTransitionHooks,
): void {
  const owner = ownerFragment(state)
  if (isInteropEnabled && hooks.g && !owner && !state.awaitLeavingRoot) {
    hooks.g(block)
  } else {
    const applied = applyTransitionHooks(block, hooks, owner)
    if (!hooks.g) state.$transition = applied
  }
}

// A vapor SlotFragment is its own resolution state; an interop outlet keeps
// its state apart from the fragment, so only the former owns a key context.
function ownerFragment(state: SlotResolutionState): SlotFragment | undefined {
  const frag = state as SlotFragment
  return frag.__vf ? frag : undefined
}

// A nearer VDOM fallback became valid, or the active one became invalid
// and there is another outlet beyond it.
function shouldSwitchFallback(state: SlotResolutionState): boolean {
  const skipped = state.skippedFallbacks
  return !!(
    (skipped && skipped.some(isValidSlot)) ||
    (!isValidSlot(state.activeFallback) &&
      state.getFallback!((skipped ? skipped.length : 0) + 1))
  )
}

export function disposeSlotResolution(
  state: SlotResolutionState,
  parentNode?: ParentNode,
): void {
  // The enclosing block owns DOM removal when no parent is passed.
  clearSlotFallback(state, parentNode || null)
  state.pendingRecheck = false
  state.lastNodesValid = undefined
}

// Reconciles which branch the slot exposes after something may have changed:
// the content's validity, a rendered fallback's validity, or (interop hosts
// flag it) the provider chain itself. Ordinary dirty notifications from the
// active fallback's own dynamic children re-render nothing; those children
// update in place.
export function recheckSlotResolution(state: SlotResolutionState): void {
  if (state.isReconciling) {
    state.pendingRecheck = true
    return
  }

  do {
    state.pendingRecheck = false
    state.isReconciling = true
    try {
      recheckSlotResolutionNow(state)
    } finally {
      state.isReconciling = false
    }
  } while (state.pendingRecheck)
}

// Shared Transition mode arbitration when replacing an active fallback (either
// with valid content or with a new fallback after a dynamic slot name change).
// Returns true while an out-in leave is in flight.
function leaveActiveFallbackForTransition(
  state: SlotResolutionState,
  transition: VaporTransitionHooks,
  leaveOnDefault?: boolean,
): boolean {
  // only a mode of the outlet's own sequences the swap: relayed hooks
  // (across a child component or from vdom) only animate the branches
  const mode = isVaporTransitionHooks(transition)
    ? (transition.state.props || transition.props).mode
    : undefined
  // persisted roots are toggled in place; mode only sequences
  // structural swaps, and a persisted leave never reports its end
  if (mode === 'out-in' && state.activeFallback && !transition.persisted) {
    // The content stays live meanwhile (its roots render held), and the
    // recheck at the end of the leave re-derives the branch to expose,
    // as vdom re-renders its child then: the content may have gone
    // invalid again.
    state.held = 'leaving'
    if (
      leaveSlotFallback(
        state,
        transition,
        () => placeAfterLeave(state),
        true,
      ) &&
      state.held === 'leaving'
    ) {
      return true
    }
    if (leaveOnDefault) state.held = undefined
  } else if (mode === 'in-out' || leaveOnDefault) {
    // in-out: fallback leaves once incoming enters; default: leave immediately
    leaveSlotFallback(state, transition, NOOP, mode === 'in-out')
  }
  return false
}

// Valid content takes over from the active fallback. Under a Transition mode
// the two are sequenced like a vdom child swap: out-in lets the fallback
// leave alone and exposes the content after; in-out mounts the content first
// and its enter runs the fallback's delayed leave. True while the out-in
// leave runs: the leaving fallback stays exposed, the recheck at the end of
// the leave exposes the content.
function exposeSlotContent(state: SlotResolutionState): boolean {
  const content = state.getContent()
  // In place unless a Transition holds it: the host sequences the swap and
  // places it, or an enclosing outlet does both with its own content.
  let place = false
  const transition = isTransitionEnabled ? state.$transition : undefined
  if (transition && !isHydrating && !state.boundary.isHeld()) {
    if (
      isTransitionModeEnabled &&
      leaveActiveFallbackForTransition(state, transition)
    ) {
      return true
    }
    // A host of vapor content holds and places it; a host patching vnode
    // content leaves it where it is, under the hooks its vnodes carry.
    if (!state.awaitLeavingRoot) {
      // content first shown after a mount-time fallback has no hooks yet:
      // Transition only reached the fallback when it mounted
      applySlotTransitionHooks(state, content, transition)
      place = true
    }
  }
  beforeExpose(state, content)
  clearSlotFallback(state)
  if (isTransitionModeEnabled) state.held = undefined
  if (place) {
    const parentNode = state.getParentNode()
    if (parentNode) insert(content, parentNode, state.getAnchor())
  }
  return false
}

// the leave a held branch waited on ended: the next recheck places it
function placeAfterLeave(state: SlotResolutionState): void {
  state.held = 'placing'
  markSlotResolutionDirty(state)
}

function recheckSlotResolutionNow(state: SlotResolutionState): void {
  // out-in: the fallback is leaving on its own; its end rechecks, and that
  // recheck places the held content
  let placing = false
  if (isTransitionModeEnabled && state.held) {
    if (state.held === 'leaving') return
    if (state.held === 'entering') {
      // content back meanwhile: it is the child to show once the leave
      // ends, as vdom renders its latest child then
      if (state.isContentValid()) clearSlotFallback(state)
      return
    }
    placing = true
  }
  const prevFallback = state.activeFallback
  const contentValid = state.isContentValid()

  // Content wins over fallback.
  if (contentValid) {
    if ((prevFallback || placing) && exposeSlotContent(state)) return
  } else {
    // the window closed on content that went invalid again
    if (placing) state.held = undefined
    if (
      !prevFallback ||
      state.fallbackDirty ||
      (isInteropEnabled && state.getFallback && shouldSwitchFallback(state))
    ) {
      if (isTransitionEnabled && state.fallbackDirty && prevFallback) {
        const transition = state.$transition
        if (
          transition &&
          !transition.g &&
          !isHydrating &&
          !state.boundary.isHeld()
        ) {
          state.fallbackDirty = false
          if (isTransitionModeEnabled) {
            if (leaveActiveFallbackForTransition(state, transition, true))
              return
          } else {
            // Dispose the old fallback before the replacement runs setup.
            clearSlotFallback(state)
          }
        }
      }
      renderAndCommitSlotFallback(state)
    } else if (placing) {
      // the leave the fallback waited on ended
      exposeSlotFallback(state, prevFallback)
    }
  }

  state.syncNodes()
  if (state.notifyParent) {
    const prev = state.lastNodesValid ?? contentValid
    const valid = state.activeFallback
      ? isValidSlot(state.activeFallback)
      : contentValid
    state.lastNodesValid = valid
    if (prev !== valid) state.notifyParent()
  }
}
