import {
  type BaseTransitionProps,
  type ElementWithTransition,
  type GenericComponentInstance,
  type TransitionGroupProps,
  type TransitionProps,
  TransitionPropsValidators,
  type TransitionState,
  type VShowElement,
  baseApplyTranslation,
  callPendingCbs,
  currentInstance,
  forceReflow,
  getTransitionGroupOrigins,
  getTransitionGroupPosition,
  getTransitionGroupShift,
  handleMovedChildren,
  hasCSSTransform,
  isAsyncWrapper,
  onBeforeUpdate,
  onUpdated,
  pendingTransitionGroups,
  queuePostRenderEffect,
  resolveTransitionProps,
  restoreCurrentInstance,
  setCurrentInstance,
  useTransitionState,
  vShowHidden,
  warn,
} from '@vue/runtime-dom'
import { NO, type Namespace, Namespaces, extend, isArray } from '@vue/shared'
import {
  type Block,
  type BlockFn,
  type TransitionBlock,
  type VaporTransitionHooks,
  type VaporTransitionState,
  insert,
  registerNestedVDOMCleanup,
} from '../block'
import { renderEffect } from '../renderEffect'
import {
  type KeyContext,
  ROOT_KEY_CONTEXT,
  type ResolvedTransitionBlock,
  enterFragmentKeyContext,
  enterSlotKeyContext,
  getTransitionElement,
  isValidTransitionBlock,
  ownKey,
  resolveTransitionHooks,
  setChildTransitionHooks,
  transitionTypeOf,
  withDefaultKey,
} from './Transition'
import {
  type VaporComponentInstance,
  type VaporComponentOptions,
  isVaporComponent,
} from '../component'
import { type RawProps, trackRawValues } from '../componentProps'
import { createElement } from '../dom/node'
import {
  DynamicFragment,
  type VaporFragment,
  getFragmentKey,
  isForBlock,
  isForFragment,
  isFragment,
  isVaporSlotOutlet,
} from '../fragment'
import {
  type DefineVaporComponent,
  defineVaporComponent,
} from '../apiDefineComponent'
import {
  adoptTemplate,
  advanceHydrationNode,
  claimAnchor,
  cleanupHydrationTail,
  createFragmentClaim,
  currentHydrationNode,
  hydrateBlock,
  isHydrating,
  locateEndAnchor,
  locateHydrationNode,
  nextLogicalSibling,
  setCurrentHydrationNode,
  trimHydrationBoundary,
} from '../dom/hydration'
import {
  applyTransitionHooks,
  groupName,
  isSlotFallbackBlock,
  isTransitionEnabled,
  registerTransitionHooks,
} from '../transition'
import {
  getAsyncWrapperInner,
  isAsyncComponentEnabled,
} from '../asyncComponentState'
import { isInteropEnabled } from '../vdomInteropState'

type Position = ReturnType<typeof getTransitionGroupPosition>
const positionMap = new WeakMap<TransitionBlock, Position>()
const newPositionMap = new WeakMap<TransitionBlock, Position>()

type TransitionGroupUpdateOwner = VaporFragment | VaporComponentInstance

type TransitionGroupUpdateHooks = {
  beforeUpdate: () => void
  updated: () => void
}

const enum UpdateState {
  IDLE,
  // old positions recorded
  SNAPSHOT,
  // moves queued
  QUEUED,
}

// owners whose updates already report to their TransitionGroup
const trackedTransitionGroupOwners = new WeakSet<TransitionGroupUpdateOwner>()

// Without the vdom interop, the only hooks a fragment holds before a
// Transition registers the full set are a group's.
const applyGroupHooks = (
  block: Block,
  hooks: VaporTransitionHooks,
): VaporTransitionHooks => {
  if (hooks.applyGroup) {
    hooks.applyGroup(block, hooks.props, hooks.state, hooks.instance)
  }
  return hooks
}

// The namespace of the wrapper element, as the compiler resolved it, and the
// static tag it holds for when the tag name decided it. Under a private key:
// every string key of the group's props is the user's.
const nsKey: unique symbol = Symbol()

type NamespaceHint = [ns: Namespace, tag?: string]
type NamespacedRawProps = RawProps & { [nsKey]?: NamespaceHint }

export function setTagNs(
  rawProps: RawProps,
  ns: Namespace,
  tag?: string,
): RawProps {
  ;(rawProps as NamespacedRawProps)[nsKey] = [ns, tag]
  return rawProps
}

const decorate = <T extends VaporComponentOptions>(t: T): T => {
  delete (t.props! as any).mode
  return t
}

const VaporTransitionGroupImpl = /*@__PURE__*/ defineVaporComponent({
  name: groupName,

  props: /*@__PURE__*/ extend({}, TransitionPropsValidators, {
    tag: String,
    moveClass: String,
  }),

  setup(props: TransitionGroupProps, { slots }) {
    if (!isTransitionEnabled) {
      registerTransitionHooks(
        applyTransitionHooks || applyGroupHooks,
        NO,
        NO,
        NO,
        NO,
      )
    }

    const instance = currentInstance as VaporComponentInstance
    const state: VaporTransitionState = useTransitionState()

    // use proxy to keep props reference stable
    let cssTransitionProps!: BaseTransitionProps<Element>
    const propsProxy = new Proxy({} as BaseTransitionProps<Element>, {
      get(_, key) {
        return cssTransitionProps[key as keyof BaseTransitionProps<Element>]
      },
    })

    let prevChildren: ResolvedTransitionBlock[] = []
    // Multiple child owners can update in the same flush (e.g. a VDOM child
    // props update plus the surrounding v-for keyed diff). Keep the first old
    // position snapshot, then apply moves after child render jobs have flushed.
    let pending = UpdateState.IDLE
    let slottedBlock: Block = []
    let origins: ReturnType<typeof getTransitionGroupOrigins>
    let moves: boolean | undefined
    let moveElement: Element | undefined
    const willMove = () => {
      if (moves === undefined) {
        moveElement = getFirstConnectedChild(prevChildren)
        moves = !!(
          moveElement &&
          hasCSSTransform(
            moveElement as ElementWithTransition,
            moveElement.parentNode as Node,
            props.moveClass || `${props.name || 'v'}-move`,
          )
        )
      }
      return moves
    }

    const beforeUpdate = () => {
      if (pending) return
      pending = UpdateState.SNAPSHOT
      prevChildren = []
      moves = undefined
      // collect-only: the snapshot loop below reads elements and existing
      // hooks; skip owner tracking and key-inheritance bookkeeping.
      const children = resolveTransitionBlocks(
        slottedBlock,
        undefined,
        undefined,
        true,
      )
      for (let i = 0; i < children.length; i++) {
        const child = children[i]
        const el =
          isValidTransitionBlock(child) && child.$transition
            ? getTransitionElement(child)
            : undefined
        if (
          el &&
          // Hidden v-show nodes have no previous layout box to animate from.
          !(el as VShowElement)[vShowHidden]
        ) {
          prevChildren.push(child)
          positionMap.set(child, el.getBoundingClientRect())
        }
      }
      const firstChild = getFirstConnectedChild(prevChildren)
      if (firstChild) {
        origins = getTransitionGroupOrigins(instance, firstChild)
        pendingTransitionGroups.set(instance, {
          root: firstChild.parentNode!,
          willMove,
        })
      }
    }

    const flushUpdated = () => {
      // nested Suspense boundaries can deliver a buffered flush twice
      if (!pending) return
      pending = UpdateState.IDLE
      pendingTransitionGroups.delete(instance)
      if (!prevChildren.length) return

      const moveClass = props.moveClass || `${props.name || 'v'}-move`
      if (!willMove()) {
        prevChildren = []
        origins = undefined
        moveElement = undefined
        return
      }

      prevChildren.forEach(child => {
        // pending enter/move cbs live on the element, which for interop
        // children is not the block itself
        const el = getTransitionElement(child)
        if (el) callPendingCbs(el)
      })

      const shift = origins && getTransitionGroupShift(origins, moveElement!)
      origins = undefined
      prevChildren.forEach(child => recordPosition(child, shift))
      const movedChildren = prevChildren.filter(applyTranslation)

      // force reflow to put everything in position; use the group's own
      // document so this works inside iframes / foreign documents
      forceReflow(moveElement)
      moveElement = undefined

      movedChildren.forEach(c =>
        handleMovedChildren(
          getTransitionElement(c) as ElementWithTransition,
          moveClass,
        ),
      )
      prevChildren = []
    }

    const updated = () => {
      if (pending !== UpdateState.SNAPSHOT) return
      pending = UpdateState.QUEUED
      queuePostRenderEffect(flushUpdated, undefined, instance.suspense)
    }

    onBeforeUpdate(beforeUpdate)
    onUpdated(updated)
    const updateHooks: TransitionGroupUpdateHooks = { beforeUpdate, updated }
    const onUpdateOwner = (owner: TransitionGroupUpdateOwner) =>
      trackTransitionGroupUpdate(owner, instance, updateHooks)

    // The wrapper element is static configuration, not animated content:
    // `tag` is read once. (vdom only remounts the children on a tag change
    // because the parent re-render patches the root vnode type.)
    const tag = props.tag
    const hint = (instance.rawProps as NamespacedRawProps)[nsKey]
    // <svg> and <math> open their own namespace, wherever they are
    const ns =
      tag === 'svg'
        ? Namespaces.SVG
        : tag === 'math'
          ? Namespaces.MATH_ML
          : hint && (hint[1] === undefined || hint[1] === tag)
            ? hint[0]
            : undefined
    // without a tag the server wraps the group in a range of its own
    let close: Node | null = null
    if (isHydrating) {
      const claim = tag ? undefined : createFragmentClaim()
      locateHydrationNode(claim)
      if (claim && claim.start) {
        close = claimAnchor(locateEndAnchor(claim.start)!)
      }
    }
    let isMounted = false

    if (__DEV__) {
      state.refresh = () => {
        applyGroupTransitionHooks(
          slottedBlock,
          propsProxy,
          state,
          instance,
          onUpdateOwner,
        )
      }
    }

    renderEffect(() => {
      cssTransitionProps = resolveTransitionProps(props)
      // The shared baseResolveTransitionHooks destructures props eagerly, so
      // hooks already applied to mounted children capture stale values when
      // reactive transition props change. Mirror Transition's re-resolve by
      // re-applying group hooks onto the current children. Children mid-leave
      // are no longer collected and keep the hooks their leave started with.
      if (isMounted) {
        applyGroupTransitionHooks(
          slottedBlock,
          propsProxy,
          state,
          instance,
          onUpdateOwner,
        )
      }
    }, true)

    const renderChildren = (
      slot: BlockFn | undefined,
      // the dynamic slot path renders through its fragment
      run: (render: BlockFn) => void = render => render(),
    ): Block => {
      let container: Element | undefined
      run(() => {
        // adopted inside the render: a wrapper mismatch is owned by the
        // render's hydrateBlock (the fragment's, or the group's setup), and
        // turns the rest of this callback into a client render
        container = tag
          ? isHydrating
            ? (adoptTemplate(currentHydrationNode!, `<${tag}/>`, ns) as Element)
            : createElement(tag, ns)
          : undefined
        let nextNode: Node | null = null
        if (isHydrating && container) {
          // the cursor sits on the container itself when it is empty
          nextNode = nextLogicalSibling(container)
          setCurrentHydrationNode(container.firstChild || container)
        }
        try {
          const block =
            (slot && (isHydrating ? hydrateBlock(slot) : slot())) || []
          applyGroupTransitionHooks(
            block,
            propsProxy,
            state,
            instance,
            onUpdateOwner,
          )
          slottedBlock = block
          if (container) {
            // the rows of a pending boundary enter on its reveal
            if (!isHydrating) insert(block, container, null, instance.suspense)
            registerNestedVDOMCleanup(block)
            return container
          }
          return block
        } finally {
          if (isHydrating && container) {
            // server children the slot did not take are the container's to drop
            const cur = currentHydrationNode
            if (cur && cur.parentNode === container) {
              cleanupHydrationTail(cur, container)
            }
            setCurrentHydrationNode(nextNode)
          }
        }
      })
      if (isHydrating && close) {
        trimHydrationBoundary(close)
        if (currentHydrationNode === close) advanceHydrationNode(close)
        close = null
      }
      isMounted = true
      return container || slottedBlock
    }

    if (!instance.rawSlots.$) return renderChildren(slots.default)

    // Dynamic slot sources can add/remove the default slot after setup, so
    // the group re-renders it through a DynamicFragment (as Transition does).
    const frag = new DynamicFragment(
      0,
      __DEV__ ? 'transition-group' : undefined,
    )
    let currentSlot: BlockFn | undefined
    renderEffect(() => {
      const slot = slots.default
      if (isMounted && slot === currentSlot) return
      renderChildren(slot, render => frag.update(render))
      currentSlot = slot
    })
    return frag
  },
})

export const VaporTransitionGroup: DefineVaporComponent<
  {},
  string,
  TransitionGroupProps
> = /*@__PURE__*/ decorate(VaporTransitionGroupImpl)

// Composed keys of the current resolution pass. Owners compose bottom-up, so
// a child under nested keyed owners reads its inner composition here first.
// The roots of a keyed list row leave it as the row keys them: the owners
// above never rekey a row.
type ComposedKeys = Map<ResolvedTransitionBlock, any>

export function resolveTransitionBlocks(
  block: Block,
  // called with the key context the fragment resolves in
  onFragment?: (frag: VaporFragment, ctx?: KeyContext) => void,
  onUpdateOwner?: (owner: TransitionGroupUpdateOwner) => void,
  // collect elements only, skipping key/type inheritance side effects
  collectOnly = false,
  // the key context `block` resolves in: a composing one keys the roots
  // under its key, as vdom's keys compose under their slot fragment's
  ctx: KeyContext = ROOT_KEY_CONTEXT,
): ResolvedTransitionBlock[] {
  const children: ResolvedTransitionBlock[] = []
  if (collectOnly) {
    collectTransitionBlocks(block, children, onFragment, onUpdateOwner)
    return children
  }
  const keys: ComposedKeys = new Map()
  collectTransitionBlocks(block, children, onFragment, onUpdateOwner, keys, ctx)
  if (ctx.type) {
    for (let i = 0; i < children.length; i++) {
      children[i].$ttype = ctx.type
    }
  }
  if (ctx.slot && ctx.index !== undefined) {
    for (let i = 0; i < children.length; i++) {
      if (keys.has(children[i]) && keys.get(children[i]) == null) {
        keys.set(children[i], '.' + ctx.index)
      }
    }
  }
  if (ctx.type || ctx.slot || ctx.key != null) {
    resolveOwnerKey(children, 0, ctx.key, keys, !!ctx.type, ctx.slot)
  }
  keys.forEach((key, child) => (child.$tkey = key))
  return children
}

// `ctx` records the per-fragment key context, read back by the group's
// applyGroup closures on branch re-renders; list keys are composed bottom-up
// below. Both are skipped by the collect-only pass.
function collectTransitionBlocks(
  block: Block,
  children: ResolvedTransitionBlock[],
  onFragment?: (frag: VaporFragment, ctx?: KeyContext) => void,
  onUpdateOwner?: (owner: TransitionGroupUpdateOwner) => void,
  keys?: ComposedKeys,
  ctx?: KeyContext,
): void {
  if (block instanceof Node) {
    if (block instanceof Element) {
      children.push(block)
      if (keys) keys.set(block, (block as ResolvedTransitionBlock).$key)
    }
  } else if (isVaporComponent(block)) {
    const isRootSlot = block.block && isVaporSlotOutlet(block.block)
    if (onUpdateOwner && !isRootSlot) onUpdateOwner(block)

    const start = children.length
    collectTransitionBlocks(
      block.block,
      children,
      onFragment,
      isRootSlot ? onUpdateOwner : undefined,
      keys,
      ctx &&
        (isRootSlot
          ? withDefaultKey(ctx, block.$key)
          : ctx.type
            ? ctx
            : isAsyncComponentEnabled &&
                isAsyncWrapper(block) &&
                getAsyncWrapperInner(block) === undefined
              ? withDefaultKey(ctx, block.$key)
              : {
                  key: ownKey(ctx, block.$key),
                  type: transitionTypeOf(block),
                }),
    )
    if (keys) {
      if (!isRootSlot) {
        const t = transitionTypeOf(block)
        for (let i = start; i < children.length; i++) {
          children[i].$ttype = t
        }
      }
      // a root-slot component is transparent, like the slot outlet it wraps
      resolveOwnerKey(
        children,
        start,
        block.$key,
        keys,
        !isRootSlot,
        ctx && ctx.slot,
      )
    }
  } else if (isArray(block)) {
    // under a composing key an unkeyed root takes its position, as on a
    // branch re-render inside it (ownKey)
    const isSlotted = !!(keys && ctx && ctx.slot)
    const rootKey = isSlotted ? ownKey(ctx!, undefined) : undefined
    for (let i = 0; i < block.length; i++) {
      const start = children.length
      collectTransitionBlocks(
        block[i],
        children,
        onFragment,
        onUpdateOwner,
        keys,
        isSlotted ? { key: rootKey, slot: true, index: i } : ctx,
      )
      if (isSlotted) {
        for (let j = start; j < children.length; j++) {
          const child = children[j]
          if (keys!.has(child) && keys!.get(child) == null) {
            keys!.set(child, '.' + i)
          }
        }
      }
    }
  } else if (isFragment(block)) {
    // ForBlock wrappers have no transition consumers of their own: they
    // override neither insert nor remove (the only readers of fragment
    // $transition) and their update hook arrays are never invoked. Skip the
    // per-item hook/owner bookkeeping and only collect their contents.
    const isItem = isForBlock(block)
    if (!isItem) {
      if (onFragment) onFragment(block, ctx)
      if (onUpdateOwner) onUpdateOwner(block)
    }
    if (isInteropEnabled && block.vnode) {
      children.push(block)
      if (keys) keys.set(block, block.$key)
    } else {
      const key = isItem ? block.key : getFragmentKey(block)
      const start = children.length
      const contentCtx =
        ctx &&
        (isItem
          ? key == null
            ? ctx
            : ctx.type
              ? {
                  key: ctx.key != null ? String(ctx.key) + String(key) : key,
                  type: ctx.type,
                }
              : {
                  key: ctx.key != null ? String(ctx.key) + String(key) : key,
                  slot: true,
                }
          : contentKeyContext(block, ctx))
      if (isForFragment(block)) {
        // `nodes` wraps the rows beside the parent anchor
        const nodes = block.nodes
        for (let i = 0; i < nodes.length; i++) {
          collectTransitionBlocks(
            nodes[i],
            children,
            onFragment,
            onUpdateOwner,
            keys,
            contentCtx,
          )
        }
      } else {
        collectTransitionBlocks(
          block.nodes,
          children,
          onFragment,
          onUpdateOwner,
          keys,
          contentCtx,
        )
      }
      if (!keys) return
      if (!isItem) {
        if (!(ctx && ctx.type) && isSlotFallbackBlock(block.nodes)) {
          resolveOwnerKey(
            children,
            start,
            (block.slotName === undefined ? '' : '_' + block.slotName) + '_fb',
            keys,
            false,
            true,
          )
          if (ctx && ctx.slot) {
            resolveOwnerKey(children, start, key, keys, false, true)
          }
        } else {
          resolveOwnerKey(children, start, key, keys, false, ctx && ctx.slot)
        }
      } else if (key != null) {
        // a keyed row keys the roots under it by its key in the context
        // (enterRowKeyContext), the same for a row resolved alone later; an
        // unkeyed row composes nothing: its roots keep their own keys
        const { key: rowKey, type } = contentCtx!
        for (let i = start; i < children.length; i++) {
          const child = children[i]
          // the rows of a nested list are keyed already
          if (!keys.has(child)) continue
          const inner = keys.get(child)
          child.$tkey = inner != null ? String(rowKey) + String(inner) : rowKey
          if (type) child.$ttype = type
          keys.delete(child)
        }
      }
    }
  }
}

// The key context a fragment's content resolves in, on the collect and when
// the fragment renders more later (createFor's insert, a branch switch): a
// branch takes the branch key of that render. A list's rows ignore the
// position of the list and of the `[rows, anchor]` wrapper in its `nodes`, as
// a row inserted later resolves alone (createFor's applyGroup).
function contentKeyContext(
  frag: VaporFragment,
  ctx: KeyContext,
  block: Block = frag.nodes,
): KeyContext {
  if (isForFragment(frag)) {
    return ctx.type || ctx.index === undefined
      ? ctx
      : { key: ctx.key, slot: ctx.slot }
  }
  const contentCtx = enterFragmentKeyContext(frag, ctx)
  return isSlotFallbackBlock(block)
    ? enterSlotKeyContext(contentCtx, frag, true)
    : contentCtx
}

// vdom key semantics for the block owning the collected roots: a component
// is the child vnode, so its key is final for a single root; a fragment only
// supplies the default key of its single root. Multiple roots compose the
// owner key with each root's key, as vdom does for fragment children. Under
// a composing key a fragment composes its single root's key too, as the key
// context folds it on a branch re-render.
function resolveOwnerKey(
  children: ResolvedTransitionBlock[],
  start: number,
  key: any,
  keys: ComposedKeys,
  final: boolean,
  slot?: boolean,
): void {
  if (children.length - start === 1) {
    const child = children[start]
    if (!keys.has(child)) return
    const inner = keys.get(child)
    if (final || inner == null) keys.set(child, key)
    else if (slot && key != null) keys.set(child, String(key) + String(inner))
    return
  }
  composeOwnerKey(children, start, key, keys)
}

function composeOwnerKey(
  children: ResolvedTransitionBlock[],
  start: number,
  key: any,
  keys: ComposedKeys,
): void {
  if (key == null) return
  for (let i = start; i < children.length; i++) {
    const child = children[i]
    if (!keys.has(child)) continue
    const inner = keys.get(child)
    keys.set(child, String(key) + String(inner != null ? inner : i - start))
  }
}

// `onUpdateOwner` tracks the owners' updates for a vapor group: a vdom group's
// own render and updated hook cover what that tracking reports (the rows' input
// effects, created under the vdom owner, re-render it). `ctx` keys the rows
// under its slot's key.
export function applyGroupTransitionHooks(
  block: Block,
  props: TransitionProps,
  state: TransitionState,
  instance: GenericComponentInstance,
  onUpdateOwner?: (owner: TransitionGroupUpdateOwner) => void,
  ctx?: KeyContext,
): ResolvedTransitionBlock[] {
  const fragments: [VaporFragment, KeyContext][] = []
  const children = resolveTransitionBlocks(
    block,
    (frag, ctx) => fragments.push([frag, ctx!]),
    onUpdateOwner,
    false,
    ctx,
  )
  for (let i = 0; i < children.length; i++) {
    const child = children[i]
    if (isValidTransitionBlock(child)) {
      if (child.$tkey != null) {
        setChildTransitionHooks(
          child,
          resolveTransitionHooks(child, props, state, instance),
        )
      } else if (__DEV__) {
        warn(`<transition-group> children must be keyed`)
      }
    }
  }

  // propagate hooks to inner fragments for reusing during insert new items:
  // what a fragment renders later resolves in its content's context
  fragments.forEach(([frag, ctx]) => {
    const hooks = resolveTransitionHooks(frag, props, state, instance)
    hooks.applyGroup = groupApplier(frag, ctx, onUpdateOwner)
    frag.$transition = hooks
  })
  return children
}

// A separate function: a closure created in `applyGroupTransitionHooks` chains
// to its context, which holds every fragment collected there, removed rows
// included.
function groupApplier(
  frag: VaporFragment,
  ctx: KeyContext,
  onUpdateOwner?: (owner: TransitionGroupUpdateOwner) => void,
): VaporTransitionHooks['applyGroup'] {
  return (block, props, state, instance) =>
    applyGroupTransitionHooks(
      block,
      props,
      state,
      instance,
      onUpdateOwner,
      contentKeyContext(frag, ctx, block),
    )
}

function trackTransitionGroupUpdate(
  owner: TransitionGroupUpdateOwner,
  instance: GenericComponentInstance,
  updateHooks: TransitionGroupUpdateHooks,
): void {
  if (trackedTransitionGroupOwners.has(owner)) return

  if (isFragment(owner)) {
    trackedTransitionGroupOwners.add(owner)
    ;(owner.bu ||= []).push(updateHooks.beforeUpdate)
    ;(owner.u ||= []).push(updateHooks.updated)
    return
  }

  // Inputs that cannot change never notify - skip the tracking effect.
  if (!owner.hasDynamicProps) return
  trackedTransitionGroupOwners.add(owner)

  // A component child can update from parent-driven props without re-running
  // the surrounding v-for fragment. Track delivered parent inputs instead of
  // using component updated hooks, because child-local state updates should
  // not trigger TransitionGroup move bookkeeping. This matches VDOM behavior.
  // The effect belongs to the group instance, so its runs report through the
  // group's own beforeUpdate/updated hooks and the scheduler orders it ahead
  // of the child's effects; it lives in the child's scope to die with the row.
  const prevGroup = setCurrentInstance(instance, owner.scope)
  try {
    renderEffect(() => {
      trackRawValues(owner)
    })
  } finally {
    restoreCurrentInstance(prevGroup)
  }
}

function recordPosition(c: ResolvedTransitionBlock, shift?: Position) {
  const el = getTransitionElement(c)
  if (el) newPositionMap.set(c, getTransitionGroupPosition(el, shift))
}

function applyTranslation(
  c: ResolvedTransitionBlock,
): ResolvedTransitionBlock | undefined {
  const el = getTransitionElement(c)
  if (
    el &&
    baseApplyTranslation(
      positionMap.get(c)!,
      newPositionMap.get(c)!,
      el as ElementWithTransition,
    )
  ) {
    return c
  }
}

function getFirstConnectedChild(
  children: ResolvedTransitionBlock[],
): Element | undefined {
  for (let i = 0; i < children.length; i++) {
    const child = children[i]
    const el = getTransitionElement(child)
    if (el && el.isConnected) return el
  }
}
