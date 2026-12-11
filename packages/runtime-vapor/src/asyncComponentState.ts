import type { Block } from './block'
import type { VaporComponentInstance } from './component'
import { DYNAMIC } from './fragmentFlags'

// Set by defineVaporAsyncComponent. Applications without async components
// leave it false, so the wrapper-aware branches tree-shake out.
export let isAsyncComponentEnabled = false

export function enableAsyncComponent(): void {
  isAsyncComponentEnabled = true
}

export function getAsyncWrapperInner(
  instance: VaporComponentInstance,
): Block | undefined {
  const frag = instance.block as any
  if (
    frag &&
    frag.__vf & DYNAMIC &&
    frag.current !== undefined &&
    instance.type.__asyncResolved
  ) {
    return frag.nodes
  }
}
