import {
  EMPTY_ARR,
  EMPTY_OBJ,
  NO,
  PropFlags,
  camelize,
  extend,
  hasChanged,
  hasOwn,
  isFunction,
  isModelListener,
  isObject,
  isOn,
  isPlainObject,
  isReservedProp,
  isString,
  normalizeClass,
  normalizeStyle,
} from '@vue/shared'
import {
  type VaporComponent,
  type VaporComponentInstance,
  VaporInstanceFlags,
} from './component'
import type { SlotSourceCell } from './componentSlots'
import {
  type GenericComponentInstance,
  type NormalizedPropsOptions,
  baseNormalizePropsOptions,
  currentInstance,
  isAsyncWrapper,
  isEmitListener,
  popWarningContext,
  pushWarningContext,
  resolvePropValue,
  restoreCurrentInstance,
  setCurrentInstance,
  validateProps,
  warn,
} from '@vue/runtime-dom'
import {
  Dep,
  EffectFlags,
  ReactiveFlags,
  activeSub,
  endBatch,
  getCurrentScope,
  setActiveSub,
  setCurrentScope,
  startBatch,
  trackDep,
  triggerDep,
} from '@vue/reactivity'
import { normalizeEmitsOptions } from './componentEmits'
import { BaseRenderEffect } from './renderEffect'
import { currentRenderContext, withRenderContext } from './renderContext'
import { interopKey, isInteropEnabled } from './vdomInteropState'
import { isKeepAliveEnabled } from './keepAlive'
import { isAsyncComponentEnabled } from './asyncComponentState'
import {
  collectSlotSourcesImpl,
  commitSlotSourcesImpl,
  isDynamicSlotsEnabled,
} from './slotState'

export type RawProps = (
  | Record<string, unknown>
  | (() => Record<string, unknown>)
) & {
  // evaluated by vdom, which patches the values in later
  [interopKey]?: boolean
}

export type DynamicPropsSource =
  | (() => Record<string, unknown>)
  | Record<string, unknown>

export function readSource<T>(source: T | (() => T)): T {
  return isFunction(source) ? (source as () => T)() : source
}

// class and style are delivered normalized, as mergeProps would
function normalizePropValue(
  key: string,
  value: unknown,
  prevValue?: unknown,
): unknown {
  if (key === 'class') {
    return value && !isString(value) ? normalizeClass(value) : value
  }
  // wrapped so a lone (possibly reactive) style object is copied too; the
  // copy is a new object, so an equal style is the one already delivered
  return key === 'style' && isObject(value)
    ? stabilizeDynamicSourceValue(prevValue, normalizeStyle([value]))
    : value
}

export function stabilizeDynamicSourceValue<T>(
  oldValue: T | undefined,
  value: T,
): T {
  if (!isPlainObject(oldValue) || !isPlainObject(value)) {
    return value
  }

  // Dynamic sources often allocate a fresh object even when the resolved
  // props/attrs are unchanged. Keep the previous identity in that case so
  // computed consumers do not trigger child updates for equivalent values.
  const oldKeys = Object.keys(oldValue)
  const newKeys = Object.keys(value)
  if (oldKeys.length !== newKeys.length) {
    return value
  }

  for (const key of newKeys) {
    if (
      !hasOwn(oldValue, key) ||
      hasChanged((oldValue as any)[key], (value as any)[key])
    ) {
      return value
    }
  }

  return oldValue
}

/**
 * What the props and attrs proxies of an instance wrap. Not the instance
 * itself: a proxy checks every enumeration against all the own keys of its
 * target.
 */
export interface PropsProxyTarget {
  i: VaporComponentInstance
}

export type PropsProxyHandlers = [
  props: ProxyHandler<PropsProxyTarget> | null,
  attrs: ProxyHandler<PropsProxyTarget>,
]

const createReadonlyProxyHandlers = (
  get: (target: PropsProxyTarget, key: string | symbol) => any,
  has: (target: PropsProxyTarget, key: string | symbol) => boolean,
  ownKeys: (target: PropsProxyTarget) => ArrayLike<string | symbol>,
): ProxyHandler<PropsProxyTarget> => ({
  get,
  has,
  ownKeys,
  getOwnPropertyDescriptor(target, key) {
    if (has(target, key)) {
      return {
        configurable: true,
        enumerable: true,
        get: () => get(target, key),
      }
    }
  },
})

export function getPropsProxyHandlers(
  comp: VaporComponent,
): PropsProxyHandlers {
  if (comp.__propsHandlers) {
    return comp.__propsHandlers
  }
  const propsOptions = normalizePropsOptions(comp)[0]
  const propKeys = propsOptions ? Object.keys(propsOptions) : EMPTY_ARR
  const isProp = (
    propsOptions
      ? (key: string | symbol) => isString(key) && hasOwn(propsOptions, key)
      : NO
  ) as (key: string | symbol) => key is string
  // `propsValues` holds the attrs and the props, no other key (updateProps)
  const isAttr = (key: string | symbol): key is string =>
    isString(key) && !isProp(key)

  const getProp = (target: PropsProxyTarget, key: string | symbol) => {
    // Keep direct props watchers shallow, as in VDOM.
    if (key === ReactiveFlags.IS_REACTIVE || key === ReactiveFlags.IS_SHALLOW)
      return true
    if (isProp(key)) {
      const instance = target.i
      trackPropsValue(instance, key)
      return hasOwn(instance.propsValues, key)
        ? instance.propsValues[key]
        : undefined
    }
    // fall back to Object.prototype so `props.hasOwnProperty()` works like vdom
    return (Object.prototype as any)[key]
  }

  const propsHandlers = propsOptions
    ? createReadonlyProxyHandlers(
        getProp,
        (_, key) => isProp(key),
        () => propKeys,
      )
    : null

  if (__DEV__ && propsOptions) {
    Object.assign(propsHandlers!, {
      set: propsSetDevTrap,
      deleteProperty: propsDeleteDevTrap,
    })
  }

  const getAttr = (target: PropsProxyTarget, key: string | symbol) => {
    if (isAttr(key)) {
      const instance = target.i
      const has = hasOwn(instance.propsValues, key)
      if (has || instance.vf & VaporInstanceFlags.HAS_DYNAMIC_KEYS) {
        trackPropsValue(instance, key)
      }
      if (has) return instance.propsValues[key]
    }
    // fall back to Object.prototype so `attrs.hasOwnProperty()` works like vdom
    return (Object.prototype as any)[key]
  }
  const hasAttr = (target: PropsProxyTarget, key: string | symbol) => {
    if (!isAttr(key)) return false
    const instance = target.i
    const has = hasOwn(instance.propsValues, key)
    if (has || instance.vf & VaporInstanceFlags.HAS_DYNAMIC_KEYS) {
      trackPropsValue(instance, key)
    }
    return has
  }
  const attrsHandlers = createReadonlyProxyHandlers(
    getAttr,
    hasAttr,
    target => {
      const instance = target.i
      trackPropsValue(instance, ATTR_KEYS)
      const keys = Object.keys(instance.propsValues)
      return propsOptions ? keys.filter(isAttr) : keys
    },
  )

  if (__DEV__) {
    Object.assign(attrsHandlers, {
      set: propsSetDevTrap,
      deleteProperty: propsDeleteDevTrap,
    })
  }

  return (comp.__propsHandlers = [propsHandlers, attrsHandlers])
}

// The attrs to fall through as a plain object: through the proxy every key costs
// a trap or two, and a dep. Only declared props sit next to them in
// `propsValues`, and the update listener of one never falls through.
export function readFallthroughAttrs(
  instance: VaporComponentInstance,
): Record<string, any> {
  trackPropsValue(instance, ATTRS)
  const propsOptions = normalizePropsOptions(instance.type)[0]
  const values = instance.propsValues
  let attrs: Record<string, any> | undefined
  for (const key in values) {
    if (!propsOptions || !hasOwn(propsOptions, key)) {
      if (!attrs) attrs = Object.create(null) as Record<string, any>
      if (
        !propsOptions ||
        !isModelListener(key) ||
        !(key.slice(9) in propsOptions)
      ) {
        attrs[key] = values[key]
      }
    }
  }
  return attrs || EMPTY_OBJ
}

export function normalizePropsOptions(
  comp: VaporComponent,
): NormalizedPropsOptions {
  const cached = comp.__propsOptions
  if (cached) return cached

  const raw = comp.props
  if (!raw) return EMPTY_ARR as []

  const normalized: NormalizedPropsOptions[0] = {}
  const needCastKeys: NormalizedPropsOptions[1] = []
  baseNormalizePropsOptions(raw, normalized, needCastKeys)

  return (comp.__propsOptions = [normalized, needCastKeys])
}

function resolveDefault(
  factory: (props: Record<string, any>) => unknown,
  instance: VaporComponentInstance,
) {
  const prev = setCurrentInstance(instance)
  try {
    return factory.call(null, instance.props)
  } finally {
    restoreCurrentInstance(prev)
  }
}

// What a component has to fall through: nothing, attrs whose keys and values
// are known at creation, or any other.
export const enum FallthroughKind {
  NONE,
  STATIC,
  DYNAMIC,
}

function propsSetDevTrap(_: any, key: string | symbol) {
  warn(
    `Attempt to mutate prop ${JSON.stringify(key)} failed. Props are readonly.`,
  )
  return true
}

function propsDeleteDevTrap(_: any, key: string | symbol) {
  warn(
    `Attempt to delete prop ${JSON.stringify(key)} failed. Props are readonly.`,
  )
  return true
}

const RAW_VALUES_KEY: unique symbol = Symbol(__DEV__ ? 'Raw values' : '')
// set by the first reader, so a build without one drops the notification
let isRawValuesTracked = false
const ATTR_KEYS: unique symbol = Symbol(__DEV__ ? 'Attr keys' : '')
const ATTRS: unique symbol = Symbol(__DEV__ ? 'Attrs' : '')

// `rawValues` before the first delivery
export const INITIAL_RAW_VALUES: Record<string, any> = {}

// Null-prototype constructor: fast in-object properties in V8 without
// Object.prototype lookups or dictionary-mode overhead of Object.create(null).
const PropsDeps = /*@__PURE__*/ (() => {
  function PropsDeps() {}
  PropsDeps.prototype = Object.create(null)
  return PropsDeps as unknown as new () => Record<string | symbol, Dep>
})()

// One dep per key, on the instance rather than in `targetMap`, created for
// a subscriber only. Fixed-key instances use a null-prototype record with
// unlinked Deps (no Map allocation or unmount deletes); dynamic-key and
// rebindable instances keep a Map with self-cleaning Deps.
function trackPropsValue(
  instance: VaporComponentInstance,
  key: string | symbol,
): void {
  if (
    !(instance.vf & VaporInstanceFlags.HAS_DYNAMIC_PROPS) ||
    activeSub === undefined
  )
    return
  let dep: Dep | undefined
  if (instance.vf & VaporInstanceFlags.HAS_DYNAMIC_KEYS) {
    const deps =
      (instance.propsDeps as Map<string | symbol, Dep>) ||
      (instance.propsDeps = new Map())
    dep = deps.get(key)
    if (!dep) deps.set(key, (dep = new Dep(deps, key)))
  } else {
    const deps =
      (instance.propsDeps as Record<string | symbol, Dep>) ||
      (instance.propsDeps = new PropsDeps())
    dep = deps[key] || (deps[key] = new Dep())
  }
  trackDep(dep, instance.propsValues, key)
}

function triggerPropsValue(
  instance: VaporComponentInstance,
  key: string | symbol,
  newValue?: unknown,
  oldValue?: unknown,
): void {
  const deps = instance.propsDeps
  if (deps) {
    const dep =
      instance.vf & VaporInstanceFlags.HAS_DYNAMIC_KEYS
        ? (deps as Map<string | symbol, Dep>).get(key)
        : (deps as Record<string | symbol, Dep>)[key]
    if (dep) triggerDep(dep, instance.propsValues, key, newValue, oldValue)
  }
}

// Subscribes to every delivered input. `rawValues` itself is read untracked:
// emit and rawKeys must not subscribe their caller, as a vnode would not.
export function trackRawValues(
  instance: VaporComponentInstance,
): Record<string, any> {
  isRawValuesTracked = true
  trackPropsValue(instance, RAW_VALUES_KEY)
  return instance.rawValues
}

export class PropsEffect extends BaseRenderEffect {
  child: VaporComponentInstance

  constructor(
    instance: VaporComponentInstance,
    parent: GenericComponentInstance,
  ) {
    super(parent as VaporComponentInstance)
    this.child = instance
  }

  fn(): void {
    const child = this.child
    const ctx = this.ctx
    if (ctx && ctx !== currentRenderContext) {
      return withRenderContext(ctx, () => runPropsUpdate(child, this), this.i!)
    }
    runPropsUpdate(child, this)
  }
}

function runPropsUpdate(
  instance: VaporComponentInstance,
  effect: PropsEffect,
): void {
  const previous = instance.rawValues
  const initial = previous === INITIAL_RAW_VALUES
  const scope = (isKeepAliveEnabled && instance.inputScope) || instance.scope
  const parent = effect.i!
  const cells = isDynamicSlotsEnabled ? instance.slotSources : undefined
  const needSwitch = currentInstance !== parent || getCurrentScope() !== scope
  const prev = needSwitch ? setCurrentInstance(parent, scope) : undefined
  let rawValues: Record<string, any> | undefined
  try {
    if (initial || instance.vf & VaporInstanceFlags.HAS_DYNAMIC_PROPS) {
      const values = evalProps(instance.rawProps, previous.style)
      if (values !== previous) rawValues = values
    }
    if (isDynamicSlotsEnabled && cells) collectSlotSourcesImpl!(cells)
  } finally {
    if (needSwitch) restoreCurrentInstance(prev!)
  }
  if (effect.active && (rawValues || cells)) {
    deliverInputs(instance, rawValues, cells)
  }
}

// Inputs belong to the child scope, but run in the parent's update order.
export function initInputs(
  instance: VaporComponentInstance,
  once = false,
): void {
  const scope = (isKeepAliveEnabled && instance.inputScope) || instance.scope
  const prevEffect = isKeepAliveEnabled && instance.inputEffect
  if (prevEffect) prevEffect.stop()
  const parent = instance.parent || instance
  const rawProps = instance.rawProps
  const cells = isDynamicSlotsEnabled ? instance.slotSources : undefined
  const sameInstance = currentInstance === parent
  const prevScope = sameInstance ? setCurrentScope(scope) : undefined
  const prevInstance = sameInstance
    ? undefined
    : setCurrentInstance(parent, scope)
  try {
    const isFn = isFunction(rawProps)
    const hasDynamicKeys = !!(instance.vf & VaporInstanceFlags.HAS_DYNAMIC_KEYS)
    // VDOM already evaluated these inputs and delivers subsequent patches.
    const isInterop = isInteropEnabled && !isFn && !!rawProps[interopKey]
    // a cache hit can rebind a kept-alive instance to other inputs
    const canRebind = isKeepAliveEnabled && !!instance.inputScope
    if (isInterop || canRebind) {
      instance.vf |= VaporInstanceFlags.HAS_DYNAMIC_KEYS
    }
    if ((isInterop || hasDynamicKeys) && instance.type.inheritAttrs !== false) {
      instance.hasFallthrough = FallthroughKind.DYNAMIC
    }
    const hasGetters = !isInterop && !once && isFn
    if (once || (!cells && (isInterop || (!canRebind && !hasGetters)))) {
      if (!once && isInterop) {
        instance.vf |= VaporInstanceFlags.HAS_DYNAMIC_PROPS
      } else {
        instance.vf &= ~VaporInstanceFlags.HAS_DYNAMIC_PROPS
      }
      deliverInputs(
        instance,
        isInterop
          ? (rawProps as Record<string, any>)
          : !cells && !isFn
            ? normalizeStaticProps(rawProps as Record<string, any>)
            : collectInputs(rawProps, cells),
        cells,
      )
      return
    }
    if (!isDynamicSlotsEnabled || canRebind || hasGetters) {
      instance.vf |= VaporInstanceFlags.HAS_DYNAMIC_PROPS
    } else {
      instance.vf &= ~VaporInstanceFlags.HAS_DYNAMIC_PROPS
    }
    const effect = new PropsEffect(instance, parent)
    if (canRebind) instance.inputEffect = effect
    if (!prevEffect) {
      effect.run()
      // every getter and descriptor turned out to be constant
      if (!effect.deps && !canRebind) {
        effect.stop()
        instance.vf &= ~VaporInstanceFlags.HAS_DYNAMIC_PROPS
      }
    } else {
      if (scope.flags & EffectFlags.PAUSED) effect.pause()
      effect.notify()
    }
  } finally {
    if (sameInstance) setCurrentScope(prevScope)
    else restoreCurrentInstance(prevInstance!)
  }
}

// Evaluates every input once, untracked.
export function collectInputs(
  rawProps: RawProps,
  cells: SlotSourceCell[] | undefined,
): Record<string, any> {
  const prevSub = setActiveSub()
  try {
    const rawValues = evalProps(rawProps)
    if (isDynamicSlotsEnabled && cells) collectSlotSourcesImpl!(cells)
    return rawValues
  } finally {
    setActiveSub(prevSub)
  }
}

// One delivery: sync watchers run once the props and the descriptors are all
// written, and outside the input effect, which their callbacks must not
// subscribe.
export function deliverInputs(
  instance: VaporComponentInstance | undefined,
  rawValues: Record<string, any> | undefined,
  cells?: SlotSourceCell[],
): boolean {
  let changed = false
  const prevSub = setActiveSub()
  const needsBatch = !!(
    (instance && instance.propsDeps) ||
    (isDynamicSlotsEnabled && cells)
  )
  if (needsBatch) startBatch()
  try {
    if (instance && rawValues) changed = updateProps(instance, rawValues)
    if (isDynamicSlotsEnabled && cells)
      changed = commitSlotSourcesImpl!(cells) || changed
  } finally {
    try {
      if (needsBatch) endBatch()
    } finally {
      setActiveSub(prevSub)
    }
  }
  return changed
}

function normalizeStaticProps(
  rawProps: Record<string, any>,
  prevStyle?: unknown,
): Record<string, any> {
  if (rawProps === EMPTY_OBJ) return rawProps
  const cls = rawProps.class
  const style = rawProps.style
  const needClass = !!(cls && !isString(cls))
  const needStyle = isObject(style)
  if (!needClass && !needStyle) return rawProps
  const copy = extend({}, rawProps)
  if (needClass) copy.class = normalizeClass(cls)
  if (needStyle) copy.style = normalizePropValue('style', style, prevStyle)
  return copy
}

export function evalProps(
  rawProps: RawProps,
  prevStyle?: unknown,
): Record<string, any> {
  const values = isFunction(rawProps) ? rawProps() : rawProps
  return values ? normalizeStaticProps(values, prevStyle) : EMPTY_OBJ
}

function cloneRecord(
  source: Record<string, any>,
  stopKey?: string,
): Record<string, any> {
  const copy: Record<string, any> = {}
  for (const k in source) {
    if (k === stopKey) break
    copy[k] = source[k]
  }
  return copy
}

function updateProps(
  instance: VaporComponentInstance,
  rawValues: Record<string, any>,
): boolean {
  const prevRawValues = instance.rawValues
  const isInitial = prevRawValues === INITIAL_RAW_VALUES
  const dynamicKeys = !!(instance.vf & VaporInstanceFlags.HAS_DYNAMIC_KEYS)
  if (
    dynamicKeys &&
    !isInitial &&
    stabilizeDynamicSourceValue(prevRawValues, rawValues) === prevRawValues
  ) {
    return false
  }
  const [options, needCastKeys] = normalizePropsOptions(instance.type)
  const previous = instance.propsValues
  instance.rawValues = rawValues
  let propsValues = rawValues
  if (isInteropEnabled) {
    const vnode = instance.interopVNode
    // vdom code reads vnode props as a plain object (e.g. `props.hasOwnProperty`)
    if (vnode && vnode.vi) vnode.props = cloneRecord(rawValues)
  }

  // Fixed bindings that needed no normalization on mount can keep
  // sharing the raw values. Otherwise resolve only changed bindings.
  const fixedUpdate = !isInitial && !dynamicKeys
  let patch = fixedUpdate && previous !== prevRawValues
  if (!fixedUpdate || patch) {
    const emitsOptions = normalizeEmitsOptions(instance.type)
    const hasCastKeys = !!(needCastKeys && needCastKeys.length)
    if (patch || hasCastKeys) propsValues = {}
    let rawCastValues: Record<string, unknown> | undefined
    for (let key in rawValues) {
      const value = rawValues[key]
      if (patch && !hasChanged(value, prevRawValues[key])) continue
      let skip = false
      if (isReservedProp(key)) {
        // the vnode hooks are the reserved listeners; an async wrapper leaves
        // them to the component it renders
        if (
          isOn(key) &&
          !(isAsyncComponentEnabled && isAsyncWrapper(instance))
        ) {
          instance.vf |= VaporInstanceFlags.HAS_VNODE_HOOKS
        }
        skip = true
      } else {
        let camelKey = key
        const isAttr =
          !options ||
          (!hasOwn(options, key) &&
            !hasOwn(options, (camelKey = camelize(key))))
        if (!isAttr) {
          if (hasCastKeys && options![camelKey][0]) {
            ;(rawCastValues || (rawCastValues = {}))[camelKey] = value
            continue
          }
          if (camelKey !== key) {
            if (propsValues === rawValues) {
              propsValues = cloneRecord(rawValues, key)
            }
            key = camelKey
          }
        } else if (isEmitListener(emitsOptions, key)) {
          skip = true
        } else if (
          isInitial &&
          instance.type.inheritAttrs !== false &&
          instance.hasFallthrough !== FallthroughKind.DYNAMIC
        ) {
          instance.hasFallthrough = isFunction(instance.rawProps)
            ? FallthroughKind.DYNAMIC
            : FallthroughKind.STATIC
        }
      }
      if (skip) {
        if (propsValues === rawValues) {
          propsValues = cloneRecord(rawValues, key)
        }
        continue
      }
      if (propsValues !== rawValues) propsValues[key] = value
    }
    if (hasCastKeys && (!patch || rawCastValues)) {
      if (!patch) {
        if (!isInitial) {
          for (const key of needCastKeys!) propsValues[key] = previous[key]
        }
        instance.propsValues = propsValues
      }
      try {
        for (const key of needCastKeys!) {
          const absent = !rawCastValues || !hasOwn(rawCastValues, key)
          if (absent && fixedUpdate) continue
          const value = absent ? undefined : rawCastValues![key]
          // A default factory can read any sibling. Materialize the full
          // props only when the input can fall back to a default factory.
          if (
            patch &&
            value === undefined &&
            options![key][0]! & PropFlags.HAS_FACTORY
          ) {
            propsValues = instance.propsValues = extend(
              {},
              previous,
              propsValues,
            )
            patch = false
          }
          propsValues[key] = resolvePropValue(
            options!,
            key,
            value,
            instance,
            resolveDefault,
            absent,
          )
        }
      } catch (err) {
        instance.rawValues = prevRawValues
        instance.propsValues = previous
        throw err
      }
    }
  }
  if (!patch) instance.propsValues = propsValues
  if (patch || instance.propsDeps) {
    if (isRawValuesTracked) triggerPropsValue(instance, RAW_VALUES_KEY)
    let keysChanged = false
    let attrsChanged = false
    for (const key in propsValues) {
      const had = fixedUpdate || hasOwn(previous, key)
      const value = propsValues[key]
      const old = had ? previous[key] : undefined
      if (!had || hasChanged(value, old)) {
        if (patch) previous[key] = value
        if (!options || !hasOwn(options, key)) {
          attrsChanged = true
          if (!had) keysChanged = true
        } else if (!had && value === undefined) {
          continue
        }
        triggerPropsValue(instance, key, value, old)
      }
    }
    if (dynamicKeys) {
      for (const key in previous) {
        if (!hasOwn(propsValues, key)) {
          if (!options || !hasOwn(options, key)) {
            keysChanged = attrsChanged = true
          } else if (previous[key] === undefined) {
            continue
          }
          triggerPropsValue(instance, key, undefined, previous[key])
        }
      }
    }
    if (keysChanged) triggerPropsValue(instance, ATTR_KEYS)
    if (attrsChanged) triggerPropsValue(instance, ATTRS)
  }
  if (__DEV__ && options) {
    pushWarningContext(instance)
    try {
      validateProps(rawValues, instance.props, options)
    } finally {
      popWarningContext()
    }
  }
  return true
}
