import {
  type GenericAppContext,
  type GenericComponentInstance,
  NULL_DYNAMIC_COMPONENT,
  type VNode,
  cloneVNode,
  currentInstance,
  isVNode,
  resolveDynamicComponent,
  warn,
} from '@vue/runtime-dom'
import { Namespaces, VaporComponentFlags } from '@vue/shared'
import { type Block, isBlock } from './block'
import {
  type VaporComponent,
  createComponent,
  createComponentWithFallback,
  emptyContext,
} from './component'
import type { RawProps } from './componentProps'
import {
  type LooseRawSlots,
  type RawSlots,
  getScopeOwner,
  normalizeRawSlots,
} from './componentSlots'
import {
  insertionAnchor,
  insertionParent,
  resetInsertionState,
} from './insertionState'
import {
  type HydrationCursor,
  captureHydrationCursor,
  enterHydrationCursor,
  hydrateBlock,
  isHydrating,
  locateHydrationNode,
} from './dom/hydration'
import { DynamicEffect, DynamicFragment, finishBlockCreation } from './fragment'
import { isInteropEnabled } from './vdomInteropState'
import { enableFragmentRef } from './fragmentRefState'
import { inOnce } from './once'

function renderDynamicValue(
  resolved: any,
  appContext: GenericAppContext,
  rawProps: RawProps | null | undefined,
  rawSlots: RawSlots | null | undefined,
  flags: number,
  effect?: DynamicCompEffect,
): Block {
  // Support integration with VaporRouterView/VaporRouterLink by accepting blocks
  if (isBlock(resolved)) return resolved

  const once = !!(flags & VaporComponentFlags.ONCE)
  // vnodes handed down from vdom slots (`h(VaporComp)`) mount through the
  // interop, which owns their KeepAlive lookup, fallthrough and hydration
  if (isInteropEnabled && appContext.vdom && isVNode(resolved)) {
    const vnodeFrag = appContext.vdom.mountVNode(
      resolved,
      currentInstance,
      flags,
      rawProps,
      once,
    )
    if (effect) effect.pv = vnodeFrag.patchVNode
    return vnodeFrag
  }

  return createComponentWithFallback(
    resolved,
    rawProps,
    rawSlots,
    flags,
    once,
    flags & VaporComponentFlags.NS_SVG
      ? Namespaces.SVG
      : flags & VaporComponentFlags.NS_MATHML
        ? Namespaces.MATH_ML
        : undefined,
  )
}

function renderFastVapor(e: DynamicCompEffect): Block {
  return createComponent(e.res, e.p, e.s, e.cf, false)
}

function renderGeneral(e: DynamicCompEffect): Block {
  return renderDynamicValue(
    e.res,
    (e.i && e.i.appContext) || emptyContext,
    e.p,
    e.s,
    e.cf,
    e,
  )
}

class DynamicCompEffect extends DynamicEffect {
  get: () => any
  p: RawProps | null | undefined
  s: RawSlots | null | undefined
  cf: number
  k: (() => any) | undefined
  o: GenericComponentInstance | null
  // The latest resolved value: a render deferred by an out-in leave mounts it.
  res: any = undefined
  // A `:key` joins the resolved component in the branch identity, the way a
  // vnode is matched by type and key. The pair (`lk`, `lb`) is memoized as one
  // token, `bt`, so unchanged inputs compare equal by reference. A vnode value
  // joins with its type and own key (a key on the component replaces it), so a
  // fresh vnode of the rendered one's type is patched into it, by `pv`.
  lk?: any
  lb?: any
  bt?: object
  pv?: (vnode: VNode) => void

  constructor(
    frag: DynamicFragment,
    get: () => any,
    p: RawProps | null | undefined,
    s: RawSlots | null | undefined,
    cf: number,
    k: (() => any) | undefined,
    o: GenericComponentInstance | null,
  ) {
    super(frag)
    this.get = get
    this.p = p
    this.s = s
    this.cf = cf
    this.k = k
    this.o = o
  }

  render(): void {
    const frag = this.frag
    const key = this.k
    const value = this.get()
    const isFastVapor = !!(value && value.__vapor)
    if (isFastVapor && !key) {
      if (value === frag.current && !isHydrating) return
      if (isInteropEnabled) this.pv = undefined
      this.res = value
      frag.update(renderFastVapor, value, true, undefined, this)
      return
    }
    let userKey = key ? key() : undefined
    let resolved: any = value
    let branchKey: any = value
    if (!isFastVapor) {
      resolved = resolveValue(
        value,
        (this.i && this.i.appContext) || emptyContext,
        this.o,
      )
      // A null dynamic component is an empty branch (nodes stays EMPTY_BLOCK),
      // the same shape as v-if=false. Rendering a fake placeholder node instead
      // would put a build-dependent node (dev comment / prod text) into the
      // semantic content tree — prod hydration then mistakes the detached text
      // for valid content and crashes deriving an anchor from it.
      if (resolved === NULL_DYNAMIC_COMPONENT) {
        if (isInteropEnabled) this.pv = undefined
        this.res = this.lk = this.lb = this.bt = undefined
        frag.update(undefined, resolved)
        return
      }
      branchKey = resolved
      if (isInteropEnabled && isVNode(resolved)) {
        if (key) {
          // the renderer and KeepAlive see the key too, as in vdom's
          // `createVNode(vnode, { key })`
          if (resolved.key !== (userKey == null ? null : userKey)) {
            resolved = cloneVNode(resolved, { key: userKey })
          }
        } else if (resolved.key != null) {
          userKey = resolved.key
        }
        this.res = resolved
        branchKey = resolved.type
      }
    }
    if (key || (isInteropEnabled && userKey !== undefined)) {
      if (userKey !== this.lk || branchKey !== this.lb) {
        this.lk = userKey
        this.lb = branchKey
        this.bt = {}
      }
      branchKey = this.bt
    }
    if (branchKey === frag.current && !isHydrating) {
      if (isInteropEnabled && this.pv && isVNode(resolved)) {
        this.pv(resolved)
      }
      return
    }
    if (isInteropEnabled) this.pv = undefined
    this.res = resolved
    frag.update(
      isFastVapor ? renderFastVapor : renderGeneral,
      branchKey,
      isFastVapor,
      userKey,
      this,
    )
  }
}

export function createDynamicComponent(
  getter: () => any,
  rawProps?: RawProps | null,
  rawSlots?: LooseRawSlots | null,
  flags: number = 0,
  key?: () => any,
): Block {
  enableFragmentRef()
  const _insertionParent = insertionParent
  const _insertionAnchor = insertionAnchor
  if (!isHydrating) resetInsertionState()

  const normalizedRawSlots = normalizeRawSlots(rawSlots)
  const scopeOwner = getScopeOwner()

  if (flags & VaporComponentFlags.ONCE || inOnce) {
    // Resolved exactly once, so there is nothing for a fragment to switch:
    // render the block in place, like `createIf` once. A null component
    // renders the fallback's placeholder node.
    const appContext: GenericAppContext =
      (currentInstance && currentInstance.appContext) || emptyContext
    const hydrationCursor = isHydrating ? enterHydrationCursor() : false
    const run = () =>
      renderDynamicValue(
        resolveValue(getter(), appContext, scopeOwner),
        appContext,
        rawProps,
        normalizedRawSlots,
        flags,
      )
    const block = isHydrating ? hydrateBlock(run) : run()
    finishBlockCreation(
      block,
      undefined,
      hydrationCursor,
      _insertionParent,
      _insertionAnchor,
    )
    return block
  }

  const hydrationCursor: HydrationCursor = isHydrating
    ? captureHydrationCursor()
    : false

  const frag = new DynamicFragment(
    0,
    __DEV__ ? 'dynamic-component' : undefined,
    false,
    !!(flags & VaporComponentFlags.SLOT_ROOT),
    _insertionAnchor,
    _insertionParent,
  )
  if (isHydrating) locateHydrationNode()

  new DynamicCompEffect(
    frag,
    getter,
    rawProps,
    normalizedRawSlots,
    flags,
    key,
    scopeOwner,
  ).run()

  finishBlockCreation(
    frag,
    frag.anchor,
    hydrationCursor,
    _insertionParent,
    _insertionAnchor,
  )
  return frag
}

// Blocks and vnodes are rendered as they are; anything else is a component
// definition or a name to resolve in the slot owner's context.
function resolveValue(
  value: any,
  appContext: GenericAppContext,
  scopeOwner: GenericComponentInstance | null,
): any {
  if (
    isBlock(value) ||
    (isInteropEnabled && appContext.vdom && isVNode(value))
  ) {
    return value
  }
  const resolved = resolveDynamicComponent(value, scopeOwner)
  // non-empty strings are tags, objects and functions are components, symbols
  // are vdom types the interop mounts; anything else is an empty branch
  const type = typeof resolved
  if (
    !resolved ||
    (type !== 'string' &&
      type !== 'object' &&
      type !== 'function' &&
      type !== 'symbol')
  ) {
    if (__DEV__) {
      warn(`Invalid dynamic component type: ${String(resolved)} (${type})`)
    }
    return NULL_DYNAMIC_COMPONENT
  }
  return resolved
}

/**
 * Resolve the name of a static `<component is="name">`. Slot content runs in
 * the component that renders it, so the name is resolved in the slot owner.
 */
export function resolveOwnerComponent(name: string): VaporComponent | string {
  return resolveDynamicComponent(name, getScopeOwner()) as
    | VaporComponent
    | string
}
