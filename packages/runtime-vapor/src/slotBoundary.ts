import type { EffectScope } from '@vue/reactivity'
import type { FallthroughOwner } from './component'
import {
  currentRenderContext,
  deriveSlotBoundary,
  withRenderContext,
} from './renderContext'

// Slot roots report validity changes to the outlet that rendered them.
// A forwarded outlet reports its own result, never renders an outer fallback.
export interface SlotBoundaryContext {
  // Re-establishes the owning slot's ambient slot / fragment context around
  // late renders such as fallback bodies, and runs them in the provided effect
  // scope when one is provided.
  run<R>(fn: () => R, scope?: EffectScope): R
  // Notifies the owning slot that the validity of a dynamic branch rendered
  // under this boundary may have changed; routes into the slot resolution
  // state machine (markSlotResolutionDirty).
  markDirty: () => void
  // Whether slot roots under this boundary render detached: the host shows
  // a fallback under a Transition and places the content itself once it
  // takes over (sequenced by the mode), or an enclosing outlet does.
  isHolding: () => boolean
  // The enclosing outlet's part of `isHolding`: that outlet places and
  // sequences this host's content with its own.
  isHeld: () => boolean
  // vdom interop only: see resolveFallthroughOwner
  fallthroughOwner?: FallthroughOwner
}

export function withSlotBoundary<R>(
  boundary: SlotBoundaryContext | null,
  fn: () => R,
): R {
  return withRenderContext(
    deriveSlotBoundary(currentRenderContext, boundary),
    fn,
  )
}
