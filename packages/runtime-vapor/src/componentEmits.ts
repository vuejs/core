import {
  type ObjectEmitsOptions,
  baseEmit,
  defaultPropGetter,
} from '@vue/runtime-dom'
import type { VaporComponent, VaporComponentInstance } from './component'
import { getRawProp } from './componentProps'
import { EMPTY_OBJ, isArray } from '@vue/shared'
import { isInteropEnabled } from './vdomInteropState'

/**
 * The logic from core isn't too reusable so it's better to duplicate here
 */
export function normalizeEmitsOptions(
  comp: VaporComponent,
): ObjectEmitsOptions | null {
  const cached = comp.__emitsOptions
  if (cached) return cached

  const raw = comp.emits
  if (!raw) return null

  let normalized: ObjectEmitsOptions
  if (isArray(raw)) {
    normalized = {}
    for (const key of raw) normalized[key] = null
  } else {
    normalized = raw
  }

  return (comp.__emitsOptions = normalized)
}

const vaporPropGetter = (instance: Record<string, any>, key: string): unknown =>
  getRawProp(instance as VaporComponentInstance, key)

export function emit(
  instance: VaporComponentInstance,
  event: string,
  ...rawArgs: any[]
): void {
  const vnode = isInteropEnabled && instance.interopVNode
  if (vnode) {
    baseEmit(
      instance,
      vnode.props || EMPTY_OBJ,
      defaultPropGetter,
      event,
      ...rawArgs,
    )
  } else {
    baseEmit(instance, instance, vaporPropGetter, event, ...rawArgs)
  }
}
