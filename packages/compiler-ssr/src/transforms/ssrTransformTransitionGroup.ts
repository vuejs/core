import {
  type AttributeNode,
  type ComponentNode,
  type DirectiveNode,
  type JSChildNode,
  NodeTypes,
  type TransformContext,
  buildProps,
  createBlockStatement,
  createCallExpression,
  createIfStatement,
  createSimpleExpression,
  findProp,
  stringifyExpression,
} from '@vue/compiler-dom'
import { SSR_RENDER_ATTRS } from '../runtimeHelpers'
import {
  type SSRTransformContext,
  createChildContext,
  processChildren,
} from '../ssrCodegenTransform'
import { buildSSRProps } from './ssrTransformElement'

const wipMap = new WeakMap<ComponentNode, WIPEntry>()

interface WIPEntry {
  tag: AttributeNode | DirectiveNode
  tagTemp?: string
  propsExp: string | JSChildNode | null
  scopeId: string | null
}

// phase 1: build props
export function ssrTransformTransitionGroup(
  node: ComponentNode,
  context: TransformContext,
) {
  return (): void => {
    const tag = findProp(node, 'tag')
    if (tag) {
      const otherProps = node.props.filter(p => p !== tag)
      const { props, directives } = buildProps(
        node,
        context,
        otherProps,
        true /* isComponent */,
        false /* isDynamicComponent */,
        true /* ssr (skip event listeners) */,
      )
      let propsExp = null
      if (props || directives.length) {
        propsExp = createCallExpression(context.helper(SSR_RENDER_ATTRS), [
          buildSSRProps(props, directives, context),
        ])
      }
      wipMap.set(node, {
        tag,
        tagTemp:
          tag.type === NodeTypes.DIRECTIVE
            ? `_temp${context.temps++}`
            : undefined,
        propsExp,
        scopeId: context.scopeId || null,
      })
    }
  }
}

// phase 2: process children
export function ssrProcessTransitionGroup(
  node: ComponentNode,
  context: SSRTransformContext,
): void {
  const entry = wipMap.get(node)
  // a vapor TransitionGroup flattens nothing: its children keep their ranges
  const disableNestedFragments = !context.options.vapor
  if (entry) {
    const { tag, propsExp, scopeId } = entry
    if (tag.type === NodeTypes.DIRECTIVE) {
      // TransitionGroup renders a fragment when the dynamic tag is falsy.
      const tagTemp = entry.tagTemp!
      const tagContext = createChildContext(context)
      tagContext.pushStringPart(`<`)
      tagContext.pushStringPart(createSimpleExpression(tagTemp, false))
      if (propsExp) {
        tagContext.pushStringPart(propsExp)
      }
      if (scopeId) {
        tagContext.pushStringPart(` ${scopeId}`)
      }
      tagContext.pushStringPart(`>`)

      const fragmentContext = createChildContext(context)
      fragmentContext.pushStringPart(`<!--[-->`)

      context.pushStatement(
        createIfStatement(
          createSimpleExpression(
            `${tagTemp} = (${stringifyExpression(tag.exp!)})`,
            false,
          ),
          createBlockStatement(tagContext.body),
          createBlockStatement(fragmentContext.body),
        ),
      )

      processChildren(
        node,
        context,
        false,
        /**
         * TransitionGroup has the special runtime behavior of flattening and
         * concatenating all children into a single fragment (in order for them to
         * be patched using the same key map) so we need to account for that here
         * by disabling nested fragment wrappers from being generated.
         */
        disableNestedFragments,
        /**
         * TransitionGroup filters out comment children at runtime and thus
         * doesn't expect comments to be present during hydration. We need to
         * account for that by disabling the empty comment that is otherwise
         * rendered for a falsy v-if that has no v-else specified. (#6715)
         */
        true,
      )

      const tagCloseContext = createChildContext(context)
      tagCloseContext.pushStringPart(`</`)
      tagCloseContext.pushStringPart(createSimpleExpression(tagTemp, false))
      tagCloseContext.pushStringPart(`>`)

      const fragmentCloseContext = createChildContext(context)
      fragmentCloseContext.pushStringPart(`<!--]-->`)

      context.pushStatement(
        createIfStatement(
          createSimpleExpression(tagTemp, false),
          createBlockStatement(tagCloseContext.body),
          createBlockStatement(fragmentCloseContext.body),
        ),
      )
    } else {
      // static tag
      context.pushStringPart(`<${tag.value!.content}`)
      if (propsExp) {
        context.pushStringPart(propsExp)
      }
      if (scopeId) {
        context.pushStringPart(` ${scopeId}`)
      }
      context.pushStringPart(`>`)
      processChildren(node, context, false, disableNestedFragments, true)
      context.pushStringPart(`</${tag.value!.content}>`)
    }
  } else {
    // fragment
    processChildren(node, context, true, disableNestedFragments, true)
  }
}
