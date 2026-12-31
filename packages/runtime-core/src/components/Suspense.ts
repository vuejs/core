import {
  Comment,
  type VNode,
  type VNodeProps,
  closeBlock,
  createTextVNode,
  createVNode,
  currentBlock,
  isBlockTreeEnabled,
  isSameVNodeType,
  isVNode,
  normalizeVNode,
  openBlock,
} from '../vnode'
import { ShapeFlags, isArray, isFunction, toNumber } from '@vue/shared'
import {
  type ComponentInternalInstance,
  handleSetupResult,
  unsetCurrentInstance,
} from '../component'
import type { Slots } from '../componentSlots'
import {
  type ElementNamespace,
  MoveType,
  type RendererElement,
  type RendererInternals,
  type RendererNode,
  type SetupRenderEffectFn,
  queuePostRenderEffect,
} from '../renderer'
import {
  type SchedulerJob,
  SchedulerJobFlags,
  queuePostFlushCb,
} from '../scheduler'
import { filterSingleRoot, updateHOCHostEl } from '../componentRenderUtils'
import {
  assertNumber,
  popWarningContext,
  pushWarningContext,
  warn,
} from '../warning'
import { ErrorCodes, handleError } from '../errorHandling'
import { NULL_DYNAMIC_COMPONENT } from '../helpers/resolveAssets'

export interface SuspenseProps {
  onResolve?: () => void
  onPending?: () => void
  onFallback?: () => void
  /**
   * Switch to fallback content if it takes longer than `timeout` milliseconds to render the new default content.
   * A `timeout` value of `0` will cause the fallback content to be displayed immediately when default content is replaced.
   */
  timeout?: string | number
  /**
   * Allow suspense to be captured by parent suspense
   *
   * @default false
   */
  suspensible?: boolean
}

export const isSuspense = (type: any): boolean => type.__isSuspense

// incrementing unique id for every pending branch
let suspenseId = 0

/**
 * For testing only
 */
export const resetSuspenseId = (): number => (suspenseId = 0)

// set on an element whose enter the renderer skipped because it was mounted
// off-dom while its boundary was pending; the boundary enters it on reveal
export const deferredEnterKey: unique symbol = Symbol('_deferredEnter')

// Suspense exposes a component-like API, and is treated like a component
// in the compiler, but internally it's a special built-in type that hooks
// directly into the renderer.
export const SuspenseImpl = {
  name: 'Suspense',
  // In order to make Suspense tree-shakable, we need to avoid importing it
  // directly in the renderer. The renderer checks for the __isSuspense flag
  // on a vnode's type and calls the `process` method, passing in renderer
  // internals.
  __isSuspense: true,
  process(
    n1: VNode | null,
    n2: VNode,
    container: RendererElement,
    anchor: RendererNode | null,
    parentComponent: ComponentInternalInstance | null,
    parentSuspense: SuspenseBoundary | null,
    namespace: ElementNamespace,
    slotScopeIds: string[] | null,
    optimized: boolean,
    // platform-specific impl passed from renderer
    rendererInternals: RendererInternals,
  ): void {
    if (n1 == null) {
      mountSuspense(
        n2,
        container,
        anchor,
        parentComponent,
        parentSuspense,
        namespace,
        slotScopeIds,
        optimized,
        rendererInternals,
      )
    } else {
      const suspense = n1.suspense!
      // #8678 while the parent is pending, a nested boundary in its new
      // content is not patched (#10055), unless it shows its fallback: skipped
      // there, it would keep a pending branch that is never revealed (#10415).
      // One in the content the parent keeps on screen stays live, except for
      // a root replacement, which would mount new content into it.
      // Neither applies while the parent is hydrating: its pending branch is
      // the adopted SSR DOM, never mounted again, so skipping leaves it stale.
      if (
        parentSuspense &&
        parentSuspense.deps > 0 &&
        !parentSuspense.isHydrating
      ) {
        const owner = suspense.parentComponent
        const retained =
          !!owner &&
          owner.suspense === parentSuspense &&
          owner.suspenseId !== parentSuspense.pendingId
        if (
          retained
            ? // deps can outlive the pending branch: skip only while it exists
              parentSuspense.pendingBranch &&
              !isSameVNodeType(
                n2.ssContent!,
                (suspense.pendingBranch || suspense.activeBranch)!,
              )
            : !suspense.isInFallback
        ) {
          n2.suspense = suspense
          suspense.vnode = n2
          n2.el = n1.el
          return
        }
      }
      patchSuspense(
        n1,
        n2,
        container,
        anchor,
        parentComponent,
        namespace,
        slotScopeIds,
        optimized,
        rendererInternals,
      )
    }
  },
  hydrate: hydrateSuspense as typeof hydrateSuspense,
  normalize: normalizeSuspenseChildren as typeof normalizeSuspenseChildren,
}

// Force-casted public typing for h and TSX props inference
export const Suspense = (__FEATURE_SUSPENSE__
  ? SuspenseImpl
  : null) as unknown as {
  __isSuspense: true
  new (): {
    $props: VNodeProps & SuspenseProps
    $slots: {
      default(): VNode[]
      fallback(): VNode[]
    }
  }
}

function triggerEvent(
  vnode: VNode,
  name: 'onResolve' | 'onPending' | 'onFallback',
) {
  const eventListener = vnode.props && vnode.props[name]
  if (isFunction(eventListener)) {
    eventListener()
  }
}

// the enter of content mounted while the boundary was pending waits for the
// reveal. the move enters the branch root; what sits inside an element is
// entered here: beforeEnter right before the branch moves into the document,
// enter in the post flush ahead of the buffered jobs, so the transition still
// sees the mount as its appear
function enterDeferred(branch: VNode): void {
  const enters: Function[] = []
  collectDeferredEnters(branch, enters, true)
  if (enters.length) {
    queuePostFlushCb(enters)
  }
}

function collectDeferredEnters(
  vnode: VNode,
  enters: Function[],
  isRoot: boolean,
): void {
  const { el, transition, children, shapeFlag } = vnode
  if (shapeFlag & ShapeFlags.COMPONENT) {
    collectDeferredEnters(vnode.component!.subTree, enters, isRoot)
    return
  }
  // a nested boundary enters its own content; teleported content was not
  // held back with the branch
  if (shapeFlag & (ShapeFlags.SUSPENSE | ShapeFlags.TELEPORT)) {
    return
  }
  if (shapeFlag & ShapeFlags.ELEMENT) {
    // in production a block patch leaves no `el` on the static elements it
    // skips over; their children are still patched
    if (!isRoot && el && el[deferredEnterKey]) {
      el[deferredEnterKey] = undefined
      if (transition && !transition.persisted) {
        transition.beforeEnter(el)
        enters.push(() => transition.enter(el))
      }
    }
    isRoot = false
  }
  if (shapeFlag & ShapeFlags.ARRAY_CHILDREN) {
    for (let i = 0; i < (children as VNode[]).length; i++) {
      collectDeferredEnters((children as VNode[])[i], enters, isRoot)
    }
  }
}

function mountSuspense(
  vnode: VNode,
  container: RendererElement,
  anchor: RendererNode | null,
  parentComponent: ComponentInternalInstance | null,
  parentSuspense: SuspenseBoundary | null,
  namespace: ElementNamespace,
  slotScopeIds: string[] | null,
  optimized: boolean,
  rendererInternals: RendererInternals,
) {
  const {
    p: patch,
    o: { createElement },
  } = rendererInternals
  const hiddenContainer = createElement('div')
  const suspense = (vnode.suspense = createSuspenseBoundary(
    vnode,
    parentSuspense,
    parentComponent,
    container,
    hiddenContainer,
    anchor,
    namespace,
    slotScopeIds,
    optimized,
    rendererInternals,
  ))

  // start mounting the content subtree in an off-dom container
  patch(
    null,
    (suspense.pendingBranch = vnode.ssContent!),
    hiddenContainer,
    null,
    parentComponent,
    suspense,
    namespace,
    slotScopeIds,
  )
  // now check if we have encountered any async deps
  if (suspense.deps > 0) {
    // has async
    // invoke @fallback event
    triggerEvent(vnode, 'onPending')
    triggerEvent(vnode, 'onFallback')

    // mount the fallback tree
    patch(
      null,
      vnode.ssFallback!,
      container,
      anchor,
      parentComponent,
      null, // fallback tree will not have suspense context
      namespace,
      slotScopeIds,
    )
    setActiveBranch(suspense, vnode.ssFallback!)
  } else {
    // Suspense has no async deps. Just resolve.
    suspense.resolve(false, true)
  }
}

function patchSuspense(
  n1: VNode,
  n2: VNode,
  container: RendererElement,
  anchor: RendererNode | null,
  parentComponent: ComponentInternalInstance | null,
  namespace: ElementNamespace,
  slotScopeIds: string[] | null,
  optimized: boolean,
  { p: patch, um: unmount, o: { createElement } }: RendererInternals,
) {
  const suspense = (n2.suspense = n1.suspense)!
  suspense.vnode = n2
  n2.el = n1.el
  const newBranch = n2.ssContent!
  const newFallback = n2.ssFallback!

  const { activeBranch, pendingBranch, isInFallback, isHydrating } = suspense
  if (pendingBranch) {
    suspense.pendingBranch = newBranch
    if (isSameVNodeType(pendingBranch, newBranch)) {
      // same root type but content may have changed.
      // hold the boundary pending across the patch: a nested branch that
      // resolves in here must not resolve it before later siblings register.
      suspense.deps++
      patch(
        pendingBranch,
        newBranch,
        // a hydrating pending branch is adopted SSR DOM, already in place
        isHydrating ? container : suspense.hiddenContainer,
        null,
        parentComponent,
        suspense,
        namespace,
        slotScopeIds,
        optimized,
      )
      suspense.deps--
      if (suspense.deps <= 0) {
        suspense.resolve()
      } else if (isInFallback) {
        // It's possible that the app is in hydrating state when patching the
        // suspense instance. If someone updates the dependency during component
        // setup in children of suspense boundary, that would be problemtic
        // because we aren't actually showing a fallback content when
        // patchSuspense is called. In such case, patch of fallback content
        // should be no op
        // The same applies while the fallback mount is deferred to the leaving
        // branch's afterLeave (out-in transition): activeBranch is still the
        // leaving content, not the fallback. Patching it with the fallback here
        // would hijack activeBranch, and resolve() would then attach the
        // content move to an afterLeave that never fires, permanently dropping
        // the resolved branch.
        if (!isHydrating && !suspense.isFallbackMountPending) {
          patch(
            activeBranch,
            newFallback,
            container,
            anchor,
            parentComponent,
            null, // fallback tree will not have suspense context
            namespace,
            slotScopeIds,
            optimized,
          )
          setActiveBranch(suspense, newFallback)
        }
      }
    } else {
      // toggled before pending tree is resolved
      // increment pending ID. this is used to invalidate async callbacks
      suspense.pendingId = suspenseId++
      if (isHydrating) {
        // if toggled before hydration is finished, the current DOM tree is
        // no longer valid. set it as the active branch so it will be unmounted
        // when resolved
        suspense.isHydrating = false
        suspense.activeBranch = pendingBranch
      } else {
        unmount(pendingBranch, parentComponent, suspense)
      }
      // reset suspense state
      suspense.deps = 0
      discardEffects(suspense.effects)
      // discard previous container
      suspense.hiddenContainer = createElement('div')

      if (isInFallback) {
        // already in fallback state
        patch(
          null,
          newBranch,
          suspense.hiddenContainer,
          null,
          parentComponent,
          suspense,
          namespace,
          slotScopeIds,
          optimized,
        )
        if (suspense.deps <= 0) {
          suspense.resolve()
        } else if (!suspense.isFallbackMountPending) {
          // while the fallback mount is deferred to the leaving branch's
          // afterLeave, activeBranch is still the leaving content — see above
          patch(
            activeBranch,
            newFallback,
            container,
            anchor,
            parentComponent,
            null, // fallback tree will not have suspense context
            namespace,
            slotScopeIds,
            optimized,
          )
          setActiveBranch(suspense, newFallback)
        }
      } else if (activeBranch && isSameVNodeType(activeBranch, newBranch)) {
        // toggled "back" to current active branch
        patch(
          activeBranch,
          newBranch,
          container,
          anchor,
          parentComponent,
          suspense,
          namespace,
          slotScopeIds,
          optimized,
        )
        // force resolve
        suspense.resolve(true)
        // the patch above may have mounted async deps, which registered under
        // the pending cycle the forced resolve just discarded. invalidate that
        // cycle so they take the plain render path instead of resolving a
        // boundary that has no pending branch, and so a leftover dep can't
        // hold back the next root switch
        suspense.pendingId = suspenseId++
        suspense.deps = 0
      } else {
        // switched to a 3rd branch
        patch(
          null,
          newBranch,
          suspense.hiddenContainer,
          null,
          parentComponent,
          suspense,
          namespace,
          slotScopeIds,
          optimized,
        )
        if (suspense.deps <= 0) {
          suspense.resolve()
        }
      }
    }
  } else {
    if (activeBranch && isSameVNodeType(activeBranch, newBranch)) {
      // root did not change, just normal patch
      patch(
        activeBranch,
        newBranch,
        container,
        anchor,
        parentComponent,
        suspense,
        namespace,
        slotScopeIds,
        optimized,
      )
      setActiveBranch(suspense, newBranch)
    } else {
      // root node toggled
      // invoke @pending event
      triggerEvent(n2, 'onPending')
      // mount pending branch in off-dom container
      suspense.pendingBranch = newBranch
      suspense.pendingId = suspenseId++
      patch(
        null,
        newBranch,
        suspense.hiddenContainer,
        null,
        parentComponent,
        suspense,
        namespace,
        slotScopeIds,
        optimized,
      )
      if (suspense.deps <= 0) {
        // incoming branch has no async deps, resolve now.
        suspense.resolve()
      } else {
        const { timeout } = suspense
        if (timeout > 0) {
          // the timer belongs to the pending round, not to the pending branch:
          // another root switch while pending keeps it counting
          suspense.timeoutTimer = setTimeout(() => {
            suspense.timeoutTimer = undefined
            suspense.fallback(suspense.vnode.ssFallback!)
          }, timeout)
        } else if (timeout === 0) {
          suspense.fallback(newFallback)
        }
      }
    }
  }
}

export interface SuspenseBoundary {
  vnode: VNode<RendererNode, RendererElement, SuspenseProps>
  parent: SuspenseBoundary | null
  parentComponent: ComponentInternalInstance | null
  namespace: ElementNamespace
  container: RendererElement
  hiddenContainer: RendererElement
  activeBranch: VNode | null
  /** @internal */
  leavePlaceholder?: VNode
  isFallbackMountPending: boolean
  pendingBranch: VNode | null
  deps: number
  pendingId: number
  timeout: number
  timeoutTimer: ReturnType<typeof setTimeout> | undefined
  isInFallback: boolean
  isHydrating: boolean
  isUnmounted: boolean
  effects: Function[]
  /**
   * post jobs queued for the resolved branch while its enter waits for an
   * out-in leave
   * @internal
   */
  delayedEffects?: SchedulerJob[]
  resolve(force?: boolean, sync?: boolean): void
  fallback(fallbackVNode: VNode): void
  move(
    container: RendererElement,
    anchor: RendererNode | null,
    type: MoveType,
  ): void
  next(): RendererNode | null
  registerDep(
    instance: ComponentInternalInstance,
    setupRenderEffect: SetupRenderEffectFn,
    optimized: boolean,
    namespace: ElementNamespace,
  ): void
  unmount(parentSuspense: SuspenseBoundary | null, doRemove?: boolean): void
}

let hasWarned = false

function createSuspenseBoundary(
  vnode: VNode,
  parentSuspense: SuspenseBoundary | null,
  parentComponent: ComponentInternalInstance | null,
  container: RendererElement,
  hiddenContainer: RendererElement,
  initialAnchor: RendererNode | null,
  namespace: ElementNamespace,
  slotScopeIds: string[] | null,
  optimized: boolean,
  rendererInternals: RendererInternals,
  isHydrating = false,
): SuspenseBoundary {
  /* v8 ignore start */
  if (__DEV__ && !__TEST__ && !hasWarned) {
    hasWarned = true
    // @ts-expect-error `console.info` cannot be null error
    // eslint-disable-next-line no-console
    console[console.info ? 'info' : 'log'](
      `<Suspense> is an experimental feature and its API will likely change.`,
    )
  }
  /* v8 ignore stop */

  const {
    p: patch,
    m: move,
    um: unmount,
    n: next,
    o: { parentNode, remove },
  } = rendererInternals

  // if set `suspensible: true`, set the current suspense as a dep of parent suspense
  let parentSuspenseId: number | undefined
  const isSuspensible = isVNodeSuspensible(vnode)
  if (isSuspensible) {
    if (parentSuspense && parentSuspense.pendingBranch) {
      parentSuspenseId = parentSuspense.pendingId
      parentSuspense.deps++
    }
  }

  const timeout = vnode.props ? toNumber(vnode.props.timeout) : undefined
  if (__DEV__) {
    assertNumber(timeout, `Suspense timeout`)
  }

  // #16917 The next sibling can change during an out-in leave. Reserve the
  // position across the fallback and any further switches while the incoming
  // branch is still in the hidden container (#8105).
  const getBranchAnchor = (
    branch: VNode | null,
    delayEnter: boolean | null,
  ) => {
    if (suspense.leavePlaceholder) return suspense.leavePlaceholder.el
    if (!branch) return initialAnchor
    const nextAnchor = next(branch)
    if (!delayEnter) return nextAnchor
    const placeholder = (suspense.leavePlaceholder = createTextVNode(''))
    patch(null, placeholder, suspense.container, nextAnchor)
    setSuspenseHostEl(suspense, placeholder)
    return placeholder.el
  }

  const removePlaceholder = () => {
    if (suspense.leavePlaceholder) {
      remove(suspense.leavePlaceholder.el!)
      suspense.leavePlaceholder = undefined
    }
  }

  const suspense: SuspenseBoundary = {
    vnode,
    parent: parentSuspense,
    parentComponent,
    namespace,
    container,
    hiddenContainer,
    deps: 0,
    pendingId: suspenseId++,
    timeout: typeof timeout === 'number' ? timeout : -1,
    timeoutTimer: undefined,
    activeBranch: null,
    isFallbackMountPending: false,
    pendingBranch: null,
    isInFallback: !isHydrating,
    isHydrating,
    isUnmounted: false,
    effects: [],

    resolve(resume = false, sync = false) {
      if (__DEV__) {
        if (!resume && !suspense.pendingBranch) {
          throw new Error(
            `suspense.resolve() is called without a pending branch.`,
          )
        }
        if (suspense.isUnmounted) {
          throw new Error(
            `suspense.resolve() is called on an already unmounted suspense boundary.`,
          )
        }
      }
      const {
        vnode,
        activeBranch,
        pendingBranch,
        pendingId,
        effects,
        parentComponent,
        isInFallback,
      } = suspense

      // a pending ancestor takes the buffered effects and flushes them when it
      // reveals its branch
      let pendingAncestor = suspense.parent
      while (pendingAncestor && !pendingAncestor.pendingBranch) {
        pendingAncestor = pendingAncestor.parent
      }

      // if there's a transition happening we need to wait it to finish.
      let delayEnter: boolean | null = false
      // stop holding jobs for an earlier branch that has not entered yet: this
      // branch replaces it
      suspense.delayedEffects = undefined
      if (suspense.isHydrating) {
        suspense.isHydrating = false
      } else if (!resume) {
        delayEnter =
          activeBranch &&
          pendingBranch!.transition &&
          pendingBranch!.transition.mode === 'out-in'
        const anchor = getBranchAnchor(activeBranch, delayEnter)
        if (delayEnter) {
          const leavingHooks = activeBranch!.transition!
          // the branch stays off-dom until it enters: post jobs queued for it
          // in the meantime wait for the enter too
          const delayedEffects: SchedulerJob[] = (suspense.delayedEffects = [])
          const afterLeave = () => {
            // drop the hook once it has run: it closes over the entering
            // branch and its effects, so leaving it on the hooks of the
            // leaving branch chains every branch to the next one
            if (leavingHooks.afterLeave === afterLeave) {
              delete leavingHooks.afterLeave
            }
            // the leave is not cancelled when the boundary gets unmounted in
            // the meantime: the branch is gone, don't bring its DOM back
            if (pendingId === suspense.pendingId && !suspense.isUnmounted) {
              suspense.delayedEffects = undefined
              enterDeferred(pendingBranch!)
              move(pendingBranch!, suspense.container, anchor, MoveType.ENTER)
              removePlaceholder()
              if (!suspense.pendingBranch) {
                setSuspenseHostEl(suspense, suspense.activeBranch!)
              }
              // still behind the ancestor that took the effects: they run
              // when it reveals the branch, not here
              let hidden = false
              if (pendingAncestor) {
                let top = suspense.container
                let parent
                while ((parent = parentNode(top))) top = parent
                hidden = top === pendingAncestor.hiddenContainer
              }
              if (!hidden) {
                queuePostFlushCb(effects)
                queuePostFlushCb(delayedEffects)
              } else {
                // the ancestor only took the jobs buffered before resolve
                queueEffectWithSuspense(delayedEffects, pendingAncestor!)
              }
              // clear el reference from fallback vnode to allow GC after transition
              if (isInFallback && vnode.ssFallback) {
                vnode.ssFallback.el = null
              }
            } else {
              // the branch never enters: drop the jobs queued for it, as on a
              // discard before resolve
              discardEffects(delayedEffects)
            }
          }
          leavingHooks.afterLeave = afterLeave
        }
        // #7966 when Suspense is wrapped in Transition, fallback may wait for
        // afterLeave before mounting. In that window, activeBranch is still the
        // leaving content, so avoid unmounting it again during resolve.
        if (activeBranch && !suspense.isFallbackMountPending) {
          unmount(activeBranch, parentComponent, suspense, true)
          // clear el reference from fallback vnode to allow GC
          if (!delayEnter && isInFallback && vnode.ssFallback) {
            queuePostRenderEffect(() => (vnode.ssFallback!.el = null), suspense)
          }
        }
        if (!delayEnter) {
          // move content from off-dom container to actual container
          enterDeferred(pendingBranch!)
          move(pendingBranch!, suspense.container, anchor, MoveType.ENTER)
          removePlaceholder()
        }
      }

      clearTimeout(suspense.timeoutTimer)
      suspense.timeoutTimer = undefined
      suspense.isFallbackMountPending = false
      setActiveBranch(suspense, pendingBranch!)
      suspense.pendingBranch = null
      suspense.isInFallback = false

      // a retained async dep only waits for this boundary to resolve: its
      // recovery must not ride on a pending ancestor or on the transition
      let kept = 0
      for (let i = 0; i < effects.length; i++) {
        const effect = effects[i] as SchedulerJob
        if (effect.flags! & SchedulerJobFlags.FLUSH_ON_SUSPENSE_RESOLVE) {
          queuePostFlushCb(effect)
        } else {
          effects[kept++] = effect
        }
      }
      effects.length = kept

      // flush buffered effects
      if (pendingAncestor) {
        // merge buffered post jobs into the pending ancestor
        for (let i = 0; i < effects.length; i++) {
          pendingAncestor.effects.push(effects[i])
        }
      } else if (!delayEnter) {
        // no pending parent suspense nor transition, flush all jobs
        queuePostFlushCb(effects)
      }
      suspense.effects = []

      // resolve parent suspense if all async deps are resolved
      if (isSuspensible) {
        if (
          parentSuspense &&
          parentSuspense.pendingBranch &&
          parentSuspenseId === parentSuspense.pendingId
        ) {
          parentSuspenseId = undefined
          parentSuspense.deps--
          if (parentSuspense.deps === 0 && !sync) {
            parentSuspense.resolve()
          }
        }
      }

      // invoke @resolve event
      triggerEvent(vnode, 'onResolve')
    },

    fallback(fallbackVNode) {
      // the fallback is requested asynchronously (by the `timeout` timer), so
      // the boundary may already be unmounted when we get here. the container
      // is no longer ours in that case.
      if (suspense.isUnmounted || !suspense.pendingBranch) {
        return
      }

      const { vnode, activeBranch, parentComponent, namespace } = suspense

      // invoke @fallback event
      triggerEvent(vnode, 'onFallback')

      const delayEnter =
        fallbackVNode.transition && fallbackVNode.transition.mode === 'out-in'
      const anchor = getBranchAnchor(activeBranch, delayEnter)
      const leavingHooks = activeBranch!.transition
      const mountFallback = () => {
        if (leavingHooks && leavingHooks.afterLeave === mountFallback) {
          delete leavingHooks.afterLeave
        }
        suspense.isFallbackMountPending = false
        // this may run later via `afterLeave`, which is not cancelled when the
        // branch gets unmounted in the meantime.
        if (suspense.isUnmounted || !suspense.isInFallback) {
          return
        }
        // a parent update may have produced a newer fallback vnode while the
        // mount was deferred (its patch is skipped during that window), so
        // mount the latest one
        const latestFallback = suspense.vnode.ssFallback!
        // mount the fallback tree
        patch(
          null,
          latestFallback,
          suspense.container,
          anchor,
          parentComponent,
          null, // fallback tree will not have suspense context
          namespace,
          slotScopeIds,
          optimized,
        )
        removePlaceholder()
        setActiveBranch(suspense, latestFallback)
      }

      if (delayEnter) {
        suspense.isFallbackMountPending = true
        leavingHooks!.afterLeave = mountFallback
      }
      suspense.isInFallback = true

      // unmount current active branch
      unmount(
        activeBranch!,
        parentComponent,
        null, // no suspense so unmount hooks fire now
        true, // shouldRemove
      )

      if (!delayEnter) {
        mountFallback()
      }
    },

    move(container, anchor, type) {
      const branch = suspense.leavePlaceholder || suspense.activeBranch
      if (branch) move(branch, container, anchor, type)
      suspense.container = container
    },

    next() {
      const branch = suspense.leavePlaceholder || suspense.activeBranch
      return branch && next(branch)
    },

    // `namespace` intentionally shadows the boundary's own: the dep must be
    // mounted with the namespace of the position it was rendered at, which can
    // differ from the boundary's (e.g. a component nested inside an <svg>).
    registerDep(instance, setupRenderEffect, optimized, namespace) {
      const isInPendingSuspense = !!suspense.pendingBranch
      if (isInPendingSuspense) {
        suspense.deps++
      }
      const hydratedEl = instance.vnode.el
      // retry from this component
      const render = (asyncSetupResult: unknown) => {
        instance.asyncResolved = true
        const { vnode } = instance
        if (__DEV__) {
          pushWarningContext(vnode)
        }
        handleSetupResult(instance, asyncSetupResult, false)
        if (hydratedEl) {
          // vnode may have been replaced if an update happened before the
          // async dep is resolved.
          vnode.el = hydratedEl
        }
        const placeholder = !hydratedEl && instance.subTree.el
        setupRenderEffect(
          instance,
          vnode,
          // component may have been moved before resolve.
          // if this is not a hydration, instance.subTree will be the comment
          // placeholder.
          parentNode(hydratedEl || instance.subTree.el!)!,
          // anchor will not be used if this is hydration, so only need to
          // consider the comment placeholder case.
          hydratedEl ? null : next(instance.subTree),
          suspense,
          namespace,
          optimized,
        )
        if (placeholder) {
          // clean up placeholder reference
          vnode.placeholder = null
          remove(placeholder)
        }
        updateHOCHostEl(instance, vnode.el)
        if (__DEV__) {
          popWarningContext()
        }
      }
      instance
        .asyncDep!.catch(err => {
          // an unmounted component has no setup outcome to report. check the
          // scope: `isUnmounted` is deferred while the boundary is pending.
          if (instance.scope.active) {
            // don't rethrow in dev: the dep must still be released below
            handleError(err, instance, ErrorCodes.SETUP_FUNCTION, false, true)
          }
          // a failed setup renders nothing instead of its template
          return () => null
        })
        .then(asyncSetupResult => {
          // the dep is only counted while the pending cycle it registered
          // under is still current. a toggle discards that cycle, but the
          // instance can outlive it: kept alive, or in the branch that stayed
          // active. it still needs its render, or it would stay unresolved.
          const isPendingDep =
            isInPendingSuspense && suspense.pendingId === instance.suspenseId
          // an unmounted component still has to release the dep it holds while
          // the boundary is pending: `isUnmounted` can be set while the dep is
          // still counted, e.g. in the branch a timeout replaced with the
          // fallback.
          if (
            suspense.isUnmounted ||
            (instance.isUnmounted && !(isPendingDep && suspense.pendingBranch))
          ) {
            return
          }
          // withAsyncContext defers cleanup to a later microtask, so currentInstance may
          // still be set when Suspense re-enters another component's render path.
          // Clear it first.
          unsetCurrentInstance()
          // The scope is stopped synchronously on unmount, while `isUnmounted`
          // can be deferred until the boundary resolves. Skip rendering but
          // still release the dep so the boundary can resolve.
          if (!instance.scope.active) {
            if (isPendingDep && --suspense.deps === 0) {
              suspense.resolve()
            }
            return
          }
          if (!isPendingDep && suspense.pendingBranch) {
            // the boundary is pending on another cycle. async children this
            // render mounts would register as deps of that cycle and could
            // hold it back, so hold the render until the boundary has resolved.
            // the job survives a discard of that cycle and re-parks itself
            // while a newer one is pending.
            const job: SchedulerJob = () => {
              if (
                instance.isUnmounted ||
                suspense.isUnmounted ||
                !instance.scope.active
              ) {
                return
              }
              if (suspense.pendingBranch) {
                queueEffectWithSuspense(job, suspense)
              } else {
                render(asyncSetupResult)
              }
            }
            job.flags =
              SchedulerJobFlags.REQUEUE_ON_SUSPENSE_DISCARD |
              SchedulerJobFlags.FLUSH_ON_SUSPENSE_RESOLVE
            queueEffectWithSuspense(job, suspense)
            return
          }
          render(asyncSetupResult)
          if (isPendingDep && --suspense.deps === 0) {
            suspense.resolve()
          }
        })
    },

    unmount(parentSuspense, doRemove) {
      suspense.isUnmounted = true
      removePlaceholder()
      clearTimeout(suspense.timeoutTimer)
      suspense.timeoutTimer = undefined
      // release the dep on the pending parent, after the flush so that async
      // deps patched in by the same update are registered first
      if (parentSuspenseId !== undefined) {
        const parent = suspense.parent!
        const pendingId = parentSuspenseId
        parentSuspenseId = undefined
        queuePostFlushCb(() => {
          if (
            parent.pendingId === pendingId &&
            !parent.isUnmounted &&
            --parent.deps === 0
          ) {
            parent.resolve()
          }
        })
      }
      if (suspense.activeBranch) {
        unmount(
          suspense.activeBranch,
          parentComponent,
          parentSuspense,
          doRemove,
        )
      }
      if (suspense.pendingBranch) {
        // the branch was never revealed: its unmount post jobs are discarded
        // with the buffered mount ones, as on a discard before resolve
        unmount(suspense.pendingBranch, parentComponent, suspense, doRemove)
        discardEffects(suspense.effects)
      }
    },
  }

  return suspense
}

function hydrateSuspense(
  node: Node,
  vnode: VNode,
  parentComponent: ComponentInternalInstance | null,
  parentSuspense: SuspenseBoundary | null,
  namespace: ElementNamespace,
  slotScopeIds: string[] | null,
  optimized: boolean,
  rendererInternals: RendererInternals,
  hydrateNode: (
    node: Node,
    vnode: VNode,
    parentComponent: ComponentInternalInstance | null,
    parentSuspense: SuspenseBoundary | null,
    slotScopeIds: string[] | null,
    optimized: boolean,
  ) => Node | null,
): Node | null {
  const suspense = (vnode.suspense = createSuspenseBoundary(
    vnode,
    parentSuspense,
    parentComponent,
    node.parentNode!,
    // eslint-disable-next-line no-restricted-globals
    document.createElement('div'),
    null,
    namespace,
    slotScopeIds,
    optimized,
    rendererInternals,
    true /* hydrating */,
  ))
  // there are two possible scenarios for server-rendered suspense:
  // - success: ssr content should be fully resolved
  // - failure: ssr content should be the fallback branch.
  // however, on the client we don't really know if it has failed or not
  // attempt to hydrate the DOM assuming it has succeeded, but we still
  // need to construct a suspense boundary first
  const result = hydrateNode(
    node,
    (suspense.pendingBranch = vnode.ssContent!),
    parentComponent,
    suspense,
    slotScopeIds,
    optimized,
  )
  if (suspense.deps === 0) {
    suspense.resolve(false, true)
  }
  return result
}

function normalizeSuspenseChildren(vnode: VNode): void {
  const { shapeFlag, children } = vnode
  const isSlotChildren = shapeFlag & ShapeFlags.SLOTS_CHILDREN
  vnode.ssContent = normalizeSuspenseSlot(
    isSlotChildren ? (children as Slots).default : children,
  )
  vnode.ssFallback = isSlotChildren
    ? normalizeSuspenseSlot((children as Slots).fallback)
    : createVNode(Comment)
}

function normalizeSuspenseSlot(s: any) {
  let block: VNode[] | null | undefined
  if (isFunction(s)) {
    const trackBlock = isBlockTreeEnabled && s._c
    if (trackBlock) {
      // disableTracking: false
      // allow block tracking for compiled slots
      // (see ./componentRenderContext.ts)
      s._d = false
      openBlock()
    }
    s = s()
    if (trackBlock) {
      s._d = true
      block = currentBlock
      closeBlock()
    }
  }
  if (isArray(s)) {
    const singleChild = filterSingleRoot(s)
    if (
      __DEV__ &&
      !singleChild &&
      s.some(
        child =>
          child !== NULL_DYNAMIC_COMPONENT &&
          // a comment is no root, e.g. the one a null dynamic component renders
          !(
            isVNode(child) &&
            child.type === Comment &&
            child.children !== 'v-if'
          ),
      )
    ) {
      warn(`<Suspense> slots expect a single root node.`)
    }
    s = singleChild
  }
  s = normalizeVNode(s)
  if (block && !s.dynamicChildren) {
    s.dynamicChildren = block.filter(c => c !== s)
  }
  return s
}

function discardEffects(effects: SchedulerJob[]) {
  for (let i = 0; i < effects.length; i++) {
    const effect = effects[i]
    if (effect.flags! & SchedulerJobFlags.REQUEUE_ON_SUSPENSE_DISCARD) {
      queuePostFlushCb(effect)
    }
  }
  effects.length = 0
}

export function queueEffectWithSuspense(
  fn: Function | Function[],
  suspense: SuspenseBoundary | null,
): void {
  // the branch is pending, or resolved but still waiting for its out-in enter.
  // a recovery render only waits for the boundary to resolve, see resolve()
  const effects =
    suspense &&
    (suspense.pendingBranch
      ? suspense.effects
      : !(
          (fn as SchedulerJob).flags! &
          SchedulerJobFlags.FLUSH_ON_SUSPENSE_RESOLVE
        ) && suspense.delayedEffects)
  if (effects) {
    if (isArray(fn)) {
      // a loop: the jobs held for an out-in enter arrive as one array of any
      // size, and spreading it would overflow the call stack (#15142)
      for (let i = 0; i < fn.length; i++) {
        effects.push(fn[i])
      }
    } else {
      effects.push(fn)
    }
  } else {
    queuePostFlushCb(fn)
  }
}

function setActiveBranch(suspense: SuspenseBoundary, branch: VNode) {
  suspense.activeBranch = branch
  if (!suspense.leavePlaceholder) {
    setSuspenseHostEl(suspense, branch)
  }
}

function setSuspenseHostEl(suspense: SuspenseBoundary, branch: VNode) {
  const { vnode, parentComponent } = suspense
  let el = branch.el
  // if branch has no el after patch, it's a HOC wrapping async components
  // drill and locate the placeholder comment node
  while (!el && branch.component) {
    branch = branch.component.subTree
    el = branch.el
  }
  vnode.el = el
  // in case suspense is the root node of a component,
  // recursively update the HOC el
  if (parentComponent && parentComponent.subTree === vnode) {
    parentComponent.vnode.el = el
    updateHOCHostEl(parentComponent, el)
  }
}

function isVNodeSuspensible(vnode: VNode) {
  const suspensible = vnode.props && vnode.props.suspensible
  return suspensible != null && suspensible !== false
}
