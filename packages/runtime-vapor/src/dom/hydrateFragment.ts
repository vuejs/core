import {
  type CommentAnchor,
  advanceHydrationNode,
  claimAnchor,
  claimFragmentStart,
  claimUntrackedAnchor,
  cleanupHydrationTail,
  currentHydrationNode,
  currentHydrationParent,
  hydrateBlock,
  hydrateNode,
  isClaimedAnchor,
  isComment,
  isRangeEnd,
  isRecreatedNode,
  locateClaimedEnd,
  locateEndAnchor,
  locateHydrationNode,
  nextLogicalSibling,
  removeFragmentNodes,
  renderOtherBranch,
  replaceComponentUnit,
  runWithoutHydration,
  setCurrentHydrationNode,
  trimHydrationBoundary,
  warnHydrationNodeMismatch,
  withHydratingSlotFallback,
} from './hydration'
import {
  createComment,
  createTextNode,
  parentNode as getParentNode,
  updateLastLocatedLogicalChild,
} from './node'
import {
  type Block,
  type BlockFn,
  EMPTY_BLOCK,
  findBlockBoundary,
  insert,
  isValidBlock,
  isValidSlot,
} from '../block'
import { isVaporComponent } from '../component'
import type { DynamicFragment, SlotFragment } from '../fragment'
import type { SlotBoundaryContext } from '../slotBoundary'
import { recheckSlotResolution } from '../slotFragment'
import { isSlotFragmentEnabled } from '../slotState'
import {
  HYDRATED_ATTACHED,
  SLOT,
  SLOT_RESOLVER,
  SLOT_STATIC,
} from '../fragmentFlags'
import { isArray } from '@vue/shared'

// The SSR range start the slot boundary being hydrated owns.
let currentSlotStart: CommentAnchor | null = null

/**
 * The close marker of that range, for a block rendered inside the boundary.
 */
export function locateSlotEndAnchor(): Node | null {
  return currentSlotStart ? locateEndAnchor(currentSlotStart) : null
}

/** Locates the boundary's SSR range and consumes its opening marker. */
export function withHydratingSlotBoundary<R>(
  fn: () => R,
  open?: CommentAnchor | null,
): R {
  if (open === undefined) {
    locateHydrationNode()
    open = claimFragmentStart()
  }
  const node = currentHydrationNode
  if (open && node && isRangeEnd(node)) open.$fe = node
  const prev = currentSlotStart
  currentSlotStart = open

  try {
    return fn()
  } finally {
    currentSlotStart = prev
    trimHydrationBoundary(open ? locateClaimedEnd(open) : null)
  }
}

/**
 * Insert an anchor at a position resolved during the hydration pass. Untracked
 * anchors hold no SSR logical position, so traversal steps over them.
 */
export function insertUntrackedAnchor(
  parentNode: Node,
  nextNode: Node | null,
  anchor: Node,
): void {
  parentNode.insertBefore(
    anchor,
    nextNode && getParentNode(nextNode) === parentNode ? nextNode : null,
  )
}

/**
 * Resolve `frag.anchor` during hydration:
 * 1. If `frag` owns an SSR range (`<!--[-->…<!--]-->`), adopt its close marker.
 * 2. If `frag` rendered non-empty attached DOM and is not a `SlotFragment`,
 *    leave `frag.anchor` unset — it will be materialized lazily on the first
 *    post-hydration update (zero DOM mutations on clean hydration).
 * 3. Otherwise (empty branch, node-less block, or bare `SlotFragment`), adopt
 *    a matching SSR `<!---->` placeholder or insert a runtime anchor.
 */
export function hydrateDynamicFragmentAnchor(
  frag: DynamicFragment,
  isEmpty = false,
): void {
  const isSlot = !!(frag.__vf & SLOT)
  const open = isSlot ? currentSlotStart : frag.hydrationStart
  if (!isSlot) frag.hydrationStart = undefined
  if (open) {
    const close = locateClaimedEnd(open)
    if (close) {
      frag.anchor = adoptOrCreateAfter(close, frag.anchorLabel)
      return
    }
  }

  if (!isEmpty && hasHydratedNode(frag.nodes)) {
    // Bare SlotFragment (e.g. under Transition with stripped range) needs a
    // live anchor for fallback reconciliation; all other dynamic fragments
    // materialize their anchor lazily on first update.
    if (isSlotFragmentEnabled && frag.__vf & SLOT_RESOLVER) {
      const { parentNode, nextNode } = findBlockBoundary(frag.nodes)
      if (parentNode) {
        frag.anchor = insertNewAnchor(parentNode, nextNode, frag.anchorLabel)
      }
    } else {
      ;(frag as { __vf: number }).__vf |= HYDRATED_ATTACHED
    }
    return
  }

  if (isSlot) {
    const node = currentHydrationNode
    if (
      node &&
      !isComment(node, '') &&
      !isComment(node, 'teleport anchor') &&
      !isRangeEnd(node)
    ) {
      const { parentNode, nextNode } = findBlockBoundary(frag.nodes)
      if (parentNode) {
        frag.anchor = insertNewAnchor(parentNode, nextNode, frag.anchorLabel)
      }
      return
    }
  }

  const anchor = resolveEmptyAnchor(frag.anchorLabel, frag)
  if (anchor) frag.anchor = anchor
}

function hasHydratedNode(block: Block): boolean {
  if (!block) return false
  if (block instanceof Node) return !!block.parentNode
  if (isArray(block)) {
    for (let i = block.length - 1; i >= 0; i--) {
      if (hasHydratedNode(block[i])) return true
    }
    return false
  }
  if (isVaporComponent(block)) {
    return hasHydratedNode(block.pendingBlock || block.block)
  }
  return !!(
    block.__vf & HYDRATED_ATTACHED ||
    (block.anchor && block.anchor.parentNode) ||
    hasHydratedNode(block.nodes)
  )
}

/**
 * Hydrate a `v-once` `v-if` / `v-if-chain` branch without instantiating a
 * throwaway `DynamicFragment`.
 */
export function hydrateOnceIf(
  render: BlockFn | undefined,
  branch: Node | null,
): Block {
  if (branch && isRangeEnd(branch)) {
    return render
      ? renderOtherBranch(() => {
          const block = render()
          insert(block, branch.parentNode!, branch)
          return block
        })
      : [branch]
  }
  const open = branch as CommentAnchor | null
  if (!render) {
    const close = open ? locateClaimedEnd(open) : null
    return [close ? adoptOrCreateAfter(close, 'if') : resolveEmptyAnchor('if')!]
  }
  const block = hydrateBlock(render)
  if (open) {
    const close = locateClaimedEnd(open)!
    trimHydrationBoundary(close)
    advanceHydrationNode(close)
  }
  return block
}

/**
 * Hydrate a reactive `v-if` / `v-if-chain` branch into `frag`.
 */
export function updateHydratingIf(
  frag: DynamicFragment,
  branch: Node | null,
  render: BlockFn | undefined,
  key: any,
  noScope: boolean,
  renderArg?: any,
): void {
  if (branch && isRangeEnd(branch)) {
    frag.anchor = branch
    renderOtherBranch(() => {
      frag.update(render, key, noScope, undefined, renderArg)
      return frag
    })
  } else {
    frag.hydrationStart = branch as CommentAnchor | null
    frag.update(render, key, noScope, undefined, renderArg)
  }
}

function resolveEmptyAnchor(
  label: string | undefined,
  frag?: DynamicFragment,
): Node | null {
  const node = currentHydrationNode
  if (!node) {
    return currentHydrationParent
      ? insertNewAnchor(currentHydrationParent, null, label)
      : null
  }
  if (isComment(node, '')) {
    return adoptOrCreateAfter(node, label)
  }
  const parent = getParentNode(node)
  if (!parent) return null
  if (isComment(node, 'teleport anchor')) {
    claimAnchor(node)
    return insertNewAnchor(parent, node, label)
  }
  if (isRangeEnd(node) || isClaimedAnchor(node)) {
    return insertNewAnchor(parent, node, label)
  }
  // Empty branch against non-empty SSR output: trim the stale SSR unit and
  // insert a claimed (tracked) runtime anchor in its logical slot so sibling
  // indexing stays aligned without relying on $llc.
  const next = nextLogicalSibling(node)
  if (frag) frag.nodes = EMPTY_BLOCK
  if (next) {
    trimHydrationBoundary(next)
  } else {
    cleanupHydrationTail(node)
    setCurrentHydrationNode(null, parent)
  }
  const anchor = claimAnchor(
    __DEV__ ? createComment(label ?? '') : createTextNode(),
  )
  insertUntrackedAnchor(parent, next, anchor)
  updateLastLocatedLogicalChild(parent, node, anchor)
  replaceComponentUnit(node, anchor)
  return anchor
}

function adoptOrCreateAfter(node: Node, label: string | undefined): Node {
  const parent = getParentNode(node)
  if (isClaimedAnchor(node) && parent) {
    return insertNewAnchor(parent, node.nextSibling, label)
  }
  claimAnchor(node)
  if (currentHydrationNode !== node) trimHydrationBoundary(node)
  if (currentHydrationNode === node) advanceHydrationNode(node)
  return node
}

function insertNewAnchor(
  parent: Node,
  next: Node | null,
  label: string | undefined,
): Node {
  const anchor = claimUntrackedAnchor(
    __DEV__ ? createComment(label ?? '') : createTextNode(),
  )
  insertUntrackedAnchor(parent, next, anchor)
  return anchor
}

/**
 * Hydrate a slot outlet (both plain DynamicFragment outlets and SlotFragment
 * outlets). The range marker the server emitted tells us what it rendered:
 * - `<!--[--><!--]-->`: nothing;
 * - `<!--[!-->` (for SlotFragment): the fallback, with none of the content;
 * - anything else: the slot content.
 */
export function hydrateSlotOutlet(
  frag: DynamicFragment,
  render: BlockFn | undefined,
  key: any,
): void {
  locateHydrationNode()
  const isResolver = isSlotFragmentEnabled && !!(frag.__vf & SLOT_RESOLVER)
  const isStatic = !!(frag.__vf & SLOT_STATIC)
  const open = claimFragmentStart(true)
  const close = currentHydrationNode

  if (open && open.data === '[' && close && isRangeEnd(close)) {
    frag.anchor = claimAnchor(close)
    runWithoutHydration(() => {
      if (isSlotFragmentEnabled && isResolver) {
        ;(frag as SlotFragment).updateContent(render, key)
        recheckSlotResolution(frag as SlotFragment)
      } else {
        frag.update(render, key, isStatic)
      }
    })
    for (
      let node = open.nextSibling!;
      node !== close;
      node = node.nextSibling!
    ) {
      if (
        node.nodeType === 1 ||
        (node.nodeType === 3 && (node as Text).data.trim())
      ) {
        warnHydrationNodeMismatch(open, `slot content`)
        break
      }
    }
    advanceHydrationNode(close)
  } else if (isResolver && open && open.data === '[!') {
    const slotFrag = frag as SlotFragment
    const end = (slotFrag.anchor = claimAnchor(locateEndAnchor(open)!))
    hydrateSlotFallbackRange(
      {
        first: open.nextSibling!,
        close: end,
        boundary: slotFrag.boundary,
        getContent: () => slotFrag.getContent(),
      },
      () => {
        slotFrag.updateContent(render, key)
        recheckSlotResolution(slotFrag)
      },
    )
    advanceHydrationNode(end)
  } else if (isResolver) {
    const slotFrag = frag as SlotFragment
    const startNode = open || currentHydrationNode
    const parent = startNode ? startNode.parentElement : null
    withHydratingSlotBoundary(() => {
      slotFrag.updateContent(render, key)
      if (isValidSlot(slotFrag.getContent())) {
        recheckSlotResolution(slotFrag)
        hydrateDynamicFragmentAnchor(slotFrag, !isValidBlock(slotFrag.nodes))
      } else {
        if (startNode && !isRecreatedNode(startNode)) {
          warnHydrationNodeMismatch(startNode, `slot fallback`, parent)
        }
        slotFrag.syncNodes()
        hydrateDynamicFragmentAnchor(slotFrag, true)
        runWithoutHydration(() => recheckSlotResolution(slotFrag))
      }
    }, open)
  } else {
    withHydratingSlotBoundary(() => frag.update(render, key, isStatic), open)
  }
}

// `<!--[!-->`: the server rendered an outlet's fallback, from `first` up to
// `close`, in place of its content.
export interface SlotFallbackRange {
  first: Node
  close: Node
  boundary?: SlotBoundaryContext
  // The VDOM outlet whose fallback was rendered, innermost first.
  depth?: number
  adopt?: (render: BlockFn) => Block
  adopted?: Block
  getContent?: () => Block
}

export function hydrateSlotFallbackRange(
  range: SlotFallbackRange,
  createContent: () => void,
): void {
  const first = range.first
  const last = range.close.previousSibling!
  let before: Node | undefined
  if (first !== range.close) {
    range.adopt = render => {
      range.adopt = undefined
      before = first.previousSibling!
      const stop = nextLogicalSibling(last)!
      return (range.adopted = hydrateNode(first, () =>
        hydrateBlock(render, stop),
      ))
    }
  }
  withHydratingSlotFallback(range, () => {
    createContent()
    if (before && range.getContent) {
      insert(range.getContent(), before.parentNode!, before.nextSibling)
    }
  })
  if (range.boundary && range.adopt) {
    warnHydrationNodeMismatch(first, `slot content`)
    removeFragmentNodes(first.previousSibling!, last.nextSibling!)
  }
}
