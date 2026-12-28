import {
  type AttributeNode,
  type DirectiveNode,
  type ElementNode,
  ElementTypes,
  ErrorCodes,
  NodeTypes,
  type SimpleExpressionNode,
  type TemplateChildNode,
  createCompilerError,
  createSimpleExpression,
  isCommentOrWhitespace,
} from '@vue/compiler-dom'
import {
  type NodeTransform,
  type TransformContext,
  createStructuralDirectiveTransform,
  isComponentNode,
} from '../transform'
import {
  type BlockIRNode,
  DynamicFlag,
  type IRDynamicInfo,
  IRNodeTypes,
  type IfIRNode,
  type VaporDirectiveNode,
} from '../ir'
import { extend } from '@vue/shared'
import { newBlock, wrapTemplate } from './utils'
import { getSiblingIf } from './transformComment'
import {
  findProp,
  isBuiltInComponent,
  isInTransition,
  isMultiRootBlock,
  isScopeVariable,
  isStaticExpression,
} from '../utils'

export const transformVIf: NodeTransform = createStructuralDirectiveTransform(
  ['if', 'else', 'else-if'],
  processIf,
)

export function processIf(
  node: ElementNode,
  dir: VaporDirectiveNode,
  context: TransformContext<ElementNode>,
): (() => void) | undefined {
  if (dir.name !== 'else' && (!dir.exp || !dir.exp.content.trim())) {
    const loc = dir.exp ? dir.exp.loc : node.loc
    context.options.onError(
      createCompilerError(ErrorCodes.X_V_IF_NO_EXPRESSION, dir.loc),
    )
    dir.exp = createSimpleExpression(`true`, false, loc)
  }

  context.dynamic.flags |= DynamicFlag.NON_TEMPLATE
  if (dir.name === 'if') {
    const id = context.reference()
    // locate `createIf` at the directive, apart from the node it renders
    context.dynamic.loc = dir.loc
    context.dynamic.flags |= DynamicFlag.INSERT
    const [branch, onExit] = createIfBranch(node, context)

    return () => {
      onExit()
      const operation: IfIRNode = {
        type: IRNodeTypes.IF,
        id,
        ...context.effectBoundary(),
        condition: dir.exp!,
        positive: branch,
        positiveMultiRoot: isMultiRootBlock(branch),
        positiveNoScope: canSkipIfBranchScope(branch),
        once:
          context.inVOnce ||
          isStaticExpression(dir.exp!, context.options.bindingMetadata, name =>
            isScopeVariable(name, context),
          ),
      }
      context.dynamic.operation = operation
      context.root.ifHeads.set(operation, context.inVOnce)
      const parent = context.parent!
      parent.ifHead = parent.ifTail = operation
    }
  } else {
    // check the adjacent v-if
    const siblingIf = getSiblingIf(context, true)
    const parent = context.parent
    const head = parent && parent.ifHead

    if (
      // check if v-if is the sibling node
      !siblingIf ||
      // check if a preceding sibling started a chain
      !head
    ) {
      context.options.onError(
        createCompilerError(ErrorCodes.X_V_ELSE_NO_ADJACENT_IF, node.loc),
      )
      return
    }

    const lastIfNode = parent.ifTail!

    // vdom caches the whole conditional for `v-once` on its head and drops
    // `v-once` on the other branches: this branch is in v-once only through
    // an ancestor or the head
    context.inVOnce =
      (parent.inVOnce && !isComponentNode(parent.node)) ||
      !!context.root.ifHeads.get(head)

    // Check if v-else was followed by v-else-if
    if (dir.name === 'else-if' && lastIfNode.negative) {
      context.options.onError(
        createCompilerError(ErrorCodes.X_V_ELSE_NO_ADJACENT_IF, node.loc),
      )
    }

    // check if user is forcing same key on different branches
    if (__DEV__ || !__BROWSER__) {
      checkSameKey(node, context)
    }

    if (!context.inVOnce) {
      // the wrapped element is transformed again, so its own `v-once` goes
      context.node = node = extend({}, node, {
        props: node.props.filter(
          prop => prop.type !== NodeTypes.DIRECTIVE || prop.name !== 'once',
        ),
      })
    }

    const comments = context.comment
    if (comments.length) {
      // #3619 ignore comments if the v-if is direct child of <transition>
      if (__DEV__ && !isInTransition(context)) {
        node = wrapTemplate(node, ['else-if', 'else'])
        context.node = node = extend({}, node, {
          children: [...comments, ...node.children],
        })
      }
      comments.length = 0
    }

    const [branch, onExit] = createIfBranch(node, context)

    let negative: BlockIRNode | IfIRNode
    if (dir.name === 'else') {
      negative = branch
    } else {
      negative = parent.ifTail = {
        type: IRNodeTypes.IF,
        id: -1,
        condition: dir.exp!,
        elseIfLoc: dir.loc,
        positive: branch,
        once:
          context.inVOnce ||
          isStaticExpression(dir.exp!, context.options.bindingMetadata, name =>
            isScopeVariable(name, context),
          ),
      }
    }
    lastIfNode.negative = negative

    return () => {
      onExit()
      if (negative.type === IRNodeTypes.IF) {
        negative.positiveMultiRoot = isMultiRootBlock(negative.positive)
        negative.positiveNoScope = canSkipIfBranchScope(negative.positive)
      } else {
        lastIfNode.negativeMultiRoot = isMultiRootBlock(negative)
        lastIfNode.negativeNoScope = canSkipIfBranchScope(negative)
      }
    }
  }
}

export function createIfBranch(
  node: ElementNode,
  context: TransformContext<ElementNode>,
): [BlockIRNode, () => void] {
  context.node = node = wrapTemplate(node, ['if', 'else-if', 'else'])

  const branch: BlockIRNode = newBlock(node)
  const exitBlock = context.enterBlock(branch)
  context.reference()
  return [branch, exitBlock]
}

// Whether the DynamicFragment can tear the branch down without an EffectScope.
function canSkipIfBranchScope(block: BlockIRNode): boolean {
  const { dynamic, effect, operation, returns } = block
  if (effect.length) {
    // All reactive updates compile into one renderEffect captured directly by
    // the DynamicFragment.
    if (
      block.deferredEffectIndex !== effect.length ||
      !operation.every(op => op.type === IRNodeTypes.GET_TEXT_CHILD) ||
      !effect.every(
        e =>
          !e.once &&
          e.operations.every(
            op =>
              op.type === IRNodeTypes.SET_TEXT ||
              op.type === IRNodeTypes.SET_PROP ||
              op.type === IRNodeTypes.SET_DYNAMIC_PROPS ||
              op.type === IRNodeTypes.SET_HTML,
          ),
      )
    ) {
      return false
    }
  } else if (operation.length) {
    return false
  } else if (isSingleComponentBranch(block)) {
    // The component owns its own EffectScope and the DynamicFragment owns
    // teardown directly.
    return true
  } else if (!isStaticBranch(block.node)) {
    return false
  }

  return (
    returns.length > 0 &&
    !hasNestedDynamicOperation(dynamic) &&
    returns.every(id => {
      const returned = dynamic.children.find(child => child.id === id)
      return !!(
        returned &&
        returned.template != null &&
        !(returned.flags & (DynamicFlag.INSERT | DynamicFlag.NON_TEMPLATE))
      )
    })
  )
}

function isSingleComponentBranch({ dynamic, returns }: BlockIRNode): boolean {
  const child = dynamic.children[0]
  const op = child && child.operation
  return !!(
    op &&
    returns.length === 1 &&
    dynamic.children.length === 1 &&
    child.id === returns[0] &&
    op.type === IRNodeTypes.CREATE_COMPONENT_NODE &&
    !op.dynamic &&
    !op.asset &&
    !op.useCreateElement &&
    !isBuiltInComponent(op.tag)
  )
}

function hasNestedDynamicOperation(dynamic: IRDynamicInfo): boolean {
  for (const child of dynamic.children) {
    if (child.operation || hasNestedDynamicOperation(child)) {
      return true
    }
  }
  return false
}

function isStaticBranch(node: BlockIRNode['node']): boolean {
  if (
    node.type !== NodeTypes.ELEMENT ||
    node.tagType !== ElementTypes.TEMPLATE ||
    node.children.length === 0
  ) {
    return false
  }
  return node.children.every(child => isStaticTemplateNode(child))
}

function isStaticTemplateNode(node: TemplateChildNode): boolean {
  if (node.type === NodeTypes.TEXT || node.type === NodeTypes.COMMENT) {
    return true
  }
  if (
    node.type !== NodeTypes.ELEMENT ||
    node.tagType !== ElementTypes.ELEMENT
  ) {
    return false
  }
  for (const prop of node.props) {
    if (prop.type === NodeTypes.DIRECTIVE || prop.name === 'ref') {
      return false
    }
  }
  return node.children.every(child => isStaticTemplateNode(child))
}

function checkSameKey(
  node: ElementNode,
  context: TransformContext<ElementNode>,
): void {
  const key = findProp(node, 'key')
  const parent = context.parent
  if (!key || !parent) return

  // The v-if chain is still intact in the AST: `wrapTemplate` copies nodes
  // instead of replacing them in the parent, so walk back over the preceding
  // branches and compare their keys with this one.
  const siblings = parent.node.children
  let i = siblings.indexOf(node)
  while (i > 0) {
    const sibling = siblings[--i]
    if (isCommentOrWhitespace(sibling)) continue
    if (sibling.type !== NodeTypes.ELEMENT) return
    const dir = sibling.props.find(
      prop =>
        prop.type === NodeTypes.DIRECTIVE &&
        (prop.name === 'if' || prop.name === 'else-if'),
    ) as DirectiveNode | undefined
    if (!dir) return
    if (isSameKey(findProp(sibling, 'key'), key)) {
      context.options.onError(
        createCompilerError(ErrorCodes.X_V_IF_SAME_KEY, key.loc),
      )
    }
    if (dir.name === 'if') return
  }
}

function isSameKey(
  a: AttributeNode | DirectiveNode | undefined,
  b: AttributeNode | DirectiveNode,
): boolean {
  if (!a || a.type !== b.type) {
    return false
  }
  if (a.type === NodeTypes.ATTRIBUTE) {
    if (a.value!.content !== (b as AttributeNode).value!.content) {
      return false
    }
  } else {
    // directive
    const exp = a.exp!
    const branchExp = (b as DirectiveNode).exp!
    if (exp.type !== branchExp.type) {
      return false
    }
    if (
      exp.type !== NodeTypes.SIMPLE_EXPRESSION ||
      exp.isStatic !== (branchExp as SimpleExpressionNode).isStatic ||
      exp.content !== (branchExp as SimpleExpressionNode).content
    ) {
      return false
    }
  }
  return true
}
