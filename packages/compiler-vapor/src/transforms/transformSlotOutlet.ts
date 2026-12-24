import {
  type AttributeNode,
  type ElementNode,
  ElementTypes,
  NodeTypes,
  type SimpleExpressionNode,
  createSimpleExpression,
  isStaticArgOf,
  isStaticExp,
} from '@vue/compiler-dom'
import type { NodeTransform, TransformContext } from '../transform'
import {
  type BlockIRNode,
  DynamicFlag,
  IRNodeTypes,
  type IRProps,
  type VaporDirectiveNode,
} from '../ir'
import { VaporSlotFlags, camelize, extend } from '@vue/shared'
import { newBlock } from './utils'
import { buildProps } from './transformElement'

export const transformSlotOutlet: NodeTransform = (node, context) => {
  if (node.type !== NodeTypes.ELEMENT || node.tag !== 'slot') {
    return
  }
  const id = context.reference()
  context.dynamic.flags |= DynamicFlag.INSERT | DynamicFlag.NON_TEMPLATE
  const [fallback, exitBlock] = createFallback(
    node,
    context as TransformContext<ElementNode>,
  )

  let slotName: SimpleExpressionNode | undefined
  const slotProps: (AttributeNode | VaporDirectiveNode)[] = []
  for (const prop of node.props as (AttributeNode | VaporDirectiveNode)[]) {
    if (prop.type === NodeTypes.ATTRIBUTE) {
      if (prop.value) {
        if (prop.name === 'name') {
          slotName = createSimpleExpression(prop.value.content, true, prop.loc)
        } else {
          slotProps.push(extend({}, prop, { name: camelize(prop.name) }))
        }
      }
    } else if (prop.name === 'bind' && isStaticArgOf(prop.arg, 'name')) {
      if (prop.exp) {
        slotName = prop.exp!
      } else {
        // v-bind shorthand syntax
        slotName = createSimpleExpression(
          camelize(prop.arg!.content),
          false,
          prop.arg!.loc,
        )
        slotName.ast = null
      }
    } else {
      let slotProp = prop
      if (
        slotProp.name === 'bind' &&
        slotProp.arg &&
        isStaticExp(slotProp.arg)
      ) {
        slotProp = extend({}, prop, {
          arg: extend({}, slotProp.arg, {
            content: camelize(slotProp.arg!.content),
          }),
        })
      }
      slotProps.push(slotProp)
    }
  }

  slotName ||= createSimpleExpression('default', true)
  let irProps: IRProps[] = []
  let flags = 0
  if (slotProps.length) {
    const [isDynamic, props] = buildProps(
      extend({}, node, { props: slotProps }),
      context as TransformContext<ElementNode>,
      true,
    )
    irProps = isDynamic ? props : [props]
    if (isDynamic) {
      flags |= VaporSlotFlags.DYNAMIC_PROPS
    } else {
      for (const prop of props) {
        const name = prop.key.content
        if (
          prop.key.isStatic &&
          !prop.handler &&
          !prop.modifier &&
          (name === 'class' || name === 'style')
        ) {
          const value = prop.values[0]
          if (prop.values.length === 1 && value.isStatic) {
            if (name === 'class') value.content = value.content.trim()
          } else {
            prop.normalize = name
          }
        }
      }
    }
  }

  return () => {
    exitBlock && exitBlock()
    // `slotted` defaults to true: compileTemplate forwards it as undefined
    // when the caller leaves it out
    if (context.options.scopeId && context.options.slotted === false) {
      flags |= VaporSlotFlags.NO_SLOTTED
    }
    if (context.inVOnce) {
      flags |= VaporSlotFlags.ONCE
    }

    context.dynamic.operation = {
      type: IRNodeTypes.SLOT_OUTLET_NODE,
      id,
      ...context.effectBoundary(),
      name: slotName,
      props: irProps,
      fallback,
      flags,
    }
  }
}

function createFallback(
  node: ElementNode,
  context: TransformContext<ElementNode>,
): [block?: BlockIRNode, exit?: () => void] {
  if (!node.children.length) {
    return []
  }

  // the outlet is a fragment boundary: the component or slot root must not
  // propagate into the fallback through the transparent `<template>` wrapper
  // below
  context.isSingleRoot = false
  context.isSlotRoot = false

  context.node = node = extend({}, node, {
    type: NodeTypes.ELEMENT,
    tag: 'template',
    props: [],
    tagType: ElementTypes.TEMPLATE,
    children: node.children,
  })

  const fallback = newBlock(node)
  const exitBlock = context.enterBlock(fallback)
  context.reference()
  return [fallback, exitBlock]
}
