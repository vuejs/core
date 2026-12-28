import { hyphenate, isArray, isObject, isString } from './general'

export type NormalizedStyle = Record<
  string,
  string | number | (string | number)[]
>

export function normalizeStyle(
  value: unknown,
): NormalizedStyle | string | undefined {
  if (isArray(value)) {
    const res: NormalizedStyle = {}
    for (let i = 0; i < value.length; i++) {
      const item = value[i]
      const normalized = isString(item)
        ? parseStringStyle(item)
        : (normalizeStyle(item) as NormalizedStyle)
      if (normalized) {
        for (const key in normalized) {
          res[key] = normalized[key]
        }
      }
    }
    return res
  } else if (isString(value) || isObject(value)) {
    return value
  }
}

const listDelimiterRE = /;(?![^(]*\))/g
const propertyDelimiterRE = /:([^]+)/
// Match strings and escapes first to preserve comment-like text in CSS values.
const styleCommentRE =
  /"(?:[^"\\]|\\[^])*"|'(?:[^'\\]|\\[^])*'|\\[^]|\/\*[^]*?\*\//g

export function parseStringStyle(cssText: string): NormalizedStyle {
  const ret: NormalizedStyle = {}
  cssText
    .replace(styleCommentRE, match => (match.startsWith('/*') ? '' : match))
    .split(listDelimiterRE)
    .forEach(item => {
      if (item) {
        const tmp = item.split(propertyDelimiterRE)
        tmp.length > 1 && (ret[tmp[0].trim()] = tmp[1].trim())
      }
    })
  return ret
}

// hyphenate() does not add a dash before the first letter, so camelCase
// vendor-prefixed keys (e.g. WebkitLineClamp, msTransform) need it restored
const vendorPrefixRE = /^(?:webkit|moz|ms)-/

export function stringifyStyle(
  styles: NormalizedStyle | string | undefined,
): string {
  if (!styles) return ''
  if (isString(styles)) return styles

  let ret = ''
  for (const key in styles) {
    const value = styles[key]
    let normalizedKey = key.startsWith(`--`) ? key : hyphenate(key)
    if (vendorPrefixRE.test(normalizedKey)) {
      normalizedKey = `-${normalizedKey}`
    }
    if (isArray(value)) {
      // array values are CSS fallbacks, e.g.
      // { display: ['-webkit-box', 'flex'] }
      const start = ret.length
      for (let i = 0; i < value.length; i++) {
        const v = value[i]
        if (v === '' || (v == null && i in value)) {
          // Empty CSS declarations cannot clear preceding fallbacks.
          ret = ret.slice(0, start)
        } else if (isString(v) || typeof v === 'number') {
          ret += `${normalizedKey}:${v};`
        }
      }
    } else if (isString(value) || typeof value === 'number') {
      // only render valid values
      ret += `${normalizedKey}:${value};`
    }
  }
  return ret
}

export function normalizeClass(value: unknown): string {
  let res = ''
  if (isString(value)) {
    return value.trim()
  } else if (isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const normalized = normalizeClass(value[i])
      if (normalized) {
        res = res ? res + ' ' + normalized : normalized
      }
    }
  } else if (isObject(value)) {
    for (const name in value) {
      if (value[name]) {
        res = res ? res + ' ' + name : name
      }
    }
    return res.trim()
  }
  return res
}

export function normalizeProps(
  props: Record<string, any> | null,
): Record<string, any> | null {
  if (!props) return null
  let { class: klass, style } = props
  if (klass && !isString(klass)) {
    props.class = normalizeClass(klass)
  }
  if (style) {
    props.style = normalizeStyle(style)
  }
  return props
}
