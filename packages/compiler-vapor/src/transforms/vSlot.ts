import {
  type ElementNode,
  ElementTypes,
  ErrorCodes,
  NodeTypes,
  type SimpleExpressionNode,
  type TemplateChildNode,
  createCompilerError,
  createSimpleExpression,
  isAllWhitespace,
  isTemplateNode,
} from '@vue/compiler-dom'
import type { NodeTransform, TransformContext } from '../transform'
import { newBlock } from './utils'
import {
  DynamicFlag,
  type IRFor,
  type IRSlotDynamic,
  type IRSlotDynamicBasic,
  type IRSlotDynamicConditional,
  IRSlotType,
  type IRSlots,
  type IRSlotsStatic,
  type SlotBlockIRNode,
  type VaporDirectiveNode,
} from '../ir'
import {
  findDir,
  findProp,
  isSlotTemplate,
  isTransitionHostNode,
  propToExpression,
  resolveExpression,
} from '../utils'
import { markNonTemplate } from './transformText'
import { ignoreComment } from './transformComment'

export const transformVSlot: NodeTransform = (node, context) => {
  if (node.type !== NodeTypes.ELEMENT) return

  const dir = findDir(node, 'slot', true)
  const { tagType, children } = node
  const { parent } = context

  const isComponent = tagType === ElementTypes.COMPONENT
  const isSlotTemplate =
    isTemplateNode(node) &&
    parent &&
    parent.node.type === NodeTypes.ELEMENT &&
    parent.node.tagType === ElementTypes.COMPONENT

  if (isComponent && children.length) {
    return transformComponentSlot(
      node,
      dir,
      context as TransformContext<ElementNode>,
    )
  } else if (isSlotTemplate && dir) {
    return transformTemplateSlot(
      node,
      dir,
      context as TransformContext<ElementNode>,
    )
  } else if (!isComponent && dir) {
    context.options.onError(
      createCompilerError(ErrorCodes.X_V_SLOT_MISPLACED, dir.loc),
    )
  }
}

// <Foo v-slot:default>
function transformComponentSlot(
  node: ElementNode,
  dir: VaporDirectiveNode | undefined,
  context: TransformContext<ElementNode>,
) {
  const { children } = node
  const arg = dir && dir.arg
  const hasTemplateSlots = children.some(isSlotTemplate)
  // Transition/TransitionGroup filter out comment children at runtime in
  // vdom mode and SSR omits them (#5351, #11961), so drop them here to keep
  // client render and hydration in sync with the server output (#15372)
  const isTransitionHost = isTransitionHostNode(node)

  // whitespace: 'preserve'
  const emptyTextNodes: TemplateChildNode[] = []
  const nonSlotTemplateChildren = children.filter(n => {
    if (isSlotTemplate(n)) {
      return false
    }
    if (
      n.type === NodeTypes.COMMENT &&
      (hasTemplateSlots || isTransitionHost)
    ) {
      ignoreComment(n, context)
      return false
    }
    if (isNonWhitespaceContent(n)) {
      return true
    } else {
      emptyTextNodes.push(n)
      return false
    }
  })
  if (!nonSlotTemplateChildren.length) {
    emptyTextNodes.forEach(n => {
      markNonTemplate(n, context)
    })
  }

  const [block, onExit] = createSlotBlock(node, dir, context)

  const { slots } = context

  return () => {
    onExit()

    const hasOtherSlots = !!slots.length
    if (dir && hasOtherSlots) {
      // already has on-component slot - this is incorrect usage.
      context.options.onError(
        createCompilerError(ErrorCodes.X_V_SLOT_MIXED_SLOT_USAGE, dir.loc),
      )
      return
    }

    if (nonSlotTemplateChildren.length) {
      if (hasStaticSlot(slots, 'default')) {
        context.options.onError(
          createCompilerError(
            ErrorCodes.X_V_SLOT_EXTRANEOUS_DEFAULT_SLOT_CHILDREN,
            nonSlotTemplateChildren[0].loc,
          ),
        )
      } else {
        registerSlot(slots, arg, block)
        context.slots = slots
      }
    } else if (hasOtherSlots) {
      context.slots = slots
    }
  }
}

// <template #foo>
function transformTemplateSlot(
  node: ElementNode,
  dir: VaporDirectiveNode,
  context: TransformContext<ElementNode>,
) {
  context.dynamic.flags |= DynamicFlag.NON_TEMPLATE

  const resolvedArg = dir.arg && resolveExpression(dir.arg)
  let arg = resolvedArg
  if (!arg) arg = createSimpleExpression('default', true)
  const vFor = findDir(node, 'for')
  const vIf = findDir(node, 'if')
  const vElse = findDir(node, /^else(-if)?$/, true /* allowEmpty */)
  const { slots } = context
  const [block, onExit] = createSlotBlock(node, dir, context)

  if (!vFor && !vIf && !vElse) {
    const slotName = resolvedArg
      ? resolvedArg.isStatic && resolvedArg.content
      : 'default'
    if (slotName && hasStaticSlot(slots, slotName)) {
      context.options.onError(
        createCompilerError(ErrorCodes.X_V_SLOT_DUPLICATE_SLOT_NAMES, dir.loc),
      )
    } else {
      registerSlot(slots, arg, block)
    }
  } else if (vIf) {
    registerDynamicSlot(slots, {
      slotType: IRSlotType.CONDITIONAL,
      condition: vIf.exp!,
      positive: {
        slotType: IRSlotType.DYNAMIC,
        name: arg!,
        fn: block,
      },
    })
  } else if (vElse) {
    const vIfSlot = slots[slots.length - 1]
    if (vIfSlot && vIfSlot.slotType === IRSlotType.CONDITIONAL) {
      let ifNode = vIfSlot
      while (
        ifNode.negative &&
        ifNode.negative.slotType === IRSlotType.CONDITIONAL
      )
        ifNode = ifNode.negative
      const negative: IRSlotDynamicBasic | IRSlotDynamicConditional = vElse.exp
        ? {
            slotType: IRSlotType.CONDITIONAL,
            condition: vElse.exp,
            positive: {
              slotType: IRSlotType.DYNAMIC,
              name: arg!,
              fn: block,
            },
          }
        : {
            slotType: IRSlotType.DYNAMIC,
            name: arg!,
            fn: block,
          }
      ifNode.negative = negative
    } else {
      context.options.onError(
        createCompilerError(ErrorCodes.X_V_ELSE_NO_ADJACENT_IF, vElse.loc),
      )
    }
  } else if (vFor) {
    if (vFor.forParseResult) {
      const keyProp = findProp(node, 'key')
      registerDynamicSlot(slots, {
        slotType: IRSlotType.LOOP,
        name: arg!,
        fn: block,
        loop: vFor.forParseResult as IRFor,
        keyProp: keyProp && propToExpression(keyProp),
      })
    } else {
      context.options.onError(
        createCompilerError(ErrorCodes.X_V_FOR_MALFORMED_EXPRESSION, vFor.loc),
      )
    }
  }

  return onExit
}

function ensureStaticSlots(slots: IRSlots[]): IRSlotsStatic['slots'] {
  let lastSlots = slots[slots.length - 1]
  if (!slots.length || lastSlots.slotType !== IRSlotType.STATIC) {
    slots.push(
      (lastSlots = {
        slotType: IRSlotType.STATIC,
        slots: {},
      }),
    )
  }
  return lastSlots.slots
}

function registerSlot(
  slots: IRSlots[],
  name: SimpleExpressionNode | undefined,
  block: SlotBlockIRNode,
) {
  const isStatic = !name || name.isStatic
  if (isStatic) {
    const staticSlots = ensureStaticSlots(slots)
    staticSlots[name ? name.content : 'default'] = block
  } else {
    slots.push({
      slotType: IRSlotType.DYNAMIC,
      name: name!,
      fn: block,
    })
  }
}

function registerDynamicSlot(allSlots: IRSlots[], dynamic: IRSlotDynamic) {
  allSlots.push(dynamic)
}

function hasStaticSlot(slots: IRSlots[], name: string) {
  return slots.some(slot => {
    if (slot.slotType === IRSlotType.STATIC) return !!slot.slots[name]
  })
}

function createSlotBlock(
  slotNode: ElementNode,
  dir: VaporDirectiveNode | undefined,
  context: TransformContext<ElementNode>,
): [SlotBlockIRNode, () => void] {
  const block: SlotBlockIRNode = newBlock(slotNode)
  const props = (block.props = dir && dir.exp)
  // Simple slot parameters are emitted verbatim. Reserve them before codegen
  // so they can't shadow shared template factories or hoisted declarations.
  const name = props && !props.ast && props.content.trim()
  if (name) context.ir.reservedNames.names.add(name)
  const match = name && /^t(0|[1-9]\d*)$/.exec(name)
  if (match) {
    const id = Number(match[1])
    if (Number.isSafeInteger(id)) {
      const { ids } = context.ir.reservedNames
      let templates = ids.get('t')
      if (!templates) ids.set('t', (templates = new Set()))
      templates.add(id)
    }
  }
  const exitBlock = context.enterBlock(block)
  return [block, exitBlock]
}

function isNonWhitespaceContent(node: TemplateChildNode): boolean {
  if (node.type !== NodeTypes.TEXT) return true
  return !isAllWhitespace(node.content)
}
