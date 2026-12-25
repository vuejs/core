import {
  EffectScope,
  type ShallowRef,
  getCurrentScope,
  setActiveSub,
  setCurrentScope,
} from '@vue/reactivity'
import { NO, invokeArrayFns, slotNotifiesBoundary } from '@vue/shared'
import { createComment, createTextNode } from './dom/node'
import {
  type Block,
  type BlockFn,
  EMPTY_BLOCK,
  type TransitionBlock,
  type TransitionOptions,
  type VaporTransitionHooks,
  createLazyAnchor,
  ensureLazyAnchor,
  findLastChild,
  hasMountedNode,
  insert,
  isValidSlot,
  registerNestedVDOMCleanup,
  remove,
} from './block'
import {
  type GenericComponentInstance,
  type MoveType,
  type SuspenseBoundary,
  type TransitionHooks,
  type VNode,
  currentInstance,
  restoreCurrentInstance,
  setCurrentInstance,
} from '@vue/runtime-dom'
import {
  type FallthroughOwner,
  type VaporComponent,
  type VaporComponentInstance,
  applyFallthroughAttrs,
  isVaporComponent,
} from './component'
import {
  RenderEffect,
  capturingBranch,
  setCapturingBranch,
} from './renderEffect'
import type { NodeRef } from './apiTemplateRef'
import { isFragmentRefEnabled } from './fragmentRefState'
import type { KeyContext } from './components/Transition'
import {
  type CommentAnchor,
  type HydrationCursor,
  claimUntrackedAnchor,
  exitHydrationCursor,
  hydrateBlock,
} from './dom/hydration'
import { isHydrating } from './dom/hydrationState'
import {
  type RenderContext,
  currentRenderContext,
  deriveNested,
  deriveSlotBoundary,
  withRenderContext,
} from './renderContext'
import { applyRootScopeIds } from './scopeId'
import { isScopeIdEnabled } from './scopeIdState'
import type { SlotBoundaryContext } from './slotBoundary'
import type { InteropDirsOwner } from './vdomInterop'
import {
  hydrateDynamicFragmentAnchor,
  hydrateSlotOutlet,
} from './dom/hydrateFragment'
import { isSlotFragmentEnabled } from './slotState'
import {
  type SlotResolutionState,
  disposeSlotResolution,
  isHoldingSlotContent,
  markSlotResolutionDirty,
  placeSlotContent,
  recheckSlotResolution,
  resolveExposedSlotNodes,
} from './slotFragment'
import {
  type VaporKeepAliveContext,
  getKeepAliveContext,
  isKeepAliveEnabled,
} from './keepAlive'
import {
  applyTransitionHooks,
  deferBranchUpdateDuringLeave,
  isTransitionDefined,
  isTransitionEnabled,
  isTransitionModeEnabled,
  isVaporTransition,
  isVaporTransitionGroup,
  isVaporTransitionHooks,
  removeBranchWithLeave,
} from './transition'
import {
  DYNAMIC,
  EVER_UPDATED,
  FOR,
  FOR_ITEM,
  FRAGMENT,
  KEYED,
  LEAVING,
  SLOT,
  SLOT_FLATTENED,
  SLOT_FRAGMENT,
  SLOT_OUTLET,
  SLOT_RESOLVER,
  SLOT_ROOT,
  SLOT_STATIC,
  SLOW_UPDATE,
  UNCACHED,
  VDOM,
  WAS_VALID,
} from './fragmentFlags'

export class VaporFragment<
  T extends Block = Block,
> implements TransitionOptions {
  /**
   * @internal fragment protocol flags. Role checks use a shared field instead
   * of class references so unused fragment implementations remain tree-shakable.
   */
  __vf: number
  $key?: any
  $transition?: VaporTransitionHooks | undefined
  $tkey?: any
  $ttype?: any
  $keyCtx?: KeyContext
  nodes: T
  vnode?: VNode | null
  anchor?: Node
  isBlockValid?: (componentAsValid?: boolean) => boolean
  // on an effective-root chain: the root-only scope ids of what it renders
  // next (see applyRootScopeIds)
  rootScopeIds?: string[]
  // a slot host: its content, in the DOM ahead of the fallback it exposes
  getContent?(): Block
  // an interop slot outlet's resolution state
  slotState?: SlotResolutionState
  // ...and the directives of a vdom parent: the record of the component
  // handing them down
  rootDirs?: InteropDirsOwner
  // a slot outlet: the slot's name, the stem of the keys Transition composes
  // under its branches (`_<name>`, `_<name>_fb`)
  slotName?: string
  insert?(
    parent: ParentNode,
    anchor: Node | null,
    parentSuspense?: SuspenseBoundary | null,
    transitionHooks?: TransitionHooks,
  ): void
  move?(
    parent: ParentNode,
    anchor: Node | null,
    moveType: MoveType,
    parentComponent?: VaporComponentInstance,
    parentSuspense?: SuspenseBoundary | null,
    transitionHooks?: TransitionHooks,
  ): void
  remove?(parent?: ParentNode, transitionHooks?: TransitionHooks): void
  hydrate?(...args: any[]): void
  /** @internal interop: patch this mounted vnode with a same-type successor */
  patchVNode?: (next: VNode) => void
  scope?: EffectScope
  /**
   * @internal the KeepAlive-owned input scope, paused while cached
   */
  inputScope?: EffectScope
  setRef?: (
    instance: VaporComponentInstance,
    ref: NodeRef,
    refFor: boolean,
    refKey: string | undefined,
  ) => void
  /** @internal resolved transition child type of the backing vnode */
  getTransitionType?: (this: VaporFragment) => any
  /** @internal live transition element of the backing vnode's subtree */
  getTransitionElement?: (this: VaporFragment) => Element | undefined
  /** @internal hands hooks applied after insertion to the backing vnode */
  syncTransitionHooks?: (this: VaporFragment) => void
  /** @internal elements of the vdom rows an outlet shows in a TransitionGroup,
   * nothing while it shows its vapor fallback */
  getGroupElements?: () => Element[] | undefined

  /** beforeMount: a fresh branch carries its transition hooks but is not
   * inserted yet */
  bm?: ((nodes: Block) => void)[]
  /** beforeUnmount */
  bum?: (() => void)[]
  /** beforeUpdate */
  bu?: ((nodes: Block) => void)[]
  /** updated */
  u?: ((nodes: Block) => void)[]

  constructor(nodes: T, flags: number = FRAGMENT) {
    this.nodes = nodes
    this.__vf = flags
  }
}

// Fragments whose content can (re-)render after the original synchronous
// render window — branch switches, deferred teleport children, interop slot
// re-renders — capture the ambient render context at construction so the
// deferred render can restore it. Fragments that only hold externally
// rendered content (ForFragment / ForBlock) stay on the lean base class:
// the for pipeline captures the context once per v-for instead.
export class RenderContextFragment<
  T extends Block = Block,
> extends VaporFragment<T> {
  readonly renderInstance: GenericComponentInstance | null = currentInstance
  readonly keepAliveCtx?: VaporKeepAliveContext | null
  // The context this fragment's content renders under. A slot outlet is built
  // under its own cell (see createSlot), so late renders create their DOM
  // under the outlet's context.
  ctx: RenderContext

  constructor(
    nodes: T,
    flags: number,
    // content below an element (its insertion parent) or in a Teleport
    nested?: ParentNode | true,
  ) {
    super(nodes, flags)
    const ctx = (this.ctx =
      isTransitionEnabled && nested
        ? nestedContentContext()
        : currentRenderContext)
    if (isKeepAliveEnabled) {
      const keepAliveCtx = (this.keepAliveCtx =
        getKeepAliveContext(currentInstance))
      if (keepAliveCtx) {
        this.__vf |= SLOW_UPDATE
        if (nested || flags & SLOT_OUTLET || keepAliveCtx.inUncachedBranch) {
          this.__vf |= UNCACHED
        }
      }
    }
    if (flags & (SLOT_ROOT | SLOT_FRAGMENT) || ctx.slotOwner) {
      this.__vf |= SLOW_UPDATE
    }
  }
}

// Whether a Transition or TransitionGroup is rendering its content: both take
// their children out of the fragments at its root, as in vdom.
function inTransitionContent(): boolean {
  if (!currentInstance) return false
  const type = currentInstance.type as VaporComponent
  return (
    (isTransitionDefined && isVaporTransition(type)) ||
    isVaporTransitionGroup(type)
  )
}

// The context of content that is no child of the Transition rendering it.
export function nestedContentContext(): RenderContext {
  return inTransitionContent()
    ? deriveNested(currentRenderContext, currentInstance!)
    : currentRenderContext
}

// A root position of that content: not below an element or in a Teleport.
export function isTransitionContentRoot(insertionParent?: ParentNode): boolean {
  return (
    !insertionParent &&
    inTransitionContent() &&
    currentRenderContext.nested !== currentInstance
  )
}

// ...of a Transition's: what is created there is its child, or part of it.
export function isTransitionChildRoot(insertionParent?: ParentNode): boolean {
  return (
    !insertionParent &&
    !!currentInstance &&
    isVaporTransition(currentInstance.type as VaporComponent) &&
    currentRenderContext.nested !== currentInstance
  )
}

export function runWithRenderCtx<R>(
  fragment: RenderContextFragment,
  fn: () => R,
  scope?: EffectScope,
): R {
  // content that is no cache position renders with the flag set
  if (isKeepAliveEnabled && fragment.__vf & UNCACHED) {
    const keepAliveCtx = fragment.keepAliveCtx!
    if (!keepAliveCtx.inUncachedBranch) {
      keepAliveCtx.inUncachedBranch = true
      try {
        return runWithRenderCtx(fragment, fn, scope)
      } finally {
        keepAliveCtx.inUncachedBranch = false
      }
    }
  }
  // Renders driven by the fragment's own render effect already run under its
  // instance; only out-of-effect renders (slot fallbacks, deferred branches,
  // async resolution) switch it.
  if (currentInstance === fragment.renderInstance) {
    if (!scope) return withRenderContext(fragment.ctx, fn)
    const prevScope = setCurrentScope(scope)
    try {
      return withRenderContext(fragment.ctx, fn)
    } finally {
      setCurrentScope(prevScope)
    }
  }
  const prevInstance = setCurrentInstance(fragment.renderInstance, scope)
  try {
    return withRenderContext(fragment.ctx, fn)
  } finally {
    restoreCurrentInstance(prevInstance)
  }
}

/**
 * The one construction point for a slot host's boundary context, shared by
 * SlotFragment and both vdom-interop slot hosts. `run` always comes from the
 * host fragment's render seam.
 */
export function createSlotBoundary(
  fragment: RenderContextFragment,
  markDirty: () => void,
  // the host's own hold (isHoldingSlotContent), on top of the enclosing
  // outlet's
  isHoldingContent?: () => boolean,
): SlotBoundaryContext {
  // Both Transition and TransitionGroup can hold content behind a fallback.
  const isHeld = !isTransitionEnabled
    ? NO
    : () => {
        const enclosing = fragment.ctx.slotBoundary
        return !!enclosing && enclosing.isHolding()
      }
  return {
    run: (fn, scope) => runWithRenderCtx(fragment, fn, scope),
    markDirty,
    isHolding: isHoldingContent ? () => isHoldingContent() || isHeld() : isHeld,
    isHeld,
  }
}

export class ForFragment extends VaporFragment<Block[]> {
  // Listeners fired when the v-for resets its items in one shot
  // (whole-list clear or full remount). Selectors hook in here via
  // `frag.onReset(selector.reset)` so they can drop their internal state in
  // O(1) instead of N per-item Map.delete calls.
  resetListeners?: (() => void)[]

  constructor(nodes: Block[]) {
    super(nodes, FOR)
  }

  onReset(fn: () => void): void {
    ;(this.resetListeners ||= []).push(fn)
  }
}

export class ForBlock extends EffectScope {
  readonly __vf: number = FOR_ITEM
  nodes: Block
  key: any

  itemRef: ShallowRef<any>
  keyRef: ShallowRef<any> | undefined
  indexRef: ShallowRef<number | undefined> | undefined

  constructor(
    nodes: Block,
    item: ShallowRef<any>,
    key: ShallowRef<any> | undefined,
    index: ShallowRef<number | undefined> | undefined,
    renderKey: any,
  ) {
    super(true)
    this.nodes = nodes
    this.itemRef = item
    this.keyRef = key
    this.indexRef = index
    this.key = renderKey
  }
}

// Whether a fragment's next branch renders detached: a slot outlet showing
// (or, out-in, leaving) a fallback under a Transition holds its own content
// and the slot roots under it; the outlet places them (slotFragment.ts).
function isBranchHeld(frag: DynamicFragment): boolean {
  return frag.__vf & SLOT_RESOLVER
    ? (frag as SlotFragment).boundary.isHolding()
    : !!(frag.__vf & SLOT_ROOT) && frag.ctx.slotBoundary!.isHolding()
}

// The scope of a no-scope branch whose component needs one after all (under a
// KeepAlive, or mounted by the interop). Detached: the fragment stops it, and
// DynamicEffect forwards pause/resume to it.
export function ensureCapturedScope(frag: DynamicFragment): EffectScope {
  return (frag.scope ||= new EffectScope(true))
}

export function stopDynamicScope(frag: DynamicFragment): void {
  const { scope, branchEffect } = frag
  if (scope) {
    frag.scope = undefined
    scope.stop()
  }
  if (branchEffect) {
    frag.branchEffect = undefined
    branchEffect.stop()
  }
}

// Without a branch scope, a component the branch rendered is unmounted here.
function disposeBranch(frag: DynamicFragment): void {
  const { nodes, scope } = frag
  stopDynamicScope(frag)
  if (!scope && isVaporComponent(nodes) && nodes.scope.active) remove(nodes)
}

function invokeBranch(
  frag: DynamicFragment,
  render: BlockFn,
  renderArg: any,
  capture: boolean,
): Block {
  if (!capture) return render(renderArg) || EMPTY_BLOCK
  const prevScope = setCurrentScope(undefined)
  const prevCaptured = capturingBranch
  setCapturingBranch(frag)
  try {
    return render(renderArg) || EMPTY_BLOCK
  } finally {
    setCapturingBranch(prevCaptured)
    setCurrentScope(prevScope)
  }
}

export class DynamicEffect extends RenderEffect {
  frag: DynamicFragment

  constructor(frag: DynamicFragment) {
    super()
    this.frag = frag
  }

  pause(): void {
    super.pause()
    const { branchEffect, scope } = this.frag
    if (branchEffect) branchEffect.pause()
    if (scope) scope.pause()
  }

  resume(): void {
    super.resume()
    const { branchEffect, scope } = this.frag
    if (branchEffect) branchEffect.resume()
    if (scope) scope.resume()
  }

  stop(): void {
    super.stop()
    disposeBranch(this.frag)
  }
}

export class DynamicFragment extends RenderContextFragment {
  anchor: Node = undefined!
  scope: EffectScope | undefined = undefined
  // the only effect of a no-scope branch, see `capturingBranch`
  branchEffect?: RenderEffect
  // Key of the branch update() is heading to; undefined until the first
  // branch renders. Written before the leave/defer scheduling, so an update
  // that targets the in-flight key during a leave is a no-op rather than a
  // revival of the outgoing branch.
  current: any = undefined
  // The user-facing key of the current branch: the branch key itself for
  // keyed fragments, or the `:key` a dynamic component carries next to its
  // resolved-component identity. KeepAlive caches by it and Transition reads
  // it as the default key of the branch root.
  branchKey: any = undefined
  // Owned by the Transition module (deferBranchUpdateDuringLeave /
  // removeBranchWithLeave); the core update pipeline never touches it.
  pending?: {
    render?: BlockFn
    key: any
    noScope: boolean
    branchKey?: any
    renderArg?: any
    // key mounted when the first update was deferred
    prevKey?: any
  }
  // Debug text for the runtime anchor comment, dev builds only. Never a
  // category signal: everything hydration branches on lives in `__vf`.
  anchorLabel?: string
  /** hydration: this `v-if` branch's SSR range start marker */
  hydrationStart?: CommentAnchor | null
  // The owner whose attrs this fragment's branches take, set when the fragment
  // sits on its fallthrough root chain. Applied inside the branch render ctx so
  // created effects capture the correct instance and land in branch scopes; its
  // presence also forces scopes for compiler-proven no-scope branches.
  fallthrough?: FallthroughOwner
  constructor(
    // subtype bits only (SLOT_FRAGMENT, SLOT_STATIC...); the class
    // invariant DYNAMIC is added here so it cannot be forgotten
    flags: number = 0,
    anchorLabel?: string,
    keyed: boolean = false,
    slotRoot: boolean = false,
    adoptAnchor?: Node | null,
    insertionParent?: ParentNode,
  ) {
    super(
      EMPTY_BLOCK,
      DYNAMIC |
        flags |
        (keyed ? KEYED : 0) |
        (isSlotFragmentEnabled && slotRoot && currentRenderContext.slotBoundary
          ? SLOT_ROOT
          : 0),
      insertionParent,
    )
    if (__DEV__) this.anchorLabel = anchorLabel
    if (
      !isHydrating &&
      ((adoptAnchor && adoptAnchor.nodeType === 8) ||
        (isSlotFragmentEnabled && !!(flags & SLOT_RESOLVER)) ||
        (__DEV__ &&
          !insertionParent &&
          (flags & (SLOT | SLOT_STATIC)) === SLOT))
    ) {
      this.anchor = resolveFragmentAnchor(adoptAnchor, anchorLabel)
    }
  }

  update(
    render?: BlockFn,
    key: any = render,
    noScope: boolean = false,
    branchKey?: any,
    renderArg?: any,
  ): void {
    const everUpdated = this.__vf & EVER_UPDATED
    this.__vf |= EVER_UPDATED
    if (key === this.current) {
      // On initial hydration, `key === current` means `render` is empty,
      // so this fragment hydrates as empty content. A SlotFragment claims
      // its SSR anchor itself: updateSlot owns its hydration timing.
      if (isHydrating && !(this.__vf & SLOT_RESOLVER)) {
        hydrateDynamicFragmentAnchor(this, true)
      }
      return
    }

    if (
      (noScope || !render) &&
      !isHydrating &&
      !(this.__vf & SLOW_UPDATE) &&
      !(isTransitionEnabled && this.$transition) &&
      !(isScopeIdEnabled && this.rootScopeIds) &&
      !this.fallthrough &&
      !this.bm &&
      !this.bu &&
      !this.u &&
      currentInstance === this.renderInstance &&
      this.ctx === currentRenderContext
    ) {
      updateDynamicFast(this, render, key, branchKey, renderArg)
      return
    }

    updateDynamicSlow(
      this,
      render,
      key,
      noScope,
      branchKey,
      renderArg,
      everUpdated,
    )
  }

  renderBranch(
    render: BlockFn | undefined,
    transition: VaporTransitionHooks | undefined,
    parent: ParentNode | null,
    key: any,
    noScope: boolean,
    notifyUpdated: boolean,
    removePrevious?: () => void,
    branchKey?: any,
    renderArg?: any,
  ): void {
    this.branchKey = this.__vf & KEYED ? key : branchKey
    if (render) {
      // A compiler-proven no-scope branch skips allocating its own EffectScope,
      // but attrs fallthrough still requires branch-owned cleanup.
      const useScope = !noScope || !!this.fallthrough
      const keepAliveCtx =
        isKeepAliveEnabled && !(this.__vf & UNCACHED) ? this.keepAliveCtx : null
      if (keepAliveCtx) {
        keepAliveCtx.runBranchRender(
          this,
          () =>
            renderDynamicNodes(
              this,
              render,
              useScope,
              parent,
              transition,
              renderArg,
            ),
          useScope,
          removePrevious,
        )
      } else {
        this.scope = useScope ? new EffectScope() : undefined
        renderDynamicNodes(
          this,
          render,
          useScope,
          parent,
          transition,
          renderArg,
        )
      }

      if (isScopeIdEnabled) applyRootScopeIds(this.nodes, this.rootScopeIds)

      if (parent) {
        // a branch rendered under a pending boundary enters on its reveal
        insert(this.nodes, parent, this.anchor, this.ctx.suspense)
        if (keepAliveCtx) keepAliveCtx.cacheBlock()
      }
    } else {
      this.nodes = EMPTY_BLOCK
      if (isKeepAliveEnabled && removePrevious) removePrevious()
    }

    if (notifyUpdated) {
      // a slot root reports its validity flips to the enclosing outlet
      if (
        isSlotFragmentEnabled &&
        this.__vf & SLOT_ROOT &&
        isValidSlot(this) !== !!(this.__vf & WAS_VALID)
      ) {
        this.ctx.slotBoundary!.markDirty()
      }
      if (this.u) invokeArrayFns(this.u, this.nodes)
    }
  }
}

function updateDynamicFast(
  frag: DynamicFragment,
  render: BlockFn | undefined,
  key: any,
  branchKey: any,
  renderArg: any,
): void {
  const prevNodes = frag.nodes
  const wasMounted = frag.current !== undefined
  frag.current = key
  frag.branchKey = frag.__vf & KEYED ? key : branchKey
  const anchor = frag.anchor
  if (!wasMounted && !anchor && !render) return
  let canReplace = false
  let parent: ParentNode | null = null
  let nextSibling: Node | null = null
  if (wasMounted || anchor) {
    canReplace =
      wasMounted &&
      !anchor &&
      !frag.scope &&
      !frag.branchEffect &&
      prevNodes instanceof Node &&
      !(isTransitionEnabled && (prevNodes as TransitionBlock).$transition)
    if (canReplace) {
      parent = (prevNodes as Node).parentNode
    } else if (anchor) {
      parent = anchor.parentNode
      nextSibling = anchor
    } else {
      const last = findLastChild(prevNodes)
      if (last) {
        parent = last.parentNode
        nextSibling = last.nextSibling
      }
    }
  }
  const prevSub = setActiveSub()
  let rendered = false
  try {
    if (!render) {
      if (wasMounted) {
        if (canReplace && parent) {
          parent.replaceChild(
            (frag.anchor = resolveFragmentAnchor(undefined, frag.anchorLabel)),
            prevNodes as Node,
          )
        } else {
          if (parent && !anchor) createLazyAnchor(frag, parent, nextSibling)
          stopDynamicScope(frag)
          remove(prevNodes, parent || undefined)
        }
      }
      frag.nodes = EMPTY_BLOCK
      return
    }
    if (!canReplace && wasMounted) {
      stopDynamicScope(frag)
      remove(prevNodes, parent || undefined)
    }
    const nodes = invokeBranch(frag, render, renderArg, true)
    frag.nodes = nodes
    rendered = true
    if (parent) {
      if (canReplace && nodes instanceof Node) {
        parent.replaceChild(nodes, prevNodes as Node)
      } else {
        if (canReplace) {
          nextSibling = (prevNodes as Node).nextSibling
          parent.removeChild(prevNodes as Node)
        }
        insert(nodes, parent, nextSibling, frag.ctx.suspense)
        if (!anchor && !hasMountedNode(nodes)) {
          ensureLazyAnchor(frag, parent, nextSibling)
        }
      }
    }
  } finally {
    setActiveSub(prevSub)
    if (!rendered && !canReplace && parent && !frag.anchor) {
      createLazyAnchor(frag, parent, nextSibling)
    }
  }
}

function updateDynamicSlow(
  frag: DynamicFragment,
  render: BlockFn | undefined,
  key: any,
  noScope: boolean,
  branchKey: any,
  renderArg: any,
  everUpdated: number,
): void {
  const prevKey = frag.current
  const wasMounted = prevKey !== undefined
  frag.current = key
  const prevSub = setActiveSub()
  try {
    // Materialize a lazy anchor on the first update.
    if (
      !frag.anchor &&
      wasMounted &&
      !isHydrating &&
      !(frag.__vf & SLOT_STATIC)
    ) {
      ensureLazyAnchor(frag)
    }
    const anchor = frag.anchor
    // without an anchor the branch renders detached: the creator inserts it
    const liveParent = anchor && !isHydrating ? anchor.parentNode : null
    // a held slot root renders detached; its outlet places the branch
    const parent =
      isTransitionEnabled &&
      isSlotFragmentEnabled &&
      liveParent &&
      isBranchHeld(frag)
        ? null
        : liveParent
    // Every update after the mount-time render brackets its hooks; see the
    // `EVER_UPDATED` flag.
    const isUpdate = wasMounted || (!!everUpdated && !isHydrating)
    if (isUpdate) {
      if (isSlotFragmentEnabled && frag.__vf & SLOT_ROOT) {
        if (isValidSlot(frag)) frag.__vf |= WAS_VALID
        else frag.__vf &= ~WAS_VALID
      }
      if (frag.bu) invokeArrayFns(frag.bu, frag.nodes)
    }
    const transition = isTransitionEnabled ? frag.$transition : undefined
    // currently leaving: defer mounting the next branch until
    // the leave finishes. A branch rendering out of the DOM (a held slot
    // root) is in nobody's way.
    if (
      isTransitionModeEnabled &&
      transition &&
      parent &&
      isVaporTransitionHooks(transition) &&
      deferBranchUpdateDuringLeave(
        frag,
        render,
        key,
        noScope,
        branchKey,
        prevKey,
        renderArg,
      )
    ) {
      return
    }

    let removePrevious: (() => void) | undefined
    // rendering past a leave of its own (unpaired): the root that left
    // finishes where it is, the fragment goes on without it
    if (isTransitionModeEnabled && frag.__vf & LEAVING) {
      frag.__vf &= ~LEAVING
      frag.pending = undefined
    } else if (wasMounted) {
      const previous = frag.nodes
      disposeBranch(frag)
      if (
        isTransitionModeEnabled &&
        transition &&
        parent &&
        isVaporTransitionHooks(transition) &&
        removeBranchWithLeave(
          frag,
          transition,
          parent,
          render,
          key,
          noScope,
          branchKey,
          renderArg,
        )
      ) {
        // out-in: the next branch mounts after the leave finishes.
        return
      }
      if (
        isKeepAliveEnabled &&
        !(frag.__vf & UNCACHED) &&
        frag.keepAliveCtx &&
        frag.keepAliveCtx.shouldDeferRemoval(frag)
      ) {
        removePrevious = () => remove(previous, liveParent || undefined)
      } else {
        remove(previous, liveParent || undefined)
      }
    }

    frag.renderBranch(
      render,
      // in-out leave may have swapped in the hooks for the incoming branch
      isTransitionModeEnabled ? transition && frag.$transition : transition,
      parent,
      key,
      noScope,
      isUpdate,
      removePrevious,
      branchKey,
      renderArg,
    )
  } finally {
    setActiveSub(prevSub)
  }

  if (isHydrating && !(frag.__vf & SLOT_RESOLVER)) {
    hydrateDynamicFragmentAnchor(frag, render == null)
  }
}

function renderDynamicNodes(
  frag: DynamicFragment,
  render: BlockFn,
  useScope: boolean,
  parent: ParentNode | null,
  transition: VaporTransitionHooks | undefined,
  renderArg?: any,
): void {
  const capture = !useScope && !(frag.__vf & SLOT_FRAGMENT)
  try {
    frag.nodes = runWithRenderCtx(
      frag,
      () => {
        const nodes = isHydrating
          ? hydrateBlock(() => invokeBranch(frag, render, renderArg, capture))
          : invokeBranch(frag, render, renderArg, capture)
        // (Re-)apply fallthrough attrs for the new branch inside the
        // render ctx, before insertion. Disconnected renders are skipped
        // on purpose: the enclosing application traverses into them and
        // owns their first application.
        if (parent && frag.fallthrough) {
          applyFallthroughAttrs(nodes, frag.fallthrough, frag.scope)
        }
        return nodes
      },
      useScope ? frag.scope : undefined,
    )
  } finally {
    if (isTransitionEnabled && transition) {
      frag.$transition = applyTransitionHooks(frag.nodes, transition, frag)
    }
  }
  if (frag.bm) invokeArrayFns(frag.bm, frag.nodes)
}

// SlotFragment must live in the same module as DynamicFragment: `extends`
// reads the base class binding at module evaluation time, and fragment.ts
// sits inside a module cycle (block → component → componentSlots → fragment),
// so a class hoisted into another module can hit the base class before it is
// initialized depending on entry order.
export class SlotFragment
  extends DynamicFragment
  implements SlotResolutionState
{
  disposed?: boolean
  activeFallback?: Block | null
  fallbackScope?: EffectScope
  fallbackDirty?: boolean
  lastNodesValid?: boolean
  held?: SlotResolutionState['held']
  pendingRecheck?: boolean
  isReconciling?: boolean
  private content: Block = EMPTY_BLOCK
  refUpdates?: (() => void)[]
  fallback?: BlockFn
  isUpdating?: boolean
  readonly ownerScope?: EffectScope
  readonly boundary: SlotBoundaryContext
  // content renders under the outlet context plus this boundary
  private readonly contentCtx: RenderContext
  readonly notifyParent?: () => void

  constructor(
    flags: number = 0,
    adoptAnchor?: Node | null,
    insertionParent?: ParentNode,
    flattened: number = 0,
  ) {
    super(
      SLOT_FRAGMENT | SLOT_RESOLVER | flattened,
      __DEV__ ? 'slot' : undefined,
      false,
      false,
      adoptAnchor,
      insertionParent,
    )
    this.ownerScope = getCurrentScope()
    if (this.ctx.slotBoundary && slotNotifiesBoundary(flags)) {
      this.notifyParent = this.ctx.slotBoundary.markDirty
    }
    this.boundary = createSlotBoundary(
      this,
      () => markSlotResolutionDirty(this),
      isTransitionEnabled ? () => isHoldingSlotContent(this) : undefined,
    )
    this.contentCtx = deriveSlotBoundary(this.ctx, this.boundary)
  }

  renderBranch(
    render: BlockFn | undefined,
    transition: VaporTransitionHooks | undefined,
    parent: ParentNode | null,
    key: any,
    noScope: boolean,
    notifyUpdated: boolean,
    removePrevious?: () => void,
    branchKey?: any,
    renderArg?: any,
  ): void {
    super.renderBranch(
      render,
      transition,
      parent,
      key,
      noScope,
      notifyUpdated,
      removePrevious,
      branchKey,
      renderArg,
    )
    // A deferred branch render (Transition out-in) lands after updateContent
    // captured `content`; re-capture and re-resolve so the exposed block and
    // the fallback decision follow the branch that actually rendered.
    if (!this.isUpdating) {
      this.content = this.nodes
      recheckSlotResolution(this)
    }
  }

  insert(
    parent: ParentNode,
    anchor: Node | null,
    parentSuspense?: SuspenseBoundary | null,
  ): void {
    this.disposed = false
    placeSlotContent(this, parent, anchor, parentSuspense)
  }

  move(
    parent: ParentNode,
    anchor: Node | null,
    moveType: MoveType,
    parentComponent?: VaporComponentInstance,
    parentSuspense?: SuspenseBoundary | null,
  ): void {
    placeSlotContent(
      this,
      parent,
      anchor,
      parentSuspense,
      moveType,
      parentComponent,
    )
  }

  remove(parent?: ParentNode): void {
    this.disposed = true
    remove(this.content, parent)
    disposeSlotResolution(this, parent)
  }

  // @internal shared with hydrateSlotOutlet
  updateContent(render: BlockFn | undefined, key: any): void {
    // update() operates on this.nodes, but while fallback is active `nodes`
    // points at the fallback block. Aim it at the content branch so the base
    // pipeline re-renders content, then capture the result back; the
    // subsequent recheckSlotResolution decides what `nodes` exposes
    // (syncNodes).
    const exposed = this.nodes
    this.nodes = this.content
    this.update(render, key)
    this.content = this.nodes
    // out-in: the leaving fallback stays exposed until its leave ends
    if (isTransitionModeEnabled && this.held === 'leaving') this.nodes = exposed
  }

  updateSlot(
    render?: BlockFn,
    fallback?: BlockFn,
    key: any = render || fallback,
  ): void {
    this.fallback = fallback
    // An empty slot is still a branch for Transition's in-out sequencing.
    const slotRender = render
      ? () => withRenderContext(this.contentCtx, render)
      : () => EMPTY_BLOCK
    this.isUpdating = true
    try {
      if (isHydrating) {
        hydrateSlotOutlet(this, slotRender, key)
      } else {
        this.updateContent(slotRender, key)
        recheckSlotResolution(this)
      }
    } finally {
      this.pendingRecheck = false
      this.isUpdating = false
    }
  }

  getContent(): Block {
    return this.content
  }

  getParentNode(): ParentNode | null {
    return this.anchor ? this.anchor.parentNode : null
  }

  getAnchor(): Node | null {
    return this.anchor || null
  }

  isContentValid(): boolean {
    return isValidSlot(this.content)
  }

  syncNodes(): void {
    this.nodes = resolveExposedSlotNodes(this)
    if (isFragmentRefEnabled && this.refUpdates) {
      const prevSub = setActiveSub()
      try {
        invokeArrayFns(this.refUpdates)
      } finally {
        setActiveSub(prevSub)
      }
    }
  }
}

/**
 * Adopt the template `<!>` placeholder passed through the insertion state as
 * the fragment anchor instead of creating (and later inserting) a runtime
 * anchor. Restricted to comments: adopting any other node would remove user
 * DOM on removeFragment. Callers detect adoption by identity: the returned
 * node is the adopted anchor iff it equals the passed one.
 */
export function resolveFragmentAnchor(
  adopt?: Node | null,
  anchorLabel?: string,
): Node {
  if (adopt && adopt.nodeType === 8 /* Comment */) {
    if (__DEV__ && anchorLabel) (adopt as Comment).data = anchorLabel
    return claimUntrackedAnchor(adopt)
  }
  return claimUntrackedAnchor(
    __DEV__ && anchorLabel ? createComment(anchorLabel) : createTextNode(),
  )
}

/**
 * Shared tail for every block-creating API (`createIf`, `createFor`,
 * `createKeyedFragment`, `createDynamicComponent`, slot outlets): the block is
 * built, now hand it over to the scope that asked for it.
 *
 * Client render: insert it at the captured insertion point, unless it adopted
 * that point's `<!>` placeholder as its own anchor and therefore already
 * rendered in place. Hydration: there is nothing to insert — the block adopted
 * server nodes where they already stood — so hand back the cursor instead.
 *
 * Site-specific hydration work (claiming a leftover `<!---->`, advancing past
 * an anchor, running an interop fragment's `hydrate()`) belongs *before* this
 * call, guarded by `isHydrating`; keeping it out of here avoids allocating a
 * callback on the client-render path, which never needs one.
 */
export function finishBlockCreation(
  block: Block,
  anchor: Node | undefined,
  cursor: HydrationCursor,
  insertionParent: ParentNode | undefined,
  insertionAnchor: Node | null | undefined,
  /** force insertion even when the anchor was adopted (custom element slots) */
  force?: boolean,
): void {
  if (isHydrating) {
    exitHydrationCursor(cursor)
  } else if (
    insertionParent &&
    // append inserts capture no anchor and a block may have none of its own:
    // only a non-null match is an adopted placeholder
    (force || !insertionAnchor || anchor !== insertionAnchor)
  ) {
    insert(block, insertionParent, insertionAnchor)
  }
  if (insertionParent) registerNestedVDOMCleanup(block)
}

export function isFragment(val: unknown): val is VaporFragment {
  return !!(val && (val as any).__vf)
}

export type InteropFragment<T extends Block = Block> =
  RenderContextFragment<T> & {
    vnode: VNode | null
  }

export function isInteropFragment(val: unknown): val is InteropFragment {
  return !!(val && (val as any).__vf & VDOM)
}

export function isSlotOutletFragment(val: unknown): boolean {
  return !!(val && (val as any).__vf & SLOT_OUTLET)
}

/**
 * A slot outlet, vapor or vdom-fed, at a root position of a Vapor
 * Transition's content, which vdom flattens into the Transition's child.
 */
export function isFlattenedSlotFragment(val: unknown): boolean {
  return (
    !!val &&
    ((val as any).__vf & (SLOT_OUTLET | SLOT_FLATTENED)) ===
      (SLOT_OUTLET | SLOT_FLATTENED)
  )
}

// A slot outlet ends the effective-root chain, as a fragment root in vdom,
// unless vdom flattens it into a Transition's child. A vdom-fed one always
// does: what it renders is vdom's to root.
export function endsRootChain(frag: VaporFragment): boolean {
  const vf = frag.__vf
  return (
    !!(vf & SLOT_OUTLET) &&
    (vf & (SLOT | SLOT_FLATTENED)) !== (SLOT | SLOT_FLATTENED)
  )
}

export function isDynamicFragment(val: unknown): val is DynamicFragment {
  return !!(val && (val as any).__vf & DYNAMIC)
}

/**
 * The key a fragment hands to its branch root as default: a declared key
 * (static key on a dynamic component) or the current branch key (keyed
 * fragment, dynamic component `:key`, v-if branch index).
 */
export function getFragmentKey(frag: VaporFragment): any {
  return frag.$key ?? (frag as DynamicFragment).branchKey
}

export function isForFragment(val: unknown): val is ForFragment {
  return !!(val && (val as any).__vf & FOR)
}

export function isForBlock(val: unknown): val is ForBlock {
  return !!(val && (val as any).__vf & FOR_ITEM)
}

export function isVaporSlotOutlet(val: unknown): val is DynamicFragment {
  return !!(val && (val as any).__vf & SLOT)
}
