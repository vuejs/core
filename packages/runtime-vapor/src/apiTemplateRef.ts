import {
  type ReactiveEffect,
  type Ref,
  activeSub,
  getCurrentScope,
  isRef,
  onScopeDispose,
  setActiveSub,
} from '@vue/reactivity'
import {
  type VaporComponentInstance,
  getExposed,
  isVaporComponent,
} from './component'
import { getAsyncWrapperInner } from './apiDefineAsyncComponent'
import { isAsyncComponentEnabled } from './asyncComponentState'
import {
  ErrorCodes,
  type SchedulerJob,
  type SuspenseBoundary,
  callWithErrorHandling,
  createCanSetSetupRefChecker,
  currentInstance,
  isAsyncWrapper,
  isTemplateRefKey,
  knownTemplateRefs,
  popWarningContext,
  pushWarningContext,
  queuePostRenderEffect,
  restoreCurrentInstance,
  setCurrentInstance,
  warn,
} from '@vue/runtime-dom'
import {
  EMPTY_OBJ,
  NO,
  NOOP,
  isArray,
  isFunction,
  isString,
  remove,
} from '@vue/shared'
import { isTeleportEnabled, isTeleportFragment } from './teleport'
import {
  type DynamicFragment,
  type VaporFragment,
  isDynamicFragment,
  isFragment,
} from './fragment'
import { isInteropEnabled } from './vdomInteropState'
import { getScopeOwner } from './componentSlots'
import {
  type RefCleanupState,
  invalidatePendingRef,
  queuePendingSetRef,
  refCleanups,
  unsetRef,
} from './refCleanup'
import { renderEffect } from './renderEffect'
import { currentRenderContext, withRenderContext } from './renderContext'
import { findBlockBoundary } from './block'
import { getKeepAliveContext, isKeepAliveEnabled } from './keepAlive'

export type NodeRef =
  | string
  | Ref
  | ((
      ref: Node | Record<string, any> | null,
      refs: Record<string, any>,
    ) => void)
export type RefEl =
  | Element
  | VaporComponentInstance
  | DynamicFragment
  | VaporFragment

export type setRefFn = (
  el: RefEl,
  ref: NodeRef,
  refFor?: boolean,
  refKey?: string,
) => void

interface TemplateRefState {
  suspense: SuspenseBoundary | null
  oldRef?: NodeRef
  ref: NodeRef
  refFor?: boolean
  refKey?: string
  registeredFrag?: DynamicFragment
}

function getTemplateRefUpdateFragment(el: RefEl): DynamicFragment | undefined {
  if (isDynamicFragment(el)) return el
  if (isAsyncComponentEnabled && isVaporComponent(el) && isAsyncWrapper(el)) {
    return el.block as DynamicFragment
  }
}

/**
 * Async/dynamic component targets swap their inner block on update, so the ref
 * has to be re-applied after the fragment settles. Registration is idempotent
 * per (el, owner) pair: `getTemplateRefUpdateFragment` reads the async
 * wrapper's mutable `block`, so the resolved fragment is compared by identity
 * rather than with a "registered once" flag.
 */
function registerFragmentRefUpdate(
  el: RefEl,
  state: TemplateRefState | undefined,
  reapply: () => void,
): DynamicFragment | undefined {
  const frag = getTemplateRefUpdateFragment(el)
  const registeredFrag = state && state.registeredFrag
  if (frag && registeredFrag !== frag) {
    if (isDynamicFragment(el)) {
      let nestedFrag: DynamicFragment | undefined

      const onAsyncUpdate = () => {
        const inner = frag.nodes
        if (
          isVaporComponent(inner) &&
          inner.block === nestedFrag &&
          !inner.isDeactivated &&
          !inner.isUnmounted
        ) {
          reapply()
        }
      }

      const onUpdate = () => {
        // Replace the old subscription before invoking a function ref,
        // which may synchronously tear down this binding.
        nestedFrag = syncNestedAsyncRefUpdate(frag, nestedFrag, onAsyncUpdate)
        reapply()
      }

      ;(frag.u ||= []).push(onUpdate)

      // Register cleanup in the ref declaration's scope, not in a later
      // async update's scope.
      onScopeDispose(() => {
        remove(frag.u!, onUpdate)
        if (nestedFrag) {
          remove(nestedFrag.u!, onAsyncUpdate)
          nestedFrag = undefined
        }
        if (state) state.registeredFrag = undefined
      })

      // Initial ref application is handled by the caller.
      nestedFrag = syncNestedAsyncRefUpdate(frag, undefined, onAsyncUpdate)
    } else {
      const onUpdate = () => {
        // KeepAlive clears refs on deactivation but keeps this fragment update
        // callback alive. Skip re-applying refs for async/offscreen updates
        // until the component is activated again.
        if (isVaporComponent(el) && el.isDeactivated) return
        reapply()
      }
      ;(frag.u ||= []).push(onUpdate)
      // a shared setter's state outlives the declaring scope: the next
      // declaration of this ref registers again
      onScopeDispose(() => {
        remove(frag.u!, onUpdate)
        if (state) state.registeredFrag = undefined
      })
    }
    return frag
  }
  return registeredFrag
}

// A dynamic component can render a pending async wrapper, which settles its
// own fragment later without updating the outer one.
function syncNestedAsyncRefUpdate(
  frag: DynamicFragment,
  registeredFrag: DynamicFragment | undefined,
  onUpdate: () => void,
): DynamicFragment | undefined {
  const inner = frag.nodes
  const next =
    isAsyncComponentEnabled &&
    isVaporComponent(inner) &&
    isAsyncWrapper(inner) &&
    isDynamicFragment(inner.block)
      ? inner.block
      : undefined

  if (next !== registeredFrag) {
    if (registeredFrag) {
      remove(registeredFrag.u!, onUpdate)
    }
    if (next) {
      ;(next.u ||= []).push(onUpdate)
    }
  }

  return next
}

function ensureCleanup(el: RefEl): RefCleanupState {
  let cleanupRef = refCleanups.get(el)
  if (!cleanupRef) {
    refCleanups.set(el, (cleanupRef = { fn: NOOP }))
    onScopeDispose(() => {
      invalidatePendingRef(el)
      // as vdom: what unsetting reads is not a dependency of the effect that
      // removes the element, e.g. the render of a vdom parent
      const prevSub = setActiveSub()
      try {
        cleanupRef!.fn()
      } finally {
        setActiveSub(prevSub)
      }
      refCleanups.delete(el)
    })
  }
  return cleanupRef
}

export function createTemplateRefSetter(): setRefFn {
  const instance = getScopeOwner() as VaporComponentInstance
  const stateMap = new WeakMap<RefEl, TemplateRefState>()

  return (el, ref, refFor, refKey) => {
    let state = stateMap.get(el)
    if (!state) {
      stateMap.set(
        el,
        (state = { ref, suspense: currentRenderContext.suspense }),
      )
    }
    setTemplateRefWithState(instance, el, state, ref, refFor, refKey)
  }
}

function setTemplateRefWithState(
  instance: VaporComponentInstance,
  el: RefEl,
  state: TemplateRefState,
  ref: NodeRef,
  refFor?: boolean,
  refKey?: string,
): void {
  state.ref = ref
  state.refFor = refFor
  state.refKey = refKey

  // the effect binding the ref, when one does
  const effect = activeSub as ReactiveEffect | undefined
  state.registeredFrag = registerFragmentRefUpdate(el, state, () => {
    // as vdom, one call per update: an effect about to run again sets the ref
    // itself, e.g. after a function ref read what switched the component
    if (effect && effect.dirty) return
    setRef(
      instance,
      state.suspense,
      el,
      state.ref,
      state.oldRef,
      state.refFor,
      state.refKey,
    )
    state.oldRef = state.ref
  })

  setRef(instance, state.suspense, el, ref, state.oldRef, refFor, refKey)
  state.oldRef = ref
}

/**
 * Static refs never change value, so they need no old-ref tracking and no
 * per-element state - only the fragment re-apply hook shared with the
 * stateful path.
 */
export function setStaticTemplateRef(
  el: RefEl,
  ref: NodeRef,
  refFor?: boolean,
  refKey?: string,
): void {
  const instance = getScopeOwner() as VaporComponentInstance
  const suspense = currentRenderContext.suspense
  setRef(instance, suspense, el, ref, undefined, refFor, refKey)
  registerFragmentRefUpdate(el, undefined, () => {
    setRef(instance, suspense, el, ref, ref, refFor, refKey)
  })
}

export function setTemplateRefBinding(
  el: RefEl,
  getter: () => any,
  refFor?: boolean,
  refKey?: string,
): void {
  // A single binding site targets a single element, so its state lives in this
  // closure - no per-element map needed. The owner is captured here, during the
  // synchronous block render, where `getScopeOwner()` still resolves the
  // component that declared the ref rather than the one rendering it.
  const instance = getScopeOwner() as VaporComponentInstance
  let state: TemplateRefState | undefined
  renderEffect(() => {
    const ref = getter()
    if (!state) state = { ref, suspense: currentRenderContext.suspense }
    setTemplateRefWithState(instance, el, state, ref, refFor, refKey)
  })
}

/**
 * Function for handling a template ref
 */
function setRef(
  instance: VaporComponentInstance,
  suspense: SuspenseBoundary | null,
  el: RefEl,
  ref: NodeRef,
  oldRef?: NodeRef,
  refFor = false,
  refKey?: string,
): void {
  // Single no-op guard for every path into ref application, including the
  // fragment updated callbacks that can fire after teardown.
  if (!instance || instance.isUnmounted) return

  const setupState: any = __DEV__ ? instance.setupState || {} : null
  const refValue = getRefValue(el)

  // vdom interop
  if (isInteropEnabled) {
    const target =
      isFragment(el) && el.setRef
        ? el
        : refValue && isFragment(refValue) && refValue.setRef
          ? refValue
          : null
    if (target) {
      target.setRef!(instance, ref, refFor, refKey)
      return
    }
  }

  const refs =
    instance.refs === EMPTY_OBJ ? (instance.refs = {}) : instance.refs

  const canSetSetupRef = __DEV__
    ? createCanSetSetupRefChecker(setupState, refs)
    : NO

  const canSetRef = (ref: NodeRef, key?: string) => {
    if (__DEV__ && knownTemplateRefs.has(ref as any)) {
      return false
    }
    if (key && isTemplateRefKey(refs, key)) {
      return false
    }
    return true
  }

  // as vdom: what clearing reads is not a dependency of the effect setting
  // the ref
  const prevSub = setActiveSub()
  try {
    // dynamic ref changed. unset old ref
    if (oldRef != null && oldRef !== ref) {
      // as vdom: a function ref replaced by another ref is not called with null
      if (!isFunction(oldRef) || ref == null || isDynamicFragment(el)) {
        unsetRef(el)
      }
    } else if (oldRef != null && isDynamicFragment(el)) {
      // clear the old value only when the fragment resolves to a new one: a
      // first function call still waiting has no old value to clear
      const cleanup = refCleanups.get(el)
      if (
        !cleanup ||
        (cleanup.value !== undefined && cleanup.value !== refValue)
      ) {
        if (isFunction(oldRef)) {
          callWithErrorHandling(oldRef, instance, ErrorCodes.FUNCTION_REF, [
            null,
            refs,
          ])
        } else if (refFor) {
          // For dynamic ref-for branches, remove only this branch's previous value.
          unsetRef(el)
        }
      }
    }
  } finally {
    setActiveSub(prevSub)
  }

  // dynamic ref can become null / undefined and should only clear old ref
  if (ref == null) return

  if (isFunction(ref)) {
    const invokeRefSetter = (value?: Element | Record<string, any> | null) => {
      callWithErrorHandling(ref, instance, ErrorCodes.FUNCTION_REF, [
        value,
        refs,
      ])
    }

    const set = () => {
      invokeRefSetter(refValue)
      const cleanup = ensureCleanup(el)
      cleanup.fn = () => invokeRefSetter(null)
      cleanup.value = refValue
    }
    const existing = refCleanups.get(el)
    if (
      refValue != null &&
      (!existing || existing.value === undefined) &&
      !isRefTargetReady(el)
    ) {
      // as vdom: called once the target is inserted, the way the effect
      // binding it would have called it - tracked, in its scope
      const sub = activeSub
      const owner = currentInstance
      const scope = getCurrentScope()
      const ctx = currentRenderContext
      queuePendingSetRef(ensureCleanup(el), () => {
        if (__DEV__ && owner) pushWarningContext(owner)
        const prev = setCurrentInstance(owner, scope)
        const prevSub = setActiveSub(sub)
        try {
          withRenderContext(ctx, set)
        } finally {
          setActiveSub(prevSub)
          restoreCurrentInstance(prev)
          if (__DEV__ && owner) popWarningContext()
        }
      })
    } else {
      if (existing && existing.set) invalidatePendingRef(el)
      set()
    }
  } else {
    const _isString = isString(ref)
    const _isRef = isRef(ref)

    if (_isString || _isRef) {
      const getExisting = (): unknown =>
        _isString
          ? __DEV__ && canSetSetupRef(ref)
            ? setupState[ref]
            : refs[ref]
          : canSetRef(ref) || !refKey
            ? ref.value
            : refs[refKey]
      const doSet: SchedulerJob = () => {
        if (refFor) {
          // for unresolved async components, refValue is null.
          // skip adding null to the array — the ref will be re-set
          // when the async component resolves via DynamicFragment's updated hook.
          if (refValue == null) return

          let existing = getExisting()

          if (!isArray(existing)) {
            existing = [refValue]
            if (_isString) {
              refs[ref] = existing
              if (__DEV__ && canSetSetupRef(ref)) {
                setupState[ref] = refs[ref]
                // if setupState[ref] is a reactivity ref,
                // the existing will also become reactivity too
                // need to get the Proxy object by resetting
                existing = setupState[ref]
              }
            } else {
              if (canSetRef(ref, refKey)) ref.value = existing
              if (refKey) refs[refKey] = existing
            }
          } else if (!existing.includes(refValue)) {
            existing.push(refValue)
          }
        } else if (_isString) {
          refs[ref] = refValue
          if (__DEV__ && canSetSetupRef(ref)) {
            setupState[ref] = refValue
          }
        } else if (_isRef) {
          if (canSetRef(ref, refKey)) ref.value = refValue
          if (refKey) refs[refKey] = refValue
        } else if (__DEV__) {
          warn('Invalid template ref type:', ref, `(${typeof ref})`)
        }
      }
      const cleanup = ensureCleanup(el)
      cleanup.fn = () => {
        if (refFor) {
          // read the array now: this cleanup can run before its own pending
          // set, while the array still holds the value from an earlier set
          const existing = getExisting()
          if (isArray(existing)) {
            remove(existing, refValue)
          }
        } else if (_isString) {
          refs[ref] = null
          if (__DEV__ && canSetSetupRef(ref)) {
            setupState[ref] = null
          }
        } else if (_isRef) {
          if (canSetRef(ref, refKey)) ref.value = null
          if (refKey) refs[refKey] = null
        }
      }
      cleanup.value = refValue

      invalidatePendingRef(el)
      if (refValue != null) {
        const job: SchedulerJob = () => {
          doSet()
          if (cleanup.job === job) cleanup.job = undefined
        }
        cleanup.job = job
        queuePostRenderEffect(job, -1, suspense)
      } else {
        doSet()
      }
    } else if (__DEV__) {
      warn('Invalid template ref type:', ref, `(${typeof ref})`)
    }
  }
}

function isRefTargetReady(el: RefEl): boolean {
  if (el instanceof Node) return !!el.parentNode
  if (!isVaporComponent(el)) {
    return el.anchor
      ? !!el.anchor.parentNode
      : // a static slot outlet has no anchor: it is where its content is
        !isDynamicFragment(el) || isRefTargetReady(el.nodes as RefEl)
  }
  if (!el.isMounted) return !!el.asyncDepRegistered
  // A deactivated component waits for KeepAlive to move it back. The flag
  // alone cannot tell: it flips in a post-render job, after the move.
  const ctx =
    isKeepAliveEnabled && el.isDeactivated && getKeepAliveContext(el.parent)
  return !ctx || findBlockBoundary(el).parentNode !== ctx.getStorageContainer()
}

const getRefValue = (el: RefEl) => {
  if (isVaporComponent(el)) {
    if (isAsyncComponentEnabled && isAsyncWrapper(el)) {
      const inner = getAsyncWrapperInner(el)
      // unsettled: return null so the ref gets cleared
      if (inner === undefined) return null
      return getRefValue(inner as RefEl)
    }
    return getExposed(el)
  } else if (isTeleportEnabled && isTeleportFragment(el)) {
    // as vdom: the start placeholder in the main view, i.e. the teleport
    // vnode's `el` - not the fragment, which is an implementation detail
    return el.placeholder || null
  } else if (isDynamicFragment(el)) {
    if (isArray(el.nodes)) return null
    return getRefValue(el.nodes as RefEl)
  }
  return el
}
