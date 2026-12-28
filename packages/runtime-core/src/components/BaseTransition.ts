import {
  type ComponentInternalInstance,
  type ComponentOptions,
  type ConcreteComponent,
  type GenericComponentInstance,
  type SetupContext,
  getCurrentInstance,
} from '../component'
import {
  Comment,
  Fragment,
  type VNode,
  type VNodeArrayChildren,
  VaporSlot,
  cloneVNode,
  createCommentVNode,
  isSameVNodeType,
} from '../vnode'
import { warn } from '../warning'
import { isVaporInteropEnabled } from '../vaporInteropState'
import { isKeepAlive } from './KeepAlive'
import { EffectFlags, toRaw } from '@vue/reactivity'
import { ErrorCodes, callWithAsyncErrorHandling } from '../errorHandling'
import {
  NOOP,
  PatchFlags,
  ShapeFlags,
  extend,
  isArray,
  isFunction,
} from '@vue/shared'
import { onBeforeUnmount, onMounted } from '../apiLifecycle'
import { isTeleport } from './Teleport'
import {
  type RendererElement,
  getVaporInterface,
  isVaporComponent,
} from '../renderer'
import { isHmrUpdating } from '../hmr'
import { filterSingleRoot } from '../componentRenderUtils'
import { type SchedulerJob, queueJob } from '../scheduler'

type Hook<T = () => void> = T | T[]

export const leaveCbKey: unique symbol = Symbol('_leaveCb')
export const enterCbKey: unique symbol = Symbol('_enterCb')

export interface BaseTransitionProps<HostElement = RendererElement> {
  mode?: 'in-out' | 'out-in' | 'default'
  appear?: boolean

  // If true, indicates this is a transition that doesn't actually insert/remove
  // the element, but toggles the show / hidden status instead.
  // The transition hooks are injected, but will be skipped by the renderer.
  // Instead, a custom directive can control the transition by calling the
  // injected hooks (e.g. v-show).
  persisted?: boolean

  // Hooks. Using camel case for easier usage in render functions & JSX.
  // In templates these can be written as @before-enter="xxx" as prop names
  // are camelized.
  onBeforeEnter?: Hook<(el: HostElement) => void>
  onEnter?: Hook<(el: HostElement, done: () => void) => void>
  onAfterEnter?: Hook<(el: HostElement) => void>
  onEnterCancelled?: Hook<(el: HostElement) => void>
  // leave
  onBeforeLeave?: Hook<(el: HostElement) => void>
  onLeave?: Hook<(el: HostElement, done: () => void) => void>
  onAfterLeave?: Hook<(el: HostElement) => void>
  onLeaveCancelled?: Hook<(el: HostElement) => void> // only fired in persisted mode
  // appear
  onBeforeAppear?: Hook<(el: HostElement) => void>
  onAppear?: Hook<(el: HostElement, done: () => void) => void>
  onAfterAppear?: Hook<(el: HostElement) => void>
  onAppearCancelled?: Hook<(el: HostElement) => void>
}

export interface TransitionHooks<HostElement = RendererElement> {
  mode: BaseTransitionProps['mode']
  persisted: boolean
  beforeEnter(el: HostElement): void
  enter(el: HostElement): void
  leave(el: HostElement, remove: () => void): void
  clone(vnode: VNode): TransitionHooks<HostElement>
  // optional
  afterLeave?(): void
  delayLeave?(
    el: HostElement,
    earlyRemove: () => void,
    delayedLeave: () => void,
  ): void
  delayedLeave?(): void
}

export type TransitionHookCaller = <T extends any[] = [el: any]>(
  hook: Hook<(...args: T) => void> | undefined,
  args?: T,
) => void

export type PendingCallback = (cancelled?: boolean) => void

export interface TransitionState {
  isMounted: boolean
  isLeaving: boolean
  isUnmounting: boolean
  // Track pending leave callbacks for children of the same key.
  // This is used to force remove leaving a child when a new copy is entering.
  leavingNodes: Map<any, Record<string, any>>
}

export interface TransitionElement {
  // in persisted mode (e.g. v-show), the same element is toggled, so the
  // pending enter/leave callbacks may need to be cancelled if the state is toggled
  // before it finishes.
  [enterCbKey]?: PendingCallback
  [leaveCbKey]?: PendingCallback
}

export function useTransitionState(): TransitionState {
  const state: TransitionState = {
    isMounted: false,
    isLeaving: false,
    isUnmounting: false,
    leavingNodes: new Map(),
  }
  onMounted(() => {
    state.isMounted = true
  })
  onBeforeUnmount(() => {
    state.isUnmounting = true
  })
  return state
}

const TransitionHookValidator = [Function, Array]

export const BaseTransitionPropsValidators: Record<string, any> = {
  mode: String,
  appear: Boolean,
  persisted: Boolean,
  // enter
  onBeforeEnter: TransitionHookValidator,
  onEnter: TransitionHookValidator,
  onAfterEnter: TransitionHookValidator,
  onEnterCancelled: TransitionHookValidator,
  // leave
  onBeforeLeave: TransitionHookValidator,
  onLeave: TransitionHookValidator,
  onAfterLeave: TransitionHookValidator,
  onLeaveCancelled: TransitionHookValidator,
  // appear
  onBeforeAppear: TransitionHookValidator,
  onAppear: TransitionHookValidator,
  onAfterAppear: TransitionHookValidator,
  onAppearCancelled: TransitionHookValidator,
}

// true once BaseTransition or TransitionGroup is in the bundle (set by their
// exports): the vapor interop keeps its transition paths behind it
export let isTransitionEnabled = false

export function withTransitionEnabled<T>(value: T): T {
  isTransitionEnabled = true
  return value
}

// whether a mounted child renders nothing a Transition can leave: a comment
// root, through components (a vapor one asks the vapor renderer)
function isEmptyTransitionChild(
  vnode: VNode,
  instance: GenericComponentInstance,
): boolean {
  if (vnode.type === Comment) return true
  if (vnode.type === Fragment) {
    const child =
      isArray(vnode.children) && filterSingleRoot(vnode.children, false)
    return !child || isEmptyTransitionChild(child, instance)
  }
  if (
    isVaporInteropEnabled &&
    (vnode.type === VaporSlot ||
      isVaporComponent(vnode.type as ConcreteComponent))
  ) {
    return !getVaporInterface(
      instance as ComponentInternalInstance,
      vnode,
    ).hasTransitionChild(vnode)
  }
  return (
    !!vnode.component &&
    isEmptyTransitionChild(vnode.component.subTree, instance)
  )
}

const BaseTransitionImpl: ComponentOptions = {
  name: `BaseTransition`,

  props: BaseTransitionPropsValidators,

  setup(props: BaseTransitionProps, { slots }: SetupContext) {
    const instance = getCurrentInstance()!
    const state = useTransitionState()
    let resumeAfterLeave: (() => void) | undefined

    return () => {
      const child = resolveTransitionChild(
        slots.default && slots.default(),
        !!instance.subTree,
      )
      if (!child) {
        return
      }

      // there's no need to track reactivity for these props so use the raw
      // props for a bit better perf
      const rawProps = toRaw(props)
      const { mode } = rawProps
      // check mode
      checkTransitionMode(mode)

      return prepareTransitionSwitch(
        instance.subTree,
        child,
        rawProps,
        state,
        instance,
        mode === 'out-in'
          ? (resumeAfterLeave ||= () => {
              // #6835: update even when the active branch is undefined.
              if (!(instance.effect.flags & EffectFlags.STOP)) {
                // A synchronous leave finishes before its patch has mounted
                // the placeholder, so resume after that patch completes.
                if (instance.effect.running) {
                  const job: SchedulerJob = () => {
                    if (!(instance.effect.flags & EffectFlags.STOP)) {
                      instance.update()
                    }
                  }
                  job.i = instance
                  queueJob(job)
                } else {
                  instance.update()
                }
              }
            })
          : NOOP,
      )
    }
  },
}

if (__COMPAT__) {
  BaseTransitionImpl.__isBuiltIn = true
}

function findNonCommentChild(children: VNode[]): VNode {
  let child: VNode = children[0]
  if (children.length > 1) {
    let hasFound = false
    // locate first non-comment child
    for (const c of children) {
      if (c.type !== Comment) {
        if (__DEV__ && hasFound) {
          // warn more than one non-comment child
          warn(
            '<transition> can only be used on a single element or component. ' +
              'Use <transition-group> for lists.',
          )
          break
        }
        child = c
        hasFound = true
        if (!__DEV__) break
      }
    }
  }
  return child
}

// export the public type for h/tsx inference
// also to avoid inline import() in generated d.ts files
export const BaseTransition = /*@__PURE__*/ withTransitionEnabled(
  BaseTransitionImpl,
) as unknown as {
  new (): {
    $props: BaseTransitionProps<any>
    $slots: {
      default(): VNode[]
    }
  }
}

function getLeavingNodesForType(
  state: TransitionState,
  vnode: VNode,
): Record<string, VNode> {
  const { leavingNodes } = state
  let leavingVNodesCache = leavingNodes.get(vnode.type)!
  if (!leavingVNodesCache) {
    leavingVNodesCache = Object.create(null)
    leavingNodes.set(vnode.type, leavingVNodesCache)
  }
  return leavingVNodesCache
}

export interface TransitionHooksContext {
  setLeavingNodeCache: (node: any) => void
  unsetLeavingNodeCache: (node: any) => void
  earlyRemove: () => void
  // vnode-only: vapor hooks live on blocks and are never cloned
  cloneHooks?: (node: any) => TransitionHooks
}

// The transition hooks are attached to the vnode as vnode.transition
// and will be called at appropriate timing in the renderer.
export function resolveTransitionHooks(
  vnode: VNode,
  props: BaseTransitionProps<any>,
  state: TransitionState,
  instance: GenericComponentInstance,
): TransitionHooks {
  const key = String(vnode.key)
  const leavingVNodesCache = getLeavingNodesForType(state, vnode)
  const context: TransitionHooksContext = {
    setLeavingNodeCache: () => {
      leavingVNodesCache[key] = vnode
    },
    unsetLeavingNodeCache: () => {
      if (leavingVNodesCache[key] === vnode) {
        delete leavingVNodesCache[key]
      }
    },
    earlyRemove: () => {
      const leavingVNode = leavingVNodesCache[key]
      if (leavingVNode && isSameVNodeType(vnode, leavingVNode)) {
        const leavingRoot = getTransitionRoot(leavingVNode)
        // out-in: a kept-alive vapor component switching its root while it
        // leaves mounts the new one in the storage. Ending the leave here would
        // resume the held switch in the middle of that mount. A vdom component
        // patched to a vapor root still points to the old `el`.
        if (
          isVaporInteropEnabled &&
          state.isLeaving &&
          leavingRoot &&
          isVaporComponent(leavingRoot.type as ConcreteComponent) &&
          leavingRoot.el === leavingVNode.el
        ) {
          return
        }
        // A component's el still points to its leaving root during patch.
        const leavingCb =
          (leavingVNode.el as TransitionElement)[leaveCbKey] ||
          (leavingRoot && (leavingRoot.el as TransitionElement)[leaveCbKey])
        if (leavingCb) {
          // force early removal (not cancelled)
          leavingCb()
        }
      }
    },
    cloneHooks: vnode => {
      return resolveTransitionHooks(vnode, props, state, instance)
    },
  }

  const hooks = baseResolveTransitionHooks(context, props, state, instance)
  // a vapor slot transitions the blocks it renders itself (see the interop
  // `slot()`): hand it what vapor hooks are resolved from, in the shape of a
  // VaporTransition root's hooks
  if (isVaporInteropEnabled && vnode.type === VaporSlot) {
    extend(hooks, { __vapor: true, props, state, instance })
  }
  return hooks
}

// shared between vdom and vapor
export function baseResolveTransitionHooks(
  context: TransitionHooksContext,
  props: BaseTransitionProps<any>,
  state: TransitionState,
  instance: GenericComponentInstance,
): TransitionHooks {
  const {
    setLeavingNodeCache,
    unsetLeavingNodeCache,
    earlyRemove,
    cloneHooks,
  } = context

  const {
    appear,
    mode,
    persisted = false,
    onBeforeEnter,
    onEnter,
    onAfterEnter,
    onEnterCancelled,
    onBeforeLeave,
    onLeave,
    onAfterLeave,
    onLeaveCancelled,
    onBeforeAppear,
    onAppear,
    onAfterAppear,
    onAppearCancelled,
  } = props

  const callHook: TransitionHookCaller = (hook, args) => {
    hook &&
      callWithAsyncErrorHandling(
        hook,
        instance,
        ErrorCodes.TRANSITION_HOOK,
        args,
      )
  }

  const callAsyncHook = (
    hook: Hook<(el: any, done: () => void) => void>,
    args: [TransitionElement, () => void],
  ) => {
    const done = args[1]
    callHook(hook, args)
    if (isArray(hook)) {
      if (hook.every(hook => hook.length <= 1)) done()
    } else if (hook.length <= 1) {
      done()
    }
  }

  const hooks: TransitionHooks<TransitionElement> = {
    mode,
    persisted,
    beforeEnter(el) {
      let hook = onBeforeEnter
      if (!state.isMounted) {
        if (appear) {
          hook = onBeforeAppear || onBeforeEnter
        } else {
          return
        }
      }
      // for same element (v-show)
      if (el[leaveCbKey]) {
        el[leaveCbKey](true /* cancelled */)
      }
      // for toggled element with same key (v-if)
      earlyRemove()
      callHook(hook, [el])
    },

    enter(el) {
      // an element that is leaving does not enter. In in-out mode, the
      // element that waits for this enter leaves now.
      if (!isHmrUpdating && el[leaveCbKey]) {
        if (hooks.delayedLeave) hooks.delayedLeave()
        return
      }
      let hook = onEnter
      let afterHook = onAfterEnter
      let cancelHook = onEnterCancelled
      if (!state.isMounted) {
        if (appear) {
          hook = onAppear || onEnter
          afterHook = onAfterAppear || onAfterEnter
          cancelHook = onAppearCancelled || onEnterCancelled
        } else {
          return
        }
      }
      let called = false
      el[enterCbKey] = (cancelled?) => {
        if (called) return
        called = true
        if (cancelled) {
          callHook(cancelHook, [el])
        } else {
          callHook(afterHook, [el])
        }
        if (hooks.delayedLeave) {
          hooks.delayedLeave()
        }
        el[enterCbKey] = undefined
      }
      const done = el[enterCbKey]!.bind(null, false)
      if (hook) {
        callAsyncHook(hook, [el, done])
      } else {
        done()
      }
    },

    leave(el, remove) {
      // const key = String(vnode.key)
      if (el[enterCbKey]) {
        el[enterCbKey](true /* cancelled */)
      }
      if (state.isUnmounting) {
        return remove()
      }
      callHook(onBeforeLeave, [el])
      let called = false
      el[leaveCbKey] = (cancelled?) => {
        if (called) return
        called = true
        remove()
        if (cancelled) {
          callHook(onLeaveCancelled, [el])
        } else {
          callHook(onAfterLeave, [el])
        }
        el[leaveCbKey] = undefined
        unsetLeavingNodeCache(el)
      }
      setLeavingNodeCache(el)
      const done = el[leaveCbKey]!.bind(null, false)
      if (onLeave) {
        callAsyncHook(onLeave, [el, done])
      } else {
        done()
      }
    },

    clone(node) {
      if (!cloneHooks) return hooks
      const cloned = cloneHooks(node)
      // Mode callbacks can be installed after a Suspense branch is cloned.
      cloned.afterLeave = () => {
        if (hooks.afterLeave) hooks.afterLeave()
      }
      cloned.delayLeave = (el, earlyRemove, delayedLeave) => {
        if (hooks.delayLeave) hooks.delayLeave(el, earlyRemove, delayedLeave)
        else delayedLeave()
      }
      cloned.delayedLeave = () => {
        if (hooks.delayedLeave) hooks.delayedLeave()
      }
      return cloned
    },
  }

  return hooks
}

// the placeholder really only handles one special case: KeepAlive
// in the case of a KeepAlive in a leave phase we need to return a KeepAlive
// placeholder with empty content to avoid the KeepAlive instance from being
// unmounted.
function emptyPlaceholder(vnode: VNode): VNode | undefined {
  if (isKeepAlive(vnode)) {
    vnode = cloneVNode(vnode)
    vnode.children = null
    return vnode
  }
}

export function getInnerChild(vnode: VNode): VNode | undefined {
  if (!isKeepAlive(vnode)) {
    if (isTeleport(vnode.type) && vnode.children) {
      return findNonCommentChild(vnode.children as VNode[])
    }

    return vnode
  }
  // #7121,#12465 get the component subtree if it's been mounted
  if (vnode.component) {
    return vnode.component.subTree
  }

  const { shapeFlag, children } = vnode

  if (children) {
    if (shapeFlag & ShapeFlags.ARRAY_CHILDREN) {
      return (children as VNodeArrayChildren)[0] as VNode
    }

    if (
      shapeFlag & ShapeFlags.SLOTS_CHILDREN &&
      isFunction((children as any).default)
    ) {
      return (children as any).default()
    }
  }
}

export function resolveTransitionChild(
  children: VNode[] | undefined,
  renderEmpty: boolean = false,
): VNode | undefined {
  const branches = children && getTransitionRawChildren(children, true)
  return branches && branches.length
    ? findNonCommentChild(branches)
    : renderEmpty
      ? // Keep explicit default-slot conditionals on the same transition path
        // as regular v-if branches, which render a comment placeholder.
        createCommentVNode()
      : undefined
}

/**
 * @internal
 */
export function prepareTransitionSwitch(
  previous: VNode | null | undefined,
  next: VNode,
  props: BaseTransitionProps<any>,
  state: TransitionState,
  instance: GenericComponentInstance,
  resumeAfterLeave: () => void,
  delayedLeaveSource?: TransitionHooks,
): VNode | undefined {
  const previousInner = previous && getInnerChild(previous)
  // a mounted vapor slot runs its own leave and enters its next branch: it
  // stays until something else replaces it and takes the leave over
  if (
    state.isLeaving &&
    !(
      isVaporInteropEnabled &&
      previousInner &&
      previousInner.type === VaporSlot
    )
  ) {
    return emptyPlaceholder(next)
  }

  const nextInner = getInnerChild(next)
  if (!nextInner) {
    return emptyPlaceholder(next)
  }
  const enterHooks = resolveTransitionHooks(nextInner, props, state, instance)
  if (delayedLeaveSource) {
    forwardDelayedLeave(enterHooks, delayedLeaveSource)
  }
  if (nextInner.type !== Comment) {
    setTransitionHooks(nextInner, enterHooks)
  }

  const mode = props.mode
  if (
    previous &&
    previousInner &&
    !isSameVNodeType(previousInner, nextInner) &&
    !isEmptyTransitionChild(previousInner, instance)
  ) {
    const leavingHooks = prepareLeavingTransitionHooks(
      previousInner,
      props,
      state,
      instance,
    )
    if (
      (nextInner.type !== Comment || state.isLeaving) &&
      (mode === 'out-in' || mode === 'in-out') &&
      applyTransitionModeSwitch(
        previousInner,
        leavingHooks,
        mode === 'in-out' ? () => enterHooks : undefined,
        props,
        state,
        resumeAfterLeave,
      )
    ) {
      return emptyPlaceholder(next)
    }
  }
  return next
}

function forwardDelayedLeave(
  hooks: TransitionHooks,
  source: TransitionHooks | undefined,
): void {
  const delayedLeave = source && source.delayedLeave
  if (!delayedLeave) return

  hooks.delayedLeave = () => {
    if (source.delayedLeave === delayedLeave) {
      delayedLeave()
    }
    delete hooks.delayedLeave
  }
}

/**
 * Prepares an outgoing VNode when the incoming branch belongs to another
 * renderer. Returns true under out-in, where that branch is a comment
 * child's: no mode holds for it, the leave runs on its own and
 * `resumeAfterLeave` follows it.
 *
 * @internal
 */
export function prepareTransitionLeave(
  previous: VNode,
  enterHooks: TransitionHooks | undefined,
  props: BaseTransitionProps<any>,
  state: TransitionState,
  instance: GenericComponentInstance,
  resumeAfterLeave: () => void,
): boolean {
  const previousInner = getInnerChild(previous)
  if (!previousInner || isEmptyTransitionChild(previousInner, instance)) {
    return false
  }

  const leavingHooks = prepareLeavingTransitionHooks(
    previousInner,
    props,
    state,
    instance,
  )
  if (props.mode === 'out-in') {
    leavingHooks.afterLeave = resumeAfterLeave
    return true
  }
  return applyTransitionModeSwitch(
    previousInner,
    leavingHooks,
    enterHooks ? () => enterHooks : undefined,
    props,
    state,
    resumeAfterLeave,
  )
}

function prepareLeavingTransitionHooks(
  previousInner: VNode,
  props: BaseTransitionProps<any>,
  state: TransitionState,
  instance: GenericComponentInstance,
): TransitionHooks {
  // update old tree's hooks in case of dynamic transition
  const leavingHooks = resolveTransitionHooks(
    previousInner,
    props,
    state,
    instance,
  )
  return setTransitionHooks(previousInner, leavingHooks)
}

function applyTransitionModeSwitch(
  leavingVNode: VNode,
  leavingHooks: TransitionHooks,
  getEnterHooks: (() => TransitionHooks | undefined) | undefined,
  props: BaseTransitionProps<any>,
  state: TransitionState,
  resumeAfterLeave: () => void,
): boolean {
  if (props.mode === 'out-in') {
    state.isLeaving = true
    leavingHooks.afterLeave = () => {
      state.isLeaving = false
      resumeAfterLeave()
      delete leavingHooks.afterLeave
    }
    return true
  } else if (props.mode === 'in-out' && getEnterHooks) {
    let delayedLeavingVNode: VNode | undefined = leavingVNode
    leavingHooks.delayLeave = (
      el: TransitionElement,
      earlyRemove,
      delayedLeave,
    ) => {
      const enterHooks = getEnterHooks()
      if (!enterHooks) {
        delayedLeave()
        return
      }
      const vnode = delayedLeavingVNode!
      const leavingVNodesCache = getLeavingNodesForType(state, vnode)
      leavingVNodesCache[String(vnode.key)] = vnode
      // early removal callback
      el[leaveCbKey] = () => {
        earlyRemove()
        el[leaveCbKey] = undefined
        delete enterHooks.delayedLeave
        delete leavingHooks.delayLeave
        delayedLeavingVNode = undefined
      }
      enterHooks.delayedLeave = () => {
        delayedLeave()
        delete enterHooks.delayedLeave
        delete leavingHooks.delayLeave
        delayedLeavingVNode = undefined
      }
    }
  }
  return false
}

export function setTransitionHooks(
  vnode: VNode,
  hooks: TransitionHooks,
): TransitionHooks {
  if (vnode.shapeFlag & ShapeFlags.COMPONENT && vnode.component) {
    vnode.transition = hooks
    if (
      isVaporInteropEnabled &&
      isVaporComponent(vnode.type as ConcreteComponent)
    ) {
      getVaporInterface(vnode.component, vnode).setTransitionHooks(
        vnode.component,
        hooks,
      )
    } else {
      const subTree = vnode.component.subTree
      return setTransitionHooks(
        isTeleport(subTree.type) ? getInnerChild(subTree) || subTree : subTree,
        hooks,
      )
    }
  } else if (__FEATURE_SUSPENSE__ && vnode.shapeFlag & ShapeFlags.SUSPENSE) {
    const suspense = vnode.suspense
    if (suspense) {
      // Only the visible branch participates in this mode switch.
      const branch = suspense.isHydrating
        ? suspense.pendingBranch
        : suspense.activeBranch
      if (branch) return setTransitionHooks(branch, hooks.clone(branch))
    } else {
      vnode.ssContent!.transition = hooks.clone(vnode.ssContent!)
      vnode.ssFallback!.transition = hooks.clone(vnode.ssFallback!)
    }
  } else {
    vnode.transition = hooks
    if (vnode.type === Fragment && isArray(vnode.children)) {
      const child = filterSingleRoot(vnode.children, false)
      if (child) {
        setTransitionHooks(child, hooks)
      }
    }
  }
  return hooks
}

export function getTransitionRawChildren(
  children: VNode[],
  keepComment: boolean = false,
  parentKey?: VNode['key'],
): VNode[] {
  let ret: VNode[] = []
  let keyedFragmentCount = 0
  for (let i = 0; i < children.length; i++) {
    let child = children[i]
    // #5360 inherit parent key in case of <template v-for>
    const key =
      parentKey == null
        ? child.key
        : String(parentKey) + String(child.key != null ? child.key : i)
    // handle fragment children case, e.g. v-for
    if (child.type === Fragment) {
      if (child.patchFlag & PatchFlags.KEYED_FRAGMENT) keyedFragmentCount++
      ret = ret.concat(
        getTransitionRawChildren(child.children as VNode[], keepComment, key),
      )
    }
    // comment placeholders should be skipped, e.g. v-if
    else if (keepComment || child.type !== Comment) {
      ret.push(key != null ? cloneVNode(child, { key }) : child)
    }
  }
  // #1126 if a transition children list contains multiple sub fragments, these
  // fragments will be merged into a flat children array. Since each v-for
  // fragment may contain different static bindings inside, we need to de-op
  // these children to force full diffs to ensure correct behavior.
  if (keyedFragmentCount > 1) {
    for (let i = 0; i < ret.length; i++) {
      ret[i].patchFlag = PatchFlags.BAIL
    }
  }
  return ret
}

/**
 * dev-only
 */
export function checkTransitionMode(mode: string | undefined): void {
  if (
    __DEV__ &&
    mode &&
    mode !== 'in-out' &&
    mode !== 'out-in' &&
    mode !== 'default'
  ) {
    warn(`invalid <transition> mode: ${mode}`)
  }
}

export function getTransitionRoot(vnode: VNode): VNode | undefined {
  if (
    vnode.component &&
    (!isVaporInteropEnabled ||
      !isVaporComponent(vnode.type as ConcreteComponent))
  ) {
    return getTransitionRoot(vnode.component.subTree)
  }
  if (vnode.type === Fragment) {
    const child =
      isArray(vnode.children) && filterSingleRoot(vnode.children, false)
    return child ? getTransitionRoot(child) : undefined
  }
  if (vnode.type !== Comment) {
    return vnode
  }
}
