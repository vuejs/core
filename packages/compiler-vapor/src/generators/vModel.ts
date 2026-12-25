import type { CodegenContext } from '../generate'
import type { DirectiveIRNode } from '../ir'
import { type CodeFragment, genCall } from './utils'
import { genExpression } from './expression'
import type { SimpleExpressionNode } from '@vue/compiler-dom'
import { genDirectiveModifiers } from './modifier'

const helperMap = {
  text: 'applyTextModel',
  radio: 'applyRadioModel',
  checkbox: 'applyCheckboxModel',
  select: 'applySelectModel',
  dynamic: 'applyDynamicModel',
} as const

// This is only for built-in v-model on native elements.
export function genVModel(
  oper: DirectiveIRNode,
  context: CodegenContext,
): CodeFragment[] {
  const {
    modelType,
    element,
    dir: { exp, modifiers },
  } = oper

  return genCall(
    context.helper(helperMap[modelType!]),
    `n${element}`,
    // getter
    [`() => (`, genExpression(exp!, context), `)`],
    // setter
    genModelHandler(exp!, context),
    // modifiers
    modifiers.length
      ? `{ ${genDirectiveModifiers(modifiers.map(e => e.content))} }`
      : undefined,
  )
}

export function genModelHandler(
  exp: SimpleExpressionNode,
  context: CodegenContext,
): CodeFragment[] {
  const value =
    context.options.inline && context.bindingNames.has('_value')
      ? context.getUniqueLocalName('_value')
      : '_value'
  return [
    `${context.options.isTS ? `(${value}: any)` : value} => (`,
    context.withLoopRefCache(undefined, () =>
      genExpression(exp, context, value),
    ),
    ')',
  ]
}
