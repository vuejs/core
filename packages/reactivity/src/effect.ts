import type { TrackOpTypes, TriggerOpTypes } from './constants'
import { setupOnTrigger } from './debug'
import { activeEffectScope } from './effectScope'
import {
  type Link,
  ReactiveFlags,
  type ReactiveNode,
  activeSub,
  checkDirty,
  endTracking,
  isQueued,
  link,
  setActiveSub,
  startTracking,
  unlink,
} from './system'
import { warn } from './warning'

export type EffectScheduler = (...args: any[]) => any

export type DebuggerEvent = {
  effect: ReactiveNode
} & DebuggerEventExtraInfo

export type DebuggerEventExtraInfo = {
  target: object
  type: TrackOpTypes | TriggerOpTypes
  key: any
  newValue?: any
  oldValue?: any
  oldTarget?: Map<any, any> | Set<any>
}

export interface DebuggerOptions {
  onTrack?: (event: DebuggerEvent) => void
  onTrigger?: (event: DebuggerEvent) => void
}

export interface ReactiveEffectOptions extends DebuggerOptions {
  scheduler?: EffectScheduler
  onStop?: () => void
}

export interface ReactiveEffectRunner<T = any> {
  (): T
  effect: ReactiveEffect
}

export enum EffectFlags {
  /**
   * ReactiveEffect only
   */
  ALLOW_RECURSE = 1 << 7,
  PAUSED = 1 << 8,
  STOP = 1 << 10,
}

export class ReactiveEffect<T = any>
  implements ReactiveEffectOptions, ReactiveNode
{
  deps: Link | undefined = undefined
  depsTail: Link | undefined = undefined
  subs: Link | undefined = undefined
  subsTail: Link | undefined = undefined
  flags: number =
    ReactiveFlags.Watching | ReactiveFlags.Dirty | ReactiveFlags.Tracking

  /**
   * Allocated by the first cleanup registered.
   * @internal
   */
  cleanups: (() => void)[] | undefined = undefined
  /**
   * @internal
   */
  cleanupsLength = 0

  // dev only
  onTrack?: (event: DebuggerEvent) => void
  // dev only
  onTrigger?: (event: DebuggerEvent) => void

  // @ts-expect-error
  fn(): T {}

  constructor(fn?: () => T) {
    if (fn !== undefined) {
      this.fn = fn
    }
    if (activeEffectScope) {
      if (activeEffectScope.active) {
        link(this, activeEffectScope)
      } else {
        // The active scope has already been stopped. This happens when a
        // component's setup is resumed after a top-level await but the
        // component was unmounted while pending, or when run() stops the
        // scope and then creates another effect. Without this guard the
        // effect would stay active and could not be stopped through the scope.
        this.flags |= EffectFlags.STOP
      }
    }
  }

  get active(): boolean {
    return !(this.flags & EffectFlags.STOP)
  }

  /** @internal */
  get running(): boolean {
    return !!(this.flags & ReactiveFlags.RecursedCheck)
  }

  pause(): void {
    this.flags |= EffectFlags.PAUSED
  }

  resume(): void {
    const flags = this.flags
    if (flags & EffectFlags.PAUSED) {
      this.flags = flags & ~EffectFlags.PAUSED
      if (
        flags & (ReactiveFlags.Dirty | ReactiveFlags.Pending) &&
        !isQueued(this)
      ) {
        this.notify()
      }
    }
  }

  notify(): void {
    if (!(this.flags & EffectFlags.PAUSED) && this.dirty) {
      this.run()
    }
  }

  run(): T {
    if (this.flags & EffectFlags.STOP) {
      return this.fn()
    }
    if (this.cleanupsLength) {
      cleanupEffect(this)
    }
    const prevSub = startTracking(this)
    try {
      return this.fn()
    } finally {
      endTracking(this, prevSub)
      const flags = this.flags
      if (
        (flags & (ReactiveFlags.Recursed | EffectFlags.ALLOW_RECURSE)) ===
        (ReactiveFlags.Recursed | EffectFlags.ALLOW_RECURSE)
      ) {
        this.flags = flags & ~ReactiveFlags.Recursed
        this.notify()
      }
    }
  }

  stop(): void {
    if (this.flags & EffectFlags.STOP) {
      return
    }
    this.flags = EffectFlags.STOP
    let dep = this.deps
    while (dep !== undefined) {
      dep = unlink(dep, this)
    }
    const sub = this.subs
    if (sub !== undefined) {
      unlink(sub)
    }
    if (this.cleanupsLength) {
      cleanupEffect(this)
    }
  }

  get dirty(): boolean {
    const flags = this.flags
    if (flags & ReactiveFlags.Dirty) {
      return true
    }
    if (flags & ReactiveFlags.Pending) {
      // a getter can stop or pause this effect during the check, so update
      // the current flags instead of writing back the ones read above
      if (checkDirty(this.deps!, this)) {
        if (this.active) {
          this.flags |= ReactiveFlags.Dirty
        }
        return true
      } else {
        this.flags &= ~ReactiveFlags.Pending
      }
    }
    return false
  }
}

if (__DEV__) {
  setupOnTrigger(ReactiveEffect)
}

export function effect<T = any>(
  fn: () => T,
  options?: ReactiveEffectOptions,
): ReactiveEffectRunner<T> {
  if ((fn as ReactiveEffectRunner).effect instanceof ReactiveEffect) {
    fn = (fn as ReactiveEffectRunner).effect.fn
  }

  const e = new ReactiveEffect(fn)
  if (options) {
    const { onStop, scheduler } = options
    if (onStop) {
      const stop = e.stop.bind(e)
      let called = false
      e.stop = () => {
        if (called) return
        // Block reentry from cleanup or onStop, but allow a retry if either throws.
        called = true
        try {
          stop()
          onStop()
        } catch (err) {
          called = false
          throw err
        }
      }
    }
    if (scheduler) {
      e.notify = () => {
        if (!(e.flags & (EffectFlags.PAUSED | EffectFlags.STOP))) {
          scheduler()
        }
      }
    }
    if (__DEV__) {
      e.onTrack = options.onTrack
      e.onTrigger = options.onTrigger
    }
  }
  try {
    e.run()
  } catch (err) {
    e.stop()
    throw err
  }
  const runner = e.run.bind(e) as ReactiveEffectRunner
  runner.effect = e
  return runner
}

/**
 * Stops the effect associated with the given runner.
 *
 * @param runner - Association with the effect to stop tracking.
 */
export function stop(runner: ReactiveEffectRunner): void {
  runner.effect.stop()
}

const resetTrackingStack: (ReactiveNode | undefined)[] = []

/**
 * Temporarily pauses tracking.
 */
export function pauseTracking(): void {
  resetTrackingStack.push(activeSub)
  setActiveSub()
}

/**
 * Re-enables effect tracking (if it was paused).
 */
export function enableTracking(): void {
  const isPaused = activeSub === undefined
  if (!isPaused) {
    // Add the current active effect to the trackResetStack so it can be
    // restored by calling resetTracking.
    resetTrackingStack.push(activeSub)
  } else {
    // Add a placeholder to the trackResetStack so we can it can be popped
    // to restore the previous active effect.
    resetTrackingStack.push(undefined)
    for (let i = resetTrackingStack.length - 1; i >= 0; i--) {
      if (resetTrackingStack[i] !== undefined) {
        setActiveSub(resetTrackingStack[i])
        break
      }
    }
  }
}

/**
 * Resets the previous global effect tracking state.
 */
export function resetTracking(): void {
  if (__DEV__ && resetTrackingStack.length === 0) {
    warn(
      `resetTracking() was called when there was no active tracking ` +
        `to reset.`,
    )
  }
  if (resetTrackingStack.length) {
    setActiveSub(resetTrackingStack.pop()!)
  } else {
    setActiveSub()
  }
}

export function cleanup(
  sub: ReactiveNode & {
    cleanups: (() => void)[] | undefined
    cleanupsLength: number
  },
): void {
  const l = sub.cleanupsLength
  if (l) {
    const cleanups = sub.cleanups!
    for (let i = 0; i < l; i++) {
      cleanups[i]()
    }
    sub.cleanupsLength = 0
  }
}

/**
 * Registers a cleanup function for the current active effect.
 * The cleanup function is called right before the next effect run, or when the
 * effect is stopped.
 *
 * Throws a warning if there is no current active effect. The warning can be
 * suppressed by passing `true` to the second argument.
 *
 * @param fn - the cleanup function to be registered
 * @param failSilently - if `true`, will not throw warning when called without
 * an active effect.
 */
export function onEffectCleanup(fn: () => void, failSilently = false): void {
  if (activeSub instanceof ReactiveEffect) {
    // Avoid exposing the cleanup array as `this` to the callback.
    const cleanup = () => fn()
    const cleanups = activeSub.cleanups
    if (cleanups !== undefined) {
      cleanups[activeSub.cleanupsLength++] = cleanup
    } else {
      activeSub.cleanups = [cleanup]
      activeSub.cleanupsLength = 1
    }
  } else if (__DEV__ && !failSilently) {
    warn(
      `onEffectCleanup() was called when there was no active effect` +
        ` to associate with.`,
    )
  }
}

function cleanupEffect(effect: ReactiveEffect) {
  // run cleanup without active effect
  const prevSub = setActiveSub()
  try {
    cleanup(effect)
  } finally {
    setActiveSub(prevSub)
  }
}
