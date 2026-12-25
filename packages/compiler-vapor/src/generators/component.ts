import {
  Namespaces,
  VaporComponentFlags,
  camelize,
  extend,
  getModifierPropName,
  isArray,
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
import { collectLoopRefCache, genExpression } from './expression'
import {
  createHandlerGroups,
  genDynamicPropNames,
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
  genLoopAliases,
  parseValueDestructure,
} from './for'
import { genModelHandler } from './vModel'
import { genDirectiveModifiers } from './modifier'
import { isBuiltInComponent, isStaticExpression } from '../utils'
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

  const { root, props, slots, once } = operation
  let isBuiltIn = false
  const tag = genTag()
  const isRuntimeDynamicComponent = !!(
    operation.dynamic && !operation.dynamic.isStatic
  )
  const hasDynamicKeys =
    props.length > 1 || (props.length === 1 && !isArray(props[0]))
  // helpers that may fall back to a plain element take the namespace
  const nsArg =
    !isRuntimeDynamicComponent &&
    (operation.useCreateElement || operation.asset || !!operation.dynamic) &&
    operation.ns
      ? String(operation.ns)
      : false
  const slotDeclarations: string[] = []
  const rawSlots = genRawSlots(slots, context, slotDeclarations, !isBuiltIn)
  const constDecls: CodeFragment[] = []
  let rawProps = genComponentProps(
    operation,
    context,
    constDecls,
    hasDynamicKeys,
  )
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

  const flagsArg = genComponentFlags(
    operation,
    hasDynamicKeys,
    isRuntimeDynamicComponent,
  )
  return [
    NEWLINE,
    constDecls,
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
      flagsArg,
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
  root: boolean | VaporComponentFlags,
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
  root: boolean | VaporComponentFlags,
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
  root: boolean | VaporComponentFlags,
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
  root: boolean | VaporComponentFlags,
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

function genComponentFlags(
  { root, once, slotRoot, ns }: CreateComponentIRNode,
  hasDynamicKeys: boolean,
  isDynamic: boolean,
): string | false {
  const rootFlags = root === true ? VaporComponentFlags.SINGLE_ROOT : root || 0
  let flags = 0
  const names: string[] = []
  const add = (flag: VaporComponentFlags, name: string) => {
    flags |= flag
    names.push(name)
  }

  if (rootFlags & VaporComponentFlags.SINGLE_ROOT) {
    add(VaporComponentFlags.SINGLE_ROOT, 'SINGLE_ROOT')
  }
  if (rootFlags & VaporComponentFlags.WITH_COMMENTS) {
    add(VaporComponentFlags.WITH_COMMENTS, 'WITH_COMMENTS')
  }
  if (rootFlags & VaporComponentFlags.SLOT_SINGLE_ROOT) {
    add(VaporComponentFlags.SLOT_SINGLE_ROOT, 'SLOT_SINGLE_ROOT')
  }
  if (hasDynamicKeys) add(VaporComponentFlags.DYNAMIC_PROPS, 'DYNAMIC_PROPS')
  if (isDynamic) {
    if (once) add(VaporComponentFlags.ONCE, 'ONCE')
    if (slotRoot) add(VaporComponentFlags.SLOT_ROOT, 'SLOT_ROOT')
    if (ns === Namespaces.SVG) {
      add(VaporComponentFlags.NS_SVG, 'NS_SVG')
    } else if (ns === Namespaces.MATH_ML) {
      add(VaporComponentFlags.NS_MATHML, 'NS_MATHML')
    }
  }

  return flags ? genFlags(flags, names) : false
}

export function isStaticListener(
  prop: IRProp,
  context: CodegenContext,
): boolean {
  return prop.values.every(value => {
    if (
      prop.handler
        ? !isMemberExpression(value, context.options)
        : isDirectConstantValue(value, context)
    ) {
      return true
    }
    return (
      value.ast === null &&
      !context.identifiers[value.content]?.length &&
      context.options.bindingMetadata[value.content] ===
        BindingTypes.SETUP_CONST
    )
  })
}

function isNonPrimitiveStaticLiteralProp(
  prop: IRProp,
  context: CodegenContext,
): boolean {
  if (!isDirectStaticLiteralProp(prop, context)) return false
  const value = context.getExpressionReplacement(prop.values[0])
  const ast = value.ast
  return (
    !!ast && (ast.type === 'ObjectExpression' || ast.type === 'ArrayExpression')
  )
}

function genComponentProps(
  operation: CreateComponentIRNode,
  context: CodegenContext,
  constDecls: CodeFragment[],
  hasDynamicKeys: boolean,
): CodeFragment[] | undefined {
  const { props } = operation
  if (!props.length) return
  const mayFallbackToPlainElement =
    !operation.customElement &&
    (operation.useCreateElement ||
      !!operation.dynamic ||
      (operation.asset &&
        !operation.tag.includes('-') &&
        operation.tag === operation.tag.toLowerCase()))
  if (!hasDynamicKeys) {
    const staticProps = props[0] as IRPropsStatic
    if (!staticProps.length) return
    if (isStaticProps(staticProps, context)) {
      return genComponentObjectProps(staticProps, context, constDecls, false)
    }
    const fn = genPropsFactory(props, context, true, () =>
      genComponentObjectProps(staticProps, context, constDecls, true),
    )
    const hydrationKeys = mayFallbackToPlainElement
      ? genDynamicPropNames(props, context, 'fixed')
      : undefined
    return attachFactoryMeta(fn, staticProps, hydrationKeys, context)
  }

  const { helper } = context
  const first = props[0]
  // a lone v-bind / v-on object is passed as is
  const single =
    props.length === 1 &&
    !isArray(first) &&
    first.kind === IRDynamicPropsKind.EXPRESSION
      ? first
      : undefined
  const parens = !!single && !single.handler
  const fn = genPropsFactory(props, context, parens, () => {
    const mergeArgs: CodeFragment[][] = []
    for (const p of props) {
      if (isArray(p)) {
        if (p.length) {
          mergeArgs.push(genComponentObjectProps(p, context, constDecls, true))
        }
        continue
      }
      if (p.kind === IRDynamicPropsKind.ATTRIBUTE) {
        if (p.model) {
          const entries: CodeFragment[][] = [genProp(p, context)]
          entries.push([
            '["onUpdate:" + ',
            genExpression(p.key, context),
            ']: ',
            genModelHandler(p.values[0], context),
          ])
          const { modelModifiers } = p
          if (modelModifiers && modelModifiers.length) {
            const modName = context.getUniqueLocalName('_m')
            constDecls.push(
              `const ${modName} = { ${genDirectiveModifiers(modelModifiers)} }`,
              NEWLINE,
            )
            entries.push([
              '[',
              genExpression(p.key, context),
              ` + "Modifiers"]: ${modName}`,
            ])
          }
          mergeArgs.push(genMulti(DELIMITERS_OBJECT_NEWLINE, ...entries))
        } else {
          mergeArgs.push(genMulti(DELIMITERS_OBJECT, genProp(p, context)))
        }
      } else {
        const expr = genExpression(p.value, context)
        mergeArgs.push(p.handler ? genCall(helper('toHandlers'), expr) : expr)
      }
    }
    return single ? mergeArgs[0] : genCall(helper('mergeProps'), ...mergeArgs)
  })
  const hydrationKeys = mayFallbackToPlainElement
    ? genDynamicPropNames(props, context, 'dynamic')
    : undefined
  return attachFactoryMeta(
    fn,
    isArray(first) ? first : undefined,
    hydrationKeys,
    context,
  )
}

export function genPropsFactory(
  props: IRProps[],
  context: CodegenContext,
  // whether an arrow function has to wrap the body in parens to return it
  parens: boolean,
  genBody: () => CodeFragment[],
): CodeFragment[] {
  const cache = context.loopRefs.size
    ? collectLoopRefCache(collectFactoryExpressions(props, context), context)
    : undefined
  if (!cache) {
    return parens ? ['() => (', genBody(), ')'] : ['() => ', genBody()]
  }
  const decls: CodeFragment[] = []
  for (const [refVar, localName] of cache) {
    decls.push(`const ${localName} = ${refVar}.value`, NEWLINE)
  }
  const body = context.withLoopRefCache(cache, genBody)
  return [
    '() => {',
    INDENT_START,
    NEWLINE,
    ...decls,
    'return ',
    body,
    INDENT_END,
    NEWLINE,
    '}',
  ]
}

function collectFactoryExpressions(
  props: IRProps[],
  context: CodegenContext,
): SimpleExpressionNode[] {
  const expressions: SimpleExpressionNode[] = []
  for (const p of props) {
    if (!isArray(p) && p.kind === IRDynamicPropsKind.EXPRESSION) {
      expressions.push(p.value)
      continue
    }
    for (const prop of isArray(p) ? p : [p]) {
      expressions.push(prop.key)
      // a dynamic v-model key is read again for its update handler
      if (prop.model) expressions.push(prop.key)
      if (prop.handler) {
        if (isMemberExpression(prop.values[0], context.options)) {
          expressions.push(prop.values[0])
        }
      } else if (
        isListenerProp(prop) ||
        !isNonPrimitiveStaticLiteralProp(prop, context)
      ) {
        expressions.push(...prop.values)
      }
    }
  }
  return expressions
}

function attachFactoryMeta(
  fn: CodeFragment[],
  staticProps: IRPropsStatic | undefined,
  hydrationKeys: string | false | undefined,
  context: CodegenContext,
): CodeFragment[] {
  const meta: CodeFragment[][] = []
  if (staticProps) {
    for (const prop of staticProps) {
      if (
        prop.key.isStatic &&
        prop.key.content === 'key' &&
        !prop.handler &&
        (prop.values[0].isStatic ||
          isStaticExpression(
            context.getExpressionReplacement(prop.values[0]),
            context.options.bindingMetadata,
            name => !!context.identifiers[name]?.length,
          ))
      ) {
        meta.push(['key: ', genPropValue(prop.values, context)])
        break
      }
    }
  }
  if (hydrationKeys) {
    meta.push([`_d: ${hydrationKeys}`])
  }
  if (!meta.length) return fn
  return genCall(
    context.helper('extend'),
    fn,
    genMulti(DELIMITERS_OBJECT, ...meta),
  )
}

export function genComponentObjectProps(
  props: IRPropsStatic,
  context: CodegenContext,
  constDecls: CodeFragment[],
  inFactory: boolean,
): CodeFragment[] {
  const args: CodeFragment[][] = []
  const handlerGroups = createHandlerGroups(args, DELIMITERS_ARRAY_NEWLINE)

  for (const prop of props) {
    if (isListenerProp(prop)) {
      const keyName = getStaticPropKeyName(prop)
      const keyFrag = genPropKey(prop, context)
      let handler = prop.handler
        ? genEventHandler(context, prop.values[0], prop.handlerModifiers, {
            asComponentProp: true,
          })
        : ['(', genPropValue(prop.values, context), ')']
      const modifiers = prop.handlerModifiers
      if (
        prop.handler &&
        (!isMemberExpression(prop.values[0], context.options) ||
          (inFactory &&
            modifiers &&
            (modifiers.keys.length || modifiers.nonKeys.length) &&
            isStaticListener(prop, context)))
      ) {
        const name = getUniqueHandlerName(context, `_on_${prop.key.content}`)
        constDecls.push(`const ${name} = `, handler, NEWLINE)
        handler = [name]
      }
      handlerGroups.add(keyName, keyFrag, handler)
      continue
    }

    if (inFactory && isNonPrimitiveStaticLiteralProp(prop, context)) {
      const val = context.withLoopRefCache(undefined, () =>
        genNormalizedPropValue(prop, context),
      )
      const constName = context.getUniqueLocalName('_p')
      constDecls.push(`const ${constName} = `, val, NEWLINE)
      args.push([genPropKey(prop, context), `: ${constName}`])
    } else {
      args.push(genProp(prop, context))
    }

    if (prop.model) {
      const name = camelize(prop.key.content)
      const keyName = `onUpdate:${name}`
      const keyFrag: CodeFragment[] = [JSON.stringify(keyName)]
      const handlerName = getUniqueHandlerName(context, `_on_update_${name}`)
      constDecls.push(
        `const ${handlerName} = `,
        genModelHandler(prop.values[0], context),
        NEWLINE,
      )
      handlerGroups.add(keyName, keyFrag, [handlerName])

      const { modelModifiers } = prop
      if (modelModifiers && modelModifiers.length) {
        const modName = context.getUniqueLocalName('_m')
        constDecls.push(
          `const ${modName} = { ${genDirectiveModifiers(modelModifiers)} }`,
          NEWLINE,
        )
        args.push([genStaticModifierPropKey(prop.key.content), `: ${modName}`])
      }
    }
  }

  handlerGroups.fill()
  return genMulti(
    args.length > 1 ? DELIMITERS_OBJECT_NEWLINE : DELIMITERS_OBJECT,
    ...args,
  )
}

function genNormalizedPropValue(
  prop: IRProp,
  context: CodegenContext,
): CodeFragment[] {
  let values = genPropValue(prop.values, context)
  if (prop.normalize) {
    values = genCall(
      context.helper(
        prop.normalize === 'class' ? 'normalizeClass' : 'normalizeStyle',
      ),
      values,
    )
  }
  if (prop.toDisplayString) {
    values = genCall(context.helper('toDisplayString'), values)
  }
  return values
}

function genProp(prop: IRProp, context: CodegenContext) {
  return [
    genPropKey(prop, context),
    ': ',
    prop.handler
      ? genEventHandler(context, prop.values[0], prop.handlerModifiers, {
          asComponentProp: true,
        })
      : genNormalizedPropValue(prop, context),
  ]
}

// whether the props can be passed as a plain object instead of a factory
export function isStaticProps(
  props: IRPropsStatic,
  context: CodegenContext,
): boolean {
  return props.every(prop =>
    isListenerProp(prop)
      ? isStaticListener(prop, context)
      : isDirectStaticLiteralProp(prop, context),
  )
}

export function isDirectStaticLiteralProp(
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
      value.content === 'undefined' ||
      (!context.identifiers[value.content]?.length &&
        isStaticExpression(value, context.options.bindingMetadata))
    )
  }
  if (!ast) return false
  return isDirectConstantAst(ast as Expression)
}

function isDirectConstantAst(node: Expression): boolean {
  switch (node.type) {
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
  return isDirectTemplateConstantAst(node)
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
    case 'UnaryExpression':
      return (
        (node.operator === '-' ||
          node.operator === '+' ||
          node.operator === '!' ||
          node.operator === 'void') &&
        isDirectTemplateConstantAst(node.argument)
      )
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
  const { params, idMap, getRawIdMap, exitScope } = genLoopAliases(
    value,
    key,
    index,
    context,
  )
  const renderSlot = [
    genMulti(['(', ')', ', '], ...params),
    ' => ',
    context.withId(
      () => genSlotBlockWithProps(fn, context, false, false),
      idMap,
    ),
  ]
  exitScope()

  const rawIdMap = getRawIdMap()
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
