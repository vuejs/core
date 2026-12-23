import { isGloballyAllowed, isOn } from '@vue/shared'
import {
  type AttributeNode,
  type BindingMetadata,
  BindingTypes,
  type ElementNode,
  NodeTypes,
  type RootNode,
  type SimpleExpressionNode,
  type TemplateChildNode,
  findDir as _findDir,
  findProp as _findProp,
  createSimpleExpression,
  isConstantNode,
  isLiteralWhitelisted,
  isStaticNode,
  isTemplateNode,
  isVSlot,
  unwrapTSNode,
} from '@vue/compiler-dom'
import type { Node } from '@babel/types'
import {
  type BlockIRNode,
  type DirectiveIRNode,
  IRNodeTypes,
  type OperationNode,
  type VaporDirectiveNode,
} from './ir'
import { EMPTY_EXPRESSION } from './transforms/utils'
import type { TransformContext } from './transform'
import type { CodegenContext } from './generate'

export const findProp = _findProp as (
  node: ElementNode,
  name: string,
  dynamicOnly?: boolean,
  allowEmpty?: boolean,
) => AttributeNode | VaporDirectiveNode | undefined

/** find directive */
export const findDir = _findDir as (
  node: ElementNode,
  name: string | RegExp,
  allowEmpty?: boolean,
) => VaporDirectiveNode | undefined

export function propToExpression(
  prop: AttributeNode | VaporDirectiveNode,
): SimpleExpressionNode | undefined {
  return prop.type === NodeTypes.ATTRIBUTE
    ? prop.value
      ? createSimpleExpression(prop.value.content, true, prop.value.loc)
      : EMPTY_EXPRESSION
    : prop.exp
}

type LocalIdentifiers = CodegenContext['identifiers']

function isLocalIdentifier(
  name: string,
  identifiers?: LocalIdentifiers,
): boolean {
  return !!(identifiers && identifiers[name] && identifiers[name].length)
}

export function isConstantExpression(
  exp: SimpleExpressionNode,
  bindings?: BindingMetadata,
  identifiers?: LocalIdentifiers,
): boolean {
  return (
    isLiteralWhitelisted(exp.content) ||
    // a known global shadowed by a binding or local scope is not a constant
    (isGloballyAllowed(exp.content) &&
      !(bindings && bindings[exp.content]) &&
      !isLocalIdentifier(exp.content, identifiers)) ||
    getLiteralExpressionValue(exp) !== null
  )
}

// vdom's "constant type": the binding gets no effect and is not listed in
// dynamicProps
export function isConstantBinding(
  exp: SimpleExpressionNode,
  bindings: BindingMetadata,
  identifiers?: LocalIdentifiers,
): boolean {
  return (
    isConstantExpression(exp, bindings, identifiers) ||
    isStaticExpression(exp, bindings, identifiers)
  )
}

export function isStaticExpression(
  node: SimpleExpressionNode,
  bindings: BindingMetadata,
  identifiers?: LocalIdentifiers,
): boolean {
  if (node.ast) {
    return isConstantAst(node.ast, bindings, identifiers)
  } else if (node.ast === null) {
    if (
      !node.isStatic &&
      (node.content === 'true' ||
        node.content === 'false' ||
        node.content === 'null')
    ) {
      return true
    }
    if (isLocalIdentifier(node.content, identifiers)) return false
    const type = bindings[node.content]
    return type === BindingTypes.LITERAL_CONST
  }
  return false
}

function isConstantAst(
  node: Node,
  bindings: BindingMetadata,
  identifiers?: LocalIdentifiers,
): boolean {
  if (!identifiers) return isConstantNode(node, bindings)
  if (isStaticNode(node)) return true
  node = unwrapTSNode(node)
  switch (node.type) {
    case 'Identifier':
      return (
        !isLocalIdentifier(node.name, identifiers) &&
        bindings[node.name] === BindingTypes.LITERAL_CONST
      )
    case 'RegExpLiteral':
      return true
    case 'ObjectExpression':
      return node.properties.every(prop => {
        if (prop.type === 'ObjectMethod') return false
        if (prop.type === 'SpreadElement')
          return isConstantAst(prop.argument, bindings, identifiers)
        return (
          (!prop.computed || isConstantAst(prop.key, bindings, identifiers)) &&
          isConstantAst(prop.value, bindings, identifiers)
        )
      })
    case 'ArrayExpression':
      return node.elements.every(element => {
        if (element === null) return true
        if (element.type === 'SpreadElement')
          return isConstantAst(element.argument, bindings, identifiers)
        return isConstantAst(element, bindings, identifiers)
      })
  }
  return false
}

export function resolveExpression(
  exp: SimpleExpressionNode,
  isComponent?: boolean,
): SimpleExpressionNode {
  if (!exp.isStatic) {
    const value = getLiteralExpressionValue(exp, isComponent)
    if (value !== null) {
      return createSimpleExpression(value, true, exp.loc)
    }
  }
  return exp
}

export function getLiteralExpressionValue(
  exp: SimpleExpressionNode,
  excludeNumber?: boolean,
): string | null {
  if (exp.ast) {
    if (exp.ast.type === 'StringLiteral') {
      return exp.ast.value
    } else if (
      !excludeNumber &&
      (exp.ast.type === 'NumericLiteral' || exp.ast.type === 'BigIntLiteral')
    ) {
      return String(exp.ast.value)
    } else if (exp.ast.type === 'TemplateLiteral') {
      let result = ''
      for (const [index, quasi] of exp.ast.quasis.entries()) {
        result += quasi.value.cooked!
        if (exp.ast.expressions[index]) {
          let expressionValue = getLiteralExpressionValue({
            ast: exp.ast.expressions[index],
          } as SimpleExpressionNode)
          if (expressionValue == null) {
            return null
          } else {
            result += expressionValue
          }
        }
      }
      return result
    }
  }
  return exp.isStatic ? exp.content : null
}

export function isInTransition(
  context: TransformContext<ElementNode>,
): boolean {
  const parentNode = context.parent && context.parent.node
  return !!(parentNode && isTransitionNode(parentNode as ElementNode))
}

export function isTransitionNode(node: ElementNode): boolean {
  return node.type === NodeTypes.ELEMENT && isTransitionTag(node.tag)
}

/** Transition or TransitionGroup: hosts whose children render specially. */
export function isTransitionHostNode(node: RootNode | ElementNode): boolean {
  return (
    node.type === NodeTypes.ELEMENT &&
    (isTransitionTag(node.tag) || isTransitionGroupTag(node.tag))
  )
}

export function isTransitionTag(tag: string): boolean {
  tag = tag.toLowerCase()
  return tag === 'transition' || tag === 'vaportransition'
}

export function isTransitionGroupTag(tag: string): boolean {
  tag = tag.toLowerCase().replace(/-/g, '')
  return tag === 'transitiongroup' || tag === 'vaportransitiongroup'
}

export function isKeepAliveTag(tag: string): boolean {
  tag = tag.toLowerCase().replace(/-/g, '')
  return tag === 'keepalive' || tag === 'vaporkeepalive'
}

export function isTeleportTag(tag: string): boolean {
  tag = tag.toLowerCase()
  return tag === 'teleport' || tag === 'vaporteleport'
}

export function isComponentTag(tag: string): boolean {
  return tag === 'component' || tag === 'Component'
}

export function isBuiltInComponent(tag: string): string | undefined {
  if (isTeleportTag(tag)) {
    return 'VaporTeleport'
  } else if (tag === 'Suspense' || tag === 'suspense') {
    // TODO: replace with VaporSuspense once it's implemented
    return 'Suspense'
  } else if (isKeepAliveTag(tag)) {
    return 'VaporKeepAlive'
  } else if (isTransitionTag(tag)) {
    return 'VaporTransition'
  } else if (isTransitionGroupTag(tag)) {
    return 'VaporTransitionGroup'
  }
}

export function isMultiRootBlock(block: BlockIRNode): boolean {
  // Mirrors compiler-ssr's `needFragmentWrapper`: SSR renders a branch as a
  // fragment unless its only child is an element. A lone nested v-if is an IF
  // node there; a lone v-for is exempt and owns its own range.
  const { node } = block
  if (node.type !== NodeTypes.ELEMENT) return false
  const child = node.children.length === 1 ? node.children[0] : undefined
  return !(child && child.type === NodeTypes.ELEMENT && !findDir(child, 'if'))
}

// `<template v-slot>`: a slot body of its own, unlike a plain `<template>`
export function isSlotTemplate(node: TemplateChildNode): node is ElementNode {
  return (
    node.type === NodeTypes.ELEMENT &&
    isTemplateNode(node) &&
    node.props.some(isVSlot)
  )
}

export function isVModelOperation(
  oper: OperationNode,
): oper is DirectiveIRNode {
  return (
    oper.type === IRNodeTypes.DIRECTIVE &&
    oper.builtin === true &&
    oper.name === 'model'
  )
}

export function isVModelListener(
  oper: OperationNode,
  modelElements: Set<number>,
): boolean {
  return (
    (oper.type === IRNodeTypes.SET_EVENT ||
      oper.type === IRNodeTypes.SET_DYNAMIC_EVENTS ||
      (oper.type === IRNodeTypes.SET_DYNAMIC_PROPS && oper.listeners) ||
      (oper.type === IRNodeTypes.SET_PROP &&
        !oper.prop.modifier &&
        isOn(oper.prop.key.content))) &&
    modelElements.has(oper.element)
  )
}
