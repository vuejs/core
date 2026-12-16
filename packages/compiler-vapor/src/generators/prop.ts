import {
  NewlineType,
  type SimpleExpressionNode,
  advancePositionWithClone,
  createSimpleExpression,
  isSimpleIdentifier,
} from '@vue/compiler-dom'
import type { CodegenContext } from '../generate'
import {
  IRDynamicPropsKind,
  type IRProp,
  type SetDynamicPropsIRNode,
  type SetPropIRNode,
  type SyncSelectValueIRNode,
  type VaporHelper,
} from '../ir'
import { genExpression } from './expression'
import { genEventHandler } from './event'
import {
  type CodeFragment,
  DELIMITERS_ARRAY,
  DELIMITERS_OBJECT,
  NEWLINE,
  genCall,
  genMulti,
  genOnce,
  getParserOptions,
} from './utils'
import {
  camelize,
  canSetValueDirectly,
  capitalize,
  extend,
  hyphenate,
  isIntegerKey,
  isOn,
  normalizeClass,
  shouldSetAsAttr,
  toHandlerKey,
} from '@vue/shared'
import { getLiteralExpressionValue, isConstantBinding } from '../utils'
import { parseExpression } from '@babel/parser'
import type {
  ConditionalExpression,
  Expression,
  ObjectExpression,
  ObjectProperty,
} from '@babel/types'

export type HelperConfig = {
  name: VaporHelper
  needKey?: boolean
  isSVG?: boolean
  acceptRoot?: boolean
}

// this should be kept in sync with runtime-vapor/src/dom/prop.ts
const helpers = {
  setElementText: { name: 'setElementText' },
  setHtml: { name: 'setHtml' },
  setClass: { name: 'setClass' },
  setClassName: { name: 'setClassName' },
  setStyle: { name: 'setStyle' },
  setValue: { name: 'setValue' },
  setAttr: { name: 'setAttr', needKey: true },
  setProp: { name: 'setProp', needKey: true },
  setDOMProp: { name: 'setDOMProp', needKey: true },
} as const satisfies Partial<Record<VaporHelper, HelperConfig>>

// only the static key prop will reach here
export function genSetProp(
  oper: SetPropIRNode,
  context: CodegenContext,
): CodeFragment[] {
  const { helper } = context
  const {
    prop: { key, modifier },
    tag,
    isSVG,
  } = oper
  if (!modifier && isOn(key.content)) {
    return genSetListener(oper, context)
  }
  if (oper.classToggle) {
    const className = genSetClassName(oper, context)
    if (className) return className
  }
  const resolvedHelper = getRuntimeHelper(tag, isSVG, key.content, modifier)
  const propValue = genPropValue(oper.prop, context)
  const call = genCall(
    [helper(resolvedHelper.name), null],
    `n${oper.element}`,
    resolvedHelper.needKey ? genExpression(key, context) : false,
    propValue,
    resolvedHelper.isSVG && 'true',
  )
  return [NEWLINE, oper.once ? genOnce(call, context) : call]
}

const optionsModifierRE = /(Once|Passive|Capture)$/
const optionsModifierEventRE = /^on:?(?:Once|Passive|Capture)$/

// `:onXxx` binds a listener whose handler is the bound value (a function, an
// array of functions or nullish), like vdom's patchProp
function genSetListener(
  oper: SetPropIRNode,
  context: CodegenContext,
): CodeFragment[] {
  const { helper } = context
  const { element, effect, prop } = oper
  const value = genPropValue(prop, context)
  if (effect) {
    // re-bound by the effect through the element's invoker for the key
    return [
      NEWLINE,
      genCall(
        helper('setListener'),
        `n${element}`,
        JSON.stringify(prop.key.content),
        value,
      ),
    ]
  }
  // a constant handler is attached once; the event name is derived like the
  // runtime's parseEventName
  let name = prop.key.content
  const options: CodeFragment[][] = []
  let m
  while (
    (m = name.match(optionsModifierRE)) &&
    !optionsModifierEventRE.test(name)
  ) {
    name = name.slice(0, name.length - m[1].length)
    options.push([`${m[1].toLowerCase()}: true`])
  }
  const event = name[2] === ':' ? name.slice(3) : hyphenate(name.slice(2))
  return [
    NEWLINE,
    genCall(
      helper('on'),
      `n${element}`,
      JSON.stringify(event),
      value,
      options.length ? genMulti(DELIMITERS_OBJECT, ...options) : undefined,
    ),
  ]
}

interface ClassNameEntry {
  className: string
  altClassName?: string
  condition?: SimpleExpressionNode
  negate?: boolean
  value?: boolean
}

interface ClassNameInfo {
  prefix: string
  suffix: string
  entries: ClassNameEntry[]
}

// Runtime uses signed bitwise shifts when iterating fragments, so 31 entries
// is the largest safe flag set (1 << 30).
const MAX_CLASS_NAME_ENTRIES = 31

function genSetClassName(
  oper: SetPropIRNode,
  context: CodegenContext,
): CodeFragment[] | undefined {
  const info = resolveClassName(oper.prop.values, context)
  if (!info) return

  const { helper } = context
  let dynamicIndex = -1
  let dynamicCount = 0
  for (let i = 0; i < info.entries.length; i++) {
    if (info.entries[i].condition) {
      dynamicIndex = i
      dynamicCount++
    }
  }

  if (dynamicCount <= 1) {
    let before = info.prefix
    let after = ''
    for (let i = 0; i < info.entries.length; i++) {
      const entry = info.entries[i]
      if (entry.value) {
        if (dynamicCount === 0 || i < dynamicIndex) {
          before = appendClass(before, entry.className)
        } else {
          after = appendClass(after, entry.className)
        }
      }
    }
    after = appendClass(after, info.suffix)

    let valueFrag: CodeFragment[]
    if (dynamicCount === 0) {
      valueFrag = [JSON.stringify(appendClass(before, after))]
    } else {
      const entry = info.entries[dynamicIndex]
      const whenTrue = appendClass(appendClass(before, entry.className), after)
      const whenFalse = appendClass(
        appendClass(before, entry.altClassName || ''),
        after,
      )
      const consequent = entry.negate ? whenFalse : whenTrue
      const alternate = entry.negate ? whenTrue : whenFalse
      valueFrag = [
        '(',
        genExpression(entry.condition!, context),
        `) ? ${JSON.stringify(consequent)} : ${JSON.stringify(alternate)}`,
      ]
    }
    const call = genCall(
      helper('setClass'),
      `n${oper.element}`,
      valueFrag,
      oper.isSVG ? 'true' : 'false',
      'true',
    )
    return [NEWLINE, oper.once ? genOnce(call, context) : call]
  }

  if (oper.isSVG) return

  let prefix = info.prefix
  let suffix = info.suffix
  const activeEntries: ClassNameEntry[] = []
  for (const entry of info.entries) {
    if (entry.altClassName !== undefined) return
    if (entry.value !== false) activeEntries.push(entry)
  }
  while (activeEntries.length && activeEntries[0].value) {
    prefix = appendClass(prefix, activeEntries.shift()!.className)
  }
  let trailing = ''
  while (
    activeEntries.length &&
    activeEntries[activeEntries.length - 1].value
  ) {
    trailing = appendClass(activeEntries.pop()!.className, trailing)
  }
  suffix = appendClass(trailing, suffix)

  if (activeEntries.length > MAX_CLASS_NAME_ENTRIES) return

  const flags = genClassFlags(activeEntries, context)
  const classFragments = activeEntries.map(entry =>
    JSON.stringify(` ${entry.className}`),
  )

  return [
    NEWLINE,
    genCall(
      // Use an empty prefix placeholder so suffix can be emitted alone.
      [helper('setClassName'), '""'],
      `n${oper.element}`,
      flags,
      genMulti(DELIMITERS_ARRAY, ...classFragments),
      prefix && JSON.stringify(prefix),
      suffix && JSON.stringify(suffix),
    ),
  ]
}

export function canToggleToEmptyClass(values: SimpleExpressionNode[]): boolean {
  const info = resolveClassName(values)
  return (
    !!info &&
    !info.prefix &&
    !info.suffix &&
    info.entries.every(entry => !entry.value && entry.altClassName == null)
  )
}

function resolveClassName(
  values: SimpleExpressionNode[],
  context?: CodegenContext,
): ClassNameInfo | undefined {
  let prefix = ''
  let suffix = ''
  const entries: ClassNameEntry[] = []
  let sawDynamic = false
  let sawSuffix = false

  for (const rawValue of values) {
    const value = context
      ? context.getExpressionReplacement(rawValue)
      : rawValue
    const staticValue = getLiteralExpressionValue(value, true)
    if (staticValue != null) {
      const normalized = normalizeClass(staticValue)
      if (normalized) {
        if (sawSuffix) {
          suffix = appendClass(suffix, normalized)
        } else if (sawDynamic) {
          sawSuffix = true
          suffix = appendClass(suffix, normalized)
        } else {
          prefix = appendClass(prefix, normalized)
        }
      }
      continue
    }

    const ast = value.ast
    if (!ast || sawSuffix) return
    sawDynamic = true

    if (ast.type === 'ObjectExpression') {
      if (!resolveObjectClassName(value, ast, entries, context)) return
    } else if (ast.type === 'ConditionalExpression') {
      if (!resolveConditionalClassName(value, ast, entries, context)) return
    } else {
      return
    }
  }

  return entries.length ? { prefix, suffix, entries } : undefined
}

function resolveObjectClassName(
  source: SimpleExpressionNode,
  ast: ObjectExpression,
  entries: ClassNameEntry[],
  context?: CodegenContext,
): boolean {
  const keys = ast.properties.length > 1 ? new Set<string>() : undefined
  for (const prop of ast.properties) {
    if (prop.type !== 'ObjectProperty' || prop.computed) {
      return false
    }

    const rawClassName = getObjectPropertyName(prop)
    if (rawClassName == null) return false
    // Let object enumeration handle integer key ordering and duplicate keys.
    if (keys) {
      if (isIntegerKey(rawClassName) || keys.has(rawClassName)) return false
      keys.add(rawClassName)
    }

    const className = normalizeClass(rawClassName)
    // Empty normalized keys contribute no class and no flag bit.
    if (!className) continue

    const value = getBooleanValue(prop.value)
    entries.push({
      className,
      value,
      condition:
        value == null && context
          ? createSubExpression(source, prop.value as Expression, context)
          : undefined,
    })
  }
  return true
}

function resolveConditionalClassName(
  source: SimpleExpressionNode,
  ast: ConditionalExpression,
  entries: ClassNameEntry[],
  context?: CodegenContext,
): boolean {
  const consequent = getStringClassValue(ast.consequent)
  const alternate = getStringClassValue(ast.alternate)

  if (consequent == null || alternate == null || (!consequent && !alternate)) {
    return false
  }

  if (consequent && alternate === '') {
    entries.push({
      className: consequent,
      condition: context && createSubExpression(source, ast.test, context),
    })
  } else if (alternate && consequent === '') {
    entries.push({
      className: alternate,
      condition: context && createSubExpression(source, ast.test, context),
      negate: true,
    })
  } else {
    entries.push({
      className: consequent,
      altClassName: alternate,
      condition: context && createSubExpression(source, ast.test, context),
    })
  }
  return true
}

function genClassFlags(
  entries: ClassNameEntry[],
  context: CodegenContext,
): CodeFragment[] {
  const values: CodeFragment[] = []

  entries.forEach((entry, index) => {
    if (index) values.push(' | ')

    const bit = 1 << index
    if (entry.value != null) {
      values.push(entry.value ? String(bit) : '0')
      return
    }

    // the condition becomes the test of `cond ? bit : 0` and may bind looser
    // than it, e.g. `{ a: b ? c : d }`, so it gets its own parens
    values.push(
      '((',
      genExpression(entry.condition!, context),
      ')',
      entry.negate ? ` ? 0 : ${bit}` : ` ? ${bit} : 0`,
      ')',
    )
  })

  return values
}

function appendClass(base: string, value: string): string {
  return base ? (value ? `${base} ${value}` : base) : value
}

function getObjectPropertyName(prop: ObjectProperty): string | undefined {
  const key = prop.key
  if (key.type === 'Identifier') {
    return key.name
  } else if (key.type === 'StringLiteral') {
    return key.value
  } else if (key.type === 'NumericLiteral') {
    return String(key.value)
  }
}

function getStringClassValue(node: Expression): string | undefined {
  if (node.type === 'StringLiteral') {
    return normalizeClass(node.value)
  } else if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return normalizeClass(node.quasis[0].value.cooked || '')
  } else if (
    node.type === 'NullLiteral' ||
    (node.type === 'BooleanLiteral' && !node.value)
  ) {
    return ''
  }
}

function getBooleanValue(node: ObjectProperty['value']): boolean | undefined {
  if (node.type === 'BooleanLiteral') {
    return node.value
  }
}

function createSubExpression(
  source: SimpleExpressionNode,
  node: Expression,
  context: CodegenContext,
): SimpleExpressionNode {
  const start = node.start == null ? 0 : node.start - 1
  const end = node.end == null ? source.content.length : node.end - 1
  const content = source.content.slice(start, end)
  const expression = createSimpleExpression(content, false, {
    start: advancePositionWithClone(source.loc.start, source.content, start),
    end: advancePositionWithClone(source.loc.start, source.content, end),
    source: content,
  })
  expression.ast = isSimpleIdentifier(content)
    ? null
    : parseExpression(
        `(${content})`,
        getParserOptions(context.options.expressionPlugins),
      )
  return expression
}

// dynamic key props and v-bind="{}" will reach here
export function genDynamicProps(
  oper: SetDynamicPropsIRNode,
  context: CodegenContext,
): CodeFragment[] {
  const { helper } = context
  const values = oper.props.map(props => {
    if (Array.isArray(props)) {
      return genLiteralObjectProps(props, context) // static and dynamic arg props
    }
    if (props.kind === IRDynamicPropsKind.ATTRIBUTE) {
      return genLiteralObjectProps([props], context) // dynamic arg props
    }
    const value = genExpression(props.value, context) // v-bind="" / v-on=""
    return props.handler ? genCall(helper('toHandlers'), value, 'true') : value
  })
  const call = genCall(
    helper('setDynamicProps'),
    `n${oper.element}`,
    genMulti(DELIMITERS_ARRAY, ...values),
    genDynamicPropNames(oper, context),
    oper.isSVG && 'true',
  )
  return [NEWLINE, oper.once ? genOnce(call, context) : call]
}

export function genSyncSelectValue(
  oper: SyncSelectValueIRNode,
  context: CodegenContext,
): CodeFragment[] {
  return [
    NEWLINE,
    genCall(
      context.helper('syncSelectValue'),
      `n${oper.element}`,
      genDynamicPropNames(oper, context),
    ),
  ]
}

// vdom writes every static key with a dynamic value during hydration
// (`dynamicProps`); once such a key is merged with a spread the runtime can no
// longer tell it apart, so the list is hoisted next to the templates
function genDynamicPropNames(
  oper: SetDynamicPropsIRNode | SyncSelectValueIRNode,
  context: CodegenContext,
): string | false {
  const { bindingMetadata } = context.options
  const names = oper.props.flatMap(props =>
    Array.isArray(props)
      ? props
          .filter(
            ({ key, values, modifier, handler }) =>
              key.isStatic &&
              // only to keep the list short: the runtime ignores the flag for
              // class / style / handlers and `.prop` forces itself
              modifier !== '.' &&
              !handler &&
              key.content !== 'class' &&
              key.content !== 'style' &&
              values.some(
                v => !v.isStatic && !isConstantBinding(v, bindingMetadata),
              ),
          )
          .map(prop => getStaticPropKeyName(prop))
      : [],
  )
  if (!names.length) return false
  const json = JSON.stringify(names)
  let id = context.dynamicPropNames.get(json)
  if (!id) {
    context.dynamicPropNames.set(
      json,
      (id = context.kName(context.dynamicPropNames.size)),
    )
  }
  return id
}

export function genLiteralObjectProps(
  props: IRProp[],
  context: CodegenContext,
  isComponent = false,
): CodeFragment[] {
  const entries: CodeFragment[][] = []
  const listeners = createHandlerGroups(entries)
  for (const prop of props) {
    if (isListenerProp(prop)) {
      listeners.add(
        getStaticPropKeyName(prop, !isComponent),
        genPropKey(prop, context, !isComponent),
        prop.handler
          ? genEventHandler(context, prop.values, prop.handlerModifiers, {
              hoisted: prop,
              asComponentProp: isComponent,
            })
          : genPropValue(prop, context),
      )
    } else {
      entries.push([
        genPropKey(prop, context),
        `: `,
        genPropValue(prop, context),
      ])
    }
  }
  listeners.fill()
  return genMulti(DELIMITERS_OBJECT, ...entries)
}

// a `v-on:evt` handler or a `:onXxx` value; both merge under the listener key
export function isListenerProp(prop: IRProp): boolean {
  return (
    prop.handler ||
    (!prop.modifier &&
      !prop.model &&
      prop.key.isStatic &&
      isOn(prop.key.content))
  )
}

// props sharing a listener key, e.g. `@click.stop` and `@click`, take one
// entry listing every handler like mergeProps: `add` reserves it at the first
// occurrence, `fill` writes it
export function createHandlerGroups(
  entries: CodeFragment[][],
  prefix: string = '',
  delimiters: typeof DELIMITERS_ARRAY = DELIMITERS_ARRAY,
): {
  add: (name: string, keyFrag: CodeFragment[], handler: CodeFragment[]) => void
  fill: () => void
} {
  const groups = new Map<
    string,
    { keyFrag: CodeFragment[]; handlers: CodeFragment[][]; index: number }
  >()
  return {
    add(name, keyFrag, handler) {
      let group = groups.get(name)
      if (!group) {
        groups.set(
          name,
          (group = { keyFrag, handlers: [], index: entries.length }),
        )
        entries.push([])
      }
      group.handlers.push(handler)
    },
    fill() {
      for (const { keyFrag, handlers, index } of groups.values()) {
        entries[index] = [
          keyFrag,
          ': ',
          prefix,
          handlers.length > 1 ? genMulti(delimiters, ...handlers) : handlers[0],
        ]
      }
    },
  }
}

// the key a static prop is emitted under, which is also the key it is merged
// under
export function getStaticPropKeyName(
  { key, modifier, handler, handlerModifiers }: IRProp,
  // like vdom, an element keeps the case of its event name
  preserveCase: boolean = false,
): string {
  return (
    (handler
      ? preserveCase && /[A-Z]/.test(key.content)
        ? `on:${key.content}`
        : toHandlerKey(camelize(key.content))
      : (modifier || '') + key.content) +
    getHandlerModifierPostfix(handlerModifiers)
  )
}

function getHandlerModifierPostfix(
  handlerModifiers: IRProp['handlerModifiers'],
): string {
  return handlerModifiers && handlerModifiers.options
    ? handlerModifiers.options.map(capitalize).join('')
    : ''
}

export function genPropKey(
  prop: IRProp,
  context: CodegenContext,
  preserveCase: boolean = false,
): CodeFragment[] {
  const {
    key: node,
    modifier,
    runtimeCamelize,
    handler,
    handlerModifiers,
    model,
  } = prop
  const { helper } = context

  const handlerModifierPostfix = getHandlerModifierPostfix(handlerModifiers)
  // static arg was transformed by v-bind transformer
  if (node.isStatic) {
    // only quote keys if necessary
    const keyName = getStaticPropKeyName(prop, preserveCase)
    return [
      [
        isSimpleIdentifier(keyName) ? keyName : JSON.stringify(keyName),
        NewlineType.None,
        node.loc,
      ],
    ]
  }

  let key = genExpression(node, context)
  if (runtimeCamelize) {
    key.push(' || ""')
    key = genCall(helper('camelize'), key)
  } else if (modifier) {
    key = ['(', key, ' || ""', ')']
  } else if (!handler && !model) {
    // match vdom: a nullish dynamic arg becomes `""`, which is skipped at runtime
    key = node.ast === null ? [key, ' || ""'] : ['(', key, ') || ""']
  }
  if (handler) {
    key = genCall(helper('toHandlerKey'), key)
  }
  return [
    '[',
    modifier && `${JSON.stringify(modifier)} + `,
    key,
    handlerModifierPostfix
      ? ` + ${JSON.stringify(handlerModifierPostfix)}`
      : undefined,
    ']',
  ]
}

export function genPropValue(
  { values, normalize }: IRProp,
  context: CodegenContext,
): CodeFragment[] {
  function genValue(expr: SimpleExpressionNode): CodeFragment[] {
    const value = genExpression(expr, context)
    // Keep a sequence in one property, array item or helper argument.
    const needsParens = expr.ast
      ? expr.ast.type === 'SequenceExpression'
      : !expr.isStatic && expr.content.includes(',')
    return needsParens ? ['(', value, ')'] : value
  }

  const value =
    values.length === 1
      ? genValue(values[0])
      : genMulti(DELIMITERS_ARRAY, ...values.map(genValue))
  return normalize
    ? genCall(
        context.helper(
          normalize === 'class' ? 'normalizeClass' : 'normalizeStyle',
        ),
        value,
      )
    : value
}

function getRuntimeHelper(
  tag: string,
  isSVG: boolean,
  key: string,
  modifier: '.' | '^' | undefined,
): HelperConfig {
  const tagName = tag.toUpperCase()

  if (modifier) {
    if (modifier === '.') {
      return getSpecialHelper(key, tagName, isSVG) || helpers.setDOMProp
    } else {
      return isSVG ? extend({ isSVG: true }, helpers.setAttr) : helpers.setAttr
    }
  }

  // 1. special handling for value / style / class / textContent /  innerHTML
  const helper = getSpecialHelper(key, tagName, isSVG)
  if (helper) {
    return helper
  }

  // 2. Aria DOM properties shared between all Elements in
  //    https://developer.mozilla.org/en-US/docs/Web/API/Element
  if (/aria[A-Z]/.test(key)) {
    return helpers.setDOMProp
  }

  // 3. SVG: always attribute
  if (isSVG) {
    return extend({ isSVG: true }, helpers.setAttr)
  }

  // 4. respect shouldSetAsAttr used in vdom and setDynamicProp for consistency
  //    also fast path for presence of hyphen (covers data-* and aria-*)
  if (shouldSetAsAttr(tagName, key) || key.includes('-')) {
    return helpers.setAttr
  }

  // 5. Fallback to setDOMProp, which has a runtime `key in el` check to
  // ensure behavior consistency with vdom
  return helpers.setProp
}

function getSpecialHelper(
  keyName: string,
  tagName: string,
  isSVG: boolean,
): HelperConfig | undefined {
  // special case for 'value' property
  if (keyName === 'value' && canSetValueDirectly(tagName)) {
    return helpers.setValue
  } else if (keyName === 'class') {
    // for svg, class should be set as attribute
    return extend({ isSVG }, helpers.setClass)
  } else if (keyName === 'style') {
    return helpers.setStyle
  } else if (keyName === 'innerHTML') {
    return helpers.setHtml
  } else if (keyName === 'textContent') {
    return helpers.setElementText
  }
}
