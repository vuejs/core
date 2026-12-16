import {
  type AttributeNode,
  BindingTypes,
  type ComponentNode,
  type ElementNode,
  ElementTypes,
  ErrorCodes,
  NodeTypes,
  type ParserOptions,
  type PlainElementNode,
  type SimpleExpressionNode,
  type TextNode,
  advancePositionWithClone,
  createCompilerError,
  createSimpleExpression,
  extractIdentifiers,
  hasDynamicKeyVBind,
  isSimpleIdentifier,
  isStaticArgOf,
  isStaticExp,
  isValidHTMLNesting,
  parserOptions,
  resolveModifiers,
} from '@vue/compiler-dom'
import {
  Namespaces,
  VaporSingleRoot,
  camelize,
  capitalize,
  extend,
  getModifierPropName,
  includeBooleanAttr,
  isAlwaysCloseTag,
  isArray,
  isBooleanAttr,
  isBuiltInDirective,
  isFormattingTag,
  isKnownHtmlAttr,
  isModelListener,
  isNativeOn,
  isOn,
  isVoidTag,
  makeMap,
  normalizeClass,
  normalizeStyle,
  parseStringStyle,
  stringifyStyle,
  toHandlerKey,
} from '@vue/shared'
import {
  type DirectiveTransformResult,
  type NodeTransform,
  type TransformContext,
  hasSingleRootChild,
} from '../transform'
import {
  OpenScope,
  isForeignBreakoutTag,
  isSpecialTag,
  popsOpenDescendants,
} from '../htmlNesting'
import {
  type CreateComponentIRNode,
  type DirectiveIRNode,
  DynamicFlag,
  type ForIRNode,
  IRDynamicPropsKind,
  IRNodeTypes,
  type IRProp,
  type IRProps,
  type IRPropsDynamicAttribute,
  type IRPropsStatic,
  IRSlotType,
  type IRSlots,
  type IRSlotsStatic,
  type SetBlockKeyIRNode,
  type SetPropIRNode,
  type VaporDirectiveNode,
} from '../ir'
import { EMPTY_EXPRESSION } from './utils'
import {
  findDir,
  findProp,
  isBuiltInComponent,
  isComponentTag,
  isConstantBinding,
  isStaticExpression,
  isTransitionNode,
  resolveExpression,
} from '../utils'
import { dynamicComponentKeys } from './transformKey'
import { canToggleToEmptyClass } from '../generators/prop'
import {
  IMPORT_EXP_END,
  IMPORT_EXP_START,
  getParserOptions,
} from '../generators/utils'
import { normalizeBindShorthand } from './vBind'
import { ignoreVHtmlChildren } from './vHtml'
import { ignoreVTextChildren } from './vText'
import type {
  ArrowFunctionExpression,
  Expression,
  ObjectExpression,
  ObjectProperty,
} from '@babel/types'
import { parseExpression } from '@babel/parser'

export const isReservedProp: (key: string) => boolean = /*#__PURE__*/ makeMap(
  // the leading comma is intentional so empty string "" is also included
  ',key,ref,ref_for,ref_key,',
)

/**
 * `true-value` / `false-value` are only read back by `v-model` on a checkbox,
 * and they are dropped from the ssr output, so a checkbox that only carries
 * them in the template has nothing left to read from after hydration. A
 * dynamic `type` can still make the element a checkbox at runtime.
 */
export function isCheckboxValueProp(node: ElementNode, key: string): boolean {
  if (node.tag !== 'input' || (key !== 'true-value' && key !== 'false-value')) {
    return false
  }
  const type = findProp(node, 'type')
  return type
    ? type.type === NodeTypes.DIRECTIVE || type.value!.content === 'checkbox'
    : hasDynamicKeyVBind(node)
}

/**
 * Props the template string cannot carry, so they have to be applied by a
 * runtime prop setter instead:
 * - `innerHTML` / `textContent` are dom properties that set the element's
 *   content; as a content attribute they would only sit on the element and
 *   the content would never be written, so vdom always sets them as a dom
 *   property too, see `shouldSetAsProp`
 * - `<textarea>` / `<select>` ignore a `value` content attribute, the value
 *   only takes effect as a dom property - which is where vdom sends it too,
 *   see `shouldSetAsProp`
 * - `true-value` / `false-value`, see `isCheckboxValueProp`
 * - camelCase dom properties like `defaultValue`, which the parser would
 *   lowercase into a dead attribute outside svg (but not `tabIndex`)
 */
export function isRuntimeOnlyProp(node: ElementNode, key: string): boolean {
  return (
    key === 'innerHTML' ||
    key === 'textContent' ||
    (key === 'value' && (node.tag === 'textarea' || node.tag === 'select')) ||
    isCheckboxValueProp(node, key) ||
    (node.ns !== Namespaces.SVG &&
      /^[a-z]+[A-Z]/.test(key) &&
      !isKnownHtmlAttr(key.toLowerCase()))
  )
}

/**
 * Props `v-model` reads back off the element as raw values (`_value`,
 * `_trueValue`, `_falseValue`), so a number literal bound to them has to keep
 * its type - vdom bails on `<option :value="1">` in its own static
 * stringification for the same reason.
 *
 * Deliberately wider than `isRuntimeOnlyProp`: a literal `<input value="1">`
 * belongs in the template string, only the type of a *bound* number has to
 * survive. So `v-bind` consults both, `transformNativeElement` only that
 * one.
 */
export function isModelValueProp(node: ElementNode, key: string): boolean {
  const { tag } = node
  return (
    (key === 'value' &&
      (tag === 'input' ||
        tag === 'option' ||
        tag === 'textarea' ||
        tag === 'select')) ||
    isCheckboxValueProp(node, key)
  )
}

/**
 * Boolean attributes are folded into the template from the value itself, which
 * needs the type it was written with: `:disabled="0"` is `false`, while the
 * `"0"` a stringified template attribute would carry is `true`. `hidden` is
 * not a boolean attribute - it also takes `until-found` - but a number means
 * the same thing there.
 */
export function isFoldableBooleanAttr(key: string): boolean {
  return isBooleanAttr(key) || key === 'hidden'
}

export const transformElement: NodeTransform = (node, context) => {
  // the element's effects are keyed right after its own node, ahead of its
  // children's, however late they register (see finalizeBlock)
  let effectOrder = context.order
  const getEffectOrder = () => ++effectOrder

  if (
    node.type === NodeTypes.ELEMENT &&
    (node.tagType === ElementTypes.ELEMENT ||
      node.tagType === ElementTypes.COMPONENT) &&
    node.children.length
  ) {
    ignoreVHtmlChildren(node, context as TransformContext<ElementNode>, 'node')
    ignoreVTextChildren(node, context as TransformContext<ElementNode>, 'node')
  }

  // If the element is a component, we need to isolate its slots context.
  // This ensures that slots defined for this component are not accidentally
  // inherited by its children components.
  let parentSlots: IRSlots[] | undefined
  if (
    node.type === NodeTypes.ELEMENT &&
    (node.tagType === ElementTypes.COMPONENT ||
      shouldUseCreateElement(node, context as TransformContext<ElementNode>))
  ) {
    parentSlots = context.slots
    context.slots = []
  }

  return function postTransformElement() {
    ;({ node } = context)
    if (!(
      node.type === NodeTypes.ELEMENT &&
      (node.tagType === ElementTypes.ELEMENT ||
        node.tagType === ElementTypes.COMPONENT)
    ))
      return

    // treat custom elements as components because the template helper cannot
    // resolve them properly; they require creation via createElement.
    // Native <template> has the same constraint: when created from an HTML
    // string, its parsed children live in .content instead of childNodes.
    const useCreateElement = shouldUseCreateElement(
      node,
      context as TransformContext<ElementNode>,
    )
    const isComponent =
      node.tagType === ElementTypes.COMPONENT || useCreateElement

    const isDynamicComponent = isComponentTag(node.tag)
    // a runtime dynamic component takes its key as an argument instead
    const staticKey = dynamicComponentKeys.has(node)
      ? undefined
      : resolveStaticKey(
          node,
          context as TransformContext<ElementNode>,
          isComponent,
        )

    const propsResult = buildProps(
      node,
      context as TransformContext<ElementNode>,
      isComponent,
      isDynamicComponent,
      getEffectOrder,
    )

    const singleRoot = context.isSingleRoot

    if (isComponent) {
      transformComponentElement(
        node as ComponentNode,
        propsResult,
        staticKey,
        context.hasCommentSibling
          ? VaporSingleRoot.WITH_COMMENTS
          : singleRoot ||
              (context.isSlotRoot && !useCreateElement && VaporSingleRoot.SLOT),
        context,
        isDynamicComponent,
        useCreateElement,
      )
    } else {
      transformNativeElement(
        node as PlainElementNode,
        propsResult,
        staticKey,
        singleRoot,
        context,
        getEffectOrder,
        canOmitEndTag(node as PlainElementNode, context),
      )
    }

    if (parentSlots) {
      context.slots = parentSlots
    }
  }
}

function canOmitEndTag(
  node: PlainElementNode,
  context: TransformContext,
): boolean {
  const { block, parent } = context

  if (!parent) return false

  // Elements that start a template of their own (roots, block roots, children
  // of fragments / `<template>` / components / createElement, or elements split
  // out by `keepsInTemplate`) can always omit their closing tag
  if (!(context.templateScope & OpenScope.SHARED) || block !== parent.block) {
    return true
  }

  if (
    (context.templateCloseTags &&
      (context.templateCloseTags.has(node.tag) ||
        // `</form>` goes through the form element pointer and removes only the
        // form element itself, so an element inside a form whose end tag is
        // emitted has to close itself or it swallows the form's next sibling
        context.templateCloseTags.has('form') ||
        // `</li>` is ignored while a nested `<ul>` or `<ol>` is still open
        // (list item scope), so the next `<li>` would land in the nested list
        (context.templateCloseTags.has('li') &&
          (node.tag === 'ul' || node.tag === 'ol')) ||
        isAlwaysCloseTag(node.tag) ||
        isFormattingTag(node.tag))) ||
    (context.templateCloseBlocks && isSpecialTag(node.tag))
  ) {
    return false
  }

  // Elements in the alwaysClose list cannot have their end tags omitted
  // unless they are on the rightmost path.
  if (isAlwaysCloseTag(node.tag) && !context.isOnRightmostPath) {
    return false
  }

  // Formatting tags and same-name nested tags require explicit closing
  // unless on the rightmost path of the tree:
  // - Formatting tags: https://html.spec.whatwg.org/multipage/parsing.html#reconstruct-the-active-formatting-elements
  // - Same-name tags: parent's close tag would incorrectly close the child
  // - Children of a foreign parent in another namespace (e.g. HTML inside
  //   `<foreignObject>`): parent's close tag would not close the child
  if (
    isFormattingTag(node.tag) ||
    (parent.node.type === NodeTypes.ELEMENT &&
      (node.tag === parent.node.tag ||
        (parent.node.ns !== Namespaces.HTML && node.ns !== parent.node.ns)))
  ) {
    return context.isOnRightmostPath
  }

  return context.isLastEffectiveChild
}

interface TemplateCloseState {
  tags: Set<string> | undefined
  blocks: boolean
}

export function getChildTemplateCloseState(
  context: TransformContext<ElementNode>,
): TemplateCloseState | undefined {
  const { node } = context
  if (
    node.type !== NodeTypes.ELEMENT ||
    node.tagType !== ElementTypes.ELEMENT ||
    shouldUseCreateElement(node, context)
  ) {
    return
  }

  // set by transformChildren only when the element shares its parent's
  // template
  const inheritedTags = context.templateCloseTags
  const inheritedBlocks = context.templateCloseBlocks

  const omitEndTag = canOmitEndTag(node as PlainElementNode, context)

  if (omitEndTag || isVoidTag(node.tag)) {
    return inheritedTags || inheritedBlocks
      ? { tags: inheritedTags, blocks: inheritedBlocks }
      : undefined
  }

  const tags = new Set(inheritedTags)
  tags.add(node.tag)
  return {
    tags,
    // an end tag that pops its open descendants closes everything an outer
    // one could not, so the inherited state ends here
    blocks: !popsOpenDescendants(node.tag),
  }
}

/**
 * The parent whose template string the element would be written into: a
 * plain element in the same block that is not created with createElement.
 */
function getTemplateParent(
  context: TransformContext<ElementNode>,
): TransformContext<ElementNode> | undefined {
  const { parent, block } = context
  if (!parent || block !== parent.block) return
  const parentNode = parent.node
  if (
    parentNode.type === NodeTypes.ELEMENT &&
    parentNode.tagType === ElementTypes.ELEMENT &&
    !shouldUseCreateElement(parentNode, parent as TransformContext<ElementNode>)
  ) {
    return parent as TransformContext<ElementNode>
  }
}

function transformComponentElement(
  node: ComponentNode,
  propsResult: PropsResult,
  staticKey: SimpleExpressionNode | undefined,
  root: boolean | VaporSingleRoot,
  context: TransformContext,
  isDynamicComponent: boolean,
  useCreateElement: boolean,
) {
  let dynamicComponent = isDynamicComponent
    ? resolveDynamicComponent(node)
    : undefined

  let { tag } = node
  // a createElement-backed element resolves no component asset
  let asset = !useCreateElement
  let isTransitionGroup = false

  if (!dynamicComponent && !useCreateElement) {
    // <button is="vue:xxx">: the parser marks it as a component and the
    // prefixed value names the component
    const isProp = findProp(node, 'is')
    if (isProp && isProp.type === NodeTypes.ATTRIBUTE && isVueIsValue(isProp)) {
      tag = isProp.value!.content.slice(4)
    }
    const slotScopeTag = resolveSlotScopeReference(tag, context)
    const resolved = slotScopeTag || resolveSetupReference(tag, context)
    if (resolved) {
      tag = resolved
      asset = false
    }

    const builtInTag = isBuiltInComponent(tag)
    if (builtInTag) {
      tag = builtInTag
      asset = false
      isTransitionGroup = builtInTag === 'VaporTransitionGroup'
    }

    if (__DEV__ && builtInTag === 'VaporKeepAlive') {
      // a default slot returning more than one node is never kept alive
      const slots = context.slots.find(
        (slots): slots is IRSlotsStatic => slots.slotType === IRSlotType.STATIC,
      )
      const block = slots && slots.slots.default
      if (block && block.returns.length > 1) {
        const { children } = node
        context.options.onError(
          createCompilerError(ErrorCodes.X_KEEP_ALIVE_INVALID_CHILDREN, {
            start: children[0].loc.start,
            end: children[children.length - 1].loc.end,
            source: '',
          }),
        )
      }
    }

    let slotScopeNamespace: string | undefined
    const dotIndex = tag.indexOf('.')
    if (dotIndex > 0) {
      slotScopeNamespace = resolveSlotScopeReference(
        tag.slice(0, dotIndex),
        context,
      )
      const ns =
        slotScopeNamespace ||
        resolveSetupReference(tag.slice(0, dotIndex), context)
      if (ns) {
        tag = ns + tag.slice(dotIndex)
        asset = false
      }
    }

    // a slot prop can change while the slot stays mounted and can be a tag
    // name, so it is created like `<component :is>`
    if ((slotScopeTag && !builtInTag) || slotScopeNamespace) {
      dynamicComponent = createSimpleExpression(tag, false, node.loc)
      dynamicComponent.ast = isSimpleIdentifier(tag)
        ? null
        : parseExpression(
            `(${tag})`,
            getParserOptions(context.options.expressionPlugins),
          )
    }

    if (asset) {
      // self referencing component (inferred from filename)
      if (context.selfName && capitalize(camelize(tag)) === context.selfName) {
        // generators/block.ts has special check for __self postfix when generating
        // component imports, which will pass additional `maybeSelfReference` flag
        // to `resolveComponent`.
        tag += `__self`
      }
      context.component.add(tag)
    }
  }

  const props = propsResult[0] ? propsResult[1] : [propsResult[1]]
  if (staticKey && !useCreateElement) {
    // the component takes its key from its props, where KeepAlive can read it
    // before creating it
    const keyProp: IRProp = {
      key: createSimpleExpression('key', true),
      values: [staticKey],
    }
    if (isArray(props[0])) props[0].push(keyProp)
    else props.unshift([keyProp])
  }

  // The group creates its wrapper element at runtime: it takes the namespace
  // the parser gives an element of that tag in its place. One the tag name
  // decides holds for that tag only, and is the DOM's: a compilation with
  // namespaces of its own has resolved the position, which is all it gets.
  let wrapperNs: CreateComponentIRNode['wrapperNs']
  if (isTransitionGroup) {
    const { getNamespace } = context.options as ParserOptions
    if (node.ns) {
      wrapperNs = [node.ns]
    } else if (!getNamespace || getNamespace === parserOptions.getNamespace) {
      const tagProp = findProp(node, 'tag')
      if (tagProp && tagProp.type === NodeTypes.ATTRIBUTE) {
        const wrapperTag = tagProp.value!.content
        const ns = parserOptions.getNamespace!(wrapperTag, undefined, node.ns)
        if (ns) wrapperNs = [ns, wrapperTag]
      }
    }
  }

  context.dynamic.flags |= DynamicFlag.NON_TEMPLATE | DynamicFlag.INSERT
  const id = context.reference()
  context.dynamic.operation = {
    type: IRNodeTypes.CREATE_COMPONENT_NODE,
    id,
    ...context.effectBoundary(),
    tag,
    props,
    asset,
    root,
    slots: [...context.slots],
    once: context.inVOnce,
    dynamic: dynamicComponent,
    useCreateElement,
    customElement:
      (useCreateElement && context.options.isCustomElement(node.tag)) ||
      undefined,
    ns: node.ns || undefined,
    wrapperNs,
    key: dynamicComponentKeys.get(node),
  }
  // what createComponent does not take: an element has no props key, and a
  // dynamic component's fragment is keyed apart from the component it creates
  if (staticKey && (useCreateElement || dynamicComponent)) {
    context.registerOperation(createSetBlockKey(id, staticKey))
  }
  context.slots = []
}

function isVueIsValue(prop: AttributeNode): boolean {
  return !!prop.value && prop.value.content.startsWith('vue:')
}

function resolveDynamicComponent(node: ComponentNode) {
  const isProp = findProp(node, 'is', false, true /* allow empty */)
  if (!isProp) return

  if (isProp.type === NodeTypes.ATTRIBUTE) {
    return isProp.value && createSimpleExpression(isProp.value.content, true)
  } else {
    return (
      isProp.exp ||
      // #10469 handle :is shorthand
      extend(createSimpleExpression(`is`, false, isProp.arg!.loc), {
        ast: null,
      })
    )
  }
}

function resolveSlotScopeReference(name: string, context: TransformContext) {
  const camelName = camelize(name)
  for (const reference of [name, camelName, capitalize(camelName)]) {
    let parent = context.parent
    while (parent) {
      const { node } = parent
      if (node.type === NodeTypes.ELEMENT) {
        const slot = findDir(node, 'slot')
        if (slot && hasScopeBinding(reference, slot.exp)) {
          return reference
        }
        const vFor = findDir(node, 'for')
        const aliases = vFor && vFor.forParseResult
        if (
          aliases &&
          [aliases.value, aliases.key, aliases.index].some(exp =>
            hasScopeBinding(reference, exp as SimpleExpressionNode),
          )
        ) {
          break
        }
      }
      parent = parent.parent
    }
  }
}

export function hasScopeBinding(
  name: string,
  exp: SimpleExpressionNode | undefined,
): boolean | undefined {
  return (
    exp &&
    (exp.ast
      ? (exp.ast as ArrowFunctionExpression).params.some(param =>
          extractIdentifiers(param).some(id => id.name === name),
        )
      : exp.content === name)
  )
}

function resolveSetupReference(name: string, context: TransformContext) {
  const bindings = context.options.bindingMetadata
  if (!bindings || bindings.__isScriptSetup === false) {
    return
  }

  const camelName = camelize(name)
  const PascalName = capitalize(camelName)
  const checkType = (type: BindingTypes) => {
    if (bindings[name] === type) {
      return name
    }
    if (bindings[camelName] === type) {
      return camelName
    }
    if (bindings[PascalName] === type) {
      return PascalName
    }
  }

  return (
    checkType(BindingTypes.SETUP_CONST) ||
    checkType(BindingTypes.SETUP_REACTIVE_CONST) ||
    checkType(BindingTypes.LITERAL_CONST) ||
    checkType(BindingTypes.SETUP_LET) ||
    checkType(BindingTypes.SETUP_REF) ||
    checkType(BindingTypes.SETUP_MAYBE_REF) ||
    checkType(BindingTypes.PROPS)
  )
}

// keys cannot be a part of the template and need to be set dynamically
const dynamicKeys = [
  'indeterminate',
  // media element playback state
  'volume',
  'playbackRate',
  'defaultPlaybackRate',
  'currentTime',
  // typed value of an `<input>`
  'valueAsNumber',
]

// props an `<input>` value is sanitized against, e.g. a range value is
// clamped by max
const inputValueDepKeys = ['type', 'min', 'max', 'step']

// The attribute value can remain unquoted if it doesn't contain ASCII whitespace
// or any of " ' ` = < or >.
// https://html.spec.whatwg.org/multipage/introduction.html#intro-early-example
const NEEDS_QUOTES_RE = /[\s"'`=<>]/
const LEADING_NEWLINE_RE = /^\r?\n/
const UNSAFE_ATTR_NAME_RE = /[\u0000-\u0020"'<=/>]/

const selectStatePropRE =
  /^(?:multiple|size|selectedIndex|innerHTML|innerText|textContent|length)$/i

function isSelectFallthroughRoot(context: TransformContext): boolean {
  if (context.isSingleRoot || context.isSlotRoot) return true
  // A Transition forwards fallthrough attrs to a slot outlet's fallback root,
  // even though transformSlotOutlet clears isSingleRoot / isSlotRoot there.
  const { effectiveParent } = context
  if (
    !effectiveParent ||
    effectiveParent.node.type !== NodeTypes.ELEMENT ||
    !isTransitionNode(effectiveParent.node)
  ) {
    return false
  }
  for (
    let parent = context.parent;
    parent && parent !== effectiveParent;
    parent = parent.parent
  ) {
    if (
      parent.node.type !== NodeTypes.ELEMENT ||
      findDir(parent.node, 'for') ||
      !hasSingleRootChild(parent.node.children)
    ) {
      return false
    }
  }
  return true
}

// Run before registering the select's own prop effects. A constant option
// value may need a setter to keep its type but has no reactive effect.
export function resolveSelectSync(
  node: ElementNode,
  context: TransformContext,
  binding: 'model' | 'value',
): SetPropIRNode['selectSync'] {
  // Roots can receive selection props via fallthrough.
  if (isSelectFallthroughRoot(context)) return 'owner'
  for (const prop of node.props) {
    if (prop.type !== NodeTypes.DIRECTIVE) continue
    const { name, arg } = prop
    if (name === 'bind') {
      if (
        !arg ||
        !isStaticExp(arg) ||
        selectStatePropRE.test(camelize(arg.content)) ||
        (binding === 'model' && arg.content === 'value')
      )
        return 'owner'
    } else if (
      name === 'html' ||
      name === 'text' ||
      (name === 'model' && binding !== 'model') ||
      !isBuiltInDirective(name)
    )
      return 'owner'
  }

  if (!context.dynamic.hasDynamicChild) return
  // Child effects register before buildProps adds listeners on the select.
  const first = context.block.effect[context.effectIndex]?.operations[0]
  if (
    first &&
    (!('element' in first) || first.element !== context.dynamic.id)
  ) {
    return 'owner'
  }

  let list: ForIRNode | undefined
  for (const [i, child] of context.dynamic.children.entries()) {
    if (child.hasDynamicChild) return 'owner'
    if (!child.operation && child.id === undefined) continue
    const option = node.children[i]
    // Custom directives can install their own effects outside the row's
    // generated code, so the list cannot notify us of all option changes.
    if (
      option.type !== NodeTypes.ELEMENT ||
      option.tag !== 'option' ||
      option.props.some(
        p => p.type === NodeTypes.DIRECTIVE && !isBuiltInDirective(p.name),
      )
    )
      return 'owner'
    if (child.operation) {
      if (
        list ||
        child.operation.type !== IRNodeTypes.FOR ||
        child.operation.component ||
        option.children.some(c => c.type === NodeTypes.ELEMENT)
      )
        return 'owner'
      list = child.operation
    }
  }
  if (list) {
    list.render.select = context.reference()
    return 'local'
  }
}

function transformNativeElement(
  node: PlainElementNode,
  propsResult: PropsResult,
  staticKey: SimpleExpressionNode | undefined,
  singleRoot: boolean,
  context: TransformContext,
  getEffectOrder: () => number,
  omitEndTag: boolean,
) {
  const { tag } = node
  const { scopeId } = context.options
  const isSVG = node.ns === Namespaces.SVG
  const isSelect = tag === 'select'
  const childEffectEnd = context.block.effect.length
  let hasSelectValue = isSelect && propsResult[0]
  // Match VDOM's FULL_PROPS updates even when a literal spread was expanded.
  const hasDynamicKeys =
    isSelect &&
    node.props.some(
      prop =>
        prop.type === NodeTypes.DIRECTIVE &&
        (prop.name === 'bind' || prop.name === 'on') &&
        (!prop.arg || !isStaticExp(prop.arg)),
    )

  let template = ''

  template += `<${tag}`
  if (scopeId) template += ` ${scopeId}`

  if (propsResult[0] /* dynamic props */) {
    const [, dynamicArgs, expressions] = propsResult
    context.registerEffect(
      expressions,
      {
        type: IRNodeTypes.SET_DYNAMIC_PROPS,
        element: context.reference(),
        props: dynamicArgs,
        isSVG,
        once: isSelect && context.inVOnce,
      },
      getEffectOrder,
    )
    // v-once already sets these props after the children
    if (isSelect && !context.inVOnce) {
      context.registerEffect(
        [],
        {
          type: IRNodeTypes.SYNC_SELECT_VALUE,
          element: context.reference(),
          props: dynamicArgs,
        },
        undefined,
        true,
      )
    }
  } else {
    const appendTemplateProp = (key: string, value: string = '') => {
      template += ` ${key}`
      if (key === 'style' && !singleRoot) setVShowDisplay(node, value, context)

      if (value) {
        const escapedValue = escapeAttrValue(value)
        template += NEEDS_QUOTES_RE.test(value)
          ? `="${escapedValue}"`
          : `=${escapedValue}`
      }
    }

    const needsOrderedProps =
      tag === 'input' &&
      propsResult[1].some(
        ({ key, modifier }) =>
          key.content === 'valueAsNumber' && modifier !== '^',
      )
    const nativeOnProps: IRProp[] = []
    // like vdom, set value after the other props since it can depend on
    // them, e.g. min/max of a range input (#2325, #4024)
    let props = propsResult[1]
    const valueProp = props.find(
      ({ key, modifier }) =>
        key.isStatic &&
        key.content === 'value' &&
        (!modifier || (isSelect && modifier === '.')),
    )
    const selectSync =
      isSelect &&
      valueProp &&
      !context.inVOnce &&
      (hasDynamicKeys ||
        !valueProp.values.every(exp =>
          isConstantBinding(exp, context.options.bindingMetadata),
        ))
        ? resolveSelectSync(node, context, 'value')
        : undefined
    if (valueProp) {
      hasSelectValue = isSelect
      props = [...props.filter(p => p !== valueProp), valueProp]
    }
    let hasEffect = false
    let hasClassEffect = false
    let hasValueDep = false
    for (const prop of props) {
      const { key, values } = prop
      const canStringifyAttrName =
        key.isStatic && !UNSAFE_ATTR_NAME_RE.test(key.content)
      let foldedValue: string | boolean | undefined
      if (!prop.modifier && isOn(key.content)) {
        // a listener whose handler is the bound value, like vdom's patchProp,
        // which also ignores v-model listeners on elements
        if (!isModelListener(key.content)) {
          const operation: SetPropIRNode = {
            type: IRNodeTypes.SET_PROP,
            element: context.reference(),
            prop,
            tag,
            isSVG,
          }
          operation.effect = context.registerEffect(
            values,
            operation,
            getEffectOrder,
            needsOrderedProps && hasEffect,
          )
          hasEffect = operation.effect || hasEffect
        }
      } else if (
        // handling asset imports
        canStringifyAttrName &&
        context.imports.some(imported =>
          values[0].content.includes(imported.exp.content),
        )
      ) {
        // add start and end markers to the import expression, so it can be replaced
        // with string concatenation in the generator, see genTemplates
        template += ` ${key.content}="${IMPORT_EXP_START}${values[0].content}${IMPORT_EXP_END}"`
      } else if (
        canStringifyAttrName &&
        // `.prop` forces a dom property, which a content attribute in the
        // template string is not; `.attr` (`^`) does mean the attribute and
        // can still be folded
        prop.modifier !== '.' &&
        values.length === 1 &&
        (values[0].isStatic || values[0].content === "''") &&
        !dynamicKeys.includes(key.content) &&
        !isRuntimeOnlyProp(node, key.content) &&
        !(prop === valueProp && hasValueDep)
      ) {
        const value = values[0].content === "''" ? '' : values[0].content
        appendTemplateProp(key.content, value)
      } else if (
        canStringifyAttrName &&
        !prop.modifier &&
        isFoldableBooleanAttr(key.content) &&
        (foldedValue = foldBooleanAttrValue(key.content, values)) != null
      ) {
        if (foldedValue) {
          appendTemplateProp(key.content)
        }
      } else if (
        canStringifyAttrName &&
        !prop.modifier &&
        hasBoundValue(values) &&
        (foldedValue =
          key.content === 'class'
            ? foldClassValues(values)
            : key.content === 'style'
              ? foldStyleValues(values)
              : undefined) != null
      ) {
        if (foldedValue) {
          appendTemplateProp(key.content, foldedValue)
        }
      } else if (!prop.modifier && isNativeOn(key.content)) {
        // Native event bindings need the runtime value to choose prop vs attr.
        nativeOnProps.push(prop)
      } else {
        // Constant setters can depend on preceding dynamic props, e.g.
        // valueAsNumber needs type and max to be initialized first.
        const isSelectValue = isSelect && prop === valueProp
        // Clone the initial empty class unless another binding can set it.
        const classToggle =
          key.content === 'class' &&
          !prop.modifier &&
          !props.some(
            p => p !== prop && /^(class|className)$/i.test(p.key.content),
          )
        if (classToggle && canToggleToEmptyClass(values)) {
          appendTemplateProp('class')
        }
        const effect = context.registerEffect(
          values,
          {
            type: IRNodeTypes.SET_PROP,
            element: context.reference(),
            prop,
            tag,
            isSVG,
            classToggle,
            selectSync: isSelectValue ? selectSync : undefined,
          },
          // like vdom, set a select's value after its children, since it
          // needs the options to be rendered (#1318)
          isSelectValue ? undefined : getEffectOrder,
          isSelectValue ||
            // Keep a static className after a preceding dynamic class.
            (hasClassEffect && key.content === 'className') ||
            ((needsOrderedProps || (tag === 'input' && prop === valueProp)) &&
              hasEffect),
        )
        hasEffect = effect || hasEffect
        if (key.content === 'class') hasClassEffect = effect
        if (tag === 'input' && inputValueDepKeys.includes(key.content)) {
          hasValueDep = true
        }
      }
    }
    if (nativeOnProps.length) {
      // One call per element keeps the dynamic prop cache shared by these keys.
      context.registerEffect(
        nativeOnProps.flatMap(({ values }) => values),
        {
          type: IRNodeTypes.SET_DYNAMIC_PROPS,
          element: context.reference(),
          props: [nativeOnProps],
          isSVG,
        },
        getEffectOrder,
      )
    }
    // A root select without its own dynamic value binding can still receive
    // one via fallthrough attrs and re-sync when its own effects update.
    if (
      isSelect &&
      !selectSync &&
      !context.inVOnce &&
      isSelectFallthroughRoot(context) &&
      !findDir(node, 'model') &&
      (context.dynamic.hasDynamicChild ||
        context.block.effect.length > context.effectIndex ||
        node.props.some(
          prop =>
            prop.type === NodeTypes.DIRECTIVE &&
            (prop.name === 'show' ||
              !isBuiltInDirective(prop.name) ||
              (prop.name === 'bind' && isStaticArgOf(prop.arg, 'ref'))),
        ))
    ) {
      context.registerOperation({
        type: IRNodeTypes.SYNC_SELECT_VALUE,
        element: context.reference(),
        props: [],
      })
    }
  }

  // Lifted bindings run after the final value. Keep options and props
  // affecting selection in order, but allow unrelated class selectors.
  if (hasSelectValue && context.inVFor) {
    const effects = context.block.effect
    for (let i = context.effectIndex; i < effects.length; i++) {
      const effect = effects[i]
      if (
        i < childEffectEnd ||
        effect.operations.some(
          op =>
            op.type === IRNodeTypes.SET_DYNAMIC_PROPS ||
            (op.type === IRNodeTypes.SET_PROP &&
              selectStatePropRE.test(op.prop.key.content)),
        )
      )
        effect.noLift = true
    }
  }

  let children = context.childrenTemplate.join('')
  // The HTML parser drops the first newline after a `<pre>`/`<textarea>` start
  // tag, and our own parser already applied that rule while building the AST.
  // Templates are parsed as HTML again at runtime, so a newline that survived
  // into `children` would be dropped a second time - double it to compensate.
  if (
    node.ns === Namespaces.HTML &&
    parserOptions.isIgnoreNewlineTag!(tag) &&
    LEADING_NEWLINE_RE.test(children)
  ) {
    children = `\n` + children
  }

  template += `>` + children
  if (!isVoidTag(tag) && !omitEndTag) {
    template += `</${tag}>`
  }

  context.templateRoot = singleRoot

  // An element the parser would not place under its parent (`keepsInTemplate`,
  // decided by transformChildren) gets a template of its own. So does one a
  // component or createElement parent cannot hold: its parent registers it
  // like any other child, but it must stay off the static path - the server
  // renders it in place, and the browser's parser drops or moves it, so only
  // the non-static hydration path can recreate it (`<my-el><td>`). The parent
  // check runs again here on the tag the element's own transforms left behind.
  if (
    (context.parent &&
      context.parent.node.type === NodeTypes.ELEMENT &&
      !isValidHTMLNesting(context.parent.node.tag, tag)) ||
    (!(context.templateScope & OpenScope.SHARED) &&
      getTemplateParent(context as TransformContext<ElementNode>) !== undefined)
  ) {
    context.reference()
    context.dynamic.template = context.pushTemplate(template)
    context.dynamic.flags |= DynamicFlag.INSERT | DynamicFlag.NON_TEMPLATE
  } else {
    context.template += template
  }

  if (staticKey) {
    context.registerOperation(createSetBlockKey(context.reference(), staticKey))
  }
}

interface ConstantValue {
  value: unknown
}

/**
 * Templates are parsed as html again at runtime, so a value written into one
 * has to survive that round trip unchanged. The parser has already decoded the
 * character references in a static value, and `&` would start a second round
 * of decoding, turning `&amp;lt;` into `<` instead of `&lt;`. This is the same
 * reason the vdom static stringifier escapes values before putting them into
 * an html string (`escapeHtml` in `stringifyStatic`).
 *
 * Character references are all this fixes. `<`, `>`, `'` and whitespace need no
 * escaping because `NEEDS_QUOTES_RE` already puts every value containing them
 * inside double quotes, where they stand for themselves. A CR or a NUL in the
 * value does still come out differently than in vdom, but that is a class of
 * its own: the parser normalizes both away while preprocessing its input, and
 * it does so for comment data and for text in `<pre>` and `<textarea>` just the
 * same, where a NUL cannot be written back at all.
 */
function escapeAttrValue(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
}

function foldBooleanAttrValue(
  key: string,
  values: SimpleExpressionNode[],
): boolean | undefined {
  if (values.length !== 1) return

  const evaluated = evaluateConstantExpression(values[0])
  if (!evaluated) return

  const value = evaluated.value
  if (key === 'hidden' && typeof value === 'number') {
    return includeBooleanAttr(value)
  }
  if (value === true || value === false || value == null) {
    return includeBooleanAttr(value)
  }
}

function foldStyleValues(values: SimpleExpressionNode[]): string | undefined {
  const evaluatedValues: unknown[] = []
  for (const value of values) {
    const evaluated = evaluateConstantExpression(value)
    if (!evaluated || !isStaticStyleValue(evaluated.value)) {
      return
    }
    evaluatedValues.push(evaluated.value)
  }

  const normalized = normalizeStyle(
    evaluatedValues.length === 1 ? evaluatedValues[0] : evaluatedValues,
  )
  return stringifyStyle(normalized)
}

// The server renders a hidden v-show over the display a folded style authors.
// The runtime still reaches a root's template style; for any other element
// v-show carries the display, to restore it after hydration.
function setVShowDisplay(
  node: PlainElementNode,
  style: string,
  context: TransformContext,
): void {
  const vShow = findDir(node, 'show')
  const display = vShow && parseStringStyle(style).display
  if (display) {
    const oper = context.block.operation.find(
      (oper): oper is DirectiveIRNode =>
        oper.type === IRNodeTypes.DIRECTIVE && oper.dir === vShow,
    )
    if (oper) oper.display = display as string
  }
}

function isStaticStyleValue(value: unknown): boolean {
  if (typeof value === 'string') {
    return true
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }
  for (const key in value as Record<string, unknown>) {
    const propValue = (value as Record<string, unknown>)[key]
    if (!isSafeStylePropertyName(key) || !isSafeStylePropertyValue(propValue)) {
      return false
    }
  }
  return true
}

function isSafeStylePropertyName(key: string): boolean {
  return !!key && !/[;:]/.test(key)
}

function isSafeStylePropertyValue(value: unknown): boolean {
  return (
    typeof value === 'number' ||
    (typeof value === 'string' && !value.includes(';'))
  )
}

function hasBoundValue(values: SimpleExpressionNode[]): boolean {
  return values.some(value => !value.isStatic && value.content !== "''")
}

function foldClassValues(values: SimpleExpressionNode[]): string | undefined {
  let templateValue = ''
  let changed = false

  for (const value of values) {
    const evaluated = evaluateConstantExpression(value)
    if (evaluated) {
      const normalized = normalizeClass(evaluated.value)
      if (normalized) {
        templateValue = appendClass(templateValue, normalized)
      } else {
        changed = true
      }
      continue
    }

    return
  }

  return changed || templateValue ? templateValue : undefined
}

function appendClass(base: string, value: string): string {
  return base ? (value ? `${base} ${value}` : base) : value
}

function getObjectPropertyName(prop: ObjectProperty): string | undefined {
  const key = prop.key
  if (key.type === 'Identifier') {
    return key.name
  } else if (key.type === 'StringLiteral') {
    return key.value
  } else if (key.type === 'NumericLiteral') {
    return String(key.value)
  }
}

function evaluateConstantExpression(
  node: SimpleExpressionNode,
): ConstantValue | undefined {
  if (node.isStatic) {
    return { value: node.content }
  }

  const ast = node.ast
  if (ast === null) {
    if (node.content === 'true') {
      return { value: true }
    } else if (node.content === 'false') {
      return { value: false }
    } else if (node.content === 'null') {
      return { value: null }
    } else if (node.content === 'undefined') {
      return { value: undefined }
    }
  }
  if (!ast) return
  return evaluateConstantAst(ast as Expression)
}

function evaluateConstantAst(node: Expression): ConstantValue | undefined {
  switch (node.type) {
    case 'StringLiteral':
      return { value: node.value }
    case 'NumericLiteral':
      return { value: node.value }
    case 'BooleanLiteral':
      return { value: node.value }
    case 'NullLiteral':
      return { value: null }
    case 'Identifier':
      return node.name === 'undefined' ? { value: undefined } : undefined
    case 'UnaryExpression':
      if (node.operator === 'void') {
        return { value: undefined }
      } else if (node.operator === '-') {
        const value = evaluateConstantAst(node.argument)
        return value && typeof value.value === 'number'
          ? { value: -value.value }
          : undefined
      }
      return
    case 'TemplateLiteral':
      return evaluateTemplateLiteral(node)
    case 'ObjectExpression':
      return evaluateObjectExpression(node)
  }
}

function evaluateTemplateLiteral(node: Expression): ConstantValue | undefined {
  if (node.type !== 'TemplateLiteral') return

  let value = ''
  for (const [index, quasi] of node.quasis.entries()) {
    value += quasi.value.cooked || ''
    const expression = node.expressions[index]
    if (expression) {
      const evaluated = evaluateConstantAst(expression as Expression)
      if (!evaluated) return
      value += evaluated.value
    }
  }
  return { value }
}

function evaluateObjectExpression(
  node: ObjectExpression,
): ConstantValue | undefined {
  const value: Record<string, unknown> = {}
  for (const prop of node.properties) {
    if (prop.type !== 'ObjectProperty' || prop.computed) {
      return
    }
    const key = getObjectPropertyName(prop)
    if (key == null) return
    const evaluated = evaluateConstantAst(prop.value as Expression)
    if (!evaluated) return
    value[key] = evaluated.value
  }
  return { value }
}

function resolveStaticKey(
  node: ElementNode,
  context: TransformContext<ElementNode>,
  isComponent: boolean,
): SimpleExpressionNode | undefined {
  // a key is only read on block roots (Transition, TransitionGroup and
  // KeepAlive resolve their child from a block)
  if (context.parent!.node !== context.block.node) return
  const keyProp = findProp(node, 'key', false, true)
  if (!keyProp) return

  if (keyProp.type === NodeTypes.ATTRIBUTE) {
    return keyProp.value
      ? createSimpleExpression(keyProp.value.content, true, keyProp.value.loc)
      : EMPTY_EXPRESSION
  }

  const value = keyProp.exp || normalizeBindShorthand(keyProp.arg!, context)
  if (isStaticExpression(value, context.options.bindingMetadata)) {
    return resolveExpression(value, isComponent)
  }
}

function createSetBlockKey(
  element: number,
  value: SimpleExpressionNode,
): SetBlockKeyIRNode {
  return {
    type: IRNodeTypes.SET_BLOCK_KEY,
    element,
    value,
  }
}

export type PropsResult =
  | [dynamic: true, props: IRProps[], expressions: SimpleExpressionNode[]]
  | [dynamic: false, props: IRPropsStatic]

export function buildProps(
  node: ElementNode,
  context: TransformContext<ElementNode>,
  isComponent: boolean,
  isDynamicComponent?: boolean,
  getEffectOrder?: () => number,
): PropsResult {
  const props = node.props as (VaporDirectiveNode | AttributeNode)[]
  // Slot props expose values to user code, so retain the object boundaries
  // that determine whether class/style are normalized or merged.
  const isSlot = node.tagType === ElementTypes.SLOT
  if (props.length === 0) return [false, []]

  const dynamicArgs: IRProps[] = []
  const dynamicExpr: SimpleExpressionNode[] = []
  let results: DirectiveTransformResult[] = []
  // Keep merged listeners after v-model without delaying DOM props such as
  // input type. Unknown v-bind keys still need one combined props payload.
  const deferListeners =
    !isComponent &&
    !!findDir(node, 'model') &&
    props.some(
      prop =>
        prop.type === NodeTypes.DIRECTIVE && prop.name === 'on' && !prop.arg,
    ) &&
    mergesListeners(node, context) &&
    props.every(prop => {
      if (prop.type !== NodeTypes.DIRECTIVE || prop.name !== 'bind') return true
      if (prop.arg) {
        return (
          prop.arg.type === NodeTypes.SIMPLE_EXPRESSION && prop.arg.isStatic
        )
      }
      if (!prop.exp) return false
      return !!resolveNativeObjectLiteralBindProps(
        prop.exp,
        context,
        props,
        prop,
      )
    })
  let listenerResults: DirectiveTransformResult[] = []

  function pushMergeArg(listeners = false) {
    const props = listeners ? listenerResults : results
    if (props.length) {
      dynamicArgs.push(dedupeProperties(props))
      if (listeners) {
        listenerResults = []
      } else {
        results = []
      }
    }
  }

  function pushStaticObjectLiteralProps(props: IRPropsStatic) {
    if (dynamicArgs.length) {
      pushMergeArg()
      dynamicArgs.push(props)
    } else {
      results.push(...props.map(toDirectiveResult))
    }
  }

  for (const prop of props) {
    if (prop.type === NodeTypes.DIRECTIVE && !prop.arg) {
      if (prop.name === 'bind') {
        // v-bind="obj"
        if (prop.exp) {
          const objectLiteralProps = isSlot
            ? undefined
            : isComponent
              ? resolveComponentObjectLiteralBindProps(
                  prop.exp,
                  context,
                  props,
                  prop,
                )
              : resolveNativeObjectLiteralBindProps(
                  prop.exp,
                  context,
                  props,
                  prop,
                )
          if (objectLiteralProps) {
            if (isComponent) {
              pushStaticObjectLiteralProps(objectLiteralProps)
            } else {
              dynamicExpr.push(prop.exp)
              for (const boundProp of objectLiteralProps) {
                const result = toDirectiveResult(boundProp)
                if (deferListeners && isNativeOn(boundProp.key.content)) {
                  listenerResults.push(result)
                } else {
                  results.push(result)
                }
              }
            }
          } else {
            dynamicExpr.push(prop.exp)
            pushMergeArg()
            dynamicArgs.push({
              kind: IRDynamicPropsKind.EXPRESSION,
              value: prop.exp,
            })
          }
        } else {
          context.options.onError(
            createCompilerError(ErrorCodes.X_V_BIND_NO_EXPRESSION, prop.loc),
          )
        }
        continue
      } else if (prop.name === 'on') {
        // v-on="obj"
        if (prop.exp) {
          const objectLiteralProps =
            isComponent && !isSlot
              ? resolveComponentObjectLiteralOnProps(
                  prop.exp,
                  context,
                  props,
                  prop,
                )
              : undefined
          if (objectLiteralProps) {
            pushStaticObjectLiteralProps(objectLiteralProps)
          } else if (isComponent || mergesListeners(node, context)) {
            dynamicExpr.push(prop.exp)
            pushMergeArg(deferListeners)
            dynamicArgs.push({
              kind: IRDynamicPropsKind.EXPRESSION,
              value: prop.exp,
              handler: true,
            })
          } else {
            context.registerEffect(
              [prop.exp],
              {
                type: IRNodeTypes.SET_DYNAMIC_EVENTS,
                element: context.reference(),
                event: prop.exp,
              },
              getEffectOrder,
            )
          }
        } else {
          context.options.onError(
            createCompilerError(ErrorCodes.X_V_ON_NO_EXPRESSION, prop.loc),
          )
        }
        continue
      }
    }

    // exclude `is` on <component>, and is="vue:xxx" on other tags
    if (
      prop.type === NodeTypes.ATTRIBUTE
        ? prop.name === 'is' && (isDynamicComponent || isVueIsValue(prop))
        : isDynamicComponent &&
          prop.name === 'bind' &&
          isStaticArgOf(prop.arg, 'is')
    ) {
      continue
    }

    const result = transformProp(prop, node, context)
    if (result) {
      if (
        deferListeners &&
        !result.handler &&
        (result.modifier ||
          (!isOn(result.key.content) && !isNativeOn(result.key.content)))
      ) {
        results.push(result)
        continue
      }
      dynamicExpr.push(result.key)
      // a handler body runs on its event, not on render
      if (!result.handler) dynamicExpr.push(result.value)
      if (deferListeners) {
        listenerResults.push(result)
      } else if (isSlot && result.handler && !result.key.isStatic) {
        pushMergeArg()
        dynamicArgs.push([resolveDirectiveResult(result)])
      } else if (isComponent && !isSlot && !result.key.isStatic) {
        // v-bind:[name]="value" or v-on:[name]="value"
        pushMergeArg()
        dynamicArgs.push(
          extend(resolveDirectiveResult(result), {
            kind: IRDynamicPropsKind.ATTRIBUTE,
          }) as IRPropsDynamicAttribute,
        )
      } else {
        // other static props
        results.push(result)
      }
    }
  }

  if (deferListeners) {
    pushMergeArg(true)
    context.registerEffect(
      dynamicExpr,
      {
        type: IRNodeTypes.SET_DYNAMIC_PROPS,
        element: context.reference(),
        props: dynamicArgs,
        isSVG: node.ns === Namespaces.SVG,
        listeners: true,
      },
      getEffectOrder,
    )
    return [false, dedupeProperties(results)]
  }

  // has dynamic key or v-bind="{}"
  if (dynamicArgs.length || results.some(({ key }) => !key.isStatic)) {
    // take rest of props as dynamic props
    pushMergeArg()
    return [true, dynamicArgs, dynamicExpr]
  }

  const irProps = dedupeProperties(results)
  return [false, irProps]
}

// The keys of an object literal that can be expanded into static props, in
// property order; undefined when any property rules the expansion out. The
// values are only materialized (`materializeObjectLiteralProps`) once the
// keys have also passed the conflict check against the other props.
function resolveObjectLiteralKeys(
  exp: SimpleExpressionNode,
  keyTransform?: (key: string) => string,
  isValidKey?: (key: string) => boolean,
): string[] | undefined {
  const ast = exp.ast
  if (!ast || ast.type !== 'ObjectExpression') return

  const keys: string[] = []
  const knownKeys = new Set<string>()
  for (const property of ast.properties) {
    if (property.type !== 'ObjectProperty' || property.computed) {
      return
    }

    let key = getObjectPropertyName(property)
    if (key == null || key === '__proto__') return
    if (isValidKey && !isValidKey(key)) return
    if (keyTransform) key = keyTransform(key)
    if (knownKeys.has(key)) return
    knownKeys.add(key)
    keys.push(key)
  }
  return keys
}

function materializeObjectLiteralProps(
  exp: SimpleExpressionNode,
  keys: string[],
  context: TransformContext<ElementNode>,
): IRPropsStatic {
  // checked by resolveObjectLiteralKeys
  const properties = (exp.ast as ObjectExpression)
    .properties as ObjectProperty[]
  return keys.map((key, i) => ({
    key: createSimpleExpression(key, true),
    values: [
      resolveExpression(
        createObjectBindSubExpression(
          exp,
          properties[i].value as Expression,
          context,
        ),
        true,
      ),
    ],
  }))
}

function resolveComponentObjectLiteralBindProps(
  exp: SimpleExpressionNode,
  context: TransformContext<ElementNode>,
  nodeProps: (VaporDirectiveNode | AttributeNode)[],
  currentProp: VaporDirectiveNode,
): IRPropsStatic | undefined {
  const keys = resolveObjectLiteralKeys(
    exp,
    undefined,
    isSafeObjectLiteralBindKey,
  )
  if (
    !keys ||
    hasComponentObjectLiteralBindConflict(nodeProps, currentProp, keys)
  ) {
    return
  }
  return materializeObjectLiteralProps(exp, keys, context)
}

const listenerMerge = new WeakMap<ElementNode, boolean>()

export function mergesListeners(
  node: ElementNode,
  context: TransformContext<ElementNode>,
): boolean {
  let merges = listenerMerge.get(node)
  if (merges === undefined) {
    listenerMerge.set(node, (merges = resolveListenerMerge(node, context)))
  }
  return merges
}

// like vdom, an element merges its listeners at runtime in template order
// once their keys can collide: a v-bind spread that is not expanded into
// static props or carries a dynamic key may hold any `on*` key, and a v-on
// object may hold the key of a static listener (`@evt` or `:onXxx`).
// Native on* bindings also share the dynamic prop cache with v-on objects.
function resolveListenerMerge(
  node: ElementNode,
  context: TransformContext<ElementNode>,
): boolean {
  const props = node.props as (VaporDirectiveNode | AttributeNode)[]
  let hasVOnObject = false
  let hasStaticListener = false
  for (const p of props) {
    if (p.type !== NodeTypes.DIRECTIVE) continue
    const arg = p.arg && resolveExpression(p.arg)
    if (p.name === 'bind') {
      if (!arg) {
        if (p.exp) {
          const bindProps = resolveNativeObjectLiteralBindProps(
            p.exp,
            context,
            props,
            p,
          )
          if (!bindProps) return true
          if (bindProps.some(({ key }) => isNativeOn(key.content))) {
            hasStaticListener = true
          }
        }
      } else if (!arg.isStatic) {
        return true
      } else if (
        (isOn(arg.content) || isNativeOn(arg.content)) &&
        !isModelListener(arg.content) &&
        !p.modifiers.some(m => m.content === 'prop' || m.content === 'attr')
      ) {
        hasStaticListener = true
      }
    } else if (p.name === 'on') {
      if (!arg) {
        hasVOnObject = true
      } else if (
        arg.isStatic &&
        !p.modifiers.some(m => m.content === 'delegate')
      ) {
        hasStaticListener = true
      }
    }
  }
  return hasVOnObject && hasStaticListener
}

// `buildProps` and the listener merge check both ask for the same v-bind;
// `null` records an object that stays a dynamic source
const nativeObjectLiteralBindProps = new WeakMap<
  VaporDirectiveNode,
  IRPropsStatic | null
>()

function resolveNativeObjectLiteralBindProps(
  exp: SimpleExpressionNode,
  context: TransformContext<ElementNode>,
  nodeProps: (VaporDirectiveNode | AttributeNode)[],
  currentProp: VaporDirectiveNode,
): IRPropsStatic | undefined {
  let props = nativeObjectLiteralBindProps.get(currentProp)
  if (props === undefined) {
    const keys = resolveObjectLiteralKeys(
      exp,
      undefined,
      isSafeNativeObjectLiteralBindKey,
    )
    props =
      keys && !hasNativeObjectLiteralBindConflict(nodeProps, currentProp, keys)
        ? materializeObjectLiteralProps(exp, keys, context)
        : null
    nativeObjectLiteralBindProps.set(currentProp, props)
  }
  return props || undefined
}

function resolveComponentObjectLiteralOnProps(
  exp: SimpleExpressionNode,
  context: TransformContext<ElementNode>,
  nodeProps: (VaporDirectiveNode | AttributeNode)[],
  currentProp: VaporDirectiveNode,
): IRPropsStatic | undefined {
  const keys = resolveObjectLiteralKeys(exp, toHandlerKey)
  if (
    !keys ||
    hasComponentObjectLiteralBindConflict(nodeProps, currentProp, keys)
  ) {
    return
  }
  return materializeObjectLiteralProps(exp, keys, context)
}

function isSafeNativeObjectLiteralBindKey(key: string): boolean {
  return (
    key !== '' &&
    !UNSAFE_ATTR_NAME_RE.test(key) &&
    isSafeObjectLiteralBindKey(key) &&
    !isOn(key) &&
    key.charCodeAt(0) !== 46 /* . */ &&
    key.charCodeAt(0) !== 94 /* ^ */
  )
}

function isSafeObjectLiteralBindKey(key: string): boolean {
  return !isReservedProp(key)
}

function hasComponentObjectLiteralBindConflict(
  props: (VaporDirectiveNode | AttributeNode)[],
  currentProp: VaporDirectiveNode,
  objectLiteralKeys: string[],
): boolean {
  const keys = createComponentConflictKeySet(objectLiteralKeys)
  for (const prop of props) {
    if (prop === currentProp) continue

    let key: string | undefined
    if (prop.type === NodeTypes.ATTRIBUTE) {
      key = prop.name
    } else if (prop.name === 'bind') {
      if (!prop.arg) {
        const bindKeys = getObjectLiteralKeys(prop.exp)
        if (bindKeys && hasComponentKeyOverlap(keys, bindKeys)) return true
        continue
      }
      key = getStaticBindKey(prop)
    } else if (prop.name === 'on') {
      key = getStaticHandlerKey(prop)
    } else if (prop.name === 'model') {
      if (hasComponentModelKey(keys, prop)) {
        return true
      }
    }

    if (key && hasComponentKey(keys, key)) {
      return true
    }
  }
  return false
}

function hasComponentModelKey(
  keys: Set<string>,
  prop: VaporDirectiveNode,
): boolean {
  const { arg } = prop
  if (arg && (arg.type !== NodeTypes.SIMPLE_EXPRESSION || !arg.isStatic)) {
    return true
  }

  const key = arg ? arg.content : 'modelValue'
  return (
    hasComponentKey(keys, key) ||
    hasComponentKey(keys, `onUpdate:${camelize(key)}`) ||
    (prop.modifiers.length > 0 &&
      hasComponentKey(keys, getModifierPropName(key)))
  )
}

function hasNativeObjectLiteralBindConflict(
  props: (VaporDirectiveNode | AttributeNode)[],
  currentProp: VaporDirectiveNode,
  objectLiteralKeys: string[],
): boolean {
  const keys = new Set(objectLiteralKeys)
  for (const prop of props) {
    if (prop === currentProp) continue

    let key: string | undefined
    if (prop.type === NodeTypes.ATTRIBUTE) {
      key = prop.name
    } else if (prop.name === 'bind') {
      if (!prop.arg) return true
      key = getStaticBindKey(prop)
      if (!key) return true
    }

    if (key && keys.has(key)) {
      return true
    }
  }
  return false
}

function getStaticBindKey(prop: VaporDirectiveNode): string | undefined {
  const { arg } = prop
  if (!arg || arg.type !== NodeTypes.SIMPLE_EXPRESSION || !arg.isStatic) return

  let key = arg.content
  if (isReservedProp(key)) return
  if (prop.modifiers.some(modifier => modifier.content === 'camel')) {
    key = camelize(key)
  }
  return key
}

function getStaticHandlerKey(prop: VaporDirectiveNode): string | undefined {
  const { arg } = prop
  if (!arg || arg.type !== NodeTypes.SIMPLE_EXPRESSION || !arg.isStatic) return

  let key = arg.content
  if (key.startsWith('vue:')) {
    key = `vnode-${key.slice(4)}`
  }

  const { nonKeyModifiers, eventOptionModifiers } = resolveModifiers(
    `on${key}`,
    prop.modifiers,
    null,
    prop.loc,
  )
  if (key.toLowerCase() === 'click') {
    if (nonKeyModifiers.includes('middle')) {
      key = 'mouseup'
    }
    if (nonKeyModifiers.includes('right')) {
      key = 'contextmenu'
    }
  }

  key = toHandlerKey(camelize(key))
  const optionPostfix = eventOptionModifiers.map(capitalize).join('')
  if (optionPostfix) key += optionPostfix
  return key
}

function getObjectLiteralKeys(
  exp: SimpleExpressionNode | undefined,
): Set<string> | undefined {
  const ast = exp && exp.ast
  if (!ast || ast.type !== 'ObjectExpression') return

  const keys = new Set<string>()
  for (const property of ast.properties) {
    if (property.type !== 'ObjectProperty' || property.computed) {
      return
    }
    const key = getObjectPropertyName(property)
    if (key == null) return
    keys.add(key)
  }
  return keys
}

function createComponentConflictKeySet(keys: string[]): Set<string> {
  const normalized = new Set<string>()
  for (const key of keys) {
    normalized.add(key)
    normalized.add(camelize(key))
  }
  return normalized
}

function hasComponentKey(keys: Set<string>, key: string): boolean {
  return keys.has(key) || keys.has(camelize(key))
}

function hasComponentKeyOverlap(
  left: Set<string>,
  right: Set<string>,
): boolean {
  for (const key of right) {
    if (hasComponentKey(left, key)) return true
  }
  return false
}

function createObjectBindSubExpression(
  source: SimpleExpressionNode,
  node: Expression,
  context: TransformContext<ElementNode>,
): SimpleExpressionNode {
  const start = node.start == null ? 0 : node.start - 1
  const end = node.end == null ? source.content.length : node.end - 1
  const content = source.content.slice(start, end)
  const expression = createSimpleExpression(content, false, {
    start: advancePositionWithClone(source.loc.start, source.content, start),
    end: advancePositionWithClone(source.loc.start, source.content, end),
    source: content,
  })
  expression.ast = isSimpleIdentifier(content)
    ? null
    : parseExpression(
        `(${content})`,
        getParserOptions(context.options.expressionPlugins),
      )
  return expression
}

// Components receive a static style as an object, like the vdom compiler's
// transformStyle: style="color: red" -> :style='{ "color": "red" }'
function createStaticStyleExpression(
  value: TextNode,
  context: TransformContext<ElementNode>,
): SimpleExpressionNode {
  const content = JSON.stringify(parseStringStyle(value.content))
  const expression = createSimpleExpression(content, false, value.loc)
  expression.ast = parseExpression(
    `(${content})`,
    getParserOptions(context.options.expressionPlugins),
  )
  return expression
}

function transformProp(
  prop: VaporDirectiveNode | AttributeNode,
  node: ElementNode,
  context: TransformContext<ElementNode>,
): DirectiveTransformResult | void {
  let { name } = prop

  if (prop.type === NodeTypes.ATTRIBUTE) {
    if (
      isReservedProp(name) &&
      // same as vdom: the key of a `<slot>` is also a slot prop
      !(name === 'key' && node.tagType === ElementTypes.SLOT)
    )
      return
    return {
      key: createSimpleExpression(prop.name, true, prop.nameLoc),
      value: prop.value
        ? name === 'style' && node.tagType === ElementTypes.COMPONENT
          ? createStaticStyleExpression(prop.value, context)
          : createSimpleExpression(prop.value.content, true, prop.value.loc)
        : EMPTY_EXPRESSION,
    }
  }

  const directiveTransform = context.options.directiveTransforms[name]
  if (directiveTransform) {
    return directiveTransform(prop, node, context)
  }

  if (!isBuiltInDirective(name)) {
    if (node.tagType === ElementTypes.SLOT) {
      context.options.onError(
        createCompilerError(
          ErrorCodes.X_V_SLOT_UNEXPECTED_DIRECTIVE_ON_SLOT_OUTLET,
          prop.loc,
        ),
      )
      return
    }
    const fromSetup = resolveSetupReference(`v-${name}`, context)
    if (fromSetup) {
      name = fromSetup
    } else {
      context.directive.add(name)
    }

    context.registerOperation({
      type: IRNodeTypes.DIRECTIVE,
      element: context.reference(),
      dir: prop,
      name,
      asset: !fromSetup,
      once: context.inVOnce,
    })
  }
}

// Dedupe props in an object literal.
// Literal duplicated attributes would have been warned during the parse phase,
// however, it's possible to encounter duplicated `onXXX` handlers with different
// modifiers. We also need to merge static and dynamic class / style attributes.
function dedupeProperties(results: DirectiveTransformResult[]): IRProp[] {
  const knownProps: Map<string, IRProp> = new Map()
  const deduped: IRProp[] = []

  for (const result of results) {
    const prop = resolveDirectiveResult(result)
    // dynamic keys are always allowed
    if (!prop.key.isStatic) {
      deduped.push(prop)
      continue
    }
    const name = prop.key.content
    const existing = knownProps.get(name)
    // prop names and event handler names can be the same but serve different purposes
    // e.g. `:appear="true"` is a prop while `@appear="handler"` is an event handler
    if (existing && existing.handler === prop.handler) {
      if (prop.handler) {
        // keep modifiers associated with each handler; codegen merges matching keys
        deduped.push(prop)
      } else if (name === 'style' || name === 'class') {
        mergePropValues(existing, prop)
      }
      // unexpected duplicate, should have emitted error during parse
    } else {
      knownProps.set(name, prop)
      deduped.push(prop)
    }
  }
  return deduped
}

function resolveDirectiveResult(prop: DirectiveTransformResult): IRProp {
  return extend({}, prop, {
    value: undefined,
    values: [prop.value],
  })
}

function toDirectiveResult(prop: IRProp): DirectiveTransformResult {
  return extend({}, prop, {
    values: undefined,
    value: prop.values[0],
  })
}

function mergePropValues(existing: IRProp, incoming: IRProp) {
  const newValues = incoming.values
  existing.values.push(...newValues)
}

export function shouldUseCreateElement(
  node: ElementNode,
  context: TransformContext<ElementNode>,
): boolean {
  return (
    context.options.isCustomElement(node.tag) ||
    (node.tagType === ElementTypes.ELEMENT &&
      (node.tag === 'template' ||
        // an html element the parser would move out of foreign content is
        // created in the foreign namespace it was written in, like vdom does
        (node.ns !== Namespaces.HTML && isForeignBreakoutTag(node.tag))))
  )
}
