import { type GenericComponentInstance, isKeepAlive } from '@vue/runtime-dom'
import type { Block, BlockFn } from './block'
import type { VaporComponentInstance } from './component'
import type { DynamicFragment } from './fragment'

export interface VaporKeepAliveContext {
  // whether the outgoing branch's DOM removal must wait for the incoming
  // cache decision (max eviction or same-root reuse)
  shouldDeferRemoval(frag: DynamicFragment): boolean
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

export let initKeepAliveInputsImpl:
  | ((instance: VaporComponentInstance) => void)
  | undefined

export function registerKeepAliveInputs(
  fn: (instance: VaporComponentInstance) => void,
): void {
  initKeepAliveInputsImpl = fn
}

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
