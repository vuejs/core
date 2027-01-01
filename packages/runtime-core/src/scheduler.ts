import { ErrorCodes, handleError } from './errorHandling'
import { isArray, isFunction } from '@vue/shared'
import { type GenericComponentInstance, getComponentName } from './component'

export enum SchedulerJobFlags {
  // Start above the reactivity flags (bits 0-11) so a ReactiveEffect subclass
  // can be queued directly without a job wrapper.
  QUEUED = 1 << 12,
  /**
   * Indicates whether the effect is allowed to recursively trigger itself
   * when managed by the scheduler.
   *
   * By default, a job cannot trigger itself because some built-in method calls,
   * e.g. Array.prototype.push actually performs reads as well (#1740) which
   * can lead to confusing infinite loops.
   * The allowed cases are component update functions and watch callbacks.
   * Component update functions may update child component props, which in turn
   * trigger flush: "pre" watch callbacks that mutates state that the parent
   * relies on (#1801). Watch callbacks doesn't track its dependencies so if it
   * triggers itself again, it's likely intentional and it is the user's
   * responsibility to perform recursive state mutation that eventually
   * stabilizes (#1727).
   */
  ALLOW_RECURSE = 1 << 13,
  DISPOSED = 1 << 14,
  /**
   * Requeue a Suspense effect if its pending branch is discarded.
   * @internal
   */
  REQUEUE_ON_SUSPENSE_DISCARD = 1 << 15,
  /**
   * A post job buffered by a suspense boundary is queued as soon as that
   * boundary resolves.
   */
  FLUSH_ON_SUSPENSE_RESOLVE = 1 << 16,
}

export interface SchedulerEffectJob {
  order?: number
  subOrder?: number
  flags: number
  i?: GenericComponentInstance | null
  flush(): void
}

export interface SchedulerJob extends Function {
  order?: number
  /**
   * Sorts jobs of the same `order`, e.g. Vapor effects by their creation order
   * within a component. Never decreases for a job; absent (0) on other jobs.
   */
  subOrder?: number
  /**
   * flags can technically be undefined, but it can still be used in bitwise
   * operations just like 0.
   */
  flags?: SchedulerJobFlags
  /**
   * Attached by renderer.ts when setting up a component's render effect
   * Used to obtain component information when reporting max recursive updates.
   * Also set on watcher jobs: null marks a watcher without an owner component.
   */
  i?: GenericComponentInstance | null
}

export type SchedulerJobs = SchedulerJob | SchedulerJob[]

type QueueJob = SchedulerJob | SchedulerEffectJob

const jobs: QueueJob[] = []

let postJobs: SchedulerJob[] = []
// Post jobs with a negative id (template refs, Vapor select updates) run before
// all others. Kept apart so queueing one never shifts the rest of the queue.
let earlyPostJobs: SchedulerJob[] = []
let activePostJobs: SchedulerJob[] | null = null
let currentFlushPromise: Promise<void> | null = null
let pendingFlushPromise: Promise<void> | null = null
let jobsLength = 0
let flushIndex = 0
let postFlushIndex = 0

const resolvedPromise = /*@__PURE__*/ Promise.resolve() as Promise<any>
const RECURSION_LIMIT = 100

type CountMap = Map<QueueJob, number>

export function nextTick(): Promise<void>
export function nextTick<T, R>(
  this: T,
  fn: (this: T) => R | Promise<R>,
): Promise<R>
export function nextTick<T, R>(
  this: T,
  fn?: (this: T) => R | Promise<R>,
): Promise<void | R> {
  const p = currentFlushPromise || resolvedPromise
  return fn ? p.then(this ? fn.bind(this) : fn) : p
}

// Use binary-search to find a suitable position in the queue. The queue needs
// to be sorted in increasing order of the job ids. This ensures that:
// 1. Components are updated from parent to child. As the parent is always
//    created before the child it will always have a smaller id.
// 2. If a component is unmounted during a parent component's update, its update
//    can be skipped.
// A pre watcher will have the same id as its component's update job. The
// watcher should be inserted immediately before the update job. This allows
// watchers to be skipped if the component is unmounted by the parent update.
function findInsertionIndex(
  order: number,
  subOrder: number,
  queue: QueueJob[],
  start: number,
  end: number,
) {
  while (start < end) {
    const middle = (start + end) >>> 1
    if (sortsAtOrAfter(order, subOrder, queue[middle])) {
      start = middle + 1
    } else {
      end = middle
    }
  }
  return start
}

function sortsAtOrAfter(
  order: number,
  subOrder: number,
  job: QueueJob,
): boolean {
  const jobOrder = job.order!
  return (
    order > jobOrder || (order === jobOrder && subOrder >= (job.subOrder || 0))
  )
}

/**
 * @internal for runtime-vapor only
 */
export function queueJob(
  job: QueueJob,
  id?: number,
  isPre = false,
  subOrder = 0,
): void {
  if (
    queueJobWorker(
      job,
      id === undefined ? (isPre ? -2 : Infinity) : isPre ? id * 2 : id * 2 + 1,
      jobs,
      jobsLength,
      flushIndex,
      subOrder,
    )
  ) {
    jobsLength++
    queueFlush()
  }
}

function queueJobWorker(
  job: QueueJob,
  order: number,
  queue: QueueJob[],
  length: number,
  flushIndex: number,
  subOrder = 0,
) {
  const flags = job.flags!
  if (!(flags & SchedulerJobFlags.QUEUED)) {
    job.flags! = flags | SchedulerJobFlags.QUEUED
    job.order = order
    if (subOrder) job.subOrder = subOrder
    if (
      flushIndex === length ||
      // fast path when the job sorts after the tail
      sortsAtOrAfter(order, subOrder, queue[length - 1])
    ) {
      queue[length] = job
    } else {
      queue.splice(
        findInsertionIndex(order, subOrder, queue, flushIndex, length),
        0,
        job,
      )
    }
    return true
  }
  return false
}

const doFlushJobs = () => {
  try {
    flushJobs()
    pendingFlushPromise = null
  } catch (e) {
    currentFlushPromise = pendingFlushPromise = null
    // If a nested pre/post flush throws after queueing more work, defer the
    // leftovers to a fresh microtask
    if (jobsLength || postJobs.length || earlyPostJobs.length) {
      queueFlush()
    }
    throw e
  }
}

function queueFlush() {
  if (!currentFlushPromise) {
    currentFlushPromise = pendingFlushPromise ||=
      resolvedPromise.then(doFlushJobs)
  }
}

export function queuePostFlushCb(
  jobs: SchedulerJobs,
  id: number = Infinity,
): void {
  const queue = id < 0 ? earlyPostJobs : postJobs
  if (!isArray(jobs)) {
    if (activePostJobs && id === -1) {
      activePostJobs.splice(postFlushIndex, 0, jobs)
    } else {
      queueJobWorker(jobs, id, queue, queue.length, 0)
    }
  } else {
    // if cb is an array, it is a component lifecycle hook which can only be
    // triggered by a job, which is already deduped in the main queue, so
    // we can skip duplicate check here to improve perf.
    // use a loop instead of `push(...cb)`: the array can be arbitrarily large
    // (e.g. effects buffered by a suspense boundary) and spreading it would
    // overflow the call stack (#15142)
    for (let i = 0; i < jobs.length; i++) {
      queueJobWorker(jobs[i], id, queue, queue.length, 0)
    }
  }
  queueFlush()
}

export function flushPreFlushCbs(
  instance?: GenericComponentInstance,
  // root mount: only flush the jobs of the components it created
  minUid?: number,
  seen?: CountMap,
): void {
  if (__DEV__) {
    seen = seen || new Map()
  }
  const order = instance && instance.uid * 2
  let i = flushIndex
  if (order !== undefined) {
    // Start before all pre jobs of this instance, regardless of subOrder.
    i = findInsertionIndex(order, -Infinity, jobs, i, jobsLength)
  }
  for (; i < jobsLength; i++) {
    const cb = jobs[i]
    if (order !== undefined && cb.order! > order) break
    if (cb.order! & 1 || cb.order === Infinity) {
      continue
    }
    if (
      (order !== undefined && cb.order !== order) ||
      (minUid !== undefined && !(cb.order! >= minUid * 2))
    ) {
      continue
    }
    if (__DEV__ && checkRecursiveUpdates(seen!, cb)) {
      continue
    }
    jobs.splice(i, 1)
    // A job may queue a job with a smaller order ahead of this index.
    i = instance ? i - 1 : flushIndex - 1
    jobsLength--
    if (cb.flags! & SchedulerJobFlags.ALLOW_RECURSE) {
      cb.flags! &= ~SchedulerJobFlags.QUEUED
    }
    try {
      ;(cb as SchedulerJob)()
    } finally {
      if (!(cb.flags! & SchedulerJobFlags.ALLOW_RECURSE)) {
        cb.flags! &= ~SchedulerJobFlags.QUEUED
      }
    }
  }
}

export function flushPostFlushCbs(
  seen?: CountMap,
  // root mount: cbs queued before it, left in the queue
  skip?: Set<SchedulerJob>,
  // root mount: watchers are kept or flushed by owner instead
  minUid = 0,
): void {
  if (postJobs.length || earlyPostJobs.length) {
    let cbs: SchedulerJob[]
    if (skip) {
      cbs = []
      takePostJobs(earlyPostJobs, cbs, skip, minUid)
      takePostJobs(postJobs, cbs, skip, minUid)
    } else {
      // every early job sorts before every other post job
      cbs = earlyPostJobs.length ? earlyPostJobs.concat(postJobs) : postJobs
      earlyPostJobs = []
      postJobs = []
    }

    // #1947 already has active queue, nested flushPostFlushCbs call
    if (activePostJobs) {
      for (let i = 0; i < cbs.length; i++) {
        activePostJobs.push(cbs[i])
      }
      return
    }

    activePostJobs = cbs

    if (__DEV__) {
      seen = seen || new Map()
    }

    try {
      while (postFlushIndex < activePostJobs.length) {
        const cb = activePostJobs[postFlushIndex++]
        if (__DEV__ && checkRecursiveUpdates(seen!, cb)) {
          continue
        }
        if (cb.flags! & SchedulerJobFlags.ALLOW_RECURSE) {
          cb.flags! &= ~SchedulerJobFlags.QUEUED
        }
        if (!(cb.flags! & SchedulerJobFlags.DISPOSED)) {
          try {
            cb()
          } finally {
            if (!(cb.flags! & SchedulerJobFlags.ALLOW_RECURSE)) {
              cb.flags! &= ~SchedulerJobFlags.QUEUED
            }
          }
        }
      }
    } finally {
      // If there was an error we still need to clear the QUEUED flags
      while (postFlushIndex < activePostJobs.length) {
        activePostJobs[postFlushIndex++].flags! &= ~SchedulerJobFlags.QUEUED
      }

      activePostJobs = null
      postFlushIndex = 0
    }
  }
}

// Moves the jobs a root mount flushes from `queue` to `cbs`, keeping the rest.
function takePostJobs(
  queue: SchedulerJob[],
  cbs: SchedulerJob[],
  skip: Set<SchedulerJob>,
  minUid: number,
): void {
  let kept = 0
  for (let i = 0; i < queue.length; i++) {
    const cb = queue[i]
    if (cb.i !== undefined ? !cb.i || cb.i.uid < minUid : skip.has(cb)) {
      queue[kept++] = cb
    } else {
      cbs.push(cb)
    }
  }
  queue.length = kept
}

let isFlushing = false

/**
 * Run a root render, then flush the jobs it is responsible for. A mount or
 * unmount (`minUid` given) only flushes the jobs of the components it created
 * and the post cbs it queued, so pre watchers triggered in setup run before
 * mounted (#5721) while the jobs of other components stay in the queue and
 * keep their order (#6728). A root update keeps flushing all pending pre jobs
 * and post cbs, as the jobs of the components it re-renders may predate it.
 *
 * @internal
 */
export function flushOnAppMount(fn: () => void, minUid?: number): void {
  if (isFlushing) {
    fn()
    return
  }
  let queued: Set<SchedulerJob> | undefined
  if (minUid !== undefined) {
    queued = new Set(postJobs)
    for (let i = 0; i < earlyPostJobs.length; i++) queued.add(earlyPostJobs[i])
  }
  fn()
  isFlushing = true
  try {
    flushPreFlushCbs(undefined, minUid)
    flushPostFlushCbs(undefined, queued, minUid)
  } finally {
    isFlushing = false
  }
}

function flushJobs(seen?: CountMap) {
  if (__DEV__) {
    seen ||= new Map()
  }

  try {
    while (flushIndex < jobsLength) {
      const job = jobs[flushIndex]
      jobs[flushIndex++] = undefined as any

      if (!(job.flags! & SchedulerJobFlags.DISPOSED)) {
        if (__DEV__ && checkRecursiveUpdates(seen!, job)) {
          continue
        }
        if (job.flags! & SchedulerJobFlags.ALLOW_RECURSE) {
          job.flags! &= ~SchedulerJobFlags.QUEUED
        }
        try {
          isFunction(job) ? job() : job.flush()
        } catch (err) {
          handleError(
            err,
            job.i,
            job.i ? ErrorCodes.COMPONENT_UPDATE : ErrorCodes.SCHEDULER,
          )
        } finally {
          if (!(job.flags! & SchedulerJobFlags.ALLOW_RECURSE)) {
            job.flags! &= ~SchedulerJobFlags.QUEUED
          }
        }
      }
    }
  } finally {
    // If there was an error we still need to clear the QUEUED flags
    while (flushIndex < jobsLength) {
      jobs[flushIndex].flags! &= ~SchedulerJobFlags.QUEUED
      jobs[flushIndex++] = undefined as any
    }

    flushIndex = 0
    jobsLength = 0
    jobs.length = 0

    flushPostFlushCbs(seen)

    currentFlushPromise = null
    // If new jobs have been added to either queue, keep flushing
    if (jobsLength || postJobs.length || earlyPostJobs.length) {
      flushJobs(seen)
    }
  }
}

function checkRecursiveUpdates(seen: CountMap, fn: QueueJob) {
  const count = seen.get(fn) || 0
  if (count > RECURSION_LIMIT) {
    const instance = fn.i
    const componentName = instance && getComponentName(instance.type)
    handleError(
      `Maximum recursive updates exceeded${
        componentName ? ` in component <${componentName}>` : ``
      }. ` +
        `This means you have a reactive effect that is mutating its own ` +
        `dependencies and thus recursively triggering itself. Possible sources ` +
        `include component template, render function, updated hook or ` +
        `watcher source function.`,
      null,
      ErrorCodes.APP_ERROR_HANDLER,
    )
    return true
  }
  seen.set(fn, count + 1)
  return false
}
