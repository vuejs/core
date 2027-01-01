import { hyphenate, isArray, isObject, isString } from './general'

export type NormalizedStyle = Record<string, string | number>

export function normalizeStyle(
  value: unknown,
): NormalizedStyle | string | undefined {
  if (isArray(value)) {
    const res: NormalizedStyle = {}
    for (let i = 0; i < value.length; i++) {
      const item = value[i]
      if (!item) continue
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
const quoteOrEscapeRE = /["'\\]/
// Match strings and escapes first to preserve comment-like text in CSS values.
const styleCommentRE =
  /"(?:[^"\\]|\\[^])*"|'(?:[^'\\]|\\[^])*'|\\[^]|\/\*[^]*?\*\//g

function stripStyleComments(cssText: string): string {
  return cssText.includes('/*')
    ? cssText.replace(styleCommentRE, match =>
        match.startsWith('/*') ? '' : match,
      )
    : cssText
}

function splitStyleDeclarations(cssText: string): string[] {
  if (!quoteOrEscapeRE.test(cssText)) {
    return cssText.includes(')')
      ? cssText.split(listDelimiterRE)
      : cssText.split(';')
  }
  // Only a `;` outside of strings and parentheses ends a declaration, e.g.
  // `--sep: ';'` or `content: ':)'`.
  const declarations: string[] = []
  let start = 0
  let parens = 0
  let quote = ''
  for (let i = 0; i < cssText.length; i++) {
    const char = cssText[i]
    if (char === '\\') {
      i++
    } else if (quote) {
      // As in CSS, a line break ends a string which is not closed
      if (char === quote || char === '\n') quote = ''
    } else if (char === '"' || char === "'") {
      quote = char
    } else if (char === '(') {
      parens++
    } else if (char === ')') {
      if (parens) parens--
    } else if (char === ';' && !parens) {
      declarations.push(cssText.slice(start, i))
      start = i + 1
    }
  }
  declarations.push(cssText.slice(start))
  return declarations
}

export function parseStringStyle(cssText: string): NormalizedStyle {
  const ret: NormalizedStyle = {}
  const declarations = splitStyleDeclarations(stripStyleComments(cssText))
  for (let i = 0; i < declarations.length; i++) {
    const item = declarations[i]
    const colonIndex = item.indexOf(':')
    if (colonIndex === -1 || colonIndex === item.length - 1) continue
    const name = item.slice(0, colonIndex).trim()
    const value = item.slice(colonIndex + 1).trim()
    ret[name] = value
  }
  return ret
}

// hyphenate() does not add a dash before the first letter, so camelCase
// vendor-prefixed keys (e.g. WebkitLineClamp, msTransform) need it restored
function isVendorPrefixed(key: string): boolean {
  return (
    key.startsWith('webkit-') || key.startsWith('moz-') || key.startsWith('ms-')
  )
}

export function stringifyStyle(
  styles: NormalizedStyle | string | undefined,
): string {
  if (!styles) return ''
  if (isString(styles)) return styles

  let ret = ''
  for (const key in styles) {
    const value = styles[key]
    if (isString(value) || typeof value === 'number') {
      let normalizedKey = key.startsWith(`--`) ? key : hyphenate(key)
      if (isVendorPrefixed(normalizedKey)) {
        normalizedKey = `-${normalizedKey}`
      }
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
