import {
  type IREffect,
  IRNodeTypes,
  type InsertionState,
  type OperationNode,
  isBlockOperation,
} from '../ir'
import type { CodegenContext } from '../generate'
import type { SourceLocation } from '@vue/compiler-dom'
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
  for (const operation of opers) {
    push(genOperationWithInsertionState(operation, context))
  }
  return frag
}

export function genOperationWithInsertionState(
  oper: OperationNode,
  context: CodegenContext,
  loc?: SourceLocation,
): CodeFragment[] {
  const [frag, push] = buildCodeFragment()
  if (isBlockOperation(oper) && oper.parent) {
    push(genInsertionState(oper, context))
  }
  push(genOperation(oper, context, loc))
  return frag
}

// Only block declarations use this location. Other operations keep their
// expression mappings rather than taking credit for the whole node.
export function genOperation(
  oper: OperationNode,
  context: CodegenContext,
  loc?: SourceLocation,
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
      return genIf(oper, context, loc)
    case IRNodeTypes.FOR:
      return genFor(oper, context, loc)
    case IRNodeTypes.KEY:
      return genKey(oper, context, loc)
    case IRNodeTypes.CREATE_COMPONENT_NODE:
      return genCreateComponent(oper, context, loc)
    case IRNodeTypes.SLOT_OUTLET_NODE:
      return genSlotOutlet(oper, context, loc)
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
  genLifted?: (effect: IREffect) => CodeFragment[] | undefined,
): CodeFragment[] {
  const [frag, push] = buildCodeFragment()
  let reactive: IREffect[] = []
  let lifted: CodeFragment[] = []
  const flush = () => {
    push(genReactiveEffects(reactive, context), lifted)
    reactive = []
    lifted = []
  }
  for (const effect of effects) {
    const liftedFrag = genLifted && genLifted(effect)
    if (liftedFrag) {
      // A lifted binding keeps its place. Where that would split a render
      // effect it runs right after it instead, but still ahead of a template
      // ref, which may read what the binding wrote.
      if (reactive.length) lifted.push(liftedFrag)
      else push(liftedFrag)
    } else if (effect.once) {
      flush()
      push(genOperations(effect.operations, context))
    } else {
      if (
        lifted.length &&
        effect.operations.some(
          oper => oper.type === IRNodeTypes.SET_TEMPLATE_REF,
        )
      ) {
        flush()
      }
      reactive.push(effect)
    }
  }
  flush()
  return frag
}

function genReactiveEffects(
  effects: IREffect[],
  context: CodegenContext,
): CodeFragment[] {
  const { helper } = context
  const expressions = effects.flatMap(effect => effect.expressions)
  const [frag, push, unshift] = buildCodeFragment()
  let operationsCount = 0
  const {
    ids,
    frag: declarationFrags,
    expressionReplacements,
  } = processExpressions(context, expressions)
  if (!declarationFrags.length) {
    const effect = effects.length === 1 ? effects[0] : undefined
    const operation =
      effect && effect.operations.length === 1
        ? effect.operations[0]
        : undefined
    if (
      operation &&
      operation.type === IRNodeTypes.SET_TEMPLATE_REF &&
      // Keep ref-for on the render-effect path so v-for branches reuse the
      // root/slot-owner scoped _setTemplateRef instead of allocating a setter
      // and its tracking WeakMaps for each item.
      !operation.refFor
    ) {
      return genSetTemplateRefBinding(operation, context)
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
    }

    if (effects.length) {
      unshift(NEWLINE, `${helper('renderEffect')}(() => `)
      push(`)`)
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
