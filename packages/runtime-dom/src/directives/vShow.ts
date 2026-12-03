import type { ObjectDirective, VNode } from '@vue/runtime-core'
import { isArray, isString, normalizeStyle } from '@vue/shared'

export const vShowOriginalDisplay: unique symbol = Symbol('_vod')
export const vShowHidden: unique symbol = Symbol('_vsh')

export interface VShowElement extends HTMLElement {
  // _vod = vue original display
  [vShowOriginalDisplay]: string
  [vShowHidden]: boolean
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
  el.style.display = value ? el[vShowOriginalDisplay] : 'none'
  el[vShowHidden] = !value
}

let scratchStyle: CSSStyleDeclaration | undefined

function resolveOriginalDisplay(el: VShowElement, vnode: VNode): string {
  const display = el.style.display
  if (display !== 'none') {
    return display
  }
  // During hydration, the server renders v-show as an inline `display: none`,
  // which overrides and therefore drops the display from the client-side
  // style. Resolve the authored value the same way patchStyle applies it and
  // use the value the browser accepts, so it can be restored when the element
  // is shown again.
  const clientStyle = vnode.props && vnode.props.style
  if (clientStyle != null) {
    scratchStyle ||= document.createElement('div').style
    scratchStyle.cssText = ''
    if (isString(clientStyle)) {
      // handles duplicate declarations, priorities and property casing the
      // same way the browser does for the string style path in patchStyle
      scratchStyle.cssText = clientStyle
    } else {
      const normalized = normalizeStyle(clientStyle)
      if (normalized && !isString(normalized)) {
        const raw: unknown = normalized.display
        const values: unknown[] = isArray(raw) ? raw : [raw]
        for (const item of values) {
          if (isString(item)) {
            // mirror the priority handling of setStyle in modules/style.ts
            const importantRE = /\s*!important$/
            if (importantRE.test(item)) {
              scratchStyle.setProperty(
                'display',
                item.replace(importantRE, ''),
                'important',
              )
            } else {
              scratchStyle.display = item
            }
          }
        }
      }
    }
    return scratchStyle.display === 'none' ? '' : scratchStyle.display
  }
  return ''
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
