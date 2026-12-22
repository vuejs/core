import type { EffectScope } from '@vue/reactivity'

export type InsertionParent = ParentNode & {
  // last located logical child and its logical index (hydration cache).
  // Lives only for the duration of the hydration pass that installed it.
  $llc?: Node | null
  $lli?: number
}
export let insertionParent: InsertionParent | undefined
export let insertionAnchor: Node | null | undefined
// hydration start unit index for appends
export let insertionIndex: number | undefined
// One-shot row scope handed from createFor to its sole component child.
export let pendingRowScope: EffectScope | undefined

export function setPendingRowScope(scope?: EffectScope): void {
  pendingRowScope = scope
}

/**
 * This function is called before a block type that requires insertion
 * (component, slot outlet, if, for) is created.
 *
 * - `anchor` is a Node (or null for a missing located placeholder): insert
 *   before this template `<!>` placeholder during client render; during
 *   hydration the located placeholder unit is the block's hydration target.
 * - `anchor` is a number: append; the value is the hydration start unit index
 *   (the count of preceding logical units), omitted by codegen when 0.
 * - `anchor` absent: append with no preceding units.
 */
export function setInsertionState(
  parent: ParentNode,
  anchor?: Node | null | number,
): void {
  insertionParent = parent
  if (typeof anchor === 'number') {
    insertionAnchor = undefined
    insertionIndex = anchor
  } else {
    insertionAnchor = anchor
    insertionIndex = undefined
  }
}

export function resetInsertionState(): void {
  insertionParent = insertionAnchor = insertionIndex = undefined
}
