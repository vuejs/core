import {
  type GenericComponentInstance,
  isAsyncWrapper,
  isKeepAlive,
} from '@vue/runtime-dom'
import type { EffectScope } from '@vue/reactivity'
import type { Block } from './block'
import type { DynamicFragment } from './fragment'

export interface VaporKeepAliveContext {
  // caches or stops the outgoing branch scope and returns whether its DOM
  // removal must wait for the incoming cache decision. `prevKey` is the
  // outgoing branch key: `frag.current` already names the incoming one.
  prepareBranchRemoval(
    frag: DynamicFragment,
    scope: EffectScope,
    prevKey: any,
  ): boolean
  // renders the incoming branch in a new scope (stopping the one it left
  // cached), sets up the keyed cache-key context, marks shape flags, then
  // runs any deferred outgoing removal
  runBranchRender(
    frag: DynamicFragment,
    fn: () => void,
    useScope: boolean,
    removePrevious?: () => void,
  ): void
  cacheBlock(block?: Block): void
  getStorageContainer(): ParentNode
  // set while content that is no cache position renders (below an element,
  // Teleport children): nothing created in it is looked up in the cache
  inUncachedBranch: boolean
}

import { isAsyncComponentEnabled } from './asyncComponentState'

export interface SlotSiteNode {
  // primitive branch keys (e.g. compiled v-if index)
  p?: Map<unknown, SlotSiteNode>
  // object/function branch keys (unkeyed v-if branch fns, slot fns)
  o?: WeakMap<object, SlotSiteNode>
}

export let isKeepAliveEnabled = false
export let currentCacheKey: any | undefined
let currentSlotSite: SlotSiteNode | undefined
let currentSlotSiteCtx: VaporKeepAliveContext | undefined

export function enableKeepAlive(): void {
  isKeepAliveEnabled = true
}

export function withKeepAliveEnabled<T>(value: T): T {
  enableKeepAlive()
  return value
}

export function getKeepAliveContext(
  instance: GenericComponentInstance | null,
): VaporKeepAliveContext | null {
  let owner = instance
  // Async wrappers are transparent for KeepAlive context lookup: their setup
  // and resolved renders still belong to the outer KeepAlive owner.
  while (
    isAsyncComponentEnabled &&
    owner &&
    owner.vapor &&
    isAsyncWrapper(owner)
  ) {
    owner = owner.parent
  }

  return owner && owner.vapor && isKeepAlive(owner)
    ? (owner as GenericComponentInstance & { ctx: VaporKeepAliveContext }).ctx
    : null
}

export function withCurrentCacheKey<T>(key: any, fn: () => T): T {
  if (key === undefined) return fn()
  const prev = currentCacheKey
  currentCacheKey = key
  try {
    return fn()
  } finally {
    currentCacheKey = prev
  }
}

export function getCurrentSlotSite(
  ctx: VaporKeepAliveContext,
): SlotSiteNode | undefined {
  return currentSlotSiteCtx === ctx ? currentSlotSite : undefined
}

export function deriveSlotSite(
  parent: SlotSiteNode,
  key: unknown,
): SlotSiteNode {
  if ((typeof key === 'object' && key !== null) || typeof key === 'function') {
    const map = parent.o || (parent.o = new WeakMap())
    let node = map.get(key)
    if (!node) map.set(key, (node = {}))
    return node
  }
  const map = parent.p || (parent.p = new Map())
  let node = map.get(key)
  if (!node) map.set(key, (node = {}))
  return node
}

export function withCurrentSlotSite<T>(
  ctx: VaporKeepAliveContext,
  site: SlotSiteNode,
  fn: () => T,
): T {
  const prevSite = currentSlotSite
  const prevCtx = currentSlotSiteCtx
  currentSlotSite = site
  currentSlotSiteCtx = ctx
  try {
    return fn()
  } finally {
    currentSlotSite = prevSite
    currentSlotSiteCtx = prevCtx
  }
}
