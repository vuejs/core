export const FRAGMENT: number = 1
export const DYNAMIC: number = 1 << 1
export const SLOT: number = 1 << 2
export const FOR: number = 1 << 3
export const FOR_ITEM: number = 1 << 4
export const TELEPORT: number = 1 << 5
export const VDOM: number = 1 << 6
export const SLOT_OUTLET: number = 1 << 7

/**
 * Set only by the SlotFragment class: the fragment runs the slot resolution
 * state machine (SlotResolutionState). Fast-path outlet fragments carry SLOT
 * but not this bit.
 */
export const SLOT_RESOLVER: number = 1 << 8

/**
 * A DynamicFragment created as a slot root under a slot boundary: `update()`
 * asks the boundary whether to render its branch held (see `isHolding`).
 */
export const SLOT_ROOT: number = 1 << 9

/**
 * A slot outlet at a root position of a Transition's content: vdom flattens
 * its fragment into the Transition's child, so the effective-root chain
 * passes through it.
 */
export const SLOT_FLATTENED: number = 1 << 10

/**
 * A slot outlet whose slot is resolved once: it renders at creation and never
 * updates, so it creates no anchor of its own.
 */
export const SLOT_STATIC: number = 1 << 11

/**
 * Set during hydration on a non-empty fragment whose branch adopted attached
 * DOM with a lazy anchor, so enclosing fragments confirm attachment in O(1)
 * without recursively descending to leaf nodes.
 */
export const HYDRATED_ATTACHED: number = 1 << 12
export const KEYED: number = 1 << 13
export const EVER_UPDATED: number = 1 << 14
export const LEAVING: number = 1 << 15
export const WAS_VALID: number = 1 << 16
export const UNCACHED: number = 1 << 17

/**
 * A client-rendered `v-if`. It adopts a template placeholder as its anchor.
 * Otherwise it creates one after its first render, unless the branch rendered
 * a single node: then the anchor waits for the first update or move.
 */
export const LAZY_ANCHOR: number = 1 << 18

// Subtype bits only — the DynamicFragment constructor adds DYNAMIC itself.
export const SLOT_FRAGMENT: number = SLOT | SLOT_OUTLET
