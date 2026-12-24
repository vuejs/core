import {
  EffectScope,
  getCurrentScope,
  onScopeDispose,
  setActiveSub,
} from '@vue/reactivity'
import {
  MismatchTypes,
  MoveType,
  type SchedulerJob,
  SchedulerJobFlags,
  type SuspenseBoundary,
  type TeleportProps,
  type TeleportTargetElement,
  hasServerPrefetch,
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
import { createComment, createTextNode, querySelector } from '../dom/node'
import {
  type VaporComponentInstance,
  VaporInstanceFlags,
  ensureSetupBoundary,
} from '../component'
import { type RawProps, evalProps } from '../componentProps'
import { renderEffect } from '../renderEffect'
import { EMPTY_OBJ, isString, remove as removeFromArray } from '@vue/shared'
import {
  RenderContextFragment,
  resolveFragmentAnchor,
  runWithRenderCtx,
} from '../fragment'
import {
  type CommentAnchor,
  claimAnchor,
  currentHydrationNode,
  hydrateBlock,
  isComment,
  isHydrating,
  locateEndAnchor,
  replaceHydrationUnit,
  runWithoutHydration,
  setCurrentHydrationNode,
  trimHydrationBoundary,
} from '../dom/hydration'
import type { DefineVaporSetupFnComponent } from '../apiDefineComponent'
import type { RawSlots } from '../componentSlots'
import { applyTransitionHooks, isTransitionEnabled } from '../transition'
import {
  type TeleportHost,
  type VaporTeleportLike,
  enableTeleport,
  setConnectTeleports,
} from '../teleport'
import { TELEPORT } from '../fragmentFlags'
import { isSuspenseEnabled } from '../suspense'
import { isInteropEnabled } from '../vdomInteropState'
import { inOnce } from '../once'
import { currentRenderContext } from '../renderContext'
import { runVdomOwnerContent } from '../vdomSlotOwner'

let initTeleportProps:
  | ((frag: TeleportFragment, props: RawProps) => void)
  | undefined

function processTeleport(
  props: RawProps,
  slots?: RawSlots | null,
  parent?: ParentNode | null,
  anchor?: Node | null,
  key?: any,
  full?: boolean,
): TeleportFragment {
  // the teleport's main-view end anchor adopts the template `<!>`
  // placeholder when anchored via insertion state
  const frag = new TeleportFragment(props, slots, anchor || undefined, full)
  if (key !== undefined) frag.$key = key
  onScopeDispose(() => {
    if (parent) {
      // Teleports mounted via insertion state are not part of the returned
      // block tree, so scope disposal must tear down their target-side state.
      disposeTarget(frag)
    } else {
      // Give normal block removal (and Transition leave preparation) the
      // current stack before falling back to target-side cleanup.
      cancelMountToTarget(frag)
      queuePostFlushCb(() => disposeTarget(frag))
    }
  }, true)
  if (!isHydrating) {
    if (parent) {
      insert(
        frag,
        parent,
        anchor,
        __FEATURE_SUSPENSE__ && isSuspenseEnabled
          ? currentRenderContext.suspense
          : undefined,
      )
    }
  } else {
    hydrateTeleport(frag)
  }
  return frag
}

function defineTeleport(
  process: VaporTeleportLike['process'],
): DefineVaporSetupFnComponent<TeleportProps> {
  return enableTeleport({
    name: 'VaporTeleport',
    __isTeleport: true,
    __vapor: true,
    process,
  } as unknown as DefineVaporSetupFnComponent<TeleportProps>)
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
// A teleport inserted into a detached element waits on that element's
// topmost ancestor and mounts when the ancestor enters the document, at the
// position vdom would mount it.
let waitingTeleports = 0
// set while a teleport mounts its content before its own source is in the
// document: teleports waiting in that content wait for the source instead
let earlyHost: TeleportHost | undefined

export class TeleportFragment extends RenderContextFragment {
  anchor?: Node
  // @internal shared with hydrateTeleport
  resolvedProps?: TeleportProps
  rawSlots?: RawSlots | null
  isDisabled?: boolean
  readonly childrenScope: EffectScope | undefined = getCurrentScope()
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

  mountToTargetJob?: SchedulerJob
  connectHost?: TeleportHost
  parentSuspense?: SuspenseBoundary | null

  constructor(
    props: RawProps,
    slots?: RawSlots | null,
    adoptAnchor?: Node,
    full?: boolean,
  ) {
    // as vdom: teleported children are no KeepAlive cache position, nor the
    // child of a Transition
    super([], TELEPORT, true)
    this.rawSlots = slots
    // When hydrating, hydrateTeleport() adopts the server-rendered markers instead.
    if (!isHydrating) {
      // the main-view end anchor can adopt the template `<!>` placeholder the
      // teleport was anchored to, saving a runtime node
      this.anchor = __DEV__
        ? resolveFragmentAnchor(adoptAnchor, 'teleport end')
        : resolveFragmentAnchor(adoptAnchor)
      // created here rather than in insert(): a template ref on a teleport is
      // read right after createComponent returns, which is before insert()
      // runs for a teleport at the root of a template.
      this.placeholder = __DEV__
        ? createComment('teleport start')
        : createTextNode()
    }

    if (full && initTeleportProps) {
      initTeleportProps(this, props)
    } else {
      // The static path skips the props effect that marks the useId boundary.
      // Suspense can delay the children past the next useId() in the template.
      if (
        hasServerPrefetch &&
        !inOnce &&
        !currentRenderContext.slotOwner &&
        this.renderInstance
      ) {
        ensureSetupBoundary(this.renderInstance)
      }
      this.resolvedProps = (props || EMPTY_OBJ) as any as TeleportProps
    }

    if (!isHydrating) claimTargetOrder(this)
  }

  insert(
    container: ParentNode,
    anchor: Node | null,
    parentSuspense?: SuspenseBoundary | null,
  ): void {
    if (isHydrating) return

    if (
      __FEATURE_SUSPENSE__ &&
      isSuspenseEnabled &&
      parentSuspense !== undefined
    ) {
      this.parentSuspense = parentSuspense
    }

    // Reorder still needs to move the main-view anchors. When enabled
    // content is already in target, skip the props update so target children
    // are not re-inserted.
    insert(this.placeholder!, container, anchor)
    // insertFragment/move may have already placed this.anchor and passed it
    // back as the insertion anchor; insertNode skips the self-insert then.
    insert(this.anchor!, container, anchor)
    if (this.location !== TeleportMountLocation.Target) {
      handlePropsUpdate(this)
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

  remove(): void {
    // Block removal may run without the owning scope stopping; the scope of
    // the children must not outlive them.
    if (this.scope) this.scope.stop()
    if (initTeleportProps && this.location === TeleportMountLocation.Main) {
      clearNodes(this, this.container)
    }
    disposeTarget(this)

    removeAnchor(this.anchor)
    removeAnchor(this.placeholder)
    this.anchor = this.placeholder = undefined
  }
}

export const VaporStaticTeleport: DefineVaporSetupFnComponent<TeleportProps> =
  /*@__PURE__*/ defineTeleport(processTeleport)

export const VaporTeleport: DefineVaporSetupFnComponent<TeleportProps> =
  /*@__PURE__*/ defineTeleport((props, slots, parent, anchor, key) => {
    initTeleportProps = initPropsEffect
    return processTeleport(props, slots, parent, anchor, key, true)
  })

function initPropsEffect(frag: TeleportFragment, props: RawProps): void {
  renderEffect(() => {
    const prevTo = frag.resolvedProps && frag.resolvedProps.to
    const wasDisabled = frag.isDisabled
    // Every prop is resolved, as in vdom's render: enumerating the sources
    // also tracks a key that a `v-bind` object gains later.
    frag.resolvedProps = evalProps(props) as TeleportProps

    frag.isDisabled = isTeleportDisabled(frag.resolvedProps!)
    if (
      wasDisabled !== frag.isDisabled ||
      (!frag.isDisabled && prevTo !== frag.resolvedProps.to)
    ) {
      handlePropsUpdate(frag)
    }
  })
}

/**
 * vdom mounts a teleport into its target when the teleport is created, or
 * queues that mount then (`defer`, a pending suspense), so teleports to the
 * same target follow creation order. Here the mount comes later: on block
 * insertion for a teleport at a template root, after render for one inside
 * an element. Claim the place in creation order now: the queued mount, or
 * the target anchors the content is later mounted before.
 */
function claimTargetOrder(frag: TeleportFragment): void {
  if (initTeleportProps && isTeleportDeferred(frag.resolvedProps!)) {
    // queued again on insertion, the same job keeps its place
    queueTargetUpdate(frag)
    return
  }
  if (
    __FEATURE_SUSPENSE__ &&
    isSuspenseEnabled &&
    frag.ctx.suspense &&
    frag.ctx.suspense.pendingBranch
  ) {
    queueTargetUpdate(frag)
    return
  }
  // a target not found yet (rendered by the same template) is resolved,
  // with its warning, at mount time
  const target = findTarget(frag)
  if (target) {
    // vdom creates the children with the teleport too: a teleport nested
    // in them claims its place right after this one, not after teleports
    // created later. A disabled teleport mounts them before it takes its
    // own place.
    if (initTeleportProps && frag.isDisabled) initChildren(frag)
    prepareTargetAnchors(frag, target)
    initChildren(frag)
  }
}

// the target if it is there, without the warnings of a mount
function findTarget(frag: TeleportFragment): ParentNode | null {
  const to = frag.resolvedProps!.to
  return (isString(to) ? document.querySelector(to) : to) as ParentNode | null
}

// The slot renders once: a teleport's children never re-render as a whole.
function initChildren(frag: TeleportFragment): void {
  if (frag.scope) return
  const instance = frag.renderInstance as VaporComponentInstance | null
  const prevInstance = setCurrentInstance(instance, frag.childrenScope)
  // Deferred init can run after the owner mounted, but the first render of
  // the children is still part of the mount and must not run update hooks.
  const prevUpdating = instance
    ? instance.vf & VaporInstanceFlags.IS_UPDATING
    : 0
  if (instance) instance.vf |= VaporInstanceFlags.IS_UPDATING
  // what the slot reads outside its own effects (v-once content) is no
  // dependency of the effect the children are created in
  const prevSub = setActiveSub()
  // What a render effect created here does besides rendering: the owner's
  // setup boundary, the warning context and, under a vdom owner, its render
  // window. None of it under v-once, where no effect is created.
  const asEffect = !inOnce
  if (
    hasServerPrefetch &&
    asEffect &&
    instance &&
    !currentRenderContext.slotOwner
  ) {
    ensureSetupBoundary(instance)
  }
  if (__DEV__ && asEffect && instance) pushWarningContext(instance)
  try {
    const scope = (frag.scope = new EffectScope())
    const render = frag.rawSlots && (frag.rawSlots.default as BlockFn)
    if (render) {
      const run = isHydrating ? () => hydrateBlock(render) : render
      frag.nodes =
        (isInteropEnabled && asEffect && instance && !instance.vapor
          ? runVdomOwnerContent(instance, () =>
              runWithRenderCtx(frag, run, scope),
            )
          : runWithRenderCtx(frag, run, scope)) || []
    }
    const owner = (frag.ctx.slotOwner ||
      instance) as VaporComponentInstance | null
    if (owner && owner.applyCssVars) {
      owner.applyCssVars(frag.nodes, frag)
    }
  } finally {
    if (__DEV__ && asEffect && instance) popWarningContext()
    setActiveSub(prevSub)
    if (instance && !prevUpdating) {
      instance.vf &= ~VaporInstanceFlags.IS_UPDATING
    }
    restoreCurrentInstance(prevInstance)
  }
}

function mount(
  frag: TeleportFragment,
  parent: ParentNode,
  anchor: Node | null,
  location: TeleportMountLocation.Main | TeleportMountLocation.Target,
): void {
  if (initTeleportProps && frag.location !== TeleportMountLocation.None) {
    // as vdom: moving a teleport's children applies no transition
    move(frag.nodes, parent, anchor, MoveType.REORDER)
  } else {
    if (isTransitionEnabled && frag.$transition) {
      applyTransitionHooks(frag.nodes, frag.$transition, frag)
    }
    insert(frag.nodes, parent, anchor)
  }
  frag.location = location
  frag.container = parent
}

function prepareTargetAnchors(
  frag: TeleportFragment,
  target: ParentNode,
): void {
  // the first mount into a target, or the target changed: as vdom, the
  // anchors move with the children
  if (!frag.targetAnchor || frag.targetAnchor.parentNode !== target) {
    target.appendChild((frag.targetStart ||= createTextNode()))
    target.appendChild((frag.targetAnchor ||= createTextNode()))
  }
}

function prepareTarget(
  frag: TeleportFragment,
  target: ParentNode | null = __DEV__
    ? resolveTeleportTarget(frag.resolvedProps!, querySelector)
    : findTarget(frag),
): ParentNode | null {
  frag.target = target
  if (target) {
    prepareTargetAnchors(frag, target)
  }
  return target
}

function queueTargetUpdate(frag: TeleportFragment): void {
  // Reuse one queued mount job per Teleport instance so repeated
  // updates in the same flush don't enqueue duplicate target mounts.
  // If the previous job was disposed during unmount, recreate it.
  if (
    !frag.mountToTargetJob ||
    frag.mountToTargetJob.flags! & SchedulerJobFlags.DISPOSED
  ) {
    frag.mountToTargetJob = () => {
      frag.mountToTargetJob = undefined
      stopWaiting(frag)
      // State may have changed before the post-flush job runs. A job
      // queued on creation may run before the teleport is inserted:
      // insertion queues it again.
      if (frag.anchor && frag.anchor.parentNode) mountQueued(frag)
    }
    frag.mountToTargetJob.flags = SchedulerJobFlags.REQUEUE_ON_SUSPENSE_DISCARD
  }
  queuePostRenderEffect(
    frag.mountToTargetJob,
    undefined,
    __FEATURE_SUSPENSE__ && isSuspenseEnabled
      ? frag.parentSuspense !== undefined
        ? frag.parentSuspense
        : frag.ctx.suspense || null
      : null,
  )
}

// the queued mount, into `target` when it is already resolved
function mountQueued(frag: TeleportFragment, target?: ParentNode): void {
  if (initTeleportProps && frag.isDisabled) {
    // a mount a pending boundary held back
    if (
      __FEATURE_SUSPENSE__ &&
      isSuspenseEnabled &&
      frag.location === TeleportMountLocation.None
    ) {
      initChildren(frag)
      mount(
        frag,
        frag.anchor!.parentNode!,
        frag.anchor!,
        TeleportMountLocation.Main,
      )
    }
    if (target || !frag.targetAnchor) prepareTarget(frag, target)
    cancelMountToTarget(frag)
  } else {
    mountToTarget(frag, target)
  }
}

function mountToTarget(frag: TeleportFragment, resolved?: ParentNode): void {
  const target = prepareTarget(frag, resolved)
  if (target) {
    initChildren(frag)
    // the source is not in the document yet (the target was found on
    // creation): teleports waiting in the content wait for the source
    const parent = frag.anchor!.parentNode!
    const early = !parent.isConnected
    const prev = earlyHost
    if (early) earlyHost = earlyHost || parent.getRootNode()
    try {
      mount(frag, target, frag.targetAnchor!, TeleportMountLocation.Target)
    } finally {
      if (early) earlyHost = prev
    }
    cancelMountToTarget(frag)
  } else if (__DEV__) {
    warn(
      `Invalid Teleport target on ${frag.targetAnchor ? 'update' : 'mount'}:`,
      target,
      `(${typeof target})`,
    )
  }
}

function handlePropsUpdate(frag: TeleportFragment): void {
  if (isHydrating) return
  // not mounted yet
  const parent = frag.anchor ? frag.anchor.parentNode : null
  if (!parent) return

  // mounting under a pending boundary waits for its reveal, as vdom's
  // pending mount: the content then enters in the document
  if (
    __FEATURE_SUSPENSE__ &&
    isSuspenseEnabled &&
    frag.location === TeleportMountLocation.None
  ) {
    const suspense =
      frag.parentSuspense !== undefined
        ? frag.parentSuspense
        : frag.ctx.suspense
    if (suspense && suspense.pendingBranch) {
      queueTargetUpdate(frag)
      return
    }
  }

  if (initTeleportProps) {
    const deferred = isTeleportDeferred(frag.resolvedProps!)
    if (frag.isDisabled) {
      // mount into main container
      if (deferred) deferredContent++
      try {
        initChildren(frag)
        mount(frag, parent, frag.anchor!, TeleportMountLocation.Main)
      } finally {
        if (deferred) deferredContent--
      }
      if (frag.targetAnchor) return
    }

    if (deferred) {
      queueTargetUpdate(frag)
      return
    }
  }

  if (!frag.targetAnchor && (earlyHost || !parent.isConnected)) {
    // the source is not in the document yet, typically due to an early
    // insertion caused by setInsertionState: mount when it enters it.
    // Not once the target is claimed: the children are created by then,
    // and their mounted hooks must find the content mounted.
    waitForSource(frag, parent)
  } else if (initTeleportProps && frag.isDisabled) {
    prepareTarget(frag)
  } else {
    mountToTarget(frag)
  }
}

// the queued mount stays as the fallback for a source that enters the
// document by other means, or whose target is not found then
function waitForSource(frag: TeleportFragment, parent: ParentNode): void {
  queueTargetUpdate(frag)
  if (initTeleportProps && deferredContent) return
  if (!frag.connectHost) {
    const host: TeleportHost = earlyHost || parent.getRootNode()
    ;(host.$tp || (host.$tp = [])).push(frag)
    frag.connectHost = host
    if (!waitingTeleports++) setConnectTeleports(connectTeleportsImpl)
  }
}

function stopWaiting(frag: TeleportFragment): void {
  const host = frag.connectHost
  if (!host) return
  frag.connectHost = undefined
  if (!--waitingTeleports) setConnectTeleports(undefined)
  const list = host.$tp
  if (list) {
    removeFromArray(list, frag)
    if (!list.length) host.$tp = undefined
  }
}

// `node` was inserted into `parent`
function connectTeleportsImpl(node: TeleportHost, parent: ParentNode): void {
  const list = node.$tp!
  node.$tp = undefined
  const host: TeleportHost | undefined =
    earlyHost || (parent.isConnected ? undefined : parent.getRootNode())
  if (host) {
    const hostList = host.$tp || (host.$tp = [])
    for (const teleport of list) {
      teleport.connectHost = host
      hostList.push(teleport)
    }
  } else {
    for (const teleport of list) {
      // released while earlier teleports in the same list mounted
      if (teleport.connectHost) {
        stopWaiting(teleport)
        const target = findTarget(teleport)
        if (target) mountQueued(teleport, target)
      }
    }
  }
}

function cancelMountToTarget(frag: TeleportFragment): void {
  stopWaiting(frag)
  if (frag.mountToTargetJob) {
    frag.mountToTargetJob.flags! |= SchedulerJobFlags.DISPOSED
    frag.mountToTargetJob = undefined
  }
}

function clearNodes(
  frag: TeleportFragment,
  parent: ParentNode | undefined,
): void {
  remove(frag.nodes, parent)
  frag.nodes = []
  frag.location = TeleportMountLocation.None
  frag.container = undefined
}

function disposeTarget(frag: TeleportFragment): void {
  cancelMountToTarget(frag)

  if (frag.location === TeleportMountLocation.Target) {
    const targetParent =
      (frag.targetStart && frag.targetStart.parentNode) ||
      (frag.targetAnchor && frag.targetAnchor.parentNode) ||
      undefined
    clearNodes(frag, targetParent)
  }

  removeAnchor(frag.targetStart)
  removeAnchor(frag.targetAnchor)
  frag.targetStart = frag.targetAnchor = frag.target = undefined
}

function removeAnchor(node: Node | null | undefined): void {
  const parent = node && node.parentNode
  if (parent) parent.removeChild(node!)
}

function hydrateTeleport(frag: TeleportFragment): void {
  const node = currentHydrationNode
  if (!node || !isComment(node, 'teleport start')) {
    // the server rendered no teleport here: mount it on the client
    replaceHydrationUnit(node, 'teleport', (container, next) => {
      frag.placeholder = __DEV__
        ? createComment('teleport start')
        : createTextNode('')
      frag.anchor = resolveFragmentAnchor(undefined, 'teleport end')
      container.insertBefore(frag.placeholder, next)
      container.insertBefore(frag.anchor, next)
      handlePropsUpdate(frag)
      return frag.anchor
    })
    return
  }
  const target = (frag.target = __DEV__
    ? resolveTeleportTarget(frag.resolvedProps!, querySelector)
    : findTarget(frag)) as TeleportTargetElement | null
  const placeholder = (frag.placeholder = node)
  const anchor = (frag.anchor = claimAnchor(
    locateEndAnchor(
      placeholder as CommentAnchor,
      'teleport start',
      'teleport end',
    )!,
  ))
  const targetNode = target && (target._lpa || target.firstChild)
  if (frag.isDisabled) {
    const mainParent = anchor.parentNode!
    setCurrentHydrationNode(placeholder.nextSibling, mainParent)
    frag.location = TeleportMountLocation.Main
    frag.container = mainParent
    if (target) {
      hydrateTargetAnchors(frag, target, targetNode)
    } else {
      frag.targetStart = frag.targetAnchor = null
    }
    initChildren(frag)
    // server children the block did not adopt are the teleport's to drop
    trimHydrationBoundary(anchor)
  } else if (target) {
    hydrateTargetAnchors(frag, target, targetNode)
    frag.location = TeleportMountLocation.Target
    if (frag.targetAnchor) {
      setCurrentHydrationNode(
        frag.targetStart ? frag.targetStart.nextSibling : targetNode,
        target,
      )
      initChildren(frag)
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
        initChildren(frag)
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
  setCurrentHydrationNode(anchor.nextSibling, anchor.parentNode)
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
