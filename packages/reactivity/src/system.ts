// Ported from alien-signals. Diff against upstream main:
// https://github.com/stackblitz/alien-signals/compare/7e53655f40c3dd298168c278b3bf248a72f742d9...main
import type { ComputedRefImpl as Computed } from './computed.js'
import type { Dep } from './dep.js'
import type { ReactiveEffect as Effect } from './effect.js'
import type { EffectScope } from './effectScope.js'
import { warn } from './warning.js'

export interface ReactiveNode {
  deps?: Link
  depsTail?: Link
  subs?: Link
  subsTail?: Link
  flags: ReactiveFlags
  /**
   * @internal
   */
  version?: number
}

export interface Link {
  version: number
  dep: ReactiveNode | Computed | Effect | EffectScope
  sub: ReactiveNode | Computed | Effect | EffectScope
  prevSub: Link | undefined
  nextSub: Link | undefined
  prevDep: Link | undefined
  nextDep: Link | undefined
}

interface Stack<T> {
  value: T
  prev: Stack<T> | undefined
}

export const enum ReactiveFlags {
  None = 0,
  Mutable = 1 << 0,
  Watching = 1 << 1,
  RecursedCheck = 1 << 2,
  Recursed = 1 << 3,
  Dirty = 1 << 4,
  Pending = 1 << 5,
  // The last evaluation threw (directly or during a dirty check): the next
  // successful run counts as a change so readers that saw the error recover
  // even if the value equals the previous cached one.
  Failed = 1 << 6,
  // Hints that a computed may be on the stack of a dirty check. Only the stack
  // tells for sure, so a walk that throws can leave the hint behind.
  Checking = 1 << 9,
  // Set on active ReactiveEffects and on watched ComputedRefImpls (those with
  // at least one tracking subscriber). Unwatched computeds stay pull-only.
  Tracking = 1 << 11,
  // Always set on ComputedRefImpl to distinguish it from RefImpl and Dep.
  Computed = 1 << 12,
  // An unwatched computed may still hold a current version of this dep.
  Pulled = 1 << 13,
  // Set on a Dep that lives in a strong Map and deletes itself once its last
  // subscriber unlinks.
  Mapped = 1 << 14,
}

const notifyBuffer: (Effect | undefined)[] = []

export let batchDepth = 0
export let activeSub: ReactiveNode | undefined = undefined

let globalVersion = 0
export let mutationVersion = 0
let nextFlushStart = 0
let notifyBufferLength = 0

export function bumpMutationVersion(): void {
  ++mutationVersion
}

export function bumpVersion(dep: ReactiveNode): void {
  // One write invalidates every pull link until a reader tracks the leaf again.
  if (!(dep.flags & ReactiveFlags.Computed)) dep.flags &= ~ReactiveFlags.Pulled
  ++dep.version!
  ++mutationVersion
}

export function setActiveSub(sub?: ReactiveNode): ReactiveNode | undefined {
  const prev = activeSub
  activeSub = sub
  return prev
}

export function startBatch(): void {
  ++batchDepth
}

export function endBatch(): void {
  if (!--batchDepth && nextFlushStart < notifyBufferLength) {
    flush()
  }
}

export function link(dep: ReactiveNode, sub: ReactiveNode): void {
  const prevDep = sub.depsTail
  if (prevDep !== undefined && prevDep.dep === dep) {
    return
  }
  const nextDep = prevDep !== undefined ? prevDep.nextDep : sub.deps
  // Only the reuse of a tracked link stays inline: this is the hot path of
  // every re-run, and a pull link keeps the version of its dep instead.
  if (
    nextDep !== undefined &&
    nextDep.dep === dep &&
    sub.flags & ReactiveFlags.Tracking
  ) {
    nextDep.version = globalVersion
    sub.depsTail = nextDep
    return
  }
  linkNew(dep, sub, prevDep, nextDep)
}

function linkNew(
  dep: ReactiveNode,
  sub: ReactiveNode,
  prevDep: Link | undefined,
  nextDep: Link | undefined,
): void {
  if (
    (sub.flags &
      (ReactiveFlags.Computed |
        ReactiveFlags.Tracking |
        ReactiveFlags.Recursed)) ===
    ReactiveFlags.Computed
  ) {
    ;(sub as Computed).track(dep, prevDep, nextDep)
    return
  }
  const prevSub = dep.subsTail
  if (
    prevSub !== undefined &&
    prevSub.version === globalVersion &&
    prevSub.sub === sub
  ) {
    return
  }
  appendSub(dep, appendDep(dep, sub, prevDep, nextDep, globalVersion))
}

export function appendDep(
  dep: ReactiveNode,
  sub: ReactiveNode,
  prevDep: Link | undefined,
  nextDep: Link | undefined,
  version: number,
): Link {
  const link: Link = (sub.depsTail = {
    version,
    dep,
    sub,
    prevDep,
    nextDep,
    prevSub: undefined,
    nextSub: undefined,
  })
  if (nextDep !== undefined) nextDep.prevDep = link
  if (prevDep !== undefined) {
    prevDep.nextDep = link
  } else {
    sub.deps = link
  }
  return link
}

function appendSub(dep: ReactiveNode, link: Link): void {
  const prevSub = dep.subsTail
  link.prevSub = prevSub
  if (prevSub !== undefined) {
    prevSub.nextSub = link
  } else {
    dep.subs = link
  }
  dep.subsTail = link
}

export function subscribeComputed(node: ReactiveNode): void {
  const stack: ReactiveNode[] = [node]
  do {
    const sub = stack.pop()!
    if (sub.flags & ReactiveFlags.Tracking) {
      continue
    }
    sub.flags |= ReactiveFlags.Tracking
    if (sub.flags & ReactiveFlags.RecursedCheck) {
      // `sub` is mid-update: drop stale unattached trailing links before
      // attaching the active prefix (`deps..depsTail`) to `dep.subs`.
      sub.flags &= ~ReactiveFlags.Recursed
      trimDeps(sub)
    }
    for (let l = sub.deps; l !== undefined; l = l.nextDep) {
      let dep = l.dep
      if (dep.flags & ReactiveFlags.Mapped) {
        const { map, key } = dep as Dep
        dep = l.dep = map!.get(key) || (map!.set(key, dep as Dep), dep)
      }
      l.version = 0
      appendSub(dep, l)
      if (
        (dep.flags & (ReactiveFlags.Computed | ReactiveFlags.Tracking)) ===
        ReactiveFlags.Computed
      ) {
        stack.push(dep)
      }
    }
  } while (stack.length)
}

export function unlink(
  link: Link,
  sub: ReactiveNode = link.sub,
): Link | undefined {
  const prevDep = link.prevDep
  const nextDep = link.nextDep
  // once in old space, a removed link that still points into its lists would
  // keep younger links, and the effects behind them, alive across scavenges
  link.prevDep = link.nextDep = undefined
  if (nextDep !== undefined) {
    nextDep.prevDep = prevDep
  } else {
    sub.depsTail = prevDep
  }
  if (prevDep !== undefined) {
    prevDep.nextDep = nextDep
  } else {
    sub.deps = nextDep
  }
  removeSubscription(link)
  return nextDep
}

export function removeSubscription(link: Link): void {
  const dep = link.dep
  const nextSub = link.nextSub
  const prevSub = link.prevSub
  link.prevSub = link.nextSub = undefined
  if (nextSub !== undefined) {
    nextSub.prevSub = prevSub
  } else {
    dep.subsTail = prevSub
  }
  if (prevSub !== undefined) {
    prevSub.nextSub = nextSub
  } else if (
    (dep.subs = nextSub) === undefined &&
    dep.flags & (ReactiveFlags.Computed | ReactiveFlags.Mapped)
  ) {
    if (dep.flags & ReactiveFlags.Computed) {
      ;(dep as Computed).unwatch()
    } else if (!(dep.flags & ReactiveFlags.Pulled)) {
      ;(dep as Dep).map!.delete((dep as Dep).key)
    }
  }
}

export function propagate(link: Link): void {
  let next = link.nextSub
  let stack: Stack<Link | undefined> | undefined

  top: do {
    const sub = link.sub
    let flags = sub.flags

    if (flags & (ReactiveFlags.Mutable | ReactiveFlags.Watching)) {
      // Dirty without Pending means stale but not yet notified (see
      // markStale), so it still passes the notification on.
      if (
        !(
          flags &
          (ReactiveFlags.RecursedCheck |
            ReactiveFlags.Recursed |
            ReactiveFlags.Pending)
        )
      ) {
        sub.flags = flags | ReactiveFlags.Pending
      } else if (
        !(flags & (ReactiveFlags.RecursedCheck | ReactiveFlags.Recursed))
      ) {
        flags = ReactiveFlags.None
      } else if (!(flags & ReactiveFlags.RecursedCheck)) {
        sub.flags = (flags & ~ReactiveFlags.Recursed) | ReactiveFlags.Pending
      } else if (
        !(flags & (ReactiveFlags.Dirty | ReactiveFlags.Pending)) &&
        isValidLink(link, sub)
      ) {
        sub.flags = flags | ReactiveFlags.Recursed | ReactiveFlags.Pending
        // a computed that writes a dep in its own run is re-evaluated on its
        // next read, without notifying its readers. An untracked write (e.g.
        // an array push) leaves no active sub
        flags =
          sub === activeSub || activeSub === undefined
            ? ReactiveFlags.None
            : flags & ReactiveFlags.Mutable
      } else {
        flags = ReactiveFlags.None
      }

      if (flags & ReactiveFlags.Watching) {
        notifyBuffer[notifyBufferLength++] = sub as Effect
      }

      if (flags & ReactiveFlags.Mutable) {
        if (flags & ReactiveFlags.Pulled) {
          ++mutationVersion
        }
        const subSubs = sub.subs
        if (subSubs !== undefined) {
          link = subSubs
          if (subSubs.nextSub !== undefined) {
            stack = { value: next, prev: stack }
            next = link.nextSub
          }
          continue
        }
      }
    }

    if ((link = next!) !== undefined) {
      next = link.nextSub
      continue
    }

    while (stack !== undefined) {
      link = stack.value!
      stack = stack.prev
      if (link !== undefined) {
        next = link.nextSub
        continue top
      }
    }

    break
  } while (true)
}

export function startTracking(sub: ReactiveNode): ReactiveNode | undefined {
  ++globalVersion
  sub.depsTail = undefined
  sub.flags =
    (sub.flags &
      ~(
        ReactiveFlags.Recursed |
        ReactiveFlags.Dirty |
        ReactiveFlags.Pending |
        ReactiveFlags.Checking
      )) |
    ReactiveFlags.RecursedCheck
  return setActiveSub(sub)
}

export function endTracking(
  sub: ReactiveNode,
  prevSub: ReactiveNode | undefined,
): void {
  if (__DEV__ && activeSub !== sub) {
    warn(
      'Active effect was not restored correctly - ' +
        'this is likely a Vue internal bug.',
    )
  }
  activeSub = prevSub

  const depsTail = sub.depsTail
  let toRemove = depsTail !== undefined ? depsTail.nextDep : sub.deps
  if (toRemove !== undefined) {
    if (
      (sub.flags &
        (ReactiveFlags.Computed |
          ReactiveFlags.Tracking |
          ReactiveFlags.Recursed)) ===
      ReactiveFlags.Computed
    ) {
      // Pull links are in no subscriber list: dropping them is enough.
      trimDeps(sub)
    } else {
      do {
        unlink(toRemove, sub)
        // read anew: an unlink that leaves `sub` unwatched unlinks all of its deps
        toRemove = depsTail !== undefined ? depsTail.nextDep : sub.deps
      } while (toRemove !== undefined)
    }
  }
  if ((sub.flags &= ~ReactiveFlags.RecursedCheck) & ReactiveFlags.Recursed) {
    markRecursed(sub)
  }
}

function trimDeps(sub: ReactiveNode): void {
  const depsTail = sub.depsTail
  if (depsTail !== undefined) {
    if (depsTail.nextDep !== undefined) depsTail.nextDep = undefined
  } else if (sub.deps !== undefined) {
    sub.deps = undefined
  }
}

export function isQueued(effect: Effect): boolean {
  for (let i = 0; i < notifyBufferLength; i++) {
    if (notifyBuffer[i] === effect) {
      return true
    }
  }
  return false
}

export function flush(): void {
  // a throwing subscriber must not abort the batch: keep notifying the rest,
  // reset the queue, then rethrow the first error once the batch is drained.
  const start = nextFlushStart
  const end = (nextFlushStart = notifyBufferLength)
  let index = start
  let hasError = false
  let error: unknown
  while (index < end) {
    const effect = notifyBuffer[index]!
    notifyBuffer[index++] = undefined
    try {
      effect.notify()
    } catch (err) {
      if (!hasError) {
        hasError = true
        error = err
      }
    }
  }
  nextFlushStart = start
  notifyBufferLength = start
  if (hasError) {
    throw error
  }
}

export function checkDirty(link: Link, sub: ReactiveNode): boolean {
  try {
    return walkDirty(link, sub, -1)
  } catch (err) {
    markStale(sub)
    throw err
  }
}

export function checkPullDirty(root: Computed): boolean {
  if (
    root.globalVersion === mutationVersion ||
    root.flags & ReactiveFlags.RecursedCheck
  ) {
    return false
  }
  let link = root.deps
  while (link !== undefined) {
    if (link.dep.flags & ReactiveFlags.Computed) {
      return walkDirty(link, root, mutationVersion)
    }
    if ((link.dep as Dep).version !== link.version) return true
    link = link.nextDep
  }
  root.globalVersion = mutationVersion
  return false
}

function walkDirty(
  link: Link,
  sub: ReactiveNode,
  pullVersion: number,
): boolean {
  const root = sub
  const pull = pullVersion >= 0
  let stack: Stack<Link> | undefined
  let checkDepth = 0
  // the computeds from depth `staleFloor + 1` to `staleDepth` passed over one
  // that a shallower depth is still checking
  let staleDepth = 0
  let staleFloor = 0
  let rootStale = false

  try {
    top: do {
      const dep = link.dep
      const depFlags = dep.flags

      let dirty = false

      if (sub.flags & ReactiveFlags.Dirty) {
        dirty = true
      } else if (pull && !(depFlags & ReactiveFlags.Computed)) {
        dirty = (dep as Dep).version !== link.version
      } else if (
        !pull &&
        (depFlags & (ReactiveFlags.Mutable | ReactiveFlags.Dirty)) ===
          (ReactiveFlags.Mutable | ReactiveFlags.Dirty)
      ) {
        dirty = (dep as Computed).update()
        if (dirty) shallowPropagate(dep.subs, link)
      } else if (
        pull ||
        (depFlags & (ReactiveFlags.Mutable | ReactiveFlags.Pending)) ===
          (ReactiveFlags.Mutable | ReactiveFlags.Pending)
      ) {
        // A computed may lead back to itself. Treat it as unchanged during
        // this walk and revisit any nodes that depended on that assumption.
        const depth =
          dep === root
            ? 0
            : depFlags & ReactiveFlags.Checking
              ? checkingDepth(dep, stack, checkDepth)
              : -1
        if (depth >= 0) {
          if (depth < checkDepth) {
            staleFloor = staleDepth && staleFloor < depth ? staleFloor : depth
            staleDepth = checkDepth
          }
        } else if (pull && (dep as Computed).version !== link.version) {
          dirty = true
        } else if (pull && depFlags & ReactiveFlags.RecursedCheck) {
          rootStale = true
          staleFloor = 0
          staleDepth = checkDepth
        } else if (
          pull &&
          depFlags & (ReactiveFlags.Dirty | ReactiveFlags.Tracking)
        ) {
          dirty = (dep as Computed).isDirty() && (dep as Computed).update()
          if (dirty) shallowPropagate(dep.subs)
        } else if (
          !pull ||
          (dep.deps !== undefined &&
            (dep as Computed).globalVersion !== mutationVersion)
        ) {
          // Pull-only links never appear in the subscriber list, so we can't
          // use that list to rule out a cycle.
          if (
            pull ||
            link.nextSub !== undefined ||
            link.prevSub !== undefined
          ) {
            dep.flags = depFlags | ReactiveFlags.Checking
          }
          stack = { value: link, prev: stack }
          link = dep.deps!
          sub = dep
          ++checkDepth
          continue
        }
      }

      if (!dirty && link.nextDep !== undefined) {
        link = link.nextDep
        continue
      }

      while (checkDepth) {
        const stale = checkDepth === staleDepth
        if (stale && --staleDepth === staleFloor) {
          staleDepth = 0
        }
        --checkDepth
        link = stack!.value
        stack = stack!.prev
        if (dirty || (pull && sub.flags & ReactiveFlags.Dirty)) {
          if ((sub as Computed).update()) {
            shallowPropagate(sub.subs, link)
            dirty = true
            sub = link.sub
            continue
          }
        } else if (stale) {
          // unchanged only if the computed it passed over does not change, so
          // it re-evaluates on next read and, without Pending, still gets notified
          sub.flags =
            (sub.flags & ~(ReactiveFlags.Pending | ReactiveFlags.Checking)) |
            ReactiveFlags.Dirty
        } else {
          sub.flags &= ~(ReactiveFlags.Pending | ReactiveFlags.Checking)
          if (pull) {
            ;(sub as Computed).globalVersion = pullVersion
          }
        }
        sub = link.sub
        if (link.nextDep !== undefined) {
          link = link.nextDep
          continue top
        }
        dirty = false
      }

      if (pull && !dirty && !(sub.flags & ReactiveFlags.Dirty)) {
        if (rootStale) {
          sub.flags |= ReactiveFlags.Dirty
        } else {
          ;(sub as Computed).globalVersion = pullVersion
        }
        return false
      }
      // a sub unwatched during the walk is dirty, though its deps were unlinked
      // before the walk could reach them
      return (dirty || !!(sub.flags & ReactiveFlags.Dirty)) && !!sub.flags
    } while (true)
  } catch (err) {
    // Mark every computed on the active check chain as Failed so its next
    // successful evaluation still reports a change after an upstream recovery.
    if (link.sub.flags & ReactiveFlags.Computed) {
      link.sub.flags |= ReactiveFlags.Failed
    }
    while (stack !== undefined) {
      if (stack.value.sub.flags & ReactiveFlags.Computed) {
        stack.value.sub.flags |= ReactiveFlags.Failed
      }
      stack = stack.prev
    }
    throw err
  }
}

// the depth at which the walk is checking `dep`, -1 if it is not
function checkingDepth(
  dep: ReactiveNode,
  stack: Stack<Link> | undefined,
  depth: number,
): number {
  for (; stack !== undefined; stack = stack.prev, --depth) {
    if (stack.value.dep === dep) {
      return depth
    }
  }
  return -1
}

// A getter threw while checking `sub`, leaving the walk's nodes Pending, which
// later writes would take as already notified. Mark `sub` and every pending node
// below it stale instead: they re-evaluate on next read and still get notified.
function markStale(sub: ReactiveNode): void {
  const nodes = [sub]
  do {
    sub = nodes.pop()!
    sub.flags = (sub.flags & ~ReactiveFlags.Pending) | ReactiveFlags.Dirty
    for (let link = sub.deps; link !== undefined; link = link.nextDep) {
      if (link.dep.flags & ReactiveFlags.Pending) {
        nodes.push(link.dep)
      }
    }
  } while (nodes.length)
}

export function shallowPropagate(link: Link | undefined, current?: Link): void {
  // The current reader already knows the value changed. Skip the walk if it
  // is still the only subscriber after the update.
  if (link === undefined || (link === current && link.nextSub === undefined)) {
    return
  }
  do {
    const sub = link.sub
    const nextSub: Link | undefined = link.nextSub
    const subFlags = sub.flags
    if (
      (subFlags & (ReactiveFlags.Pending | ReactiveFlags.Dirty)) ===
      ReactiveFlags.Pending
    ) {
      sub.flags = subFlags | ReactiveFlags.Dirty
    }
    link = nextSub
  } while (link !== undefined)
}

function isValidLink(checkLink: Link, sub: ReactiveNode): boolean {
  let link = sub.depsTail
  while (link !== undefined) {
    if (link === checkLink) {
      return true
    }
    link = link.prevDep
  }
  return false
}

// A sub invalidated by its own run stays Pending | Recursed: it was not
// notified, and Recursed lets the next write through to it. The pending nodes
// below it would take that write as already notified, so mark them as well.
function markRecursed(sub: ReactiveNode): void {
  if (
    (sub.flags & (ReactiveFlags.Computed | ReactiveFlags.Tracking)) ===
    ReactiveFlags.Computed
  ) {
    sub.flags &= ~ReactiveFlags.Recursed
    ;(sub as Computed).unwatch()
    return
  }
  const nodes = [sub]
  do {
    sub = nodes.pop()!
    for (let link = sub.deps; link !== undefined; link = link.nextDep) {
      const dep = link.dep
      if (
        (dep.flags & (ReactiveFlags.Recursed | ReactiveFlags.Pending)) ===
        ReactiveFlags.Pending
      ) {
        dep.flags |= ReactiveFlags.Recursed
        nodes.push(dep)
      }
    }
  } while (nodes.length)
}
