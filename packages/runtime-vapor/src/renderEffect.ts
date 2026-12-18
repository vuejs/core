import {
  EffectFlags,
  type EffectScope,
  ReactiveEffect,
  getCurrentScope,
  onScopeDispose,
  setCurrentScope,
} from '@vue/reactivity'
import {
  type GenericComponentInstance,
  type SchedulerJob,
  SchedulerJobFlags,
  currentInstance,
  endMeasure,
  hasServerPrefetch,
  popWarningContext,
  pushWarningContext,
  queueJob,
  queuePostFlushCb,
  queuePostRenderEffect,
  simpleSetCurrentInstance,
  startMeasure,
  warn,
} from '@vue/runtime-dom'
import {
  type VaporComponentInstance,
  VaporInstanceFlags,
  ensureSetupBoundary,
  invokeComponentVNodeHook,
  isVaporComponent,
} from './component'
import {
  type RenderContext,
  currentRenderContext,
  withRenderContext,
} from './renderContext'
import { inOnce } from './once'
import { invokeArrayFns, remove } from '@vue/shared'
import { isSuspenseEnabled } from './suspense'
import { isInteropEnabled } from './vdomInteropState'
import { adoptVdomOwnedEffect } from './vdomSlotOwner'

// dev only: instances with a measured render effect run in progress. Effects
// created by that run (v-if / v-for branches, slot content) run nested under
// the same mark and would clear it before the outer run ends.
const measuringInstances = /*@__PURE__*/ new Set<VaporComponentInstance>()

function runRender(ctx: RenderContext | null, render: () => void): void {
  ctx ? withRenderContext(ctx, render) : render()
}

// Not a closure of the constructor: that would cost every effect a context.
function renderInContext(
  ctx: RenderContext,
  render: () => void,
  instance: VaporComponentInstance | null,
): () => void {
  return () => withRenderContext(ctx, render, instance)
}

export class RenderEffect extends ReactiveEffect {
  i: VaporComponentInstance | null
  // The context slot content is rendered in, which holds the slot's owner:
  // the effect updates under it too.
  ctx: RenderContext | null
  // Created lazily on first notify: most render effects are never
  // scheduled individually, so eagerly allocating the job closure at
  // creation time is pure overhead in list-mount hot paths. The constructor
  // still primes the field to keep every instance on one hidden class.
  job?: SchedulerJob
  updateJob?: SchedulerJob
  render: () => void
  // Creation order within the owning component.
  order: number

  constructor(render: () => void, noLifecycle = false) {
    const instance = currentInstance as VaporComponentInstance | null
    const ctx = currentRenderContext.slotOwner && currentRenderContext
    // without lifecycle the callback runs as is, and makes its instance
    // current itself
    super(
      noLifecycle
        ? ctx
          ? renderInContext(ctx, render, instance)
          : render
        : undefined,
    )
    this.render = render
    // a vdom instance rendering vapor content owns the update job at order 0
    const vdomOwner =
      isInteropEnabled && instance && !instance.vapor ? instance : null
    if (vdomOwner && !vdomOwner.effectCount) vdomOwner.effectCount = 1
    this.order = instance ? instance.effectCount++ : 0
    // an effect of the component's own template: its setup is past the
    // point where the server marks the boundary
    if (hasServerPrefetch && !ctx && instance && instance.sp) {
      ensureSetupBoundary(instance)
    }
    if (__DEV__ && !__TEST__ && !this.subs && !isVaporComponent(instance)) {
      warn('renderEffect called without active EffectScope or Vapor instance.')
    }

    if (__DEV__ && instance && !noLifecycle) {
      this.onTrack = instance.rtc
        ? e => invokeArrayFns(instance.rtc!, e)
        : void 0
      this.onTrigger = instance.rtg
        ? e => invokeArrayFns(instance.rtg!, e)
        : void 0
    }

    this.i = instance
    this.ctx = ctx
    this.job = undefined

    // Allow self re-queue when render/hook logic mutates reactive state.
    // Safe in Vapor because updates are always async via queueJob(), and
    // isUpdating prevents duplicate bu/u hooks on re-entry.
    this.flags |= EffectFlags.ALLOW_RECURSE

    // last, so the fields a vdom owner adds extend the shared shape
    if (vdomOwner) adoptVdomOwnedEffect(this, vdomOwner)
  }

  fn(): void {
    const instance = this.i
    const scope = this.subs
      ? (this.subs.sub as EffectScope)
      : instance
        ? instance.scope
        : undefined
    // renderEffect is always called after user has registered all hooks
    const hasUpdateHooks =
      instance &&
      (instance.bu ||
        instance.u ||
        instance.vf & VaporInstanceFlags.HAS_VNODE_HOOKS)
    let measuring = false
    if (__DEV__ && instance) {
      pushWarningContext(instance)
      if (!measuringInstances.has(instance)) {
        measuringInstances.add(instance)
        measuring = true
        startMeasure(instance, `renderEffect`)
      }
    }
    const ctx = this.ctx
    // Rows normally mount under their owner already. Keep the previous
    // scope and instance in locals instead of allocating a pair per run.
    const prevInstance = currentInstance
    const prevScope = getCurrentScope()
    if (
      !__DEV__ &&
      scope === prevScope &&
      instance === prevInstance &&
      !hasUpdateHooks
    ) {
      runRender(ctx, this.render)
      return
    }
    if (scope !== prevScope) setCurrentScope(scope)
    if (instance !== prevInstance) simpleSetCurrentInstance(instance)
    try {
      if (
        hasUpdateHooks &&
        instance.isMounted &&
        !(instance.vf & VaporInstanceFlags.IS_UPDATING)
      ) {
        // avoid recurse update until updateJob flushed
        instance.vf |= VaporInstanceFlags.IS_UPDATING
        try {
          instance.bu && invokeArrayFns(instance.bu)
          instance.vf & VaporInstanceFlags.HAS_VNODE_HOOKS &&
            invokeComponentVNodeHook(instance, 'onVnodeBeforeUpdate')
          runRender(ctx, this.render)
        } catch (err) {
          instance.vf &= ~VaporInstanceFlags.IS_UPDATING
          throw err
        }
        queuePostRenderEffect(
          (this.updateJob ||= createUpdateJob(instance)),
          undefined,
          instance.suspense,
        )
      } else {
        runRender(ctx, this.render)
      }
    } finally {
      if (getCurrentScope() !== prevScope) setCurrentScope(prevScope)
      if (currentInstance !== prevInstance)
        simpleSetCurrentInstance(prevInstance)
      if (__DEV__ && instance) {
        if (measuring) {
          measuringInstances.delete(instance)
          endMeasure(instance, `renderEffect`)
        }
        popWarningContext()
      }
    }
  }

  notify(): void {
    const flags = this.flags
    if (!(flags & EffectFlags.PAUSED)) {
      queueJob(
        this.job || createEffectJob(this),
        this.i ? this.i.uid : undefined,
        false,
        this.order,
      )
    }
  }
}

// Registered on demand by owner-synced selects so apps without them
// tree-shake select sync completely.
let onSelectEffect: ((instance: VaporComponentInstance) => void) | undefined

function createEffectJob(effect: RenderEffect): SchedulerJob {
  const job: SchedulerJob = () => {
    // The job may already be queued when its owning scope is paused.
    if (!(effect.flags & EffectFlags.PAUSED) && effect.dirty) {
      // A pending async root defers updates along its root chain.
      if (__FEATURE_SUSPENSE__ && isSuspenseEnabled) {
        const deferred = effect.i && effect.i.deferredRootUpdates
        if (deferred) {
          deferred.effects.push(job)
          return
        }
      }
      // Input effects also update the owner's options through child props,
      // without invoking its public lifecycle hooks. In the normal post-flush
      // queue, apply selection before public hooks, including pending ones.
      if (
        onSelectEffect &&
        effect.i &&
        effect.i.vf & VaporInstanceFlags.HAS_SELECT_UPDATES
      ) {
        onSelectEffect(effect.i)
      }
      effect.run()
    }
  }
  if (effect.i) job.i = effect.i
  job.flags! |= SchedulerJobFlags.ALLOW_RECURSE
  return (effect.job = job)
}

// Keep the closure out of fn() so runs without hooks need no closure context.
function createUpdateJob(instance: VaporComponentInstance): SchedulerJob {
  return () => {
    instance.vf &= ~VaporInstanceFlags.IS_UPDATING
    instance.u && invokeArrayFns(instance.u)
    instance.vf & VaporInstanceFlags.HAS_VNODE_HOOKS &&
      invokeComponentVNodeHook(instance, 'onVnodeUpdated')
  }
}

export function renderEffect(fn: () => void, noLifecycle = false): void {
  if (inOnce) return fn()

  const effect = new RenderEffect(fn, noLifecycle)
  effect.run()
}

type SelectElement = Element & {
  $selectUpdate?: (SchedulerJob & (() => void)) | undefined
  $selectSync?: (() => void) | undefined
}

// The list's first render precedes registration, so the binding itself
// applies the initial value.
export function queueSelectUpdate(el: SelectElement): void {
  const update = el.$selectUpdate
  if (update) {
    // The local job takes precedence over the pending owner update.
    cancelSelectSync(el)
    queueSelectJob(update, update.i!)
  }
}

function queueSelectJob(
  job: SchedulerJob & { pendingId?: number },
  owner: GenericComponentInstance,
): void {
  // A slot or a retained active branch can update while another branch waits.
  const suspense = __FEATURE_SUSPENSE__ && isSuspenseEnabled && owner.suspense
  if (
    suspense &&
    suspense.pendingBranch &&
    owner.suspenseId === suspense.pendingId
  ) {
    // Suspense buffers callbacks without the scheduler's usual deduplication.
    if (job.pendingId === suspense.pendingId) return
    job.pendingId = suspense.pendingId
    queuePostRenderEffect(job, -2, suspense)
  } else {
    // Before template refs (-1) and updated hooks.
    queuePostFlushCb(job, -2)
  }
}

export function registerLocalSelectUpdate(
  el: SelectElement,
  update: (() => void) & SchedulerJob,
): void {
  update.i = currentInstance as VaporComponentInstance
  el.$selectUpdate = update
  onScopeDispose(() => {
    update.flags! |= SchedulerJobFlags.DISPOSED
    cancelSelectSync(el)
    el.$selectUpdate = undefined
  })
}

// A change handler can restore the old value without triggering the model
// effect. Include this select in the next owner update, even for input effects.
export function requestSelectSync(el: SelectElement): void {
  const update = el.$selectUpdate
  if (!update || el.$selectSync || update.flags! & SchedulerJobFlags.QUEUED) {
    return
  }
  const owner = update.i as VaporComponentInstance
  if (isInteropEnabled && !owner.vapor) {
    // VDOM hosts run their own update hooks. Keep the local job ahead of refs.
    const hooks = owner.bu || (owner.bu = [])
    hooks.push((el.$selectSync = () => queueSelectJob(update, owner)))
  } else if (owner.vf & VaporInstanceFlags.IS_UPDATING) {
    // A change during beforeUpdate missed the owner's initial queue.
    queueSelectJob(update, owner)
  } else {
    el.$selectSync = update
    addSelectUpdate(owner, update)
  }
}

export function cancelSelectSync(el: SelectElement): void {
  const sync = el.$selectSync
  if (!sync) return
  const owner = el.$selectUpdate!.i as VaporComponentInstance
  if (isInteropEnabled && !owner.vapor) {
    remove(owner.bu!, sync)
    if (!owner.bu!.length) owner.bu = null
  } else {
    deleteSelectUpdate(owner, sync)
  }
  el.$selectSync = undefined
}

type SelectUpdateSet = Set<() => void> & { job?: SchedulerJob }

// Kept off VaporComponentInstance so select sync does not transition instance
// hidden classes, and cleared once empty so the hot path short-circuits.
const selectUpdatesMap = /*@__PURE__*/ new WeakMap<
  VaporComponentInstance,
  SelectUpdateSet
>()

function addSelectUpdate(
  instance: VaporComponentInstance,
  update: () => void,
): void {
  onSelectEffect = queueSelectUpdates
  let updates = selectUpdatesMap.get(instance)
  if (!updates) {
    selectUpdatesMap.set(instance, (updates = new Set()))
    instance.vf |= VaporInstanceFlags.HAS_SELECT_UPDATES
  }
  updates.add(update)
}

function deleteSelectUpdate(
  instance: VaporComponentInstance,
  update: () => void,
): void {
  const updates = selectUpdatesMap.get(instance)
  if (updates && updates.delete(update) && !updates.size) {
    selectUpdatesMap.delete(instance)
    instance.vf &= ~VaporInstanceFlags.HAS_SELECT_UPDATES
  }
}

export function registerSelectUpdate(
  update: (() => void) & SchedulerJob,
  fromModel?: boolean,
): void {
  const instance = currentInstance as VaporComponentInstance
  if (isInteropEnabled && !instance.vapor) {
    // VDOM queues a copy of its updated hooks, which can outlive the select.
    let active = true
    const hook = () => {
      if (active) update()
    }
    const hooks = instance.u || (instance.u = [])
    hooks.unshift(hook)
    onScopeDispose(() => {
      active = false
      remove(hooks, hook)
    })
    if (!fromModel && instance.isMounted) queueSelectJob(hook, instance)
  } else {
    addSelectUpdate(instance, update)
    onScopeDispose(() => deleteSelectUpdate(instance, update))
    // A value first bound during an update missed the owner's initial queue.
    if (!fromModel && instance.isMounted) queueSelectUpdates(instance)
  }
}

function queueSelectUpdates(instance: VaporComponentInstance): void {
  const updates = selectUpdatesMap.get(instance)!
  queueSelectJob(
    updates.job ||
      (updates.job = () => {
        for (const update of updates) update()
      }),
    instance,
  )
}
