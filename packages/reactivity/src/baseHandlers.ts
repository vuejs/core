import {
  type Target,
  isReadonly,
  isShallow,
  reactive,
  reactiveMap,
  readonly,
  readonlyMap,
  shallowReactiveMap,
  shallowReadonlyMap,
  toRaw,
} from './reactive'
import { arrayInstrumentations } from './arrayInstrumentations'
import { ReactiveFlags, TrackOpTypes, TriggerOpTypes } from './constants'
import { ITERATE_KEY, track, trigger } from './dep'
import {
  hasChanged,
  hasOwn,
  isArray,
  isIntegerKey,
  isObject,
  isSymbol,
} from '@vue/shared'
import { isRef } from './ref'
import { warn } from './warning'

const isNonTrackableKeys = (key: string): boolean =>
  key === '__proto__' || key === '__v_isRef' || key === '__isVue'

const builtInSymbols = /*@__PURE__*/ new Set(
  /*@__PURE__*/
  Object.getOwnPropertyNames(Symbol)
    // ios10.x Object.getOwnPropertyNames(Symbol) can enumerate 'arguments' and 'caller'
    // but accessing them on Symbol leads to TypeError because Symbol is a strict mode
    // function
    .filter(key => key !== 'arguments' && key !== 'caller')
    .map(key => Symbol[key as keyof SymbolConstructor])
    .filter(isSymbol),
)

function hasOwnProperty(this: object, key: unknown) {
  // #10455 hasOwnProperty may be called with non-string values
  if (!isSymbol(key)) key = String(key)
  const obj = toRaw(this)
  track(obj, TrackOpTypes.HAS, key)
  return hasOwn(obj, key as string)
}

function setTargetProperty(
  target: Record<string | symbol, unknown>,
  key: string | symbol,
  value: unknown,
  oldValue: unknown,
  receiver: object,
  isShallow: boolean,
  isRef: boolean,
): boolean {
  const isOwnProxy =
    receiver === (isShallow ? shallowReactiveMap : reactiveMap).get(target)
  const desc = isOwnProxy
    ? Object.getOwnPropertyDescriptor(target, key)
    : undefined
  // Fast path for updating an existing own writable data property directly on
  // the proxy: avoids `Reflect.set(target, key, value, receiver)` which, per
  // ECMA-262 OrdinarySetWithOwnDescriptor, re-enters the proxy via
  // [[GetOwnProperty]] and [[DefineOwnProperty]] whenever receiver !== target.
  if (
    desc !== undefined &&
    desc.writable === true &&
    !(key === 'length' && isArray(target))
  ) {
    if (hasChanged(value, oldValue)) {
      target[key] = value
      trigger(target, TriggerOpTypes.SET, key, value, oldValue)
    } else if (oldValue !== desc.value) {
      target[key] = value
    }
    return true
  }

  const hadKey =
    isArray(target) && isIntegerKey(key)
      ? Number(key) < target.length
      : isOwnProxy
        ? desc !== undefined
        : hasOwn(target, key)
  const result = Reflect.set(target, key, value, isRef ? target : receiver)
  // don't trigger if target is something up in the prototype chain of original
  if (result && (isOwnProxy || target === toRaw(receiver))) {
    if (!hadKey) {
      trigger(target, TriggerOpTypes.ADD, key, value)
    } else if (hasChanged(value, oldValue)) {
      trigger(target, TriggerOpTypes.SET, key, value, oldValue)
    }
  }
  return result
}

export class BaseReactiveHandler implements ProxyHandler<Target> {
  constructor(
    protected readonly _isReadonly = false,
    readonly _isShallow = false,
    protected readonly _isRef = false,
  ) {}

  get(target: Target, key: string | symbol, receiver: object): any {
    if (key === ReactiveFlags.SKIP) return target[ReactiveFlags.SKIP]

    const isReadonly = this._isReadonly,
      isShallow = this._isShallow
    if (key === ReactiveFlags.IS_REACTIVE) {
      return !isReadonly
    } else if (key === ReactiveFlags.IS_READONLY) {
      return isReadonly
    } else if (key === ReactiveFlags.IS_SHALLOW) {
      return isShallow
    } else if (key === ReactiveFlags.RAW) {
      if (
        receiver ===
          (isReadonly
            ? isShallow
              ? shallowReadonlyMap
              : readonlyMap
            : isShallow
              ? shallowReactiveMap
              : reactiveMap
          ).get(target) ||
        // receiver is not the reactive proxy, but has the same prototype
        // this means the receiver is a user proxy of the reactive proxy
        Object.getPrototypeOf(target) === Object.getPrototypeOf(receiver)
      ) {
        return target
      }
      // early return undefined
      return
    }

    const targetIsArray = isArray(target)

    if (!isReadonly) {
      let fn: Function | undefined
      if (targetIsArray && (fn = arrayInstrumentations[key])) {
        return fn
      }
      if (key === 'hasOwnProperty') {
        return hasOwnProperty
      }
    }

    const res = Reflect.get(
      target,
      key,
      // if this is a proxy wrapping a ref, return methods using the raw ref
      // as receiver so that we don't have to call `toRaw` on the ref in all
      // its class methods
      this._isRef ? target : receiver,
    )

    if (isSymbol(key) ? builtInSymbols.has(key) : isNonTrackableKeys(key)) {
      return res
    }

    if (!isReadonly) {
      track(target, TrackOpTypes.GET, key)
    }

    if (isShallow) {
      return res
    }

    if (isObject(res)) {
      if (isRef(res)) {
        // ref unwrapping - skip unwrap for Array + integer key.
        const value = targetIsArray && isIntegerKey(key) ? res : res.value
        return isReadonly && isObject(value) ? readonly(value) : value
      }
      // Convert returned value into a proxy as well. we do the isObject check
      // here to avoid invalid value warning. Also need to lazy access readonly
      // and reactive here to avoid circular dependency.
      return isReadonly ? readonly(res) : reactive(res)
    }

    return res
  }
}

class MutableReactiveHandler extends BaseReactiveHandler {
  constructor(isShallow = false, isRef = false) {
    super(false, isShallow, isRef)
  }

  set(
    target: Record<string | symbol, unknown>,
    key: string | symbol,
    value: unknown,
    receiver: object,
  ): boolean {
    let oldValue = target[key]
    if (!this._isShallow) {
      const isOldValueReadonly = isReadonly(oldValue)
      if (!isShallow(value) && !isReadonly(value)) {
        oldValue = toRaw(oldValue)
        value = toRaw(value)
      }
      if (
        isRef(oldValue) &&
        !isRef(value) &&
        !(isArray(target) && isIntegerKey(key))
      ) {
        if (isOldValueReadonly) {
          if (__DEV__) {
            warn(
              `Set operation on key "${String(key)}" failed: target is readonly.`,
              target[key],
            )
          }
          return true
        } else {
          oldValue.value = value
          return true
        }
      }
    } else {
      // in shallow mode, objects are set as-is regardless of reactive or not
    }

    return setTargetProperty(
      target,
      key,
      value,
      oldValue,
      receiver,
      this._isShallow,
      this._isRef,
    )
  }

  deleteProperty(
    target: Record<string | symbol, unknown>,
    key: string | symbol,
  ): boolean {
    const hadKey = hasOwn(target, key)
    const oldValue = target[key]
    const result = Reflect.deleteProperty(target, key)
    if (result && hadKey) {
      trigger(target, TriggerOpTypes.DELETE, key, undefined, oldValue)
    }
    return result
  }

  has(target: Record<string | symbol, unknown>, key: string | symbol): boolean {
    const result = Reflect.has(target, key)
    if (!isSymbol(key) || !builtInSymbols.has(key)) {
      track(target, TrackOpTypes.HAS, key)
    }
    return result
  }

  ownKeys(target: Record<string | symbol, unknown>): (string | symbol)[] {
    track(
      target,
      TrackOpTypes.ITERATE,
      isArray(target) ? 'length' : ITERATE_KEY,
    )
    return Reflect.ownKeys(target)
  }
}

class ReadonlyReactiveHandler extends BaseReactiveHandler {
  constructor(isShallow = false, isRef = false) {
    super(true, isShallow, isRef)
  }

  set(target: object, key: string | symbol) {
    if (__DEV__) {
      warn(
        `Set operation on key "${String(key)}" failed: target is readonly.`,
        target,
      )
    }
    return true
  }

  deleteProperty(target: object, key: string | symbol) {
    if (__DEV__) {
      warn(
        `Delete operation on key "${String(key)}" failed: target is readonly.`,
        target,
      )
    }
    return true
  }
}

export const mutableHandlers: BaseReactiveHandler =
  /*@__PURE__*/ new MutableReactiveHandler()

export const readonlyHandlers: BaseReactiveHandler =
  /*@__PURE__*/ new ReadonlyReactiveHandler()

export const shallowReactiveHandlers: MutableReactiveHandler =
  /*@__PURE__*/ new MutableReactiveHandler(true)

// Props handlers are special in the sense that it should not unwrap top-level
// refs (in order to allow refs to be explicitly passed down), but should
// retain the reactivity of the normal readonly object.
export const shallowReadonlyHandlers: ReadonlyReactiveHandler =
  /*@__PURE__*/ new ReadonlyReactiveHandler(true)

let refHandlers: (BaseReactiveHandler | undefined)[] | undefined

export function getRefProxyHandler(
  isReadonly: boolean,
  isShallow: boolean,
): BaseReactiveHandler {
  if (!refHandlers) refHandlers = []
  const index = (isReadonly ? 2 : 0) | (isShallow ? 1 : 0)
  return (
    refHandlers[index] ||
    (refHandlers[index] = isReadonly
      ? new ReadonlyReactiveHandler(isShallow, true)
      : new MutableReactiveHandler(isShallow, true))
  )
}
