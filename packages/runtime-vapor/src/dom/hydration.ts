import {
  type ErrorCodes,
  type GenericComponentInstance,
  MismatchTypes,
  callWithErrorHandlingOnce,
  isMismatchAllowed,
  isHydratingEnabled as isVdomHydratingEnabled,
  logMismatchError,
  warn,
} from '@vue/runtime-dom'
import {
  type Namespace,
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
  updateLastLocatedLogicalChild,
} from './node'
import { currentRenderContext } from '../renderContext'
import { setElementScopeIdsDeep } from './scopeIdStamp'
import { isScopeIdEnabled } from '../scopeIdState'
import { isSlotOutletEnabled } from '../slotState'
import { isInteropEnabled } from '../vdomInteropState'
import { type Block, insert, remove } from '../block'
import { getRootElement } from '../component'
import type { SlotFallbackRange } from './hydrateFragment'
import {
  isHydrating,
  isHydratingEnabled,
  setHydrating,
  setIsHydratingEnabled,
} from './hydrationState'

const START_TAG_RE = /^<([^\s/>]+)/

export { isHydrating, isHydratingEnabled, setIsHydratingEnabled }

// Hydration cursor invariants:
// 1. Advancing within the same container updates only `currentHydrationNode`.
// 2. Switching containers (e.g. Teleport target / element children) must update
//    both `currentHydrationNode` and `currentHydrationParent`.
// 3. `currentHydrationNode === null` with a non-null `currentHydrationParent`
//    is a valid end-of-container position (e.g. omitted empty text or empty
//    server container).
// 4. Deferred ownership (async component / Suspense async setup) must keep a
//    physical DOM node in `currentHydrationParent` so moves/unmounts/resumes
//    have a stable anchor even when SSR emitted nothing.
// 5. Exiting nested hydration scopes restores both node and parent via
//    `cursorStack`.
export let currentHydrationNode: Node | null = null
export let currentHydrationParent: ParentNode | null = null

function setIsHydrating(value: boolean) {
  if (!isHydratingEnabled && !isVdomHydratingEnabled) {
    return false
  }
  return setHydrating(value)
}

export function runWithoutHydration<T>(fn: () => T): T {
  const prev = setIsHydrating(false)
  try {
    return fn()
  } finally {
    setIsHydrating(prev)
  }
}

// Mount the content as on the client. Only this outlet's fallback
// hydrates, and stays where the server rendered it.
export let hydratingSlotFallback: SlotFallbackRange | null = null

export function withHydratingSlotFallback(
  range: SlotFallbackRange,
  fn: () => void,
): void {
  const prev = hydratingSlotFallback
  hydratingSlotFallback = range
  try {
    runWithoutHydration(fn)
  } finally {
    hydratingSlotFallback = prev
  }
}

let isOptimized = false
let hydrationDepth = 0
let afterHydration: (() => void)[] | undefined

// Parallel stack storing [node, parent] pairs for nested hydration scopes,
// avoiding per-scope cursor object allocations.
const cursorStack: (Node | null)[] = []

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
  container?: ParentNode | null,
  node?: Node | null,
  boundary?: Node | null,
): T {
  if (!isOptimized) {
    // optimize anchor / locator cache lookup
    ;(Comment.prototype as any).$fe = undefined
    ;(Node.prototype as any).$llc = undefined
    ;(Node.prototype as any).$lli = undefined
    ;(Node.prototype as any).$vha = 0
    ;(Node.prototype as any).$rcn = undefined
    isOptimized = true
  }
  const prev = setIsHydrating(true)
  const prevNode = currentHydrationNode
  const prevParent = currentHydrationParent
  const prevStackLen = cursorStack.length
  const boundaryFlags = boundary ? (boundary as Anchor).$vha : undefined
  hydrationDepth++
  try {
    if (container) {
      currentHydrationNode = null
      currentHydrationParent = container
      setInsertionState(container)
    } else {
      blockDepth++
      if (boundary) claimAnchor(boundary)
      setCurrentHydrationNode(node || null, node ? node.parentNode : null)
    }
    return fn()
  } finally {
    if (container) {
      resetInsertionState()
    } else {
      blockDepth--
      if (boundary) (boundary as Anchor).$vha = boundaryFlags
    }
    if (__DEV__ && cursorStack.length > prevStackLen) {
      warn(
        `${(cursorStack.length - prevStackLen) >> 1} hydration cursor(s) were never exited. ` +
          `This is likely a Vue internal bug.`,
      )
    }
    cursorStack.length = prevStackLen
    currentHydrationNode = prevNode
    currentHydrationParent = prevParent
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
    }
  }
}

export function withHydration(container: ParentNode, fn: () => void): void {
  performHydration(fn, container)
}

export function hydrateNode<T>(
  node: Node,
  fn: () => T,
  boundary?: Node | null,
): T {
  return performHydration(fn, null, node, boundary)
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
  /** expected tagName: uppercase for HTML, authored case for foreign ns */
  tag: string | null
  /** dynamic text placeholder (' ' or ''): server may have omitted the node */
  blank: boolean
}

const enum AnchorFlags {
  // A node claimed as a fragment's insertion anchor. Mismatch recovery and
  // boundary cleanup must keep it in place instead of trimming it as
  // unclaimed server content.
  ANCHOR = 1,
  // The node occupies no SSR logical position, so every traversal primitive
  // steps over it. Alone, it marks client content rendered behind a
  // mismatch-recreated root.
  UNTRACKED = 2,
}

type Anchor = Node & {
  $vha?: number
  // cached matching fragment end to avoid repeated traversal on nested
  // comment fragments.
  $fe?: Anchor
}

type RecreatedNode = Node & {
  // Set on nodes rebuilt by mismatch recovery so hydration-mode prop setters
  // write to them like a client-side mount.
  $rcn?: 1
}

export type CommentAnchor = Comment & Anchor

export const isRangeStart = (node: Node): node is CommentAnchor =>
  node.nodeType === 8 && isHydrationRangeStart((node as Comment).data)

export const isRangeEnd = (node: Node): node is CommentAnchor =>
  isComment(node, ']')

export const isComment = (node: Node, data: string): node is CommentAnchor =>
  node.nodeType === 8 && (node as Comment).data === data

/** An SSR marker bounding a unit: a fragment, a slot fallback or a teleport. */
export const isBoundaryMarker = (node: Node): boolean =>
  isRangeStart(node) ||
  isRangeEnd(node) ||
  isComment(node, 'teleport start') ||
  isComment(node, 'teleport end')

/**
 * Consume a `<!--[-->` or `<!--[!-->` range start under the cursor and return
 * it, or null when the cursor is not on one.
 */
export function claimFragmentStart(
  allowFallback?: boolean,
): CommentAnchor | null {
  const node = currentHydrationNode
  if (
    node &&
    (isComment(node, '[') || (allowFallback && isComment(node, '[!')))
  ) {
    setCurrentHydrationNode(node.nextSibling)
    return node
  }
  return null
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
   * component around the wrapper, as the wrapper is.
   */
  single: boolean | undefined
  /** the `blockDepth` of the component's own block fn */
  depth: number
  /** `cursorStack.length` after entering this component's cursor */
  stackLen: number
  prev: ComponentRange | null
  /** whether the outer cursor was pushed on entry */
  cursor: HydrationCursor
  /** where the component's hydration starts */
  start: Node | null
  /** renders in the range the component around it claimed, from its open */
  shared: boolean
}

let currentComponentRange: ComponentRange | null = null
// Blocks nested in a component's own block fn read the cursor inside a unit
// they own, not as roots: branches, rows, slot content, element children, and
// nested `hydrateNode` passes.
let blockDepth = 0

export function enterComponentRange(range: ComponentRange): void {
  range.depth = blockDepth
  range.stackLen = cursorStack.length
  range.prev = currentComponentRange
  currentComponentRange = range
}

export function exitComponentRange(range: ComponentRange): void {
  restoreCursorStack(range.stackLen, range.depth)
  currentComponentRange = range.prev
}

function restoreCursorStack(targetLen: number, targetDepth: number): void {
  if (cursorStack.length > targetLen) {
    currentHydrationNode = skipUntrackedAnchors(cursorStack[targetLen])
    currentHydrationParent = cursorStack[targetLen + 1] as ParentNode | null
    cursorStack.length = targetLen
  }
  blockDepth = targetDepth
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
 * A vdom component, vnode or deferred render renders in place of a single
 * root: release the shared `<!--[$-->` back to the owning component as its
 * unit so the inner render claims it from its open.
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

export function locateSharedRange(): ComponentRange | null {
  for (let range = currentComponentRange; range; range = range.prev) {
    if (range.close) return range
    if (range.unit) break
  }
  return null
}

/**
 * A root of the component being hydrated reads the cursor. Past the one unit
 * the server rendered for the component, the client renders more roots than
 * the server did: wrap that unit in a synthetic `<!--[$-->...<!--]-->` range
 * so trailing roots insert in front of its close inside the parent.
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
    markRecreatedNode(open)
    markRecreatedNode(close)
    parent.insertBefore(close, nextLogicalSibling(unit))
    parent.insertBefore(open, unit)
    open.$fe = close
    updateLastLocatedLogicalChild(parent, unit, open)
    replaceComponentUnit(unit, open, range.prev)
    range.unit = null
    range.close = close
    setCurrentHydrationNode(close, parent)
  }
}

/**
 * The components that share the server unit `from` now have `to` for it.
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

export function setCurrentHydrationNode(
  node: Node | null,
  parent?: ParentNode | null,
): void {
  currentHydrationNode = skipUntrackedAnchors(node)
  if (parent !== undefined) {
    currentHydrationParent = parent
  } else if (currentHydrationNode && currentHydrationNode.parentNode) {
    currentHydrationParent = currentHydrationNode.parentNode
  }
}

export function advanceHydrationNode(node: Node): void {
  currentHydrationNode = skipUntrackedAnchors(node.nextSibling)
}

/**
 * Hydration cursor token: `true` when the enclosing scope's `(node, parent)`
 * was pushed onto `cursorStack` and must be popped on exit; `false` when the
 * scope shares the ambient cursor directly.
 */
export type HydrationCursor = boolean

export function captureHydrationCursor(): HydrationCursor {
  if (!insertionParent) return false
  cursorStack.push(currentHydrationNode, currentHydrationParent)
  blockDepth++
  return true
}

export function enterHydrationCursor(isBlankText?: boolean): HydrationCursor {
  const pushed = captureHydrationCursor()
  locateHydrationNode(isBlankText)
  return pushed
}

export function exitHydrationCursor(cursor: HydrationCursor): void {
  if (cursor) {
    blockDepth--
    currentHydrationParent = cursorStack.pop() as ParentNode | null
    currentHydrationNode = skipUntrackedAnchors(cursorStack.pop()!)
  }
}

/**
 * Adopt the server unit under the cursor for `template`, or recover from the
 * mismatch, and move the cursor past it.
 */
export function adoptTemplate(
  node: Node | null,
  template: string,
  ns: Namespace | undefined,
  nested: boolean,
  target: AdoptTarget,
): Node {
  if (target.blank) {
    node = resolveBlankTextTarget(
      node,
      (node && parentNode(node)) || currentHydrationParent!,
    )
  } else if (!node || !matchesAdoptTarget(node, target)) {
    const newNode =
      template[0] !== '<'
        ? createTextNode(template)
        : parseTemplate(template, ns).cloneNode(true)
    node = replaceMismatch(node, newNode, template, nested)
  } else if (target.type === 3) {
    // a text template is matched by node type; its content is compared and
    // repaired in place, like vdom text hydration
    hydrateTextNode(node as Text, template)
  }

  advanceHydrationNode(node)
  return node
}

/**
 * Adopt a single dynamic element tag (`createPlainElement`, `TransitionGroup`)
 * directly without formatting and regex-parsing a synthetic template string.
 */
export function adoptElement(
  node: Node | null,
  tag: string,
  ns?: Namespace,
  nested = false,
): Element {
  if (!node || node.nodeType !== 1 || !matchesTag(node as Element, tag)) {
    node = replaceMismatch(node, createElement(tag, ns), `<${tag}/>`, nested)
  }
  advanceHydrationNode(node)
  return node as Element
}

/**
 * Hydrate children inside an element, trimming any unclaimed server tail and
 * restoring the outer cursor when done.
 */
export function hydrateElementChildren<T>(el: Element, fn: () => T): T {
  const nextNode = currentHydrationNode
  const prevParent = currentHydrationParent
  const prevStackLen = cursorStack.length
  const prevDepth = blockDepth++
  setCurrentHydrationNode(el.firstChild, el)
  try {
    const res = fn()
    const cur = currentHydrationNode
    if (cur && cur.parentNode === el) cleanupHydrationTail(cur, el)
    return res
  } catch (err) {
    restoreCursorStack(prevStackLen, prevDepth)
    throw err
  } finally {
    blockDepth = prevDepth
    setCurrentHydrationNode(nextNode, prevParent)
  }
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

/**
 * Collect the server unit starting at `start` (a single node or all nodes up
 * through its closing range/teleport marker) for deferred async/Suspense
 * ownership.
 */
export function collectUnitNodes(start: Node): Node | Node[] {
  const last = locateUnitEnd(start)
  if (start === last) return start
  const nodes: Node[] = [start]
  for (let node: Node = start; node !== last;) {
    nodes.push((node = node.nextSibling!))
  }
  return nodes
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

export function locateHydrationNode(isBlankText?: boolean): void {
  let node: Node | null
  let parent: ParentNode | null

  if (insertionAnchor !== undefined) {
    // anchored insert: the located placeholder unit is the hydration target
    parent = insertionParent!
    node = insertionAnchor
  } else if (insertionParent) {
    parent = insertionParent
    node = insertionIndex
      ? locateChildByLogicalIndex(insertionParent, insertionIndex)
      : skipUntrackedAnchors(_child(insertionParent))
    if (!node && isBlankText) {
      node = resolveBlankTextTarget(null, insertionParent)
    }
  } else {
    locateComponentRoot()
    node = currentHydrationNode
    parent = currentHydrationParent
  }

  resetInsertionState()
  setCurrentHydrationNode(node, parent)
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
        matchingOpen.$fe = node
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
  if (start.$fe) return start.$fe
  const node = currentHydrationNode
  if (node && isRangeEnd(node) && !isClaimedAnchor(node)) {
    return (start.$fe = node)
  }
  return locateEndAnchor(start)
}

/**
 * Claim the SSR range for a `v-if` / `v-if-chain` branch:
 * - A `<!--[-->` when `isMultiRoot`, or a matching `<!--[i-->` when `index >= 0`:
 *   consumes the open marker and returns it (`isRangeEnd` false).
 * - A different `<!--[j-->` branch marker: warns, drops the server branch,
 *   advances past its close, and returns the claimed close (`isRangeEnd` true).
 * - Otherwise returns `null`.
 */
export function hydrateIfBranch(
  isMultiRoot: boolean,
  index: number,
): Node | null {
  if (isMultiRoot) {
    const open = claimFragmentStart()
    if (open) return open
  }
  if (index < 0) return null
  const node = currentHydrationNode
  if (
    !node ||
    node.nodeType !== 8 ||
    !isVaporBranchStart((node as Comment).data)
  ) {
    return null
  }
  const start = node as CommentAnchor
  if (+start.data.slice(1) === index) {
    setCurrentHydrationNode(start.nextSibling)
    return start
  }
  warnHydrationNodeMismatch(start, `branch ${index} of the v-if chain`)
  const close = locateEndAnchor(start)!
  removeFragmentNodes(start, close)
  advanceHydrationNode(close)
  return claimAnchor(close)
}

export function renderOtherBranch(fn: () => Block): Block {
  const block = runWithoutHydration(fn)
  const root = getRootElement(block)
  if (root) markRecreatedNode(root)
  return block
}

function warnAndCheckPreserve(
  node: Node | null,
  container: ParentNode,
  expected: string,
): boolean {
  if (!isRecreatedNode(container) && !isRecreatedNode(node)) {
    warnHydrationNodeMismatch(
      node,
      expected,
      container instanceof Element ? container : null,
    )
  }
  // Reused hydration anchors and range closes are structural boundaries, not
  // replaceable content: new content goes in front of them and they stay.
  return !node || isClaimedAnchor(node) || isRangeEnd(node)
}

/**
 * Warn on a hydration mismatch at `node`, remove the stale server unit (unless
 * `node` is a preserved boundary), run `mount` outside hydration to insert the
 * replacement, update logical-child bookkeeping, and advance the cursor.
 *
 * When `mount` returns a trailing anchor node (e.g. a `v-for` or `Teleport`
 * end anchor), that node stands in for the replaced logical slot while nodes
 * inserted before it are marked untracked.
 */
export function replaceHydrationUnit(
  node: Node | null,
  expected: string,
  mount: (container: ParentNode, next: Node | null) => Node,
): void {
  const container = (node && parentNode(node)) || currentHydrationParent!
  const shouldPreserve = warnAndCheckPreserve(node, container, expected)
  const next = shouldPreserve ? node : removeHydrationNode(node!)
  const prevSibling = next ? next.previousSibling : container.lastChild
  const tracked = runWithoutHydration(() => mount(container, next))
  const firstInserted = prevSibling
    ? prevSibling.nextSibling
    : container.firstChild
  if (!shouldPreserve) {
    claimAnchor(tracked)
    updateLastLocatedLogicalChild(container, node!, tracked)
    replaceComponentUnit(node!, tracked)
  } else {
    claimUntrackedAnchor(tracked)
  }
  markUntrackedRange(firstInserted, tracked)
  setCurrentHydrationNode(next, container)
}

function replaceMismatch(
  node: Node | null,
  newNode: Node,
  expected: string,
  nested: boolean,
): Node {
  const container = (node && parentNode(node)) || currentHydrationParent!
  const shouldPreserve = warnAndCheckPreserve(node, container, expected)
  const next = shouldPreserve ? node : removeHydrationNode(node!)

  if (newNode.nodeType === 1) {
    if (nested) {
      const descendants = (newNode as Element).querySelectorAll('*')
      for (let i = 0; i < descendants.length; i++) {
        markRecreatedNode(descendants[i])
      }
    }
    if (isScopeIdEnabled && (isSlotOutletEnabled || isInteropEnabled)) {
      const slotScopeIds = currentRenderContext.slotScopeIds
      if (slotScopeIds) {
        setElementScopeIdsDeep(newNode as Element, slotScopeIds)
      }
    }
  }
  markRecreatedNode(newNode)
  container.insertBefore(newNode, next)
  if (!shouldPreserve) {
    updateLastLocatedLogicalChild(container, node!, newNode)
    replaceComponentUnit(node!, newNode)
  }
  if (!nested) {
    currentMismatch = newNode
    setIsHydrating(false)
  }
  return newNode
}

export function parseAdoptTarget(
  template: string,
  isStatic = false,
  ns?: Namespace,
): AdoptTarget {
  let type: number
  let tag: string | null = null
  let blank = false
  if (template[0] !== '<') {
    type = 3 // Text
    blank = !isStatic && (template === ' ' || template === '')
  } else if (template[1] === '!') {
    type = 8 // Comment
  } else {
    type = 1 // Element
    const match = START_TAG_RE.exec(template)
    if (match) {
      tag = ns ? match[1] : match[1].toUpperCase()
    }
  }
  return { type, tag, blank }
}

function matchesTag(el: Element, tag: string): boolean {
  const tagName = el.tagName
  return tagName === tag || tagName.toLowerCase() === tag.toLowerCase()
}

function matchesAdoptTarget(node: Node, target: AdoptTarget): boolean {
  if (node.nodeType !== target.type) {
    return false
  }
  if (target.type !== 1) {
    return (
      !isClaimedAnchor(node) && (target.type === 3 || !isBoundaryMarker(node))
    )
  }
  return !target.tag || matchesTag(node as Element, target.tag)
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
  node: Node | null,
  expected: unknown,
  parent: Element | null = node ? node.parentElement : null,
): void {
  if (!isMismatchAllowed(parent, MismatchTypes.CHILDREN)) {
    ;(__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
      warn(
        `Hydration node mismatch:\n- rendered on server:`,
        node,
        node
          ? node.nodeType === 3
            ? `(text)`
            : isRangeStart(node)
              ? `(start of fragment)`
              : ``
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
export function removeHydrationNode(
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
 * Trims `node` alone when neither `container` nor `close` is given, the rest
 * of `container`'s child list when `container` is given, or the logical
 * siblings up to `close` when leaving a hydration boundary (moving the cursor
 * onto `close`). Keeps claimed hydration anchors in place.
 */
export function cleanupHydrationTail(
  node: Node,
  container?: ParentNode,
  close: Node | null = null,
): void {
  if (!container && !close) {
    if (node.parentElement) {
      warnHydrationChildrenMismatch(node.parentElement)
    }
    removeHydrationNode(node)
    return
  }

  let current: Node | null = node
  let warned = false
  while (
    current &&
    current !== close &&
    (!container || current.parentNode === container)
  ) {
    const next = nextLogicalSibling(current)
    if (!isClaimedAnchor(current)) {
      if (!warned) {
        warned = true
        const mismatchContainer = container || current.parentElement
        if (mismatchContainer instanceof Element) {
          warnHydrationChildrenMismatch(mismatchContainer)
        }
      }
      removeHydrationNode(current, close)
    }
    current = next
  }

  if (close) {
    setCurrentHydrationNode(close)
  }
}

export function claimAnchor<T extends Node>(node: T): T {
  ;(node as Anchor).$vha = AnchorFlags.ANCHOR
  return node
}

export function claimUntrackedAnchor<T extends Node>(node: T): T {
  ;(node as Anchor).$vha = AnchorFlags.ANCHOR | AnchorFlags.UNTRACKED
  return node
}

export function isClaimedAnchor(node: Node | null | undefined): boolean {
  return !!node && !!((node as Anchor).$vha! & AnchorFlags.ANCHOR)
}

export function markUntrackedRange(
  from: Node | null,
  until: Node | null,
): void {
  for (let n = from; n && n !== until; n = n.nextSibling) {
    ;(n as Anchor).$vha! |= AnchorFlags.UNTRACKED
  }
}

let currentMismatch: Node | null = null

export function hydrateBlock<T extends Block>(fn: () => T, close?: Node): T {
  const prevStackLen = cursorStack.length
  const prevDepth = blockDepth++
  try {
    const block = fn()
    return currentMismatch ? finishMismatchRecovery(block, close) : block
  } catch (err) {
    restoreCursorStack(prevStackLen, prevDepth)
    throw err
  } finally {
    blockDepth = prevDepth
    if (currentMismatch) {
      currentMismatch = null
      setIsHydrating(true)
    }
  }
}

export function hydrateBlockWithErrorHandling(
  fn: Function,
  instance: GenericComponentInstance,
  type: ErrorCodes,
  args?: unknown[],
): any {
  const prevStackLen = cursorStack.length
  const prevDepth = blockDepth
  try {
    const block = callWithErrorHandlingOnce(fn, instance, type, args)
    return currentMismatch ? finishMismatchRecovery(block) : block
  } finally {
    restoreCursorStack(prevStackLen, prevDepth)
    if (currentMismatch) {
      currentMismatch = null
      setIsHydrating(true)
    }
  }
}

function finishMismatchRecovery<T extends Block>(block: T, close?: Node): T {
  const root = currentMismatch
  if (root && block) {
    if (isArray(block)) {
      const parent = root.parentNode!
      const next = root.nextSibling
      let i = block.indexOf(root) + 1
      if (__DEV__ && i === 0) {
        warn(
          `Hydration mismatch recovery: the recreated root is not a root of ` +
            `the block that reported it. This is likely a Vue internal bug.`,
        )
      }
      for (; i < block.length; i++) insert(block[i], parent, next)
      markUntrackedRange(root.nextSibling, next)
    }
    if (close) trimHydrationBoundary(close)
  }
  return block
}

export function markRecreatedNode<T extends Node>(node: T): T {
  ;(node as RecreatedNode).$rcn = 1
  return node
}

export function isRecreatedNode(node: Node | null | undefined): boolean {
  return !!node && (node as RecreatedNode).$rcn === 1
}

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
  if (node) updateLastLocatedLogicalChild(parent, node, text)
  return text
}

// Hydrate the sole text child of a text-only element (`txt()`), replacing
// mismatched non-text children and trimming any trailing unclaimed siblings.
export function hydrateTextChild(node: ParentNode): Node {
  const n = _child(node)
  if (!n) return node.appendChild(createTextNode())
  if (n.nodeType === 3) {
    if (n.nextSibling) cleanupHydrationTail(n.nextSibling, node)
    return n
  }
  if (!isRecreatedNode(node) && !isRecreatedNode(n)) {
    warnHydrationNodeMismatch(n, 'text node')
  }
  const text = markRecreatedNode(createTextNode())
  node.textContent = ''
  return node.appendChild(text)
}

export function warnHydrationChildrenMismatch(container: Element | null): void {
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
  const node = currentHydrationNode
  if (
    close &&
    node &&
    node !== close &&
    node !== close.nextSibling &&
    node.parentNode === close.parentNode &&
    !(close.compareDocumentPosition(node) & 4 /* DOCUMENT_POSITION_FOLLOWING */)
  ) {
    cleanupHydrationTail(node, undefined, close)
  }
}
