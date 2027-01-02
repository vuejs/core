import { EffectFlags, runCleanups } from './effect'
import { type Link, type ReactiveNode, link, unlink } from './system'
import { warn } from './warning'

export let activeEffectScope: EffectScope | undefined

// Set on a child scope created inside a stopped parent scope so calling run()
// on it returns undefined silently instead of emitting a dev warning.
const SILENT_STOP = 1 << 15

export class EffectScope implements ReactiveNode {
  deps: Link | undefined = undefined
  depsTail: Link | undefined = undefined
  subs: Link | undefined = undefined
  subsTail: Link | undefined = undefined
  flags: number = 0

  /**
   * Allocated by the first cleanup registered.
   * @internal
   */
  cleanups: (() => void)[] | undefined = undefined
  /**
   * @internal
   */
  cleanupsLength = 0

  constructor(detached = false) {
    if (!detached && activeEffectScope) {
      if (activeEffectScope.flags & EffectFlags.STOP) {
        // The parent scope has already stopped, so this child must not become
        // a detached live scope.
        this.flags = __DEV__ ? EffectFlags.STOP | SILENT_STOP : EffectFlags.STOP
      } else {
        link(this, activeEffectScope)
      }
    }
  }

  /**
   * Never proxied so scopes stored in reactive state stay raw.
   * @internal
   */
  get __v_skip(): boolean {
    return true
  }

  get active(): boolean {
    return !(this.flags & EffectFlags.STOP)
  }

  pause(): void {
    if (!(this.flags & (EffectFlags.PAUSED | EffectFlags.STOP))) {
      this.flags |= EffectFlags.PAUSED
      for (let link = this.deps; link !== undefined; link = link.nextDep) {
        ;(link.dep as EffectScope).pause()
      }
    }
  }

  /**
   * Resumes the effect scope, including all child scopes and effects.
   */
  resume(): void {
    const flags = this.flags
    if (flags & EffectFlags.PAUSED) {
      this.flags = flags & ~EffectFlags.PAUSED
      // from a snapshot: a resumed effect may run and unlink any dep
      const deps: EffectScope[] = []
      for (let link = this.deps; link !== undefined; link = link.nextDep) {
        deps.push(link.dep as EffectScope)
      }
      for (let i = 0; i < deps.length; i++) {
        deps[i].resume()
      }
    }
  }

  run<T>(fn: () => T): T | undefined {
    if (!(this.flags & EffectFlags.STOP)) {
      const prevScope = activeEffectScope
      try {
        activeEffectScope = this
        return fn()
      } finally {
        activeEffectScope = prevScope
      }
    } else if (__DEV__ && !(this.flags & SILENT_STOP)) {
      warn(`cannot run an inactive effect scope.`)
    }
  }

  stop(): void {
    if (this.flags & EffectFlags.STOP) {
      return
    }
    this.flags = EffectFlags.STOP
    if (this.deps !== undefined || this.cleanupsLength) {
      // run the cleanups outside of any scope so neither an enclosing scope
      // nor this stopped scope collects what a cleanup creates
      const prevScope = activeEffectScope
      activeEffectScope = undefined
      try {
        this.reset()
      } finally {
        activeEffectScope = prevScope
      }
      // drop the cleanups: they never run again
      this.cleanups = undefined
    }
    const sub = this.subs
    if (sub !== undefined) {
      unlink(sub)
    }
  }

  /**
   * @internal
   */
  reset(): void {
    let dep = this.deps
    while (dep !== undefined) {
      const prev = dep.prevDep
      ;(dep.dep as EffectScope).stop()
      // stopping may unlink any other dep, so read on from the one before.
      // a node that had already stopped, or is stopping, stays linked
      const next: Link | undefined =
        prev !== undefined ? prev.nextDep : this.deps
      dep = next === dep ? dep.nextDep : next
    }
    const length = this.cleanupsLength
    if (length) {
      this.cleanupsLength = 0
      runCleanups(this.cleanups!, length)
    }
  }
}

/**
 * Creates an effect scope object which can capture the reactive effects (i.e.
 * computed and watchers) created within it so that these effects can be
 * disposed together. For detailed use cases of this API, please consult its
 * corresponding {@link https://github.com/vuejs/rfcs/blob/master/active-rfcs/0041-reactivity-effect-scope.md | RFC}.
 *
 * @param detached - Can be used to create a "detached" effect scope.
 * @see {@link https://vuejs.org/api/reactivity-advanced.html#effectscope}
 */
export function effectScope(detached?: boolean): EffectScope {
  return new EffectScope(detached)
}

/**
 * Returns the current active effect scope if there is one.
 *
 * @see {@link https://vuejs.org/api/reactivity-advanced.html#getcurrentscope}
 */
export function getCurrentScope(): EffectScope | undefined {
  return activeEffectScope
}

export function setCurrentScope(scope?: EffectScope): EffectScope | undefined {
  const prev = activeEffectScope
  activeEffectScope = scope
  return prev
}

/**
 * Registers a dispose callback on the current active effect scope. The
 * callback will be invoked when the associated effect scope is stopped.
 *
 * @param fn - The callback function to attach to the scope's cleanup.
 * @see {@link https://vuejs.org/api/reactivity-advanced.html#onscopedispose}
 */
export function onScopeDispose(fn: () => void, failSilently = false): void {
  if (activeEffectScope !== undefined) {
    if (activeEffectScope.active) {
      const cleanups = activeEffectScope.cleanups
      if (cleanups !== undefined) {
        cleanups[activeEffectScope.cleanupsLength++] = fn
      } else {
        // most scopes hold a single cleanup: a literal is sized for it, while
        // growing an empty array reserves 17 slots
        activeEffectScope.cleanups = [fn]
        activeEffectScope.cleanupsLength = 1
      }
    } else {
      // The scope has already been stopped and will not run its cleanups
      // again, e.g. a component's async setup resumed after it was unmounted.
      fn()
    }
  } else if (__DEV__ && !failSilently) {
    warn(
      `onScopeDispose() is called when there is no active effect scope` +
        ` to be associated with.`,
    )
  }
}
