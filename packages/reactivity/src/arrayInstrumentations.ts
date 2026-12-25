import { TrackOpTypes, TriggerOpTypes } from './constants'
import { endBatch, pauseTracking, resetTracking, startBatch } from './effect'
import {
  type Target,
  isProxy,
  isReactive,
  isReadonly,
  isShallow,
  reactiveMap,
  shallowReactiveMap,
  toRaw,
  toReactive,
  toReadonly,
} from './reactive'
import { ARRAY_ITERATE_KEY, track, trigger, triggerArrayRange } from './dep'
import { hasChanged, isArray, isObject } from '@vue/shared'
import { isRef } from './ref'

/**
 * Track array iteration and return:
 * - if input is reactive: a cloned raw array with reactive values
 * - if input is readonly: a cloned raw array with readonly values, preserving
 *   reactivity
 * - if input is raw or shallow: the original raw array
 */
export function reactiveReadArray<T>(array: T[]): T[] {
  const raw = toRaw(array)
  if (raw === array) return raw
  track(raw, TrackOpTypes.ITERATE, ARRAY_ITERATE_KEY)
  if (isShallow(array)) return raw
  if (!isReadonly(array)) return raw.map(toReactive)

  // Preserve proxy layers without checking the array's flags for every element.
  return (
    isReactive(array)
      ? raw.map(item => toReadonly(toReactive(item)))
      : raw.map(toReadonly)
  ) as T[]
}

/**
 * Track array iteration and return raw array
 */
export function shallowReadArray<T>(arr: T[]): T[] {
  track((arr = toRaw(arr)), TrackOpTypes.ITERATE, ARRAY_ITERATE_KEY)
  return arr
}

const toReadonlyReactive = (item: unknown) => toReadonly(toReactive(item))

// Read the array's flags once per method call, not once per element.
function getWrapper(target: unknown): (item: unknown) => unknown {
  if (isReadonly(target)) {
    return isReactive(target) ? toReadonlyReactive : toReadonly
  }
  return toReactive
}

export const arrayInstrumentations: Record<string | symbol, Function> = <any>{
  __proto__: null,

  [Symbol.iterator]() {
    return iterator(this, Symbol.iterator, getWrapper(this))
  },

  concat(...args: unknown[]) {
    return reactiveReadArray(this).concat(
      ...args.map(x => (isArray(x) ? reactiveReadArray(x) : x)),
    )
  },

  entries() {
    const wrap = getWrapper(this)
    return iterator(this, 'entries', (value: [number, unknown]) => {
      value[1] = wrap(value[1])
      return value
    })
  },

  every(
    fn: (item: unknown, index: number, array: unknown[]) => unknown,
    thisArg?: unknown,
  ) {
    return apply(this, 'every', fn, thisArg, undefined, arguments)
  },

  filter(
    fn: (item: unknown, index: number, array: unknown[]) => unknown,
    thisArg?: unknown,
  ) {
    return apply(
      this,
      'filter',
      fn,
      thisArg,
      v => v.map(getWrapper(this)),
      arguments,
    )
  },

  find(
    fn: (item: unknown, index: number, array: unknown[]) => boolean,
    thisArg?: unknown,
  ) {
    return apply(
      this,
      'find',
      fn,
      thisArg,
      // only the found item is wrapped, so read the flags only then
      item => getWrapper(this)(item),
      arguments,
    )
  },

  findIndex(
    fn: (item: unknown, index: number, array: unknown[]) => boolean,
    thisArg?: unknown,
  ) {
    return apply(this, 'findIndex', fn, thisArg, undefined, arguments)
  },

  findLast(
    fn: (item: unknown, index: number, array: unknown[]) => boolean,
    thisArg?: unknown,
  ) {
    return apply(
      this,
      'findLast',
      fn,
      thisArg,
      // only the found item is wrapped, so read the flags only then
      item => getWrapper(this)(item),
      arguments,
    )
  },

  findLastIndex(
    fn: (item: unknown, index: number, array: unknown[]) => boolean,
    thisArg?: unknown,
  ) {
    return apply(this, 'findLastIndex', fn, thisArg, undefined, arguments)
  },

  // flat, flatMap could benefit from ARRAY_ITERATE but are not straight-forward to implement

  forEach(
    fn: (item: unknown, index: number, array: unknown[]) => unknown,
    thisArg?: unknown,
  ) {
    return apply(this, 'forEach', fn, thisArg, undefined, arguments)
  },

  includes(...args: unknown[]) {
    return searchProxy(this, 'includes', args)
  },

  indexOf(...args: unknown[]) {
    return searchProxy(this, 'indexOf', args)
  },

  join(separator?: string) {
    return reactiveReadArray(this).join(separator)
  },

  // keys() iterator only reads `length`, no optimization required

  lastIndexOf(...args: unknown[]) {
    return searchProxy(this, 'lastIndexOf', args)
  },

  map(
    fn: (item: unknown, index: number, array: unknown[]) => unknown,
    thisArg?: unknown,
  ) {
    return apply(this, 'map', fn, thisArg, undefined, arguments)
  },

  pop() {
    return noTracking(this, 'pop')
  },

  push(...args: unknown[]) {
    return noTracking(this, 'push', args)
  },

  reduce(
    fn: (
      acc: unknown,
      item: unknown,
      index: number,
      array: unknown[],
    ) => unknown,
    ...args: unknown[]
  ) {
    return reduce(this, 'reduce', fn, args)
  },

  reduceRight(
    fn: (
      acc: unknown,
      item: unknown,
      index: number,
      array: unknown[],
    ) => unknown,
    ...args: unknown[]
  ) {
    return reduce(this, 'reduceRight', fn, args)
  },

  shift() {
    return noTracking(this, 'shift')
  },

  // slice could use ARRAY_ITERATE but also seems to beg for range tracking

  some(
    fn: (item: unknown, index: number, array: unknown[]) => unknown,
    thisArg?: unknown,
  ) {
    return apply(this, 'some', fn, thisArg, undefined, arguments)
  },

  splice(...args: unknown[]) {
    return noTracking(this, 'splice', args)
  },

  toReversed() {
    // @ts-expect-error user code may run in es2016+
    return reactiveReadArray(this).toReversed()
  },

  toSorted(comparer?: (a: unknown, b: unknown) => number) {
    // @ts-expect-error user code may run in es2016+
    return reactiveReadArray(this).toSorted(comparer)
  },

  toSpliced(...args: unknown[]) {
    // @ts-expect-error user code may run in es2016+
    return (reactiveReadArray(this).toSpliced as any)(...args)
  },

  unshift(...args: unknown[]) {
    return noTracking(this, 'unshift', args)
  },

  values() {
    return iterator(this, 'values', getWrapper(this))
  },
}

// instrument iterators to take ARRAY_ITERATE dependency
function iterator(
  self: unknown[],
  method: keyof Array<unknown>,
  wrapValue: (value: any) => unknown,
) {
  // note that taking ARRAY_ITERATE dependency here is not strictly equivalent
  // to calling iterate on the proxied array.
  // creating the iterator does not access any array property:
  // it is only when .next() is called that length and indexes are accessed.
  // pushed to the extreme, an iterator could be created in one effect scope,
  // partially iterated in another, then iterated more in yet another.
  // given that JS iterator can only be read once, this doesn't seem like
  // a plausible use-case, so this tracking simplification seems ok.
  const arr = shallowReadArray(self)
  const methodFn = arr[method] as any
  const iter = methodFn.call(arr) as IterableIterator<unknown> & {
    _next: IterableIterator<unknown>['next']
  }
  if (arr !== self && !isShallow(self)) {
    // #15643 an own `next` on a native array iterator permanently disables
    // V8's array iteration fast paths (spread, Array.from, etc.) for the whole
    // isolate, so it is wrapped instead. Checked on the iterator itself as
    // user-extended or cross-realm arrays can return native iterators too.
    if ((iter as any)[Symbol.toStringTag] === 'Array Iterator') {
      const wrapped = Object.create(Object.getPrototypeOf(iter))
      wrapped.next = () => wrapResult(iter.next(), wrapValue)
      if (methodFn !== arrayProto[method]) {
        Object.defineProperties(wrapped, {
          return: {
            get() {
              const fn = iter.return
              return typeof fn === 'function' ? fn.bind(iter) : fn
            },
          },
          throw: {
            get() {
              const fn = iter.throw
              return typeof fn === 'function' ? fn.bind(iter) : fn
            },
          },
        })
      }
      return wrapped
    }
    iter._next = iter.next
    iter.next = () => wrapResult(iter._next(), wrapValue)
  }
  return iter
}

function wrapResult(
  result: IteratorResult<unknown>,
  wrapValue: (value: any) => unknown,
) {
  if (!result.done) {
    result.value = wrapValue(result.value)
  }
  return result
}

// in the codebase we enforce es2016, but user code may run in environments
// higher than that
type ArrayMethods = keyof Array<any> | 'findLast' | 'findLastIndex'

const arrayProto = Array.prototype
// instrument functions that read (potentially) all items
// to take ARRAY_ITERATE dependency
function apply(
  self: unknown[],
  method: ArrayMethods,
  fn: (item: unknown, index: number, array: unknown[]) => unknown,
  thisArg?: unknown,
  wrappedRetFn?: (result: any) => unknown,
  args?: IArguments,
) {
  const arr = shallowReadArray(self)
  const needsWrap = arr !== self && !isShallow(self)
  // @ts-expect-error our code is limited to es2016 but user code is not
  const methodFn = arr[method]

  // #11759
  // If the method being called is from a user-extended Array, the arguments will be unknown
  // (unknown order and unknown parameter types). In this case, we skip the shallowReadArray
  // handling and directly call apply with self.
  if (methodFn !== arrayProto[method as any]) {
    const result = methodFn.apply(self, args)
    return needsWrap ? toReactive(result) : result
  }

  let wrappedFn = fn
  if (arr !== self) {
    if (needsWrap) {
      const wrap = getWrapper(self)
      wrappedFn = function (this: unknown, item, index) {
        return fn.call(this, wrap(item), index, self)
      }
    } else if (fn.length > 2) {
      wrappedFn = function (this: unknown, item, index) {
        return fn.call(this, item, index, self)
      }
    }
  }
  const result = methodFn.call(arr, wrappedFn, thisArg)
  return needsWrap && wrappedRetFn ? wrappedRetFn(result) : result
}

// instrument reduce and reduceRight to take ARRAY_ITERATE dependency
function reduce(
  self: unknown[],
  method: keyof Array<any>,
  fn: (acc: unknown, item: unknown, index: number, array: unknown[]) => unknown,
  args: unknown[],
) {
  const arr = shallowReadArray(self)
  const needsWrap = arr !== self && !isShallow(self)
  let wrappedFn = fn
  let wrapInitialAccumulator = false
  if (arr !== self) {
    if (needsWrap) {
      const wrap = getWrapper(self)
      wrapInitialAccumulator = args.length === 0
      wrappedFn = function (this: unknown, acc, item, index) {
        if (wrapInitialAccumulator) {
          wrapInitialAccumulator = false
          acc = wrap(acc)
        }
        return fn.call(this, acc, wrap(item), index, self)
      }
    } else if (fn.length > 3) {
      wrappedFn = function (this: unknown, acc, item, index) {
        return fn.call(this, acc, item, index, self)
      }
    }
  }
  const result = (arr[method] as any)(wrappedFn, ...args)
  // the callback did not run (one item, no initial value): wrap the result
  return wrapInitialAccumulator ? getWrapper(self)(result) : result
}

// instrument identity-sensitive methods to account for reactive proxies
function searchProxy(
  self: unknown[],
  method: keyof Array<any>,
  args: unknown[],
) {
  const arr = toRaw(self) as any
  track(arr, TrackOpTypes.ITERATE, ARRAY_ITERATE_KEY)
  // we run the method using the original args first (which may be reactive)
  const res = arr[method](...args)

  // if that didn't work, run it again using raw values.
  if ((res === -1 || res === false) && isProxy(args[0])) {
    args[0] = toRaw(args[0])
    return arr[method](...args)
  }

  return res
}

const unwrapArrayArg = (v: unknown) =>
  isObject(v) && !isShallow(v) && !isReadonly(v) ? toRaw(v) : v

const wrapArrayItem = (v: unknown) => (isRef(v) ? v : toReactive(v))

// instrument length-altering mutation methods to avoid length being tracked
// which leads to infinite loops in some cases (#2137)
function noTracking(
  self: unknown[],
  method: 'push' | 'pop' | 'shift' | 'unshift' | 'splice',
  args: unknown[] = [],
) {
  const raw = toRaw(self) as any[]
  const shallow = isShallow(self)
  const isSplice = method === 'splice'
  const argc = args.length
  if (
    self !== (shallow ? shallowReactiveMap : reactiveMap).get(raw as Target) ||
    raw.constructor !== Array ||
    raw[method] !== arrayProto[method] ||
    (isSplice &&
      (typeof args[0] !== 'number' ||
        (argc > 1 && typeof args[1] !== 'number')))
  ) {
    pauseTracking()
    startBatch()
    const res = (raw[method] as any).apply(self, args)
    endBatch()
    resetTracking()
    return res
  }

  // Fast path for standard reactive arrays: mutate raw target directly and
  // trigger subscribed deps once, avoiding O(N) proxy get/set/wrap traps.
  const oldLen = raw.length
  if (!shallow) {
    for (let i = isSplice ? 2 : 0; i < argc; i++) {
      args[i] = unwrapArrayArg(args[i])
    }
  }
  const res = (raw[method] as any)(...args)
  const newLen = raw.length

  if (method === 'push' && argc === 1) {
    trigger(raw, TriggerOpTypes.ADD, String(oldLen), args[0])
  } else if (newLen !== oldLen || (isSplice && res.length)) {
    let start = method === 'push' ? oldLen : method === 'pop' ? newLen : 0
    if (isSplice) {
      const n = Math.trunc(args[0] as number) || 0
      start = n < 0 ? Math.max(oldLen + n, 0) : Math.min(n, oldLen)
    }
    if (newLen !== oldLen) {
      triggerArrayRange(raw, start, oldLen, newLen)
    } else {
      startBatch()
      for (let i = 0; i < res.length; i++) {
        const newVal = raw[start + i]
        const oldVal = shallow ? res[i] : unwrapArrayArg(res[i])
        if (!(i in res) || hasChanged(newVal, oldVal)) {
          trigger(raw, TriggerOpTypes.SET, String(start + i), newVal, oldVal)
        }
      }
      endBatch()
    }
  }

  if (!shallow && isObject(res)) {
    if (isSplice) {
      for (let i = 0; i < res.length; i++) {
        if (i in res) res[i] = wrapArrayItem(res[i])
      }
    } else {
      return wrapArrayItem(res)
    }
  }
  return res
}
