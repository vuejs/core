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
import { EffectScope, onScopeDispose, setActiveSub } from '@vue/reactivity'
import {
  type Namespace,
  Namespaces,
  extend,
  invokeArrayFns,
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
  findBlockBoundary,
  insert,
  registerNestedVDOMCleanup,
  remove,
} from '../block'
import { renderEffect } from '../renderEffect'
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
  type FallthroughOwner,
  type VaporComponentInstance,
  type VaporComponentOptions,
  applyFallthroughAttrs,
  isVaporComponent,
} from '../component'
import { type RawProps, trackRawValues } from '../componentProps'
import { createComment, createElement, createTextNode } from '../dom/node'
import {
  VaporFragment,
  getFragmentKey,
  isForBlock,
  isForFragment,
  isFragment,
  isSlotOutletFragment,
  isVaporSlotOutlet,
} from '../fragment'
import { DYNAMIC } from '../fragmentFlags'
import { applyRootScopeIds } from '../scopeId'
import type { DefineVaporComponent } from '../apiDefineComponent'
import {
  adoptTemplate,
  advanceHydrationNode,
  claimAnchor,
  claimUntrackedAnchor,
  cleanupHydrationTail,
  createFragmentClaim,
  currentHydrationNode,
  hydrateBlock,
  locateEndAnchor,
  locateHydrationNode,
  nextLogicalSibling,
  setCurrentHydrationNode,
  trimHydrationBoundary,
} from '../dom/hydration'
import { isHydrating } from '../dom/hydrationState'
import {
  applyTransitionHooks,
  enableGroupTransition,
  groupName,
  isSlotFallbackBlock,
  isVaporTransition,
} from '../transition'
import {
  getAsyncWrapperInner,
  isAsyncComponentEnabled,
} from '../asyncComponentState'
import { interopKey, isInteropEnabled } from '../vdomInteropState'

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
  if (hooks.applyGroup) hooks.applyGroup(block)
  return hooks
}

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
  t.__vapor = true
  return t
}

const createGroupAnchor = () =>
  claimUntrackedAnchor(
    __DEV__ ? createComment('transition-group') : createTextNode(),
  )

const VaporTransitionGroupImpl: VaporComponentOptions = {
  name: groupName,

  props: /*@__PURE__*/ extend({}, TransitionPropsValidators, {
    tag: String,
    moveClass: String,
  }),

  setup(props: TransitionGroupProps, { slots }) {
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
      instance.hasDynamicProps &&
      (isFunction(rawProps.tag) ||
        !!rawProps.$ ||
        (isInteropEnabled && !!(rawProps as any)[interopKey]))
    const hasDynamicSlot = !!instance.rawSlots.$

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
      for (let i = 0; i < children.length; i++) {
        const child = children[i]
        const el = child.$transition ? getTransitionElement(child) : undefined
        if (el && !(el as VShowElement)[vShowHidden]) {
          prevChildren.push(child)
          prevPositions.push(el.getBoundingClientRect())
          if (!firstChild && el.isConnected) firstChild = el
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

    const hint = rawProps[nsKey]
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

    if (instance.hasDynamicProps || isObject(props.duration)) {
      renderEffect(() => {
        state.props = resolveTransitionProps(props)
        if (isMounted && (!hasDynamicTag || props.tag === currentTag)) {
          applyHooks(slottedBlock)
        }
      }, true)
    } else {
      state.props = resolveTransitionProps(props)
    }

    const initialTag = props.tag
    let close: Node | null = null
    if (isHydrating) {
      const claim = initialTag ? undefined : createFragmentClaim()
      locateHydrationNode(claim)
      if (claim && claim.start) {
        close = claimAnchor(locateEndAnchor(claim.start)!)
      }
    }

    const renderSlot = (
      slot: BlockFn | undefined,
      scope?: EffectScope,
      registerCleanup = false,
    ) => {
      const run = () => {
        const b =
          (slot && (isHydrating ? hydrateBlock(slot) : slot())) || EMPTY_BLOCK
        if (registerCleanup) registerNestedVDOMCleanup(b)
        return b
      }
      const block = scope ? scope.run(run)! : run()
      applyHooks(block)
      return (slottedBlock = block)
    }

    const mountIn = (
      el: Element,
      slot: BlockFn | undefined,
      scope?: EffectScope,
    ) => {
      const block = renderSlot(slot, scope, true)
      insert(block, el, null, instance.suspense)
    }

    const renderTag = (
      tag: string,
      slot: BlockFn | undefined,
      scope?: EffectScope,
    ): Element => {
      const ns = resolveNs(tag)
      if (!isHydrating) {
        const el = createElement(tag, ns)
        mountIn(el, slot, scope)
        return el
      }
      return hydrateBlock(() => {
        const el = adoptTemplate(
          currentHydrationNode!,
          `<${tag}/>`,
          ns,
        ) as Element
        if (!isHydrating) {
          mountIn(el, slot, scope)
          return el
        }
        const nextNode = nextLogicalSibling(el)
        setCurrentHydrationNode(el.firstChild || el)
        try {
          renderSlot(slot, scope, true)
          return el
        } finally {
          const cur = currentHydrationNode
          if (cur && cur.parentNode === el) cleanupHydrationTail(cur, el)
          setCurrentHydrationNode(nextNode)
        }
      })
    }

    const finishClose = () => {
      if (isHydrating && close) {
        trimHydrationBoundary(close)
        if (currentHydrationNode === close) advanceHydrationNode(close)
        close = null
      }
    }

    if (!hasDynamicTag && !hasDynamicSlot) {
      const res = initialTag
        ? renderTag(initialTag, slots.default)
        : renderSlot(slots.default)
      finishClose()
      isMounted = true
      return res
    }

    const frag =
      hasDynamicTag || !initialTag
        ? (new VaporFragment<Block>(
            EMPTY_BLOCK,
            DYNAMIC,
          ) as VaporFragment<Block> & { fallthrough?: FallthroughOwner })
        : undefined
    if (frag && !isHydrating && !initialTag) frag.anchor = createGroupAnchor()

    let currentSlot: BlockFn | undefined
    let container: Element | undefined
    let slotScope: EffectScope | undefined

    const stopScopes = () => {
      if (slotScope) slotScope.stop()
      if (frag && frag.scope && frag.scope !== slotScope) frag.scope.stop()
    }
    onScopeDispose(stopScopes, true)

    renderEffect(() => {
      const tag = hasDynamicTag ? props.tag : initialTag
      const slot = slots.default as BlockFn | undefined
      const tagChanged = isMounted && tag !== currentTag
      if (isMounted && !tagChanged && slot === currentSlot) return

      const prevSub = setActiveSub()
      try {
        currentTag = tag
        currentSlot = slot
        if (isMounted && !tagChanged && container) {
          if (slotScope) slotScope.stop()
          remove(slottedBlock, container)
          mountIn(
            container,
            slot,
            (slotScope = slot ? new EffectScope() : undefined),
          )
          return
        }

        let parent: ParentNode | null = null
        let anchor: Node | null = null
        if (isMounted) {
          if (frag!.bu) invokeArrayFns(frag!.bu, frag!.nodes)
          const b = frag!.anchor ? null : findBlockBoundary(frag!.nodes)
          parent = (
            b ? b.parentNode : frag!.anchor!.parentNode
          ) as ParentNode | null
          anchor = b ? b.nextNode : frag!.anchor!
          stopScopes()
          if (tagChanged && !container) {
            // Switching from tagless Fragment to a wrapper element unmounts
            // the old fragment without firing child leave transitions (matches vdom).
            const rows = resolveTransitionBlocks(
              frag!.nodes,
              undefined,
              undefined,
              true,
            )
            for (let i = 0; i < rows.length; i++) {
              rows[i].$transition = undefined
            }
          }
          remove(frag!.nodes, parent || undefined)
          frag!.scope = container = undefined
        }

        slotScope = slot ? new EffectScope() : undefined
        if (tag) {
          container = renderTag(tag, slot, slotScope)
          if (frag) {
            frag.nodes = container
            if (isMounted) frag.scope = new EffectScope()
          }
        } else {
          frag!.scope = slotScope
          frag!.nodes = renderSlot(slot, slotScope)
          if (isHydrating) {
            if (close) {
              frag!.anchor = close
              finishClose()
            } else {
              const a = (frag!.anchor = createGroupAnchor())
              const b = findBlockBoundary(frag!.nodes)
              const p =
                (currentHydrationNode && currentHydrationNode.parentNode) ||
                b.parentNode
              if (p) p.insertBefore(a, currentHydrationNode || b.nextNode)
            }
          } else if (isMounted && !frag!.anchor && parent) {
            parent.insertBefore((frag!.anchor = createGroupAnchor()), anchor)
            anchor = frag!.anchor
          }
        }

        if (isMounted) {
          if (parent && frag!.fallthrough) {
            applyFallthroughAttrs(frag!.nodes, frag!.fallthrough, frag!.scope)
          }
          applyRootScopeIds(frag!.nodes, frag!.rootScopeIds)
          if (frag!.$transition) {
            frag!.$transition = applyTransitionHooks(
              frag!.nodes,
              frag!.$transition,
              frag,
            )
          }
          if (frag!.bm) invokeArrayFns(frag!.bm, frag!.nodes)
          if (parent) insert(frag!.nodes, parent, anchor, instance.suspense)
          if (frag!.u) invokeArrayFns(frag!.u, frag!.nodes)
        }
        isMounted = true
      } finally {
        setActiveSub(prevSub)
      }
    })

    return frag || container!
  },
}

export const VaporTransitionGroup: DefineVaporComponent<
  {},
  string,
  TransitionGroupProps
> = /*@__PURE__*/ decorate(VaporTransitionGroupImpl) as any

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
      if (isVaporTransition(node.type)) return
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
      if (isInteropEnabled && node.vnode) {
        if (isSlotOutletFragment(node) && onFragment) onFragment(node, keyCtx)
        children.push(node)
        if (keys) keys.push(node.$key)
      } else {
        if (!isItem && onFragment) onFragment(node, keyCtx)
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
          if (!(keyCtx && keyCtx.type) && isSlotFallbackBlock(node.nodes)) {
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
  return isSlotFallbackBlock(block)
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
      frag.$transition = {
        applyGroup: groupApplier(
          frag,
          fragCtx!,
          props,
          state,
          instance,
          onUpdateOwner,
        ),
        state,
      } as VaporTransitionHooks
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
): VaporTransitionHooks['applyGroup'] {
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

  if (!owner.hasDynamicProps) return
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

function getFirstConnectedChild(
  children: ResolvedTransitionBlock[],
): Element | undefined {
  for (let i = 0; i < children.length; i++) {
    const el = getTransitionElement(children[i])
    if (el && el.isConnected) return el
  }
}
