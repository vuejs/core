import { EffectScope, getCurrentScope, setActiveSub } from '@vue/reactivity'
import {
  MismatchTypes,
  MoveType,
  type SchedulerJob,
  SchedulerJobFlags,
  type SuspenseBoundary,
  type TeleportProps,
  type TeleportTargetElement,
  isMismatchAllowed,
  isTeleportDeferred,
  isTeleportDisabled,
  logMismatchError,
  popWarningContext,
  pushWarningContext,
  queuePostFlushCb,
  queuePostRenderEffect,
  resolveTeleportTarget,
  restoreCurrentInstance,
  setCurrentInstance,
  warn,
} from '@vue/runtime-dom'
import { type BlockFn, insert, move, remove } from '../block'
import {
  createComment,
  createTextNode,
  parentNode,
  querySelector,
} from '../dom/node'
import { type VaporComponentInstance, ensureSetupBoundary } from '../component'
import { type RawProps, resolveDynamicProps } from '../componentProps'
import { renderEffect } from '../renderEffect'
import { isString } from '@vue/shared'
import {
  RenderContextFragment,
  nestedContentContext,
  resolveFragmentAnchor,
} from '../fragment'
import {
  advanceHydrationNode,
  claimAnchor,
  currentHydrationNode,
  hydrateBlock,
  insertMissingRange,
  isComment,
  isHydrating,
  runWithoutHydration,
  setCurrentHydrationNode,
  trimHydrationBoundary,
} from '../dom/hydration'
import type { DefineVaporSetupFnComponent } from '../apiDefineComponent'
import type { RawSlots } from '../componentSlots'
import { applyTransitionHooks, isTransitionEnabled } from '../transition'
import {
  type TeleportHost,
  earlyHost,
  enableTeleport,
  setEarlyHost,
  stopWaiting,
  waitForConnect,
} from '../teleport'
import { registerCssVarOutlet } from '../helpers/useCssVars'
import { TELEPORT } from '../fragmentFlags'
import { isSuspenseEnabled } from '../suspense'
import { isKeepAliveEnabled } from '../keepAlive'
import { isInteropEnabled } from '../vdomInteropState'
import { inOnce } from '../once'
import { currentRenderContext } from '../renderContext'
import { runVdomOwnerContent } from '../vdomSlotOwner'

const VaporTeleportImpl = {
  name: 'VaporTeleport',
  __isTeleport: true,
  __vapor: true,

  process(
    props: RawProps,
    slots?: RawSlots | null,
    adoptAnchor?: Node,
  ): TeleportFragment {
    return new TeleportFragment(props, slots, adoptAnchor)
  },
}

const enum TeleportMountLocation {
  None,
  Main,
  Target,
}

// set while a deferred disabled teleport mounts its main-view content: vdom
// creates that content in the deferred mount, so teleports in it keep their
// queued mount
let deferredContent = 0

export class TeleportFragment extends RenderContextFragment {
  anchor?: Node
  // @internal shared with hydrateTeleport
  resolvedProps?: TeleportProps
  private rawSlots?: RawSlots | null
  isDisabled?: boolean
  private readonly childrenScope = getCurrentScope()
  // The scope of the children, set once they are rendered (the
  // DynamicFragment branch scope, and the same field name).
  scope?: EffectScope

  target?: ParentNode | null
  targetAnchor?: Node | null
  targetStart?: Node | null

  placeholder?: Node
  // Where the children are mounted: before the main-view anchor or before
  // the target anchor. @internal shared with hydrateTeleport
  location: TeleportMountLocation = TeleportMountLocation.None
  // The container they are mounted in. Kept: an anchor can leave the DOM
  // (`normalize()` drops empty text nodes). @internal
  container?: ParentNode

  private mountToTargetJob?: SchedulerJob
  connectHost?: TeleportHost
  private parentSuspense?: SuspenseBoundary | null

  constructor(props: RawProps, slots?: RawSlots | null, adoptAnchor?: Node) {
    super([], TELEPORT)
    this.rawSlots = slots
    // as vdom: teleported children are no KeepAlive cache position, nor the
    // child of a Transition
    if (isKeepAliveEnabled && this.keepAliveCtx) this.uncached = true
    if (isTransitionEnabled) this.ctx = nestedContentContext()
    // When hydrating, hydrate() adopts the server-rendered markers instead.
    if (!isHydrating) {
      // the main-view end anchor can adopt the template `<!>` placeholder the
      // teleport was anchored to, saving a runtime node
      this.anchor = resolveFragmentAnchor(adoptAnchor, 'teleport end')
      // created here rather than in insert(): a template ref on a teleport is
      // read right after createComponent returns, which is before insert()
      // runs for a teleport at the root of a template.
      this.placeholder = __DEV__
        ? createComment('teleport start')
        : createTextNode()
    }

    renderEffect(() => {
      const prevTo = this.resolvedProps && this.resolvedProps.to
      const wasDisabled = this.isDisabled
      // Every prop is resolved, as in vdom's render: enumerating the sources
      // also tracks a key that a `v-bind` object gains later.
      this.resolvedProps = resolveDynamicProps(props) as any as TeleportProps

      this.isDisabled = isTeleportDisabled(this.resolvedProps!)
      if (
        wasDisabled !== this.isDisabled ||
        (!this.isDisabled && prevTo !== this.resolvedProps.to)
      ) {
        this.handlePropsUpdate()
      }
    })

    if (!isHydrating) this.claimTargetOrder()
  }

  /**
   * vdom mounts a teleport into its target when the teleport is created, or
   * queues that mount then (`defer`, a pending suspense), so teleports to the
   * same target follow creation order. Here the mount comes later: on block
   * insertion for a teleport at a template root, after render for one inside
   * an element. Claim the place in creation order now: the queued mount, or
   * the target anchors the content is later mounted before.
   */
  private claimTargetOrder(): void {
    const props = this.resolvedProps!
    if (
      isTeleportDeferred(props) ||
      (__FEATURE_SUSPENSE__ &&
        isSuspenseEnabled &&
        this.ctx.suspense &&
        this.ctx.suspense.pendingBranch)
    ) {
      // queued again on insertion, the same job keeps its place
      this.queueTargetUpdate()
      return
    }
    // a target not found yet (rendered by the same template) is resolved,
    // with its warning, at mount time
    const target = this.findTarget()
    if (target) {
      // vdom creates the children with the teleport too: a teleport nested
      // in them claims its place right after this one, not after teleports
      // created later. A disabled teleport mounts them before it takes its
      // own place.
      if (this.isDisabled) this.initChildren()
      this.prepareTargetAnchors(target)
      this.initChildren()
    }
  }

  // the target if it is there, without the warnings of a mount
  private findTarget(): ParentNode | null | undefined {
    const to = this.resolvedProps!.to
    return (isString(to) ? querySelector(to) : to) as ParentNode | null
  }

  get parent(): ParentNode | null {
    return this.anchor ? parentNode(this.anchor) : null
  }

  // The slot renders once: a teleport's children never re-render as a whole.
  // @internal shared with hydrateTeleport
  initChildren(): void {
    if (this.scope) return
    const instance = this.renderInstance as VaporComponentInstance | null
    const prevInstance = setCurrentInstance(instance, this.childrenScope)
    // Deferred init can run after the owner mounted, but the first render of
    // the children is still part of the mount and must not run update hooks.
    const prevUpdating = instance ? instance.isUpdating : false
    if (instance) instance.isUpdating = true
    // what the slot reads outside its own effects (v-once content) is no
    // dependency of the effect the children are created in
    const prevSub = setActiveSub()
    // What a render effect created here does besides rendering: the owner's
    // setup boundary, the warning context and, under a vdom owner, its render
    // window. None of it under v-once, where no effect is created.
    const asEffect = !inOnce
    if (asEffect && instance && !currentRenderContext.slotOwner) {
      ensureSetupBoundary(instance)
    }
    if (__DEV__ && asEffect && instance) pushWarningContext(instance)
    try {
      const scope = (this.scope = new EffectScope())
      const render = this.rawSlots && (this.rawSlots.default as BlockFn)
      if (render) {
        const run = isHydrating ? () => hydrateBlock(render) : render
        this.nodes =
          (isInteropEnabled && asEffect && instance && !instance.vapor
            ? runVdomOwnerContent(instance, () =>
                this.runWithRenderCtx(run, scope),
              )
            : this.runWithRenderCtx(run, scope)) || []
      }
      const owner = (this.ctx.slotOwner ||
        instance) as VaporComponentInstance | null
      if (owner && owner.applyCssVars) {
        registerCssVarOutlet(owner, this)
        owner.applyCssVars(this.nodes)
      }
    } finally {
      if (__DEV__ && asEffect && instance) popWarningContext()
      setActiveSub(prevSub)
      if (instance) instance.isUpdating = prevUpdating
      restoreCurrentInstance(prevInstance)
    }
  }

  private mount(
    parent: ParentNode,
    anchor: Node | null,
    location: TeleportMountLocation.Main | TeleportMountLocation.Target,
  ) {
    if (this.location !== TeleportMountLocation.None) {
      // as vdom: moving a teleport's children applies no transition
      move(this.nodes, parent, anchor, MoveType.REORDER)
    } else {
      if (isTransitionEnabled && this.$transition) {
        applyTransitionHooks(this.nodes, this.$transition, this)
      }
      insert(this.nodes, parent, anchor)
    }
    this.location = location
    this.container = parent
  }

  private prepareTargetAnchors(target: ParentNode): void {
    // the first mount into a target, or the target changed: as vdom, the
    // anchors move with the children
    if (!this.targetAnchor || parentNode(this.targetAnchor) !== target) {
      insert((this.targetStart ||= createTextNode('')), target)
      insert((this.targetAnchor ||= createTextNode('')), target)
    }
  }

  private prepareTarget(
    target: ParentNode | null = resolveTeleportTarget(
      this.resolvedProps!,
      querySelector,
    ),
  ): ParentNode | null {
    this.target = target
    if (target) {
      this.prepareTargetAnchors(target)
    }
    return target
  }

  private queueTargetUpdate(): void {
    // Reuse one queued mount job per Teleport instance so repeated
    // updates in the same flush don't enqueue duplicate target mounts.
    // If the previous job was disposed during unmount, recreate it.
    if (
      !this.mountToTargetJob ||
      this.mountToTargetJob.flags! & SchedulerJobFlags.DISPOSED
    ) {
      this.mountToTargetJob = () => {
        this.mountToTargetJob = undefined
        stopWaiting(this)
        // State may have changed before the post-flush job runs. A job
        // queued on creation may run before the teleport is inserted:
        // insertion queues it again.
        if (this.anchor && this.parent) this.mountQueued()
      }
    }
    queuePostRenderEffect(
      this.mountToTargetJob,
      undefined,
      this.parentSuspense !== undefined
        ? this.parentSuspense
        : (__FEATURE_SUSPENSE__ && isSuspenseEnabled && this.ctx.suspense) ||
            null,
    )
  }

  // the queued mount, into `target` when it is already resolved
  private mountQueued(target?: ParentNode): void {
    if (this.isDisabled) {
      // a mount a pending boundary held back
      if (
        __FEATURE_SUSPENSE__ &&
        isSuspenseEnabled &&
        this.location === TeleportMountLocation.None
      ) {
        this.initChildren()
        this.mount(this.parent!, this.anchor!, TeleportMountLocation.Main)
      }
      if (target || !this.targetAnchor) this.prepareTarget(target)
      this.cancelMountToTarget()
    } else {
      this.mountToTarget(target)
    }
  }

  private mountToTarget(resolved?: ParentNode): void {
    const target = this.prepareTarget(resolved)
    if (target) {
      this.initChildren()
      // the source is not in the document yet (the target was found on
      // creation): teleports waiting in the content wait for the source
      const early = !this.parent!.isConnected
      const prev = early
        ? setEarlyHost(earlyHost || this.parent!.getRootNode())
        : undefined
      try {
        this.mount(target, this.targetAnchor!, TeleportMountLocation.Target)
      } finally {
        if (early) setEarlyHost(prev)
      }
      this.cancelMountToTarget()
    } else if (__DEV__) {
      warn(
        `Invalid Teleport target on ${this.targetAnchor ? 'update' : 'mount'}:`,
        target,
        `(${typeof target})`,
      )
    }
  }

  // @internal shared with hydrateTeleport
  handlePropsUpdate(): void {
    // not mounted yet
    if (!this.parent || isHydrating) return

    // mounting under a pending boundary waits for its reveal, as vdom's
    // pending mount: the content then enters in the document
    if (
      __FEATURE_SUSPENSE__ &&
      isSuspenseEnabled &&
      this.location === TeleportMountLocation.None
    ) {
      const suspense =
        this.parentSuspense !== undefined
          ? this.parentSuspense
          : this.ctx.suspense
      if (suspense && suspense.pendingBranch) {
        this.queueTargetUpdate()
        return
      }
    }

    // mount into main container
    if (this.isDisabled) {
      const deferred = isTeleportDeferred(this.resolvedProps!)
      if (deferred) deferredContent++
      try {
        this.initChildren()
        this.mount(this.parent, this.anchor!, TeleportMountLocation.Main)
      } finally {
        if (deferred) deferredContent--
      }
      if (!this.targetAnchor) {
        if (deferred) {
          this.queueTargetUpdate()
        } else if (this.isDetached()) {
          this.waitForSource()
        } else {
          this.prepareTarget()
        }
      }
    }
    // mount into target container
    else {
      if (isTeleportDeferred(this.resolvedProps!)) {
        this.queueTargetUpdate()
      } else if (!this.targetAnchor && this.isDetached()) {
        // the source is not in the document yet, typically due to an early
        // insertion caused by setInsertionState: mount when it enters it.
        // Not once the target is claimed: the children are created by then,
        // and their mounted hooks must find the content mounted.
        this.waitForSource()
      } else {
        this.mountToTarget()
      }
    }
  }

  private isDetached(): boolean {
    return !!earlyHost || !this.parent!.isConnected
  }

  // the queued mount stays as the fallback for a source that enters the
  // document by other means, or whose target is not found then
  private waitForSource(): void {
    this.queueTargetUpdate()
    if (!deferredContent && !this.connectHost) {
      waitForConnect(this, earlyHost || this.parent!.getRootNode())
    }
  }

  // the source entered the document
  connect(): void {
    // released while earlier teleports in the same list mounted
    if (!this.connectHost) return
    stopWaiting(this)
    const target = this.findTarget()
    if (target) this.mountQueued(target)
  }

  insert(
    container: ParentNode,
    anchor: Node | null,
    parentSuspense?: SuspenseBoundary | null,
  ): void {
    if (isHydrating) return

    if (parentSuspense !== undefined) this.parentSuspense = parentSuspense

    // Reorder still needs to move the main-view anchors. When enabled
    // content is already in target, skip the props update so target children
    // are not re-inserted.
    insert(this.placeholder!, container, anchor)
    // insertFragment/move may have already placed this.anchor and passed it
    // back as the insertion anchor; insertNode skips the self-insert then.
    insert(this.anchor!, container, anchor)
    if (this.location !== TeleportMountLocation.Target) {
      this.handlePropsUpdate()
    }
  }

  move(
    container: ParentNode,
    anchor: Node | null,
    _moveType: MoveType,
    _parentComponent?: VaporComponentInstance,
    parentSuspense?: SuspenseBoundary | null,
  ): void {
    this.insert(container, anchor, parentSuspense)
  }

  private cancelMountToTarget(): void {
    stopWaiting(this)
    if (this.mountToTargetJob) {
      this.mountToTargetJob.flags! |= SchedulerJobFlags.DISPOSED
      this.mountToTargetJob = undefined
    }
  }

  disposeTarget(): void {
    this.cancelMountToTarget()

    if (this.location === TeleportMountLocation.Target) {
      const targetParent =
        (this.targetStart && parentNode(this.targetStart)) ||
        (this.targetAnchor && parentNode(this.targetAnchor)) ||
        undefined
      remove(this.nodes, targetParent)
      this.nodes = []
      this.location = TeleportMountLocation.None
      this.container = undefined
    }

    removeAnchor(this.targetStart)
    removeAnchor(this.targetAnchor)
    this.targetStart = this.targetAnchor = this.target = undefined
  }

  scheduleTargetDispose(): void {
    // A deferred target mount may already be ahead of the fallback in the
    // post-flush queue, so cancel it synchronously with scope teardown.
    this.cancelMountToTarget()
    queuePostFlushCb(() => this.disposeTarget())
  }

  remove(): void {
    // Block removal may run without the owning scope stopping; the scope of
    // the children must not outlive them.
    if (this.scope) this.scope.stop()
    if (this.location === TeleportMountLocation.Main) {
      remove(this.nodes, this.container)
      this.nodes = []
      this.location = TeleportMountLocation.None
      this.container = undefined
    }
    this.disposeTarget()

    removeAnchor(this.anchor)
    removeAnchor(this.placeholder)
    this.anchor = this.placeholder = undefined
  }

  hydrate(): void {
    if (isHydrating) hydrateTeleport(this)
  }
}

export const VaporTeleport: DefineVaporSetupFnComponent<TeleportProps> =
  /*@__PURE__*/ enableTeleport(
    VaporTeleportImpl as unknown as DefineVaporSetupFnComponent<TeleportProps>,
  )

function removeAnchor(node: Node | null | undefined): void {
  const parent = node && parentNode(node)
  if (parent) parent.removeChild(node!)
}

function hydrateTeleport(frag: TeleportFragment): void {
  if (!isComment(currentHydrationNode!, 'teleport start')) {
    // the server rendered no teleport here: mount it on the client
    insertMissingRange('teleport start', 'teleport end', 'teleport')
    frag.placeholder = currentHydrationNode!
    frag.anchor = claimAnchor(frag.placeholder.nextSibling!)
    advanceHydrationNode(frag.anchor)
    runWithoutHydration(() => frag.handlePropsUpdate())
    return
  }
  const target = (frag.target = resolveTeleportTarget(
    frag.resolvedProps!,
    querySelector,
  )) as TeleportTargetElement | null
  const placeholder = (frag.placeholder = currentHydrationNode!)
  const anchor = (frag.anchor = claimAnchor(
    locateTeleportEndAnchor(placeholder.nextSibling!)!,
  ))
  const targetNode = target && (target._lpa || target.firstChild)
  if (frag.isDisabled) {
    setCurrentHydrationNode(placeholder.nextSibling)
    frag.location = TeleportMountLocation.Main
    frag.container = parentNode(anchor)!
    if (target) {
      hydrateTargetAnchors(frag, target, targetNode)
    } else {
      frag.targetStart = frag.targetAnchor = null
    }
    frag.initChildren()
    // server children the block did not adopt are the teleport's to drop
    trimHydrationBoundary(anchor)
  } else if (target) {
    hydrateTargetAnchors(frag, target, targetNode)
    frag.location = TeleportMountLocation.Target
    if (frag.targetAnchor) {
      setCurrentHydrationNode(
        frag.targetStart ? frag.targetStart.nextSibling : targetNode,
      )
      frag.initChildren()
      // server children the block did not adopt are the teleport's to drop
      trimHydrationBoundary(frag.targetAnchor)
    } else {
      // The teleport's html was not embedded in the target during SSR, so
      // there are no target anchors to adopt: create them and render the
      // children on the client, so the teleport can unmount or move.
      target.appendChild((frag.targetStart = createTextNode('')))
      target.appendChild((frag.targetAnchor = claimAnchor(createTextNode(''))))
      if (!isMismatchAllowed(target, MismatchTypes.CHILDREN)) {
        if (__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) {
          warn(
            `Hydration children mismatch on`,
            target,
            `\nServer rendered element contains fewer child nodes than client nodes.`,
          )
        }
        logMismatchError()
      }
      runWithoutHydration(() => {
        frag.initChildren()
        // as the render: what mounting reads is no dependency of the caller
        const prevSub = setActiveSub()
        try {
          insert(frag.nodes, target, frag.targetAnchor)
        } finally {
          setActiveSub(prevSub)
        }
      })
    }
  }
  // else, as vdom: a missing target keeps the main-view markers only, and
  // the children are not created before a target is there
  advanceHydrationNode(anchor)
}

function hydrateTargetAnchors(
  frag: TeleportFragment,
  target: TeleportTargetElement,
  targetNode: Node | null,
): void {
  let targetAnchor = targetNode
  while (targetAnchor) {
    if (targetAnchor.nodeType === 8) {
      if ((targetAnchor as Comment).data === 'teleport start anchor') {
        frag.targetStart = targetAnchor
      } else if ((targetAnchor as Comment).data === 'teleport anchor') {
        frag.targetAnchor = claimAnchor(targetAnchor)
        target._lpa = targetAnchor.nextSibling
        break
      }
    }
    targetAnchor = targetAnchor.nextSibling
  }
}

function locateTeleportEndAnchor(node: Node): Node | null {
  let depth = 0
  while (node) {
    if (isComment(node, 'teleport start')) {
      depth++
    } else if (isComment(node, 'teleport end')) {
      if (depth === 0) {
        return node
      } else {
        depth--
      }
    }
    node = node.nextSibling as Node
  }
  return null
}
