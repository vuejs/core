import type {
  DynamicSlotFn,
  RawSlots,
  SlotEntry,
  SlotSourceCell,
} from './componentSlots'

// Slot feature flags and dynamic slot source registry for tree-shaking.
// Pure static-slot apps leave these flags false so SlotFragment, slotFragment.ts,
// SlotSourceCell, and dynamic slot lookup/isolation tree-shake completely.

export let isSlotFragmentEnabled = false

export function enableSlotFragment(): void {
  isSlotFragmentEnabled = true
}

export let isDynamicSlotsEnabled = false
export let isDynamicSlotSourcesEnabled = false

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

export function registerDynamicSlotReaders(
  resolve: NonNullable<typeof resolveDynamicSlotImpl>,
  ownKeys: NonNullable<typeof getDynamicSlotKeysImpl>,
): void {
  isDynamicSlotsEnabled = true
  resolveDynamicSlotImpl = resolve
  getDynamicSlotKeysImpl = ownKeys
}

export function registerDynamicSlots(
  isolate: NonNullable<typeof isolateSlotSourcesImpl>,
  collect: NonNullable<typeof collectSlotSourcesImpl>,
  commit: NonNullable<typeof commitSlotSourcesImpl>,
  resolve: NonNullable<typeof resolveDynamicSlotImpl>,
  ownKeys: NonNullable<typeof getDynamicSlotKeysImpl>,
): void {
  isDynamicSlotsEnabled = isDynamicSlotSourcesEnabled = true
  isolateSlotSourcesImpl = isolate
  collectSlotSourcesImpl = collect
  commitSlotSourcesImpl = commit
  resolveDynamicSlotImpl = resolve
  getDynamicSlotKeysImpl = ownKeys
}
