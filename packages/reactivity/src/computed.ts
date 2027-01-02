import { hasChanged, isFunction } from '@vue/shared'
import { ReactiveFlags, TrackOpTypes } from './constants'
import { onTrack, setupOnTrigger } from './debug'
import type { DebuggerEvent, DebuggerOptions } from './effect'
import type { Ref } from './ref'
import {
  type Link,
  type ReactiveNode,
  ReactiveFlags as SystemReactiveFlags,
  activeSub,
  appendDep,
  bumpMutationVersion,
  checkDirty,
  checkPullDirty,
  endTracking,
  link,
  mutationVersion,
  removeSubscription,
  shallowPropagate,
  startTracking,
  subscribeComputed,
  unlink,
} from './system'
import { warn } from './warning'

// the last evaluation threw: the next successful one counts as a change, so
// readers that saw the error re-evaluate even if the value is the same as before
const FAILED = 1 << 6
// A successful getter can return undefined, even on the first read.
const EVALUATED = 1 << 7

type DepError = [value: unknown, cached: boolean, next: DepError | undefined]

declare const ComputedRefSymbol: unique symbol
declare const WritableComputedRefSymbol: unique symbol

interface BaseComputedRef<T, S = T> extends Ref<T, S> {
  [ComputedRefSymbol]: true
  /**
   * @deprecated computed no longer uses effect
   */
  effect: ComputedRefImpl
}

export interface ComputedRef<T = any> extends BaseComputedRef<T> {
  readonly value: T
}

export interface WritableComputedRef<T, S = T> extends BaseComputedRef<T, S> {
  [WritableComputedRefSymbol]: true
}

export type ComputedGetter<T> = (oldValue?: T) => T
export type ComputedSetter<T> = (newValue: T) => void

export interface WritableComputedOptions<T, S = T> {
  get: ComputedGetter<T>
  set: ComputedSetter<S>
}

/**
 * @private exported by @vue/reactivity for Vue core use, but not exported from
 * the main vue package
 */
export class ComputedRefImpl<T = any> implements ReactiveNode {
  /**
   * @internal
   */
  _value: T | undefined = undefined
  declare private error: unknown
  /** @internal */
  declare depError?: DepError

  subs: Link | undefined = undefined
  subsTail: Link | undefined = undefined
  deps: Link | undefined = undefined
  depsTail: Link | undefined = undefined
  flags: SystemReactiveFlags =
    SystemReactiveFlags.Mutable |
    SystemReactiveFlags.Dirty |
    SystemReactiveFlags.Computed
  /**
   * @internal
   */
  version = 0
  /**
   * @internal
   */
  globalVersion = -1
  /** @internal */
  seen: Set<ReactiveNode> | undefined = undefined

  /**
   * @internal
   */
  readonly __v_isRef = true
  // TODO isolatedDeclarations ReactiveFlags.IS_REF
  /**
   * @internal
   */
  readonly __v_isReadonly: boolean
  // TODO isolatedDeclarations ReactiveFlags.IS_READONLY

  // for backwards compat
  get effect(): this {
    return this
  }
  // for backwards compat
  get dep(): ReactiveNode {
    return this
  }
  /**
   * @internal
   * for backwards compat
   */
  get _dirty(): boolean {
    const dirty = this.isDirty()
    if (dirty) this.flags |= SystemReactiveFlags.Dirty
    return dirty
  }

  /**
   * @internal
   * for backwards compat
   */
  set _dirty(v: boolean) {
    if (v) {
      this.flags |= SystemReactiveFlags.Dirty
      if (this.flags & SystemReactiveFlags.Pulled) {
        bumpMutationVersion()
      }
    } else {
      this.flags &= ~(SystemReactiveFlags.Dirty | SystemReactiveFlags.Pending)
    }
  }

  // dev only
  onTrack?: (event: DebuggerEvent) => void
  // dev only
  onTrigger?: (event: DebuggerEvent) => void

  constructor(
    public fn: ComputedGetter<T>,
    private readonly setter: ComputedSetter<T> | undefined,
  ) {
    this[ReactiveFlags.IS_READONLY] = !setter
  }

  get value(): T {
    try {
      if (this.isDirty()) {
        // On a first read or a refresh by a tracking subscriber, the computed
        // can subscribe to its sources as the getter runs.
        if (
          !(
            this.flags &
            (SystemReactiveFlags.Tracking |
              SystemReactiveFlags.RecursedCheck |
              SystemReactiveFlags.Recursed)
          ) &&
          activeSub !== undefined &&
          activeSub.flags & SystemReactiveFlags.Tracking
        ) {
          // Pull-only links have no reverse subscriptions to remove.
          this.deps = undefined
          this.flags |= SystemReactiveFlags.Tracking
        }
        this.update()
      }
    } finally {
      // also after a throw, so the reader hears about the next change
      if (activeSub !== undefined) {
        if (__DEV__) {
          onTrack(activeSub, {
            target: this,
            type: TrackOpTypes.GET,
            key: 'value',
          })
        }
        link(this, activeSub)
        if (
          !(this.flags & SystemReactiveFlags.Tracking) &&
          activeSub.flags & SystemReactiveFlags.Tracking
        ) {
          subscribeComputed(this)
        }
      }
    }
    // Only computed subscribers are Mutable. The Computed bit overlaps with
    // QUEUED on render effects. Recursive reads still need the previous value.
    if (
      (this.flags &
        (FAILED |
          SystemReactiveFlags.Dirty |
          SystemReactiveFlags.Checking |
          SystemReactiveFlags.RecursedCheck)) ===
        FAILED &&
      activeSub !== undefined &&
      activeSub.flags & SystemReactiveFlags.Mutable
    ) {
      const error = this.error
      recordError(activeSub as ComputedRefImpl, error, true)
      throw error
    }
    return this._value!
  }

  set value(newValue) {
    if (this.setter) {
      this.setter(newValue)
    } else if (__DEV__) {
      warn('Write operation failed: computed value is readonly')
    }
  }

  /** @internal */
  isDirty(): boolean {
    const flags = this.flags
    if (flags & SystemReactiveFlags.Dirty) return true
    if (!(flags & SystemReactiveFlags.Tracking)) return checkPullDirty(this)
    if (flags & SystemReactiveFlags.Pending) {
      if (checkDirty(this.deps!, this)) return true
      this.flags &= ~SystemReactiveFlags.Pending
    }
    return false
  }

  /**
   * Kept on the computed so it can be tree-shaken along with computed().
   * @internal
   */
  track(
    dep: ReactiveNode,
    prevDep: Link | undefined,
    nextDep: Link | undefined,
  ): void {
    const reuse = nextDep !== undefined && nextDep.dep === dep
    // link() already skips consecutive reads of the same dep.
    if (
      (!reuse || this.seen !== undefined) &&
      (nextDep !== undefined || (prevDep && prevDep.prevDep))
    ) {
      let seen = this.seen
      if (seen === undefined) {
        let n = 0
        if (nextDep === undefined) {
          for (let l = this.deps; l !== undefined; l = l.nextDep) {
            if (l.dep === dep) return
            if (++n === 8) break
          }
        }
        // When dependencies reorder or grow past 8, switch to a Set.
        if (nextDep !== undefined || n === 8) {
          seen = this.seen = new Set()
          for (let l = this.deps; l !== nextDep; l = l!.nextDep) {
            seen.add(l!.dep)
          }
        }
      }
      if (seen !== undefined) {
        if (seen.has(dep)) return
        seen.add(dep)
      }
    }
    dep.flags |= SystemReactiveFlags.Pulled
    if (reuse) {
      nextDep.version = dep.version!
      this.depsTail = nextDep
      return
    }
    appendDep(dep, this, prevDep, nextDep, dep.version!)
  }

  /** @internal */
  unwatch(): void {
    const flags = this.flags
    this.flags &= ~(SystemReactiveFlags.Tracking | SystemReactiveFlags.Pending)
    let toRemove = this.deps
    if (toRemove !== undefined) {
      if (
        !(
          flags &
          (SystemReactiveFlags.Dirty |
            SystemReactiveFlags.Pending |
            SystemReactiveFlags.RecursedCheck |
            SystemReactiveFlags.Recursed |
            SystemReactiveFlags.Checking)
        )
      ) {
        // A clean cached value only needs to lose its reverse subscriptions.
        this.globalVersion = mutationVersion
        do {
          const source: ReactiveNode = toRemove.dep
          source.flags |= SystemReactiveFlags.Pulled
          toRemove.version = source.version!
          removeSubscription(toRemove)
          toRemove = toRemove.nextDep
        } while (toRemove !== undefined)
        return
      }
      do {
        toRemove = unlink(toRemove, this)
      } while (toRemove !== undefined)
      this.flags |= SystemReactiveFlags.Dirty
      if (flags & SystemReactiveFlags.Pulled) {
        bumpMutationVersion()
      }
    }
    if (flags & SystemReactiveFlags.RecursedCheck) {
      // Signal `endTracking` -> `markRecursed` to clean up any extra deps
      // tracked after losing the last subscriber mid-update.
      this.flags |= SystemReactiveFlags.Recursed
    }
  }

  update(link?: Link): boolean {
    if (!(this.flags & SystemReactiveFlags.Tracking)) {
      this.globalVersion = mutationVersion
    }
    const prevSub = startTracking(this)
    try {
      const oldValue = this._value
      const newValue = this.fn(oldValue)
      const flags = (this.flags |= EVALUATED)
      if (!hasChanged(oldValue, newValue) && !(flags & FAILED)) {
        return false
      }
      this._value = newValue
      if (flags & FAILED) {
        this.flags = flags & ~FAILED
        this.error = undefined
      }
      ++this.version
    } catch (err) {
      this.flags |= FAILED
      this.error = err
      ++this.version
      return forwardError(this, err, link, prevSub)
    } finally {
      if (this.depError) this.depError = undefined
      if (this.seen !== undefined) this.seen = undefined
      endTracking(this, prevSub)
    }
    shallowPropagate(this.subs, link)
    return true
  }
}

function forwardError(
  node: ComputedRefImpl,
  err: unknown,
  link: Link | undefined,
  prevSub: ReactiveNode | undefined,
): boolean {
  shallowPropagate(
    node.subs,
    link,
    SystemReactiveFlags.Pending | SystemReactiveFlags.Mutable,
  )
  const depError = getDepError(node, err)
  const cached = depError && depError[1]
  const sub = link ? link.sub : prevSub
  if (sub && sub.flags & SystemReactiveFlags.Mutable) {
    recordError(sub as ComputedRefImpl, err, !!cached)
    // Only a dirty check needs to defer the throw until the getter runs.
    if (link) return true
    // The dependency may have been invalidated before the reader linked it.
    sub.flags |= node.flags & SystemReactiveFlags.Dirty
  } else if (sub && cached && (link || node.flags & EVALUATED)) {
    // An effect can reuse a previous result, even if it was undefined.
    return false
  }
  throw err
}

function getDepError(
  node: ComputedRefImpl,
  value: unknown,
): DepError | undefined {
  let error = node.depError
  while (error && hasChanged(error[0], value)) error = error[2]
  return error
}

function recordError(
  reader: ComputedRefImpl,
  value: unknown,
  cached: boolean,
): void {
  // A getter may catch several errors. Reading one again must not turn a
  // fresh error from its own dirty check into a cached one.
  if (!cached || !getDepError(reader, value)) {
    reader.depError = [value, cached, reader.depError]
  }
}

if (__DEV__) {
  setupOnTrigger(ComputedRefImpl)
}

/**
 * Takes a getter function and returns a readonly reactive ref object for the
 * returned value from the getter. It can also take an object with get and set
 * functions to create a writable ref object.
 *
 * @example
 * ```js
 * // Creating a readonly computed ref:
 * const count = ref(1)
 * const plusOne = computed(() => count.value + 1)
 *
 * console.log(plusOne.value) // 2
 * plusOne.value++ // error
 * ```
 *
 * ```js
 * // Creating a writable computed ref:
 * const count = ref(1)
 * const plusOne = computed({
 *   get: () => count.value + 1,
 *   set: (val) => {
 *     count.value = val - 1
 *   }
 * })
 *
 * plusOne.value = 1
 * console.log(count.value) // 0
 * ```
 *
 * @param getter - Function that produces the next value.
 * @param debugOptions - For debugging. See {@link https://vuejs.org/guide/extras/reactivity-in-depth.html#computed-debugging}.
 * @see {@link https://vuejs.org/api/reactivity-core.html#computed}
 */
export function computed<T>(
  getter: ComputedGetter<T>,
  debugOptions?: DebuggerOptions,
): ComputedRef<T>
export function computed<T, S = T>(
  options: WritableComputedOptions<T, S>,
  debugOptions?: DebuggerOptions,
): WritableComputedRef<T, S>
/*@__NO_SIDE_EFFECTS__*/
export function computed<T>(
  getterOrOptions: ComputedGetter<T> | WritableComputedOptions<T>,
  debugOptions?: DebuggerOptions,
  isSSR = false,
) {
  let getter: ComputedGetter<T>
  let setter: ComputedSetter<T> | undefined

  if (isFunction(getterOrOptions)) {
    getter = getterOrOptions
  } else {
    getter = getterOrOptions.get
    setter = getterOrOptions.set
  }

  const cRef = new ComputedRefImpl(getter, setter)

  if (__DEV__ && debugOptions && !isSSR) {
    cRef.onTrack = debugOptions.onTrack
    cRef.onTrigger = debugOptions.onTrigger
  }

  return cRef as any
}
