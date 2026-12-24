import { EffectFlags, type EffectScope, ReactiveEffect } from '@vue/reactivity'
import {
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
  restoreCurrentInstance,
  setCurrentInstance,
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
import { invokeArrayFns } from '@vue/shared'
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

export class BaseRenderEffect extends ReactiveEffect {
  i: VaporComponentInstance | null
  // The context slot content is rendered in, which holds the slot's owner:
  // the effect updates under it too.
  ctx: RenderContext | null
  // Created lazily on first notify: most render effects are never
  // scheduled individually, so eagerly allocating the job closure at
  // creation time is pure overhead in list-mount hot paths. The constructor
  // still primes the field to keep every instance on one hidden class.
  job?: SchedulerJob
  // Creation order within the owning component.
  order: number

  constructor(fn?: () => void) {
    super(fn)
    const instance = currentInstance as VaporComponentInstance | null
    this.i = instance
    this.ctx = currentRenderContext.slotOwner && currentRenderContext
    this.job = undefined
    if (isInteropEnabled && instance && !instance.vapor) {
      adoptVdomOwnedEffect(this, instance)
    }
    this.order = instance ? instance.effectCount++ : 0

    // Allow self re-queue when render/hook logic mutates reactive state.
    // Safe in Vapor because updates are always async via queueJob(), and
    // isUpdating prevents duplicate bu/u hooks on re-entry.
    this.flags |= EffectFlags.ALLOW_RECURSE
  }

  notify(): void {
    if (!(this.flags & EffectFlags.PAUSED)) {
      queueJob(
        this.job || createEffectJob(this),
        this.i ? this.i.uid : undefined,
        false,
        this.order,
      )
    }
  }
}

export class RenderEffect extends BaseRenderEffect {
  updateJob?: SchedulerJob
  render: () => void

  constructor(render: () => void) {
    super()
    this.render = render
    const instance = currentInstance as VaporComponentInstance | null
    // an effect of the component's own template: its setup is past the
    // point where the server marks the boundary
    if (hasServerPrefetch && !this.ctx && instance && instance.sp) {
      ensureSetupBoundary(instance)
    }
    if (__DEV__ && !__TEST__ && !this.subs && !isVaporComponent(instance)) {
      warn('renderEffect called without active EffectScope or Vapor instance.')
    }

    if (__DEV__ && instance) {
      this.onTrack = instance.rtc
        ? e => invokeArrayFns(instance.rtc!, e)
        : void 0
      this.onTrigger = instance.rtg
        ? e => invokeArrayFns(instance.rtg!, e)
        : void 0
    }
  }

  fn(): void {
    const instance = this.i
    // Fast path for the initial synchronous run during setup in prod:
    // instance, scope, and renderContext are already active, no update hooks
    // can fire before mount, and dev warning/measure tracking is compiled out.
    if (
      !__DEV__ &&
      instance &&
      instance === currentInstance &&
      !instance.isMounted
    ) {
      this.render()
      return
    }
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
    const prev = setCurrentInstance(
      instance,
      this.subs ? (this.subs.sub as EffectScope) : undefined,
    )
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
        if (
          __FEATURE_SUSPENSE__ &&
          isSuspenseEnabled &&
          instance.suspense &&
          instance.suspense.pendingBranch
        ) {
          queueUpdatingRelease(instance)
        }
      } else {
        runRender(ctx, this.render)
      }
    } finally {
      restoreCurrentInstance(prev)
      if (__DEV__ && instance) {
        if (measuring) {
          measuringInstances.delete(instance)
          endMeasure(instance, `renderEffect`)
        }
        popWarningContext()
      }
    }
  }
}

function createEffectJob(effect: BaseRenderEffect): SchedulerJob {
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

// A pending boundary holds the update job back, or drops it with a discarded
// branch: the next update still calls beforeUpdate, as in vdom.
function queueUpdatingRelease(instance: VaporComponentInstance): void {
  queuePostFlushCb(() => (instance.vf &= ~VaporInstanceFlags.IS_UPDATING))
}

export function renderEffect(fn: () => void): void {
  if (inOnce) return fn()
  new RenderEffect(fn).run()
}

// Runs the callback as is: no update hooks, and the callback makes its
// instance current itself.
export function createRawRenderEffect(render: () => void): BaseRenderEffect {
  return new BaseRenderEffect(
    currentRenderContext.slotOwner ? renderInContext(render) : render,
  )
}

// Its own function, so an effect without a slot owner allocates no context.
function renderInContext(render: () => void): () => void {
  const instance = currentInstance
  const ctx = currentRenderContext
  return () => withRenderContext(ctx, render, instance)
}
