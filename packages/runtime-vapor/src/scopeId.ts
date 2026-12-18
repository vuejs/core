import type { VNode } from '@vue/runtime-dom'
import { ShapeFlags } from '@vue/shared'
import {
  type RootChainVisitor,
  type VaporComponentInstance,
  getRootElement,
} from './component'
import {
  type DynamicFragment,
  type InteropFragment,
  endsRootChain,
  isSlotOutletFragment,
} from './fragment'
import { isDynamicFragmentEnabled } from './dynamicFragmentState'
import { SLOT_FLATTENED } from './fragmentFlags'
import type { Block } from './block'
import { getScopeOwner } from './componentSlots'
import { currentRenderContext } from './renderContext'
import { isHydrating, isRecreatedNode } from './dom/hydration'
import { isInteropEnabled } from './vdomInteropState'
import { isKeepAliveEnabled } from './keepAlive'
import { isSlotOutletEnabled } from './slotState'
import { isSuspenseEnabled } from './suspense'
import { isTransitionEnabled } from './transition'
import { setElementScopeIds } from './dom/scopeIdStamp'

export function getCurrentScopeId(): string | undefined {
  const scopeOwner = getScopeOwner()
  return scopeOwner ? scopeOwner.type.__scopeId : undefined
}

// The ids an element created here takes, and the root of a component: the
// owner's own, then those of the slot context.
export function getCurrentScopeIds(): string[] | null {
  const scopeId = getCurrentScopeId()
  const slotScopeIds = currentRenderContext.slotScopeIds
  return scopeId
    ? slotScopeIds
      ? [scopeId, ...slotScopeIds]
      : [scopeId]
    : slotScopeIds
}

// The ids being handed down. A shared visitor spares every component with
// root-only ids the allocation.
let rootIds: string[]
const rootIdsVisitor: RootChainVisitor = {}

function inheritFragmentRootIds(frag: DynamicFragment): boolean | void {
  if ((isInteropEnabled || isSlotOutletEnabled) && endsRootChain(frag)) {
    return true
  }
  frag.rootScopeIds = mergeScopeIds(frag.rootScopeIds, rootIds)
}

function inheritComponentRootIds(
  instance: VaporComponentInstance,
): boolean | void {
  // a KeepAlive cache hit took them when it first rendered
  if (
    isKeepAliveEnabled &&
    instance.shapeFlag! & ShapeFlags.COMPONENT_KEPT_ALIVE
  ) {
    return true
  }
  // a pending async setup renders its root later, and so does an HMR rerender
  if (
    __DEV__ ||
    (__FEATURE_SUSPENSE__ &&
      isSuspenseEnabled &&
      instance.asyncDep &&
      !instance.asyncResolved)
  ) {
    const own = instance.rootScopeIds
    // a slot context may share them
    instance.rootScopeIds = mergeScopeIds(own && own.slice(), rootIds)
  }
}

// What vdom renders is vdom's to stamp, as it mounts the vnode.
function inheritRootIds(frag: InteropFragment): boolean {
  if (isSlotOutletFragment(frag)) {
    // vdom slot content is patched in later, one vnode per render
    if (!(isTransitionEnabled && frag.__vf & SLOT_FLATTENED)) return true
    frag.rootScopeIds = mergeScopeIds(frag.rootScopeIds, rootIds)
  } else if (frag.vnode) {
    setVNodeVaporScopeIds(frag.vnode, rootIds)
  }
  return !!frag.vnode
}

/**
 * Hands root-only ids down the effective-root chain of `block`: its element
 * takes them now, and the components and fragments on the way keep them for
 * the roots they render later (a pending setup, a branch switch).
 *
 * Every component does so as soon as it is set up. A chain is therefore
 * stamped innermost first, as in vdom, and before it is inserted, where a
 * custom element observes it.
 */
export function applyRootScopeIds(
  block: Block,
  ids: string[] | null | undefined,
): void {
  if (!ids) return
  let visitor: RootChainVisitor | undefined
  if (isDynamicFragmentEnabled) {
    ;(visitor = rootIdsVisitor).onDynamicFragment = inheritFragmentRootIds
  }
  if (
    __DEV__ ||
    isKeepAliveEnabled ||
    (__FEATURE_SUSPENSE__ && isSuspenseEnabled)
  ) {
    ;(visitor = rootIdsVisitor).onComponent = inheritComponentRootIds
  }
  if (isInteropEnabled) {
    ;(visitor = rootIdsVisitor).onInteropFragment = inheritRootIds
  }
  if (visitor) rootIds = ids
  const root = getRootElement(block, visitor)
  // the array may be all that keeps the template clones stamped with it
  if (visitor) rootIds = null!
  // a hydrated root carries the ids the server rendered
  if (root && (!isHydrating || isRecreatedNode(root))) {
    setElementScopeIds(root, ids)
  }
}

// Adds to `own` in place: under nested fragment roots, every component on the
// way up merges into each of them.
function mergeScopeIds(
  own: string[] | null | undefined,
  ids: string[],
): string[] {
  if (!own) return ids.slice()
  for (let i = 0; i < ids.length; i++) {
    if (!own.includes(ids[i])) own.push(ids[i])
  }
  return own
}

export function setVNodeVaporScopeIds(vnode: VNode, scopeIds: string[]): void {
  vnode.vaporScopeIds = mergeScopeIds(vnode.vaporScopeIds, scopeIds)
  // Pending suspense branches mount through core with no vapor seam between;
  // forward so both branches inherit at their own mount.
  if (vnode.ssContent) setVNodeVaporScopeIds(vnode.ssContent, scopeIds)
  if (vnode.ssFallback) setVNodeVaporScopeIds(vnode.ssFallback, scopeIds)
}
