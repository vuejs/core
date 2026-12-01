import { setActiveSub } from '@vue/reactivity'
import {
  type GenericAppContext,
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
  VaporDynamicComponentFlags,
  VaporSingleRoot,
} from '@vue/shared'
import { type Block, isBlock } from './block'
import {
  type VaporComponent,
  type VaporComponentInstance,
  createComponentWithFallback,
  emptyContext,
} from './component'
import { renderEffect } from './renderEffect'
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
import { DynamicFragment, finishBlockCreation } from './fragment'
import { isInteropEnabled } from './vdomInteropState'

export function createDynamicComponent(
  getter: () => any,
  rawProps?: RawProps | null,
  rawSlots?: LooseRawSlots | null,
  flags: number = 0,
  key?: () => any,
): Block {
  const isSingleRoot =
    flags & VaporDynamicComponentFlags.SINGLE_ROOT
      ? true
      : flags & VaporDynamicComponentFlags.SINGLE_ROOT_WITH_COMMENTS
        ? VaporSingleRoot.WITH_COMMENTS
        : isInteropEnabled &&
            flags & VaporDynamicComponentFlags.SLOT_SINGLE_ROOT
          ? VaporSingleRoot.SLOT
          : false
  const once = !!(flags & VaporDynamicComponentFlags.ONCE)
  const slotRoot = !!(flags & VaporDynamicComponentFlags.SLOT_ROOT)
  const ns =
    flags & VaporDynamicComponentFlags.NS_SVG
      ? Namespaces.SVG
      : flags & VaporDynamicComponentFlags.NS_MATHML
        ? Namespaces.MATH_ML
        : undefined
  const _insertionParent = insertionParent
  const _insertionAnchor = insertionAnchor
  if (!isHydrating) resetInsertionState()

  const normalizedRawSlots = normalizeRawSlots(rawSlots)
  const scopeOwner = getScopeOwner()
  // The latest vnode, which a render deferred by an out-in leave mounts, and
  // the patcher of the rendered vnode branch; both cleared on a branch switch.
  let latestVNode: VNode | undefined
  let patchVNode: ((vnode: VNode) => void) | undefined

  const render = (
    value: any,
    resolved: any,
    appContext: GenericAppContext,
  ): Block => {
    // Support integration with VaporRouterView/VaporRouterLink by accepting blocks
    if (isBlock(value)) return value

    // vnodes handed down from vdom slots (`h(VaporComp)`) mount through the
    // interop, which owns their KeepAlive lookup, fallthrough and hydration
    if (isInteropEnabled && appContext.vdom && isVNode(value)) {
      const vnodeFrag = appContext.vdom.mountVNode(
        latestVNode || resolved,
        currentInstance,
        isSingleRoot,
        rawProps,
        once,
      )
      patchVNode = vnodeFrag.patchVNode
      return vnodeFrag
    }

    return createComponentWithFallback(
      resolved,
      rawProps,
      normalizedRawSlots,
      isSingleRoot,
      once,
      ns,
      appContext,
    )
  }

  if (once) {
    // Resolved exactly once, so there is nothing for a fragment to switch:
    // render the block in place, like `createIf` once. A null component
    // renders the fallback's placeholder node.
    const prevSub = setActiveSub()
    try {
      const hydrationCursor = isHydrating ? enterHydrationCursor() : null
      const value = getter()
      const appContext = getAppContext()
      const resolved = resolveValue(value, appContext, scopeOwner)
      const block = isHydrating
        ? hydrateBlock(() => render(value, resolved, appContext))
        : render(value, resolved, appContext)
      finishBlockCreation(
        block,
        undefined,
        hydrationCursor,
        _insertionParent,
        _insertionAnchor,
      )
      return block
    } finally {
      setActiveSub(prevSub)
    }
  }

  const hydrationCursor: HydrationCursor | null = isHydrating
    ? captureHydrationCursor()
    : null

  const frag = new DynamicFragment(
    0,
    __DEV__ ? 'dynamic-component' : undefined,
    false,
    slotRoot,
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

  renderEffect(() => {
    const value = getter()
    let userKey = key ? key() : undefined
    const appContext = getAppContext()
    // Resolve before update: a null dynamic component is an empty branch
    // (nodes stays EMPTY_BLOCK, the fragment anchor is the only structural
    // node), the same shape as v-if=false. Rendering a fake placeholder node
    // instead would put a build-dependent node (dev comment / prod text) into
    // the semantic content tree — prod hydration then mistakes the detached
    // text for valid content and crashes deriving an anchor from it.
    let resolved = resolveValue(value, appContext, scopeOwner)
    if (resolved === NULL_DYNAMIC_COMPONENT) {
      if (isInteropEnabled) latestVNode = patchVNode = undefined
      frag.update(undefined, resolved)
      return
    }
    let branchKey: any = resolved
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
    if (isInteropEnabled) latestVNode = patchVNode = undefined
    frag.update(
      () => render(value, resolved, appContext),
      branchKey,
      false,
      userKey,
    )
  })

  finishBlockCreation(
    frag,
    frag.anchor,
    hydrationCursor,
    _insertionParent,
    _insertionAnchor,
  )
  return frag
}

function getAppContext(): GenericAppContext {
  return (currentInstance && currentInstance.appContext) || emptyContext
}

// Blocks and vnodes are rendered as they are; anything else is a component
// definition or a name to resolve in the slot owner's context.
function resolveValue(
  value: any,
  appContext: GenericAppContext,
  scopeOwner: VaporComponentInstance | null,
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
