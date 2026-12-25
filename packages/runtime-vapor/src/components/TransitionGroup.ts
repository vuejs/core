import {
  type BaseTransitionProps,
  type ElementWithTransition,
  type GenericComponentInstance,
  type TransitionGroupProps,
  TransitionPropsValidators,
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
import {
  type Namespace,
  Namespaces,
  extend,
  isArray,
  isFunction,
  isObject,
} from '@vue/shared'
import {
  type Block,
  type BlockFn,
  EMPTY_BLOCK,
  type VaporTransitionHooks,
  type VaporTransitionState,
  insert,
  registerNestedVDOMCleanup,
} from '../block'
import { createRawRenderEffect, renderEffect } from '../renderEffect'
import {
  type KeyContext,
  ROOT_KEY_CONTEXT,
  type ResolvedTransitionBlock,
  enterFragmentKeyContext,
  enterSlotKeyContext,
  getTransitionElement,
  ownKey,
  resolveTransitionHooks,
  setChildTransitionHooks,
  transitionTypeOf,
  withDefaultKey,
} from './Transition'
import {
  type VaporComponentInstance,
  VaporInstanceFlags,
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
  isSlotOutletFragment,
  isVaporSlotOutlet,
} from '../fragment'
import type { DefineVaporComponent } from '../apiDefineComponent'
import {
  type CommentAnchor,
  adoptElement,
  advanceHydrationNode,
  claimAnchor,
  claimFragmentStart,
  currentHydrationNode,
  hydrateBlock,
  hydrateElementChildren,
  locateEndAnchor,
  locateHydrationNode,
  trimHydrationBoundary,
} from '../dom/hydration'
import { isHydrating } from '../dom/hydrationState'
import {
  enableGroupTransition,
  groupName,
  hasSlotFallbackBlock,
  hasTagNs,
  isSlotFallbackBlock,
  isTransitionDefined,
  isVaporTransition,
  markTagNs,
  tagNsKey,
} from '../transition'
import {
  getAsyncWrapperInner,
  isAsyncComponentEnabled,
} from '../asyncComponentState'
import { interopKey, isInteropEnabled } from '../vdomInteropState'
import { isDynamicSlotsEnabled } from '../slotState'
import { isVShowEnabled } from '../vShowState'

type Position = ReturnType<typeof getTransitionGroupPosition>

type TransitionGroupUpdateOwner = VaporFragment | VaporComponentInstance

const enum UpdateState {
  IDLE,
  SNAPSHOT,
  QUEUED,
}

const trackedTransitionGroupOwners = new WeakSet<TransitionGroupUpdateOwner>()

const applyGroupHooks = (
  block: Block,
  hooks: VaporTransitionHooks,
): VaporTransitionHooks => {
  if (hooks.g) hooks.g(block)
  return hooks
}

type NamespaceHint = [ns: Namespace, tag?: string]
type NamespacedRawProps = RawProps & { [tagNsKey]?: NamespaceHint }

export function setTagNs(
  rawProps: RawProps,
  ns: Namespace,
  tag?: string,
): RawProps {
  markTagNs()
  ;(rawProps as NamespacedRawProps)[tagNsKey] = [ns, tag]
  return rawProps
}

// Set by `VaporTransitionGroup`: the static variant leaves it off, so the
// tag / slot switching below tree-shakes out.
let isDynamicGroupEnabled = false

function setupTransitionGroup(
  props: TransitionGroupProps,
  slots: Record<string, any>,
  dynamic?: boolean,
): Block {
  enableGroupTransition(applyGroupHooks)

  const instance = currentInstance as VaporComponentInstance
  const state: VaporTransitionState = useTransitionState()

  let prevChildren: ResolvedTransitionBlock[] = []
  let prevPositions: Position[] = []
  let pending = UpdateState.IDLE
  let slottedBlock: Block = EMPTY_BLOCK
  let origins: ReturnType<typeof getTransitionGroupOrigins>
  let moves: boolean | undefined
  let moveElement: Element | undefined
  let currentTag: string | undefined

  const rawProps = instance.rawProps as NamespacedRawProps
  const hasDynamicTag =
    isDynamicGroupEnabled &&
    !!dynamic &&
    !!(instance.vf & VaporInstanceFlags.HAS_DYNAMIC_PROPS) &&
    (isFunction(rawProps) ||
      (isInteropEnabled && !!(rawProps as any)[interopKey]))
  const hasDynamicSlot =
    isDynamicGroupEnabled &&
    !!dynamic &&
    isDynamicSlotsEnabled &&
    !!instance.rawSlots.$

  const getMoveClass = () => props.moveClass || (props.name || 'v') + '-move'

  const willMove = () => {
    if (moves === undefined) {
      moveElement = getFirstConnectedChild(prevChildren)
      moves = !!(
        moveElement &&
        hasCSSTransform(
          moveElement as ElementWithTransition,
          moveElement.parentNode as Node,
          getMoveClass(),
        )
      )
    }
    return moves
  }

  const beforeUpdate = () => {
    if (pending || (hasDynamicTag && props.tag !== currentTag)) return
    pending = UpdateState.SNAPSHOT
    prevChildren = []
    prevPositions = []
    moves = undefined
    const children = resolveTransitionBlocks(
      slottedBlock,
      undefined,
      undefined,
      true,
    )
    let firstChild: Element | undefined
    const sample = (child: ResolvedTransitionBlock, el?: Element) => {
      if (
        el &&
        (!(isVShowEnabled || isInteropEnabled) ||
          !(el as VShowElement)[vShowHidden])
      ) {
        prevChildren.push(child)
        prevPositions.push(el.getBoundingClientRect())
        if (!firstChild && el.isConnected) firstChild = el
      }
    }
    for (let i = 0; i < children.length; i++) {
      const child = children[i]
      if (!child.$transition) continue
      const rows = isInteropEnabled && getGroupElements(child)
      if (rows) {
        for (let j = 0; j < rows.length; j++) sample(rows[j], rows[j])
      } else {
        sample(child, getTransitionElement(child))
      }
    }
    if (firstChild) {
      origins = getTransitionGroupOrigins(instance, firstChild)
      pendingTransitionGroups.set(instance, {
        root: firstChild.parentNode!,
        willMove,
      })
    }
  }

  const flushUpdated = () => {
    if (!pending) return
    pending = UpdateState.IDLE
    pendingTransitionGroups.delete(instance)
    if (!prevChildren.length) return

    const moveClass = getMoveClass()
    if (!willMove()) {
      prevChildren = []
      prevPositions = []
      origins = moveElement = undefined
      return
    }

    const els: ElementWithTransition[] = []
    const oldPos: Position[] = []
    for (let i = 0; i < prevChildren.length; i++) {
      const el = getTransitionElement(prevChildren[i]) as
        | ElementWithTransition
        | undefined
      if (el) {
        callPendingCbs(el)
        els.push(el)
        oldPos.push(prevPositions[i])
      }
    }
    prevChildren = []
    prevPositions = []

    const shift = origins && getTransitionGroupShift(origins, moveElement!)
    origins = undefined
    const newPos: Position[] = []
    for (let i = 0; i < els.length; i++) {
      newPos.push(getTransitionGroupPosition(els[i], shift))
    }

    const moved: ElementWithTransition[] = []
    for (let i = 0; i < els.length; i++) {
      const el = els[i]
      if (baseApplyTranslation(oldPos[i], newPos[i], el)) {
        moved.push(el)
      }
    }

    forceReflow(moveElement)
    moveElement = undefined

    for (let i = 0; i < moved.length; i++) {
      handleMovedChildren(moved[i], moveClass)
    }
  }

  const updated = () => {
    if (pending !== UpdateState.SNAPSHOT) return
    pending = UpdateState.QUEUED
    queuePostRenderEffect(flushUpdated, undefined, instance.suspense)
  }

  onBeforeUpdate(beforeUpdate)
  onUpdated(updated)
  const onUpdateOwner = (owner: TransitionGroupUpdateOwner) =>
    trackTransitionGroupUpdate(owner, instance, beforeUpdate, updated)

  const hint = hasTagNs ? rawProps[tagNsKey] : undefined
  const resolveNs = (tag: string): Namespace | undefined =>
    tag === 'svg'
      ? Namespaces.SVG
      : tag === 'math'
        ? Namespaces.MATH_ML
        : hint && (hint[1] === undefined || hint[1] === tag)
          ? hint[0]
          : undefined

  let isMounted = false
  const applyHooks = (block: Block) =>
    applyGroupTransitionHooks(
      block,
      state.props!,
      state,
      instance,
      onUpdateOwner,
    )

  if (__DEV__) {
    state.refresh = () => applyHooks(slottedBlock)
  }

  if (
    instance.vf & VaporInstanceFlags.HAS_DYNAMIC_PROPS ||
    isObject(props.duration)
  ) {
    createRawRenderEffect(() => {
      state.props = resolveTransitionProps(props)
      if (isMounted && (!hasDynamicTag || props.tag === currentTag)) {
        applyHooks(slottedBlock)
      }
    }).run()
  } else {
    state.props = resolveTransitionProps(props)
  }

  const initialTag = props.tag
  let open: CommentAnchor | null = null
  if (isHydrating) {
    locateHydrationNode()
    if (!initialTag) open = claimFragmentStart()
  }

  const renderSlot = (slot: BlockFn | undefined, registerCleanup = false) => {
    const b =
      (slot && (isHydrating ? hydrateBlock(slot) : slot())) || EMPTY_BLOCK
    if (registerCleanup) registerNestedVDOMCleanup(b)
    applyHooks(b)
    return (slottedBlock = b)
  }

  const renderTag = (tag: string, content: () => Block): Element => {
    const ns = resolveNs(tag)
    const mount = (el: Element) => {
      insert(content(), el, null, instance.suspense)
      return el
    }
    if (!isHydrating) return mount(createElement(tag, ns))
    return hydrateBlock(() => {
      const el = adoptElement(currentHydrationNode, tag, ns)
      return isHydrating
        ? hydrateElementChildren(el, () => (content(), el))
        : mount(el)
    })
  }

  const label = __DEV__ ? 'transition-group' : undefined
  // A wrapper stays while only the slot changes: its rows re-render through a
  // fragment of their own inside it.
  const renderWrapper = (tag: string) =>
    renderTag(tag, () => {
      if (!hasDynamicSlot) return renderSlot(slots.default, true)
      const rows = new DynamicFragment(0, label)
      renderEffect(() => {
        const slot = slots.default as BlockFn | undefined
        rows.update(slot && (() => renderSlot(slot)), slot)
        if (!slot) renderSlot(slot)
      })
      registerNestedVDOMCleanup(rows)
      return rows
    })

  if (hasDynamicTag || (!initialTag && hasDynamicSlot)) {
    const frag = new DynamicFragment(0, label)
    if (isHydrating && open) frag.hydrationStart = open
    renderEffect(() => {
      const tag = hasDynamicTag ? props.tag : initialTag
      const slot = tag ? undefined : (slots.default as BlockFn | undefined)
      if (isMounted && tag && !currentTag) {
        // Leaving the fragment for a wrapper unmounts the rows without their
        // leave transitions (matches vdom).
        const rows = resolveTransitionBlocks(
          slottedBlock,
          undefined,
          undefined,
          true,
        )
        for (let i = 0; i < rows.length; i++) rows[i].$transition = undefined
      }
      currentTag = tag
      frag.update(
        tag ? () => renderWrapper(tag) : slot && (() => renderSlot(slot)),
        tag || slot,
      )
      if (!tag && !slot) renderSlot(slot)
      isMounted = true
    })
    return frag
  }

  let res: Block
  if (initialTag) {
    res = renderWrapper(initialTag)
  } else {
    const close = open && claimAnchor(locateEndAnchor(open)!)
    res = renderSlot(slots.default)
    if (isHydrating && close) {
      trimHydrationBoundary(close)
      if (currentHydrationNode === close) advanceHydrationNode(close)
    }
  }
  isMounted = true
  return res
}

const transitionGroupProps = /*@__PURE__*/ (() => {
  const props = extend({}, TransitionPropsValidators, {
    tag: String,
    moveClass: String,
  })
  delete (props as any).mode
  return props
})()

// Compiler-emitted variant for non-root static tag (or tagless) and static
// default slot.
export const VaporStaticTransitionGroup: DefineVaporComponent<
  {},
  string,
  TransitionGroupProps
> = {
  name: groupName,
  __vapor: true,
  props: transitionGroupProps,
  setup: (props: TransitionGroupProps, { slots }: { slots: any }) =>
    setupTransitionGroup(props, slots),
} as any

export const VaporTransitionGroup: DefineVaporComponent<
  {},
  string,
  TransitionGroupProps
> = {
  name: groupName,
  __vapor: true,
  props: transitionGroupProps,
  setup: (props: TransitionGroupProps, { slots }: { slots: any }) => {
    isDynamicGroupEnabled = true
    return setupTransitionGroup(props, slots, true)
  },
} as any

const KEY_DONE = {}

function setBlockType(
  children: ResolvedTransitionBlock[],
  start: number,
  type: any,
): void {
  for (let i = start; i < children.length; i++) children[i].$ttype = type
}

function fillBlockIndex(keys: any[], start: number, idx: number): void {
  for (let i = start; i < keys.length; i++) {
    if (keys[i] == null) keys[i] = '.' + idx
  }
}

function applyBlockKey(
  keys: any[],
  start: number,
  key: any,
  final: boolean,
  slot?: boolean,
): void {
  if (keys.length - start === 1) {
    const inner = keys[start]
    if (inner === KEY_DONE) return
    if (final || inner == null) keys[start] = key
    else if (slot && key != null) keys[start] = String(key) + String(inner)
    return
  }
  if (key == null) return
  for (let i = start; i < keys.length; i++) {
    const inner = keys[i]
    if (inner === KEY_DONE) continue
    keys[i] = String(key) + String(inner != null ? inner : i - start)
  }
}

export function resolveTransitionBlocks(
  block: Block,
  onFragment?: (frag: VaporFragment, ctx?: KeyContext) => void,
  onUpdateOwner?: (owner: TransitionGroupUpdateOwner) => void,
  collectOnly = false,
  ctx: KeyContext = ROOT_KEY_CONTEXT,
): ResolvedTransitionBlock[] {
  const children: ResolvedTransitionBlock[] = []
  const keys: any[] | undefined = collectOnly ? undefined : []

  const collect = (
    node: Block,
    keyCtx?: KeyContext,
    trackOwner = !!onUpdateOwner,
  ): void => {
    if (node instanceof Node) {
      if (node instanceof Element) {
        children.push(node)
        if (keys) keys.push((node as ResolvedTransitionBlock).$key)
      }
    } else if (isVaporComponent(node)) {
      if (isTransitionDefined && isVaporTransition(node.type)) return
      if (!keys && !trackOwner) {
        collect(node.block, undefined, false)
        return
      }
      const isRootSlot = node.block && isVaporSlotOutlet(node.block)
      if (trackOwner && !isRootSlot) onUpdateOwner!(node)

      const start = children.length
      collect(
        node.block,
        keyCtx &&
          (isRootSlot
            ? withDefaultKey(keyCtx, node.$key)
            : keyCtx.type
              ? keyCtx
              : isAsyncComponentEnabled &&
                  isAsyncWrapper(node) &&
                  getAsyncWrapperInner(node) === undefined
                ? withDefaultKey(keyCtx, node.$key)
                : {
                    key: ownKey(keyCtx, node.$key),
                    type: transitionTypeOf(node),
                  }),
        isRootSlot && trackOwner,
      )
      if (keys) {
        if (!isRootSlot) setBlockType(children, start, transitionTypeOf(node))
        applyBlockKey(
          keys,
          start,
          node.$key,
          !isRootSlot,
          keyCtx && keyCtx.slot,
        )
      }
    } else if (isArray(node)) {
      const isSlotted = !!(keys && keyCtx && keyCtx.slot)
      const rootKey = isSlotted ? ownKey(keyCtx!, undefined) : undefined
      for (let i = 0; i < node.length; i++) {
        const start = children.length
        collect(
          node[i],
          isSlotted ? { key: rootKey, slot: true, index: i } : keyCtx,
          trackOwner,
        )
        if (isSlotted) fillBlockIndex(keys!, start, i)
      }
    } else if (isFragment(node)) {
      const isItem = isForBlock(node)
      if (!isItem && trackOwner) onUpdateOwner!(node)
      if (
        !isItem &&
        isInteropEnabled &&
        node.vnode &&
        !isSlotOutletFragment(node)
      ) {
        children.push(node)
        if (keys) keys.push(node.$key)
      } else {
        if (!isItem && onFragment) onFragment(node, keyCtx)
        // vdom rows take their hooks from the outlet's (syncTransitionHooks)
        if (isInteropEnabled && getGroupElements(node)) {
          if (collectOnly) children.push(node)
          return
        }
        const key = keys
          ? isItem
            ? node.key
            : getFragmentKey(node)
          : undefined
        const start = children.length
        let contentCtx: KeyContext | undefined
        if (keyCtx) {
          if (isItem) {
            if (key == null) contentCtx = keyCtx
            else {
              const k =
                keyCtx.key != null ? String(keyCtx.key) + String(key) : key
              contentCtx = keyCtx.type
                ? { key: k, type: keyCtx.type }
                : { key: k, slot: true }
            }
          } else {
            contentCtx = contentKeyContext(node, keyCtx)
          }
        }
        if (isForFragment(node)) {
          const nodes = node.nodes
          for (let i = 0; i < nodes.length; i++) {
            collect(nodes[i], contentCtx, trackOwner)
          }
        } else {
          collect(node.nodes, contentCtx, trackOwner)
        }
        if (!keys) return
        if (!isItem) {
          if (
            hasSlotFallbackBlock &&
            !(keyCtx && keyCtx.type) &&
            isSlotFallbackBlock(node.nodes)
          ) {
            applyBlockKey(
              keys,
              start,
              (node.slotName === undefined ? '' : '_' + node.slotName) + '_fb',
              false,
              true,
            )
            if (keyCtx && keyCtx.slot)
              applyBlockKey(keys, start, key, false, true)
          } else {
            applyBlockKey(keys, start, key, false, keyCtx && keyCtx.slot)
          }
        } else if (key != null) {
          const { key: rowKey, type } = contentCtx!
          for (let i = start; i < children.length; i++) {
            const inner = keys[i]
            if (inner === KEY_DONE) continue
            const c = children[i]
            c.$tkey = inner != null ? String(rowKey) + String(inner) : rowKey
            if (type) c.$ttype = type
            keys[i] = KEY_DONE
          }
        }
      }
    }
  }

  collect(block, keys ? ctx : undefined)
  if (!keys) return children
  if (ctx.type) setBlockType(children, 0, ctx.type)
  if (ctx.slot && ctx.index !== undefined) fillBlockIndex(keys, 0, ctx.index)
  if (ctx.type || ctx.slot || ctx.key != null) {
    applyBlockKey(keys, 0, ctx.key, !!ctx.type, ctx.slot)
  }
  for (let i = 0; i < children.length; i++) {
    if (keys[i] !== KEY_DONE) children[i].$tkey = keys[i]
  }
  return children
}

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
  return hasSlotFallbackBlock && isSlotFallbackBlock(block)
    ? enterSlotKeyContext(contentCtx, frag, true)
    : contentCtx
}

export function applyGroupTransitionHooks(
  block: Block,
  props: BaseTransitionProps<Element>,
  state: VaporTransitionState,
  instance: GenericComponentInstance,
  onUpdateOwner?: (owner: TransitionGroupUpdateOwner) => void,
  ctx?: KeyContext,
): ResolvedTransitionBlock[] {
  const children = resolveTransitionBlocks(
    block,
    (frag, fragCtx) => {
      const hooks = (frag.$transition = {
        g: groupApplier(frag, fragCtx!, props, state, instance, onUpdateOwner),
        state,
      } as VaporTransitionHooks)
      if (isInteropEnabled && frag.syncTransitionHooks) {
        // what the vdom rows of an outlet resolve their hooks from
        hooks.props = props
        hooks.instance = instance as VaporComponentInstance
        // and the key they compose under
        hooks.$tkey = ownKey(fragCtx!, undefined)
        frag.syncTransitionHooks()
      }
    },
    onUpdateOwner,
    false,
    ctx,
  )
  for (let i = 0; i < children.length; i++) {
    const child = children[i]
    if (child.$tkey != null) {
      setChildTransitionHooks(
        child,
        resolveTransitionHooks(child, props, state, instance, false),
      )
    } else if (__DEV__) {
      warn(`<transition-group> children must be keyed`)
    }
  }
  return children
}

// Top-level so the returned closure does not capture `block` / `children`.
function groupApplier(
  frag: VaporFragment,
  ctx: KeyContext,
  props: BaseTransitionProps<Element>,
  state: VaporTransitionState,
  instance: GenericComponentInstance,
  onUpdateOwner?: (owner: TransitionGroupUpdateOwner) => void,
): VaporTransitionHooks['g'] {
  return b =>
    applyGroupTransitionHooks(
      b,
      state.props || props,
      state,
      instance,
      onUpdateOwner,
      contentKeyContext(frag, ctx, b),
    )
}

function trackTransitionGroupUpdate(
  owner: TransitionGroupUpdateOwner,
  instance: GenericComponentInstance,
  beforeUpdate: () => void,
  updated: () => void,
): void {
  if (trackedTransitionGroupOwners.has(owner)) return

  if (isFragment(owner)) {
    trackedTransitionGroupOwners.add(owner)
    ;(owner.bu ||= []).push(beforeUpdate)
    ;(owner.u ||= []).push(updated)
    return
  }

  if (!(owner.vf & VaporInstanceFlags.HAS_DYNAMIC_PROPS)) return
  trackedTransitionGroupOwners.add(owner)

  const prevGroup = setCurrentInstance(instance, owner.scope)
  try {
    renderEffect(() => {
      trackRawValues(owner)
    })
  } finally {
    restoreCurrentInstance(prevGroup)
  }
}

// the elements of the vdom rows an outlet shows
function getGroupElements(block: Block): Element[] | undefined {
  return isFragment(block) && block.getGroupElements
    ? block.getGroupElements()
    : undefined
}

function getFirstConnectedChild(
  children: ResolvedTransitionBlock[],
): Element | undefined {
  for (let i = 0; i < children.length; i++) {
    const el = getTransitionElement(children[i])
    if (el && el.isConnected) return el
  }
}
