import {
  type ErrorCodes,
  type GenericComponentInstance,
  MismatchTypes,
  callWithErrorHandlingOnce,
  collectHydrationElements,
  isMismatchAllowed,
  isHydratingEnabled as isVdomHydratingEnabled,
  logMismatchError,
  warn,
} from '@vue/runtime-dom'
import {
  type Namespace,
  Namespaces,
  isArray,
  isHydrationRangeStart,
  isVaporBranchStart,
} from '@vue/shared'
import {
  insertionAnchor,
  insertionIndex,
  insertionParent,
  resetInsertionState,
  setInsertionState,
} from '../insertionState'
import {
  _child,
  _next,
  createComment,
  createElement,
  createTextNode,
  locateChildByLogicalIndex,
  parentNode,
  parseTemplate,
  releaseLocatorCache,
  setLastLocatedLogicalChild,
  updateLastLocatedLogicalChild,
} from './node'
import { currentRenderContext } from '../renderContext'
import { setElementScopeIdsDeep } from './scopeIdStamp'
import { type Block, type BlockFn, insert, remove } from '../block'
import { getRootElement } from '../component'
import type { DynamicFragment } from '../fragment'
import { isHydrating, setHydrating } from './hydrationState'

const START_TAG_RE = /^<([^\s/>]+)/

export let isHydratingEnabled = false

export function setIsHydratingEnabled(value: boolean): void {
  isHydratingEnabled = value
}

export let currentHydrationNode: Node | null = null

export { isHydrating }
function setIsHydrating(value: boolean) {
  if (!isHydratingEnabled && !isVdomHydratingEnabled) {
    return false
  }
  return setHydrating(value)
}

let deferredHydrationBoundaryDepth = 0

export function isInDeferredHydrationBoundary(): boolean {
  return deferredHydrationBoundaryDepth > 0
}

export function withDeferredHydrationBoundary<T>(fn: () => T): T {
  deferredHydrationBoundaryDepth++
  try {
    return fn()
  } finally {
    deferredHydrationBoundaryDepth--
  }
}

export function runWithoutHydration(fn: () => any): any {
  const prev = setIsHydrating(false)
  try {
    return fn()
  } finally {
    setIsHydrating(prev)
  }
}

// The server rendered a slot's fallback (`<!--[!-->`): the nodes under the
// cursor are the fallback's, so the slot content runs without hydration and
// the fallback is adopted from within it. Set for that window: the slot that
// shows the fallback finds it in the DOM already and leaves it in place.
export let isHydratingSlotFallback = false

export function withHydratingSlotFallback(fn: () => void): void {
  const prev = isHydratingSlotFallback
  isHydratingSlotFallback = true
  try {
    runWithoutHydration(fn)
  } finally {
    isHydratingSlotFallback = prev
  }
}

let isOptimized = false

let hydrationDepth = 0
// dev-only: cursors handed out but not yet handed back, checked when the
// outermost hydration pass finishes. A leaked cursor means some enclosing
// scope never had its resume point restored, which shows up far away as a
// drifted cursor.
let liveCursors = 0
let afterHydration: (() => void)[] | undefined

/**
 * Runs `cb` once the outermost hydration pass has ended, or now outside one.
 */
export function queueAfterHydration(cb: () => void): void {
  if (hydrationDepth) {
    ;(afterHydration || (afterHydration = [])).push(cb)
  } else {
    cb()
  }
}

function performHydration<T>(
  fn: () => T,
  setup: () => void,
  cleanup: () => void,
): T {
  if (!isOptimized) {
    adoptTemplate = adoptTemplateImpl
    locateHydrationNode = locateHydrationNodeImpl
    parseAdoptTarget = parseAdoptTargetImpl
    // optimize anchor cache lookup
    ;(Comment.prototype as any).$fe = undefined
    ;(Comment.prototype as any).$cc = undefined
    ;(Node.prototype as any).$llc = undefined
    ;(Node.prototype as any).$lli = undefined
    ;(Node.prototype as any).$vha = 0
    ;(Node.prototype as any).$rcn = undefined

    isOptimized = true
  }
  const prev = setIsHydrating(true)
  const prevHydrationNode = currentHydrationNode
  currentHydrationNode = null
  hydrationDepth++
  try {
    setup()
    return fn()
  } finally {
    cleanup()
    currentHydrationNode = prevHydrationNode
    setIsHydrating(prev)
    // `isHydrating` is no pass boundary: nested passes and
    // `runWithoutHydration` flip it mid-walk. Only the outermost exit ends
    // the walk the locator cache belongs to.
    if (--hydrationDepth === 0) {
      currentMismatch = null
      releaseLocatorCache()
      const cbs = afterHydration
      if (cbs) {
        afterHydration = undefined
        for (let i = 0; i < cbs.length; i++) cbs[i]()
      }
      if (__DEV__) {
        if (liveCursors > 0) {
          warn(
            `${liveCursors} hydration cursor(s) were never exited. The ` +
              `enclosing scope's resume point is lost, so the cursor will ` +
              `drift. This is likely a Vue internal bug.`,
          )
        }
        liveCursors = 0
      }
    }
  }
}

export function withHydration(container: ParentNode, fn: () => void): void {
  const setup = () => setInsertionState(container)
  const cleanup = () => resetInsertionState()
  return performHydration(fn, setup, cleanup)
}

export function hydrateNode<T>(
  node: Node,
  fn: () => T,
  boundary?: Node | null,
): T {
  const boundaryFlags = boundary ? (boundary as Anchor).$vha : undefined
  const setup = () => {
    blockDepth++
    // Deferred interop hydration must see its own boundary while recovering.
    if (boundary) claimAnchor(boundary)
    setCurrentHydrationNode(node)
  }
  const cleanup = () => {
    blockDepth--
    if (boundary) (boundary as Anchor).$vha = boundaryFlags
  }
  return performHydration(fn, setup, cleanup)
}

/**
 * Per-template parse of what a template string expects to adopt, so hot
 * per-instance adoption compares integers and identities instead of
 * re-scanning the string. `template()` computes this once per template
 * factory and passes it back in on every adoption.
 */
export interface AdoptTarget {
  /** expected nodeType: 1 element, 3 text, 8 comment */
  type: number
  /** lowercase tag name for elements, null when not applicable */
  tag: string | null
  /** uppercase tag name — matches `tagName` for HTML elements directly */
  tagUpper: string | null
  /** the placeholder of a dynamic text (`' '`, or `''` for text the compiler
   * materializes): the server may have omitted the node */
  blank: boolean
  /** the tag as written of a bare `<tag/>` (createPlainElement,
   * TransitionGroup): on a mismatch it is created directly, not parsed under
   * a namespace wrapper; null otherwise */
  bare: string | null
}

export let adoptTemplate: (
  node: Node,
  template: string,
  ns?: Namespace,
  nested?: boolean,
  target?: AdoptTarget,
) => Node | null
export let locateHydrationNode: (
  claim?: FragmentClaim,
  isBlankText?: boolean,
) => void
export let parseAdoptTarget: (
  template: string,
  isStatic?: boolean,
) => AdoptTarget

const enum AnchorFlags {
  // A node claimed as a fragment's insertion anchor. Mismatch recovery and
  // boundary cleanup must keep it in place instead of trimming it as
  // unclaimed server content. Says nothing about where the node came from:
  // most are adopted from server output, but a few are created by the client
  // to stand in at a position the server left empty (the native-children seed
  // in `component.ts`, teleport target anchors), and those still count as
  // server positions for traversal.
  ANCHOR = 1,
  // The node occupies no SSR logical position, so every traversal primitive
  // steps over it. This — not being client-created — is what lets an anchor be
  // inserted the moment it is resolved instead of after the hydration pass.
  // Alone, it marks client content rendered behind a mismatch-recreated root.
  UNTRACKED = 2,
}

type Anchor = Node & {
  $vha?: number

  // cached matching fragment end to avoid repeated traversal on nested
  // comment fragments.
  $fe?: Anchor

  // Set on the close of a vapor component's `<!--[$-->` range when the two
  // are paired: every range closes with `<!--]-->`, whatever opens it.
  $cc?: 1
}

type RecreatedNode = Node & {
  // Set on nodes rebuilt by mismatch recovery. The server never rendered
  // these nodes, so hydration-mode prop setters must write to them like a
  // client-side mount instead of adopting them check-only.
  $rcn?: 1
}

export type CommentAnchor = Comment & Anchor

// A range opens with `[` and what it is, and closes with `<!--]-->`:
// `<!--[!-->` a slot fallback the server rendered, `<!--[1-->` the branch of
// a v-if chain (isVaporBranchStart) and `<!--[$-->` the render of a vapor
// component. Ranges like a fragment's for whatever steps over, claims or
// removes one.
export const isRangeStart = (node: Node): node is CommentAnchor =>
  node.nodeType === 8 && isHydrationRangeStart((node as Comment).data)

export const isRangeEnd = (node: Node): node is CommentAnchor =>
  isComment(node, ']')

/** The close of a vapor component's range, once paired with its open. */
export const isComponentClose = (node: Node): boolean => !!(node as Anchor).$cc

function pairRange(open: CommentAnchor, close: Anchor): void {
  open.$fe = close
  if (open.data === '[$') close.$cc = 1
}

export const isComment = (node: Node, data: string): node is CommentAnchor =>
  node.nodeType === 8 && (node as Comment).data === data

/** An SSR marker bounding a unit: a fragment, a slot fallback or a teleport. */
export const isBoundaryMarker = (node: Node): boolean =>
  isRangeStart(node) ||
  isRangeEnd(node) ||
  isComment(node, 'teleport start') ||
  isComment(node, 'teleport end')

/** A block's claim on the `<!--[-->` opening its SSR range. */
export interface FragmentClaim {
  start: CommentAnchor | null
}

export function createFragmentClaim(): FragmentClaim {
  return { start: null }
}

/**
 * Consume the fragment start under the cursor for `claim`. A v-if chain claims
 * the range of its branch (`<!--[1-->`) itself: an owner the server gave no
 * range of its own would take the range of the chain it renders.
 */
export function claimFragmentStart(claim: FragmentClaim): void {
  const node = currentHydrationNode
  if (node && (isComment(node, '[') || isComment(node, '[!'))) {
    claim.start = node
    setCurrentHydrationNode(node.nextSibling)
  }
}

/**
 * The server range of the component being hydrated, as its roots read it.
 */
export interface ComponentRange {
  /**
   * The one server unit of a component the server rendered no `<!--[$-->`
   * range for, as long as no root has read the cursor past it.
   */
  unit: Node | null
  /** the claimed close of the component's range */
  close: Node | null
  /**
   * Of a wrapper that claims nothing (KeepAlive, Transition, the async
   * wrapper): whether the component it renders is the single root of the
   * component around the wrapper, as the wrapper is. The compiler marks the
   * child of a KeepAlive or a Transition as one wherever they sit.
   */
  single: boolean | undefined
  /** the `blockDepth` of the component's own block fn */
  depth: number
  prev: ComponentRange | null
  /** where the component's hydration starts, and what its end restores */
  cursor: HydrationCursor
  /** renders in the range the component around it claimed, from its open */
  shared: boolean
  instance: GenericComponentInstance | null
}

let currentComponentRange: ComponentRange | null = null
// Blocks nested in a component's own block fn read the cursor inside a unit
// they own, not as roots: the block fns of branches, rows and slot content,
// the blocks in its elements, and the passes of `hydrateNode` (vdom content,
// such as the vdom slot content of a `<slot />` root).
let blockDepth = 0

export function enterComponentRange(range: ComponentRange): void {
  range.depth = blockDepth
  range.prev = currentComponentRange
  currentComponentRange = range
}

export function exitComponentRange(range: ComponentRange): void {
  currentComponentRange = range.prev
}

/**
 * Whether a component created now is the single root of the component
 * around it: what the compiler says, or under a wrapper what the wrapper is.
 */
export function isSingleRootHere(single: boolean): boolean {
  const range = currentComponentRange
  return range && range.single !== undefined ? range.single : single
}

/**
 * A vdom component or vnode renders in place of a single root: vdom reads a
 * range itself, from its open. The component that claimed the range is left
 * with it as its one unit, and a vapor component at the root of the vdom
 * content claims it as any other does. So does a deferred render, which
 * goes back into the range after the pass that claimed it.
 */
export function releaseSharedRange(): void {
  const range = locateSharedRange()
  const node = currentHydrationNode
  const open = range && node && node.previousSibling
  if (open && isComment(open, '[$') && open.$fe === range.close) {
    range.close = null
    range.unit = open
    setCurrentHydrationNode(open)
  }
}

/**
 * The range a single root renders in: the one the component around it
 * claimed. The server opens a range for several roots only, so a chain of
 * single roots has the one of the roots at its end, and the component that
 * entered at it holds it for the chain. Null when that component has none.
 */
export function locateSharedRange(): ComponentRange | null {
  for (let range = currentComponentRange; range; range = range.prev) {
    if (range.close) return range
    if (range.unit) break
  }
  return null
}

/** Wrappers such as KeepAlive have no close of their own. */
export function isCurrentComponentClose(node: Node): boolean {
  for (let range = currentComponentRange; range; range = range.prev) {
    if (range.close) return range.close === node
  }
  return false
}

/**
 * Collects the root elements the server rendered for a component whose block
 * fn is running.
 */
export function collectHydratingRoots(
  instance: GenericComponentInstance,
  roots: Element[],
): void {
  let range = currentComponentRange
  while (range) {
    if (range.instance === instance) {
      return collectHydrationElements(range.cursor.start, roots)
    }
    range = range.prev
  }
}

/**
 * A root of the component being hydrated reads the cursor. Past the one unit
 * the server rendered for the component, the client renders more roots than
 * the server did, and the cursor is on a node that is not the component's,
 * or outside its parent. Give the unit the range the server renders for
 * several roots: the roots from here on go in front of its close.
 */
export function locateComponentRoot(): void {
  const range = currentComponentRange
  if (
    range &&
    range.unit &&
    range.depth === blockDepth &&
    currentHydrationNode !== range.unit
  ) {
    const unit = range.unit
    const parent = unit.parentNode!
    if (!isRecreatedNode(unit)) {
      warnHydrationNodeMismatch(unit, `more root nodes`)
    }
    const open = createComment('[$') as CommentAnchor
    const close = claimAnchor(createComment(']'))
    // the roots in front of the close, and the components around the range,
    // report no mismatch of their own
    markRecreatedNode(open)
    markRecreatedNode(close)
    parent.insertBefore(close, nextLogicalSibling(unit))
    parent.insertBefore(open, unit)
    pairRange(open, close)
    updateLastLocatedLogicalChild(parent, unit, open)
    replaceComponentUnit(unit, open, range.prev)
    range.unit = null
    range.close = close
    setCurrentHydrationNode(close)
  }
}

/**
 * The components that share the server unit `from` now have `to` for it. A
 * component between them that claims no range holds no unit, so the whole
 * chain is read.
 */
export function replaceComponentUnit(
  from: Node,
  to: Node,
  range: ComponentRange | null = currentComponentRange,
): void {
  for (; range; range = range.prev) {
    if (range.unit === from) range.unit = to
  }
}

export function setCurrentHydrationNode(node: Node | null): void {
  currentHydrationNode = skipUntrackedAnchors(node)
}

export function advanceHydrationNode(node: Node): void {
  let next = skipUntrackedAnchors(node.nextSibling)
  if (next && currentHydrationNode === next) {
    return
  }
  // if no next sibling, find the next node in the parent chain
  while (!next) {
    const parent = node.parentNode
    if (!parent) break
    node = parent
    next = skipUntrackedAnchors(node.nextSibling)
  }
  if (currentHydrationNode !== next) {
    currentHydrationNode = next
  }
}

/**
 * ## Cursor protocol
 *
 * Hydration walks the server DOM once through a single module-level cursor
 * (`currentHydrationNode`). Every block-creating API borrows it and must hand
 * it back, which is what these three helpers express:
 *
 * - `enterHydrationCursor(claim)` — locate this block's own start node *and*
 *   remember where the enclosing scope should resume. Pass a `FragmentClaim`
 *   when the block's server output is wrapped in `<!--[-->…<!--]-->` and the
 *   body should start after the opening marker (multi-root branches, `v-for`
 *   lists); the claim records whether the block owns the marker.
 * - `captureHydrationCursor()` — remember the resume point *without* locating
 *   a start node, for wrappers whose inner owner locates its own start later
 *   (dynamic components, keyed fragments, slot outlets). Locating early would
 *   consume the insertion state before the inner path is known.
 * - `exitHydrationCursor(cursor)` — restore the enclosing scope's resume
 *   point. Every cursor from either constructor must reach this exactly once;
 *   `finishBlockCreation` in `fragment.ts` is the shared tail for the
 *   block-creating APIs.
 *
 * `resume` distinguishes two states that look alike and are not:
 * `undefined` means "this scope had no insertion parent, so let whatever the
 * body advanced to stand", while `null` is a real resume point meaning "the
 * enclosing scope has no next node". Collapsing them strands the cursor.
 */
export type HydrationCursor = {
  start: Node | null
  resume: Node | null | undefined
  /** dev-only: set once handed back, so a second exit can be caught */
  exited?: boolean
}

export function enterHydrationCursor(
  claim?: FragmentClaim,
  isBlankText?: boolean,
): HydrationCursor {
  const cursor = captureHydrationCursor()
  locateHydrationNode(claim, isBlankText)
  cursor.start = currentHydrationNode
  return cursor
}

/**
 * Capture the outer resume cursor without locating a start node, for dynamic
 * wrappers whose inner owner locates the local start later, after the selected
 * inner path is known. This avoids consuming insertion state too early.
 */
export function captureHydrationCursor(): HydrationCursor {
  if (__DEV__) liveCursors++
  const cursor: HydrationCursor = {
    start: null,
    resume: insertionParent ? currentHydrationNode : undefined,
  }
  if (insertionParent) blockDepth++
  return cursor
}

export function exitHydrationCursor(cursor: HydrationCursor | null): void {
  if (!cursor) return
  if (__DEV__) {
    if (cursor.exited) {
      // Restoring twice rewinds the cursor over nodes a sibling has already
      // claimed. Only a Vue-internal bug gets here, and the warning turns it
      // into a test failure, so guarding dev alone is enough — prod carries
      // neither the flag nor the branch.
      warn(
        `Hydration cursor was exited twice. This is likely a Vue internal bug.`,
      )
      return
    }
    // count each cursor once, or a double exit would mask a leak
    cursor.exited = true
    liveCursors--
  }
  if (cursor.resume !== undefined) {
    blockDepth--
    setCurrentHydrationNode(cursor.resume)
  }
}

/**
 * Adopt the server unit under the cursor for `template`, or recover from the
 * mismatch, and move the cursor past it.
 */
function adoptTemplateImpl(
  node: Node,
  template: string,
  ns?: Namespace,
  // a child of an element this block renders (custom element children,
  // template.ts), as opposed to a root of the block
  nested = false,
  // callers with dynamic template strings (createPlainElement,
  // TransitionGroup) omit this and parse per call
  target: AdoptTarget = parseAdoptTargetImpl(template),
): Node | null {
  if (target.blank) {
    node = resolveBlankTextTarget(node, parentNode(node)!)
  } else {
    if (!matchesAdoptTarget(node, target)) {
      node = handleMismatch(node, template, ns, target, nested)
    } else if (target.type === 3) {
      // a text template is matched by node type; its content is compared and
      // repaired in place, like vdom text hydration
      hydrateTextNode(node as Text, template)
    }
  }

  advanceHydrationNode(node)
  return node
}

/**
 * The last node of the server unit `node` opens: a range, a teleport or the
 * node by itself.
 */
export function locateUnitEnd(node: Node): Node {
  if (node.nodeType === 8) {
    const data = (node as Comment).data
    if (isHydrationRangeStart(data)) {
      return locateEndAnchor(node as CommentAnchor)!
    } else if (data === 'teleport start') {
      return locateEndAnchor(node as CommentAnchor, data, 'teleport end')!
    }
  }
  return node
}

export function nextLogicalSibling(node: Node): Node | null {
  return skipUntrackedAnchors(locateUnitEnd(node).nextSibling)
}

/** Advance past anchors that occupy no SSR logical position. */
export function skipUntrackedAnchors(node: Node | null): Node | null {
  while (node !== null && (node as Anchor).$vha! & AnchorFlags.UNTRACKED) {
    node = node.nextSibling
  }
  return node
}

function locateHydrationNodeImpl(claim?: FragmentClaim, isBlankText?: boolean) {
  let node: Node | null

  if (insertionAnchor) {
    // anchored insert: the located placeholder unit is the hydration target
    node = insertionAnchor
  } else if (insertionParent) {
    // append: skip the preceding logical units (0 when absent — sole-child
    // appends and withHydration entry). Locating through the logical walk
    // also stamps $llc/$lli so mismatch recovery keeps the cache coherent.
    node = locateChildByLogicalIndex(insertionParent, insertionIndex || 0)
    if (!node) {
      if (isBlankText) {
        // SSR omits an empty text node, so the walk finds nothing at its
        // append position. Seed it there and cache it like a located node.
        node = resolveBlankTextTarget(null, insertionParent)
      } else {
        // The server rendered nothing at this position: the html parser
        // moved the node elsewhere (a `<div>` out of `<svg>`), or the parent
        // was itself recreated by mismatch recovery. Seed an empty comment,
        // which adoptTemplate() replaces like an empty SSR branch.
        node = insertionParent.appendChild(createComment(''))
      }
      setLastLocatedLogicalChild(insertionParent, node, insertionIndex || 0)
    }
  } else {
    locateComponentRoot()
    node = currentHydrationNode
  }

  if (__DEV__ && !node) {
    throw new Error(
      `No current hydration node was found.\n` +
        `this is likely a Vue internal bug.`,
    )
  }

  resetInsertionState()
  setCurrentHydrationNode(node)
  if (claim) claimFragmentStart(claim)
}

/**
 * The end anchor of the SSR fragment starting at `node`, or null when `node`
 * is not a fragment start.
 */
export function locateFragmentEnd(node: Node | null): Node | null {
  return node && isRangeStart(node) ? locateEndAnchor(node) : null
}

export function locateEndAnchor(
  node: CommentAnchor,
  // a teleport's pair. Without one, the close of the range `node` opens:
  // every range closes with `]`, whatever opens it
  open?: string,
  close: string = ']',
): Node | null {
  // already cached matching end
  if (node.$fe) {
    return node.$fe
  }

  const stack: CommentAnchor[] = [node]
  while ((node = _next(node) as CommentAnchor) && stack.length > 0) {
    if (node.nodeType === 8) {
      const data = node.data
      if (open ? data === open : isHydrationRangeStart(data)) {
        // a nested range walked before is skipped through its cached end
        if (node.$fe) {
          node = node.$fe as CommentAnchor
        } else {
          stack.push(node)
        }
      } else if (data === close) {
        const matchingOpen = stack.pop()!
        pairRange(matchingOpen, node)
        if (stack.length === 0) return node
      }
    }
  }

  return null
}

/**
 * The close marker of a claimed range once its content hydrated. The cursor
 * normally rests on it, so only a mismatch pays for the walk from `start`.
 */
export function locateClaimedEnd(start: CommentAnchor): Node | null {
  // A close located once is never read off the cursor again: by a later call
  // the cursor may rest on an enclosing close.
  if (start.$fe) return start.$fe
  const node = currentHydrationNode
  if (node && isRangeEnd(node) && !isClaimedAnchor(node)) {
    return (start.$fe = node)
  }
  return locateEndAnchor(start)
}

/**
 * A block that renders a range of its own finds none under the cursor: the
 * server rendered other content there. Put the empty range `open`…`close` in
 * place of that server unit, or in front of a structural close, and move the
 * cursor onto it. The block's content then goes in front of the close, as
 * where the server rendered less content in the range.
 */
export function insertMissingRange(
  open: string,
  close: string,
  expected: string,
): void {
  const node = currentHydrationNode!
  const parent = node.parentNode!
  if (!isRecreatedNode(node)) warnHydrationNodeMismatch(node, expected)
  const isBoundary = isClaimedAnchor(node) || isRangeEnd(node)
  const next = isBoundary ? node : removeHydrationNode(node)
  const start = createComment(open) as CommentAnchor
  const end = createComment(close)
  // the content in front of the close reports no mismatch of its own
  markRecreatedNode(start)
  markRecreatedNode(end)
  parent.insertBefore(start, next)
  parent.insertBefore(end, next)
  start.$fe = end
  if (!isBoundary) {
    updateLastLocatedLogicalChild(parent, node, start)
    replaceComponentUnit(node, start)
  }
  setCurrentHydrationNode(start)
}

/**
 * Check the branch of a v-if chain the server rendered against the branch
 * `index` the client renders: the `<!--[i-->` under the cursor opens its
 * range, claimed for `claim` when they match. When they differ, the server
 * branch's content goes, the cursor steps past the range and its close is
 * returned, for the client branch to render in front of without hydration.
 * Null when they match, or when the server marked no branch there: a chain
 * whose branches differ by tag.
 */
export function hydrateChainBranch(
  claim: FragmentClaim,
  index: number,
): Node | null {
  const node = currentHydrationNode
  if (
    claim.start ||
    !node ||
    node.nodeType !== 8 ||
    !isVaporBranchStart((node as Comment).data)
  ) {
    return null
  }
  const start = node as CommentAnchor
  if (+start.data.slice(1) === index) {
    claim.start = start
    setCurrentHydrationNode(start.nextSibling)
    return null
  }
  warnHydrationNodeMismatch(start, `branch ${index} of the v-if chain`)
  const close = locateEndAnchor(start)!
  removeFragmentNodes(start, close)
  advanceHydrationNode(close)
  return claimAnchor(close)
}

/**
 * Renders a v-if branch on the client, the server having rendered another one.
 * The components around it still hydrate: its root counts as recreated.
 */
export function renderOtherBranch(render: () => Block): Block {
  const block = runWithoutHydration(render)
  const root = getRootElement(block)
  if (root) markRecreatedNode(root)
  return block
}

/**
 * Renders the client's branch of a v-if chain in front of the `close`
 * hydrateChainBranch returned. A function of its own so the effect callbacks
 * hold no closure: one there costs every run a context, hydrating or not.
 */
export function renderChainBranch(
  frag: DynamicFragment,
  close: Node,
  render: BlockFn | undefined,
  key: any,
  noScope: boolean,
): void {
  frag.anchor = close
  renderOtherBranch(() => {
    frag.update(render, key, noScope)
    return frag
  })
}

function handleMismatch(
  node: Node,
  template: string,
  ns: Namespace | undefined,
  target: AdoptTarget,
  nested: boolean,
): Node {
  const container = parentNode(node)!
  // everything under a recreated node, or in front of a recreated close, is
  // missing by construction; the mismatch was reported once for that node
  if (!isRecreatedNode(container) && !isRecreatedNode(node)) {
    warnHydrationNodeMismatch(node, template)
  }

  // Reused hydration anchors and the close of the range the block owns are
  // structural boundaries, not replaceable content: the new node goes in
  // front of them and they stay. A range or a teleport under the cursor is
  // one server unit and goes as a whole.
  const shouldPreserveAnchor = isClaimedAnchor(node) || isRangeEnd(node)
  const next = shouldPreserveAnchor ? node : removeHydrationNode(node)

  let newNode: Node
  if (template[0] !== '<') {
    newNode = createTextNode(template)
  } else {
    // A bare element is created directly: parsed under its namespace wrapper,
    // an html element would break out of the foreign content again. A foreign
    // root takes its namespace, as the parser would give it.
    const { bare } = target
    newNode = bare
      ? createElement(
          bare,
          bare === 'svg'
            ? Namespaces.SVG
            : bare === 'math'
              ? Namespaces.MATH_ML
              : ns,
        )
      : parseTemplate(template, ns).cloneNode(true)
    if (newNode.nodeType === 1) {
      // The block hydrates on around a recreated nested child, so writes
      // reaching its template-born descendants must take the client path.
      // Behind a recreated root the block renders on the client anyway.
      if (nested) {
        const descendants = (newNode as Element).querySelectorAll('*')
        for (let i = 0; i < descendants.length; i++) {
          markRecreatedNode(descendants[i])
        }
      }
      // Recreated nodes carry no SSR scope attrs; stamp like a client render.
      const slotScopeIds = currentRenderContext.slotScopeIds
      if (slotScopeIds) {
        setElementScopeIdsDeep(newNode as Element, slotScopeIds)
      }
    }
  }
  markRecreatedNode(newNode)
  container.insertBefore(newNode, next)
  if (!shouldPreserveAnchor) {
    updateLastLocatedLogicalChild(container, node, newNode)
    replaceComponentUnit(node, newNode)
  }
  // A block root turned into client content turns the rest of its block fn
  // into a client render; see hydrateBlock. A nested child is the whole
  // unit: the block hydrates on behind it, into the recreated subtree.
  if (!nested) {
    currentMismatch = newNode
    setIsHydrating(false)
  }
  return newNode
}

function parseAdoptTargetImpl(template: string, isStatic = false): AdoptTarget {
  let type: number
  let tag: string | null = null
  let tagUpper: string | null = null
  let blank = false
  let bare: string | null = null
  if (template[0] !== '<') {
    type = 3 // Text
    // The compiler's two text placeholders. Any other text, whitespace
    // constants included, was rendered by the server; so was a static space
    // (a literal one survives inside <pre>), which only the flag tells apart.
    blank = !isStatic && (template === ' ' || template === '')
  } else if (template[1] === '!') {
    type = 8 // Comment
  } else {
    type = 1 // Element
    const match = START_TAG_RE.exec(template)
    if (match) {
      tag = match[1].toLowerCase()
      tagUpper = match[1].toUpperCase()
      if (template === `<${match[1]}/>`) bare = match[1]
    }
  }
  return { type, tag, tagUpper, blank, bare }
}

/**
 * Whether a server-rendered node can be adopted for the given client
 * template: the node type must match the template's expected type, and
 * element tags must match exactly — a prefix check is not enough
 * (e.g. a server `<i>` must not be adopted for a client `<ins>`).
 * The identity compares handle HTML elements and lowercase foreign elements
 * (svg, path, math) without allocating; the lowercase fallback covers
 * camel-cased foreign elements (linearGradient).
 */
function matchesAdoptTarget(node: Node, target: AdoptTarget): boolean {
  if (node.nodeType !== target.type) {
    return false
  }

  if (target.type !== 1) {
    // a claimed anchor or an SSR marker is a structural boundary, never
    // content; a text node is never a marker
    return (
      !isClaimedAnchor(node) && (target.type === 3 || !isBoundaryMarker(node))
    )
  }

  const tagName = (node as Element).tagName
  return (
    !target.tag ||
    tagName === target.tagUpper ||
    tagName === target.tag ||
    tagName.toLowerCase() === target.tag
  )
}

function hydrateTextNode(text: Text, expected: string): void {
  if (text.data === expected) return
  const parent = text.parentElement
  if (parent && !isMismatchAllowed(parent, MismatchTypes.TEXT)) {
    ;(__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
      warnHydrationTextMismatch(text, expected)
    logMismatchError()
  }
  text.data = expected
}

export function warnHydrationTextMismatch(node: Text, expected: string): void {
  warn(
    `Hydration text mismatch in`,
    node.parentNode,
    `\n  - rendered on server: ${JSON.stringify(node.data)}` +
      `\n  - expected on client: ${JSON.stringify(expected)}`,
  )
}

export function warnHydrationNodeMismatch(
  node: Node,
  expected: unknown,
  parent: Element | null = node.parentElement,
): void {
  if (!isMismatchAllowed(parent, MismatchTypes.CHILDREN)) {
    ;(__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
      warn(
        `Hydration node mismatch:\n- rendered on server:`,
        node,
        node.nodeType === 3
          ? `(text)`
          : isRangeStart(node)
            ? `(start of fragment)`
            : ``,
        `\n- expected on client:`,
        expected,
      )
    logMismatchError()
  }
}

export function removeFragmentNodes(node: Node, end: Node): void {
  const parent = parentNode(node)
  if (!parent) {
    return
  }
  while (true) {
    const next = _next(node)
    if (next && next !== end) {
      remove(next, parent)
    } else {
      break
    }
  }
}

/**
 * Remove the server unit `node` opens — a range, a teleport or the node by
 * itself — keeping `close` in place, and return the node that followed it.
 */
function removeHydrationNode(
  node: Node,
  close: Node | null = null,
): Node | null {
  const parent = parentNode(node)
  if (!parent) {
    return null
  }
  const last = locateUnitEnd(node)
  const end = last !== node ? last : null
  const next = _next(end || node)
  if (end) {
    removeFragmentNodes(node, end)
    if (end !== close) remove(end, parent)
  }
  remove(node, parent)
  return next
}

/**
 * Removes unclaimed server-rendered nodes and reports a children mismatch.
 * Trims `node` alone by default, the rest of `container`'s child list when
 * `container` is given, or the logical siblings up to `close` when leaving a
 * hydration boundary (which also moves the cursor onto `close`). Range cleanup
 * keeps reused hydration anchors in place.
 */
export function cleanupHydrationTail(
  node: Node,
  container?: ParentNode,
  close: Node | null = null,
): void {
  if (close) {
    // A boundary only owns cleanup while the hydration cursor is still inside
    // its SSR range. If nested hydration has already advanced past `close`,
    // stop here so we don't delete sibling or parent-owned SSR nodes by
    // mistake. When the range holds nothing but reused anchors, there is no
    // mismatch to report either - just move the cursor onto `close`.
    let cur: Node | null = node
    let hasRemovableNode = false
    while (cur && cur !== close) {
      if (!isClaimedAnchor(cur)) {
        hasRemovableNode = true
      }
      cur = nextLogicalSibling(cur)
    }
    if (!cur) return
    if (!hasRemovableNode) {
      setCurrentHydrationNode(close)
      return
    }
  }

  const mismatchContainer = container || node.parentElement
  if (mismatchContainer instanceof Element) {
    warnHydrationChildrenMismatch(mismatchContainer)
  }

  if (!container && !close) {
    removeHydrationNode(node)
    return
  }

  let current: Node | null = node
  while (
    current &&
    current !== close &&
    (!container || current.parentNode === container)
  ) {
    const next = nextLogicalSibling(current)
    if (!isClaimedAnchor(current)) {
      removeHydrationNode(current, close)
    }
    current = next
  }

  if (close) {
    setCurrentHydrationNode(close)
  }
}

/**
 * Claim a node as some fragment's insertion anchor standing AT an SSR
 * logical position. Claiming a previously untracked anchor promotes it into
 * the position stream — a revived deferred branch does this when its runtime
 * anchor takes over the logical unit the branch occupies. Use
 * `claimUntrackedAnchor` for an anchor that must stay invisible to traversal.
 */
export function claimAnchor<T extends Node>(node: T): T {
  ;(node as Anchor).$vha = AnchorFlags.ANCHOR
  return node
}

/**
 * Claim a node as an anchor that holds no SSR logical position, so hydration
 * traversal steps over it and inserting one mid-pass cannot shift the
 * positions the server output defines. See `AnchorFlags.UNTRACKED`.
 */
export function claimUntrackedAnchor<T extends Node>(node: T): T {
  ;(node as Anchor).$vha = AnchorFlags.ANCHOR | AnchorFlags.UNTRACKED
  return node
}

/**
 * Whether some fragment owns this node as its insertion anchor, whatever its
 * origin. Cleanup and mismatch recovery must leave it in place.
 */
export function isClaimedAnchor(node: Node | null | undefined): boolean {
  return !!node && !!((node as Anchor).$vha! & AnchorFlags.ANCHOR)
}

/**
 * The root a mismatch of the block being hydrated recreated, if any. Set by
 * `handleMismatch`, which also turns hydration off: the rest of the block fn
 * that adopted the root renders as a client mount. That is vdom's patch(null)
 * for the recreated root, but the roots after it in the block render anew
 * too, where vdom would still hydrate them.
 * The owner of that block fn (`hydrateBlock`) inserts the finished block
 * there and turns hydration back on, so to its own post-processing the block
 * looks like one that hydrated.
 */
let currentMismatch: Node | null = null

/**
 * Runs a block fn as the owner of any mismatch its roots report. Owners trim
 * the server nodes the block no longer adopts when they leave their range.
 * One whose range also holds roots that other owners adopt (an adopted slot
 * fallback) may only trim after a mismatch, which only this helper knows: it
 * passes the range's `close` to have it done here.
 */
export function hydrateBlock<T extends Block>(fn: () => T, close?: Node): T {
  blockDepth++
  try {
    return finishMismatchRecovery(fn(), close)
  } finally {
    blockDepth--
    // every owner runs with hydration on; a mismatch inside turned it off
    currentMismatch = null
    setIsHydrating(true)
  }
}

/**
 * `hydrateBlock` without the closure: every component setup and render runs
 * as an owner.
 */
export function hydrateBlockWithErrorHandling(
  fn: Function,
  instance: GenericComponentInstance,
  type: ErrorCodes,
  args?: unknown[],
): any {
  try {
    return finishMismatchRecovery(
      callWithErrorHandlingOnce(fn, instance, type, args),
    )
  } finally {
    currentMismatch = null
    setIsHydrating(true)
  }
}

function finishMismatchRecovery<T extends Block>(block: T, close?: Node): T {
  const root = currentMismatch
  if (root && block) {
    // The recreated root took over the server unit's position, and any
    // root before it hydrated in place; the roots behind it are the
    // detached ones. They hold no server position, so logical-index
    // locates step over them, but they are content, not anchors
    // (isValidBlock).
    const parent = root.parentNode!
    const next = root.nextSibling
    const roots: Block[] = isArray(block) ? block : [block]
    let i = roots.indexOf(root) + 1
    if (__DEV__ && i === 0) {
      warn(
        `Hydration mismatch recovery: the recreated root is not a root of ` +
          `the block that reported it. This is likely a Vue internal bug.`,
      )
    }
    for (; i < roots.length; i++) insert(roots[i], parent, next)
    for (let n = root.nextSibling; n && n !== next; n = n.nextSibling) {
      // a runtime anchor among them keeps its ANCHOR bit
      ;(n as Anchor).$vha! |= AnchorFlags.UNTRACKED
    }
    if (close) trimHydrationBoundary(close)
  }
  return block
}

function markRecreatedNode(node: Node): void {
  ;(node as RecreatedNode).$rcn = 1
}

export function isRecreatedNode(node: Node | null | undefined): boolean {
  return !!node && (node as RecreatedNode).$rcn === 1
}

/**
 * SSR omits empty text nodes. Block owners consume their opening markers
 * before template adoption. Preserve any remaining boundary or sibling while
 * seeding the missing text at its logical position.
 */
export function resolveBlankTextTarget(
  node: Node | null,
  parent: ParentNode,
): Node {
  node = skipUntrackedAnchors(node)

  if (node && node.nodeType === 3 /* Text */ && !isClaimedAnchor(node)) {
    return node
  }

  const text = createTextNode()
  parent.insertBefore(text, node)
  // the seeded text takes over the logical position `node` was cached at
  if (node) updateLastLocatedLogicalChild(parent, node, text)
  return text
}

// Hydrate the sole text child of a text-only element (`txt()`), replacing
// mismatched non-text children and trimming any trailing unclaimed siblings.
export function hydrateTextChild(node: ParentNode): Node {
  const n = skipUntrackedAnchors(_child(node))
  let text: Node
  let tail: Node | null
  if (!n || isClaimedAnchor(n)) {
    text = node.insertBefore(createTextNode(), n)
    tail = n ? nextLogicalSibling(n) : null
  } else if (n.nodeType === 3) {
    text = n
    tail = skipUntrackedAnchors(n.nextSibling)
  } else {
    if (!isRecreatedNode(node) && !isRecreatedNode(n)) {
      warnHydrationNodeMismatch(n, 'text node')
    }
    text = node.insertBefore(createTextNode(), n)
    markRecreatedNode(text)
    let cur: Node | null = n
    while (cur) {
      const next = nextLogicalSibling(cur)
      if (!isClaimedAnchor(cur)) removeHydrationNode(cur)
      cur = next
    }
    return text
  }
  while (tail && isClaimedAnchor(tail)) tail = nextLogicalSibling(tail)
  if (tail) cleanupHydrationTail(tail, node)
  return text
}

function warnHydrationChildrenMismatch(container: Element | null): void {
  if (container && !isMismatchAllowed(container, MismatchTypes.CHILDREN)) {
    ;(__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
      warn(
        `Hydration children mismatch on`,
        container,
        `\nServer rendered element contains more child nodes than client nodes.`,
      )
    logMismatchError()
  }
}

/** Trim the unclaimed SSR nodes left between the cursor and `close`. */
export function trimHydrationBoundary(close: Node | null): void {
  // Once the hydration cursor has already reached `close`, this scope has
  // no unclaimed SSR nodes left to trim. Single-root paths commonly end up
  // here, so there is no children-count mismatch to report.
  const node = currentHydrationNode
  if (
    close &&
    node &&
    node !== close &&
    // The cursor can also have advanced *past* `close`: a fragment that
    // claims the close marker as its own anchor moves beyond it, and
    // `advanceHydrationNode` climbs to the parent's next sibling at the end
    // of a child list. `cleanupHydrationTail` detects that and bails, but
    // only after walking forward for a node that is already behind us —
    // once per boundary, which is quadratic over a list of them. Ask the
    // DOM instead.
    !(close.compareDocumentPosition(node) & 4 /* DOCUMENT_POSITION_FOLLOWING */)
  ) {
    cleanupHydrationTail(node, undefined, close)
  }
}
