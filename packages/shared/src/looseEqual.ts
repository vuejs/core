import {
  hasOwn,
  isArray,
  isObject,
  isSymbol,
  objectToString,
  toTypeString,
} from './general'

type ComparisonState = [Map<any, any>, Map<any, any>]

function createSeen(a: any, b: any): ComparisonState {
  return [new Map([[a, b]]), new Map([[b, a]])]
}

function looseCompareArrays(a: any[], b: any[], seen?: ComparisonState) {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const aVal = a[i]
    const bVal = b[i]
    if (aVal !== bVal) {
      if (!seen && isObject(aVal) && isObject(bVal)) {
        seen = createSeen(a, b)
      }
      if (!looseEqual(aVal, bVal, seen)) {
        return false
      }
    }
  }
  return true
}

function looseCompareCollections(
  a: Map<any, any> | Set<any>,
  b: Map<any, any> | Set<any>,
  seen: ComparisonState,
) {
  if (a.size !== b.size) return false
  const candidates = Array.from(b)
  const matched = new Uint8Array(candidates.length)
  for (const item of a) {
    let index = -1
    for (let i = 0; i < candidates.length; i++) {
      if (!matched[i] && looseEqual(item, candidates[i], seen)) {
        index = i
        break
      }
    }
    if (index < 0) return false
    matched[index] = 1
  }
  return true
}

function looseCompareObjects(a: any, b: any, seen?: ComparisonState) {
  const isPlain =
    Object.getPrototypeOf(a) === Object.prototype &&
    Object.getPrototypeOf(b) === Object.prototype
  if (!isPlain) {
    const aType = toTypeString(a)
    const bType = toTypeString(b)
    if (aType === '[object Date]' || bType === '[object Date]') {
      return aType === bType ? a.getTime() === b.getTime() : false
    }
    if (
      aType === '[object Map]' ||
      bType === '[object Map]' ||
      aType === '[object Set]' ||
      bType === '[object Set]'
    ) {
      return aType === bType
        ? looseCompareCollections(a, b, seen || createSeen(a, b))
        : false
    }
  }
  if (Object.keys(a).length !== Object.keys(b).length) {
    return false
  }
  for (const key in a) {
    const aHasKey = hasOwn(a, key)
    const bHasKey = hasOwn(b, key)
    if (aHasKey !== bHasKey) {
      return false
    }
    const aVal = a[key]
    const bVal = b[key]
    if (aVal !== bVal) {
      if (!seen && isObject(aVal) && isObject(bVal)) {
        seen = createSeen(a, b)
      }
      if (!looseEqual(aVal, bVal, seen)) {
        return false
      }
    }
  }
  if (
    isPlain &&
    a.toString === objectToString &&
    b.toString === objectToString &&
    !(Symbol.toPrimitive in a) &&
    !(Symbol.toPrimitive in b) &&
    !(Symbol.toStringTag in a) &&
    !(Symbol.toStringTag in b)
  ) {
    return true
  }
  return toComparableString(a) === toComparableString(b)
}

function looseCompareNested(
  a: any,
  b: any,
  seen: ComparisonState,
  compare: (a: any, b: any, seen: ComparisonState) => boolean,
) {
  const [seenA, seenB] = seen
  if (seenA.has(a) || seenB.has(b)) {
    return seenA.get(a) === b && seenB.get(b) === a
  }
  seenA.set(a, b)
  seenB.set(b, a)
  const equal = compare(a, b, seen)
  seenA.delete(a)
  seenB.delete(b)
  return equal
}

export function looseEqual(a: any, b: any, seen?: ComparisonState): boolean {
  if (a === b) return true
  const aIsObj = isObject(a)
  const bIsObj = isObject(b)
  if (!aIsObj || !bIsObj) {
    return aIsObj || bIsObj || isSymbol(a) || isSymbol(b)
      ? false
      : String(a) === String(b)
  }
  const aIsArr = isArray(a)
  const bIsArr = isArray(b)
  if (aIsArr || bIsArr) {
    if (!aIsArr || !bIsArr) return false
    return seen
      ? looseCompareNested(a, b, seen, looseCompareArrays)
      : looseCompareArrays(a, b)
  }
  return seen
    ? looseCompareNested(a, b, seen, looseCompareObjects)
    : looseCompareObjects(a, b)
}

export function looseIndexOf(arr: any[], val: any): number {
  return arr.findIndex(item => looseEqual(item, val))
}

function toComparableString(value: any): string {
  // Only supply a default for prototype-less objects without conversion methods.
  return Object.getPrototypeOf(value) === null &&
    value[Symbol.toPrimitive] == null &&
    typeof value.toString !== 'function' &&
    typeof value.valueOf !== 'function'
    ? toTypeString(value)
    : String(value)
}
