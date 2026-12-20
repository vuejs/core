import {
  type AttributeNode,
  type ComponentNode,
  type DirectiveNode,
  type ElementNode,
  ElementTypes,
  NodeTypes,
  type RootNode,
  type SimpleExpressionNode,
  type SourceLocation,
  type TemplateChildNode,
  type TemplateNode,
  createSimpleExpression,
  isStaticArgOf,
} from '@vue/compiler-dom'
import { extend } from '@vue/shared'
import {
  type BlockIRNode,
  DynamicFlag,
  type IRDynamicInfo,
  IRNodeTypes,
} from '../ir'

export const newDynamic = (loc?: SourceLocation): IRDynamicInfo => ({
  flags: DynamicFlag.REFERENCED,
  children: [],
  loc,
})

export const newBlock = (node: BlockIRNode['node']): BlockIRNode => ({
  type: IRNodeTypes.BLOCK,
  node,
  dynamic: newDynamic(),
  effect: [],
  operation: [],
  returns: [],
  tempId: 0,
  deferredOperationIndex: 0,
  deferredEffectIndex: 0,
})

export function wrapTemplate(node: ElementNode, dirs: string[]): TemplateNode {
  // If the node is already a template, check if it has other structural directives
  // that should be preserved (e.g., v-for when we're processing v-if)
  if (node.tagType === ElementTypes.TEMPLATE) {
    // Check if there are other structural directives that are NOT in the current dirs list
    const otherStructuralDirs = ['if', 'else-if', 'else', 'for']
    const hasOtherStructuralDir = node.props.some(
      prop =>
        prop.type === NodeTypes.DIRECTIVE &&
        otherStructuralDirs.includes(prop.name) &&
        !dirs.includes(prop.name),
    )

    // If no other structural directives, just return the node as is
    if (!hasOtherStructuralDir) {
      return node
    }

    // Otherwise, we need to wrap it: keep the current directive on the wrapper,
    // and pass the rest (including the other structural directive) to the child
    const reserved: Array<AttributeNode | DirectiveNode> = []
    const pass: Array<AttributeNode | DirectiveNode> = []
    node.props.forEach(prop => {
      if (prop.type === NodeTypes.DIRECTIVE && dirs.includes(prop.name)) {
        reserved.push(prop)
      } else {
        pass.push(prop)
      }
    })

    return extend({}, node, {
      type: NodeTypes.ELEMENT,
      tag: 'template',
      props: reserved,
      tagType: ElementTypes.TEMPLATE,
      children: [extend({}, node, { props: pass } as TemplateChildNode)],
    } as Partial<TemplateNode>)
  }

  const reserved: Array<AttributeNode | DirectiveNode> = []
  const pass: Array<AttributeNode | DirectiveNode> = []
  node.props.forEach(prop => {
    if (
      prop.type === NodeTypes.DIRECTIVE &&
      (dirs.includes(prop.name) ||
        (prop.name === 'bind' &&
          isStaticArgOf(prop.arg, 'key') &&
          dirs.includes('key')))
    ) {
      reserved.push(prop)
      // same as vdom: the key of a `<slot>` is also a slot prop, so the
      // outlet keeps it too
      if (prop.name === 'bind' && node.tagType === ElementTypes.SLOT)
        pass.push(prop)
    } else {
      pass.push(prop)
    }
  })

  return extend({}, node, {
    type: NodeTypes.ELEMENT,
    tag: 'template',
    props: reserved,
    tagType: ElementTypes.TEMPLATE,
    children: [extend({}, node, { props: pass } as TemplateChildNode)],
  } as Partial<TemplateNode>)
}

export const EMPTY_EXPRESSION: SimpleExpressionNode = createSimpleExpression(
  '',
  true,
)

export function isFragmentNode(
  node: RootNode | TemplateChildNode,
): node is RootNode | TemplateNode | ComponentNode {
  return (
    node.type === NodeTypes.ROOT ||
    (node.type === NodeTypes.ELEMENT &&
      (node.tagType === ElementTypes.TEMPLATE ||
        node.tagType === ElementTypes.COMPONENT))
  )
}
