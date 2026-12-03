import {
  type ArrayExpression,
  type AttributeNode,
  type CallExpression,
  type DirectiveNode,
  ElementTypes,
  ErrorCodes,
  type ExpressionNode,
  type InterpolationNode,
  type JSChildNode,
  MERGE_PROPS,
  type NodeTransform,
  NodeTypes,
  type PlainElementNode,
  type PropsExpression,
  type TemplateLiteral,
  type TextNode,
  type TransformContext,
  buildDirectiveArgs,
  buildProps,
  createArrayExpression,
  createAssignmentExpression,
  createCallExpression,
  createCompilerError,
  createCompoundExpression,
  createConditionalExpression,
  createInterpolation,
  createSequenceExpression,
  createSimpleExpression,
  createTemplateLiteral,
  findDir,
  findProp,
  hasDynamicKeyVBind,
  isStaticArgOf,
  isStaticExp,
  transformStyle,
} from '@vue/compiler-dom'
import {
  NO,
  Namespaces,
  escapeHtml,
  extend,
  isBooleanAttr,
  isBuiltInDirective,
  isHTMLTag,
  isSSRSafeAttrName,
  isSVGTag,
  parseStringStyle,
  propsToAttrMap,
  stringifyStyle,
} from '@vue/shared'
import { SSRErrorCodes, createSSRCompilerError } from '../errors'
import {
  SSR_GET_DIRECTIVE_PROPS,
  SSR_GET_DYNAMIC_MODEL_PROPS,
  SSR_INCLUDE_BOOLEAN_ATTR,
  SSR_INTERPOLATE,
  SSR_RENDER_ATTR,
  SSR_RENDER_ATTRS,
  SSR_RENDER_CLASS,
  SSR_RENDER_DYNAMIC_ATTR,
  SSR_RENDER_STYLE,
} from '../runtimeHelpers'
import { slotAttrsBinds } from './ssrInjectFallthroughAttrs'
import {
  type SSRTransformContext,
  processChildren,
} from '../ssrCodegenTransform'

// for directives with children overwrite (e.g. v-html & v-text), we need to
// store the raw children so that they can be added in the 2nd pass.
const rawChildrenMap = new WeakMap<
  PlainElementNode,
  TemplateLiteral['elements'][0]
>()

// These DOM properties reflect attributes only on specific HTML elements.
const tagSpecificDOMProps: Record<string, string | undefined> = {
  form: 'acceptCharset',
  label: 'htmlFor',
  output: 'htmlFor',
  script: 'htmlFor',
  meta: 'httpEquiv',
}

// static styles on plain elements are rendered by ssrTransformElement
export const ssrTransformStyle: NodeTransform = (node, context) => {
  if (
    node.type === NodeTypes.ELEMENT &&
    node.tagType !== ElementTypes.ELEMENT
  ) {
    transformStyle(node, context)
  }
}

export const ssrTransformElement: NodeTransform = (node, context) => {
  if (
    node.type !== NodeTypes.ELEMENT ||
    node.tagType !== ElementTypes.ELEMENT
  ) {
    return
  }

  return function ssrPostTransformElement() {
    // element
    // generate the template literal representing the open tag.
    const openTag: TemplateLiteral['elements'] = [`<${node.tag}`]
    // Pass tags that need special runtime checks. SVG-only component roots
    // can be parsed in the HTML namespace.
    const needTagForRuntime =
      node.tag === 'textarea' ||
      node.tag.indexOf('-') > 0 ||
      (isSVGTag(node.tag) &&
        (node.ns === Namespaces.SVG || !isHTMLTag(node.tag)))

    // v-bind="obj", v-bind:[key] and custom directives can potentially
    // overwrite other static attrs and can affect final rendering result,
    // so when they are present we need to bail out to full `renderAttrs`
    const hasDynamicVBind = hasDynamicKeyVBind(node)
    const hasCustomDir = node.props.some(
      p => p.type === NodeTypes.DIRECTIVE && !isBuiltInDirective(p.name),
    )
    // v-show has a higher priority in ssr
    const vShowPropIndex = node.props.findIndex(
      i => i.type === NodeTypes.DIRECTIVE && i.name === 'show',
    )
    if (vShowPropIndex !== -1) {
      const vShowProp = node.props[vShowPropIndex]
      node.props.splice(vShowPropIndex, 1)
      node.props.push(vShowProp)
    }

    // The root of a vapor slot body binds what a clone of the slot's content
    // adds (see ssrInjectFallthroughAttrs). Most content is never cloned: a
    // tag merging no props otherwise renders as it does without the binding
    // then, and merges only when there are attrs. Not a textarea or a v-model
    // select, whose content depends on how the props are rendered.
    const slotAttrs = slotAttrsBinds.get(node)
    // a copy: `transformStyle` rewrites a static style in place
    const ownProps = slotAttrs && node.props.filter(p => p !== slotAttrs)
    const guardSlotAttrs =
      !!ownProps &&
      !hasCustomDir &&
      !hasDynamicKeyVBind(extend({}, node, { props: ownProps })) &&
      node.tag !== 'textarea' &&
      !(node.tag === 'select' && findVModel(node))
    let slotAttrsExp: CallExpression | undefined

    const needMergeProps = (hasDynamicVBind || hasCustomDir) && !guardSlotAttrs
    if (needMergeProps || guardSlotAttrs) {
      transformStyle(node, context)
      const { props, directives } = buildProps(
        node,
        context,
        node.props,
        false /* isComponent */,
        false /* isDynamicComponent */,
        true /* ssr */,
      )
      if (props || directives.length) {
        const mergedProps = buildSSRProps(props, directives, context)
        const propsExp = createCallExpression(
          context.helper(SSR_RENDER_ATTRS),
          [mergedProps],
        )

        if (node.tag === 'textarea') {
          const existingText = node.children[0] as
            | TextNode
            | InterpolationNode
            | undefined
          // If interpolation, this is dynamic <textarea> content, potentially
          // injected by v-model and takes higher priority than v-bind value.
          // Additionally, directives with content overrides (v-text/v-html)
          // have higher priority than the merged props.
          if (
            !hasContentOverrideDirective(node) &&
            (!existingText || existingText.type !== NodeTypes.INTERPOLATION)
          ) {
            // <textarea> with dynamic v-bind. We don't know if the final props
            // will contain .value, so we will have to do something special:
            // assign the merged props to a temp variable, and check whether
            // it contains value (if yes, render is as children).
            const tempId = `_temp${context.temps++}`
            propsExp.arguments = [
              createAssignmentExpression(
                createSimpleExpression(tempId, false),
                mergedProps,
              ),
            ]
            rawChildrenMap.set(
              node,
              createCallExpression(context.helper(SSR_INTERPOLATE), [
                createConditionalExpression(
                  // the props may be attrs alone, and those not passed
                  createSimpleExpression(
                    `${tempId} && "value" in ${tempId}`,
                    false,
                  ),
                  createSimpleExpression(`${tempId}.value`, false),
                  createSimpleExpression(
                    existingText ? existingText.content : ``,
                    true,
                  ),
                  false,
                ),
              ]),
            )
          }
        } else {
          let tempId: string | undefined
          // custom elements are bound like <input>
          const vModel =
            node.tag === 'input' || context.isCustomElement(node.tag)
              ? findVModel(node)
              : undefined
          if (vModel) {
            // <input v-bind="obj" v-model>
            // we need to determine the props to render for the dynamic v-model
            // and merge it with the v-bind expression.
            // 1. save the props (san v-model) in a temp variable
            tempId = `_temp${context.temps++}`
            const tempExp = createSimpleExpression(tempId, false)
            propsExp.arguments = [
              createSequenceExpression([
                createAssignmentExpression(tempExp, mergedProps),
                createCallExpression(context.helper(MERGE_PROPS), [
                  tempExp,
                  createCallExpression(
                    context.helper(SSR_GET_DYNAMIC_MODEL_PROPS),
                    [
                      tempExp, // existing props
                      vModel.exp!, // model
                    ],
                  ),
                ]),
              ]),
            ]
          }
          if (
            node.tag !== 'input' &&
            directives.length &&
            !node.children.length &&
            // v-text/v-html have higher priority than the merged props
            !hasContentOverrideDirective(node)
          ) {
            if (!tempId) {
              tempId = `_temp${context.temps++}`
              propsExp.arguments = [
                createAssignmentExpression(
                  createSimpleExpression(tempId, false),
                  mergedProps,
                ),
              ]
            }
            rawChildrenMap.set(
              node,
              createConditionalExpression(
                createSimpleExpression(`"textContent" in ${tempId}`, false),
                createCallExpression(context.helper(SSR_INTERPOLATE), [
                  createSimpleExpression(`${tempId}.textContent`, false),
                ]),
                createSimpleExpression(`${tempId}.innerHTML ?? ''`, false),
                false,
              ),
            )
          }
        }

        if (needTagForRuntime) {
          propsExp.arguments.push(`"${node.tag}"`)
        }

        if (guardSlotAttrs) {
          slotAttrsExp = propsExp
        } else {
          openTag.push(propsExp)
        }
      }
      if (guardSlotAttrs) node.props = ownProps
    }

    // book keeping static/dynamic class merging.
    let dynamicClassBinding: CallExpression | undefined = undefined
    let staticClassBinding: string | undefined = undefined
    let dynamicStyleBinding: CallExpression | undefined = undefined
    let staticStyleBinding: string | undefined = undefined
    let staticStyleIndex = -1

    for (let i = 0; i < node.props.length; i++) {
      const prop = node.props[i]
      // ignore true-value/false-value on input
      if (node.tag === 'input' && isTrueFalseValue(prop)) {
        continue
      }
      // special cases with children override
      if (prop.type === NodeTypes.DIRECTIVE) {
        if (prop.name === 'html' && prop.exp) {
          rawChildrenMap.set(
            node,
            createCompoundExpression([`(`, prop.exp, `) ?? ''`]),
          )
        } else if (prop.name === 'text' && prop.exp) {
          node.children = [createInterpolation(prop.exp, prop.loc)]
        } else if (prop.name === 'slot') {
          context.onError(
            createCompilerError(ErrorCodes.X_V_SLOT_MISPLACED, prop.loc),
          )
        } else if (isTextareaWithValue(node, prop) && prop.exp) {
          if (!needMergeProps) {
            node.children = [createInterpolation(prop.exp, prop.loc)]
          }
        } else if (!needMergeProps && prop.name !== 'on') {
          // Directive transforms.
          const directiveTransform = context.directiveTransforms[prop.name]
          if (directiveTransform) {
            const { props, ssrTagParts } = directiveTransform(
              prop,
              node,
              context,
            )
            if (ssrTagParts) {
              openTag.push(...ssrTagParts)
            }
            for (let j = 0; j < props.length; j++) {
              const { key, value } = props[j]
              if (isStaticExp(key)) {
                let attrName = key.content
                // static key attr
                if (attrName === 'key' || attrName === 'ref') {
                  continue
                }
                if (attrName === 'class') {
                  openTag.push(
                    ` class="`,
                    (dynamicClassBinding = createCallExpression(
                      context.helper(SSR_RENDER_CLASS),
                      [value],
                    )),
                    `"`,
                  )
                } else if (attrName === 'style') {
                  if (dynamicStyleBinding) {
                    // already has style binding, merge into it.
                    mergeCall(dynamicStyleBinding, value)
                  } else {
                    dynamicStyleBinding = createCallExpression(
                      context.helper(SSR_RENDER_STYLE),
                      [
                        staticStyleBinding
                          ? createArrayExpression([staticStyleBinding, value])
                          : value,
                      ],
                    )
                    const parts = [` style="`, dynamicStyleBinding, `"`]
                    if (staticStyleBinding) {
                      openTag.splice(staticStyleIndex, 1, ...parts)
                    } else {
                      openTag.push(...parts)
                    }
                  }
                } else {
                  attrName =
                    node.tag.indexOf('-') > 0
                      ? attrName // preserve raw name on custom elements
                      : propsToAttrMap[attrName] || attrName.toLowerCase()
                  if (isBooleanAttr(attrName)) {
                    openTag.push(
                      createConditionalExpression(
                        createCallExpression(
                          context.helper(SSR_INCLUDE_BOOLEAN_ATTR),
                          [value],
                        ),
                        createSimpleExpression(' ' + attrName, true),
                        createSimpleExpression('', true),
                        false /* no newline */,
                      ),
                    )
                  } else if (attrName === 'hidden') {
                    openTag.push(
                      createCallExpression(
                        context.helper(SSR_RENDER_DYNAMIC_ATTR),
                        [key, value],
                      ),
                    )
                  } else if (isSSRSafeAttrName(attrName)) {
                    openTag.push(
                      createCallExpression(context.helper(SSR_RENDER_ATTR), [
                        key,
                        value,
                      ]),
                    )
                  } else {
                    context.onError(
                      createSSRCompilerError(
                        SSRErrorCodes.X_SSR_UNSAFE_ATTR_NAME,
                        key.loc,
                      ),
                    )
                  }
                }
              } else {
                // dynamic key attr
                // this branch is only encountered for custom directive
                // transforms that returns properties with dynamic keys
                const args: CallExpression['arguments'] = [key, value]
                if (needTagForRuntime) {
                  args.push(`"${node.tag}"`)
                }
                openTag.push(
                  createCallExpression(
                    context.helper(SSR_RENDER_DYNAMIC_ATTR),
                    args,
                  ),
                )
              }
            }
          }
        }
      } else {
        // special case: value on <textarea>
        let name = prop.name
        if (node.tag === 'textarea' && name === 'value' && prop.value) {
          rawChildrenMap.set(node, escapeHtml(prop.value.content))
        } else if (!needMergeProps) {
          if (name === 'key' || name === 'ref') {
            continue
          }
          // static prop
          if (name === 'class' && prop.value) {
            staticClassBinding = JSON.stringify(prop.value.content)
          }
          if (name === 'style' && prop.value) {
            const style = parseStringStyle(prop.value.content)
            if (dynamicStyleBinding) {
              mergeCall(dynamicStyleBinding, JSON.stringify(style))
            } else {
              staticStyleBinding = JSON.stringify(style)
              staticStyleIndex = openTag.length
              openTag.push(` style="${escapeHtml(stringifyStyle(style))}"`)
            }
            continue
          }
          const mappedName = propsToAttrMap[name]
          if (
            mappedName &&
            (name === 'className'
              ? node.ns !== Namespaces.SVG
              : node.ns === Namespaces.HTML &&
                tagSpecificDOMProps[node.tag] === name) &&
            !context.isCustomElement(node.tag) &&
            // HTML parsers keep the first occurrence of a repeated attribute.
            !findProp(node, mappedName, false, true)
          ) {
            name = mappedName
          }
          openTag.push(
            ` ${name}` +
              (prop.value ? `="${escapeHtml(prop.value.content)}"` : ``),
          )
        }
      }
    }

    // handle co-existence of dynamic + static class bindings
    if (dynamicClassBinding && staticClassBinding) {
      mergeCall(dynamicClassBinding, staticClassBinding)
      removeStaticBinding(openTag, 'class')
    }

    if (slotAttrsExp) {
      openTag.push(
        createConditionalExpression(
          slotAttrs!.exp!,
          slotAttrsExp,
          // nested in the tag's own literal
          createTemplateLiteral(openTag.splice(1)) as any,
          false,
        ),
      )
    }

    if (context.scopeId) {
      openTag.push(` ${context.scopeId}`)
    }

    node.ssrCodegenNode = createTemplateLiteral(openTag)
  }
}

export function buildSSRProps(
  props: PropsExpression | undefined,
  directives: DirectiveNode[],
  context: TransformContext,
): JSChildNode {
  let mergePropsArgs: JSChildNode[] = []
  if (props) {
    if (props.type === NodeTypes.JS_CALL_EXPRESSION) {
      // already a mergeProps call
      mergePropsArgs = props.arguments as JSChildNode[]
    } else {
      mergePropsArgs.push(props)
    }
  }
  if (directives.length) {
    for (const dir of directives) {
      mergePropsArgs.push(
        createCallExpression(context.helper(SSR_GET_DIRECTIVE_PROPS), [
          `_ctx`,
          ...buildDirectiveArgs(dir, context).elements,
        ] as JSChildNode[]),
      )
    }
  }

  return mergePropsArgs.length > 1
    ? createCallExpression(context.helper(MERGE_PROPS), mergePropsArgs)
    : mergePropsArgs[0]
}

function isTrueFalseValue(prop: DirectiveNode | AttributeNode) {
  if (prop.type === NodeTypes.DIRECTIVE) {
    return (
      prop.name === 'bind' &&
      prop.arg &&
      isStaticExp(prop.arg) &&
      (prop.arg.content === 'true-value' || prop.arg.content === 'false-value')
    )
  } else {
    return prop.name === 'true-value' || prop.name === 'false-value'
  }
}

function isTextareaWithValue(
  node: PlainElementNode,
  prop: DirectiveNode,
): boolean {
  return !!(
    node.tag === 'textarea' &&
    prop.name === 'bind' &&
    isStaticArgOf(prop.arg, 'value')
  )
}

function mergeCall(call: CallExpression, arg: string | JSChildNode) {
  const existing = call.arguments[0] as ExpressionNode | ArrayExpression
  if (existing.type === NodeTypes.JS_ARRAY_EXPRESSION) {
    existing.elements.push(arg)
  } else {
    call.arguments[0] = createArrayExpression([existing, arg])
  }
}

function removeStaticBinding(
  tag: TemplateLiteral['elements'],
  binding: string,
) {
  const regExp = new RegExp(`^ ${binding}=".+"$`)

  const i = tag.findIndex(e => typeof e === 'string' && regExp.test(e))

  if (i > -1) {
    tag.splice(i, 1)
  }
}

function findVModel(node: PlainElementNode): DirectiveNode | undefined {
  return node.props.find(
    p => p.type === NodeTypes.DIRECTIVE && p.name === 'model' && p.exp,
  ) as DirectiveNode | undefined
}

function hasContentOverrideDirective(node: PlainElementNode): boolean {
  return !!findDir(node, 'text') || !!findDir(node, 'html')
}

export function ssrProcessElement(
  node: PlainElementNode,
  context: SSRTransformContext,
): void {
  const isVoidTag = context.options.isVoidTag || NO
  const elementsToAdd = node.ssrCodegenNode!.elements
  for (let j = 0; j < elementsToAdd.length; j++) {
    context.pushStringPart(elementsToAdd[j])
  }

  // Handle slot scopeId
  if (context.withSlotScopeId) {
    context.pushStringPart(createSimpleExpression(`_scopeId`, false))
  }

  // close open tag
  context.pushStringPart(`>`)

  const rawChildren = rawChildrenMap.get(node)
  if (rawChildren) {
    context.pushStringPart(rawChildren)
  } else if (node.children.length) {
    processChildren(node, context)
  }

  if (!isVoidTag(node.tag)) {
    // push closing tag
    context.pushStringPart(`</${node.tag}>`)
  }
}
