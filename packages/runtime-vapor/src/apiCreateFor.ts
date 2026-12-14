import {
  type ShallowRef,
  createShallowRef,
  isReactive,
  isReadonly,
  isShallow,
  onScopeDispose,
  setActiveSub,
  setCurrentScope,
  shallowReadArray,
  toReactive,
  toReadonly,
} from '@vue/reactivity'
import {
  EMPTY_ARR,
  NOOP,
  getSequence,
  hasChanged,
  isArray,
  isObject,
  isString,
} from '@vue/shared'
import {
  type Block,
  getBlockFirstNode,
  insert,
  insertFragment,
  insertNode,
  isValidSlot,
  move,
  remove,
  removeFragment,
  removeNode,
  unmountVDOM,
} from './block'
import { MoveType, warn } from '@vue/runtime-dom'
import { currentInstance } from './component'
import type { DynamicSlotMap, VaporSlot } from './componentSlots'
import { RenderEffect, renderEffect } from './renderEffect'
import { inOnce } from './once'
import { VaporVForFlags } from '@vue/shared'
import {
  type CommentAnchor,
  type HydrationCursor,
  advanceHydrationNode,
  claimAnchor,
  claimFragmentStart,
  currentHydrationNode,
  enterHydrationCursor,
  hydrateBlock,
  isComment,
  isHydrating,
  isRangeEnd,
  isRecreatedNode,
  locateClaimedEnd,
  locateEndAnchor,
  replaceHydrationUnit,
  runWithoutHydration,
  setCurrentHydrationNode,
  trimHydrationBoundary,
  warnHydrationNodeMismatch,
} from './dom/hydration'
import {
  ForBlock,
  ForFragment,
  type VaporFragment,
  finishBlockCreation,
  nestedContentContext,
  resolveFragmentAnchor,
} from './fragment'
import {
  insertionAnchor,
  insertionParent,
  resetInsertionState,
} from './insertionState'
import { applyTransitionHooks, isTransitionEnabled } from './transition'
import { currentRenderContext, withRenderContext } from './renderContext'
import { isInteropEnabled } from './vdomInteropState'

type Source = any[] | Record<any, any> | number | Set<any> | Map<any, any>

type ResolvedSource = {
  values: any[]
  needsWrap: boolean
  isReadonlySource: boolean
  keys?: string[]
}

export const createFor = (
  src: () => Source,
  renderItem: (
    item: ShallowRef<any>,
    key: ShallowRef<any>,
    index: ShallowRef<number | undefined>,
  ) => Block,
  getKey?: (item: any, key: any, index?: number) => any,
  flags = 0,
): ForFragment => {
  const _insertionParent = insertionParent
  const _insertionAnchor = insertionAnchor
  let hydrationCursor: HydrationCursor = false
  if (isHydrating) {
    hydrationCursor = enterHydrationCursor()
  } else {
    resetInsertionState()
  }

  let isMounted = false
  let oldBlocks: ForBlock[] = []
  let newBlocks: ForBlock[]
  let newKeys: any[] | undefined
  let parent: ParentNode | undefined | null
  // held by the outlet (a fallback shows under a Transition): rows render
  // detached and the outlet places them, like a DynamicFragment root's branch
  let held = false
  let parentAnchor: Node
  if (!isHydrating) {
    parentAnchor = resolveFragmentAnchor(_insertionAnchor, 'for')
    if (parentAnchor === _insertionAnchor) {
      // adopted the template `<!>` placeholder as the list anchor; it is
      // already in place, so items mount directly in front of it
      parent = parentAnchor.parentNode
    }
  }

  // a slot root reports its validity flips to the enclosing outlet
  const slotBoundary =
    flags & VaporVForFlags.SLOT_ROOT ? currentRenderContext.slotBoundary : null
  const frag = new ForFragment(oldBlocks)
  const instance = currentInstance!
  const isComponent = !!(flags & VaporVForFlags.IS_COMPONENT)
  const canUseFastRemove =
    !!(flags & VaporVForFlags.FAST_REMOVE) && !isComponent
  const isSingleNode = !!(flags & VaporVForFlags.IS_SINGLE_NODE)
  const isFragment = !!(flags & VaporVForFlags.IS_FRAGMENT)
  const wrappedRows = !!(flags & VaporVForFlags.WRAPPED_ROWS)

  const ctx =
    isTransitionEnabled && _insertionParent
      ? nestedContentContext()
      : currentRenderContext

  if (__DEV__ && !instance) {
    warn('createFor() can only be used inside setup()')
  }

  onScopeDispose(() => {
    stopBlockScopes(oldBlocks)
    if (newBlocks && newBlocks !== oldBlocks) {
      stopBlockScopes(newBlocks)
    }
    oldBlocks = []
    newBlocks = []
    newKeys = undefined
  }, true)

  const renderList = () => {
    const source = normalizeSource(src())
    const sourceKeys = source.keys
    const newLength = source.values.length
    const oldLength = oldBlocks.length
    newBlocks = new Array(newLength)
    // Key expressions can depend on item fields, not just list shape. Evaluate
    // them while the render effect is still the active subscriber so those deps
    // can trigger keyed diff, then reuse the same keys below after
    // setActiveSub() clears the active subscriber during patching.
    newKeys = undefined
    if (getKey) {
      if (!sourceKeys && !source.needsWrap) {
        newKeys = getArrayKeys(source.values, newLength, getKey)
      } else {
        newKeys = new Array(newLength)
        for (let i = 0; i < newLength; i++) {
          const value = getItemValue(source, i)
          newKeys[i] = sourceKeys
            ? getKey(value, sourceKeys[i], i)
            : getKey(value, i, undefined)
        }
      }
    }

    const prevSub = setActiveSub()
    const wasMounted = isMounted
    let wasValid: boolean | undefined
    if (wasMounted && slotBoundary) wasValid = isValidSlot(frag)
    if (wasMounted && frag.bu) {
      for (let i = 0; i < frag.bu.length; i++) {
        frag.bu[i](frag.nodes)
      }
    }
    if (!wasMounted) {
      isMounted = true
      if (isHydrating) {
        hydrateList(source, newLength)
      } else {
        mountAll(source, newLength)
      }
    } else {
      parent = parentAnchor!.parentNode
      held = isTransitionEnabled && !!slotBoundary && slotBoundary.isHolding()
      if (!oldLength) {
        // fast path for all new
        mountAll(source, newLength)
      } else if (!newLength) {
        unmountAll(oldLength)
      } else if (!getKey) {
        // unkeyed fast path
        const commonLength = Math.min(newLength, oldLength)
        for (let i = 0; i < commonLength; i++) {
          updateAt((newBlocks[i] = oldBlocks[i]), source, i)
        }
        for (let i = oldLength; i < newLength; i++) {
          mount(source, i, parentAnchor)
        }
        for (let i = newLength; i < oldLength; i++) {
          unmount(oldBlocks[i])
        }
      } else {
        if (__DEV__) {
          const keyToIndexMap: Map<any, number> = new Map()
          for (let i = 0; i < newLength; i++) {
            const key = newKeys![i]
            if (key != null) {
              if (keyToIndexMap.has(key)) {
                warn(
                  `Duplicate keys found during update:`,
                  JSON.stringify(key),
                  `Make sure keys are unique.`,
                )
              }
              keyToIndexMap.set(key, i)
            }
          }
        }

        const commonLength = Math.min(oldLength, newLength)
        let endOffset = 0

        while (endOffset < commonLength) {
          const index = newLength - endOffset - 1
          const key = newKeys![index]
          const existingBlock = oldBlocks[oldLength - endOffset - 1]
          if (existingBlock.key !== key) break
          updateAt(existingBlock, source, index)
          newBlocks[index] = existingBlock
          endOffset++
        }

        const e1 = commonLength - endOffset
        const e2 = oldLength - endOffset
        const e3 = newLength - endOffset

        // new indices needing a mount or a move, ascending (built packed, so a
        // small change in a large list only allocates for the actual churn)
        const queuedIndices: number[] = []
        const oldKeyIndexMap = new Map<any, number>()

        for (let i = 0; i < e1; i++) {
          const currentKey = newKeys![i]
          const oldBlock = oldBlocks[i]
          if (oldBlock.key === currentKey) {
            updateAt((newBlocks[i] = oldBlock), source, i)
          } else {
            queuedIndices.push(i)
            oldKeyIndexMap.set(oldBlock.key, i)
          }
        }

        for (let i = e1; i < e2; i++) {
          oldKeyIndexMap.set(oldBlocks[i].key, i)
        }

        for (let i = e1; i < e3; i++) {
          queuedIndices.push(i)
        }

        let queuedLength = queuedIndices.length
        // `getSequence` input, doubling as the old-position record: the
        // block's old index + 1 (0 stays free as the "skip" marker, and also
        // marks a fresh mount). The bounds filter below zeroes reuses that may
        // not stay put; the apply pass tells move from mount by
        // `newBlocks[index]`, which the reuse pass has already filled in.
        let sources: number[] = EMPTY_ARR as unknown as number[]
        let mountCounter = 0
        let pureInsert = false

        if (oldKeyIndexMap.size === 0) {
          // pure insert: nothing to pair up, so the queued run [e1, e3) is
          // mounts only, the planner below is skipped and `sources` is never
          // read - don't build it
          mountCounter = queuedLength
          pureInsert = true
        } else {
          sources = new Array(queuedLength)
          for (let q = queuedLength - 1; q >= 0; q--) {
            const index = queuedIndices[q]
            const key = newKeys![index]
            const oldIndex = oldKeyIndexMap.get(key)
            if (oldIndex !== undefined) {
              oldKeyIndexMap.delete(key)
              const reusedBlock = (newBlocks[index] = oldBlocks[oldIndex])
              updateAt(reusedBlock, source, index)
              sources[q] = oldIndex + 1
            } else {
              sources[q] = 0
              mountCounter++
            }
          }
        }

        const useFastRemove = mountCounter === newLength

        // Same ordering note as the !newLength path: reset before unmount so
        // the generation bump turns per-item deregisters into no-ops.
        if (useFastRemove && frag.resetListeners) {
          for (const fn of frag.resetListeners) fn()
        }
        if (oldKeyIndexMap.size) {
          for (const leftoverIndex of oldKeyIndexMap.values()) {
            unmount(
              oldBlocks[leftoverIndex],
              !(useFastRemove && canUseFastRemove),
            )
          }
        }
        if (useFastRemove && canUseFastRemove) {
          parent!.textContent = ''
          parent!.appendChild(parentAnchor)
        }

        let sequence: number[] | undefined
        const hasReuse = mountCounter !== queuedLength
        if (hasReuse) {
          sequence = planMoves(queuedIndices, sources, e2, e3)
          // the dense planner expands both arrays in place
          queuedLength = queuedIndices.length
        }
        // reuses exist and none of them moved: every one of them stays put
        const allKept = hasReuse && sequence === undefined

        // apply back-to-front so every block can anchor on the finalized
        // block after it (kept blocks count as finalized: relative order
        // among all unmoved blocks is already correct)
        let sequenceEnd = sequence ? sequence.length - 1 : -1
        // nearest attached node at positions >= scanFrom; positions past it
        // are already scanned, keeping the whole pass O(newLength) even
        // across runs of blocks that render nothing
        let scanFrom = newLength
        let cachedAnchor: Node | undefined
        for (let q = queuedLength - 1; q >= 0; q--) {
          const index = queuedIndices[q]
          let isKept = allKept && sources[q] !== 0
          if (sequenceEnd >= 0 && sequence![sequenceEnd] === q) {
            sequenceEnd--
            // `getSequence` seeds its result with index 0, so it can report
            // a leading entry that was never selected; skip that marker
            isKept = sources[q] !== 0
          }
          // `scanFrom`/`cachedAnchor` stay where they are: the next block
          // that does move rescans the wider range, and each position is
          // still visited at most once.
          if (isKept) continue

          // A block that renders nothing has no first node, so look past it
          // for the next attached one.
          let anchorNode: Node | undefined
          for (let i = index + 1; i < scanFrom; i++) {
            const node = getBlockFirstNode(newBlocks[i].nodes)
            // must be attached to *this* list's parent: a node that is still
            // connected elsewhere (teleport target, suspense pending
            // container, keep-alive storage) would make insertBefore throw
            if (node && node.parentNode === parent) {
              anchorNode = node
              break
            }
          }
          if (anchorNode === undefined) {
            // Landing at the tail: after any rows still leaving, as vdom
            // anchors on the fragment end.
            if (cachedAnchor === undefined) cachedAnchor = parentAnchor
            anchorNode = cachedAnchor
          }
          scanFrom = index + 1
          cachedAnchor = anchorNode

          if (pureInsert) {
            // the whole run shares the anchor just resolved past it, so mount
            // it forward: rows are created in source order, as vdom's
            // "common sequence + mount" branch and every other vapor mount
            // path do
            for (let i = 0; i < queuedLength; i++) {
              mount(source, queuedIndices[i], anchorNode)
            }
            break
          }

          const block = newBlocks[index]
          if (block !== undefined) {
            // relocating an existing row is not a structural enter; held,
            // the outlet places the rows in order once the hold ends
            if (!held) {
              move(block.nodes, parent!, anchorNode, MoveType.REORDER)
            }
          } else {
            mount(source, index, anchorNode)
          }
        }
      }
    }

    oldBlocks = newBlocks
    newKeys = undefined
    frag.nodes = parentAnchor ? [newBlocks, parentAnchor] : [newBlocks]

    if (wasMounted && slotBoundary && isValidSlot(frag) !== wasValid) {
      slotBoundary.markDirty()
    }
    if (wasMounted && frag.u) {
      for (const fn of frag.u) fn(frag.nodes)
    }
    setActiveSub(prevSub)
  }

  const needKey = renderItem.length > 1
  const needIndex = renderItem.length > 2

  // rows added under a pending boundary enter on its reveal
  const suspense = ctx.suspense
  type InsertForBlock = (block: ForBlock, anchor: Node | undefined) => void
  // IS_COMPONENT requires component teardown ordering but does not guarantee
  // that block.nodes is a VaporComponentInstance. Component fallback may
  // produce a plain DOM node, so these blocks still use the generic block path.
  const insertForBlock: InsertForBlock = isSingleNode
    ? (block, anchor) =>
        insertNode(block.nodes as Node, parent!, anchor, suspense)
    : isFragment
      ? (block, anchor) =>
          insertFragment(
            block.nodes as VaporFragment,
            parent!,
            anchor,
            suspense,
          )
      : (block, anchor) => insert(block.nodes, parent!, anchor, suspense)

  type RemoveForBlock = (block: ForBlock) => void
  const removeForBlock: RemoveForBlock = isSingleNode
    ? block => removeNode(block.nodes as Node, parent!)
    : isFragment
      ? block => removeFragment(block.nodes as VaporFragment, parent!)
      : block => remove(block.nodes, parent!)

  const mount = (
    source: ResolvedSource,
    idx: number,
    anchor: Node | undefined,
    key: any = newKeys ? newKeys[idx] : undefined,
  ): ForBlock => {
    const keys = source.keys
    const itemRef = createShallowRef(getItemValue(source, idx))
    // avoid creating refs if the render fn doesn't need it
    const keyRef = needKey
      ? createShallowRef(keys ? keys[idx] : idx)
      : undefined
    const indexRef = needIndex
      ? createShallowRef(keys ? idx : undefined)
      : undefined

    const block = new ForBlock(null!, itemRef, keyRef, indexRef, key)
    const prevScope = setCurrentScope(block)
    let ok = false
    try {
      block.nodes = renderItem(itemRef, keyRef as any, indexRef as any)
      ok = true
    } finally {
      // restore before stopping so scope cleanups never observe the dying
      // scope as current (matches the previous scope.run() ordering)
      setCurrentScope(prevScope)
      if (!ok) block.stop()
    }
    newBlocks[idx] = block

    // apply transition for new nodes
    if (isTransitionEnabled && frag.$transition) {
      const hooks = frag.$transition
      if (hooks.applyGroup) {
        // TransitionGroup resolves the row key from the ForBlock itself
        hooks.applyGroup(block)
      } else {
        applyTransitionHooks(block.nodes, hooks)
      }
    }

    // a fresh item is rendered but not inserted yet
    const bm = frag.bm
    if (bm) {
      for (let i = 0; i < bm.length; i++) bm[i](block.nodes)
    }

    if (parent && !held) {
      insertForBlock(block, anchor)
    }

    return block
  }

  const mountAll = (source: ResolvedSource, newLength: number): void => {
    for (let i = 0; i < newLength; i++) {
      mount(source, i, parentAnchor)
    }
  }

  const updateAt = (
    block: ForBlock,
    source: ResolvedSource,
    idx: number,
  ): void => {
    updateItem(block.itemRef, getItemValue(source, idx))
    if (!needKey) return

    const keys = source.keys
    const keyRef = block.keyRef!
    const key = keys ? keys[idx] : idx
    if (key !== (keyRef as any)._value) keyRef.value = key
    if (needIndex) {
      const indexRef = block.indexRef!
      const index = keys ? idx : undefined
      if (index !== (indexRef as any)._value) indexRef.value = index
    }
  }

  function hydrateList(source: ResolvedSource, newLength: number): void {
    const open = claimFragmentStart()
    if (!open) {
      // Server did not render <!--[--> for this v-for: warn once, replace the
      // server unit with a client anchor, and mount all rows on the client.
      replaceHydrationUnit(
        currentHydrationNode,
        `v-for fragment`,
        (container, next) => {
          parentAnchor = resolveFragmentAnchor(undefined, 'for')
          container.insertBefore(parentAnchor, next)
          parent = container
          mountAll(source, newLength)
          return parentAnchor
        },
      )
      return
    }

    // one owner callback for the list: a closure per row would allocate
    let row = 0
    const mountRow = () => mount(source, row, parentAnchor).nodes

    for (let i = 0; i < newLength; i++) {
      const node = currentHydrationNode
      if (!node || isRangeEnd(node)) {
        // Server rendered fewer rows than client: warn once and mount the
        // remaining rows directly before the close marker.
        if (!isRecreatedNode(node)) {
          warnHydrationNodeMismatch(node, `v-for item`)
        }
        parentAnchor = claimAnchor(node || locateEndAnchor(open)!)
        parent = parentAnchor.parentNode
        runWithoutHydration(() => {
          for (; i < newLength; i++) mount(source, i, parentAnchor)
        })
        advanceHydrationNode(parentAnchor)
        return
      }
      let rowStart: CommentAnchor | null = null
      if (wrappedRows && isComment(node, '[')) {
        rowStart = node
        setCurrentHydrationNode(node.nextSibling)
      }
      row = i
      hydrateBlock(mountRow)
      if (rowStart) {
        const close = locateClaimedEnd(rowStart)!
        trimHydrationBoundary(close)
        setCurrentHydrationNode(close.nextSibling)
      }
    }

    // the close marker of the list's range is the anchor
    parentAnchor = claimAnchor(locateClaimedEnd(open)!)
    // drop what the server rendered past the client's rows
    trimHydrationBoundary(parentAnchor)
    advanceHydrationNode(parentAnchor)
  }

  const unmount = (block: ForBlock, doRemove = true) => {
    if (!isComponent) {
      block.stop()
    }
    if (doRemove) {
      removeForBlock(block)
    } else if (isInteropEnabled) {
      // the parent's content is cleared at once, bypassing block removal
      unmountVDOM(block)
    }
    if (isComponent) {
      // Component item cleanups such as template refs must observe the
      // component after structural removal.
      block.stop()
    }
  }

  const unmountAll = (oldLength: number): void => {
    // Fire reset listeners BEFORE per-item unmount so attached selectors
    // bump their generation counter; the subsequent block.scope.stop()
    // calls then short-circuit their onScopeDispose deregisters instead
    // of doing N individual Map.delete() ops.
    if (frag.resetListeners) {
      for (const fn of frag.resetListeners) fn()
    }
    if (canUseFastRemove && !isInteropEnabled) {
      for (let i = 0; i < oldLength; i++) {
        oldBlocks[i].stop()
      }
    } else {
      for (let i = 0; i < oldLength; i++) {
        unmount(oldBlocks[i], !canUseFastRemove)
      }
    }
    if (canUseFastRemove) {
      parent!.textContent = ''
      parent!.appendChild(parentAnchor)
    }
  }

  if (flags & VaporVForFlags.ONCE) {
    withRenderContext(ctx, renderList)
  } else {
    renderEffect(() => withRenderContext(ctx, renderList))
  }

  finishBlockCreation(
    frag,
    parentAnchor!,
    hydrationCursor,
    _insertionParent,
    _insertionAnchor,
  )

  return frag
}

// a key almost always has one oper (one row): only a second one allocates
// the list
type SelectorOpers = (() => void) | (() => void)[]

function runSelectorOpers(opers: SelectorOpers | undefined): void {
  if (opers !== undefined) {
    if (isArray(opers)) {
      for (const oper of opers) oper()
    } else {
      opers()
    }
  }
}

export interface ForSelector {
  (key: any, oper: () => void): void
  /**
   * Bulk-reset the selector's internal state. Hook into a v-for's fast-reset
   * paths via `forFragment.onReset(selector.reset)` so the lazy per-item
   * `onScopeDispose` teardowns short-circuit instead of doing N individual
   * Map.delete() calls.
   */
  reset(): void
}

/**
 * Builds a key-indexed selector that activates only the opers registered with
 * the key matching the current source value. Compared to letting each item
 * subscribe directly, this keeps re-renders on source change O(2) instead of
 * O(N) (only previous and new active item re-run).
 *
 * Selector cleanup follows the current scope. Per-item teardown is auto-wired
 * via `onScopeDispose` so callers (typically v-for item scopes) don't need
 * explicit deregistration. For bulk-reset hot paths, attach the selector to
 * the v-for via `frag.onReset(selector.reset)` to skip the per-item Map ops.
 */
export function createSelector(source: () => any): ForSelector {
  if (inOnce) {
    const register: ForSelector = (_key, oper) => {
      oper()
    }
    register.reset = NOOP
    return register
  }

  const operMap = new Map<any, SelectorOpers>()
  let activeKey: any
  let activeOpers: SelectorOpers | undefined
  let initialized = false
  // bumped by reset(); register captures the current value and uses it as
  // a stale-check so post-reset deregisters become no-ops
  let generation = 0

  const effect = new RenderEffect(() => {
    const newKey = source()
    if (!initialized) {
      initialized = true
      activeKey = newKey
      return
    }
    if (!hasChanged(newKey, activeKey)) return
    const prevOpers = activeOpers
    activeKey = newKey
    activeOpers = undefined
    const prevSub = setActiveSub()
    try {
      runSelectorOpers(prevOpers)
      runSelectorOpers((activeOpers = operMap.get(activeKey)))
    } finally {
      setActiveSub(prevSub)
    }
  })
  // Run after all other render effects (in particular createFor) in the same
  // component so newly mounted rows have registered into operMap, while still
  // completing in the render phase before post-flush watchers and onUpdated.
  effect.order = Infinity
  effect.run()

  const register: ForSelector = (key, oper) => {
    oper()
    let opers = operMap.get(key)
    if (opers === undefined) {
      opers = oper
    } else if (isArray(opers)) {
      opers.push(oper)
      opers = undefined
    } else {
      opers = [opers, oper]
    }
    if (opers !== undefined) {
      operMap.set(key, opers)
      if (key === activeKey) {
        activeOpers = opers
      }
    }
    const myGen = generation
    onScopeDispose(() => {
      if (myGen !== generation) return // bulk-cleared, skip
      const list = operMap.get(key)
      if (list === undefined) return
      if (list === oper || (isArray(list) && list.length === 1)) {
        operMap.delete(key)
        if (key === activeKey) activeOpers = undefined
      } else if (isArray(list)) {
        const idx = list.indexOf(oper)
        if (idx !== -1) list.splice(idx, 1)
      }
    }, true)
  }
  register.reset = () => {
    operMap.clear()
    activeOpers = undefined
    generation++
  }
  return register
}

/**
 * Decides which reused blocks may stay where they are: the longest increasing
 * subsequence of their old indices is already in relative order, so only the
 * blocks outside it need a DOM move. Returns that subsequence as indices into
 * `sources`, or `undefined` when no reused block has to move at all.
 *
 * Two planners, picked by how dense the change is across the range it touches:
 *
 * - dense (the queued indices cover at least half of the range they span):
 *   pull the in-place matches in that range into the plan too and run an
 *   unbounded LIS, which is move-count minimal like vdom's. The range is at
 *   most `2 * queuedIndices.length` wide here, so this stays O(queued).
 * - sparse (a couple of rows moved across an otherwise untouched list, e.g. a
 *   far swap): keep the in-place matches pinned, which costs nothing but
 *   bounds each segment's LIS by its stationary neighbours. Not minimal in
 *   general, but it never walks the untouched majority.
 *
 * Both arrays are expanded in place on the dense path.
 */
function planMoves(
  queuedIndices: number[],
  sources: number[],
  e2: number,
  e3: number,
): number[] | undefined {
  let queuedLength = queuedIndices.length
  // The dense range runs from the first queued index to the start of the
  // synchronized suffix: an in-place match on either side of a queued block
  // still constrains where it may land, so the plan has to cover them all,
  // not just the ones between the first and last queued index.
  const firstIndex = queuedIndices[0]
  const denseLength = e3 - firstIndex
  const isDense = queuedLength * 2 >= denseLength

  // if the eligible old positions already ascend, they are all in relative
  // order and every one of them stays put - no LIS needed
  let moved = false
  let maxSource = 0

  if (isDense) {
    // Expand in place, back to front so the tail writes never clobber entries
    // still to be read. Every position in the range that is not queued is a
    // same-index in-place match, so it needs no lookup.
    let read = queuedLength - 1
    queuedIndices.length = sources.length = denseLength
    for (
      let write = denseLength - 1, index = e3 - 1;
      write >= 0;
      write--, index--
    ) {
      if (read >= 0 && queuedIndices[read] === index) {
        sources[write] = sources[read--]
      } else {
        sources[write] = index + 1
      }
      queuedIndices[write] = index
    }
    queuedLength = denseLength

    // no bounds: every reuse competes for the LIS
    for (let q = 0; q < queuedLength; q++) {
      const value = sources[q]
      if (value !== 0) {
        if (value < maxSource) moved = true
        else maxSource = value
      }
    }
  } else {
    // in-place matches partition the queued indices into segments of
    // consecutive positions, and bound each segment's eligible old indices.
    // Because those bounds never overlap between segments, one whole-array
    // LIS still yields the same answer as running it per segment.
    let seg = 0
    while (seg < queuedLength) {
      let segEnd = seg
      while (
        segEnd + 1 < queuedLength &&
        queuedIndices[segEnd + 1] === queuedIndices[segEnd] + 1
      ) {
        segEnd++
      }
      // prefix stationaries sit at their own index in both lists; the first
      // suffix stationary (index e3) sits at old index e2. With no bounding
      // stationary the bounds are -1 / e2 == oldLength.
      const lowerBound = queuedIndices[seg] - 1
      const nextIndex = queuedIndices[segEnd] + 1
      const upperBound = nextIndex < e3 ? nextIndex : e2
      for (let q = seg; q <= segEnd; q++) {
        const value = sources[q]
        // a mount has value 0, i.e. an old index of -1, which the lower
        // bound (>= -1) already rejects
        const oldIndex = value - 1
        if (oldIndex <= lowerBound || oldIndex >= upperBound) {
          sources[q] = 0
        } else {
          if (value < maxSource) moved = true
          else maxSource = value
        }
      }
      seg = segEnd + 1
    }
  }

  // `moved` can only be set by the second non-zero value onwards, so it
  // already implies there is something to keep
  return moved ? getSequence(sources) : undefined
}

function stopBlockScopes(blocks: ForBlock[]): void {
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i]
    if (block) block.stop()
  }
}

function isSameMapKey(a: unknown, b: unknown): boolean {
  return Object.is(a, b) || (a === 0 && b === 0)
}

export function createForSlots(
  rawSource: () => Source,
  renderSlot: (
    item: ShallowRef,
    key?: ShallowRef,
    index?: ShallowRef,
  ) => VaporSlot,
  getName: (item: any, key: any, index?: number) => unknown,
  getKey?: (item: any, key: any, index?: number) => unknown,
): () => DynamicSlotMap {
  type SlotRecord = {
    fn: VaporSlot
    key: unknown
    position: number
    itemRef: ShallowRef
    keyRef?: ShallowRef
    indexRef?: ShallowRef
  }

  let slots: Map<string, SlotRecord> | undefined
  const arity = renderSlot.length
  return () => {
    const source = normalizeSource(rawSource())
    const keys = source.keys
    const next = new Map<string, SlotRecord>()
    let unchanged = slots && source.values.length === slots.size
    for (let i = 0; i < source.values.length; i++) {
      const item = getItemValue(source, i)
      const itemKey = keys ? keys[i] : i
      const index = keys ? i : undefined
      const name = String(getName(item, itemKey, index))
      const key = getKey && getKey(item, itemKey, index)
      let slot = slots && slots.get(name)
      if (slot && isSameMapKey(slot.key, key)) {
        // Slot bodies read the refs directly. Only the order matters to
        // consumers enumerating $slots when the name and key are unchanged.
        if (slot.position !== i) unchanged = false
        slot.position = i
        slot.itemRef.value = item
        if (slot.keyRef) slot.keyRef.value = itemKey
        if (slot.indexRef) slot.indexRef.value = index
      } else {
        unchanged = false
        const itemRef = createShallowRef(item)
        const keyRef = arity > 1 ? createShallowRef(itemKey) : undefined
        const indexRef = arity > 2 ? createShallowRef(index) : undefined
        slot = {
          fn: renderSlot(itemRef, keyRef, indexRef),
          key,
          position: i,
          itemRef,
          keyRef,
          indexRef,
        }
      }
      // As in VDOM, the last declaration of a name wins.
      next.set(name, slot)
    }
    return unchanged ? slots! : (slots = next)
  }
}

function normalizeSource(source: any): ResolvedSource {
  let values = source
  let needsWrap = false
  let isReadonlySource = false
  let keys
  if (isArray(source)) {
    if (isReactive(source)) {
      needsWrap = !isShallow(source)
      values = shallowReadArray(source)
      isReadonlySource = isReadonly(source)
    }
  } else if (isString(source)) {
    values = source.split('')
  } else if (typeof source === 'number') {
    if (!Number.isInteger(source) || source < 0) {
      if (__DEV__) {
        warn(
          `The v-for range expects a positive integer value but got ${source}.`,
        )
      }
      values = []
    } else {
      values = new Array(source)
      for (let i = 0; i < source; i++) values[i] = i + 1
    }
  } else if (isObject(source)) {
    if (source[Symbol.iterator as any]) {
      values = Array.from(source as Iterable<any>)
    } else {
      keys = Object.keys(source)
      values = new Array(keys.length)
      for (let i = 0, l = keys.length; i < l; i++) {
        values[i] = source[keys[i]]
      }
    }
  } else {
    values = []
  }
  return {
    values,
    needsWrap,
    isReadonlySource,
    keys,
  }
}

function getArrayKeys(
  values: any[],
  length: number,
  getKey: (item: any, key: number, index?: number) => any,
): any[] {
  const keys = new Array(length)
  for (let i = 0; i < length; i++) {
    keys[i] = getKey(values[i], i, undefined)
  }
  return keys
}

function updateItem(itemRef: ShallowRef, value: any): void {
  if (value !== (itemRef as any)._value) itemRef.value = value
}

function getItemValue(source: ResolvedSource, idx: number): any {
  const value = source.values[idx]
  if (!source.needsWrap) return value
  return source.isReadonlySource
    ? toReadonly(toReactive(value))
    : toReactive(value)
}

// runtime helper for rest element destructure
export function getRestElement(val: any, keys: string[]): any {
  const res: any = {}
  for (const key of Object.keys(val)) {
    if (!keys.includes(key)) res[key] = val[key]
  }
  return res
}

export function getDefaultValue(val: any, getDefaultVal: () => any): any {
  return val === undefined ? getDefaultVal() : val
}
