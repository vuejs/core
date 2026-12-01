import {
  type IREffect,
  IRNodeTypes,
  type InsertionState,
  type OperationNode,
  isBlockOperation,
} from '../ir'
import type { CodegenContext } from '../generate'
import { genInsertNode } from './dom'
import { genHoistedHandlers, genSetDynamicEvents, genSetEvent } from './event'
import { genFor } from './for'
import { genSetHtml } from './html'
import { genIf } from './if'
import { genDynamicProps, genSetProp, genSyncSelectValue } from './prop'
import { genSetTemplateRef, genSetTemplateRefBinding } from './templateRef'
import { genGetTextChild, genSetText } from './text'
import {
  type CodeFragment,
  INDENT_END,
  INDENT_START,
  NEWLINE,
  buildCodeFragment,
  genCall,
  isNestedFragments,
} from './utils'
import { genCreateComponent } from './component'
import { genSlotOutlet } from './slotOutlet'
import { processExpressions } from './expression'
import { genBuiltinDirective } from './directive'
import { genKey, genSetBlockKey } from './key'

export function genOperations(
  opers: OperationNode[],
  context: CodegenContext,
): CodeFragment[] {
  const [frag, push] = buildCodeFragment()
  const onceOps = context.isDirectSlotBlock
    ? context.block.onceOperations
    : undefined
  if (!onceOps || !onceOps.size) {
    for (const operation of opers) {
      push(genOperationWithInsertionState(operation, context))
    }
    return frag
  }

  for (let i = 0; i < opers.length;) {
    if (!onceOps.has(opers[i])) {
      push(genOperationWithInsertionState(opers[i], context))
      i++
      continue
    }
    const opFrags: CodeFragment[] = []
    const start = i
    while (i < opers.length && onceOps.has(opers[i])) {
      opFrags.push(genOperationWithInsertionState(opers[i], context))
      i++
    }
    if (i - start === 1 && countNewlines(opFrags) <= 1) {
      push(
        NEWLINE,
        genCall(context.helper('withOnce'), [
          '() => ',
          withoutNewlines(opFrags),
        ]),
      )
    } else {
      push(
        NEWLINE,
        genCall(context.helper('withOnce'), [
          '() => {',
          INDENT_START,
          ...opFrags,
          INDENT_END,
          NEWLINE,
          '}',
        ]),
      )
    }
  }
  return frag
}

export function genOperationWithInsertionState(
  oper: OperationNode,
  context: CodegenContext,
): CodeFragment[] {
  const [frag, push] = buildCodeFragment()
  if (isBlockOperation(oper) && oper.parent) {
    push(genInsertionState(oper, context))
  }
  push(genOperation(oper, context))
  return frag
}

export function genOperation(
  oper: OperationNode,
  context: CodegenContext,
): CodeFragment[] {
  switch (oper.type) {
    case IRNodeTypes.SET_BLOCK_KEY:
      return genSetBlockKey(oper, context)
    case IRNodeTypes.SET_PROP:
      return genSetProp(oper, context)
    case IRNodeTypes.SET_DYNAMIC_PROPS:
      return genDynamicProps(oper, context)
    case IRNodeTypes.SYNC_SELECT_VALUE:
      return genSyncSelectValue(oper, context)
    case IRNodeTypes.SET_TEXT:
      return genSetText(oper, context)
    case IRNodeTypes.SET_EVENT:
      return genSetEvent(oper, context)
    case IRNodeTypes.SET_DYNAMIC_EVENTS:
      return genSetDynamicEvents(oper, context)
    case IRNodeTypes.SET_HTML:
      return genSetHtml(oper, context)
    case IRNodeTypes.SET_TEMPLATE_REF:
      return genSetTemplateRef(oper, context)
    case IRNodeTypes.INSERT_NODE:
      return genInsertNode(oper, context)
    case IRNodeTypes.IF:
      return genIf(oper, context)
    case IRNodeTypes.FOR:
      return genFor(oper, context)
    case IRNodeTypes.KEY:
      return genKey(oper, context)
    case IRNodeTypes.CREATE_COMPONENT_NODE:
      return genCreateComponent(oper, context)
    case IRNodeTypes.SLOT_OUTLET_NODE:
      return genSlotOutlet(oper, context)
    case IRNodeTypes.DIRECTIVE:
      return genBuiltinDirective(oper, context)
    case IRNodeTypes.GET_TEXT_CHILD:
      return genGetTextChild(oper, context)
    default:
      const exhaustiveCheck: never = oper
      throw new Error(
        `Unhandled operation type in genOperation: ${exhaustiveCheck}`,
      )
  }
}

export function genEffects(
  effects: IREffect[],
  context: CodegenContext,
  genExtraFrag?: () => CodeFragment[],
): CodeFragment[] {
  const [frag, push] = buildCodeFragment()
  let start = 0
  for (let i = 0; i < effects.length; i++) {
    const effect = effects[i]
    if (effect.once) {
      push(genReactiveEffects(effects.slice(start, i), context))
      push(genOperations(effect.operations, context))
      start = i + 1
    }
  }
  push(genReactiveEffects(effects.slice(start), context, genExtraFrag))
  return frag
}

function genReactiveEffects(
  effects: IREffect[],
  context: CodegenContext,
  genExtraFrag?: () => CodeFragment[],
): CodeFragment[] {
  const { helper } = context
  const expressions = effects.flatMap(effect => effect.expressions)
  const [frag, push, unshift] = buildCodeFragment()
  const shouldDeclare = genExtraFrag === undefined
  let operationsCount = 0
  const {
    ids,
    frag: declarationFrags,
    varNames,
    expressionReplacements,
  } = processExpressions(context, expressions, shouldDeclare)
  if (shouldDeclare && !declarationFrags.length && !varNames.length) {
    const effect = effects.length === 1 ? effects[0] : undefined
    const operation =
      effect && effect.operations.length === 1
        ? effect.operations[0]
        : undefined
    if (
      operation &&
      operation.type === IRNodeTypes.SET_TEMPLATE_REF &&
      operation.effect &&
      // Keep ref-for on the render-effect path so v-for branches reuse the
      // root/slot-owner scoped _setTemplateRef instead of allocating a setter
      // and its tracking WeakMaps for each item.
      !operation.refFor
    ) {
      return context.withExpressionReplacements(expressionReplacements, () =>
        context.withId(() => genSetTemplateRefBinding(operation, context), ids),
      )
    }
  }
  // after processExpressions, so the handler names avoid the ones it declares
  const handlerFrags = genHoistedHandlers(effects, context)
  return context.withExpressionReplacements(expressionReplacements, () => {
    push(declarationFrags)
    // one id scope for the whole group; the hoisted handlers above stay
    // outside it so they don't capture the values cached by this effect
    context.withId(() => {
      for (let i = 0; i < effects.length; i++) {
        const effect = effects[i]
        operationsCount += effect.operations.length
        const frags = genEffect(effect, context)
        i > 0 && push(NEWLINE)
        if (lastFragment(frag) === ')' && firstFragment(frags) === '(') {
          push(';')
        }
        push(frags)
      }
    }, ids)

    const newLineCount = countNewlines(frag)
    if (
      newLineCount > 1 ||
      operationsCount > 1 ||
      declarationFrags.length > 0
    ) {
      unshift(`{`, INDENT_START, NEWLINE)
      push(INDENT_END, NEWLINE, '}')
      if (!effects.length) {
        unshift(NEWLINE)
      }
    }

    if (effects.length) {
      unshift(NEWLINE, `${helper('renderEffect')}(() => `)
      push(`)`)
    }

    if (!shouldDeclare && varNames.length) {
      unshift(NEWLINE, `let `, varNames.join(', '))
    }

    if (genExtraFrag) {
      push(context.withId(genExtraFrag, ids))
    }

    unshift(handlerFrags)
    return frag
  })
}

export function genEffect(
  { operations }: IREffect,
  context: CodegenContext,
): CodeFragment[] {
  const [frag, push] = buildCodeFragment()
  const operationsExps = genOperations(operations, context)
  const newlineCount = countNewlines(operationsExps)

  if (newlineCount > 1) {
    push(operationsExps)
  } else {
    push(withoutNewlines(operationsExps))
  }

  return frag
}

// a generator's output is one nested item, so the questions genReactiveEffects
// asks of the flat code descend into it
const NO_FRAGMENT = Symbol()

function firstFragment(
  frags: CodeFragment[],
): CodeFragment | typeof NO_FRAGMENT {
  for (const frag of frags) {
    if (isNestedFragments(frag)) {
      const inner = firstFragment(frag)
      if (inner !== NO_FRAGMENT) return inner
    } else {
      return frag
    }
  }
  return NO_FRAGMENT
}

function lastFragment(
  frags: CodeFragment[],
): CodeFragment | typeof NO_FRAGMENT {
  for (let i = frags.length - 1; i >= 0; i--) {
    const frag = frags[i]
    if (isNestedFragments(frag)) {
      const inner = lastFragment(frag)
      if (inner !== NO_FRAGMENT) return inner
    } else {
      return frag
    }
  }
  return NO_FRAGMENT
}

function countNewlines(frags: CodeFragment[]): number {
  let count = 0
  for (const frag of frags) {
    if (frag === NEWLINE) count++
    else if (isNestedFragments(frag)) count += countNewlines(frag)
  }
  return count
}

function withoutNewlines(
  frags: CodeFragment[],
  out: CodeFragment[] = [],
): CodeFragment[] {
  for (const frag of frags) {
    if (frag === NEWLINE) continue
    if (isNestedFragments(frag)) withoutNewlines(frag, out)
    else out.push(frag)
  }
  return out
}

export function genInsertionState(
  operation: InsertionState,
  context: CodegenContext,
): CodeFragment[] {
  const { parent, anchor, appendIndex } = operation
  return [
    NEWLINE,
    genCall(
      context.helper('setInsertionState'),
      `n${parent}`,
      // see setInsertionState() in runtime-vapor for the anchor/index
      // contract; the append index is omitted when 0
      anchor != null
        ? `n${anchor}`
        : appendIndex
          ? String(appendIndex)
          : undefined,
    ),
  ]
}
