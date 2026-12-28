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
  activateFallthroughEffect,
} from './component'
import type { SlotSourceCell } from './componentSlots'
import {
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
  simpleSetCurrentInstance,
  validateProps,
  warn,
} from '@vue/runtime-dom'
import {
  Dep,
  EffectFlags,
  type EffectScope,
  ReactiveFlags,
  activeSub,
  endBatch,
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
  isDynamicSlotSourcesEnabled,
} from './slotState'

export type RawProps = (
  | Record<string, unknown>
  | (() => Record<string, unknown>)
) & {
  // evaluated by vdom, which patches the values in later
  [interopKey]?: boolean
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
  let count = 0
  for (const key in value) {
    if (!hasOwn(value, key)) continue
    if (
      !hasOwn(oldValue, key) ||
      hasChanged((oldValue as any)[key], (value as any)[key])
    ) {
      return value
    }
    count++
  }
  for (const key in oldValue) {
    if (hasOwn(oldValue, key) && !count--) return value
  }

  return count ? value : oldValue
}

// Registered by slots / VDOM interop so guardReactiveProps recognizes Vapor
// attrs without pulling createInternalObject into pure Vapor bundles.
let attrsProto: (() => object) | undefined
export function registerAttrsProto(getProto: () => object): void {
  attrsProto = getProto
}
const getAttrsProto = () => (attrsProto ? attrsProto() : Object.prototype)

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
  const hasProps = propsOptions !== EMPTY_OBJ
  const propKeys = hasProps ? Object.keys(propsOptions) : EMPTY_ARR
  const hasProtoProp = propKeys.some(k => k in Object.prototype)
  const isProp = (
    hasProps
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
      return !hasProtoProp || hasOwn(instance.propsValues, key)
        ? instance.propsValues[key]
        : undefined
    }
    // fall back to Object.prototype so `props.hasOwnProperty()` works like vdom
    return (Object.prototype as any)[key]
  }

  const propsHandlers = comp.props
    ? createReadonlyProxyHandlers(
        getProp,
        (_, key) => isProp(key),
        () => propKeys,
      )
    : null

  if (__DEV__ && propsHandlers) {
    Object.assign(propsHandlers, {
      set: propsSetDevTrap,
      deleteProperty: propsDeleteDevTrap,
    })
  }

  const hasAttr = (
    target: PropsProxyTarget,
    key: string | symbol,
  ): key is string => {
    if (!isAttr(key)) return false
    const instance = target.i
    const has = hasOwn(instance.propsValues, key)
    if (has || instance.vf & VaporInstanceFlags.HAS_DYNAMIC_KEYS) {
      trackPropsValue(instance, key)
    }
    return has
  }
  const getAttr = (target: PropsProxyTarget, key: string | symbol) =>
    hasAttr(target, key)
      ? target.i.propsValues[key]
      : (Object.prototype as any)[key]
  const attrsHandlers = createReadonlyProxyHandlers(
    getAttr,
    hasAttr,
    target => {
      const instance = target.i
      trackPropsValue(instance, ATTR_KEYS)
      const keys = Object.keys(instance.propsValues)
      return hasProps ? keys.filter(isAttr) : keys
    },
  )
  // Mark attrs as an internal object so guardReactiveProps clones and tracks it.
  attrsHandlers.getPrototypeOf = getAttrsProto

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
  if (propsOptions === EMPTY_OBJ && values === instance.rawValues) {
    for (const _ in values) return values
    return EMPTY_OBJ
  }
  let attrs: Record<string, any> | undefined
  for (const key in values) {
    if (!hasOwn(propsOptions, key)) {
      if (!attrs) attrs = {}
      if (!isModelListener(key) || !hasOwn(propsOptions, key.slice(9))) {
        attrs[key] = values[key]
      }
    }
  }
  return attrs || EMPTY_OBJ
}

export type NormalizedVaporPropsOptions = Exclude<NormalizedPropsOptions, []>

const EMPTY_PROPS_OPTIONS: NormalizedVaporPropsOptions = [
  EMPTY_OBJ,
  EMPTY_ARR as any,
]

export function normalizePropsOptions(
  comp: VaporComponent,
): NormalizedVaporPropsOptions {
  return (
    comp.__propsOptions ||
    (comp.props ? doNormalizePropsOptions(comp) : EMPTY_PROPS_OPTIONS)
  )
}

function doNormalizePropsOptions(
  comp: VaporComponent,
): NormalizedVaporPropsOptions {
  const normalized: NormalizedVaporPropsOptions[0] = {}
  const needCastKeys: NormalizedVaporPropsOptions[1] = []
  baseNormalizePropsOptions(comp.props, normalized, needCastKeys)

  for (const _ in normalized) {
    return (comp.__propsOptions = [normalized, needCastKeys])
  }
  return (comp.__propsOptions = EMPTY_PROPS_OPTIONS)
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

// What a component has to fall through: nothing, attrs an effect has to
// apply, dynamic keys with no attrs yet, or attrs that change through their
// props only. `> REACTIVE` tests for the last two.
export const enum FallthroughKind {
  NONE,
  REACTIVE,
  EMPTY,
  PLAIN,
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

export type PropsDeps = Map<string | symbol, Dep> | Record<string | symbol, Dep>

// Keep the prototype chain free of built-in names such as constructor.
export const depsProto: object = /*@__PURE__*/ Object.create(null)

// One dep per key, on the instance rather than in `targetMap`, created for
// a subscriber only. Fixed-key instances use a null-prototype record with
// unlinked Deps (no Map allocation or unmount deletes); dynamic-key and
// rebindable instances keep a Map with self-cleaning Deps.
function trackPropsValue(
  instance: VaporComponentInstance,
  key: string | symbol,
): void {
  const vf = instance.vf
  if (!(vf & VaporInstanceFlags.HAS_DYNAMIC_PROPS) || activeSub === undefined)
    return
  const dynamic = vf & VaporInstanceFlags.HAS_DYNAMIC_KEYS
  const deps =
    instance.propsDeps ||
    (instance.propsDeps = dynamic
      ? new Map<string | symbol, Dep>()
      : (Object.create(depsProto) as Record<string | symbol, Dep>))
  let dep: Dep | undefined
  if (dynamic) {
    dep = (deps as Map<string | symbol, Dep>).get(key)
    if (!dep)
      (deps as Map<string | symbol, Dep>).set(
        key,
        (dep = new Dep(deps as Map<string | symbol, Dep>, key)),
      )
  } else {
    dep =
      (deps as Record<string | symbol, Dep>)[key] ||
      ((deps as Record<string | symbol, Dep>)[key] = new Dep())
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
  const dep =
    deps &&
    (instance.vf & VaporInstanceFlags.HAS_DYNAMIC_KEYS
      ? (deps as Map<string | symbol, Dep>).get(key)
      : (deps as Record<string | symbol, Dep>)[key])
  if (dep) triggerDep(dep, instance.propsValues, key, newValue, oldValue)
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

  // created with the parent as the current instance
  constructor(instance: VaporComponentInstance) {
    super()
    this.child = instance
  }

  fn(): void {
    const ctx = this.ctx
    if (ctx && ctx !== currentRenderContext) {
      // bound: an arrow would allocate a context for `this` in every run
      return withRenderContext(ctx, this.fn.bind(this), this.i)
    }
    const instance = this.child
    const vf = instance.vf
    const previous = instance.rawValues
    const initial = previous === INITIAL_RAW_VALUES
    const cells = isDynamicSlotSourcesEnabled ? instance.slotSources : undefined
    // `initInputs` has the parent current for the initial run
    const prevInstance = currentInstance
    let prevScope: EffectScope | undefined
    if (!initial) {
      prevScope = setCurrentScope(
        (isKeepAliveEnabled && instance.inputScope) || instance.scope,
      )
      simpleSetCurrentInstance(this.i)
    }
    let rawValues: Record<string, any> | undefined
    try {
      if (initial || vf & VaporInstanceFlags.HAS_DYNAMIC_PROPS) {
        const values = evalProps(
          instance.rawProps,
          previous.style,
          !(vf & VaporInstanceFlags.HAS_DYNAMIC_KEYS),
        )
        if (values !== previous) rawValues = values
      }
      if (isDynamicSlotSourcesEnabled && cells) collectSlotSourcesImpl!(cells)
    } finally {
      if (!initial) {
        setCurrentScope(prevScope)
        simpleSetCurrentInstance(prevInstance)
      }
    }
    if (this.active && (rawValues || cells)) {
      if (
        !initial &&
        !cells &&
        !instance.hasFallthrough &&
        !(vf & VaporInstanceFlags.HAS_DYNAMIC_KEYS) &&
        instance.propsValues === previous &&
        !(__DEV__ && instance.type.props) &&
        !(
          isRawValuesTracked &&
          instance.propsDeps &&
          RAW_VALUES_KEY in instance.propsDeps
        )
      ) {
        updateFixedProps(instance, rawValues!)
      } else {
        deliverInputs(instance, rawValues, cells)
      }
    }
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
  const cells = isDynamicSlotSourcesEnabled ? instance.slotSources : undefined
  const prevInstance = currentInstance
  const prevScope = setCurrentScope(scope)
  if (prevInstance !== parent) simpleSetCurrentInstance(parent)
  try {
    // VDOM owns its inputs. Cached components can later bind to a different set of keys.
    const isInterop = isInteropEnabled && rawProps[interopKey]
    const canRebind = isKeepAliveEnabled && !!instance.inputScope
    const isStatic = once || !(canRebind || isFunction(rawProps))
    if (isStatic && !isInterop)
      instance.vf &= ~VaporInstanceFlags.HAS_DYNAMIC_PROPS
    if (
      !prevEffect &&
      (!isStatic || isInterop) &&
      instance.vf & VaporInstanceFlags.HAS_DYNAMIC_KEYS &&
      instance.type.inheritAttrs !== false
    ) {
      instance.hasFallthrough = FallthroughKind.EMPTY
    }
    if (once || (isStatic && !cells)) {
      deliverInputs(
        instance,
        isInterop
          ? (rawProps as Record<string, any>)
          : collectInputs(rawProps, cells),
        cells,
      )
      return
    }
    const effect = new PropsEffect(instance)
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
    setCurrentScope(prevScope)
    if (prevInstance !== parent) simpleSetCurrentInstance(prevInstance)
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
    if (isDynamicSlotSourcesEnabled && cells) collectSlotSourcesImpl!(cells)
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
    (isDynamicSlotSourcesEnabled && cells)
  )
  if (needsBatch) startBatch()
  try {
    if (instance && rawValues) changed = updateProps(instance, rawValues)
    if (isDynamicSlotSourcesEnabled && cells)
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

function updateFixedProps(
  instance: VaporComponentInstance,
  rawValues: Record<string, any>,
): void {
  const previous = instance.propsValues
  instance.rawValues = instance.propsValues = rawValues
  const deps = instance.propsDeps as Record<string, Dep> | undefined
  if (!deps) return
  let prevSub: ReturnType<typeof setActiveSub>
  let batched = false
  try {
    for (const key in rawValues) {
      const value = rawValues[key]
      const old = previous[key]
      if (hasChanged(value, old)) {
        const dep = deps[key]
        if (dep) {
          if (!batched) {
            prevSub = setActiveSub()
            startBatch()
            batched = true
          }
          triggerDep(dep, rawValues, key, value, old)
        }
      }
    }
  } finally {
    if (batched) {
      try {
        endBatch()
      } finally {
        setActiveSub(prevSub)
      }
    }
  }
}

// class and style are delivered normalized, as mergeProps would
export function evalProps(
  rawProps: RawProps,
  prevStyle?: unknown,
  inPlace?: boolean,
): Record<string, any> {
  const isFn = isFunction(rawProps)
  let values = isFn ? rawProps() : rawProps
  if (!isObject(values) || values === EMPTY_OBJ) return EMPTY_OBJ
  // a factory of dynamic keys can return the user's own object, read once
  if (isFn && !inPlace) values = cloneRecord(values)
  const cls = values.class
  const style = values.style
  const needClass = cls && !isString(cls)
  const needStyle = isObject(style)
  if (!isFn && (needClass || needStyle)) values = cloneRecord(values)
  if (needClass) values.class = normalizeClass(cls)
  if (needStyle) {
    // wrapped so a lone (possibly reactive) style object is copied too; the
    // copy is a new object, so an equal style is the one already delivered
    values.style = stabilizeDynamicSourceValue(
      prevStyle,
      normalizeStyle([style]),
    )
  }
  return values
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
  // A fixed-key factory can also return a fresh object with equal values.
  // Skip redundant validation and notifications of whole-record subscribers.
  if (
    !isInitial &&
    (dynamicKeys ||
      (__DEV__ && instance.type.props) ||
      (isRawValuesTracked &&
        instance.propsDeps &&
        RAW_VALUES_KEY in instance.propsDeps)) &&
    stabilizeDynamicSourceValue(prevRawValues, rawValues) === prevRawValues
  ) {
    return false
  }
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
  const propsOptions = normalizePropsOptions(instance.type)
  const options = propsOptions[0]
  if (!fixedUpdate || patch) {
    const needCastKeys = propsOptions[1]
    const emitsOptions = normalizeEmitsOptions(instance.type)
    const hasCastKeys = needCastKeys.length > 0
    if (patch || hasCastKeys) propsValues = {}
    let rawCastValues: Record<string, unknown> | undefined
    for (const key in rawValues) {
      const value = rawValues[key]
      if (patch && !hasChanged(value, prevRawValues[key])) continue
      // the key the value is stored under, if it is
      let name: string | undefined = key
      const isDeclared = options !== EMPTY_OBJ && hasOwn(options, key)
      if (!isDeclared && isReservedProp(key)) {
        // the vnode hooks are the reserved listeners; an async wrapper leaves
        // them to the component it renders
        if (
          isOn(key) &&
          !(isAsyncComponentEnabled && isAsyncWrapper(instance))
        ) {
          instance.vf |= VaporInstanceFlags.HAS_VNODE_HOOKS
        }
        name = undefined
      } else if (
        isDeclared ||
        (options !== EMPTY_OBJ && hasOwn(options, (name = camelize(key))))
      ) {
        if (hasCastKeys && options[name][0]) {
          ;(rawCastValues || (rawCastValues = {}))[name] = value
          continue
        }
      } else if (isEmitListener(emitsOptions, key)) {
        name = undefined
      } else {
        name = key
        if (
          isInitial &&
          instance.type.inheritAttrs !== false &&
          instance.hasFallthrough !== FallthroughKind.REACTIVE
        ) {
          // a reactive value can change in place
          instance.hasFallthrough =
            isObject(value) && value[ReactiveFlags.RAW]
              ? FallthroughKind.REACTIVE
              : FallthroughKind.PLAIN
        }
      }
      if (name !== key && propsValues === rawValues) {
        propsValues = cloneRecord(rawValues, key)
      }
      if (name && propsValues !== rawValues) propsValues[name] = value
    }
    if (hasCastKeys && (!patch || rawCastValues)) {
      if (!patch) {
        if (!isInitial) {
          for (const key of needCastKeys) propsValues[key] = previous[key]
        }
        instance.propsValues = propsValues
      }
      try {
        for (const key of needCastKeys) {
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
  const hasFallthrough = instance.hasFallthrough
  if (patch || instance.propsDeps || (!isInitial && hasFallthrough)) {
    if (isRawValuesTracked) triggerPropsValue(instance, RAW_VALUES_KEY)
    let keysChanged = false
    let attrsChanged = false
    for (const key in propsValues) {
      const had = fixedUpdate || hasOwn(previous, key)
      const value = propsValues[key]
      const old = previous[key]
      if (!had || hasChanged(value, old)) {
        if (patch) previous[key] = value
        if (!had || hasFallthrough) {
          if (!hasOwn(options, key)) {
            attrsChanged = true
            if (!had) keysChanged = true
          } else if (!had && value === undefined) {
            continue
          }
        }
        triggerPropsValue(instance, key, value, old)
      }
    }
    if (dynamicKeys) {
      for (const key in previous) {
        if (!hasOwn(propsValues, key)) {
          if (!hasOwn(options, key)) {
            keysChanged = attrsChanged = true
          } else if (previous[key] === undefined) {
            continue
          }
          triggerPropsValue(instance, key, undefined, previous[key])
        }
      }
    }
    if (keysChanged) triggerPropsValue(instance, ATTR_KEYS)
    if (attrsChanged) {
      if (
        hasFallthrough > FallthroughKind.REACTIVE &&
        instance.block instanceof Element
      ) {
        activateFallthroughEffect(instance)
      } else {
        triggerPropsValue(instance, ATTRS)
      }
    }
  }
  if (__DEV__ && options !== EMPTY_OBJ) {
    pushWarningContext(instance)
    try {
      validateProps(rawValues, instance.props, options)
    } finally {
      popWarningContext()
    }
  }
  return true
}
