import type { ObjectDirective, VNode } from '@vue/runtime-core'
import { patchStyle } from '../modules/style'

export const vShowOriginalDisplay: unique symbol = Symbol('_vod')

export const vShowHidden: unique symbol = Symbol('_vsh')

export interface VShowElement extends HTMLElement {
  // _vod = vue original display
  [vShowOriginalDisplay]?: string
  [vShowHidden]?: boolean
}

export const vShow: ObjectDirective<VShowElement> & { name: 'show' } = {
  // used for prop mismatch check during hydration
  name: 'show',
  beforeMount(el, { value }, vnode) {
    el[vShowOriginalDisplay] = resolveOriginalDisplay(el, vnode)
    const { transition } = vnode
    if (transition && value) {
      transition.beforeEnter(el)
    } else {
      setDisplay(el, value)
    }
  },
  mounted(el, { value }, { transition }) {
    if (transition && value) {
      transition.enter(el)
    }
  },
  updated(el, { value, oldValue }, { transition }) {
    if (!value === !oldValue) return
    if (transition) {
      if (value) {
        transition.beforeEnter(el)
        setDisplay(el, true)
        transition.enter(el)
      } else {
        transition.leave(el, () => {
          setDisplay(el, false)
        })
      }
    } else {
      setDisplay(el, value)
    }
  },
  beforeUnmount(el, { value }) {
    setDisplay(el, value)
  },
}

function setDisplay(el: VShowElement, value: unknown): void {
  el.style.display = value ? el[vShowOriginalDisplay]! : 'none'
  el[vShowHidden] = !value
}

let scratch: HTMLElement | undefined

export function resolveOriginalDisplay(
  el: VShowElement,
  { props }: VNode,
): string {
  let display = el.style.display
  const style = props && props.style
  if (display === 'none' && style) {
    // During hydration the server-rendered `display: none` from v-show has
    // replaced the authored display, so resolve it from the client style.
    patchStyle((scratch ||= document.createElement('div')), null, style)
    display = scratch.style.display
    scratch.style.cssText = ''
  }
  return display === 'none' ? '' : display
}

// SSR vnode transforms, only used when user includes client-oriented render
// function in SSR
export function initVShowForSSR(): void {
  vShow.getSSRProps = ({ value }) => {
    if (!value) {
      return { style: { display: 'none' } }
    }
  }
}
