import {
  BindingTypes,
  type SimpleExpressionNode,
  type SourceLocation,
  advancePositionWithClone,
  createSimpleExpression,
  isStaticNode,
  walkFunctionParams,
  walkIdentifiers,
} from '@vue/compiler-dom'
import { genBlockContent } from './block'
import {
  isBuiltInComponent,
  isVModelListener,
  isVModelOperation,
} from '../utils'
import { genExpression } from './expression'
import type { CodegenContext } from '../generate'
import {
  type BlockIRNode,
  type CreateComponentIRNode,
  type ForIRNode,
  type IRDynamicInfo,
  type IREffect,
  IRNodeTypes,
} from '../ir'
import {
  type CodeFragment,
  INDENT_END,
  INDENT_START,
  NEWLINE,
  genCall,
  genDeclaration,
  genFlags,
  genMulti,
  getParserOptions,
} from './utils'
import type {
  ArrowFunctionExpression,
  Expression,
  Identifier,
  Node,
} from '@babel/types'
import { parseExpression } from '@babel/parser'
import { walk } from 'estree-walker'
import { genOperation } from './operation'
import { isListenerProp } from './prop'
import { isDirectStaticLiteralProp, isStaticListener } from './component'
import { genSetText } from './text'
import { VaporVForFlags, isArray, isGloballyAllowed } from '@vue/shared'

export function genFor(
  oper: ForIRNode,
  context: CodegenContext,
  loc?: SourceLocation,
): CodeFragment[] {
  const { helper } = context
  const {
    source,
    value,
    key,
    index,
    render,
    keyProp,
    id,
    component,
    sharedScope,
    onlyChild,
    slotRoot,
    wrappedRows,
  } = oper
  const isAlias = (exp: SimpleExpressionNode) =>
    exp.ast === null &&
    (exp.content === value?.content || exp.content === key?.content)
  const literalList =
    (!keyProp || keyProp.isStatic || isAlias(keyProp)) &&
    isLiteralList(source, context)

  const sourceExpr = ['() => (', genExpression(source, context), ')']
  const { params, idMap, getRawIdMap, exitScope } = genLoopAliases(
    value,
    key,
    index,
    context,
  )

  const { selectorPatterns, keyOnlyBindingPatterns } = matchPatterns(
    render,
    keyProp,
    idMap,
    context,
  )
  const selectorDeclarations: CodeFragment[] = []
  const selectorName = (i: number) =>
    selectorPatterns.length > 1 ? `_selector${id}_${i}` : `_selector${id}`

  for (let i = 0; i < selectorPatterns.length; i++) {
    const { selector } = selectorPatterns[i]
    selectorDeclarations.push(
      `const ${selectorName(i)} = `,
      genCall(helper('createSelector'), [
        `() => `,
        genExpression(selector, context),
      ]),
      NEWLINE,
    )
  }

  const blockFn = context.withId(() => {
    const frag: CodeFragment[] = []
    frag.push('(', params.join(', '), ') => {', INDENT_START)
    if (selectorPatterns.length || keyOnlyBindingPatterns.length) {
      frag.push(
        genBlockContent(render, context, effect => {
          const i = selectorPatterns.findIndex(p => p.effect === effect)
          if (i > -1) {
            const patternFrag: CodeFragment[] = [
              NEWLINE,
              `${selectorName(i)}(`,
              genExpression(keyProp!, context),
              `, () => {`,
              INDENT_START,
            ]
            for (const oper of effect.operations) {
              patternFrag.push(genOperation(oper, context))
            }
            patternFrag.push(INDENT_END, NEWLINE, `})`)
            return patternFrag
          }
          if (keyOnlyBindingPatterns.includes(effect)) {
            return effect.operations.map(oper =>
              oper.type === IRNodeTypes.SET_TEXT
                ? genSetText(oper, context, true)
                : genOperation(oper, context),
            )
          }
        }),
      )
    } else {
      // Marking individual bindings as once can split a single render effect
      // into several. Only skip tracking for a complete row.
      const once =
        literalList &&
        render.effect.length &&
        render.effect.every(canRenderOnce)
      const block = once
        ? { ...render, effect: render.effect.map(e => ({ ...e, once: true })) }
        : render
      const keyOnlyComp =
        !slotRoot &&
        !oper.once &&
        !literalList &&
        keyProp &&
        !keyProp.isStatic &&
        findKeyOnlyComponent(block, keyProp, context)
      if (keyOnlyComp) {
        keyOnlyComp.once = true
        try {
          frag.push(genBlockContent(block, context))
        } finally {
          keyOnlyComp.once = false
        }
      } else {
        frag.push(genBlockContent(block, context))
      }
    }
    frag.push(INDENT_END, NEWLINE, '}')
    return frag
  }, idMap)
  exitScope()

  const flags = genForFlags(
    onlyChild,
    component,
    isFragmentBlock(render),
    !component && isSingleNodeBlock(render),
    oper.once || literalList,
    slotRoot,
    wrappedRows,
    sharedScope,
  )

  const onResetCalls: CodeFragment[] = []
  for (let i = 0; i < selectorPatterns.length; i++) {
    onResetCalls.push(NEWLINE, `n${id}.onReset(${selectorName(i)}.reset)`)
  }

  return [
    NEWLINE,
    selectorDeclarations,
    genDeclaration(
      id,
      loc,
      [helper('createFor'), 'undefined'],
      sourceExpr,
      blockFn,
      genCallback(keyProp),
      flags,
    ),
    onResetCalls,
  ]

  function canRenderOnce({ once, expressions, operations }: IREffect) {
    if (once) return true
    return (
      expressions.length > 0 &&
      expressions.every(isAlias) &&
      operations.every(
        op =>
          op.type === IRNodeTypes.SET_TEXT ||
          (op.type === IRNodeTypes.SET_PROP && !isListenerProp(op.prop)),
      )
    )
  }

  function genCallback(expr: SimpleExpressionNode | undefined) {
    if (!expr) return false
    return context.withId(
      () => [
        genAliasParams(value, key, index, context),
        ' => (',
        genExpression(expr, context),
        ')',
      ],
      getRawIdMap(),
    )
  }
}

// row params of a v-for (or v-for slot); `getRawIdMap()` is for callbacks
// that receive the raw alias values instead of the row refs
export function genLoopAliases(
  value: SimpleExpressionNode | undefined,
  key: SimpleExpressionNode | undefined,
  index: SimpleExpressionNode | undefined,
  context: CodegenContext,
): {
  params: string[]
  idMap: Record<string, string | SimpleExpressionNode | null>
  getRawIdMap: () => Record<string, null>
  exitScope: () => void
} {
  const plugins = context.options.expressionPlugins
  // key and index are parsed as function params too, so they go through the
  // same destructure walk as value - it reads the bound name off the ast and
  // wires up the default value, if any.
  const idToPathMap = parseValueDestructure(value, context)
  const keyToPathMap = parseValueDestructure(key, context)
  const indexToPathMap = parseValueDestructure(index, context)

  const [depth, exitScopeId] = context.enterScope()
  const registerLoopRef = (
    refVar: string,
    expr: SimpleExpressionNode | undefined,
    fallback: string,
  ) =>
    context.loopRefs.set(
      refVar,
      expr && expr.ast === null ? `_${expr.content}` : fallback,
    )

  const itemVar = `_for_item${depth}`
  registerLoopRef(itemVar, value, '_item')
  const idMap = buildDestructureIdMap(idToPathMap, `${itemVar}.value`, plugins)
  idMap[itemVar] = null

  const params = [itemVar]
  if (key) {
    const keyVar = `_for_key${depth}`
    registerLoopRef(keyVar, key, '_key')
    params.push(keyVar)
    Object.assign(
      idMap,
      buildDestructureIdMap(keyToPathMap, `${keyVar}.value`, plugins),
    )
    idMap[keyVar] = null
  } else if (index) {
    params.push('_')
  }
  if (index) {
    const indexVar = `_for_index${depth}`
    registerLoopRef(indexVar, index, '_index')
    params.push(indexVar)
    Object.assign(
      idMap,
      buildDestructureIdMap(indexToPathMap, `${indexVar}.value`, plugins),
    )
    idMap[indexVar] = null
  }

  const exitScope = () => {
    for (const param of params) context.loopRefs.delete(param)
    exitScopeId()
  }

  const getRawIdMap = () => {
    const rawIdMap: Record<string, null> = {}
    const collect = (map: DestructureMap) =>
      map.forEach((_, id) => (rawIdMap[id] = null))
    collect(idToPathMap)
    collect(keyToPathMap)
    collect(indexToPathMap)
    return rawIdMap
  }

  return { params, idMap, getRawIdMap, exitScope }
}

function isLiteralList(source: SimpleExpressionNode, context: CodegenContext) {
  const { ast, content } = source
  if (ast === null) {
    const { bindingMetadata } = context.options
    return (
      !context.identifiers[content]?.length &&
      (bindingMetadata[content] === BindingTypes.LITERAL_CONST ||
        bindingMetadata.__literalArrays?.has?.(content))
    )
  }
  return (
    ast &&
    (isStaticNode(ast) ||
      (ast.type === 'ArrayExpression' &&
        ast.elements.every(e => e && isStaticNode(e))))
  )
}

function genForFlags(
  onlyChild: boolean | undefined,
  component: boolean | undefined,
  isFragment: boolean,
  isSingleNode: boolean,
  once: boolean | undefined,
  slotRoot: boolean | undefined,
  wrappedRows: boolean,
  sharedScope: boolean | undefined,
): string | undefined {
  let flags = 0
  const names: string[] = []

  if (onlyChild) {
    flags |= VaporVForFlags.FAST_REMOVE
    names.push('FAST_REMOVE')
  }
  if (component) {
    flags |= VaporVForFlags.IS_COMPONENT
    names.push('IS_COMPONENT')
  }
  if (isFragment) {
    flags |= VaporVForFlags.IS_FRAGMENT
    names.push('IS_FRAGMENT')
  }
  if (isSingleNode) {
    flags |= VaporVForFlags.IS_SINGLE_NODE
    names.push('IS_SINGLE_NODE')
  }
  if (once) {
    flags |= VaporVForFlags.ONCE
    names.push('ONCE')
  }
  if (slotRoot) {
    flags |= VaporVForFlags.SLOT_ROOT
    names.push('SLOT_ROOT')
  }
  if (wrappedRows) {
    flags |= VaporVForFlags.WRAPPED_ROWS
    names.push('WRAPPED_ROWS')
  }
  if (sharedScope) {
    flags |= VaporVForFlags.SHARED_SCOPE
    names.push('SHARED_SCOPE')
  }

  if (!flags) {
    return undefined
  }

  return genFlags(flags, names)
}

function findKeyOnlyComponent(
  block: BlockIRNode,
  keyProp: SimpleExpressionNode,
  context: CodegenContext,
): CreateComponentIRNode | undefined {
  const child = getSingleReturnedChild(block)
  const oper = child && child.operation
  if (
    !oper ||
    oper.type !== IRNodeTypes.CREATE_COMPONENT_NODE ||
    oper.once ||
    oper.dynamic ||
    oper.useCreateElement ||
    oper.slots.length ||
    isBuiltInComponent(oper.tag) ||
    oper.props.length !== 1 ||
    !isArray(oper.props[0])
  ) {
    return
  }
  const key = keyProp.content.trim()
  let hasKeyBinding = false
  for (const prop of oper.props[0]) {
    if (prop.model || !prop.key.isStatic) return
    if (isListenerProp(prop)) {
      if (!isStaticListener(prop, context)) return
      continue
    }
    if (isDirectStaticLiteralProp(prop, context)) continue
    if (prop.values.length !== 1 || prop.values[0].content.trim() !== key) {
      return
    }
    hasKeyBinding = true
  }
  return hasKeyBinding ? oper : undefined
}

function isSingleNodeBlock(block: BlockIRNode): boolean {
  const child = getSingleReturnedChild(block)
  return !!child && child.template != null
}

function isFragmentBlock(block: BlockIRNode): boolean {
  const child = getSingleReturnedChild(block)
  const operation = child && child.operation
  if (!operation) return false
  return (
    // <slot/>
    operation.type === IRNodeTypes.SLOT_OUTLET_NODE ||
    // <template v-for> with a single v-for child
    operation.type === IRNodeTypes.FOR ||
    // <template v-for> with a single dynamic :key child
    operation.type === IRNodeTypes.KEY ||
    // <template v-for> with a single dynamic v-if child
    (operation.type === IRNodeTypes.IF && !operation.once) ||
    // <component :is="..."/>
    (operation.type === IRNodeTypes.CREATE_COMPONENT_NODE &&
      !operation.once &&
      !!operation.dynamic &&
      !operation.dynamic.isStatic)
  )
}

function getSingleReturnedChild(block: BlockIRNode): IRDynamicInfo | undefined {
  if (block.returns.length !== 1) return
  const id = block.returns[0]
  for (const child of block.dynamic.children) {
    if (child.id === id) return child
  }
}

// an accessor segment, or a helper call wrapping the accessor built so far
type DestructureStep = string | { helper: string; args: string }

export type DestructureMapValue = {
  steps: DestructureStep[]
  dynamic: boolean
}

export type DestructureMap = Map<string, DestructureMapValue | null>

export function genAliasParams(
  value: SimpleExpressionNode | undefined,
  key: SimpleExpressionNode | undefined,
  index: SimpleExpressionNode | undefined,
  context: CodegenContext,
): CodeFragment[] {
  return genMulti(
    ['(', ')', ', '],
    value
      ? genExpression(value, context, undefined, true)
      : key || index
        ? '_'
        : undefined,
    key
      ? genExpression(key, context, undefined, true)
      : index
        ? '__'
        : undefined,
    index && genExpression(index, context, undefined, true),
  )
}

// construct a id -> accessor steps map.
// e.g. `{ x: { y: [z] }}` -> `Map{ 'z' => ['.x', '.y', '[0]'] }`
// a default or rest applies at its own level: `{ x: { y } = {} }` gives `y`
// the steps `.x`, getDefaultValue(…), `.y`
export function parseValueDestructure(
  value: SimpleExpressionNode | undefined,
  context: CodegenContext,
): DestructureMap {
  const map: DestructureMap = new Map()
  if (value) {
    const rawValue = value.content
    if (value.ast) {
      // only the identifiers the pattern declares, not reads of them inside it
      // (default values, computed keys)
      const bindings = new Set<Identifier>()
      walkFunctionParams(value.ast as ArrowFunctionExpression, id =>
        bindings.add(id),
      )
      walkIdentifiers(
        value.ast,
        (id, _, parentStack) => {
          if (bindings.has(id)) {
            const steps: DestructureStep[] = []
            let isDynamic = false
            for (let i = 0; i < parentStack.length; i++) {
              const parent = parentStack[i]
              const child = parentStack[i + 1] || id

              if (parent.type === 'ObjectProperty' && parent.value === child) {
                if (parent.key.type === 'StringLiteral') {
                  steps.push(`[${JSON.stringify(parent.key.value)}]`)
                } else if (parent.computed) {
                  isDynamic = true
                  steps.push(
                    `[${rawValue.slice(parent.key.start! - 1, parent.key.end! - 1)}]`,
                  )
                } else {
                  // non-computed, can only be identifier
                  steps.push(`.${(parent.key as Identifier).name}`)
                }
              } else if (parent.type === 'ArrayPattern') {
                const index = parent.elements.indexOf(child as any)
                if (child.type === 'RestElement') {
                  steps.push(`.slice(${index})`)
                } else {
                  steps.push(`[${index}]`)
                }
              } else if (
                parent.type === 'ObjectPattern' &&
                child.type === 'RestElement'
              ) {
                const helper = context.helper('getRestElement')
                const args =
                  '[' +
                  parent.properties
                    .filter(p => p.type === 'ObjectProperty')
                    .map(p => {
                      if (p.key.type === 'StringLiteral') {
                        return JSON.stringify(p.key.value)
                      } else if (p.computed) {
                        isDynamic = true
                        return rawValue.slice(p.key.start! - 1, p.key.end! - 1)
                      } else {
                        return JSON.stringify((p.key as Identifier).name)
                      }
                    })
                    .join(', ') +
                  ']'
                steps.push({ helper, args })
              }

              // default value, either inside the pattern (`{ a = 1 }`) or on
              // the alias itself (`(item, key, index = 0)`, `({ a } = {})`) -
              // the latter sits directly under the arrow the alias is parsed as
              if (
                child.type === 'AssignmentPattern' &&
                (parent.type === 'ObjectProperty' ||
                  parent.type === 'ArrayPattern' ||
                  parent.type === 'ArrowFunctionExpression')
              ) {
                isDynamic = true
                steps.push({
                  helper: context.helper('getDefaultValue'),
                  args: `() => (${rawValue.slice(
                    child.right.start! - 1,
                    child.right.end! - 1,
                  )})`,
                })
              }
            }
            map.set(id.name, { steps, dynamic: isDynamic })
          }
        },
        true,
      )
    } else if (rawValue) {
      map.set(rawValue, null)
    }
  }
  return map
}

export function buildDestructureIdMap(
  idToPathMap: DestructureMap,
  baseAccessor: string,
  plugins: CodegenContext['options']['expressionPlugins'],
): Record<string, string | SimpleExpressionNode | null> {
  const idMap: Record<string, string | SimpleExpressionNode | null> = {}
  idToPathMap.forEach((pathInfo, id) => {
    let path = baseAccessor
    if (pathInfo) {
      for (const step of pathInfo.steps) {
        if (typeof step === 'string') {
          path += step
        } else {
          idMap[step.helper] = null
          path = `${step.helper}(${path}, ${step.args})`
        }
      }

      if (pathInfo.dynamic) {
        const node = (idMap[id] = createSimpleExpression(path))
        node.ast = parseExpression(`(${path})`, getParserOptions(plugins))
      } else {
        idMap[id] = path
      }
    } else {
      idMap[id] = path
    }
  })
  return idMap
}

// Lifted bindings run after a row's ordered effects, which would set the
// option values after the select value that depends on them.
function isSelectValueEffect(effect: IREffect): boolean {
  return (
    !!effect.once &&
    effect.operations.some(
      oper =>
        oper.type === IRNodeTypes.SYNC_SELECT_VALUE ||
        (oper.type === IRNodeTypes.SET_PROP &&
          oper.tag === 'select' &&
          oper.prop.key.content === 'value'),
    )
  )
}

function matchPatterns(
  render: BlockIRNode,
  keyProp: SimpleExpressionNode | undefined,
  idMap: Record<string, string | SimpleExpressionNode | null>,
  context: CodegenContext,
) {
  const selectorPatterns: NonNullable<
    ReturnType<typeof matchSelectorPattern>
  >[] = []
  const keyOnlyBindingPatterns: IREffect[] = []

  if (
    keyProp === undefined ||
    keyProp.isStatic ||
    render.effect.some(isSelectValueEffect)
  ) {
    return {
      keyOnlyBindingPatterns,
      selectorPatterns,
    }
  }

  const modelElements = new Set(
    render.operation.filter(isVModelOperation).map(oper => oper.element),
  )
  const lastOrderedProp = new Map<number, number>()
  for (let i = 0; i < render.effect.length; i++) {
    const effect = render.effect[i]
    if (effect.once) {
      for (const operation of effect.operations) {
        if (operation.type === IRNodeTypes.SET_PROP) {
          lastOrderedProp.set(operation.element, i)
        }
      }
    }
  }

  for (let index = 0; index < render.effect.length; index++) {
    const effect = render.effect[index]
    // Lifted bindings run outside renderEffect (where SET_EVENT's _onBinding
    // has no active effect for onEffectCleanup) and after ordered prop setters
    // but before v-model (so same-element listeners stay in the deferred path).
    if (
      effect.once ||
      effect.operations.some(
        operation =>
          operation.type === IRNodeTypes.SET_EVENT ||
          isVModelListener(operation, modelElements) ||
          (operation.type === IRNodeTypes.SET_PROP &&
            index < (lastOrderedProp.get(operation.element) ?? -1)),
      )
    ) {
      continue
    }
    const selector = matchSelectorPattern(
      effect,
      keyProp.content,
      idMap,
      context,
    )
    if (selector) {
      selectorPatterns.push(selector)
      continue
    }
    if (isKeyOnlyBindingEffect(effect, keyProp.content)) {
      keyOnlyBindingPatterns.push(effect)
    }
  }

  return {
    keyOnlyBindingPatterns,
    selectorPatterns,
  }
}

function isKeyOnlyBindingEffect(effect: IREffect, key: string): boolean {
  // TODO: expressions can be multiple?
  if (effect.expressions.length !== 1) return false
  const { ast, content } = effect.expressions[0]
  return typeof ast === 'object' && ast !== null
    ? isKeyOnlyBinding(ast, key, content)
    : false
}

function matchSelectorPattern(
  effect: IREffect,
  key: string,
  idMap: Record<string, string | SimpleExpressionNode | null>,
  context: CodegenContext,
):
  | {
      effect: IREffect
      selector: SimpleExpressionNode
    }
  | undefined {
  // TODO: expressions can be multiple?
  if (effect.expressions.length === 1) {
    const { ast, content, loc } = effect.expressions[0]
    if (typeof ast === 'object' && ast) {
      const matcheds: [key: Expression, selector: Expression][] = []

      walk(ast, {
        enter(node) {
          if (
            typeof node === 'object' &&
            node &&
            node.type === 'BinaryExpression' &&
            node.operator === '===' &&
            node.left.type !== 'PrivateName'
          ) {
            const { left, right } = node
            for (const [a, b] of [
              [left, right],
              [right, left],
            ]) {
              // must be the key itself, not an expression derived from it
              if (content.slice(a.start! - 1, a.end! - 1) !== key) continue
              if (
                !isKeyOnlyBinding(b, key, content) &&
                !readsLoopAlias(b, idMap)
              ) {
                matcheds.push([a, b])
              }
            }
          }
        },
      })

      if (matcheds.length === 1) {
        const [key, selector] = matcheds[0]

        let hasExtraId = false
        walkIdentifiers(
          ast,
          id => {
            if (id.start !== key.start && id.start !== selector.start) {
              hasExtraId = true
            }
          },
          false,
        )

        if (!hasExtraId) {
          const start = selector.start! - 1
          const end = selector.end! - 1
          const name = content.slice(start, end)
          const selectorExpression = createSimpleExpression(name, false, {
            start: advancePositionWithClone(loc.start, content, start),
            end: advancePositionWithClone(loc.start, content, end),
            source: name,
          })
          selectorExpression.ast = parseExpression(
            `(${name})`,
            getParserOptions(context.options.expressionPlugins),
          )
          return {
            effect,
            selector: selectorExpression,
          }
        }
      }
    }
  }
}

function readsLoopAlias(
  ast: Node,
  idMap: Record<string, string | SimpleExpressionNode | null>,
): boolean {
  let found = false
  walkIdentifiers(
    ast,
    id => {
      if (!isGloballyAllowed(id.name) && idMap[id.name]) found = true
    },
    false,
  )
  return found
}

function isKeyOnlyBinding(expr: Node, key: string, source: string) {
  let only = true
  walk(expr, {
    enter(node) {
      if (source.slice(node.start! - 1, node.end! - 1) === key) {
        this.skip()
        return
      }
      if (node.type === 'Identifier') {
        only = false
      }
    },
  })
  return only
}
