import {
  type Namespace,
  Namespaces,
  VaporDynamicComponentFlags,
  VaporSingleRoot,
  camelize,
  extend,
  getModifierPropName,
  isArray,
  isOn,
} from '@vue/shared'
import type { CodegenContext } from '../generate'
import {
  type CreateComponentIRNode,
  IRDynamicPropsKind,
  type IRProp,
  type IRProps,
  type IRPropsStatic,
  type IRSlotDynamic,
  type IRSlotDynamicBasic,
  type IRSlotDynamicConditional,
  type IRSlotDynamicLoop,
  IRSlotType,
  type IRSlots,
  type IRSlotsStatic,
  type SlotBlockIRNode,
} from '../ir'
import {
  type CodeFragment,
  DELIMITERS_ARRAY_NEWLINE,
  DELIMITERS_OBJECT,
  DELIMITERS_OBJECT_NEWLINE,
  INDENT_END,
  INDENT_START,
  NEWLINE,
  genCall,
  genDeclaration,
  genFlags,
  genMulti,
} from './utils'
import { genExpression } from './expression'
import {
  createHandlerGroups,
  genPropKey,
  genPropValue,
  getStaticPropKeyName,
  isListenerProp,
} from './prop'
import {
  BindingTypes,
  type SimpleExpressionNode,
  type SourceLocation,
  createSimpleExpression,
  isMemberExpression,
  isSimpleIdentifier,
  toValidAssetId,
} from '@vue/compiler-dom'
import { genEventHandler, getUniqueHandlerName } from './event'
import { genBlock, markSlotRootOperations } from './block'
import {
  type DestructureMap,
  type DestructureMapValue,
  buildDestructureIdMap,
  genAliasParams,
  parseValueDestructure,
} from './for'
import { genModelHandler } from './vModel'
import { genDirectiveModifiers } from './modifier'
import { isBuiltInComponent } from '../utils'
import type { Expression } from '@babel/types'

function genStaticModifierPropKey(name: string): CodeFragment[] {
  const key = getModifierPropName(name)
  return [isSimpleIdentifier(key) ? key : JSON.stringify(key)]
}

export function genCreateComponent(
  operation: CreateComponentIRNode,
  context: CodegenContext,
  loc?: SourceLocation,
): CodeFragment[] {
  const { helper } = context
  const singleUseAssetComponentNames = context.singleUseAssetComponentNames
  const useAssetComponentHelper =
    operation.asset &&
    !operation.dynamic &&
    context.block === context.ir.block &&
    !!singleUseAssetComponentNames &&
    singleUseAssetComponentNames.has(operation.tag)
  const maybeSelfReference =
    useAssetComponentHelper && operation.tag.endsWith('__self')

  const { root, props, slots, once, slotRoot } = operation
  let isBuiltIn = false
  const tag = genTag()
  const isRuntimeDynamicComponent = !!(
    operation.dynamic && !operation.dynamic.isStatic
  )
  const dynamicComponentFlags = isRuntimeDynamicComponent
    ? genDynamicComponentFlags(root, once, slotRoot, operation.ns)
    : false
  // helpers that may fall back to a plain element take the namespace
  const nsArg =
    !isRuntimeDynamicComponent &&
    (operation.useCreateElement || operation.asset || !!operation.dynamic) &&
    operation.ns
      ? String(operation.ns)
      : false
  const slotDeclarations: string[] = []
  const rawSlots = genRawSlots(slots, context, slotDeclarations, !isBuiltIn)
  const hoistedHandlers: CodeFragment[] = []
  let rawProps = genRawProps(props, context, hoistedHandlers)
  // the hint rides on the props: a group with none of its own gets no hint
  if (operation.wrapperNs && rawProps) {
    const [ns, wrapperTag] = operation.wrapperNs
    rawProps = genCall(
      helper('setTagNs'),
      rawProps,
      String(ns),
      wrapperTag !== undefined && JSON.stringify(wrapperTag),
    )
  }

  return [
    NEWLINE,
    hoistedHandlers,
    slotDeclarations.length
      ? genMulti(['let ', NEWLINE, ', '], ...slotDeclarations)
      : [],
    genDeclaration(
      operation.id,
      loc,
      isRuntimeDynamicComponent
        ? helper('createDynamicComponent')
        : operation.useCreateElement
          ? helper(
              operation.customElement
                ? 'createCustomElement'
                : 'createPlainElement',
            )
          : useAssetComponentHelper
            ? helper('createAssetComponent')
            : operation.asset
              ? helper('createComponentWithFallback')
              : helper('createComponent'),
      tag,
      rawProps,
      rawSlots,
      isRuntimeDynamicComponent
        ? dynamicComponentFlags
        : root &&
            (root === true
              ? 'true'
              : genFlags(root, [
                  root === VaporSingleRoot.SLOT ? 'SLOT' : 'WITH_COMMENTS',
                ])),
      isRuntimeDynamicComponent
        ? operation.key && [
            '() => (',
            genExpression(operation.key, context),
            ')',
          ]
        : once && 'true',
      useAssetComponentHelper ? maybeSelfReference && 'true' : nsArg,
      useAssetComponentHelper && nsArg,
    ),
  ]

  function genTag() {
    if (operation.useCreateElement) {
      return JSON.stringify(operation.tag)
    } else if (operation.dynamic) {
      if (operation.dynamic.isStatic) {
        return genCall(
          helper('resolveOwnerComponent'),
          genExpression(operation.dynamic, context),
        )
      } else {
        return ['() => (', genExpression(operation.dynamic, context), ')']
      }
    } else if (useAssetComponentHelper) {
      const name = maybeSelfReference
        ? operation.tag.slice(0, -6)
        : operation.tag
      return JSON.stringify(name)
    } else if (operation.asset) {
      return toValidAssetId(operation.tag, 'component')
    } else {
      const { tag } = operation
      const builtInTag = isBuiltInComponent(tag)
      if (builtInTag) {
        isBuiltIn = true
        // A slot fallback can inherit a Transition's props even without the
        // root flag. An insertion parent cuts off that fallthrough.
        if (!context.inSlotBlock || operation.parent != null) {
          if (
            builtInTag === 'VaporTransition' &&
            isDefaultTransition(root, props)
          ) {
            return helper('VaporDefaultTransition')
          }
          if (
            builtInTag === 'VaporTransitionGroup' &&
            isStaticTransitionGroup(root, props, slots)
          ) {
            return helper('VaporStaticTransitionGroup')
          }
          if (
            builtInTag === 'VaporKeepAlive' &&
            isSimpleKeepAlive(root, props)
          ) {
            return helper('VaporSimpleKeepAlive')
          }
          if (
            builtInTag === 'VaporTeleport' &&
            isStaticTeleport(root, props, context)
          ) {
            return helper('VaporStaticTeleport')
          }
        }
        // @ts-expect-error
        return helper(builtInTag)
      }
      const dotIndex = tag.indexOf('.')
      if (dotIndex > 0) {
        // <Foo.Bar>: Foo is a setup binding, never a v-for alias
        const ns = tag.slice(0, dotIndex)
        const { identifiers } = context
        const scoped = identifiers[ns]
        identifiers[ns] = []
        const nsExp = genExpression(
          extend(createSimpleExpression(ns, false), { ast: null }),
          context,
        )
        identifiers[ns] = scoped
        return [nsExp, tag.slice(dotIndex)]
      }
      return genExpression(
        extend(createSimpleExpression(tag, false), { ast: null }),
        context,
      )
    }
  }
}

function isDefaultTransition(
  root: boolean | VaporSingleRoot,
  props: IRProps[],
): boolean {
  if (root) return false
  for (let i = 0; i < props.length; i++) {
    const p = props[i]
    if (!isArray(p)) return false
    for (let j = 0; j < p.length; j++) {
      const prop = p[j]
      if (
        !prop.handler &&
        prop.key.content === 'mode' &&
        (prop.values.length !== 1 ||
          !prop.values[0].isStatic ||
          (prop.values[0].content !== '' &&
            prop.values[0].content !== 'default'))
      ) {
        return false
      }
    }
  }
  return true
}

function isSimpleKeepAlive(
  root: boolean | VaporSingleRoot,
  props: IRProps[],
): boolean {
  if (root) return false
  for (let i = 0; i < props.length; i++) {
    const p = props[i]
    if (!isArray(p)) return false
    for (let j = 0; j < p.length; j++) {
      const prop = p[j]
      if (
        !prop.handler &&
        (prop.key.content === 'include' || prop.key.content === 'exclude')
      ) {
        return false
      }
    }
  }
  return true
}

function isStaticTeleport(
  root: boolean | VaporSingleRoot,
  props: IRProps[],
  context: CodegenContext,
): boolean {
  if (root || props.length > 1) return false
  const p = props[0]
  if (!p) return true
  if (!isArray(p)) return false
  for (let i = 0; i < p.length; i++) {
    const prop = p[i]
    if (
      isListenerProp(prop) ||
      !isDirectStaticLiteralProp(prop, context) ||
      prop.key.content === 'disabled' ||
      prop.key.content === 'defer'
    ) {
      return false
    }
  }
  return true
}

function isStaticTransitionGroup(
  root: boolean | VaporSingleRoot,
  props: IRProps[],
  slots: IRSlots[],
): boolean {
  if (root) return false
  for (let i = 0; i < slots.length; i++) {
    if (slots[i].slotType !== IRSlotType.STATIC) return false
  }
  for (let i = 0; i < props.length; i++) {
    const p = props[i]
    if (!isArray(p)) return false
    for (let j = 0; j < p.length; j++) {
      const prop = p[j]
      if (
        prop.key.content === 'tag' &&
        (prop.values.length !== 1 || !prop.values[0].isStatic)
      ) {
        return false
      }
    }
  }
  return true
}

function genDynamicComponentFlags(
  root: boolean | VaporSingleRoot | undefined,
  once: boolean | undefined,
  slotRoot: boolean | undefined,
  ns: Namespace | undefined,
): string | false {
  let flags = 0
  const names: string[] = []

  if (root === true) {
    flags |= VaporDynamicComponentFlags.SINGLE_ROOT
    names.push('SINGLE_ROOT')
  } else if (root === VaporSingleRoot.WITH_COMMENTS) {
    flags |= VaporDynamicComponentFlags.SINGLE_ROOT_WITH_COMMENTS
    names.push('SINGLE_ROOT_WITH_COMMENTS')
  } else if (root) {
    flags |= VaporDynamicComponentFlags.SLOT_SINGLE_ROOT
    names.push('SLOT_SINGLE_ROOT')
  }
  if (once) {
    flags |= VaporDynamicComponentFlags.ONCE
    names.push('ONCE')
  }
  if (slotRoot) {
    flags |= VaporDynamicComponentFlags.SLOT_ROOT
    names.push('SLOT_ROOT')
  }
  if (ns === Namespaces.SVG) {
    flags |= VaporDynamicComponentFlags.NS_SVG
    names.push('NS_SVG')
  } else if (ns === Namespaces.MATH_ML) {
    flags |= VaporDynamicComponentFlags.NS_MATHML
    names.push('NS_MATHML')
  }

  if (!flags) {
    return false
  }

  return genFlags(flags, names)
}

function isStaticListener(prop: IRProp, context: CodegenContext): boolean {
  const value = prop.values[0]
  if (
    prop.handler
      ? !isMemberExpression(value, context.options)
      : isDirectConstantValue(value, context) || isFunctionExpr(value)
  ) {
    return true
  }
  return (
    value.ast === null &&
    !context.identifiers[value.content]?.length &&
    context.options.bindingMetadata[value.content] === BindingTypes.SETUP_CONST
  )
}

function isFunctionExpr(value: SimpleExpressionNode): boolean {
  return (
    !!value.ast &&
    (value.ast.type === 'ArrowFunctionExpression' ||
      value.ast.type === 'FunctionExpression')
  )
}

export function genRawProps(
  props: IRProps[],
  context: CodegenContext,
  hoistedHandlers: CodeFragment[],
): CodeFragment[] | undefined {
  if (!props.length) return
  const first = props[0]
  const hasStaticProps = isArray(first)
  const entries = hasStaticProps
    ? collectStaticProps(first, context, hoistedHandlers)
    : []
  if (!hasStaticProps || props.length > 1) {
    const sources = genDynamicProps(
      hasStaticProps ? props.slice(1) : props,
      context,
      hoistedHandlers,
    )
    entries.push(['$: ', genMulti(DELIMITERS_ARRAY_NEWLINE, ...sources)])
  }
  if (entries.length) {
    return genMulti(
      entries.length > 1 ? DELIMITERS_OBJECT_NEWLINE : DELIMITERS_OBJECT,
      ...entries,
    )
  }
}

function collectStaticProps(
  props: IRPropsStatic,
  context: CodegenContext,
  hoistedHandlers: CodeFragment[],
): CodeFragment[][] {
  const args: CodeFragment[][] = []
  // Keep every fixed key in source order. A group with a reactive listener
  // (or a model value such as v-model:onFoo) uses getters for all on* keys.
  const useGetters = props.some(prop =>
    isListenerProp(prop)
      ? !isStaticListener(prop, context)
      : prop.model && isOn(prop.key.content),
  )
  if (useGetters) {
    args.push([`[${context.helper('listenerGetters')}]: true`])
  }
  const listeners = createHandlerGroups(
    args,
    useGetters ? '() => ' : '',
    DELIMITERS_ARRAY_NEWLINE,
  )

  // A getter must return the same inline handler across input updates.
  function hoist(prefix: string, handler: CodeFragment[]): CodeFragment[] {
    const name = getUniqueHandlerName(context, prefix)
    hoistedHandlers.push(`const ${name} = `, handler, NEWLINE)
    return [name]
  }

  for (const prop of props) {
    if (isListenerProp(prop)) {
      const key = getStaticPropKeyName(prop)
      const value = prop.values[0]
      let handler: CodeFragment[]
      if (prop.handler) {
        handler = genEventHandler(context, prop.values, prop.handlerModifiers, {
          asComponentProp: true,
        })
        if (useGetters && !isMemberExpression(value, context.options)) {
          handler = hoist(`_on_${prop.key.content}`, handler)
        }
      } else {
        handler = genExpression(value, context)
        if (useGetters) {
          handler = isFunctionExpr(value)
            ? hoist(`_${key}`, handler)
            : ['(', handler, ')']
        }
      }
      listeners.add(key, genPropKey(prop, context), handler)
      continue
    }

    args.push(genProp(prop, context, true))
    if (prop.model) {
      const name = camelize(prop.key.content)
      const key = `onUpdate:${name}`
      const handler = genModelHandler(prop.values[0], context)
      listeners.add(
        key,
        [JSON.stringify(key)],
        useGetters ? hoist(`_on_update_${name}`, handler) : handler,
      )
      const { modelModifiers } = prop
      if (modelModifiers && modelModifiers.length) {
        args.push([
          genStaticModifierPropKey(prop.key.content),
          `: { ${genDirectiveModifiers(modelModifiers)} }`,
        ])
      }
    }
  }

  listeners.fill()
  return args
}

function genDynamicProps(
  props: IRProps[],
  context: CodegenContext,
  hoistedHandlers: CodeFragment[],
): CodeFragment[][] {
  const { helper } = context
  const frags: CodeFragment[][] = []
  for (const p of props) {
    let expr: CodeFragment[]
    if (isArray(p)) {
      if (p.length) {
        const entries = collectStaticProps(p, context, hoistedHandlers)
        frags.push(
          genMulti(
            entries.length > 1 ? DELIMITERS_OBJECT_NEWLINE : DELIMITERS_OBJECT,
            ...entries,
          ),
        )
      }
      continue
    } else {
      if (p.kind === IRDynamicPropsKind.ATTRIBUTE) {
        if (p.model) {
          const entries: CodeFragment[][] = [genProp(p, context)]

          // onUpdate:* handler for component v-model with dynamic argument
          const updateKey = p.key.isStatic
            ? ([
                JSON.stringify(`onUpdate:${camelize(p.key.content)}`),
              ] as CodeFragment[])
            : ([
                '["onUpdate:" + ',
                genExpression(p.key, context),
                ']',
              ] as CodeFragment[])
          entries.push([updateKey, ': ', genModelHandler(p.values[0], context)])

          // *Modifiers
          const { modelModifiers } = p
          if (modelModifiers && modelModifiers.length) {
            const modifiersKey = p.key.isStatic
              ? genStaticModifierPropKey(p.key.content)
              : ([
                  '[',
                  genExpression(p.key, context),
                  ' + "Modifiers"]',
                ] as CodeFragment[])
            const modifiersVal = genDirectiveModifiers(modelModifiers)
            entries.push([modifiersKey, `: { ${modifiersVal} }`])
          }

          expr = genMulti(DELIMITERS_OBJECT_NEWLINE, ...entries)
        } else {
          expr = genMulti(DELIMITERS_OBJECT, genProp(p, context))
        }
      } else {
        expr = genExpression(p.value, context)
        if (p.handler) expr = genCall(helper('toHandlers'), expr)
      }
    }
    frags.push(['() => (', expr, ')'])
  }
  return frags
}

function genProp(prop: IRProp, context: CodegenContext, isStatic = false) {
  let values = genPropValue(prop, context)
  if (prop.toDisplayString) {
    values = genCall(context.helper('toDisplayString'), values)
  }
  return [
    genPropKey(prop, context),
    ': ',
    prop.handler
      ? genEventHandler(context, prop.values, prop.handlerModifiers, {
          asComponentProp: true,
        })
      : isStatic && !isDirectStaticLiteralProp(prop, context)
        ? ['() => (', values, ')']
        : values,
  ]
}

/**
 * Static literal values are safe to emit directly because reading them cannot
 * touch reactive state. Listener groups handle function values separately.
 */
function isDirectStaticLiteralProp(
  prop: IRProp,
  context: CodegenContext,
): boolean {
  return (
    prop.key.isStatic &&
    prop.values.length === 1 &&
    !prop.handler &&
    !prop.model &&
    isDirectConstantValue(prop.values[0], context)
  )
}

function isDirectConstantValue(
  value: SimpleExpressionNode,
  context: CodegenContext,
): boolean {
  value = context.getExpressionReplacement(value)
  if (value.isStatic) return true

  const ast = value.ast
  if (ast === null) {
    return (
      value.content === 'true' ||
      value.content === 'false' ||
      value.content === 'null' ||
      value.content === 'undefined'
    )
  }
  if (!ast) return false
  return isDirectConstantAst(ast as Expression)
}

function isDirectConstantAst(node: Expression): boolean {
  switch (node.type) {
    case 'StringLiteral':
    case 'NumericLiteral':
    case 'BooleanLiteral':
    case 'NullLiteral':
    case 'BigIntLiteral':
      return true
    case 'Identifier':
      return node.name === 'undefined'
    case 'TemplateLiteral':
      return node.expressions.every(expression =>
        isDirectTemplateConstantAst(expression as Expression),
      )
    case 'ArrayExpression':
      return node.elements.every(
        element =>
          element === null ||
          (element.type !== 'SpreadElement' && isDirectConstantAst(element)),
      )
    case 'ObjectExpression':
      return node.properties.every(
        prop =>
          prop.type === 'ObjectProperty' &&
          !prop.computed &&
          isDirectConstantAst(prop.value as Expression),
      )
  }
  return false
}

function isDirectTemplateConstantAst(node: Expression): boolean {
  switch (node.type) {
    case 'StringLiteral':
    case 'NumericLiteral':
    case 'BooleanLiteral':
    case 'NullLiteral':
    case 'BigIntLiteral':
      return true
    case 'Identifier':
      return node.name === 'undefined'
    case 'TemplateLiteral':
      return node.expressions.every(expression =>
        isDirectTemplateConstantAst(expression as Expression),
      )
  }
  return false
}

function genRawSlots(
  slots: IRSlots[],
  context: CodegenContext,
  slotDeclarations: string[],
  emitNonStableFlag = true,
) {
  if (!slots.length) return
  // like vdom's `createSlots()`, v-if / v-for slots override unconditional
  // ones whatever the source order, so they go last (dynamic slots resolve
  // from the end)
  slots = [
    ...slots.filter(slot => !isConditionalOrLoopSlot(slot)),
    ...slots.filter(isConditionalOrLoopSlot),
  ]
  const staticSlots = slots[0]
  if (staticSlots.slotType === IRSlotType.STATIC) {
    const defaultSlot = getSingleDefaultSlot(staticSlots)
    if (defaultSlot && slots.length === 1) {
      return genSlotBlockWithProps(defaultSlot, context, emitNonStableFlag)
    }
    // single static slot
    return genStaticSlots(
      staticSlots,
      context,
      slotDeclarations,
      slots.length > 1 ? slots.slice(1) : undefined,
      new Set(),
      emitNonStableFlag,
    )
  } else {
    return genStaticSlots(
      { slotType: IRSlotType.STATIC, slots: {} },
      context,
      slotDeclarations,
      slots,
      false,
      emitNonStableFlag,
    )
  }
}

function isConditionalOrLoopSlot(slot: IRSlots): boolean {
  return (
    slot.slotType === IRSlotType.CONDITIONAL ||
    slot.slotType === IRSlotType.LOOP
  )
}

function getSingleDefaultSlot({ slots }: IRSlotsStatic) {
  const names = Object.keys(slots)
  return names.length === 1 && names[0] === 'default'
    ? slots.default
    : undefined
}

function genStaticSlots(
  { slots }: IRSlotsStatic,
  context: CodegenContext,
  slotDeclarations: string[],
  dynamicSlots?: IRSlots[],
  usedSlotTemplates: Set<number> | false = false,
  emitNonStableFlag = true,
) {
  const args = Object.keys(slots).map(name => [
    `${JSON.stringify(name)}: `,
    genSlotBlockWithProps(
      slots[name],
      context,
      emitNonStableFlag,
      usedSlotTemplates,
    ),
  ])
  if (dynamicSlots) {
    const slotsFrag = genDynamicSlots(dynamicSlots, context, slotDeclarations)
    args.push([
      `$: `,
      dynamicSlots.every(slot => slot.slotType !== IRSlotType.LOOP)
        ? genCall(context.helper('createDynamicSlots'), slotsFrag)
        : slotsFrag,
    ])
  }
  return genMulti(DELIMITERS_OBJECT_NEWLINE, ...args)
}

function genDynamicSlots(
  slots: IRSlots[],
  context: CodegenContext,
  slotDeclarations: string[],
): CodeFragment[] {
  return genMulti(
    DELIMITERS_ARRAY_NEWLINE,
    ...slots.map(slot =>
      slot.slotType === IRSlotType.STATIC
        ? genStaticSlots(slot, context, slotDeclarations)
        : slot.slotType === IRSlotType.EXPRESSION
          ? slot.slots.content
          : genDynamicSlot(
              slot,
              context,
              slotDeclarations,
              slot.slotType !== IRSlotType.LOOP,
            ),
    ),
  )
}

function genDynamicSlot(
  slot: IRSlotDynamic,
  context: CodegenContext,
  slotDeclarations: string[],
  withFunction = false,
): CodeFragment[] {
  let frag: CodeFragment[]
  switch (slot.slotType) {
    case IRSlotType.DYNAMIC:
      frag = genBasicDynamicSlot(slot, context, slotDeclarations)
      break
    case IRSlotType.LOOP:
      frag = genLoopSlot(slot, context)
      break
    case IRSlotType.CONDITIONAL:
      frag = genConditionalSlot(slot, context, slotDeclarations)
      break
  }
  if (!withFunction) return frag

  return ['() => (', frag, ')']
}

function genBasicDynamicSlot(
  slot: IRSlotDynamicBasic,
  context: CodegenContext,
  slotDeclarations: string[],
): CodeFragment[] {
  const { name, fn } = slot
  const slotName = context.getUniqueLocalName('s')
  // Cache the function lazily in the component's scope.
  slotDeclarations.push(slotName)
  return genMulti(
    DELIMITERS_OBJECT_NEWLINE,
    ['name: ', genExpression(name, context)],
    [
      `fn: ${slotName} || (${slotName} = `,
      genSlotBlockWithProps(fn, context, false, false),
      ')',
    ],
  )
}

function genLoopSlot(
  slot: IRSlotDynamicLoop,
  context: CodegenContext,
): CodeFragment[] {
  const { name, fn, loop, keyProp } = slot
  const { value, key, index, source } = loop
  const plugins = context.options.expressionPlugins
  const idToPathMap = parseValueDestructure(value, context)
  const keyToPathMap = parseValueDestructure(key, context)
  const indexToPathMap = parseValueDestructure(index, context)
  const [depth, exitScope] = context.enterScope()
  const itemVar = `_for_item${depth}`
  const idMap = buildDestructureIdMap(idToPathMap, `${itemVar}.value`, plugins)
  idMap[itemVar] = null

  const args = [itemVar]
  if (key) {
    const keyVar = `_for_key${depth}`
    args.push(keyVar)
    Object.assign(
      idMap,
      buildDestructureIdMap(keyToPathMap, `${keyVar}.value`, plugins),
    )
    idMap[keyVar] = null
  } else if (index) {
    args.push('_')
  }
  if (index) {
    const indexVar = `_for_index${depth}`
    args.push(indexVar)
    Object.assign(
      idMap,
      buildDestructureIdMap(indexToPathMap, `${indexVar}.value`, plugins),
    )
    idMap[indexVar] = null
  }

  const renderSlot = [
    genMulti(['(', ')', ', '], ...args),
    ' => ',
    context.withId(
      () => genSlotBlockWithProps(fn, context, false, false),
      idMap,
    ),
  ]
  exitScope()

  const rawIdMap: Record<string, null> = {}
  const collect = (map: DestructureMap) =>
    map.forEach((_, id) => (rawIdMap[id] = null))
  collect(idToPathMap)
  collect(keyToPathMap)
  collect(indexToPathMap)
  const rawParams = context.withId(
    () => genAliasParams(value, key, index, context),
    rawIdMap,
  )
  const getName = [
    rawParams,
    ' => (',
    context.withId(() => genExpression(name, context), rawIdMap),
    ')',
  ]
  const getKey = keyProp && [
    rawParams,
    ' => (',
    context.withId(() => genExpression(keyProp, context), rawIdMap),
    ')',
  ]

  return [
    genCall(
      context.helper('createForSlots'),
      ['() => (', genExpression(source, context), ')'],
      renderSlot,
      getName,
      getKey,
    ),
  ]
}

function genConditionalSlot(
  slot: IRSlotDynamicConditional,
  context: CodegenContext,
  slotDeclarations: string[],
): CodeFragment[] {
  const { condition, positive, negative } = slot
  return [
    genExpression(condition, context),
    INDENT_START,
    NEWLINE,
    '? ',
    genDynamicSlot(positive, context, slotDeclarations),
    NEWLINE,
    ': ',
    negative ? genDynamicSlot(negative, context, slotDeclarations) : ['void 0'],
    INDENT_END,
  ]
}

function genSlotBlockWithProps(
  oper: SlotBlockIRNode,
  context: CodegenContext,
  emitNonStableFlag = true,
  usedSlotTemplates?: Set<number> | false,
) {
  let propsName: string | undefined
  let exitScope: (() => void) | undefined
  let depth: number | undefined
  const { props } = oper
  const idToPathMap: DestructureMap = props
    ? parseValueDestructure(props, context)
    : new Map<string, DestructureMapValue | null>()

  if (props) {
    if (props.ast) {
      ;[depth, exitScope] = context.enterScope()
      propsName = `_slotProps${depth}`
    } else {
      propsName = props.content
    }
  }

  const idMap = idToPathMap.size
    ? buildDestructureIdMap(
        idToPathMap,
        propsName || '',
        context.options.expressionPlugins,
      )
    : {}

  if (propsName) {
    idMap[propsName] = null
  }

  const exitSlotBlock = context.enterSlotBlock()
  const hasStableRoot = markSlotRootOperations(oper, context)
  const needsNonStableMark = emitNonStableFlag && !hasStableRoot
  let blockFn = context.withId(
    () =>
      genBlock(
        oper,
        context,
        propsName ? [propsName] : [],
        false,
        needsNonStableMark ? false : usedSlotTemplates,
      ),
    idMap,
  )
  // Dynamic slot sources keep rawSlots.$, so runtime stays conservative.
  if (needsNonStableMark) {
    blockFn = genCall(context.helper('markNonStableSlot'), blockFn)
  }
  exitSlotBlock()
  exitScope && exitScope()

  return blockFn
}
