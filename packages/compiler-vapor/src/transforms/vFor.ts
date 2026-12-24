import {
  type ElementNode,
  ElementTypes,
  ErrorCodes,
  NodeTypes,
  type SimpleExpressionNode,
  createCompilerError,
} from '@vue/compiler-dom'
import {
  type NodeTransform,
  type TransformContext,
  createStructuralDirectiveTransform,
} from '../transform'
import {
  type BlockIRNode,
  DynamicFlag,
  IRNodeTypes,
  type OperationNode,
  type VaporDirectiveNode,
} from '../ir'
import {
  findDir,
  findProp,
  isBuiltInComponent,
  isInTransition,
  isScopeVariable,
  isStaticExpression,
  propToExpression,
} from '../utils'
import { newBlock, wrapTemplate } from './utils'
import { normalizeBindShorthand } from './vBind'

export const transformVFor: NodeTransform = createStructuralDirectiveTransform(
  'for',
  processFor,
)

export function processFor(
  node: ElementNode,
  dir: VaporDirectiveNode,
  context: TransformContext<ElementNode>,
): (() => void) | undefined {
  if (!dir.exp) {
    context.options.onError(
      createCompilerError(ErrorCodes.X_V_FOR_NO_EXPRESSION, dir.loc),
    )
    return
  }
  const parseResult = dir.forParseResult
  if (!parseResult) {
    context.options.onError(
      createCompilerError(ErrorCodes.X_V_FOR_MALFORMED_EXPRESSION, dir.loc),
    )
    return
  }

  const { source, value, key, index } = parseResult

  const keyProp = findProp(node, 'key', false, true)
  const keyProperty =
    keyProp &&
    (keyProp.type === NodeTypes.ATTRIBUTE
      ? keyProp.value && propToExpression(keyProp)
      : keyProp.exp || normalizeBindShorthand(keyProp.arg!, context))
  const isComponent =
    node.tagType === ElementTypes.COMPONENT ||
    // template v-for with a single component child
    isTemplateWithSingleComponent(node)
  // mirrors compiler-ssr: a template row that is not a single element renders
  // as a fragment, except under Transition, whose children render without
  // nested fragment markers. A v-if or v-for on the child turns it into an
  // if/for node by the time SSR decides, so it counts.
  const wrappedRows =
    node.tagType === ElementTypes.TEMPLATE &&
    !isInTransition(context) &&
    (node.children.length !== 1 ||
      node.children[0].type !== NodeTypes.ELEMENT ||
      !!findDir(node.children[0], ROW_FRAGMENT_DIR_RE))
  context.node = node = wrapTemplate(node, ['for', 'key'])
  context.dynamic.flags |= DynamicFlag.NON_TEMPLATE | DynamicFlag.INSERT
  // locate `createFor` at the directive, apart from the node it renders
  context.dynamic.loc = dir.loc
  const id = context.reference()
  const render: BlockIRNode = newBlock(node)
  const exitBlock = context.enterBlock(render, true)
  context.reference()

  return (): void => {
    exitBlock()

    // Refs, directives and other row effects need their own teardown after
    // the component has been removed.
    const sharedScope =
      isComponent &&
      !render.operation.length &&
      !render.effect.length &&
      render.dynamic.children.length === 1 &&
      canShareForScope(render.dynamic.children[0].operation)

    const { parent } = context

    // if v-for is the only child of a parent element, it can go the fast path
    // when the entire list is emptied
    const isOnlyChild =
      parent &&
      parent.block.node !== parent.node &&
      parent.node.children.length === 1

    context.dynamic.operation = {
      type: IRNodeTypes.FOR,
      id,
      ...context.effectBoundary(),
      source: source as SimpleExpressionNode,
      value: value as SimpleExpressionNode | undefined,
      key: key as SimpleExpressionNode | undefined,
      index: index as SimpleExpressionNode | undefined,
      keyProp: keyProperty,
      render,
      once:
        context.inVOnce ||
        isStaticExpression(
          source as SimpleExpressionNode,
          context.options.bindingMetadata,
          name => isScopeVariable(name, context),
        ),
      component: isComponent,
      sharedScope: sharedScope || undefined,
      onlyChild: !!isOnlyChild,
      wrappedRows,
    }
  }
}

const ROW_FRAGMENT_DIR_RE = /^(?:if|for)$/

function canShareForScope(child: OperationNode | undefined): boolean {
  return (
    child?.type === IRNodeTypes.CREATE_COMPONENT_NODE &&
    !child.root &&
    !child.dynamic &&
    !child.useCreateElement &&
    !isBuiltInComponent(child.tag)
  )
}

function isTemplateWithSingleComponent(node: ElementNode): boolean {
  if (node.tag !== 'template') return false

  const nonCommentChildren = node.children.filter(
    c => c.type !== NodeTypes.COMMENT,
  )
  return (
    nonCommentChildren.length === 1 &&
    nonCommentChildren[0].type === NodeTypes.ELEMENT &&
    nonCommentChildren[0].tagType === ElementTypes.COMPONENT
  )
}
