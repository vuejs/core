import {
  EMPTY_ARR,
  EMPTY_OBJ,
  NO,
  camelize,
  hasChanged,
  hasOwn,
  isArray,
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
  type NormalizedPropsOptions,
  baseNormalizePropsOptions,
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
  setActiveSub,
  startBatch,
  trackDep,
  triggerDep,
} from '@vue/reactivity'
import { normalizeEmitsOptions } from './componentEmits'
import { RenderEffect } from './renderEffect'
import { interopKey, isInteropEnabled } from './vdomInteropState'
import { isKeepAliveEnabled } from './keepAlive'
import { isAsyncComponentEnabled } from './asyncComponentState'
import {
  collectSlotSourcesImpl,
  commitSlotSourcesImpl,
  isDynamicSlotsEnabled,
} from './slotState'

export const fallthroughOnlyKey: unique symbol = Symbol(
  __DEV__ ? 'fallthrough only' : '',
)

export type RawProps = Record<string, unknown> & {
  // A getter supplies the static group's reactive on* keys. An array
  // represents sources to merge, e.g. v-bind="x".
  $?: (() => Record<string, unknown>) | DynamicPropsSource[]
  // evaluated by vdom, which patches the values in later
  [interopKey]?: boolean
  // The only source to merge is the injected fallthrough attrs.
  [fallthroughOnlyKey]?: boolean
}

export type DynamicPropsSource =
  | (() => Record<string, unknown>)
  | Record<string, unknown>

export function readSource<T>(source: T | (() => T)): T {
  return isFunction(source) ? (source as () => T)() : source
}

// `on*` keys on static rawProps hold listener values directly rather than
// getter wrappers; reactive listeners are emitted as dynamic `$` sources.
const isPropGetter = (key: string, val: unknown): val is () => unknown =>
  isFunction(val) && !isOn(key)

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

  for (let i = 0; i < newKeys.length; i++) {
    const key = newKeys[i]
    if (
      !hasOwn(oldValue, key) ||
      !Object.is((oldValue as any)[key], (value as any)[key])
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

export const createReadonlyProxyHandlers = <T extends object>(
  get: (target: T, key: string | symbol) => any,
  has: (target: T, key: string | symbol) => boolean,
  ownKeys: (target: T) => ArrayLike<string | symbol>,
): ProxyHandler<T> => ({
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

export function createTrackedRecordProxyHandlers<T extends object>(
  getValues: (target: T) => Record<string, unknown>,
  track: (target: T, key: string | symbol) => void,
  match: (key: string | symbol) => key is string,
  keysKey: symbol,
  filterKeys?: boolean,
): ProxyHandler<T> {
  const get = (target: T, key: string | symbol) => {
    if (match(key)) {
      track(target, key)
      const values = getValues(target)
      if (hasOwn(values, key)) return values[key]
    }
    // fall back to Object.prototype so `hasOwnProperty()` works like vdom
    return (Object.prototype as any)[key]
  }
  const has = (target: T, key: string | symbol) => {
    if (!match(key)) return false
    track(target, key)
    return hasOwn(getValues(target), key)
  }
  return createReadonlyProxyHandlers(get, has, target => {
    track(target, keysKey)
    const keys = Object.keys(getValues(target))
    return filterKeys ? keys.filter(match) : keys
  })
}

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
      return instance.propsValues[key]
    }
    // fall back to Object.prototype so `props.hasOwnProperty()` works like vdom
    return (Object.prototype as any)[key]
  }

  const propsHandlers = propsOptions
    ? createReadonlyProxyHandlers<PropsProxyTarget>(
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

  const attrsHandlers = createTrackedRecordProxyHandlers<PropsProxyTarget>(
    target => target.i.propsValues,
    (target, key) => trackPropsValue(target.i, key),
    isAttr,
    ATTR_KEYS,
    !!propsOptions,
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

export function getFallthroughKind(
  comp: VaporComponent,
  rawProps: RawProps,
): FallthroughKind {
  let res = FallthroughKind.NONE
  if (comp.inheritAttrs === false) return res
  // dynamic sources and vdom patches can produce attrs keys at any time
  if (rawProps.$ || (isInteropEnabled && rawProps[interopKey])) {
    return FallthroughKind.DYNAMIC
  }
  // otherwise fallthrough potential requires a static key the attrs proxy
  // exposes — static keys are fixed at creation, so an empty rawProps can
  // never produce attrs later
  const propsOptions = normalizePropsOptions(comp)[0]
  const emitsOptions = normalizeEmitsOptions(comp)
  for (const key in rawProps) {
    if (
      !(propsOptions && hasOwn(propsOptions, camelize(key))) &&
      !isReservedProp(key) &&
      !isEmitListener(emitsOptions, key)
    ) {
      if (isPropGetter(key, rawProps[key])) return FallthroughKind.DYNAMIC
      res = FallthroughKind.STATIC
    }
  }
  return res
}

// the static key bindings of a rawProps object: the own getters, plus the
// getters of a static group that follows a spread and so sits inside `$`
export function getStaticBindingKeys(props: RawProps): string[] {
  const keys: string[] = []
  for (const key in props) {
    if (key !== '$' && isPropGetter(key, props[key])) keys.push(key)
  }
  if (isArray(props.$)) {
    for (const source of props.$) {
      if (!isFunction(source)) {
        for (const key in source) {
          if (isPropGetter(key, source[key])) keys.push(key)
        }
      }
    }
  }
  return keys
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

export function trackDepKey(
  deps: Map<string | symbol, Dep>,
  target: object,
  key: string | symbol,
): void {
  let dep = deps.get(key)
  if (!dep) deps.set(key, (dep = new Dep(deps, key)))
  trackDep(dep, target, key)
}

export function triggerDepKey(
  deps: Map<string | symbol, Dep> | undefined,
  target: object,
  key: string | symbol,
  newValue?: unknown,
  oldValue?: unknown,
): void {
  if (deps) {
    const dep = deps.get(key)
    if (dep) triggerDep(dep, target, key, newValue, oldValue)
  }
}

// One dep per key, on the instance rather than in `targetMap`, created for
// a subscriber only.
function trackPropsValue(
  instance: VaporComponentInstance,
  key: string | symbol,
): void {
  if (
    !(instance.vf & VaporInstanceFlags.HAS_DYNAMIC_PROPS) ||
    activeSub === undefined
  )
    return
  trackDepKey(
    instance.propsDeps || (instance.propsDeps = new Map()),
    instance.propsValues,
    key,
  )
}

function triggerPropsValue(
  instance: VaporComponentInstance,
  key: string | symbol,
  newValue?: unknown,
  oldValue?: unknown,
): void {
  triggerDepKey(
    instance.propsDeps,
    instance.propsValues,
    key,
    newValue,
    oldValue,
  )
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
  const prev = setCurrentInstance(parent, scope)
  try {
    const dynamicSources = rawProps.$
    // VDOM already evaluated these inputs and delivers subsequent patches.
    const isInterop = isInteropEnabled && !!rawProps[interopKey]
    // a cache hit can rebind a kept-alive instance to other inputs
    const canRebind = isKeepAliveEnabled && !!instance.inputScope
    const hasGetters = !isInterop && hasDynamicPropsSource(rawProps)
    if (once || (!cells && (isInterop || (!canRebind && !hasGetters)))) {
      if (!once && isInterop) {
        instance.vf |= VaporInstanceFlags.HAS_DYNAMIC_PROPS
      } else {
        instance.vf &= ~VaporInstanceFlags.HAS_DYNAMIC_PROPS
      }
      deliverInputs(
        instance,
        isInterop ||
          (!hasGetters && !cells && !rawProps.class && !rawProps.style)
          ? rawProps
          : collectInputs(rawProps, cells),
        cells,
      )
      return
    }
    if (canRebind || hasGetters) {
      instance.vf |= VaporInstanceFlags.HAS_DYNAMIC_PROPS
    } else {
      instance.vf &= ~VaporInstanceFlags.HAS_DYNAMIC_PROPS
    }
    // without dynamic sources the keys are static: after the first delivery
    // only the getters can change
    const hasStaticKeys = !dynamicSources
    let hasDelivered = false
    const effect = new RenderEffect(() => {
      const prevRawValues = instance.rawValues
      const prevInner = setCurrentInstance(parent, scope)
      let rawValues: Record<string, any> | undefined
      let propsToUpdate: unknown[] | undefined
      try {
        if (
          !hasDelivered ||
          instance.vf & VaporInstanceFlags.HAS_DYNAMIC_PROPS
        ) {
          if (hasDelivered && hasStaticKeys) {
            propsToUpdate = collectPropsToUpdate(rawProps, prevRawValues, true)
          } else {
            rawValues = collectProps(rawProps, prevRawValues.style)
            if (
              hasDelivered &&
              stabilizeDynamicSourceValue(prevRawValues, rawValues) ===
                prevRawValues
            ) {
              rawValues = undefined
            }
          }
        }
        if (isDynamicSlotsEnabled && cells) collectSlotSourcesImpl!(cells)
      } finally {
        restoreCurrentInstance(prevInner)
      }
      if (effect.active) {
        // a delivery that throws half-way is redone in full
        hasDelivered = false
        if (rawValues || propsToUpdate || cells) {
          deliverInputs(instance, rawValues, cells, propsToUpdate)
        }
        hasDelivered = true
      }
    }, true)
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
    restoreCurrentInstance(prev)
  }
}

// Evaluates every input once, untracked.
export function collectInputs(
  rawProps: RawProps,
  cells: SlotSourceCell[] | undefined,
  target?: Record<string, any>,
  isSlotProps?: boolean,
): Record<string, any> {
  const prevSub = setActiveSub()
  try {
    const rawValues = collectProps(rawProps, undefined, target, isSlotProps)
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
  propsToUpdate?: unknown[],
): boolean {
  let changed = false
  const prevSub = setActiveSub()
  startBatch()
  try {
    if (instance && (rawValues || propsToUpdate)) {
      // the fast path patches the delivered frame in place
      changed = updateProps(
        instance,
        rawValues || instance.rawValues,
        propsToUpdate,
      )
    }
    if (isDynamicSlotsEnabled && cells)
      changed = commitSlotSourcesImpl!(cells) || changed
  } finally {
    try {
      endBatch()
    } finally {
      setActiveSub(prevSub)
    }
  }
  return changed
}

export function hasDynamicPropsSource(rawProps: RawProps): boolean {
  if (rawProps.$) return true
  for (const key in rawProps) {
    if (isPropGetter(key, rawProps[key])) return true
  }
  return false
}

export function collectProps(
  rawProps: RawProps,
  prevStyle?: unknown,
  target?: Record<string, any>,
  isSlotProps?: boolean,
): Record<string, any> {
  // Raw attrs may contain prototype-named keys such as __proto__.
  const rawValues: Record<string, any> = target || Object.create(null)
  const sources = rawProps.$ || EMPTY_ARR
  const hasOnGetter = isFunction(sources)
  const last = hasOnGetter ? 0 : sources.length - 1
  const hasMergeSources = !isSlotProps && !hasOnGetter && last >= 0
  // like vdom, which merges fallthrough attrs only when there are some
  const attrs =
    hasMergeSources &&
    rawProps[fallthroughOnlyKey] &&
    (sources[last] as () => Record<string, unknown>)()
  const isMerging = hasMergeSources && attrs !== EMPTY_OBJ
  for (let i = -1; i <= last; i++) {
    const source = i < 0 ? rawProps : hasOnGetter ? sources : sources[i]
    const isDynamic = isFunction(source)
    const resolved = attrs && i === last ? attrs : isDynamic ? source() : source
    for (const key in resolved) {
      if (i < 0 && key === '$') continue
      // One read for both kinds of source. With two, the read of an object
      // source only ever sees fast objects and records no feedback, so once a
      // function source returns a dictionary object or a proxy V8 optimizes
      // and deoptimizes this function on every run.
      const raw = resolved[key]
      const value = !isDynamic && isPropGetter(key, raw) ? raw() : raw
      if (!isMerging) {
        rawValues[key] = value
      } else if (key === 'class') {
        if (rawValues.class !== value) {
          rawValues.class = normalizeClass([rawValues.class, value])
        }
      } else if (key === 'style') {
        rawValues.style = normalizeStyle([rawValues.style, value])
      } else if (isOn(key)) {
        const existing = rawValues[key]
        if (
          value &&
          existing !== value &&
          !(isArray(existing) && existing.includes(value))
        ) {
          rawValues[key] = existing
            ? ([] as any[]).concat(existing, value)
            : value
        } else if (value == null && existing == null && !isModelListener(key)) {
          rawValues[key] = value
        }
      } else if (key !== '') {
        rawValues[key] = value
      }
    }
  }
  // merged sources are normalized above
  if (!isSlotProps) {
    if (isMerging) {
      if (rawValues.style) {
        rawValues.style = stabilizeDynamicSourceValue(
          prevStyle,
          rawValues.style,
        )
      }
    } else {
      if (rawValues.class) {
        rawValues.class = normalizePropValue('class', rawValues.class)
      }
      if (rawValues.style) {
        rawValues.style = normalizePropValue(
          'style',
          rawValues.style,
          prevStyle,
        )
      }
    }
  }
  return rawValues
}

// The getters that changed against delivered raw values whose keys are
// static, as [key, value, …].
export function collectPropsToUpdate(
  rawProps: RawProps,
  prevRawValues: Record<string, any>,
  normalize?: boolean,
): unknown[] | undefined {
  let propsToUpdate: unknown[] | undefined
  for (const key in rawProps) {
    const source = rawProps[key]
    if (isPropGetter(key, source)) {
      const prevValue = prevRawValues[key]
      const raw = source()
      const value = normalize ? normalizePropValue(key, raw, prevValue) : raw
      if (hasChanged(value, prevValue)) {
        ;(propsToUpdate || (propsToUpdate = [])).push(key, value)
      }
    }
  }
  return propsToUpdate
}

// Writes one delivery into the instance; `deliverInputs` owns the batch and
// the untracked window around it.
function updateProps(
  instance: VaporComponentInstance,
  rawValues: Record<string, any>,
  // the entries to set on `rawValues`, the delivered frame, as [key, value, …]
  propsToUpdate?: unknown[],
): boolean {
  const propsValues = instance.propsValues
  const [options, needCastKeys] = normalizePropsOptions(instance.type)
  const emitsOptions = normalizeEmitsOptions(instance.type)
  const prevRawValues = instance.rawValues
  // nothing is subscribed or left over before the first delivery
  const isInitial = prevRawValues === INITIAL_RAW_VALUES
  if (propsToUpdate) {
    for (let i = 0; i < propsToUpdate.length; i += 2) {
      rawValues[propsToUpdate[i] as string] = propsToUpdate[i + 1]
    }
  } else if (!isInitial) {
    rawValues = stabilizeDynamicSourceValue(prevRawValues, rawValues)
  }
  // Raw listeners become current before normalized keys notify watchers.
  instance.rawValues = rawValues
  if (
    isRawValuesTracked &&
    (propsToUpdate || (!isInitial && rawValues !== prevRawValues))
  ) {
    triggerPropsValue(instance, RAW_VALUES_KEY)
  }
  if (isInteropEnabled) {
    const vnode = instance.interopVNode
    // vdom code reads vnode props as a plain object (e.g. `props.hasOwnProperty`)
    if (vnode && vnode.vi) vnode.props = { ...rawValues }
  }

  const present: Record<string, true> | undefined =
    propsToUpdate || isInitial ? undefined : Object.create(null)
  let rawCastValues: Record<string, unknown> | undefined
  const keys = propsToUpdate || Object.keys(rawValues)
  for (let i = 0; i < keys.length; i += propsToUpdate ? 2 : 1) {
    let key = keys[i] as string
    if (isReservedProp(key)) {
      // the vnode hooks are the reserved listeners; an async wrapper leaves
      // them to the component it renders
      if (isOn(key) && !(isAsyncComponentEnabled && isAsyncWrapper(instance))) {
        instance.vf |= VaporInstanceFlags.HAS_VNODE_HOOKS
      }
      continue
    }
    const value = propsToUpdate ? keys[i + 1] : rawValues[key]
    const camelKey = camelize(key)
    const isAttr = !options || !hasOwn(options, camelKey)
    if (!isAttr) {
      key = camelKey
      if (needCastKeys && needCastKeys.length && needCastKeys.includes(key)) {
        if (!rawCastValues) {
          rawCastValues = Object.create(null) as Record<string, unknown>
        }
        rawCastValues[key] = value
        continue
      }
    } else if (isEmitListener(emitsOptions, key)) {
      continue
    }
    if (present) present[key] = true
    setPropValue(instance, key, value, isInitial, isAttr)
  }
  // after the ordinary props: a default factory may read them
  if (
    needCastKeys &&
    needCastKeys.length &&
    (rawCastValues || !propsToUpdate)
  ) {
    for (let i = 0; i < needCastKeys.length; i++) {
      const key = needCastKeys[i]
      const isAbsent = !rawCastValues || !hasOwn(rawCastValues, key)
      if (isAbsent && propsToUpdate) continue
      setPropValue(
        instance,
        key,
        resolvePropValue(
          options!,
          key,
          isAbsent ? undefined : rawCastValues![key],
          instance,
          resolveDefault,
          isAbsent,
        ),
        isInitial,
      )
      if (present) present[key] = true
    }
  }
  if (!propsToUpdate) {
    for (const key in options) {
      if (present ? !present[key] : !hasOwn(propsValues, key)) {
        setPropValue(
          instance,
          key,
          resolvePropValue(
            options,
            key,
            undefined,
            instance,
            resolveDefault,
            true,
          ),
          isInitial,
        )
        if (present) present[key] = true
      }
    }
    if (present) {
      for (const key in propsValues) {
        if (!present[key]) {
          const oldValue = propsValues[key]
          delete propsValues[key]
          triggerPropsValue(instance, key, undefined, oldValue)
          triggerPropsValue(instance, ATTR_KEYS)
          triggerPropsValue(instance, ATTRS)
        }
      }
    }
  }
  if (__DEV__ && options) {
    pushWarningContext(instance)
    try {
      validateProps(rawValues, instance.props, options)
    } finally {
      popWarningContext()
    }
  }
  return !!propsToUpdate || rawValues !== prevRawValues
}

function setPropValue(
  instance: VaporComponentInstance,
  key: string,
  value: unknown,
  isInitial: boolean,
  isAttr?: boolean,
) {
  const propsValues = instance.propsValues
  if (isInitial) {
    propsValues[key] = value
    return
  }
  const hadKey = hasOwn(propsValues, key)
  const oldValue = propsValues[key]
  propsValues[key] = value
  if (!hadKey) {
    triggerPropsValue(instance, key, value)
    triggerPropsValue(instance, ATTR_KEYS)
  } else if (hasChanged(value, oldValue)) {
    triggerPropsValue(instance, key, value, oldValue)
  } else {
    return
  }
  if (isAttr) triggerPropsValue(instance, ATTRS)
}
