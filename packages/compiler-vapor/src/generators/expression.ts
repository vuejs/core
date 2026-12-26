import {
  NOOP,
  extend,
  genPropsAccessExp,
  hasOwn,
  isGloballyAllowed,
  isString,
} from '@vue/shared'
import {
  BindingTypes,
  NewlineType,
  type SimpleExpressionNode,
  type SourceLocation,
  TS_NODE_TYPES,
  advancePositionWithClone,
  createSimpleExpression,
  isFunctionType,
  isInDestructureAssignment,
  isInNewExpression,
  isSimpleIdentifier,
  isStaticProperty,
  unwrapTSNode,
  walkIdentifiers,
} from '@vue/compiler-dom'
import type {
  AssignmentExpression,
  Identifier,
  Node,
  UpdateExpression,
} from '@babel/types'
import type { CodegenContext } from '../generate'
import { isConstantExpression } from '../utils'
import {
  type CodeFragment,
  NEWLINE,
  buildCodeFragment,
  getParserOptions,
} from './utils'
import { parseExpression } from '@babel/parser'
import { walk } from 'estree-walker'

export function genExpression(
  node: SimpleExpressionNode,
  context: CodegenContext,
  assignment?: string,
  asParams = false,
): CodeFragment[] {
  node = context.getExpressionReplacement(node)
  const { content, ast, isStatic, loc } = node
  const { options } = context
  const { inline } = options

  if (isStatic) {
    return [[JSON.stringify(content), NewlineType.None, loc]]
  }

  // an empty expression (e.g. `v-show=""`) evaluates to undefined, like vdom
  if (!content.trim()) {
    return [['void 0', NewlineType.None, loc]]
  }

  if (
    // there was a parsing error
    ast === false ||
    // never parsed, e.g. asset url imports added by compiler-sfc
    ast === undefined ||
    (!context.identifiers[content]?.length &&
      isConstantExpression(node, options.bindingMetadata))
  ) {
    return [[content, NewlineType.None, loc], assignment && ` = ${assignment}`]
  }

  // the expression is a simple identifier
  if (ast === null) {
    return genIdentifier(content, context, loc, assignment)
  }

  const target = assignment ? unwrapTSNode(ast!) : undefined
  const isMemberTarget =
    target?.type === 'MemberExpression' ||
    target?.type === 'OptionalMemberExpression'

  const ids: Identifier[] = []
  const parentStackMap = new Map<Identifier, Node[]>()
  const parentStack: Node[] = []
  const knownIds: Record<string, number> = Object.create(null)
  // the names in scope at an assignment: its right side is generated on its
  // own for a setup let binding, out of the functions declaring them
  let localsMap: Map<Identifier, Record<string, null>> | undefined
  walkIdentifiers(
    ast!,
    (id, parent, __, isReference, isLocal) => {
      if (isLocal) {
        if (!id.typeAnnotation && !id.optional) return
      } else if (!isReference) {
        return
      }
      ids.push(id)
      parentStackMap.set(id, parentStack.slice())
      if (
        inline &&
        parent &&
        parent.type === 'AssignmentExpression' &&
        parent.left === id
      ) {
        const locals: Record<string, null> = {}
        for (const name in knownIds) locals[name] = null
        ;(localsMap ||= new Map()).set(id, locals)
      }
    },
    asParams,
    parentStack,
    knownIds,
  )

  if (ids.length) {
    const [frag, push] = buildCodeFragment()
    let lastEnd = 0
    ids
      .sort((a, b) => a.start! - b.start!)
      .forEach(id => {
        // range is offset by -1 due to the wrapping parens when parsed
        const idStart = id.start! - 1
        const idEnd = id.end! - 1
        const source = content.slice(idStart, idEnd)
        const parentStack = parentStackMap.get(id)!
        const parent = parentStack[parentStack.length - 1]
        let start = idStart
        let end = idEnd

        // `_for_item0.value` in a dynamic alias: read the cached local instead
        const cached =
          context.loopRefCache &&
          isLoopRefValueMember(id, parent) &&
          !isInFunction(parentStack)
            ? context.loopRefCache.get(source)
            : undefined
        if (cached) {
          start = parent!.start! - 1
          end = parent!.end! - 1
        } else if (
          inline &&
          options.bindingMetadata &&
          options.bindingMetadata[source] === BindingTypes.SETUP_LET &&
          parent &&
          parent.type === 'UpdateExpression' &&
          parent.argument === id
        ) {
          start = parent.start! - 1
          end = parent.end! - 1
        }

        if (start < lastEnd) return

        const leadingText = content.slice(lastEnd, start)
        if (leadingText.length) push([leadingText, NewlineType.Unknown])

        lastEnd = end
        if (cached) {
          push([cached, NewlineType.None])
          return
        }

        push(
          genIdentifier(
            asParams ? id.name : source,
            context,
            {
              start: advancePositionWithClone(node.loc.start, source, start),
              end: advancePositionWithClone(node.loc.start, source, end),
              source,
            },
            isMemberTarget ? undefined : assignment,
            id,
            parent,
            parentStack,
            node,
            localsMap && localsMap.get(id),
          ),
        )
      })

    if (lastEnd < content.length) {
      push([content.slice(lastEnd), NewlineType.Unknown])
    }
    if (assignment && isMemberTarget) {
      // `a.b as T = v` is not valid TS, `(a.b as T) = v` is
      if (TS_NODE_TYPES.includes(ast!.type)) {
        frag.unshift('(')
        push(')')
      }
      push(` = ${assignment}`)
    }
    return frag
  } else {
    return [[content, NewlineType.Unknown, loc]]
  }
}

function genIdentifier(
  raw: string,
  context: CodegenContext,
  loc?: SourceLocation,
  assignment?: string,
  id?: Identifier,
  parent?: Node,
  parentStack?: Node[],
  sourceNode?: SimpleExpressionNode,
  locals?: Record<string, null>,
): CodeFragment[] {
  const { options, helper, identifiers } = context
  const { inline, bindingMetadata } = options
  let name: string | undefined = raw

  const idMap = identifiers[raw]
  if (idMap && idMap.length) {
    let replacement = idMap[0]
    if (isString(replacement)) {
      if (context.loopRefCache && !isInFunction(parentStack)) {
        replacement = replaceCachedLoopRef(replacement, context.loopRefCache)
      }
      if (parent && parent.type === 'ObjectProperty' && parent.shorthand) {
        return [[`${name}: ${replacement}`, NewlineType.None, loc]]
      } else {
        return [[replacement, NewlineType.None, loc]]
      }
    } else {
      // replacement is an expression - process it again
      const exp =
        context.loopRefCache && isInFunction(parentStack)
          ? context.withLoopRefCache(undefined, () =>
              genExpression(
                replacement as SimpleExpressionNode,
                context,
                assignment,
              ),
            )
          : genExpression(replacement, context, assignment)
      if (parent && parent.type === 'ObjectProperty' && parent.shorthand) {
        return [`${name}: `, exp]
      }
      return exp
    }
  }

  let prefix: string | undefined
  const binding =
    bindingMetadata && hasOwn(bindingMetadata, raw)
      ? bindingMetadata[raw]
      : undefined
  let type = isString(binding) ? binding : undefined
  // without a render proxy, an unknown identifier can only be a prop the
  // compiler couldn't see, e.g. `defineProps({ ...base })`
  if (inline && !type && raw[0] !== '$' && canPrefix(raw)) {
    type = BindingTypes.PROPS
  }
  // ({ x } = y)
  const isDestructureAssignment =
    parent && isInDestructureAssignment(parent, parentStack || [])
  // x = y
  const isAssignmentLVal =
    parent && parent.type === 'AssignmentExpression' && parent.left === id
  // x++
  const isUpdateArg =
    parent && parent.type === 'UpdateExpression' && parent.argument === id

  if (
    isStaticProperty(parent) &&
    parent.shorthand &&
    !(inline && type === BindingTypes.SETUP_LET && isDestructureAssignment)
  ) {
    // property shorthand like { foo }, we need to add the key since
    // we rewrite the value
    prefix = `${raw}: `
  }

  if (inline) {
    switch (type) {
      case BindingTypes.SETUP_LET:
        if (isAssignmentLVal) {
          const { right, operator } = parent as AssignmentExpression
          const source = sourceNode!
          const sourceContent = source.content
          const rightStart = right.start! - 1
          const rightEnd = right.end! - 1
          const rightContent = sourceContent.slice(rightStart, rightEnd)
          const rightExp = createSimpleExpression(rightContent, false, {
            start: advancePositionWithClone(
              source.loc.start,
              sourceContent,
              rightStart,
            ),
            end: advancePositionWithClone(
              source.loc.start,
              sourceContent,
              rightEnd,
            ),
            source: rightContent,
          })
          // the right side is parsed out of its function, so it may contain
          // `await` (#10754)
          rightExp.ast = isSimpleIdentifier(rightContent)
            ? null
            : parseExpression(`(${rightContent})`, {
                ...getParserOptions(context.options.expressionPlugins),
                sourceType: 'module',
              })
          return [
            prefix,
            `${helper('isRef')}(${raw}) ? ${raw}.value ${operator} `,
            context.withLoopRefCache(
              isInFunction(parentStack) ? undefined : context.loopRefCache,
              () =>
                context.withId(() => genExpression(rightExp, context), locals!),
            ),
            ` : `,
            [raw, NewlineType.None, loc, name],
          ]
        } else if (isUpdateArg) {
          const { prefix: isPrefix, operator } = parent as UpdateExpression
          const updatePrefix = isPrefix ? operator : ``
          const updatePostfix = isPrefix ? `` : operator
          raw = `${helper('isRef')}(${raw}) ? ${updatePrefix}${raw}.value${updatePostfix} : ${updatePrefix}${raw}${updatePostfix}`
        } else if (!isDestructureAssignment) {
          name = raw = assignment
            ? `${helper('isRef')}(${raw}) ? (${raw}.value = ${assignment}) : (${raw} = ${assignment})`
            : unref()
        }
        break
      case BindingTypes.SETUP_REF:
      case BindingTypes.SETUP_COMPUTED:
        name = raw = withAssignment(`${raw}.value`)
        break
      case BindingTypes.SETUP_MAYBE_REF:
        // const binding that may or may not be ref
        // if it's not a ref, then assignments don't make sense -
        // so we ignore the non-ref assignment case and generate code
        // that assumes the value to be a ref for more efficiency
        raw =
          isAssignmentLVal || isUpdateArg || isDestructureAssignment
            ? (name = `${raw}.value`)
            : assignment
              ? `${helper('isRef')}(${raw}) ? (${raw}.value = ${assignment}) : null`
              : unref()
        break
      case BindingTypes.PROPS:
        raw = genPropsAccessExp(raw)
        break
      case BindingTypes.PROPS_ALIASED:
        raw = genPropsAccessExp(bindingMetadata.__propsAliases![raw])
        break
      default:
        raw = withAssignment(raw)
    }
  } else {
    if (type || canPrefix(raw)) {
      if (type === BindingTypes.PROPS_ALIASED) {
        raw = `$props['${bindingMetadata.__propsAliases![raw]}']`
      } else {
        raw = `${
          type === BindingTypes.PROPS
            ? '$props'
            : (type && type.startsWith('setup')) ||
                type === BindingTypes.LITERAL_CONST
              ? '$setup'
              : '_ctx'
        }.${raw}`
      }
    }
    raw = withAssignment(raw)
  }
  return [prefix, [raw, NewlineType.None, loc, name]]

  function withAssignment(s: string) {
    return assignment ? `${s} = ${assignment}` : s
  }
  function unref() {
    const wrapped = `${helper('unref')}(${raw})`
    // `new _unref(Foo)()` would construct `unref` itself
    return parentStack && isInNewExpression(parentStack)
      ? `(${wrapped})`
      : wrapped
  }
}

function canPrefix(name: string) {
  // skip whitelisted globals
  if (isGloballyAllowed(name)) {
    return false
  }
  if (
    // special case for webpack compilation
    name === 'require' ||
    name === '$props' ||
    name === '$emit' ||
    name === '$attrs' ||
    name === '$slots'
  )
    return false
  return true
}

type ProcessedExpressionResult = {
  ids: Record<string, string>
  frag: CodeFragment[]
  expressionReplacements: Map<SimpleExpressionNode, SimpleExpressionNode>
}
type DeclarationValue = {
  name: string
  isIdentifier?: boolean
  value: SimpleExpressionNode
  rawName?: string
  exps?: Set<SimpleExpressionNode>
  seenCount?: number
}
type SourceRange = {
  start: number
  end: number
}
type VariableUse = {
  name: string
  loc?: SourceRange
}
type ExpressionRecord = {
  variables: VariableUse[]
}
type ExpressionAnalysis = {
  seenVariable: Record<string, number>
  variableToExpMap: Map<string, Set<SimpleExpressionNode>>
  expressionRecords: Map<SimpleExpressionNode, ExpressionRecord>
  seenIdentifier: Set<string>
  localNames: Set<string>
  updatedVariable: Set<string>
  eagerVariable: Set<string>
}
type SeenExpression = {
  count: number
  first: SimpleExpressionNode
}
type ContentReplacement = {
  start: number
  end: number
  content: string
}
type ReplacementPlan = Map<SimpleExpressionNode, ContentReplacement[]>

const loopRefValueRE = /\b(_for_(?:item|key|index)\d+)\.value\b/

function replaceCachedLoopRef(str: string, cache: Map<string, string>): string {
  return str.replace(
    loopRefValueRE,
    (match, refVar: string) => cache.get(refVar) || match,
  )
}

function isInFunction(parentStack?: Node[]): boolean {
  return !!parentStack && parentStack.some(isFunctionType)
}

function isLoopRefValueMember(id: Identifier, parent?: Node | null): boolean {
  return (
    !!parent &&
    parent.type === 'MemberExpression' &&
    !parent.computed &&
    parent.object === id &&
    parent.property.type === 'Identifier' &&
    parent.property.name === 'value'
  )
}

function isMutatedTarget(
  node: Node,
  parent: Node | null | undefined,
  parentStack: Node[],
): boolean {
  if (!parent) return false
  return (
    (parent.type === 'AssignmentExpression' && parent.left === node) ||
    (parent.type === 'UpdateExpression' && parent.argument === node) ||
    isInDestructureAssignment(parent, parentStack)
  )
}

/**
 * Collects v-for loop refs (`_for_itemN.value`, etc.) that are read
 * unconditionally at least once and referenced at least twice outside nested
 * functions within a props factory, mapping each loop ref to a local variable.
 */
export function collectLoopRefCache(
  expressions: SimpleExpressionNode[],
  context: CodegenContext,
): Map<string, string> | undefined {
  const total = new Map<string, number>()
  const eager = new Set<string>()
  const updated = new Set<string>()
  const localNames = new Set<string>()

  const countRef = (refVar: string, lazy: boolean) => {
    total.set(refVar, (total.get(refVar) || 0) + 1)
    if (!lazy) eager.add(refVar)
  }

  const recordId = (name: string, lazy: boolean, mutated: boolean) => {
    const idMap = context.identifiers[name]
    if (!idMap || !idMap.length) return
    const replacement = idMap[0]
    if (isString(replacement)) {
      const match = loopRefValueRE.exec(replacement)
      if (!match) return
      const refVar = match[1]
      if (!context.loopRefs.has(refVar)) return
      if (mutated && replacement === match[0]) {
        updated.add(refVar)
      } else {
        countRef(refVar, lazy)
      }
    } else {
      recordExpr(replacement, lazy)
    }
  }

  const recordExpr = (exp: SimpleExpressionNode, parentLazy: boolean) => {
    exp = context.getExpressionReplacement(exp)
    if (
      exp.isStatic ||
      exp.ast === false ||
      exp.ast === undefined ||
      !exp.content.trim()
    ) {
      return
    }
    if (exp.ast === null) {
      recordId(exp.content, parentLazy, false)
      return
    }
    walkIdentifiers(
      exp.ast,
      (id, parent, parentStack, isReference, isLocal) => {
        if (
          isLocal ||
          (parent &&
            (parent.type === 'FunctionExpression' ||
              parent.type === 'ClassExpression') &&
            parent.id === id)
        ) {
          localNames.add(id.name)
          return
        }
        if (!isReference || isInFunction(parentStack)) return
        const lazy = parentLazy || isLazilyEvaluated(parentStack, id)
        if (context.loopRefs.has(id.name) && isLoopRefValueMember(id, parent)) {
          const grandParent = parentStack[parentStack.length - 2]
          if (isMutatedTarget(parent!, grandParent, parentStack.slice(0, -1))) {
            updated.add(id.name)
          } else {
            countRef(id.name, lazy)
          }
          return
        }
        recordId(id.name, lazy, isMutatedTarget(id, parent, parentStack))
      },
      true,
    )
  }

  for (const exp of expressions) {
    recordExpr(exp, false)
  }

  let cache: Map<string, string> | undefined
  for (const [refVar, count] of total) {
    if (count >= 2 && eager.has(refVar) && !updated.has(refVar)) {
      const hint = context.loopRefs.get(refVar)!
      const localName = context.getUniqueLocalName(hint, localNames)
      ;(cache ||= new Map()).set(refVar, localName)
    }
  }
  return cache
}

export function processExpressions(
  context: CodegenContext,
  expressions: SimpleExpressionNode[],
): ProcessedExpressionResult {
  const expressionReplacements = new Map<
    SimpleExpressionNode,
    SimpleExpressionNode
  >()
  // analyze variables
  const {
    seenVariable,
    variableToExpMap,
    expressionRecords,
    seenIdentifier,
    localNames,
    updatedVariable,
    eagerVariable,
  } = analyzeExpressions(expressions)
  const reservedNames = new Set<string>([...seenIdentifier, ...localNames])

  // process repeated identifiers and member expressions
  // e.g., `foo[baz]` will be transformed into `foo_baz`
  const varDeclarations = processRepeatedVariables(
    context,
    seenVariable,
    variableToExpMap,
    expressionRecords,
    seenIdentifier,
    updatedVariable,
    eagerVariable,
    reservedNames,
    expressionReplacements,
  )

  // process duplicate expressions after identifier and member expression handling.
  // e.g., `foo + bar` will be transformed into `foo_bar`
  const expDeclarations = processRepeatedExpressions(
    context,
    expressions,
    varDeclarations,
    updatedVariable,
    expressionRecords,
    reservedNames,
    expressionReplacements,
  )

  return {
    ...genDeclarations(
      [...varDeclarations, ...expDeclarations],
      context,
      localNames,
    ),
    expressionReplacements,
  }
}

function analyzeExpressions(
  expressions: SimpleExpressionNode[],
): ExpressionAnalysis {
  const seenVariable: Record<string, number> = Object.create(null)
  const variableToExpMap = new Map<string, Set<SimpleExpressionNode>>()
  const expressionRecords = new Map<SimpleExpressionNode, ExpressionRecord>()
  const seenIdentifier = new Set<string>()
  // names bound inside the expressions, e.g. `x` in `items.map(x => x.id)`
  const localNames = new Set<string>()
  const updatedVariable = new Set<string>()
  const eagerVariable = new Set<string>()

  const getRecord = (exp: SimpleExpressionNode): ExpressionRecord => {
    let record = expressionRecords.get(exp)
    if (!record) {
      expressionRecords.set(exp, (record = { variables: [] }))
    }
    return record
  }

  const registerVariable = (
    name: string,
    exp: SimpleExpressionNode,
    isIdentifier: boolean,
    loc?: SourceRange,
    parentStack: Node[] = [],
  ) => {
    if (isIdentifier) seenIdentifier.add(name)
    seenVariable[name] = (seenVariable[name] || 0) + 1
    variableToExpMap.set(
      name,
      (variableToExpMap.get(name) || new Set()).add(exp),
    )

    getRecord(exp).variables.push({ name, loc })

    if (
      parentStack.some(
        p => p.type === 'UpdateExpression' || p.type === 'AssignmentExpression',
      )
    ) {
      updatedVariable.add(name)
    }
    // a member expression is only hoisted when some usage evaluates it
    // unconditionally, e.g. `x === undefined ? '—' : x.y` must not read
    // `x.y` ahead of its guard
    if (isIdentifier || !isLazilyEvaluated(parentStack)) {
      eagerVariable.add(name)
    }
  }

  for (const exp of expressions) {
    if (!exp.ast) {
      exp.ast === null && registerVariable(exp.content, exp, true)
      continue
    }

    const seenParents = new Set<Node>()
    const seenIds = new Set<Node>()
    const knownIds: Record<string, number> = Object.create(null)
    walkIdentifiers(
      exp.ast,
      (currentNode, parent, parentStack, isReference, isLocal) => {
        if (
          isLocal ||
          // a function or class expression binds its own name in its body
          (parent &&
            (parent.type === 'FunctionExpression' ||
              parent.type === 'ClassExpression') &&
            parent.id === currentNode)
        ) {
          localNames.add(currentNode.name)
          return
        }
        if (!isReference) return

        if (parent && isMemberExpression(parent) && !seenParents.has(parent)) {
          seenParents.add(parent)
          let hasGlobalIdentifier = false
          let hasLocalIdentifier = false
          const memberExp = extractMemberExpression(parent, id => {
            if (knownIds[id.name] || id.name === 'arguments') {
              hasLocalIdentifier = true
              return
            }
            if (isGloballyAllowed(id.name)) hasGlobalIdentifier = true
            if (!seenIds.has(id)) {
              seenIds.add(id)
              registerVariable(id.name, exp, true, {
                start: id.start!,
                end: id.end!,
              })
            }
          })

          // skip a member expression that cannot be fully extracted,
          // e.g. obj[foo ? 'a' : 'b'] - caching the incomplete source would
          // generate invalid or incorrect code
          if (memberExp === undefined) return

          const parentOfMemberExp = parentStack[parentStack.length - 2]
          if (parentOfMemberExp && isCallExpression(parentOfMemberExp)) {
            return
          }

          // skip a member expression that an optional chain continues from
          // without `?.`, since the cached variable is accessed outside of the
          // chain and no longer short-circuits
          // e.g. obj?.foo.bar - `const _obj_foo = obj?.foo` then `_obj_foo.bar`
          let chainChild: Node = parent
          let index = parentStack.length - 2
          // a non-null assertion stays inside the chain, e.g. obj?.foo!.bar
          while (parentStack[index]?.type === 'TSNonNullExpression') {
            chainChild = parentStack[index--]
          }
          const chainParent = parentStack[index]
          if (
            chainParent &&
            chainParent.type === 'OptionalMemberExpression' &&
            !chainParent.optional &&
            chainParent.object === chainChild
          ) {
            return
          }

          // skip member expressions containing globally allowed or local identifiers
          // e.g. obj[Math.random()] - the call may have side effects
          // e.g. items.map(x => x[key]) - local bindings are not in outer scope
          if (hasGlobalIdentifier || hasLocalIdentifier) return

          registerVariable(
            memberExp,
            exp,
            false,
            { start: parent.start!, end: parent.end! },
            parentStack,
          )
        } else if (!seenIds.has(currentNode)) {
          seenIds.add(currentNode)
          registerVariable(
            currentNode.name,
            exp,
            true,
            { start: currentNode.start!, end: currentNode.end! },
            parentStack,
          )
        }
      },
      true,
      [],
      knownIds,
    )
  }

  return {
    seenVariable,
    seenIdentifier,
    localNames,
    variableToExpMap,
    expressionRecords,
    updatedVariable,
    eagerVariable,
  }
}

function getProcessedExpression(
  exp: SimpleExpressionNode,
  expressionReplacements: Map<SimpleExpressionNode, SimpleExpressionNode>,
): SimpleExpressionNode {
  return expressionReplacements.get(exp) || exp
}

function setExpressionReplacement(
  expressionReplacements: Map<SimpleExpressionNode, SimpleExpressionNode>,
  exp: SimpleExpressionNode,
  content: string,
  ast: Node | null,
): void {
  expressionReplacements.set(
    exp,
    extend(
      { ast },
      createSimpleExpression(content, exp.isStatic, exp.loc, exp.constType),
    ),
  )
}

/**
 * Whether a node is only evaluated lazily, given its ancestor chain - i.e. it
 * may be skipped entirely when a preceding condition is not met.
 */
const isLazilyEvaluated = (parentStack: Node[], node?: Node): boolean => {
  let i = parentStack.length - 1
  let child = node || parentStack[i--]
  for (; i >= 0; i--) {
    const parent = parentStack[i]
    switch (parent.type) {
      // `ok ? a : b` - the branches are only evaluated once a branch is taken
      case 'ConditionalExpression':
        if (parent.test !== child) return true
        break
      // `ok && a` / `ok || a` - the right hand side may not be evaluated
      case 'LogicalExpression':
        if (parent.right === child) return true
        break
      // `a ||= b` - the right hand side may not be evaluated either
      case 'AssignmentExpression':
        if (
          parent.right === child &&
          (parent.operator === '&&=' ||
            parent.operator === '||=' ||
            parent.operator === '??=')
        ) {
          return true
        }
        break
      // `a?.(b)` / `a?.[b]` - skipped entirely when `a` is nullish
      case 'OptionalCallExpression':
        if ((parent.arguments as Node[]).includes(child)) return true
        break
      case 'OptionalMemberExpression':
        if (parent.computed && (parent.property as Node) === child) return true
        break
      default:
        // a function body is only evaluated once the function is called
        if (isFunctionType(parent)) return true
    }
    child = parent
  }
  return false
}

function processRepeatedVariables(
  context: CodegenContext,
  seenVariable: Record<string, number>,
  variableToExpMap: Map<string, Set<SimpleExpressionNode>>,
  expressionRecords: Map<SimpleExpressionNode, ExpressionRecord>,
  seenIdentifier: Set<string>,
  updatedVariable: Set<string>,
  eagerVariable: Set<string>,
  reservedNames: Set<string>,
  expressionReplacements: Map<SimpleExpressionNode, SimpleExpressionNode>,
): DeclarationValue[] {
  const declarations: DeclarationValue[] = []
  const declaredNames = new Set<string>()
  const replacementPlan: ReplacementPlan = new Map()

  for (const [name, exps] of variableToExpMap) {
    if (updatedVariable.has(name)) continue
    // skip a member expression that is only read lazily, see `eagerVariable`
    if (!eagerVariable.has(name)) continue
    // skip globally allowed identifiers - they are not reactive and
    // their method calls (e.g. Math.random()) may have side effects
    if (isGloballyAllowed(name)) continue
    if (seenVariable[name] > 1) {
      const isIdentifier = seenIdentifier.has(name)
      const varName = isIdentifier
        ? name
        : getUniqueDeclarationName(genVarName(name), reservedNames)

      // replaces all non-identifiers with the new name. if node content
      // includes only one member expression, it will become an identifier,
      // e.g., foo[baz] -> foo_baz.
      // for identifiers, we don't need to replace the content - they will be
      // replaced during context.withId(..., ids)
      exps.forEach(node => {
        if (node.ast && varName !== name) {
          for (const variable of getExpressionVariables(
            expressionRecords,
            node,
          )) {
            if (variable.name === name && variable.loc) {
              queueContentReplacement(replacementPlan, node, {
                start: variable.loc.start - 1,
                end: variable.loc.end - 1,
                content: varName,
              })
            }
          }
        }
      })

      if (
        !declaredNames.has(varName) &&
        (!isIdentifier || shouldDeclareVariable(name, expressionRecords, exps))
      ) {
        declaredNames.add(varName)
        declarations.push({
          name: varName,
          isIdentifier,
          value: extend(
            { ast: isIdentifier ? null : parseExp(context, name) },
            createSimpleExpression(name),
          ),
          rawName: name,
          exps,
          seenCount: seenVariable[name],
        })
      }
    }
  }

  applyReplacementPlan(context, expressionReplacements, replacementPlan)

  return declarations
}

function shouldDeclareVariable(
  name: string,
  expressionRecords: Map<SimpleExpressionNode, ExpressionRecord>,
  exps: Set<SimpleExpressionNode>,
): boolean {
  const variableUsages: VariableUse[][] = []
  let allSingleVariable = true
  let hasRepeatedName = false
  let hasDifferentLength = false

  outer: for (const exp of exps) {
    const variables = getExpressionVariables(expressionRecords, exp)

    if (allSingleVariable && variables.length !== 1) {
      allSingleVariable = false
    }

    if (
      !hasDifferentLength &&
      variableUsages.length > 0 &&
      variables.length !== variableUsages[0].length
    ) {
      hasDifferentLength = true
    }

    let nameCount = 0
    for (const variable of variables) {
      if (variable.name === name && ++nameCount > 1) {
        hasRepeatedName = true
        break outer
      }
    }

    variableUsages.push(variables)
  }

  // assume name equals to `foo`
  // if each expression only references `foo`, declaration is needed
  // to avoid reactivity tracking
  // e.g., [[foo],[foo]]
  if (allSingleVariable) {
    return true
  }

  // if `foo` appears multiple times in one array, declaration is needed
  // e.g., [[foo,foo]]
  if (hasRepeatedName) {
    return true
  }

  const first = variableUsages[0]
  // if arrays have different lengths, declaration is needed
  // e.g., [[foo],[foo,bar]]
  if (hasDifferentLength) {
    // special case, no declaration needed if one array is a subset of the other
    // because they will be treated as repeated expressions
    // e.g., [[foo,bar],[foo,foo,bar]] -> const foo_bar = _ctx.foo + _ctx.bar
    for (const variables of variableUsages) {
      if (variables.length === first.length) {
        continue
      }

      const longer = variables.length > first.length ? variables : first
      const shorter = variables.length > first.length ? first : variables
      const shorterNames = new Set<string>()
      for (const variable of shorter) {
        shorterNames.add(variable.name)
      }

      let isSubset = true
      for (const variable of longer) {
        if (!shorterNames.has(variable.name)) {
          isSubset = false
          break
        }
      }
      if (isSubset) {
        return false
      }
    }
    return true
  }
  // if arrays are identical, no declaration needed
  // because they will be treated as repeated expressions
  // e.g., [[foo,bar],[foo,bar]] -> const foo_bar = _ctx.foo + _ctx.bar
  for (const variables of variableUsages) {
    for (let i = 0; i < variables.length; i++) {
      if (variables[i].name !== first[i].name) {
        return true
      }
    }
  }

  return false
}

function processRepeatedExpressions(
  context: CodegenContext,
  expressions: SimpleExpressionNode[],
  varDeclarations: DeclarationValue[],
  updatedVariable: Set<string>,
  expressionRecords: Map<SimpleExpressionNode, ExpressionRecord>,
  reservedNames: Set<string>,
  expressionReplacements: Map<SimpleExpressionNode, SimpleExpressionNode>,
): DeclarationValue[] {
  const declarations: DeclarationValue[] = []
  const seenExp = new Map<string, SeenExpression>()

  for (const exp of expressions) {
    const vars = expressionRecords.get(exp)?.variables
    if (!vars) continue

    const processed = getProcessedExpression(exp, expressionReplacements)
    if (canCacheExpression(processed, vars, updatedVariable)) {
      const seen = seenExp.get(processed.content)
      if (seen) {
        seen.count++
      } else {
        seenExp.set(processed.content, { count: 1, first: exp })
      }
    }
  }

  const repeatedExpressions = [...seenExp].sort(
    ([contentA], [contentB]) => contentB.length - contentA.length,
  )
  for (const [content, { count, first }] of repeatedExpressions) {
    if (count > 1) {
      // foo + baz -> foo_baz
      // if foo and baz have no other references, we don't need to declare separate variables
      // instead of:
      // const foo = _ctx.foo
      // const baz = _ctx.baz
      // const foo_baz = foo + baz
      // we can generate:
      // const foo_baz = _ctx.foo + _ctx.baz
      const removedDeclarations: Array<{ name: string; rawName: string }> = []
      for (let i = varDeclarations.length - 1; i >= 0; i--) {
        const item = varDeclarations[i]
        const shouldRemove = [...item.exps!].every(
          node =>
            getProcessedExpression(node, expressionReplacements).content ===
              content && item.seenCount === count,
        )
        if (shouldRemove) {
          removedDeclarations.push({
            name: item.name,
            rawName: item.rawName!,
          })
          reservedNames.delete(item.name)
          varDeclarations.splice(i, 1)
        }
      }
      const value = extend(
        {},
        getProcessedExpression(first, expressionReplacements),
      )
      const restorePlan: ContentReplacement[] = []
      for (const { name, rawName } of removedDeclarations) {
        restorePlan.push(...findIdentifierReplacements(value, name, rawName))
      }
      if (restorePlan.length) {
        value.content = applyContentReplacements(value.content, restorePlan)
        if (value.ast) value.ast = parseExp(context, value.content)
      }
      const varName = getUniqueDeclarationName(
        genVarName(content),
        reservedNames,
      )
      declarations.push({
        name: varName,
        value,
      })

      // assume content equals to `foo + baz`
      for (const exp of expressions) {
        const processed = getProcessedExpression(exp, expressionReplacements)
        // foo + baz -> foo_baz
        if (processed.content === content) {
          setExpressionReplacement(expressionReplacements, exp, varName, null)
        }
        // (foo + baz) * qux -> (foo_baz) * qux
        // An optional chain may continue past the cached expression, so only
        // replace exact matches to preserve short-circuiting.
        else if (
          !content.includes('?.') &&
          processed.content.includes(content)
        ) {
          const replacements = findContentReplacements(
            processed,
            content,
            varName,
          )
          if (replacements.length) {
            const replacedContent = applyContentReplacements(
              processed.content,
              replacements,
            )
            setExpressionReplacement(
              expressionReplacements,
              exp,
              replacedContent,
              parseExp(context, replacedContent),
            )
          }
        }
      }
    }
  }

  return declarations
}

function canCacheExpression(
  processed: SimpleExpressionNode,
  vars: VariableUse[],
  updatedVariable: Set<string>,
): boolean {
  if (!processed.ast || processed.ast.type === 'Identifier') {
    return false
  }

  for (const { name } of vars) {
    if (updatedVariable.has(name) || isGloballyAllowed(name)) {
      return false
    }
  }

  return true
}

function getExpressionVariables(
  expressionRecords: Map<SimpleExpressionNode, ExpressionRecord>,
  exp: SimpleExpressionNode,
): VariableUse[] {
  return expressionRecords.get(exp)?.variables || []
}

function queueContentReplacement(
  replacementPlan: ReplacementPlan,
  exp: SimpleExpressionNode,
  replacement: ContentReplacement,
): void {
  const replacements = replacementPlan.get(exp)
  if (replacements) {
    replacements.push(replacement)
  } else {
    replacementPlan.set(exp, [replacement])
  }
}

function applyReplacementPlan(
  context: CodegenContext,
  expressionReplacements: Map<SimpleExpressionNode, SimpleExpressionNode>,
  replacementPlan: ReplacementPlan,
): void {
  for (const [exp, replacements] of replacementPlan) {
    const content = applyContentReplacements(
      getProcessedExpression(exp, expressionReplacements).content,
      replacements,
    )
    setExpressionReplacement(
      expressionReplacements,
      exp,
      content,
      parseExp(context, content),
    )
  }
}

function findContentReplacements(
  exp: SimpleExpressionNode,
  content: string,
  replacement: string,
): ContentReplacement[] {
  // a textual match is only interchangeable with the cached variable when it
  // spans a whole node, otherwise it cuts across operator precedence or
  // literal boundaries
  const nodeRanges = getNodeRanges(exp)
  if (!nodeRanges.size) return []

  const replacements: ContentReplacement[] = []
  let searchStart = 0
  let start = exp.content.indexOf(content, searchStart)
  while (start !== -1) {
    const end = start + content.length
    if (nodeRanges.has(`${start}:${end}`)) {
      replacements.push({ start, end, content: replacement })
      searchStart = end
    } else {
      searchStart = start + 1
    }
    start = exp.content.indexOf(content, searchStart)
  }

  return replacements
}

function findIdentifierReplacements(
  exp: SimpleExpressionNode,
  name: string,
  replacement: string,
): ContentReplacement[] {
  const replacements: ContentReplacement[] = []
  for (const { start, end } of getIdentifierRanges(exp)) {
    if (exp.content.slice(start, end) === name) {
      replacements.push({ start, end, content: replacement })
    }
  }
  return replacements
}

function getNodeRanges(exp: SimpleExpressionNode): Set<string> {
  const ranges = new Set<string>()
  if (!exp.ast || typeof exp.ast !== 'object') return ranges

  walk(exp.ast, {
    enter(node: Node) {
      // Skip nested scopes, template text, and type-only subtrees.
      if (
        isFunctionType(node) ||
        node.type === 'TemplateElement' ||
        (node.type.startsWith('TS') && !TS_NODE_TYPES.includes(node.type))
      ) {
        return this.skip()
      }
      // range is offset by -1 due to the wrapping parens when parsed
      if (node.start != null && node.end != null) {
        ranges.add(`${node.start - 1}:${node.end - 1}`)
      }
    },
  })
  return ranges
}

function getIdentifierRanges(exp: SimpleExpressionNode): SourceRange[] {
  if (!exp.ast || typeof exp.ast !== 'object') return []

  const identifiers: SourceRange[] = []
  walkIdentifiers(
    exp.ast,
    id => {
      identifiers.push({ start: id.start! - 1, end: id.end! - 1 })
    },
    false,
  )
  return identifiers
}

function applyContentReplacements(
  content: string,
  replacements: ContentReplacement[],
): string {
  // the outermost replacement goes first when starts are equal
  replacements.sort((a, b) => a.start - b.start || b.end - a.end)
  let result = ''
  let offset = 0
  for (const { start, end, content: replacement } of replacements) {
    // covered by an applied replacement, e.g. `bar[0]` in `foo[bar[0].baz]`
    if (start < offset) continue
    result += content.slice(offset, start) + replacement
    offset = end
  }
  return result + content.slice(offset)
}

function genDeclarations(
  declarations: DeclarationValue[],
  context: CodegenContext,
  localNames: Set<string>,
) {
  const [frag, push] = buildCodeFragment()
  const ids: Record<string, string> = Object.create(null)
  // a local binding of the same name would shadow the declared variable
  const scopeNames = new Set(localNames)

  // process identifiers first as expressions may rely on them
  declarations.forEach(({ name, isIdentifier, value }) => {
    if (isIdentifier) {
      const varName = (ids[name] = context.getUniqueLocalName(
        `_${name}`,
        scopeNames,
      ))
      push(`const ${varName} = `, genExpression(value, context), NEWLINE)
    }
  })

  // process expressions
  declarations.forEach(({ name, isIdentifier, value }) => {
    if (!isIdentifier) {
      const varName = context.getUniqueLocalName(`_${name}`, scopeNames)
      push(
        `const ${varName} = `,
        context.withId(() => genExpression(value, context), ids),
        NEWLINE,
      )
      ids[name] = varName
    }
  })

  return { ids, frag }
}

function parseExp(context: CodegenContext, content: string): Node {
  return parseExpression(
    `(${content})`,
    getParserOptions(context.options.expressionPlugins),
  )
}

export function genVarName(exp: string): string {
  return `${exp
    .replace(/[^a-zA-Z0-9]/g, '_')
    .replace(/_+/g, '_')
    .replace(/_+$/, '')
    // the name is spliced into other expressions, keep it a valid identifier
    .replace(/^\d/, '_$&')}`
}

function getUniqueDeclarationName(
  baseName: string,
  reservedNames: Set<string>,
): string {
  const normalizedBase = baseName || 'exp'
  let name = normalizedBase
  let i = 1
  while (reservedNames.has(name)) {
    name = `${normalizedBase}_${i++}`
  }
  reservedNames.add(name)
  return name
}

/**
 * Returns the source of a member expression, or `undefined` if it contains a
 * node that cannot be extracted, e.g. `foo[bar ? 'a' : 'b']`. Such expressions
 * must not be cached - the extracted source would be incomplete.
 */
function extractMemberExpression(
  exp: Node,
  onIdentifier: (id: Identifier) => void,
): string | undefined {
  if (!exp) return
  switch (exp.type) {
    case 'Identifier': // foo[bar]
      onIdentifier(exp)
      return exp.name
    case 'StringLiteral': // foo['bar']
      return exp.extra ? (exp.extra.raw as string) : exp.value
    case 'NumericLiteral': // foo[0]
      return exp.value.toString()
    case 'BinaryExpression': {
      // foo[bar + 1]
      const left = extractMemberExpression(exp.left, onIdentifier)
      const right = extractMemberExpression(exp.right, onIdentifier)
      if (left === undefined || right === undefined) return
      const expression = `${left} ${exp.operator} ${right}`
      return exp.extra?.parenthesized ? `(${expression})` : expression
    }
    case 'CallExpression': // foo[bar(baz)]
    case 'OptionalCallExpression': {
      // foo[bar?.(baz)]
      const callee = extractMemberExpression(exp.callee, onIdentifier)
      const args = exp.arguments.map(arg =>
        extractMemberExpression(arg, onIdentifier),
      )
      if (callee === undefined || args.some(arg => arg === undefined)) return
      const optional = exp.type === 'OptionalCallExpression' ? '?.' : ''
      return `${callee}${optional}(${args.join(', ')})`
    }
    case 'MemberExpression': // foo[bar.baz]
    case 'OptionalMemberExpression': {
      // foo?.bar
      const object = extractMemberExpression(exp.object, onIdentifier)
      const property = extractMemberExpression(
        exp.property,
        exp.computed ? onIdentifier : NOOP,
      )
      if (object === undefined || property === undefined) return
      const optional = exp.type === 'OptionalMemberExpression' && exp.optional
      const prop = exp.computed
        ? `${optional ? '?.' : ''}[${property}]`
        : `${optional ? '?.' : '.'}${property}`
      return `${object}${prop}`
    }
    case 'TSNonNullExpression': // foo!.bar
      return extractMemberExpression(exp.expression, onIdentifier)
    default:
      return
  }
}

const isCallExpression = (node: Node) => {
  return (
    node.type === 'CallExpression' || node.type === 'OptionalCallExpression'
  )
}

const isMemberExpression = (node: Node) => {
  return (
    node.type === 'MemberExpression' ||
    node.type === 'OptionalMemberExpression' ||
    node.type === 'TSNonNullExpression'
  )
}
