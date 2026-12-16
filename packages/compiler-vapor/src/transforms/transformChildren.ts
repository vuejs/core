import { type ElementNode, ElementTypes, NodeTypes } from '@vue/compiler-dom'
import {
  type NodeTransform,
  type TransformContext,
  transformNode,
} from '../transform'
import {
  DynamicAccess,
  DynamicFlag,
  type IRDynamicAccess,
  type IRDynamicInfo,
  IRNodeTypes,
  isBlockOperation,
} from '../ir'
import { OpenScope, enterOpenScope, keepsInTemplate } from '../htmlNesting'
import {
  getChildTemplateCloseState,
  shouldUseCreateElement,
} from './transformElement'

export const transformChildren: NodeTransform = (node, context) => {
  const isFragment =
    node.type === NodeTypes.ROOT ||
    (node.type === NodeTypes.ELEMENT &&
      (node.tagType === ElementTypes.TEMPLATE ||
        node.tagType === ElementTypes.COMPONENT))

  if (!isFragment && node.type !== NodeTypes.ELEMENT) return

  const useCreateElement =
    node.type === NodeTypes.ELEMENT &&
    shouldUseCreateElement(node, context as TransformContext<ElementNode>)
  // a plain element writes its children into its template string, unless the
  // html parser would not place one there (`keepsInTemplate`)
  const hostsTemplate =
    node.type === NodeTypes.ELEMENT &&
    node.tagType === ElementTypes.ELEMENT &&
    !useCreateElement
  const childTemplateCloseState = hostsTemplate
    ? getChildTemplateCloseState(context as TransformContext<ElementNode>)
    : undefined
  const childScope = hostsTemplate
    ? enterOpenScope(context.templateScope, node.tag, node.ns)
    : 0

  for (const [i, child] of node.children.entries()) {
    const childContext = context.create(child, i)
    const isInSameTemplate =
      hostsTemplate &&
      child.type === NodeTypes.ELEMENT &&
      child.tagType === ElementTypes.ELEMENT &&
      keepsInTemplate(
        child.tag,
        child.ns,
        (node as ElementNode).tag,
        childScope,
      )
    const closeState = isInSameTemplate ? childTemplateCloseState : undefined
    childContext.templateScope = isInSameTemplate
      ? childScope | OpenScope.SHARED
      : 0
    childContext.templateCloseTags = closeState && closeState.tags
    childContext.templateCloseBlocks = !!closeState && closeState.blocks
    if (!isInSameTemplate) {
      childContext.isOnRightmostPath = true
    }
    transformNode(childContext)

    const childDynamic = childContext.dynamic
    // Whether the child materializes a node of its own. Its contrapositive is
    // the contract the consumers below rely on: a child that creates no node
    // occupies no position in the parent's template - neither a child index to
    // navigate to, nor an SSR logical unit. Fragment children are referenced
    // unconditionally right below, so the predicate is only computed for the
    // parents that actually consult it.
    const createsNode =
      isFragment ||
      childContext.template !== '' ||
      childDynamic.template != null ||
      childDynamic.id !== undefined ||
      childDynamic.operation !== undefined ||
      childDynamic.hasDynamicChild === true

    if (isFragment) {
      childContext.reference()
      childContext.registerTemplate()

      if (
        !(childDynamic.flags & DynamicFlag.NON_TEMPLATE) ||
        childDynamic.flags & DynamicFlag.INSERT
      ) {
        context.block.returns.push(childContext.dynamic.id!)
      }
    } else if (useCreateElement) {
      if (createsNode) {
        // createElement-backed parents don't materialize childNodes from a
        // static HTML string, so every real child node must be inserted.
        childContext.reference()
        childContext.registerTemplate()
        childDynamic.flags |= DynamicFlag.INSERT | DynamicFlag.NON_TEMPLATE
      }
    } else {
      context.childrenTemplate.push(childContext.template)
    }

    if (
      childDynamic.hasDynamicChild ||
      childDynamic.id !== undefined ||
      childDynamic.flags & DynamicFlag.NON_TEMPLATE ||
      childDynamic.flags & DynamicFlag.INSERT
    ) {
      context.dynamic.hasDynamicChild = true
    }

    // Set this after the check above: absent children must not make their
    // parent dynamic.
    if (!createsNode) {
      childDynamic.flags |= DynamicFlag.NON_TEMPLATE
    }

    context.dynamic.children[i] = childDynamic
  }

  if (!isFragment) {
    processDynamicChildren(
      context as TransformContext<ElementNode>,
      useCreateElement,
    )
  }
}

function processDynamicChildren(
  context: TransformContext<ElementNode>,
  useCreateElement: boolean,
) {
  const children = context.dynamic.children

  // The index of the last child that materializes in the parent template.
  // Dynamic children before it are anchored by their own `<!>` placeholder;
  // dynamic children after it are appends and need no placeholder.
  let lastTemplateIndex = -1
  for (let i = children.length - 1; i >= 0; i--) {
    if (!(children[i].flags & DynamicFlag.NON_TEMPLATE)) {
      lastTemplateIndex = i
      break
    }
  }

  // Logical unit counter. Each template child (placeholders included) and
  // each trailing dynamic block occupies one SSR logical unit; for template
  // children the unit index equals the CSR element index by construction,
  // which is what lets hydration reuse the CSR locators unchanged.
  let unitIndex = 0

  for (const [index, child] of children.entries()) {
    if (child.flags & DynamicFlag.INSERT) {
      let anchor: number | undefined
      if (index < lastTemplateIndex) {
        // anchored insert: own `<!>` placeholder in the parent template,
        // located at runtime and passed as the insertion anchor
        context.childrenTemplate[index] = `<!>`
        child.flags =
          (child.flags - DynamicFlag.NON_TEMPLATE) | DynamicFlag.REFERENCED
        anchor = child.anchor = context.increaseId()
      }
      if (child.template != null) {
        // template node due to invalid nesting or a createElement-backed
        // parent (which never anchors) - generate actual insertion, appended
        // when no anchor was assigned, with the unit index for hydration
        child.operation = {
          type: IRNodeTypes.INSERT_NODE,
          elements: [child.id!],
          parent: context.reference(),
          anchor,
          appendIndex: useCreateElement ? unitIndex : undefined,
        }
      } else if (child.operation && isBlockOperation(child.operation)) {
        child.operation.parent = context.reference()
        if (anchor !== undefined) {
          child.operation.anchor = anchor
        } else {
          // append: the block's SSR output starts at logical unit `unitIndex`
          child.operation.appendIndex = unitIndex
        }
      }
      unitIndex++
    } else if (!(child.flags & DynamicFlag.NON_TEMPLATE)) {
      unitIndex++
    }
  }

  if (context.dynamic.hasDynamicChild) {
    planAccess(children)
  }
}

/**
 * Decide how codegen reaches each child it has to hold on to, now that the
 * children's flags, anchors and own plans are final. Static, absent and
 * appended children need no lookup; a child created by its own operation is
 * reached through its anchor at most. Adjacent lookups chain off the previous
 * one with `next()`; a placeholder gets a variable only when a lookup chains
 * off it, otherwise it is written inline into its single descendant lookup.
 */
function planAccess(children: IRDynamicInfo[]) {
  let index = 0
  let prev: IRDynamicAccess | undefined
  // a placeholder nothing has chained off yet: open until the next template
  // sibling shows whether it needs a lookup
  let pending: IRDynamicAccess | undefined

  for (const child of children) {
    if (child.flags & DynamicFlag.NON_TEMPLATE) continue

    const id = child.anchor !== undefined ? child.anchor : child.id
    // lookups the child's own children make from it rather than from a sibling
    let uses = 0
    if (id === undefined && child.hasDynamicChild) {
      for (const c of child.children) {
        if (c.access && !c.access.adjacent) uses++
      }
    }

    if (id === undefined && uses === 0) {
      // static: nothing will chain off a pending placeholder
      pending = undefined
      index++
      continue
    }

    if (pending) {
      // this lookup chains off the placeholder, so it is worth a variable
      pending.kind = DynamicAccess.PLACEHOLDER
      prev = pending
      pending = undefined
    }
    const reusable = prev !== undefined && prev.kind !== DynamicAccess.REFERENCE
    let kind: DynamicAccess
    if (id !== undefined) {
      kind = DynamicAccess.REFERENCE
    } else if (uses > 1) {
      kind = reusable ? DynamicAccess.REUSE : DynamicAccess.PLACEHOLDER
    } else {
      kind = reusable ? DynamicAccess.INLINE_REUSE : DynamicAccess.INLINE
    }
    const access = (child.access = {
      kind,
      index,
      adjacent: prev !== undefined && index === prev.index + 1,
      id,
    })
    if (kind === DynamicAccess.INLINE) {
      pending = access
    } else {
      prev = access
    }
    index++
  }
}
