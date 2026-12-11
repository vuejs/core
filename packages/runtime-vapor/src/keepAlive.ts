import { type GenericComponentInstance, isKeepAlive } from '@vue/runtime-dom'
import type { EffectScope } from '@vue/reactivity'
import type { Block, BlockFn } from './block'
import type { DynamicFragment } from './fragment'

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
  cacheBlock(target?: Block): void
  getStorageContainer(): ParentNode
  // wraps a multi-root v-if branch so its content is never cached
  uncached(render: BlockFn): BlockFn
  // set while content that is no cache position renders (below an element,
  // Teleport children, slot outlets, multi-root branches): nothing created in
  // it is looked up in the cache
  inUncachedBranch: boolean
}

export let isKeepAliveEnabled = false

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
  return instance && instance.vapor && isKeepAlive(instance)
    ? (instance as GenericComponentInstance & { ctx: VaporKeepAliveContext })
        .ctx
    : null
}
