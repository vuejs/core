import type { SuspenseBoundary } from './components/Suspense'
import type {
  VNode,
  VNodeNormalizedRef,
  VNodeNormalizedRefAtom,
  VNodeRef,
} from './vnode'
import {
  EMPTY_OBJ,
  NO,
  ShapeFlags,
  hasOwn,
  isArray,
  isFunction,
  isString,
  remove,
} from '@vue/shared'
import { isAsyncWrapper } from './apiAsyncComponent'
import { warn } from './warning'
import { isRef, toRaw } from '@vue/reactivity'
import { ErrorCodes, callWithErrorHandling } from './errorHandling'
import { type SchedulerJob, SchedulerJobFlags } from './scheduler'
import { queuePostRenderEffect } from './renderer'
import { type ComponentOptions, getComponentPublicInstance } from './component'
import { isTemplateRefKey, knownTemplateRefs } from './helpers/useTemplateRef'

// A normalized ref can be shared by cloned vnodes. Track jobs per mounted
// component or element so one clone cannot cancel another clone's ref.
const pendingSetRefMap = new WeakMap<
  object,
  Map<SchedulerJob, VNodeNormalizedRefAtom>
>()

function refTarget(vnode: VNode): object {
  // Suspense can replace its root element while a ref job is still pending.
  // Async wrappers forward their refs to the inner component.
  if (isAsyncWrapper(vnode) && vnode.component) {
    const inner = vnode.component.subTree
    if (inner.component && inner.ref) return refTarget(inner)
  }
  return vnode.component || vnode.suspense || (vnode.el as object)
}

function getPendingRefs(vnode: VNode) {
  const target = refTarget(vnode)
  let jobs = pendingSetRefMap.get(target)
  if (!jobs) pendingSetRefMap.set(target, (jobs = new Map()))
  return jobs
}
/**
 * Function for handling a template ref
 */
export function setRef(
  rawRef: VNodeNormalizedRef,
  oldRawRef: VNodeNormalizedRef | null,
  parentSuspense: SuspenseBoundary | null,
  vnode: VNode,
  isUnmount = false,
  mountingOwner?: VNodeNormalizedRefAtom['i'] | null,
  protectedJobs?: Set<SchedulerJob>,
): void {
  if (isAsyncWrapper(vnode) && isUnmount && vnode.component) {
    const inner = vnode.component.subTree
    if (inner && inner.component && inner.ref) {
      setRef(rawRef, null, parentSuspense, inner, true, mountingOwner)
      // The wrapper may remain mounted after its ref is removed. Do not let a
      // later ref update clear a ref that has since been assigned elsewhere.
      inner.ref = null
      return
    }
  }
  if (isAsyncWrapper(vnode) && !isUnmount) {
    // #4999 if an async component already resolved and cached by KeepAlive,
    // we need to set the ref to inner component
    if (
      vnode.shapeFlag & ShapeFlags.COMPONENT_KEPT_ALIVE &&
      (vnode.type as ComponentOptions).__asyncResolved &&
      vnode.component!.subTree.component
    ) {
      vnode.component!.subTree.ref = rawRef
      setRef(
        rawRef,
        oldRawRef,
        parentSuspense,
        vnode.component!.subTree,
        false,
        mountingOwner,
      )
    } else {
      // A resolved wrapper can skip rendering on a ref-only update. In that
      // case the inner vnode still owns the previous ref and its pending job.
      const inner = vnode.component && vnode.component.subTree
      if (
        inner &&
        inner.component &&
        inner.ref !== rawRef &&
        (!inner.ref ||
          isArray(inner.ref) ||
          isArray(rawRef) ||
          inner.ref.i !== rawRef.i ||
          inner.ref.r !== rawRef.r ||
          inner.ref.k !== rawRef.k ||
          inner.ref.f !== rawRef.f)
      ) {
        const previous = inner.ref
        inner.ref = rawRef
        setRef(rawRef, previous, parentSuspense, inner, false, mountingOwner)
      }
    }

    // otherwise, nothing needs to be done because the template ref
    // is forwarded to inner component
    return
  }

  // Match merged refs by identity across the whole collection. Positional
  // matching can invalidate a job just queued for a ref that moved.
  if (isArray(rawRef) || isArray(oldRawRef)) {
    const existingJobs = protectedJobs || new Set<SchedulerJob>()
    const pendingJobs = pendingSetRefMap.get(refTarget(vnode))
    if (!protectedJobs && pendingJobs) {
      pendingJobs.forEach((_, job) => existingJobs.add(job))
    }
    const next = isArray(rawRef) ? rawRef : [rawRef]
    const previous = oldRawRef
      ? isArray(oldRawRef)
        ? oldRawRef
        : [oldRawRef]
      : []
    const remaining = previous.slice()
    const matches = next.map(r => {
      const index = remaining.findIndex(
        old =>
          old === r ||
          (old.i === r.i && old.r === r.r && old.k === r.k && old.f === r.f),
      )
      return index < 0 ? null : remaining.splice(index, 1)[0]
    })
    for (const old of remaining) {
      setRef(
        old,
        null,
        parentSuspense,
        vnode,
        true,
        mountingOwner,
        existingJobs,
      )
    }
    next.forEach((r, i) =>
      setRef(
        r,
        matches[i],
        parentSuspense,
        vnode,
        isUnmount,
        mountingOwner,
        existingJobs,
      ),
    )
    return
  }

  if (oldRawRef && oldRawRef !== rawRef) {
    invalidatePendingSetRef(oldRawRef, vnode, protectedJobs)
  }

  const refValue =
    vnode.shapeFlag & ShapeFlags.STATEFUL_COMPONENT
      ? getComponentPublicInstance(vnode.component!)
      : vnode.el
  const value = isUnmount ? null : refValue

  const { i: owner, r: ref } = rawRef
  if (__DEV__ && !owner) {
    warn(
      `Missing ref owner context. ref cannot be used on hoisted vnodes. ` +
        `A vnode with ref must be created inside the render function.`,
    )
    return
  }
  const oldRef = oldRawRef && (oldRawRef as VNodeNormalizedRefAtom).r
  const refs = owner.refs === EMPTY_OBJ ? (owner.refs = {}) : owner.refs
  const setupState = owner.setupState
  const rawSetupState = toRaw(setupState)
  const canSetSetupRef =
    setupState === EMPTY_OBJ
      ? NO
      : (key: string) => {
          if (__DEV__) {
            if (hasOwn(rawSetupState, key) && !isRef(rawSetupState[key])) {
              warn(
                `Template ref "${key}" used on a non-ref value. ` +
                  `It will not work in the production build.`,
              )
            }

            if (knownTemplateRefs.has(rawSetupState[key] as any)) {
              return false
            }
          }

          // skip setting up ref if the key is from useTemplateRef
          if (isTemplateRefKey(refs, key)) {
            return false
          }

          return hasOwn(rawSetupState, key)
        }

  const canSetRef = (ref: VNodeRef, key?: string) => {
    if (__DEV__ && knownTemplateRefs.has(ref as any)) {
      return false
    }
    if (key && isTemplateRefKey(refs, key)) {
      return false
    }
    return true
  }

  // dynamic ref changed. unset old ref
  if (oldRef != null && oldRef !== ref) {
    invalidatePendingSetRef(
      oldRawRef as VNodeNormalizedRefAtom,
      vnode,
      protectedJobs,
    )
    if (isString(oldRef)) {
      refs[oldRef] = null
      if (canSetSetupRef(oldRef)) {
        setupState[oldRef] = null
      }
    } else if (isRef(oldRef)) {
      // this type assertion is valid since `oldRef` has already been asserted to be non-null
      const oldRawRefAtom = oldRawRef as VNodeNormalizedRefAtom
      if (canSetRef(oldRef, oldRawRefAtom.k)) {
        oldRef.value = null
      }
      if (oldRawRefAtom.k) refs[oldRawRefAtom.k] = null
    }
  }

  if (isFunction(ref)) {
    let pendingBoundary = parentSuspense
    while (
      pendingBoundary &&
      !pendingBoundary.pendingBranch &&
      !pendingBoundary.pendingEnterEffects
    ) {
      pendingBoundary = pendingBoundary.parent
    }
    // Children mounted during an update of the retained branch can have
    // the current pending ID. Walk up to the component that owns the branch.
    let branchOwner: typeof owner | null = mountingOwner || owner
    let retained = false
    // A resolved nested boundary can sit inside the retained branch of the
    // pending ancestor. Find the component that belongs to that ancestor.
    while (
      pendingBoundary &&
      branchOwner &&
      branchOwner.suspense !== pendingBoundary
    ) {
      branchOwner = branchOwner.parent
    }
    while (
      pendingBoundary &&
      branchOwner &&
      branchOwner.suspense === pendingBoundary
    ) {
      if (branchOwner.suspenseId !== pendingBoundary.pendingId) {
        retained = true
        break
      }
      branchOwner = branchOwner.parent
    }
    if (value && pendingBoundary && !retained) {
      // The pending branch is mounted off-tree. Publish its refs after the
      // previous branch has been unmounted and the new branch is revealed.
      invalidatePendingSetRef(rawRef, vnode, protectedJobs)
      const jobs = getPendingRefs(vnode)
      const job: SchedulerJob = () => {
        if (!jobs.has(job)) return
        jobs.delete(job)
        callWithErrorHandling(ref, owner, ErrorCodes.FUNCTION_REF, [
          value,
          refs,
        ])
      }
      job.id = -1
      job.flags = SchedulerJobFlags.FUNCTION_REF
      jobs.set(job, rawRef)
      if (pendingBoundary.pendingEnterEffects) {
        pendingBoundary.pendingEnterEffects.push(job)
      } else {
        queuePostRenderEffect(job, pendingBoundary)
      }
    } else {
      invalidatePendingSetRef(rawRef, vnode, protectedJobs)
      callWithErrorHandling(ref, owner, ErrorCodes.FUNCTION_REF, [value, refs])
    }
  } else {
    const _isString = isString(ref)
    const _isRef = isRef(ref)

    if (_isString || _isRef) {
      const doSet = () => {
        if (rawRef.f) {
          const existing = _isString
            ? canSetSetupRef(ref)
              ? setupState[ref]
              : refs[ref]
            : canSetRef(ref) || !rawRef.k
              ? ref.value
              : refs[rawRef.k]
          if (isUnmount) {
            isArray(existing) && remove(existing, refValue)
          } else {
            if (!isArray(existing)) {
              if (_isString) {
                refs[ref] = [refValue]
                if (canSetSetupRef(ref)) {
                  setupState[ref] = refs[ref]
                }
              } else {
                const newVal = [refValue]
                if (canSetRef(ref, rawRef.k)) {
                  ref.value = newVal
                }
                if (rawRef.k) refs[rawRef.k] = newVal
              }
            } else if (!existing.includes(refValue)) {
              existing.push(refValue)
            }
          }
        } else if (_isString) {
          refs[ref] = value
          if (canSetSetupRef(ref)) {
            setupState[ref] = value
          }
        } else if (_isRef) {
          if (canSetRef(ref, rawRef.k)) {
            ref.value = value
          }
          if (rawRef.k) refs[rawRef.k] = value
        } else if (__DEV__) {
          warn('Invalid template ref type:', ref, `(${typeof ref})`)
        }
      }
      if (value) {
        // #1789: for non-null values, set them after render
        // null values means this is unmount and it should not overwrite another
        // ref with the same key
        const jobs = getPendingRefs(vnode)
        // Ordinary refs coalesce assignments for the same atom. Function
        // refs can occur multiple times in a merged ref and must keep each call.
        for (const [previousJob, previousRef] of jobs) {
          if (previousRef === rawRef) {
            previousJob.flags! |= SchedulerJobFlags.DISPOSED
            jobs.delete(previousJob)
          }
        }
        const job: SchedulerJob = () => {
          if (!jobs.has(job)) return
          doSet()
          jobs.delete(job)
        }
        job.id = -1
        jobs.set(job, rawRef)
        queuePostRenderEffect(job, parentSuspense)
      } else {
        invalidatePendingSetRef(rawRef, vnode, protectedJobs)
        doSet()
      }
    } else if (__DEV__) {
      warn('Invalid template ref type:', ref, `(${typeof ref})`)
    }
  }
}

function invalidatePendingSetRef(
  rawRef: VNodeNormalizedRefAtom,
  vnode: VNode,
  protectedJobs?: Set<SchedulerJob>,
) {
  const jobs = pendingSetRefMap.get(refTarget(vnode))
  if (!jobs) return
  // An async wrapper can skip rendering while its ref is normalized again.
  // Cancel jobs for the same ref even when the atom has changed.
  for (const [job, pendingRef] of jobs) {
    if (protectedJobs && !protectedJobs.has(job)) continue
    if (
      pendingRef === rawRef ||
      (pendingRef.i === rawRef.i &&
        pendingRef.r === rawRef.r &&
        pendingRef.k === rawRef.k &&
        pendingRef.f === rawRef.f)
    ) {
      job.flags! |= SchedulerJobFlags.DISPOSED
      jobs.delete(job)
    }
  }
}
