import {
  EffectFlags,
  type EffectScope,
  ReactiveEffect,
  setCurrentScope,
} from '@vue/reactivity'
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
import { invokeArrayFns } from '@vue/shared'
import { isSuspenseEnabled } from './suspense'
import { isInteropEnabled, isVdomInVaporEnabled } from './vdomInteropState'
import { adoptVdomOwnedEffect } from './vdomSlotOwner'
import type { DynamicFragment } from './fragment'

// dev only: instances with a measured render effect run in progress. Effects
// created by that run (v-if / v-for branches, slot content) run nested under
// the same mark and would clear it before the outer run ends.
const measuringInstances = /*@__PURE__*/ new Set<VaporComponentInstance>()

function runRender(ctx: RenderContext | null, render: () => void): void {
  ctx ? withRenderContext(ctx, render) : render()
}

// Active no-scope DynamicFragment currently rendering its branch.
// Single-effect element branches capture their sole RenderEffect onto
// `frag.branchEffect`; single-component branches claim ownership in
// createComponent (falling back to a lazy branch scope for KeepAlive / interop).
export let capturingBranch: DynamicFragment | undefined

export function setCapturingBranch(frag?: DynamicFragment): void {
  capturingBranch = frag
}

export class BaseRenderEffect extends ReactiveEffect {
  i: VaporComponentInstance | null
  // The context slot content is rendered in, which holds the slot's owner:
  // the effect updates under it too.
  ctx: RenderContext | null
  // Assigned by the scheduler when queued. Primed to keep one hidden class.
  order: number
  // Creation order within the owning component (scheduler subOrder).
  subOrder: number

  constructor(fn?: () => void) {
    super(fn)
    const instance = currentInstance as VaporComponentInstance | null
    this.i = instance
    this.ctx =
      currentRenderContext.slotOwner ||
      (__DEV__ && currentRenderContext.hmrSlot)
        ? currentRenderContext
        : null
    this.order = 0
    if (
      isInteropEnabled &&
      isVdomInVaporEnabled &&
      instance &&
      !instance.vapor
    ) {
      adoptVdomOwnedEffect(this, instance)
    }
    this.subOrder = instance ? instance.effectCount++ : 0

    // Allow self re-queue when render/hook logic mutates reactive state.
    // Safe in Vapor because updates are always async via queueJob(), and
    // isUpdating prevents duplicate bu/u hooks on re-entry.
    this.flags |= EffectFlags.ALLOW_RECURSE | SchedulerJobFlags.ALLOW_RECURSE
  }

  notify(): void {
    if (!(this.flags & EffectFlags.PAUSED)) {
      queueJob(this, this.i ? this.i.uid : undefined, false, this.subOrder)
    }
  }

  flush(): void {
    // The job may already be queued when its owning scope is paused.
    if (!(this.flags & EffectFlags.PAUSED) && this.dirty) {
      // A pending async root defers updates along its root chain.
      if (__FEATURE_SUSPENSE__ && isSuspenseEnabled) {
        const deferred = this.i && this.i.deferredRootUpdates
        if (deferred) {
          deferred.effects.push(this)
          return
        }
      }
      this.run()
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
    if (
      __DEV__ &&
      !__TEST__ &&
      !this.subs &&
      !capturingBranch &&
      !isVaporComponent(instance)
    ) {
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
    const prevInstance = currentInstance
    const prevScope = setCurrentScope(
      this.subs ? (this.subs.sub as EffectScope) : undefined,
    )
    simpleSetCurrentInstance(instance)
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
      setCurrentScope(prevScope)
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

export function renderEffect(fn: () => void): void {
  if (inOnce) return fn()
  const effect = new RenderEffect(fn)
  if (capturingBranch && !effect.subs) {
    capturingBranch.branchEffect = effect
    capturingBranch = undefined
  }
  effect.run()
}

// Runs the callback as is: no update hooks, and the callback makes its
// instance current itself.
export function createRawRenderEffect(render: () => void): BaseRenderEffect {
  return new BaseRenderEffect(
    currentRenderContext.slotOwner || (__DEV__ && currentRenderContext.hmrSlot)
      ? renderInContext(render)
      : render,
  )
}

// Its own function, so an effect without a slot owner allocates no context.
function renderInContext(render: () => void): () => void {
  const instance = currentInstance
  const ctx = currentRenderContext
  return () => withRenderContext(ctx, render, instance)
}
