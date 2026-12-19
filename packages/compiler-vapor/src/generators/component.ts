import {
  type Namespace,
  Namespaces,
  VaporDynamicComponentFlags,
  VaporSingleRoot,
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
import { genExpression } from './expression'
import {
  createHandlerGroups,
  genPropKey,
  genPropValue,
  getStaticPropKeyName,
  isListenerProp,
} from './prop'
import {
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
  const [ids, handlers] = processInlineHandlers(props, context)
  const modelHandlers: CodeFragment[] = []
  let rawProps = context.withId(
    () => genRawProps(props, context, true, modelHandlers),
    ids,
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

  const inlineHandlers: CodeFragment[] = handlers.reduce<CodeFragment[]>(
    (acc, { name, value }: InlineHandler) => {
      const handler = genEventHandler(context, [value])
      return [...acc, `const ${name} = `, handler, NEWLINE]
    },
    [],
  )
  return [
    NEWLINE,
    inlineHandlers,
    modelHandlers,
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

type InlineHandler = {
  name: string
  value: SimpleExpressionNode
}

function processInlineHandlers(
  props: IRProps[],
  context: CodegenContext,
): [Record<string, null>, InlineHandler[]] {
  const ids: Record<string, null> = Object.create(null)
  const handlers: InlineHandler[] = []
  const staticProps = props[0]
  if (isArray(staticProps)) {
    for (let i = 0; i < staticProps.length; i++) {
      const prop = staticProps[i]
      if (!prop.handler) continue
      prop.values.forEach((value, i) => {
        const isMemberExp = isMemberExpression(value, context.options)
        // cache inline handlers (fn expression or inline statement)
        if (!isMemberExp) {
          const name = getUniqueHandlerName(
            context,
            `_on_${prop.key.content.replace(/-/g, '_')}`,
          )
          handlers.push({ name, value })
          ids[name] = null
          // replace the original prop value with the handler name
          prop.values[i] = extend({ ast: null }, createSimpleExpression(name))
        }
      })
    }
  }
  return [ids, handlers]
}

export function genRawProps(
  props: IRProps[],
  context: CodegenContext,
  directStaticLiteralProps = false,
  // collects the declarations of a component's v-model handlers
  modelHandlers?: CodeFragment[],
): CodeFragment[] | undefined {
  const staticProps = props[0]
  if (isArray(staticProps)) {
    if (!staticProps.length && props.length === 1) {
      return
    }
    return genStaticProps(
      staticProps,
      context,
      genDynamicProps(
        props.slice(1),
        context,
        directStaticLiteralProps,
        modelHandlers,
      ),
      directStaticLiteralProps,
      modelHandlers,
    )
  } else if (props.length) {
    // all dynamic
    return genStaticProps(
      [],
      context,
      genDynamicProps(props, context, directStaticLiteralProps, modelHandlers),
      directStaticLiteralProps,
    )
  }
}

function genStaticProps(
  props: IRPropsStatic,
  context: CodegenContext,
  dynamicProps?: CodeFragment[],
  directStaticLiteralProps = false,
  modelHandlers?: CodeFragment[],
): CodeFragment[] {
  const args: CodeFragment[][] = []

  const handlerGroups = createHandlerGroups(
    args,
    '() => ',
    DELIMITERS_ARRAY_NEWLINE,
  )

  for (const prop of props) {
    if (isListenerProp(prop)) {
      if (!prop.key.isStatic) {
        // dynamic key handlers are emitted as-is
        args.push(genProp(prop, context, true))
        continue
      }
      const keyName = getStaticPropKeyName(prop)
      const keyFrag = genPropKey(prop, context)
      if (!prop.handler) {
        // `:onXxx` merges with the `@xxx` handlers like mergeProps
        handlerGroups.add(keyName, keyFrag, [
          '(',
          genPropValue(prop.values, context),
          ')',
        ])
        continue
      }
      const hasModifiers =
        !!prop.handlerModifiers &&
        (prop.handlerModifiers.keys.length > 0 ||
          prop.handlerModifiers.nonKeys.length > 0)

      if (hasModifiers || prop.values.length <= 1) {
        const handlerExp = genEventHandler(
          context,
          prop.values,
          prop.handlerModifiers,
          { asComponentProp: true },
        )
        handlerGroups.add(keyName, keyFrag, handlerExp)
      } else {
        // no modifiers: flatten multiple handler values
        for (const value of prop.values) {
          const handlerExp = genEventHandler(
            context,
            [value],
            prop.handlerModifiers,
            { asComponentProp: true },
          )
          handlerGroups.add(keyName, keyFrag, handlerExp)
        }
      }
      continue
    }

    // normal (non-handler) props
    args.push(
      genProp(
        prop,
        context,
        true,
        true,
        directStaticLiteralProps && isDirectStaticLiteralProp(prop, context),
      ),
    )

    // v-model on component: synthesize onUpdate:* and modifiers props, and
    // dedupe/merge with user provided @update:* handlers.
    if (prop.model) {
      // onUpdate:* handler
      if (prop.key.isStatic) {
        const name = camelize(prop.key.content)
        const keyName = `onUpdate:${name}`
        const keyFrag: CodeFragment[] = [JSON.stringify(keyName)]
        let handler = genModelHandler(prop.values[0], context)
        if (modelHandlers) {
          // declared ahead of the component like an inline event handler, so
          // the prop is the same function every time its getter runs
          const handlerName = getUniqueHandlerName(
            context,
            `_on_update_${name}`,
          )
          modelHandlers.push(`const ${handlerName} = `, handler, NEWLINE)
          handler = [handlerName]
        }
        handlerGroups.add(keyName, keyFrag, handler)
      } else {
        const keyFrag: CodeFragment[] = [
          '["onUpdate:" + ',
          genExpression(prop.key, context),
          ']',
        ]
        args.push([
          keyFrag,
          ': () => ',
          genModelHandler(prop.values[0], context),
        ])
      }

      // modelModifiers prop
      const { key, modelModifiers } = prop
      if (modelModifiers && modelModifiers.length) {
        const modifiersKey = key.isStatic
          ? genStaticModifierPropKey(key.content)
          : ['[', genExpression(key, context), ' + "Modifiers"]']
        const modifiersVal = genDirectiveModifiers(modelModifiers)
        args.push([
          modifiersKey,
          directStaticLiteralProps
            ? `: { ${modifiersVal} }`
            : `: () => ({ ${modifiersVal} })`,
        ])
      }
    }
  }

  handlerGroups.fill()

  if (dynamicProps) {
    args.push([`$: `, dynamicProps])
  }
  return genMulti(
    args.length > 1 ? DELIMITERS_OBJECT_NEWLINE : DELIMITERS_OBJECT,
    ...args,
  )
}

function genDynamicProps(
  props: IRProps[],
  context: CodegenContext,
  directStaticLiteralProps = false,
  modelHandlers?: CodeFragment[],
): CodeFragment[] | undefined {
  const { helper } = context
  const frags: CodeFragment[][] = []
  for (const p of props) {
    let expr: CodeFragment[]
    if (isArray(p)) {
      if (p.length) {
        frags.push(
          genStaticProps(
            p,
            context,
            undefined,
            directStaticLiteralProps,
            modelHandlers,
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
          expr = genMulti(
            DELIMITERS_OBJECT,
            genProp(p, context, false, false /* wrapHandler */),
          )
        }
      } else {
        expr = genExpression(p.value, context)
        if (p.handler) expr = genCall(helper('toHandlers'), expr)
      }
    }
    frags.push(['() => (', expr, ')'])
  }
  if (frags.length) {
    return genMulti(DELIMITERS_ARRAY_NEWLINE, ...frags)
  }
}

function genProp(
  prop: IRProp,
  context: CodegenContext,
  isStatic?: boolean,
  wrapHandler = true,
  directStaticLiteral = false,
) {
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
  return [
    genPropKey(prop, context),
    ': ',
    prop.handler
      ? genEventHandler(context, prop.values, prop.handlerModifiers, {
          asComponentProp: true,
          extraWrap: wrapHandler,
        })
      : isStatic
        ? directStaticLiteral
          ? values
          : ['() => (', values, ')']
        : values,
  ]
}

/**
 * Static literal values are safe to emit directly because reading them cannot
 * touch reactive state. Keep handlers, v-model values, and dynamic expressions
 * as getter sources to preserve lazy access and merge semantics.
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
