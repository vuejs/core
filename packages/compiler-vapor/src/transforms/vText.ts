import {
  type BindingMetadata,
  BindingTypes,
  DOMErrorCodes,
  type ElementNode,
  ElementTypes,
  type SimpleExpressionNode,
  createDOMCompilerError,
  createSimpleExpression,
  findDir,
  isStaticPropertyKey,
  walkIdentifiers,
} from '@vue/compiler-dom'
import { escapeHtml, isGloballyAllowed, isVoidTag, makeMap } from '@vue/shared'
import { IRNodeTypes } from '../ir'
import { EMPTY_EXPRESSION } from './utils'
import type { DirectiveTransform, TransformContext } from '../transform'
import {
  getLiteralExpressionValue,
  isConstantExpression,
  isScopeVariable,
} from '../utils'
import { needsTextNode, registerSyntheticTextChild } from './transformText'
import { shouldUseCreateElement } from './transformElement'

const isRawTextContainer = /*@__PURE__*/ makeMap(
  'iframe,noembed,noframes,noscript,script,style,xmp',
)

export function ignoreVTextChildren(
  node: ElementNode,
  context: TransformContext<ElementNode>,
  clear: boolean,
): void {
  if (!node.children.length) return
  const dir = findDir(node, 'text', true)
  if (!dir) return

  context.options.onError(
    createDOMCompilerError(DOMErrorCodes.X_V_TEXT_WITH_CHILDREN, dir.loc),
  )
  if (clear) node.children.length = 0
}

export const transformVText: DirectiveTransform = (dir, node, context) => {
  let { exp, loc } = dir
  if (!exp) {
    context.options.onError(
      createDOMCompilerError(DOMErrorCodes.X_V_TEXT_NO_EXPRESSION, loc),
    )
    exp = EMPTY_EXPRESSION
  }
  ignoreVTextChildren(node, context, false)

  // v-text on void tags do nothing
  if (isVoidTag(context.node.tag)) {
    return
  }

  if (node.tagType === ElementTypes.COMPONENT) {
    return {
      key: createSimpleExpression('textContent', true),
      value: exp,
      toDisplayString: !isConstantVTextExpression(
        exp,
        context.options.bindingMetadata,
        name => isScopeVariable(name, context),
      ),
    }
  }

  const literal = getLiteralExpressionValue(exp)
  const useCreateElement = shouldUseCreateElement(context.node, context)
  if (literal != null && !needsTextNode(node, literal, false)) {
    if (useCreateElement || isRawTextContainer(node.tag)) {
      const id = registerSyntheticTextChild(context, '', [exp])
      context.registerOperation({
        type: IRNodeTypes.INSERT_NODE,
        element: id,
        parent: context.reference(),
      })
    } else {
      context.childrenTemplate = [escapeHtml(literal)]
    }
  } else {
    const textExp =
      literal != null ? createSimpleExpression(literal, true, exp.loc) : exp
    let id: number | undefined
    if (useCreateElement) {
      id = registerSyntheticTextChild(context, '')
      context.registerOperation({
        type: IRNodeTypes.INSERT_NODE,
        element: id,
        parent: context.reference(),
      })
    } else {
      context.childrenTemplate = [' ']
      context.registerOperation({
        type: IRNodeTypes.GET_TEXT_CHILD,
        parent: context.reference(),
      })
    }
    context.registerEffect([textExp], {
      type: IRNodeTypes.SET_TEXT,
      element: useCreateElement ? id! : context.reference(),
      values: [textExp],
      generated: !useCreateElement,
    })
  }
}

// Keep this aligned with the constant classification used by compiler-dom's
// transformExpression + getConstantType path for v-text.
function isConstantVTextExpression(
  exp: SimpleExpressionNode,
  bindings: BindingMetadata,
  isLocal: (name: string) => boolean,
): boolean {
  if (isConstantExpression(exp, bindings, isLocal)) {
    return true
  }
  if (exp.ast === null) {
    const type = bindings[exp.content]
    return (
      (type === BindingTypes.SETUP_CONST ||
        type === BindingTypes.LITERAL_CONST) &&
      !isLocal(exp.content)
    )
  }
  if (!exp.ast) {
    return false
  }

  let isConstant = true
  walkIdentifiers(
    exp.ast,
    (id, parent, _parentStack, isReferenced) => {
      if (parent && isStaticPropertyKey(id, parent)) {
        return
      }
      const needsPrefix =
        isReferenced &&
        (bindings[id.name] ||
          (!isGloballyAllowed(id.name) && id.name !== 'require'))
      if (
        needsPrefix ||
        parent?.type === 'CallExpression' ||
        parent?.type === 'NewExpression' ||
        parent?.type === 'MemberExpression'
      ) {
        isConstant = false
      }
    },
    true,
  )
  return isConstant
}
