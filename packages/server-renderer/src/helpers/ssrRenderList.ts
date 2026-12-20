import { isArray, isObject, isString } from '@vue/shared'
import {
  isReactive,
  isReadonly,
  isRef,
  isShallow,
  reactive,
  readonly,
  toRaw,
  warn,
} from '@vue/runtime-dom'

export function ssrRenderList(
  source: unknown,
  renderItem: (value: unknown, key: string | number, index?: number) => void,
): void {
  if (isArray(source) && isReactive(source)) {
    // read the raw array once instead of going through the proxy `get` trap
    // (track + reactive lookup) for `length` and every index. Mirrors
    // renderList() in runtime-core.
    const needsWrap = !isShallow(source)
    const isReadonlySource = isReadonly(source)
    const raw = toRaw(source) as unknown[]
    for (let i = 0, l = raw.length; i < l; i++) {
      const item = raw[i]
      renderItem(
        needsWrap && isObject(item)
          ? // same result as reading the index through the proxy: refs stored
            // in an array are returned as-is, not wrapped
            isRef(item)
            ? isReadonlySource
              ? readonly(item)
              : item
            : isReadonlySource
              ? readonly(reactive(item))
              : reactive(item)
          : item,
        i,
      )
    }
  } else if (isArray(source) || isString(source)) {
    for (let i = 0, l = source.length; i < l; i++) {
      renderItem(source[i], i)
    }
  } else if (typeof source === 'number') {
    if (!Number.isInteger(source) || source < 0) {
      if (__DEV__) {
        warn(
          `The v-for range expects a positive integer value but got ${source}.`,
        )
      }
      return
    }
    for (let i = 0; i < source; i++) {
      renderItem(i + 1, i)
    }
  } else if (isObject(source)) {
    if (source[Symbol.iterator as any]) {
      let i = 0
      for (const item of source as Iterable<any>) {
        renderItem(item, i++)
      }
    } else {
      const keys = Object.keys(source)
      for (let i = 0, l = keys.length; i < l; i++) {
        const key = keys[i]
        renderItem(source[key], key, i)
      }
    }
  }
}
