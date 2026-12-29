import { ReactiveFlags } from '@vue/reactivity'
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
import {
  Namespaces,
  VaporComponentFlags,
  isFunction,
  isString,
} from '@vue/shared'
import type { Block } from './block'
import {
  type VaporComponent,
  createComponent,
  createComponentWithFallback,
  emptyContext,
} from './component'
import type { RawProps } from './componentProps'
import {
  type LooseRawSlots,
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
import { enableDynamicComponent, isInteropEnabled } from './vdomInteropState'
import { enableFragmentRef } from './fragmentRefState'
import { inOnce } from './once'

export type DynamicBlockRenderFn = (
  rawProps: RawProps | null | undefined,
  rawSlots: LooseRawSlots | null | undefined,
  flags: number,
  once: boolean,
) => Block

export interface VaporDynamicBlock {
  readonly [ReactiveFlags.SKIP]: true
  readonly __v_dynamic: DynamicBlockRenderFn
}

export function createDynamicBlock(
  render: DynamicBlockRenderFn,
): VaporDynamicBlock {
  return {
    [ReactiveFlags.SKIP]: true,
    __v_dynamic: render,
  }
}

export function isDynamicBlock(val: unknown): val is VaporDynamicBlock {
  return !!(val && (val as VaporDynamicBlock).__v_dynamic)
}

function renderDynamicValue(
  value: any,
  resolved: any,
  appContext: GenericAppContext,
  rawProps: RawProps | null | undefined,
  rawSlots: LooseRawSlots | null | undefined,
  flags: number,
): Block {
  const once = !!(flags & VaporComponentFlags.ONCE)
  if (isDynamicBlock(value)) {
    return value.__v_dynamic(rawProps, rawSlots, flags, once || inOnce)
  }

  // vnodes handed down from vdom slots (`h(VaporComp)`) mount through the
  // interop, which owns their KeepAlive lookup, fallthrough and hydration
  if (isInteropEnabled && appContext.vdom && isVNode(value)) {
    return appContext.vdom.mountVNode(
      resolved,
      currentInstance,
      flags,
      rawProps,
      once,
    )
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

export function createDynamicComponent(
  getter: () => any,
  rawProps?: RawProps | null,
  rawSlots?: LooseRawSlots | null,
  flags: number = 0,
  key?: () => any,
): Block {
  enableDynamicComponent()
  enableFragmentRef()
  const _insertionParent = insertionParent
  const _insertionAnchor = insertionAnchor
  if (!isHydrating) resetInsertionState()

  let normalizedRawSlots: LooseRawSlots | null | undefined = isFunction(
    rawSlots,
  )
    ? rawSlots
    : normalizeRawSlots(rawSlots)

  if (flags & VaporComponentFlags.ONCE || inOnce) {
    // Resolved exactly once, so there is nothing for a fragment to switch:
    // render the block in place, like `createIf` once. A null component
    // renders the fallback's placeholder node.
    const appContext: GenericAppContext =
      (currentInstance && currentInstance.appContext) || emptyContext
    const hydrationCursor = isHydrating ? enterHydrationCursor() : false
    const value = getter()
    const resolved = resolveValue(value, appContext, getScopeOwner())
    const run = () =>
      renderDynamicValue(
        value,
        resolved,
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

  // A `:key` joins the resolved component in the branch identity, the way a
  // vnode is matched by type and key. The pair is memoized as one token so
  // unchanged inputs compare equal by reference. A vnode value joins with its
  // type and own key (a key on the component replaces it), so a fresh vnode of
  // the rendered one's type is patched into it.
  let lastKey: any
  let lastBranch: any
  let branchToken: object | undefined
  // The latest vnode, which a render deferred by an out-in leave mounts, and
  // the patcher of the rendered vnode branch; both cleared on a branch switch.
  let latestVNode: VNode | undefined
  let patchVNode: ((vnode: VNode) => void) | undefined
  const renderFastVapor = (comp: VaporComponent): Block => {
    if (isFunction(normalizedRawSlots)) {
      normalizedRawSlots = normalizeRawSlots(normalizedRawSlots)
    }
    return createComponent(comp, rawProps, normalizedRawSlots, flags, false)
  }

  new DynamicEffect(frag, () => {
    const value = getter()
    const isFastVapor = !!(value && value.__vapor)
    if (isFastVapor && !key) {
      if (value === frag.current && !isHydrating) return
      if (isInteropEnabled) latestVNode = patchVNode = undefined
      frag.update(renderFastVapor, value, true, undefined, value)
      return
    }
    let userKey = key ? key() : undefined
    let resolved: any = value
    let branchKey: any = value
    const appContext: GenericAppContext =
      (frag.renderInstance && frag.renderInstance.appContext) || emptyContext
    if (!isFastVapor) {
      // Resolve before update: a null dynamic component is an empty branch
      // (nodes stays EMPTY_BLOCK, the fragment anchor is the only structural
      // node), the same shape as v-if=false. Rendering a fake placeholder node
      // instead would put a build-dependent node (dev comment / prod text) into
      // the semantic content tree — prod hydration then mistakes the detached
      // text for valid content and crashes deriving an anchor from it.
      resolved = resolveValue(
        value,
        appContext,
        frag.ctx.slotOwner || frag.renderInstance,
      )
      if (resolved === NULL_DYNAMIC_COMPONENT) {
        if (isInteropEnabled) latestVNode = patchVNode = undefined
        lastKey = lastBranch = branchToken = undefined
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
        latestVNode = resolved
        branchKey = resolved.type
      }
    }
    if (key || (isInteropEnabled && userKey !== undefined)) {
      if (userKey !== lastKey || branchKey !== lastBranch) {
        lastKey = userKey
        lastBranch = branchKey
        branchToken = {}
      }
      branchKey = branchToken
    }
    // update() returns early on an unchanged key; skip building the branch
    // closure for it. Hydration still goes through update for its anchor.
    if (branchKey === frag.current && !isHydrating) {
      if (isInteropEnabled && patchVNode && isVNode(resolved)) {
        patchVNode(resolved)
      }
      return
    }
    if (isInteropEnabled) {
      patchVNode = undefined
      if (!isVNode(resolved)) latestVNode = undefined
    }
    frag.update(
      isFastVapor
        ? renderFastVapor
        : () => {
            const target = latestVNode || resolved
            if (
              isFunction(normalizedRawSlots) &&
              !isString(target) &&
              !(isInteropEnabled && isVNode(value))
            ) {
              normalizedRawSlots = normalizeRawSlots(normalizedRawSlots)
            }
            const block = renderDynamicValue(
              value,
              target,
              appContext,
              rawProps,
              normalizedRawSlots,
              flags,
            )
            if (isInteropEnabled && isVNode(value)) {
              patchVNode = (block as { patchVNode?: (vnode: VNode) => void })
                .patchVNode
            }
            return block
          },
      branchKey,
      isFastVapor,
      userKey,
      isFastVapor ? value : undefined,
    )
  }).run()

  finishBlockCreation(
    frag,
    frag.anchor,
    hydrationCursor,
    _insertionParent,
    _insertionAnchor,
  )
  return frag
}

// Dynamic block factories and vnodes are rendered as they are; anything else
// is a component definition or a name to resolve in the slot owner's context.
function resolveValue(
  value: any,
  appContext: GenericAppContext,
  scopeOwner: GenericComponentInstance | null,
): any {
  if (
    isDynamicBlock(value) ||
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
