import {
  ElementTypes,
  NodeTypes,
  type SimpleExpressionNode,
  createSimpleExpression,
} from '@vue/compiler-dom'
import type { NodeTransform } from '../transform'
import { IRNodeTypes } from '../ir'
import { normalizeBindShorthand } from './vBind'
import { findProp, isConstantExpression } from '../utils'
import { EMPTY_EXPRESSION } from './utils'

export const transformTemplateRef: NodeTransform = (node, context) => {
  if (
    node.type !== NodeTypes.ELEMENT ||
    // same as vdom: a ref on a <template> v-if, v-for or slot is ignored
    node.tagType === ElementTypes.TEMPLATE
  )
    return

  const dir = findProp(node, 'ref', false, true)
  if (!dir) return

  context.ir.hasTemplateRef = true

  let value: SimpleExpressionNode
  if (dir.type === NodeTypes.DIRECTIVE) {
    value = dir.exp || normalizeBindShorthand(dir.arg!, context)
  } else {
    value = dir.value
      ? createSimpleExpression(dir.value.content, true, dir.value.loc)
      : EMPTY_EXPRESSION
  }

  return () => {
    const { operation } = context.dynamic
    if (operation?.type === IRNodeTypes.SLOT_OUTLET_NODE) {
      operation.hasRef = true
    }
    const id = context.reference()
    const effect = !isConstantExpression(value, context.options.bindingMetadata)
    context.registerEffect([value], {
      type: IRNodeTypes.SET_TEMPLATE_REF,
      element: id,
      value,
      refFor: !!context.inVFor,
      effect,
    })
  }
}
