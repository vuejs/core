import {
  camelize,
  escapeHtml,
  isArray,
  isObject,
  isRenderableAttrValue,
  isSVGTag,
  stringifyStyle,
} from '@vue/shared'
import {
  includeBooleanAttr,
  isBooleanAttr,
  isOn,
  isSSRSafeAttrName,
  isString,
  makeMap,
  normalizeClass,
  normalizeCssVarValue,
  normalizeStyle,
  propsToAttrMap,
} from '@vue/shared'

// leading comma for empty string ""
const shouldIgnoreProp = /*@__PURE__*/ makeMap(
  `,key,ref,innerHTML,textContent,ref_key,ref_for`,
)

// Non-event props declared by runtime-dom's TransitionGroup. Keep in sync with
// its props declaration; ssrTransitionGroup.spec.ts derives cases from it.
// `mode` is not declared by TransitionGroup and must remain a fallthrough attr.
const isTransitionGroupProp = /*@__PURE__*/ makeMap(
  'tag,moveClass,name,appear,persisted,css,type,duration,' +
    'enterFromClass,enterActiveClass,enterToClass,' +
    'appearFromClass,appearActiveClass,appearToClass,' +
    'leaveFromClass,leaveActiveClass,leaveToClass',
)

export function ssrRenderAttrs(
  props: Record<string, unknown>,
  tag?: string,
  isTransitionGroup?: boolean,
): string {
  let ret = ''
  for (let key in props) {
    if (
      shouldIgnoreProp(key) ||
      isOn(key) ||
      (tag === 'textarea' && key === 'value') ||
      (isTransitionGroup && isTransitionGroupProp(camelize(key))) ||
      // force as property (not rendered in SSR)
      key.startsWith('.')
    ) {
      continue
    }
    const value = props[key]
    // force as attribute
    if (key.startsWith('^')) key = key.slice(1)
    if (key === 'class') {
      ret += ` class="${ssrRenderClass(value)}"`
    } else if (key === 'style') {
      ret += ` style="${ssrRenderStyle(value)}"`
    } else if (key === 'className') {
      // className should not go through ssrRenderClass which normalizes non-string
      // values into strings. it should coerce directly into strings
      if (value != null) {
        ret += ` class="${escapeHtml(String(value))}"`
      }
    } else {
      ret += ssrRenderDynamicAttr(key, value, tag)
    }
  }
  return ret
}

// render an attr with dynamic (unknown) key.
export function ssrRenderDynamicAttr(
  key: string,
  value: unknown,
  tag?: string,
): string {
  if (!isRenderableAttrValue(value)) {
    return ``
  }
  const attrKey =
    tag && (tag.indexOf('-') > 0 || isSVGTag(tag))
      ? key // preserve raw name on custom elements and svg
      : propsToAttrMap[key] || key.toLowerCase()
  if (
    isBooleanAttr(attrKey) ||
    (attrKey === 'hidden' &&
      (typeof value === 'boolean' || typeof value === 'number'))
  ) {
    return includeBooleanAttr(value) ? ` ${attrKey}` : ``
  } else if (isSSRSafeAttrName(attrKey)) {
    return value === '' ? ` ${attrKey}` : ` ${attrKey}="${escapeHtml(value)}"`
  } else {
    console.warn(
      `[@vue/server-renderer] Skipped rendering unsafe attribute name: ${attrKey}`,
    )
    return ``
  }
}

// Render a v-bind attr with static key. The key is pre-processed at compile
// time and we only need to check and escape value.
export function ssrRenderAttr(key: string, value: unknown): string {
  if (!isRenderableAttrValue(value)) {
    return ``
  }
  return ` ${key}="${escapeHtml(value)}"`
}

export function ssrRenderClass(raw: unknown): string {
  return escapeHtml(normalizeClass(raw))
}

export function ssrRenderStyle(raw: unknown): string {
  if (!raw) {
    return ''
  }
  if (isString(raw)) {
    return escapeHtml(raw)
  }
  const styles = normalizeStyle(ssrResetCssVars(raw))
  return escapeHtml(stringifyStyle(styles))
}

function hasCssVars(raw: Record<string, unknown>) {
  for (const key in raw) {
    if (key.startsWith(':--')) {
      return true
    }
  }
  return false
}

function ssrResetCssVars(raw: unknown) {
  if (!isArray(raw) && isObject(raw) && hasCssVars(raw)) {
    const res: Record<string, unknown> = {}
    for (const key in raw) {
      // `:` prefixed keys are coming from `ssrCssVars`
      if (key.startsWith(':--')) {
        res[key.slice(1)] = normalizeCssVarValue(raw[key])
      } else {
        res[key] = raw[key]
      }
    }
    return res
  }
  return raw
}
