import type {
  DynamicSlotFn,
  RawSlots,
  SlotEntry,
  SlotSourceCell,
} from './componentSlots'

// Slot feature flags and dynamic slot source registry for tree-shaking.
// Every <slot> enables the outlet flag. Apps with only stable static slots
// can still tree-shake SlotFragment, SlotSourceCell, and dynamic slot lookup.

export let isSlotOutletEnabled = false

export function enableSlotOutlet(): void {
  isSlotOutletEnabled = true
}

export let isSlotFragmentEnabled = false

export function enableSlotFragment(): void {
  isSlotFragmentEnabled = true
}

export let isDynamicSlotsEnabled = false

export let isolateSlotSourcesImpl:
  | ((rawSlots: RawSlots) => [RawSlots, SlotSourceCell[]] | undefined)
  | undefined

export let collectSlotSourcesImpl:
  | ((cells: SlotSourceCell[]) => void)
  | undefined

export let commitSlotSourcesImpl:
  | ((cells: SlotSourceCell[]) => boolean)
  | undefined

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
  isolate: NonNullable<typeof isolateSlotSourcesImpl>,
  collect: NonNullable<typeof collectSlotSourcesImpl>,
  commit: NonNullable<typeof commitSlotSourcesImpl>,
  resolve: NonNullable<typeof resolveDynamicSlotImpl>,
  ownKeys: NonNullable<typeof getDynamicSlotKeysImpl>,
): void {
  isDynamicSlotsEnabled = true
  isolateSlotSourcesImpl = isolate
  collectSlotSourcesImpl = collect
  commitSlotSourcesImpl = commit
  resolveDynamicSlotImpl = resolve
  getDynamicSlotKeysImpl = ownKeys
}
