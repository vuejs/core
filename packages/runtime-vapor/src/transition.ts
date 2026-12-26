import type { TransitionHooks } from '@vue/runtime-dom'
import type { Block, BlockFn, VaporTransitionHooks } from './block'
import type { FunctionalVaporComponent, VaporComponent } from './component'
import type { DynamicFragment, VaporFragment } from './fragment'
import type { SlotResolutionState } from './slotFragment'

// Transition hooks registry for tree-shaking.
// Registered by Transition / TransitionGroup when used.
type ApplyTransitionHooksFn = (
  block: Block,
  hooks: VaporTransitionHooks,
  owner?: VaporFragment,
) => VaporTransitionHooks
type ApplyTransitionLeaveHooksFn = (
  block: Block,
  hooks: VaporTransitionHooks,
  afterLeave: () => void,
  unpaired?: boolean,
) => boolean
type DeferBranchUpdateDuringLeaveFn = (
  frag: DynamicFragment,
  render: BlockFn | undefined,
  key: any,
  noScope: boolean,
  branchKey: any,
  prevKey: any,
  renderArg?: any,
) => boolean
type RemoveBranchWithLeaveFn = (
  frag: DynamicFragment,
  transition: VaporTransitionHooks,
  parent: ParentNode,
  render: BlockFn | undefined,
  key: any,
  noScope: boolean,
  branchKey: any,
  renderArg?: any,
) => boolean
type AwaitLeavingRootFn = (
  fallback: Block,
  state: SlotResolutionState,
  cb: () => void,
) => boolean

export let applyTransitionHooks: ApplyTransitionHooksFn
export let applyTransitionLeaveHooks: ApplyTransitionLeaveHooksFn
export let awaitLeavingRoot: AwaitLeavingRootFn
export let deferBranchUpdateDuringLeave: DeferBranchUpdateDuringLeaveFn
export let removeBranchWithLeave: RemoveBranchWithLeaveFn

export let isTransitionEnabled = false
// Set when full VaporTransition (with out-in / in-out mode support) or vdom
// Transition interop registers mode sequencing hooks. Default-mode Transition
// and TransitionGroup-only apps tree-shake out-in / in-out sequencing.
export let isTransitionModeEnabled = false

// Set when VaporTransition is defined, before its first setup turns the hooks
// on: hydration tells it apart from the component it wraps before that.
export let isTransitionDefined = false
export function markTransitionDefined(): void {
  isTransitionDefined = true
}

// Set when full VaporTransition / VaporDefaultTransition / VaporSlot-under-
// Transition registers `applyTransitionHooksImpl`, so relayed-only helpers
// never downgrade it.
let hasFullTransitionHooks = false

export function enableTransition(applyHooks: ApplyTransitionHooksFn): void {
  isTransitionEnabled = hasFullTransitionHooks = true
  applyTransitionHooks = applyHooks
}

export function registerTransitionHooks(
  applyHooks: ApplyTransitionHooksFn,
  applyLeaveHooks: ApplyTransitionLeaveHooksFn,
  deferBranchUpdate: DeferBranchUpdateDuringLeaveFn,
  removeBranch: RemoveBranchWithLeaveFn,
  awaitLeaving: AwaitLeavingRootFn,
): void {
  isTransitionEnabled = isTransitionModeEnabled = hasFullTransitionHooks = true
  applyTransitionHooks = applyHooks
  applyTransitionLeaveHooks = applyLeaveHooks
  deferBranchUpdateDuringLeave = deferBranchUpdate
  removeBranchWithLeave = removeBranch
  awaitLeavingRoot = awaitLeaving
}

export function enableGroupTransition(
  applyHooks: ApplyTransitionHooksFn,
): void {
  isTransitionEnabled = true
  if (!applyTransitionHooks) {
    applyTransitionHooks = applyHooks
  }
}

export function enableRelayedTransition(
  applyHooks: ApplyTransitionHooksFn,
): void {
  isTransitionEnabled = true
  if (!hasFullTransitionHooks) {
    applyTransitionHooks = applyHooks
  }
}

export function setApplyTransitionHooks(
  applyHooks: ApplyTransitionHooksFn,
): void {
  if (!hasFullTransitionHooks) {
    applyTransitionHooks = applyHooks
  }
}

// Hooks owned by VaporTransition (or a vdom Transition wrapping a vapor slot):
// these own transition mode and key resolution. Hooks relayed across a
// component boundary or from a vdom Transition onto a vapor component do not.
export function isVaporTransitionHooks(
  hooks: TransitionHooks | null | undefined,
): hooks is VaporTransitionHooks {
  return !!hooks && (hooks as VaporTransitionHooks).__vapor === true
}

// Blocks committed as a slot fallback: Transition / TransitionGroup keys what
// is under them apart from the content, as vdom keys `_<name>_fb`.
export let hasSlotFallbackBlock = false
let slotFallbackBlocks: WeakSet<object> | undefined
export function markSlotFallbackBlock(block: object): void {
  hasSlotFallbackBlock = true
  ;(slotFallbackBlocks ||= new WeakSet()).add(block)
}
export function isSlotFallbackBlock(block: Block): boolean {
  return !!slotFallbackBlocks && slotFallbackBlocks.has(block)
}

// Outlet notification paused while an out-in resumed branch renders its content.
export let settlingNotify: (() => void) | null = null
export function setSettlingNotify(
  notify: (() => void) | null,
): (() => void) | null {
  const prev = settlingNotify
  settlingNotify = notify
  return prev
}

export const displayName = 'VaporTransition'

export function isVaporTransition(component: VaporComponent): boolean {
  return (component as FunctionalVaporComponent).displayName === displayName
}

export const groupName = 'VaporTransitionGroup'

export function isVaporTransitionGroup(component: VaporComponent): boolean {
  return component.name === groupName
}

export const tagNsKey: unique symbol = Symbol()
export let hasTagNs = false
export function markTagNs(): void {
  hasTagNs = true
}
