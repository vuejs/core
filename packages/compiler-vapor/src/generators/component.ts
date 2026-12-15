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
  genPropKey,
  genPropValue,
  getEventName,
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
  const rawSlots = genRawSlots(slots, context, slotDeclarations)
  const hoistedHandlers: CodeFragment[] = []
  let rawProps = genRawProps(props, context, true, hoistedHandlers)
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
        if (
          builtInTag === 'VaporTransitionGroup' &&
          // A slot fallback can inherit a Transition's tag even without the
          // root flag. An insertion parent cuts off that fallthrough.
          (!context.inSlotBlock || operation.parent != null) &&
          isStaticTransitionGroup(root, props, slots)
        ) {
          return helper('VaporStaticTransitionGroup')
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

function isConstantHandlerValue(
  value: SimpleExpressionNode,
  context: CodegenContext,
): boolean {
  if (!isMemberExpression(value, context.options)) {
    return true
  }
  return (
    value.ast === null &&
    !(
      context.identifiers[value.content] &&
      context.identifiers[value.content].length
    ) &&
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

function isConstantBoundListener(
  prop: IRProp,
  context: CodegenContext,
): boolean {
  if (prop.values.length !== 1) return false
  const value = prop.values[0]
  if (isDirectConstantValue(value, context) || isFunctionExpr(value)) {
    return true
  }
  return (
    value.ast === null &&
    !(
      context.identifiers[value.content] &&
      context.identifiers[value.content].length
    ) &&
    context.options.bindingMetadata[value.content] === BindingTypes.SETUP_CONST
  )
}

export function genRawProps(
  props: IRProps[],
  context: CodegenContext,
  directStaticLiteralProps = false,
  // collects declarations for inline/v-model handlers inside dynamic listener groups
  hoistedHandlers?: CodeFragment[],
): CodeFragment[] | undefined {
  const staticProps = props[0]
  if (isArray(staticProps)) {
    if (!staticProps.length && props.length === 1) {
      return
    }
    const { staticEntries, dynamicOnSource } = collectStaticProps(
      staticProps,
      context,
      directStaticLiteralProps,
      hoistedHandlers,
    )
    const dynamicFrags = genDynamicProps(
      props.slice(1),
      context,
      directStaticLiteralProps,
      hoistedHandlers,
    )
    if (dynamicFrags.length) {
      if (dynamicOnSource) dynamicFrags.unshift(dynamicOnSource)
      staticEntries.push([
        `$: `,
        genMulti(DELIMITERS_ARRAY_NEWLINE, ...dynamicFrags),
      ])
    } else if (dynamicOnSource) {
      // These keys belong to the same props object. Only an array of
      // sources should trigger mergeProps semantics.
      staticEntries.push([`$: `, dynamicOnSource])
    }
    return genMulti(
      staticEntries.length > 1 ? DELIMITERS_OBJECT_NEWLINE : DELIMITERS_OBJECT,
      ...staticEntries,
    )
  } else if (props.length) {
    // all dynamic
    const dynamicFrags = genDynamicProps(
      props,
      context,
      directStaticLiteralProps,
      hoistedHandlers,
    )
    return genMulti(DELIMITERS_OBJECT, [
      `$: `,
      genMulti(DELIMITERS_ARRAY_NEWLINE, ...dynamicFrags),
    ])
  }
}

type ListenerEntry = {
  isStatic: boolean
  rawKey?: string
  hoistPrefix?: string
  expr?: CodeFragment[]
  values?: SimpleExpressionNode[]
  modifiers?: IRProp['handlerModifiers']
}

type ListenerGroup = {
  keyFrag: CodeFragment[]
  entries: ListenerEntry[]
  allStatic: boolean
  argIndex: number
}

function collectStaticProps(
  props: IRPropsStatic,
  context: CodegenContext,
  directStaticLiteralProps = false,
  hoistedHandlers?: CodeFragment[],
): {
  staticEntries: CodeFragment[][]
  dynamicOnSource?: CodeFragment[]
} {
  const args: CodeFragment[][] = []
  const dynamicOnEntries: CodeFragment[][] = []
  const listenerGroups = new Map<string, ListenerGroup>()

  const addListenerEntry = (
    keyName: string,
    keyFrag: CodeFragment[],
    entry: ListenerEntry,
  ) => {
    let group = listenerGroups.get(keyName)
    if (!group) {
      listenerGroups.set(
        keyName,
        (group = {
          keyFrag,
          entries: [],
          allStatic: true,
          argIndex: args.length,
        }),
      )
      args.push([])
    }
    if (!entry.isStatic) group.allStatic = false
    group.entries.push(entry)
  }

  for (const prop of props) {
    if (isListenerProp(prop)) {
      if (!prop.key.isStatic) {
        // dynamic key handlers are emitted as-is
        args.push(genProp(prop, context, true, false))
        continue
      }
      const keyName = getStaticPropKeyName(prop)
      const keyFrag = genPropKey(prop, context)
      if (!prop.handler) {
        // `:onXxx` merges with the `@xxx` handlers like mergeProps
        const isStatic = isConstantBoundListener(prop, context)
        const val = genPropValue(prop, context)
        addListenerEntry(keyName, keyFrag, {
          isStatic,
          hoistPrefix:
            isStatic &&
            prop.values.length === 1 &&
            isFunctionExpr(prop.values[0])
              ? `_${keyName.replace(/[^a-zA-Z0-9_]/g, '_')}`
              : undefined,
          expr: isStatic ? val : ['(', val, ')'],
        })
        continue
      }
      const hasModifiers =
        !!prop.handlerModifiers &&
        (prop.handlerModifiers.keys.length > 0 ||
          prop.handlerModifiers.nonKeys.length > 0)

      if (hasModifiers || prop.values.length <= 1) {
        addListenerEntry(keyName, keyFrag, {
          isStatic: prop.values.every(v => isConstantHandlerValue(v, context)),
          rawKey: prop.key.content,
          values: prop.values,
          modifiers: prop.handlerModifiers,
        })
      } else {
        // no modifiers: flatten multiple handler values
        for (const value of prop.values) {
          addListenerEntry(keyName, keyFrag, {
            isStatic: isConstantHandlerValue(value, context),
            rawKey: prop.key.content,
            values: [value],
            modifiers: prop.handlerModifiers,
          })
        }
      }
      continue
    }

    // normal (non-handler) props
    const normalKeyName = prop.key.isStatic
      ? getStaticPropKeyName(prop)
      : undefined
    const isDirectStatic =
      directStaticLiteralProps && isDirectStaticLiteralProp(prop, context)
    if (normalKeyName && isOn(normalKeyName) && !isDirectStatic) {
      // Non-listener props whose emitted key matches `isOn` (e.g. `v-model:onFoo`)
      // cannot sit as a getter on `rawProps` because `collectProps` skips `readSource`
      // on `isOn` keys; route them through a dynamic `$` source instead.
      dynamicOnEntries.push([
        genPropKey(prop, context),
        ': ',
        genPropValue(prop, context),
      ])
    } else {
      args.push(genProp(prop, context, true, false, isDirectStatic))
    }

    // v-model on component: synthesize onUpdate:* and modifiers props, and
    // dedupe/merge with user provided @update:* handlers.
    if (prop.model) {
      // onUpdate:* handler
      if (prop.key.isStatic) {
        const name = camelize(prop.key.content)
        const keyName = `onUpdate:${name}`
        const keyFrag: CodeFragment[] = [JSON.stringify(keyName)]
        addListenerEntry(keyName, keyFrag, {
          isStatic: true,
          hoistPrefix: `_on_update_${name}`,
          expr: genModelHandler(prop.values[0], context),
        })
      } else {
        const keyFrag: CodeFragment[] = [
          '["onUpdate:" + ',
          genExpression(prop.key, context),
          ']',
        ]
        args.push([keyFrag, ': ', genModelHandler(prop.values[0], context)])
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

  let dynamicEvents: Set<string> | undefined
  for (const [key, group] of listenerGroups) {
    const { keyFrag, entries, allStatic, argIndex } = group
    // rawProps is read before $. Keep later listeners for the same DOM event
    // in $ so options like .once don't change their registration order.
    if (!allStatic && listenerGroups.size > 1) {
      dynamicEvents ||= new Set()
      dynamicEvents.add(getEventName(key))
    }
    const direct = allStatic && !dynamicEvents?.has(getEventName(key))
    const handlers: CodeFragment[][] = []
    for (const entry of entries) {
      if (entry.expr) {
        if (!direct && entry.hoistPrefix && hoistedHandlers) {
          // Hoist inline/v-model handler when merged into a dynamic listener
          // group so its reference stays stable across dynamic re-evaluations.
          const handlerName = getUniqueHandlerName(context, entry.hoistPrefix)
          hoistedHandlers.push(`const ${handlerName} = `, entry.expr, NEWLINE)
          handlers.push([handlerName])
        } else {
          handlers.push(entry.expr)
        }
      } else {
        const values = entry.values!
        if (!direct && hoistedHandlers) {
          const ids: Record<string, null> = Object.create(null)
          const resolvedValues = values.map(value => {
            if (!isMemberExpression(value, context.options)) {
              const name = getUniqueHandlerName(
                context,
                `_on_${entry.rawKey!.replace(/-/g, '_')}`,
              )
              hoistedHandlers.push(
                `const ${name} = `,
                genEventHandler(context, [value]),
                NEWLINE,
              )
              ids[name] = null
              return extend({ ast: null }, createSimpleExpression(name))
            }
            return value
          })
          handlers.push(
            context.withId(
              () =>
                genEventHandler(context, resolvedValues, entry.modifiers, {
                  asComponentProp: true,
                }),
              ids,
            ),
          )
        } else {
          handlers.push(
            genEventHandler(context, values, entry.modifiers, {
              asComponentProp: true,
            }),
          )
        }
      }
    }
    const propFrag: CodeFragment[] = [
      keyFrag,
      ': ',
      handlers.length > 1
        ? genMulti(DELIMITERS_ARRAY_NEWLINE, ...handlers)
        : handlers[0],
    ]
    if (direct) {
      args[argIndex] = propFrag
    } else {
      dynamicOnEntries.push(propFrag)
    }
  }

  const staticEntries = args.filter(a => a.length > 0)
  const dynamicOnSource = dynamicOnEntries.length
    ? ([
        '() => (',
        genMulti(
          dynamicOnEntries.length > 1
            ? DELIMITERS_OBJECT_NEWLINE
            : DELIMITERS_OBJECT,
          ...dynamicOnEntries,
        ),
        ')',
      ] as CodeFragment[])
    : undefined

  return { staticEntries, dynamicOnSource }
}

function genDynamicProps(
  props: IRProps[],
  context: CodegenContext,
  directStaticLiteralProps = false,
  hoistedHandlers?: CodeFragment[],
): CodeFragment[][] {
  const { helper } = context
  const frags: CodeFragment[][] = []
  for (const p of props) {
    let expr: CodeFragment[]
    if (isArray(p)) {
      if (p.length) {
        const { staticEntries, dynamicOnSource } = collectStaticProps(
          p,
          context,
          directStaticLiteralProps,
          hoistedHandlers,
        )
        if (staticEntries.length) {
          frags.push(
            genMulti(
              staticEntries.length > 1
                ? DELIMITERS_OBJECT_NEWLINE
                : DELIMITERS_OBJECT,
              ...staticEntries,
            ),
          )
        }
        if (dynamicOnSource) {
          frags.push(dynamicOnSource)
        }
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
  return frags
}

function genProp(
  prop: IRProp,
  context: CodegenContext,
  isStatic?: boolean,
  wrapHandler = true,
  directStaticLiteral = false,
) {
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
      return genSlotBlockWithProps(defaultSlot, context)
    }
    // single static slot
    return genStaticSlots(
      staticSlots,
      context,
      slotDeclarations,
      slots.length > 1 ? slots.slice(1) : undefined,
      new Set(),
    )
  } else {
    return genStaticSlots(
      { slotType: IRSlotType.STATIC, slots: {} },
      context,
      slotDeclarations,
      slots,
      false,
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
) {
  const args = Object.keys(slots).map(name => [
    `${JSON.stringify(name)}: `,
    genSlotBlockWithProps(slots[name], context, true, usedSlotTemplates),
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
      genSlotBlockWithProps(fn, context, false),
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
    context.withId(() => genSlotBlockWithProps(fn, context, false), idMap),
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
        emitNonStableFlag && hasStableRoot ? usedSlotTemplates : false,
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
