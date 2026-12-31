import {
  type GenericComponentInstance,
  type SuspenseBoundary,
  currentInstance,
} from '@vue/runtime-dom'
import { extend } from '@vue/shared'
import type { VaporComponentInstance } from './component'
import type { VaporFragment } from './fragment'
import type { SlotBoundaryContext } from './slotBoundary'

export interface HmrSlot {
  hmrUpdaters?: Map<VaporFragment, () => void>
  hmrFailed?: VaporComponentInstance
}

export interface RenderContext {
  readonly slotOwner: GenericComponentInstance | null
  readonly slotBoundary: SlotBoundaryContext | null
  readonly slotScopeIds: string[] | null
  readonly suspense: SuspenseBoundary | null
  // the Transition rendering this part of its content below an element or in
  // a Teleport: a component created there is not its child
  readonly nested: GenericComponentInstance | null
  /** @internal dev only: the interop vapor slot state currently rendering */
  readonly hmrSlot?: HmrSlot | null
}

// dev only: maps components created directly inside a vdom-rendered vapor slot
// to that slot's state so HMR remounts only the owning slot
export const hmrSlotOwners:
  | WeakMap<GenericComponentInstance, HmrSlot>
  | undefined = __DEV__ ? new WeakMap() : undefined

export let currentRenderContext: RenderContext = {
  slotOwner: null,
  slotBoundary: null,
  slotScopeIds: null,
  suspense: null,
  nested: null,
}

// Publishes no slot owner (see withRenderContext): for a context that keeps
// it, for the reset at a component boundary, and to restore.
export function setRenderContext(ctx: RenderContext): RenderContext {
  const prev = currentRenderContext
  currentRenderContext = ctx
  return prev
}

export function withRenderContext<R>(
  ctx: RenderContext,
  fn: () => R,
  // an effect that makes its instance current itself names it
  instance: GenericComponentInstance | null = currentInstance,
): R {
  // `useId` reads the slot owner off the instance running the content, so
  // entering a context publishes its owner there, and nowhere else does.
  // Unset counts as no owner; a null owner clears one an enclosing frame set.
  const owner = ctx.slotOwner
  const prevOwner = instance && instance.slotOwner
  const syncOwner = instance && (prevOwner || null) !== owner
  if (!syncOwner && ctx === currentRenderContext) return fn()
  const prev = setRenderContext(ctx)
  if (syncOwner) instance.slotOwner = owner
  try {
    return fn()
  } finally {
    currentRenderContext = prev
    if (syncOwner) instance.slotOwner = prevOwner
  }
}

export function deriveRenderContext(
  base: RenderContext,
  slotOwner: GenericComponentInstance | null,
  slotBoundary: SlotBoundaryContext | null,
  slotScopeIds: string[] | null,
  suspense: SuspenseBoundary | null,
  nested: GenericComponentInstance | null = base.nested,
): RenderContext {
  // returns `base` when nothing changes, so unchanged contexts allocate nothing
  return slotOwner === base.slotOwner &&
    slotBoundary === base.slotBoundary &&
    slotScopeIds === base.slotScopeIds &&
    suspense === base.suspense &&
    nested === base.nested
    ? base
    : __DEV__ && base.hmrSlot
      ? {
          slotOwner,
          slotBoundary,
          slotScopeIds,
          suspense,
          nested,
          hmrSlot: base.hmrSlot,
        }
      : { slotOwner, slotBoundary, slotScopeIds, suspense, nested }
}

export function deriveHmrSlot(
  base: RenderContext,
  hmrSlot: HmrSlot | null,
): RenderContext {
  return hmrSlot === base.hmrSlot ? base : extend({}, base, { hmrSlot })
}

export function deriveSlotOwner(
  base: RenderContext,
  slotOwner: GenericComponentInstance | null,
): RenderContext {
  return deriveRenderContext(
    base,
    slotOwner,
    base.slotBoundary,
    base.slotScopeIds,
    base.suspense,
  )
}

export function deriveSlotBoundary(
  base: RenderContext,
  slotBoundary: SlotBoundaryContext | null,
): RenderContext {
  return deriveRenderContext(
    base,
    base.slotOwner,
    slotBoundary,
    base.slotScopeIds,
    base.suspense,
  )
}

export function deriveSlotScopeIds(
  base: RenderContext,
  slotScopeIds: string[] | null,
): RenderContext {
  return deriveRenderContext(
    base,
    base.slotOwner,
    base.slotBoundary,
    slotScopeIds,
    base.suspense,
  )
}

export function deriveSuspense(
  base: RenderContext,
  suspense: SuspenseBoundary | null,
): RenderContext {
  return deriveRenderContext(
    base,
    base.slotOwner,
    base.slotBoundary,
    base.slotScopeIds,
    suspense,
  )
}

export function deriveNested(
  base: RenderContext,
  nested: GenericComponentInstance,
): RenderContext {
  return deriveRenderContext(
    base,
    base.slotOwner,
    base.slotBoundary,
    base.slotScopeIds,
    base.suspense,
    nested,
  )
}
