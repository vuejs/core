import type { Block } from './block'
import { type SchedulerJob, SchedulerJobFlags } from '@vue/runtime-dom'
import { NOOP } from '@vue/shared'

export interface RefCleanupState {
  fn: () => void
  job?: SchedulerJob
  // a function ref call waiting for its target to be inserted
  set?: () => void
  // the value the ref was last set to: undefined while none is (before the
  // first set, or since KeepAlive stored the target), null once an unresolved
  // target was
  value?: unknown
}

/**
 * Stores ref cleanup functions keyed by the element/component they are set on.
 * Shared between apiTemplateRef.ts (writes) and KeepAlive deactivate (reads).
 */
export const refCleanups: WeakMap<Block, RefCleanupState> = new WeakMap()

let pendingSetRefs = 0

/**
 * Defined while function ref calls wait for their targets to be inserted.
 * Whatever inserts a block calls it with that block; `cancel` drops the call
 * instead of making it.
 */
export let flushPendingSetRef:
  | ((el: Block, cancel?: boolean) => void)
  | undefined

export function queuePendingSetRef(c: RefCleanupState, set: () => void): void {
  if (!c.set) pendingSetRefs++
  c.set = set
  flushPendingSetRef = flushSetRef
}

function flushSetRef(el: Block, cancel?: boolean): void {
  const c = refCleanups.get(el)
  if (c && c.set) {
    const set = c.set
    c.set = undefined
    if (!--pendingSetRefs) flushPendingSetRef = undefined
    if (!cancel) set()
  }
}

export function invalidatePendingRef(el: Block): void {
  const c = refCleanups.get(el)
  if (c) {
    if (flushPendingSetRef && c.set) flushPendingSetRef(el, true)
    if (c.job) {
      c.job.flags = c.job.flags! | SchedulerJobFlags.DISPOSED
      c.job = undefined
    }
  }
}

/**
 * Synchronously clear the ref for an element being deactivated by KeepAlive.
 * In VDOM core, refs are cleared during unmount before the deactivation check.
 * Vapor's KeepAlive pauses the branch scope instead, so this is the explicit
 * sync path; the scope's disposer runs later and must not clear it again.
 */
export function unsetRef(el: Block, deactivated?: boolean): void {
  invalidatePendingRef(el)
  const c = refCleanups.get(el)
  if (c) {
    const fn = c.fn
    c.fn = NOOP
    if (deactivated) c.value = undefined
    fn()
  }
}
