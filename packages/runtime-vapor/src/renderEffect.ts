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

// Not a closure of the constructor: that would cost every effect a context.
function renderInContext(
  ctx: RenderContext,
  render: () => void,
  instance: VaporComponentInstance | null,
): () => void {
  return () => withRenderContext(ctx, render, instance)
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

  constructor(
    instance: VaporComponentInstance | null,
    ctx: RenderContext | null,
    fn?: () => void,
  ) {
    super(fn)
    // a vdom instance rendering vapor content owns the update job at order 0
    if (
      isInteropEnabled &&
      instance &&
      !instance.vapor &&
      !instance.effectCount
    ) {
      instance.effectCount = 1
    }
    this.order = instance ? instance.effectCount++ : 0
    this.i = instance
    this.ctx = ctx
    this.job = undefined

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

  constructor(render: () => void, noLifecycle = false) {
    const instance = currentInstance as VaporComponentInstance | null
    const ctx = currentRenderContext.slotOwner && currentRenderContext
    // without lifecycle the callback runs as is, and makes its instance
    // current itself
    super(
      instance,
      ctx,
      noLifecycle
        ? ctx
          ? renderInContext(ctx, render, instance)
          : render
        : undefined,
    )
    this.render = render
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

    // last, so the fields a vdom owner adds extend the shared shape
    if (isInteropEnabled && instance && !instance.vapor) {
      adoptVdomOwnedEffect(this, instance)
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

export function renderEffect(fn: () => void, noLifecycle = false): void {
  if (inOnce) return fn()

  const effect = new RenderEffect(fn, noLifecycle)
  effect.run()
}
