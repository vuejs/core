import type { DynamicSlotFn, RawSlots, SlotEntry } from './componentSlots'

// Slot feature flags and dynamic slot source registry for tree-shaking.
// Pure static-slot apps leave these flags false so SlotFragment, slotFragment.ts,
// and dynamic slot lookup/freeze tree-shake completely.

export let isSlotFragmentEnabled = false

export function enableSlotFragment(): void {
  isSlotFragmentEnabled = true
}

export let isDynamicSlotsEnabled = false

export let freezeRawSlotsImpl: ((rawSlots: RawSlots) => RawSlots) | undefined

export let resolveDynamicSlotImpl:
  | ((
      target: RawSlots,
      key: string,
      resolveDynamicSource?: (
        source: DynamicSlotFn,
        index: number,
      ) => ReturnType<DynamicSlotFn>,
    ) => SlotEntry | undefined)
  | undefined

export let getDynamicSlotKeysImpl: ((target: RawSlots) => string[]) | undefined

export function registerDynamicSlots(
  freeze: NonNullable<typeof freezeRawSlotsImpl>,
  resolve: NonNullable<typeof resolveDynamicSlotImpl>,
  ownKeys: NonNullable<typeof getDynamicSlotKeysImpl>,
): void {
  isDynamicSlotsEnabled = true
  freezeRawSlotsImpl = freeze
  resolveDynamicSlotImpl = resolve
  getDynamicSlotKeysImpl = ownKeys
}
