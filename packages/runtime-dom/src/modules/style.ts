import { capitalize, hyphenate, isArray, isString } from '@vue/shared'
import { camelize, warn } from '@vue/runtime-core'
import {
  type VShowElement,
  vShowHidden,
  vShowOriginalDisplay,
} from '../directives/vShow'
import { CSS_VAR_TEXT } from '../helpers/useCssVars'

type Style = string | Record<string, string | string[]> | null

const displayRE = /(?:^|;)\s*display\s*:/i

export function patchStyle(el: Element, prev: Style, next: Style): void {
  const style = (el as HTMLElement).style
  const isCssString = isString(next)
  let hasControlledDisplay = false
  if (next && !isCssString) {
    if (prev) {
      if (!isString(prev)) {
        for (const key in prev) {
          if (next[key] == null) {
            setStyle(style, key, '')
          }
        }
      } else {
        for (const prevStyle of prev.split(';')) {
          const rawKey = prevStyle.slice(0, prevStyle.indexOf(':')).trim()
          // CSS property names are case-insensitive, but custom property
          // names are not, so only normalize the former. Without this a
          // previous string like `COLOR:red` is never cleared when the
          // next style is an object, because `COLOR` does not match a
          // property on the style declaration.
          const key = rawKey.startsWith('--') ? rawKey : rawKey.toLowerCase()
          if (key && next[key] == null) {
            setStyle(style, key, '')
          }
        }
      }
    }
    for (const key in next) {
      if (key.toLowerCase() === 'display') {
        hasControlledDisplay = true
      }
      const value = next[key]
      if (value != null) {
        if (
          !shouldPreserveTextareaResizeStyle(
            el,
            key,
            !isString(prev) && prev ? prev[key] : undefined,
            value,
          )
        ) {
          setStyle(style, key, value)
        }
      } else {
        setStyle(style, key, '')
      }
    }
  } else {
    if (isCssString) {
      if (prev !== next) {
        // #9821
        const cssVarText = (style as any)[CSS_VAR_TEXT]
        if (cssVarText) {
          ;(next as string) += ';' + cssVarText
        }
        style.cssText = next as string
      }
    } else if (prev) {
      el.removeAttribute('style')
    }
  }
  // indicates the element also has `v-show`.
  if (vShowOriginalDisplay in el) {
    // make v-show respect the current v-bind style display when shown
    if (!isCssString || prev !== next) {
      if (isCssString) {
        hasControlledDisplay = displayRE.test(next)
      }
      el[vShowOriginalDisplay] = hasControlledDisplay ? style.display : ''
    }
    // if v-show is in hidden state, v-show has higher priority
    if ((el as VShowElement)[vShowHidden]) {
      style.display = 'none'
    }
  }
}

const semicolonRE = /[^\\];\s*$/
const importantRE = /\s*!\s*important\s*$/i

function setStyle(
  style: CSSStyleDeclaration,
  name: string,
  val: string | string[],
) {
  if (isArray(val)) {
    val.forEach(v => setStyle(style, name, v))
  } else {
    if (val == null) val = ''
    if (__DEV__) {
      if (semicolonRE.test(val)) {
        warn(
          `Unexpected semicolon at the end of '${name}' style value: '${val}'`,
        )
      }
    }
    const isImportant = isString(val) && importantRE.test(val)
    if (name.startsWith('--')) {
      // custom property definition
      if (isImportant) {
        // !important
        style.setProperty(name, val.replace(importantRE, ''), 'important')
      } else {
        style.setProperty(name, val)
      }
    } else {
      const prefixed = autoPrefix(style, name)
      if (isImportant) {
        // !important
        style.setProperty(
          hyphenate(prefixed),
          val.replace(importantRE, ''),
          'important',
        )
      } else {
        style[prefixed as any] = val
      }
    }
  }
}

const prefixes = ['Webkit', 'Moz', 'ms']
const prefixCache: Record<string, string> = {}

function autoPrefix(style: CSSStyleDeclaration, rawName: string): string {
  const cached = prefixCache[rawName]
  if (cached) {
    return cached
  }
  let name = camelize(rawName)
  if (name !== 'filter' && name in style) {
    return (prefixCache[rawName] = name)
  }
  // CSS property names are case-insensitive, e.g. `COLOR` or
  // `MARGIN-RIGHT` in a style object should resolve like their
  // lowercase forms instead of falling through unmatched.
  const lowerName = camelize(rawName.toLowerCase())
  if (lowerName !== name && lowerName !== 'filter' && lowerName in style) {
    return (prefixCache[rawName] = lowerName)
  }
  name = capitalize(name)
  for (let i = 0; i < prefixes.length; i++) {
    const prefixed = prefixes[i] + name
    if (prefixed in style) {
      return (prefixCache[rawName] = prefixed)
    }
  }
  return rawName
}

/**
 * Browsers update textarea width/height directly during native resize.
 * Only special-case this common textarea path for now; other resize scenarios
 * still follow normal vnode style patching.
 */
function shouldPreserveTextareaResizeStyle(
  el: Element,
  key: string,
  prev: string | string[] | undefined,
  next: string | string[],
): boolean {
  return (
    (key === 'width' || key === 'height') &&
    prev === next &&
    isString(next) &&
    el.tagName === 'TEXTAREA'
  )
}
