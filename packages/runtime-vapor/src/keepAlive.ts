import {
  type GenericComponentInstance,
  isAsyncWrapper,
  isKeepAlive,
} from '@vue/runtime-dom'
import type { EffectScope } from '@vue/reactivity'
import { VaporBlockShape, isArray } from '@vue/shared'
import type { Block, BlockFn } from './block'
import type { DynamicFragment, RenderContextFragment } from './fragment'

export interface VaporKeepAliveContext {
  // caches or stops the outgoing branch scope and returns whether its DOM
  // removal must wait for the incoming cache decision.
  prepareBranchRemoval(frag: DynamicFragment, scope: EffectScope): boolean
  // renders the incoming branch in a new scope, sets up the keyed cache-key
  // context, marks shape flags, then runs any deferred outgoing removal
  // (earlier, on a cache hit on the root the outgoing branch still shows)
  runBranchRender(
    frag: DynamicFragment,
    fn: () => void,
    useScope: boolean,
    removePrevious?: () => void,
  ): void
  cacheBlock(block?: Block): void
  getStorageContainer(): ParentNode
  // set while content that is no cache position renders (below an element,
  // Teleport children, slot outlets, multi-root branches): nothing created in
  // it is looked up in the cache
  inUncachedBranch: boolean
}

import { isAsyncComponentEnabled } from './asyncComponentState'

export let isKeepAliveEnabled = false
export let currentCacheKey: any | undefined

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

// A multi-root `v-if` branch is no cache position: vdom renders it as a
// Fragment, which is not kept alive.
export function uncachedBranch(
  ctx: VaporKeepAliveContext | null | undefined,
  shape: VaporBlockShape,
  render: BlockFn,
): BlockFn {
  return ctx && shape === VaporBlockShape.MULTI_ROOT
    ? () => {
        if (ctx.inUncachedBranch) return render()
        ctx.inUncachedBranch = true
        try {
          const block = render()
          return !block ||
            isArray(block) ||
            block instanceof Node ||
            (block as RenderContextFragment).uncached
            ? block
            : [block]
        } finally {
          ctx.inUncachedBranch = false
        }
      }
    : render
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
