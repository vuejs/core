// if vdom interop plugin is not installed, isInteropEnabled will be false
// the interop code path will be tree-shaken out by bundlers
export let isInteropEnabled = false

export function setInteropEnabled(): void {
  isInteropEnabled = true
}

// Set when Vapor code can mount a child/root component (which may be a VDOM
// component). Enables VDOM-in-Vapor mounting and Vapor-slot-in-VDOM paths.
export let isVdomInVaporEnabled = false

// Set when a Vapor template uses `<slot>` (`createSlot`). Enables
// VDOM-slot-in-Vapor (`renderVDOMSlot`).
export let isVaporSlotOutletEnabled = false

// Set when a Vapor template uses `<component :is>` (`createDynamicComponent`).
// Enables mounting raw VNodes (`mountDynamicVNode`).
export let isDynamicComponentEnabled = false

// True whenever any VDOM-backed VaporFragment can be created inside Vapor.
export let isVdomFragmentEnabled = false

export function enableVdomInVapor(): void {
  isVdomInVaporEnabled = isVdomFragmentEnabled = true
}

export function enableVaporSlotOutlet(): void {
  isVaporSlotOutletEnabled = isVdomFragmentEnabled = true
}

export function enableDynamicComponent(): void {
  isDynamicComponentEnabled = isVdomFragmentEnabled = true
}

export const interopKey: unique symbol = Symbol(`interop`)

/**
 * Carries the live VDOM slots ref on the raw-slots object handed to a vapor
 * component mounted from VDOM. Replaces the old overloaded `_` key, which
 * elsewhere means SlotFlags (vdom slots) or VaporSlotStability (slot
 * functions).
 */
export const interopSlotsKey: unique symbol = Symbol(`interopSlots`)
