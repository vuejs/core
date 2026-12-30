import { type ShallowRef, readonly, shallowRef } from '@vue/reactivity'
import { type Data, getCurrentInstance } from '../component'
import { warn } from '../warning'
import { EMPTY_OBJ } from '@vue/shared'

export const knownTemplateRefs: WeakSet<ShallowRef> = new WeakSet()

export type TemplateRef<T = unknown> = Readonly<ShallowRef<T | null>>

/**
 * Returns a readonly shallow ref that is kept in sync with the template ref
 * registered under the given key.
 *
 * The ref is populated after the component mounts and is reset to `null` when
 * the referenced element or component is unmounted. When the same key is used
 * on multiple nodes inside a `v-for`, the value is an array of the referenced
 * nodes.
 *
 * Template refs are registered with the component whose render function owns
 * the vnode. A ref in slot content therefore belongs to the component that
 * renders the slot content, not to the component that declares the slot;
 * `useTemplateRef` in the slot owner will not observe it.
 *
 * @param key - The template ref key, matching the `ref="..."` attribute.
 *
 * @see {@link https://vuejs.org/api/composition-api-helpers.html#usetemplateref}
 */
export function useTemplateRef<T = unknown, Keys extends string = string>(
  key: Keys,
): TemplateRef<T> {
  const i = getCurrentInstance()
  const r = shallowRef(null)
  if (i) {
    const refs = i.refs === EMPTY_OBJ ? (i.refs = {}) : i.refs
    if (__DEV__ && isTemplateRefKey(refs, key)) {
      warn(`useTemplateRef('${key}') already exists.`)
    } else {
      Object.defineProperty(refs, key, {
        enumerable: true,
        get: () => r.value,
        set: val => (r.value = val),
      })
    }
  } else if (__DEV__) {
    warn(
      `useTemplateRef() is called when there is no active component ` +
        `instance to be associated with.`,
    )
  }
  const ret = __DEV__ ? readonly(r) : r
  if (__DEV__) {
    knownTemplateRefs.add(ret)
  }
  return ret
}

export function isTemplateRefKey(refs: Data, key: string): boolean {
  let desc: PropertyDescriptor | undefined
  return !!(
    (desc = Object.getOwnPropertyDescriptor(refs, key)) && !desc.configurable
  )
}
