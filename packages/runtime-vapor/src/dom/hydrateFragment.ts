import {
  type FragmentClaim,
  advanceHydrationNode,
  claimAnchor,
  claimUntrackedAnchor,
  cleanupHydrationTail,
  createFragmentClaim,
  currentHydrationNode,
  hydrateBlock,
  hydrateNode,
  isClaimedAnchor,
  isComment,
  isComponentClose,
  isCurrentComponentClose,
  isInDeferredHydrationBoundary,
  isRangeEnd,
  locateClaimedEnd,
  locateEndAnchor,
  locateHydrationNode,
  nextLogicalSibling,
  removeFragmentNodes,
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
  isFragmentBlock,
  isValidBlock,
  isValidSlot,
} from '../block'
import type { DynamicFragment, SlotFragment } from '../fragment'
import type { SlotBoundaryContext } from '../slotBoundary'
import { recheckSlotResolution } from '../slotFragment'
import { IF, NATIVE_CHILDREN, SLOT } from '../fragmentFlags'

// The SSR range the slot boundary being hydrated owns.
let currentSlotClaim: FragmentClaim | null = null

/**
 * The close marker of that range, for a block rendered inside the boundary.
 * The content may still be under way, so it is walked to from the open marker
 * (once: the walk caches it), never read off the cursor.
 */
export function locateSlotEndAnchor(): Node | null {
  const claim = currentSlotClaim
  return claim && claim.start ? locateEndAnchor(claim.start) : null
}

/** Locates the boundary's SSR range and consumes its opening marker. */
export function withHydratingSlotBoundary<R>(
  fn: () => R,
  // of a caller that located the range itself
  claim?: FragmentClaim,
): R {
  if (!claim) locateHydrationNode((claim = createFragmentClaim()))
  // An empty range: content adopting its close as an anchor moves the cursor
  // past it, so the close cannot be read off the cursor afterwards.
  const node = currentHydrationNode
  if (claim.start && node && isRangeEnd(node)) locateEndAnchor(claim.start)
  const prev = currentSlotClaim
  currentSlotClaim = claim

  try {
    return fn()
  } finally {
    currentSlotClaim = prev
    // trim the range's unclaimed tail
    trimHydrationBoundary(claim.start ? locateClaimedEnd(claim.start) : null)
  }
}

/**
 * Insert an anchor at a position resolved during the hydration pass. Untracked
 * anchors hold no SSR logical position, so traversal steps over them and the
 * insert can happen right away. `nextNode` may already have been trimmed by
 * boundary cleanup, in which case the anchor is appended instead.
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
 * Whether `node` can serve as `frag`'s anchor. Beyond the SSR candidate
 * (`<!---->`), dev builds also accept a runtime anchor this fragment kind
 * already created: those carry the fragment's debug label as their comment
 * data, where prod uses unlabeled text nodes. A range close is never one: it
 * belongs to the list, row or slot whose range it closes.
 */
function isReusableAnchorCandidate(
  node: Node | null,
  frag?: DynamicFragment,
): node is Comment {
  return (
    !!node &&
    (isComment(node, '') ||
      (__DEV__ &&
        frag !== undefined &&
        ((frag.__vf & IF && isComment(node, 'v-if')) ||
          (frag.anchorLabel !== undefined &&
            isComment(node, frag.anchorLabel)))))
  )
}

export function prepareDeferredHydrationAnchor(
  frag: DynamicFragment,
  hasRender: boolean,
): boolean {
  const isRevivingDeferredBranch =
    isInDeferredHydrationBoundary() &&
    hasRender &&
    !(frag.__vf & SLOT) &&
    !isValidBlock(frag.nodes)

  const reusingDeferredAnchor =
    isRevivingDeferredBranch && !!frag.anchor && !!frag.anchor.parentNode

  // Deferred hydration can keep an empty wrapper fragment alive, then resolve
  // it to a real branch before hydration exits. Re-point the cursor at the
  // fragment-owned insertion anchor so the late branch inserts before that
  // anchor instead of consuming trailing hydrated siblings or the enclosing
  // slot boundary.
  if (isRevivingDeferredBranch) {
    const node = currentHydrationNode
    const anchor =
      frag.anchor ||
      (node && isRangeEnd(node) && node === locateSlotEndAnchor() ? node : null)
    if (anchor) {
      setCurrentHydrationNode(claimAnchor(anchor))
    }
  }

  return reusingDeferredAnchor
}

/*
 * ## Anchor resolution protocol
 *
 * SSR output carries no dedicated anchors for dynamic blocks — only fragment
 * markers (`<!--[-->` / `<!--]-->`), empty placeholders (`<!---->`) and
 * teleport markers. Every dynamic fragment must therefore *infer* its anchor
 * from what the server happened to render, or create one of its own.
 * `hydrateDynamicFragmentAnchor` encodes that inference as an ordered rule
 * list; the first rule that recognises the situation places the anchor.
 *
 * 1. `reuseInjectedAnchor` — a native-children fragment finds the anchor
 *    `createPlainElement` seeded for it still under the cursor: adopt it.
 * 2. `reuseOwnClose` — the fragment claimed its own SSR
 *    `<!--[-->…<!--]-->` range (slot outlets, multi-root `v-if` branches,
 *    see `FragmentClaim`): its close marker is the anchor, whatever the
 *    content turned out to be.
 * 3. `anchorEmptyBranch` — the client rendered nothing and owns no range.
 *    Claim a reusable SSR comment at the cursor, insert before a structural
 *    teleport anchor, or trim the unclaimed SSR range the empty branch
 *    leaves behind.
 * 4. `restartFromRuntimeComment` — the block is a bare runtime comment
 *    (an empty branch created earlier in this same pass): reuse it if it is
 *    still in the DOM, otherwise restart from the cursor and trim.
 * 5. `anchorFromBlockBoundary` — fallback: an empty block at the close of a
 *    range it does not own goes in front of that close; otherwise derive
 *    parent/next from the hydrated block itself (dynamic component, async
 *    component, keyed fragment with single-root content, anything whose
 *    range was stripped).
 *
 * Content that ends an element moves the cursor past that element (see
 * `advanceHydrationNode`), onto a node that is not this block's. Rules 1, 3
 * and the range close of rule 5 read the cursor only while it is in the
 * parent of the block's nodes, or while the block has no node.
 *
 * Marker discipline: an adopted SSR node is claimed with `claimAnchor` (it
 * keeps its logical position); a created runtime anchor is claimed with
 * `claimUntrackedAnchor` (it holds no position, traversal skips it).
 */

export function hydrateDynamicFragmentAnchor(
  frag: DynamicFragment,
  isEmpty = false,
): void {
  const { parentNode, nextNode } = findBlockBoundary(frag.nodes)
  // the cursor may have left the block's parent (see the protocol above)
  const canUseCursor =
    !parentNode ||
    (!!currentHydrationNode &&
      getParentNode(currentHydrationNode) === parentNode)
  if (
    (canUseCursor && reuseInjectedAnchor(frag)) ||
    reuseOwnClose(frag) ||
    (isEmpty && canUseCursor && anchorEmptyBranch(frag)) ||
    restartFromRuntimeComment(frag)
  ) {
    return
  }
  anchorFromBlockBoundary(
    frag,
    parentNode,
    nextNode,
    canUseCursor ? currentHydrationNode : null,
  )
}

/** Rule 1: adopt the anchor createPlainElement injected for native children. */
function reuseInjectedAnchor(frag: DynamicFragment): boolean {
  // Native-children fragments get a runtime anchor injected by
  // createPlainElement when SSR rendered no default-slot content. Whenever the
  // cursor still points at that injected anchor — the branch stayed empty, or
  // it revived and hydrated its content ahead of the anchor — adopt it
  // directly instead of creating a second one.
  const node = currentHydrationNode
  if (
    frag.__vf & NATIVE_CHILDREN &&
    node &&
    isClaimedAnchor(node) &&
    getParentNode(node)
  ) {
    reuseAnchor(frag, node)
    return true
  }
  return false
}

/** Rule 2: the fragment owns an SSR range; its close marker is the anchor. */
function reuseOwnClose(frag: DynamicFragment): boolean {
  // a slot's claim lives in the boundary session it hydrates in
  const claim = frag.__vf & SLOT ? currentSlotClaim : frag.hydrationClaim
  const close = claim && claim.start ? locateClaimedEnd(claim.start) : null
  // reuse it once, or create a fresh runtime anchor after it
  if (close) {
    reuseOrCreateAfterAnchor(frag, close)
    return true
  }
  return false
}

/** Rule 3: the client rendered nothing and owns no range. */
function anchorEmptyBranch(frag: DynamicFragment): boolean {
  const flags = frag.__vf
  const node = currentHydrationNode
  if (!node) return false

  // Empty fragments claim a current SSR anchor candidate directly. Later
  // fragments that need the same candidate create a fresh anchor after it.
  if (isReusableAnchorCandidate(node, frag)) {
    reuseOrCreateAfterAnchor(frag, node)
    return true
  }

  const parentNode = getParentNode(node)
  if (!parentNode) return false

  if (!(flags & NATIVE_CHILDREN) && isComment(node, 'teleport anchor')) {
    // Target-side teleport anchors are structural. Empty dynamic
    // fragments insert their own anchor before the target anchor
    // instead of consuming it as mismatched SSR content.
    claimAnchor(node)
    createAnchor(frag, parentNode, node)
    return true
  }

  if (flags & SLOT || isRangeEnd(node)) return false

  // Empty branch against non-empty SSR output has no block node to
  // derive an insertion point from, so use the current hydration range.
  if (flags & NATIVE_CHILDREN) {
    createAnchorAfterTrim(frag, parentNode, null, node, null, parentNode)
    return true
  }

  const anchor = nextLogicalSibling(node)
  if (isReusableAnchorCandidate(anchor, frag) && getParentNode(anchor)) {
    reuseOrCreateAfterAnchor(frag, anchor, true)
  } else {
    createAnchorAfterTrim(frag, parentNode, anchor, node, anchor)
  }
  return true
}

/** Rule 4: the block is a bare runtime comment from earlier in this pass. */
function restartFromRuntimeComment(frag: DynamicFragment): boolean {
  const nodes = frag.nodes
  if (isValidBlock(nodes) || !(nodes instanceof Comment)) {
    return false
  }

  // Reuse an existing SSR comment anchor for empty dynamic-component /
  // async-component / keyed-fragment branches. Without this, hydration can
  // end up creating a detached runtime anchor and lose the parent/sibling
  // position needed for same-hydration branch flips.
  if (isReusableAnchorCandidate(nodes, frag) && getParentNode(nodes)) {
    reuseOrCreateAfterAnchor(frag, nodes, true)
    return true
  }

  // Empty dynamic fragments can also start from a detached runtime comment
  // (for example client null against non-empty SSR content). In that case
  // derive the insertion point from the current hydration cursor rather
  // than from the detached block node, and let boundary cleanup trim the
  // SSR range before the next logical sibling.
  const node = currentHydrationNode
  const parentNode = !getParentNode(nodes) && node && getParentNode(node)
  if (parentNode) {
    const next = nextLogicalSibling(node!)
    createAnchorAfterTrim(frag, parentNode, next, node!, next)
    return true
  }
  return false
}

/** Rule 5: derive the anchor position from the hydrated block itself. */
function anchorFromBlockBoundary(
  frag: DynamicFragment,
  parentNode: Node | null,
  nextNode: Node | null,
  close: Node | null,
): void {
  // Covers: dynamic component, async component, keyed fragment, and any
  // fragment whose SSR range was stripped.
  if (!isValidBlock(frag.nodes) && close && isRangeEnd(close)) {
    // A branch rendering nothing at the close of the range around it, e.g.
    // `<template v-else />` as the whole slot content the server dropped:
    // the close stays that range's anchor, the branch goes before it.
    createAnchor(frag, close.parentNode!, close)
  } else if (
    // a block rendering a component's roots ends at that component's close:
    // the marker is the anchor, instead of one created behind it. Not the
    // close of the component being hydrated: it ends that component, not
    // this block. Taken as the anchor, it goes when an outer block removes
    // this one, and a root after this block that rendered no node goes
    // behind it.
    nextNode &&
    isComponentClose(nextNode) &&
    isFragmentBlock(frag.nodes) &&
    !isCurrentComponentClose(nextNode)
  ) {
    reuseAnchor(frag, nextNode)
  } else {
    createAnchor(frag, parentNode!, nextNode)
  }
}

/** Adopt an existing node as the fragment anchor. */
function reuseAnchor(
  frag: DynamicFragment,
  node: Node,
  resetNodes?: boolean,
): void {
  if (resetNodes) frag.nodes = EMPTY_BLOCK
  frag.anchor = claimAnchor(node)
  // trim the SSR nodes the cursor has not consumed before the anchor
  if (currentHydrationNode !== node) trimHydrationBoundary(node)
  if (currentHydrationNode === node) advanceHydrationNode(node)
}

/** Reuse `node` once, or create a fresh runtime anchor after it. */
function reuseOrCreateAfterAnchor(
  frag: DynamicFragment,
  node: Node,
  resetNodes?: boolean,
): void {
  const parent = getParentNode(node)
  if (isClaimedAnchor(node) && parent) {
    createAnchor(frag, parent, node.nextSibling, resetNodes)
  } else {
    reuseAnchor(frag, node, resetNodes)
  }
}

/** Insert a fresh runtime anchor before `next`. */
function createAnchor(
  frag: DynamicFragment,
  parent: Node,
  next: Node | null,
  resetNodes?: boolean,
): void {
  if (resetNodes) frag.nodes = EMPTY_BLOCK
  insertUntrackedAnchor(parent, next, createRuntimeAnchor(frag))
}

/**
 * Trim unclaimed SSR content from `start` up to `until` (or the rest of
 * `container`), then insert a fresh runtime anchor before `next`. Only arises
 * for empty fragments, so the stale block reference is cleared.
 */
function createAnchorAfterTrim(
  frag: DynamicFragment,
  parent: Node,
  next: Node | null,
  start: Node,
  until: Node | null,
  container?: ParentNode,
): void {
  frag.nodes = EMPTY_BLOCK
  // Advance the cache to the surviving next sibling, or clear it when
  // cleanup reaches the tail.
  const startParent = getParentNode(start)
  if (startParent) {
    updateLastLocatedLogicalChild(startParent, start, until, 1)
  }
  if (!until) {
    cleanupHydrationTail(start, container)
    setCurrentHydrationNode(null)
  }
  const anchor = createRuntimeAnchor(frag)
  insertUntrackedAnchor(parent, next, anchor)
  // the anchor stands where the trimmed server unit of a component was
  replaceComponentUnit(start, anchor)
  if (until) trimHydrationBoundary(until)
}

function createRuntimeAnchor(frag: DynamicFragment): Node {
  return (frag.anchor = claimUntrackedAnchor(
    __DEV__ ? createComment(frag.anchorLabel ?? '') : createTextNode(),
  ))
}

/**
 * The hydrating half of an outlet that renders through a plain
 * DynamicFragment. `<!--[--><!--]-->` is the server rendering nothing, also
 * for content of several empty blocks: hydrated against the close, the first
 * to take it for an anchor would leave the rest outside the range.
 */
export function hydrateSlotContent(
  frag: DynamicFragment,
  render: BlockFn | undefined,
  key: any,
): void {
  const claim = createFragmentClaim()
  locateHydrationNode(claim)
  const open = claim.start
  const close = currentHydrationNode
  const update = () => frag.update(render, key)
  if (open && open.data === '[' && close && isComment(close, ']')) {
    // as on the client, inside the range
    frag.anchor = claimAnchor(close)
    runWithoutHydration(update)
    for (
      let node = open.nextSibling!;
      node !== close;
      node = node.nextSibling!
    ) {
      // more than the anchors and blank text the server leaves out
      if (
        node.nodeType === 1 ||
        (node.nodeType === 3 && (node as Text).data.trim())
      ) {
        warnHydrationNodeMismatch(open, `slot content`)
        break
      }
    }
    advanceHydrationNode(close)
  } else {
    withHydratingSlotBoundary(update, claim)
  }
}

/**
 * The hydrating half of `SlotFragment.updateSlot`. The range the server left
 * says what it rendered, so nothing is tried and taken back:
 * - `<!--[!-->`: the fallback, with none of the content's output;
 * - `<!--[--><!--]-->`: nothing;
 * - anything else: the content.
 */
export function hydrateSlotFragmentContent(
  frag: SlotFragment,
  render: BlockFn,
  key: any,
): void {
  locateHydrationNode()
  const open = currentHydrationNode
  if (
    open &&
    isComment(open, '[') &&
    open.nextSibling &&
    isComment(open.nextSibling, ']')
  ) {
    // as on the client, inside the range
    const close = (frag.anchor = claimAnchor(open.nextSibling))
    runWithoutHydration(() => {
      frag.updateContent(render, key)
      recheckSlotResolution(frag)
    })
    advanceHydrationNode(close)
  } else if (open && isComment(open, '[!')) {
    const close = (frag.anchor = claimAnchor(locateEndAnchor(open)!))
    hydrateSlotFallbackRange(
      {
        first: open.nextSibling!,
        close,
        boundary: frag.boundary,
        getContent: () => frag.getContent(),
      },
      () => {
        frag.updateContent(render, key)
        recheckSlotResolution(frag)
      },
    )
    advanceHydrationNode(close)
  } else {
    // read before the content hydrates: a mismatch there can remove `open`
    const parent = open && open.parentElement
    withHydratingSlotBoundary(() => {
      frag.updateContent(render, key)
      if (isValidSlot(frag.getContent())) {
        recheckSlotResolution(frag)
        hydrateDynamicFragmentAnchor(frag, !isValidBlock(frag.nodes))
      } else {
        // content the client finds empty: there is no fallback to adopt
        if (open) warnHydrationNodeMismatch(open, `slot fallback`, parent)
        frag.syncNodes()
        hydrateDynamicFragmentAnchor(frag, true)
        runWithoutHydration(() => recheckSlotResolution(frag))
      }
    })
  }
}

// `<!--[!-->`: the server rendered an outlet's fallback, from `first` up to
// `close`, in place of its content.
export interface SlotFallbackRange {
  first: Node
  close: Node
  // of that outlet; an interop slot fills it in as it renders, handing
  // `adopt` over as its `adoptFallback`
  boundary?: SlotBoundaryContext
  adopt?: (render: BlockFn) => Block
  // the slot's content, to go ahead of the fallback once that is adopted
  getContent?: () => Block
}

/**
 * The nodes in the range are the fallback's: `createContent` runs the slot
 * content without hydration and places it as on the client. The fallback is
 * adopted from within it, by the slot providing it (see
 * `renderSlotFallbacks`), and never moves.
 */
export function hydrateSlotFallbackRange(
  range: SlotFallbackRange,
  createContent: () => void,
): void {
  const first = range.first
  const last = range.close.previousSibling!
  // what precedes the fallback outlives a mismatch replacing its nodes
  let before: Node | undefined
  // The content is created without hydration, and the fallback rendered from
  // within that: it alone has something to adopt, unless it rendered nothing.
  if (first !== range.close) {
    range.adopt = render => {
      before = first.previousSibling!
      // A mismatch drops what the fallback no longer adopts of its own server
      // nodes, which end at `last`. What the content placed behind them (vdom
      // content in a vapor outlet keeps its anchors there) is not its to drop.
      const stop = nextLogicalSibling(last)!
      return hydrateNode(first, () => hydrateBlock(render, stop))
    }
    if (range.boundary) range.boundary.adoptFallback = range.adopt
  }
  withHydratingSlotFallback(() => {
    createContent()
    // The content was created at the cursor, behind the fallback adopted
    // where the server put it; it goes ahead of it, as on the client, while
    // still out of hydration (inserts are skipped under it). Content the
    // slot has no DOM for (vdom content in a vapor outlet) passes none.
    const getContent = range.getContent
    if (before && getContent) {
      insert(getContent(), before.parentNode!, before.nextSibling)
    }
  })
  const boundary = range.boundary
  if (boundary && boundary.adoptFallback) {
    // the client has content after all: nothing of the fallback is kept
    warnHydrationNodeMismatch(first, `slot content`)
    boundary.adoptFallback = undefined
    removeFragmentNodes(first.previousSibling!, last.nextSibling!)
  }
}
