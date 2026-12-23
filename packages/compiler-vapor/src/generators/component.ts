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

  const { root, props, slots, once, slotRoot } = operation
  let isBuiltIn = false
  const tag = genTag()
  const isRuntimeDynamicComponent = !!(
    operation.dynamic && !operation.dynamic.isStatic
  )
  const hasDynamicKeys =
    props.length > 1 || (props.length === 1 && !isArray(props[0]))
  const allStaticProps =
    !hasDynamicKeys &&
    props.length === 1 &&
    (props[0] as IRPropsStatic).length > 0 &&
    (props[0] as IRPropsStatic).every(prop =>
      isListenerProp(prop)
        ? isStaticListener(prop, context)
        : isDirectStaticLiteralProp(prop, context),
    )
  const staticListeners =
    !allStaticProps && props.length
      ? collectStaticListeners(props, context)
      : undefined
  const dynamicComponentFlags = isRuntimeDynamicComponent
    ? genDynamicComponentFlags(
        root,
        once,
        slotRoot,
        operation.ns,
        hasDynamicKeys,
      )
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
  const constDecls: CodeFragment[] = []
  let rawProps = context.withId(
    () =>
      genComponentProps(
        props,
        context,
        constDecls,
        allStaticProps,
        hasDynamicKeys,
        staticListeners,
      ),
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
      const handler = genEventHandler(context, value)
      return [...acc, `const ${name} = `, handler, NEWLINE]
    },
    [],
  )
  const rootArg = isRuntimeDynamicComponent
    ? dynamicComponentFlags
    : genComponentRootArg(root, hasDynamicKeys)
  return [
    NEWLINE,
    inlineHandlers,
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
      rootArg,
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
  hasDynamicKeys?: boolean,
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
  if (hasDynamicKeys) {
    flags |= VaporDynamicComponentFlags.DYNAMIC_PROPS
    names.push('DYNAMIC_PROPS')
  }

  if (!flags) {
    return false
  }

  return genFlags(flags, names)
}

function genComponentRootArg(
  root: boolean | VaporSingleRoot | undefined,
  hasDynamicKeys: boolean,
): string | false {
  if (!hasDynamicKeys) {
    return root
      ? root === true
        ? 'true'
        : genFlags(root, [
            root === VaporSingleRoot.SLOT ? 'SLOT' : 'WITH_COMMENTS',
          ])
      : false
  }
  const names: string[] = []
  let flags = VaporSingleRoot.DYNAMIC_PROPS
  if (root === true) {
    flags |= 1
    names.push('SINGLE_ROOT')
  } else if (root === VaporSingleRoot.SLOT) {
    flags |= VaporSingleRoot.SLOT
    names.push('SLOT')
  } else if (root === VaporSingleRoot.WITH_COMMENTS) {
    flags |= VaporSingleRoot.WITH_COMMENTS
    names.push('WITH_COMMENTS')
  }
  names.push('DYNAMIC_PROPS')
  return genFlags(flags, names)
}

function collectStaticListeners(
  props: IRProps[],
  context: CodegenContext,
): Set<IRProp> {
  const set = new Set<IRProp>()
  for (const group of props) {
    if (isArray(group)) {
      for (const prop of group) {
        if (isListenerProp(prop) && isStaticListener(prop, context)) {
          set.add(prop)
        }
      }
    }
  }
  return set
}

type InlineHandler = {
  name: string
  value: SimpleExpressionNode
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

function processInlineHandlers(
  props: IRProps[],
  context: CodegenContext,
): [Record<string, null>, InlineHandler[]] {
  const ids: Record<string, null> = Object.create(null)
  const handlers: InlineHandler[] = []
  for (const group of props) {
    if (!isArray(group)) continue
    for (let i = 0; i < group.length; i++) {
      const prop = group[i]
      if (!prop.handler) continue
      prop.values.forEach((value, idx) => {
        const isMemberExp = isMemberExpression(value, context.options)
        // cache inline handlers (fn expression or inline statement)
        if (!isMemberExp) {
          const name = getUniqueHandlerName(context, `_on_${prop.key.content}`)
          handlers.push({ name, value })
          ids[name] = null
          // replace the original prop value with the handler name
          prop.values[idx] = extend({ ast: null }, createSimpleExpression(name))
        }
      })
    }
  }
  return [ids, handlers]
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
  props: IRProps[],
  context: CodegenContext,
  constDecls: CodeFragment[],
  allStatic: boolean,
  hasDynamicKeys: boolean,
  staticListeners?: Set<IRProp>,
): CodeFragment[] | undefined {
  if (!props.length) return
  if (!hasDynamicKeys) {
    const staticProps = props[0] as IRPropsStatic
    if (!staticProps.length) return
    if (allStatic) {
      return genComponentObjectProps(
        staticProps,
        context,
        constDecls,
        false,
        staticListeners,
      )
    }
    const obj = genComponentObjectProps(
      staticProps,
      context,
      constDecls,
      true,
      staticListeners,
    )
    const fn: CodeFragment[] = ['() => (', obj, ')']
    return attachStaticKey(fn, staticProps, context)
  }

  const { helper } = context
  const mergeArgs: CodeFragment[][] = []
  for (const p of props) {
    if (isArray(p)) {
      if (p.length) {
        mergeArgs.push(
          genComponentObjectProps(
            p,
            context,
            constDecls,
            true,
            staticListeners,
          ),
        )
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
  if (!mergeArgs.length) return
  const fn: CodeFragment[] = [
    '() => ',
    genCall(helper('mergeProps'), ...mergeArgs),
  ]
  return isArray(props[0]) ? attachStaticKey(fn, props[0], context) : fn
}

function attachStaticKey(
  fn: CodeFragment[],
  staticProps: IRPropsStatic,
  context: CodegenContext,
): CodeFragment[] {
  for (const prop of staticProps) {
    if (
      prop.key.isStatic &&
      prop.key.content === 'key' &&
      !prop.handler &&
      (prop.values[0].isStatic ||
        isStaticExpression(prop.values[0], context.options.bindingMetadata))
    ) {
      return [
        'Object.assign(',
        ...fn,
        ', { key: ',
        genPropValue(prop.values, context),
        ' })',
      ]
    }
  }
  return fn
}

function genComponentObjectProps(
  props: IRPropsStatic,
  context: CodegenContext,
  constDecls: CodeFragment[],
  inFactory: boolean,
  staticListeners?: Set<IRProp>,
): CodeFragment[] {
  const args: CodeFragment[][] = []
  const handlerGroups = createHandlerGroups(args, '', DELIMITERS_ARRAY_NEWLINE)

  for (const prop of props) {
    if (isListenerProp(prop)) {
      const keyName = getStaticPropKeyName(prop)
      const keyFrag = genPropKey(prop, context)
      let handler: CodeFragment[]
      if (prop.handler) {
        handler = genEventHandler(
          context,
          prop.values[0],
          prop.handlerModifiers,
          { asComponentProp: true },
        )
        // Hoist static modifier wrappers out of dynamic factories so the
        // handler keeps a stable reference across updates.
        if (
          inFactory &&
          prop.handlerModifiers &&
          (prop.handlerModifiers.keys.length > 0 ||
            prop.handlerModifiers.nonKeys.length > 0) &&
          staticListeners &&
          staticListeners.has(prop)
        ) {
          const name = getUniqueHandlerName(context, `_on_${prop.key.content}`)
          constDecls.push(`const ${name} = `, handler, NEWLINE)
          handler = [name]
        }
      } else {
        handler = ['(', genPropValue(prop.values, context), ')']
      }
      handlerGroups.add(keyName, keyFrag, handler)
      continue
    }

    if (inFactory && isNonPrimitiveStaticLiteralProp(prop, context)) {
      let val = genPropValue(prop.values, context)
      if (prop.normalize) {
        val = genCall(
          context.helper(
            prop.normalize === 'class' ? 'normalizeClass' : 'normalizeStyle',
          ),
          val,
        )
      }
      const constName = context.getUniqueLocalName('_p')
      constDecls.push(`const ${constName} = `, val, NEWLINE)
      args.push([genPropKey(prop, context), `: ${constName}`])
    } else {
      args.push(genProp(prop, context, false))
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
        if (inFactory) {
          const modName = context.getUniqueLocalName('_m')
          constDecls.push(
            `const ${modName} = { ${genDirectiveModifiers(modelModifiers)} }`,
            NEWLINE,
          )
          args.push([
            genStaticModifierPropKey(prop.key.content),
            `: ${modName}`,
          ])
        } else {
          args.push([
            genStaticModifierPropKey(prop.key.content),
            `: { ${genDirectiveModifiers(modelModifiers)} }`,
          ])
        }
      }
    }
  }

  handlerGroups.fill()
  return genMulti(
    args.length > 1 ? DELIMITERS_OBJECT_NEWLINE : DELIMITERS_OBJECT,
    ...args,
  )
}

export function genRawProps(
  props: IRProps[],
  context: CodegenContext,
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
      genDynamicProps(props.slice(1), context, modelHandlers),
      modelHandlers,
    )
  } else if (props.length) {
    // all dynamic
    return genStaticProps(
      [],
      context,
      genDynamicProps(props, context, modelHandlers),
    )
  }
}

function genStaticProps(
  props: IRPropsStatic,
  context: CodegenContext,
  dynamicProps?: CodeFragment[],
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
      const keyName = getStaticPropKeyName(prop)
      const keyFrag = genPropKey(prop, context)
      handlerGroups.add(
        keyName,
        keyFrag,
        prop.handler
          ? genEventHandler(context, prop.values[0], prop.handlerModifiers, {
              asComponentProp: true,
            })
          : // `:onXxx` merges with the `@xxx` handlers like mergeProps
            ['(', genPropValue(prop.values, context), ')'],
      )
      continue
    }

    // normal (non-handler) props
    args.push(
      genProp(prop, context, true, isDirectStaticLiteralProp(prop, context)),
    )

    // v-model on component: synthesize onUpdate:* and modifiers props, and
    // dedupe/merge with user provided @update:* handlers.
    if (prop.model) {
      // onUpdate:* handler
      const name = camelize(prop.key.content)
      const keyName = `onUpdate:${name}`
      const keyFrag: CodeFragment[] = [JSON.stringify(keyName)]
      let handler = genModelHandler(prop.values[0], context)
      if (modelHandlers) {
        // declared ahead of the component like an inline event handler, so
        // the prop is the same function every time its getter runs
        const handlerName = getUniqueHandlerName(context, `_on_update_${name}`)
        modelHandlers.push(`const ${handlerName} = `, handler, NEWLINE)
        handler = [handlerName]
      }
      handlerGroups.add(keyName, keyFrag, handler)

      // modelModifiers prop
      const { modelModifiers } = prop
      if (modelModifiers && modelModifiers.length) {
        args.push([
          genStaticModifierPropKey(prop.key.content),
          `: { ${genDirectiveModifiers(modelModifiers)} }`,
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
  modelHandlers?: CodeFragment[],
): CodeFragment[] | undefined {
  const { helper } = context
  const frags: CodeFragment[][] = []
  for (const p of props) {
    let expr: CodeFragment[]
    if (isArray(p)) {
      if (p.length) {
        frags.push(genStaticProps(p, context, undefined, modelHandlers))
      }
      continue
    } else {
      if (p.kind === IRDynamicPropsKind.ATTRIBUTE) {
        if (p.model) {
          const entries: CodeFragment[][] = [genProp(p, context)]

          // onUpdate:* handler for component v-model with dynamic argument
          entries.push([
            '["onUpdate:" + ',
            genExpression(p.key, context),
            ']: ',
            genModelHandler(p.values[0], context),
          ])

          // *Modifiers
          const { modelModifiers } = p
          if (modelModifiers && modelModifiers.length) {
            entries.push([
              '[',
              genExpression(p.key, context),
              ` + "Modifiers"]: { ${genDirectiveModifiers(modelModifiers)} }`,
            ])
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
  if (frags.length) {
    return genMulti(DELIMITERS_ARRAY_NEWLINE, ...frags)
  }
}

function genProp(
  prop: IRProp,
  context: CodegenContext,
  isStatic?: boolean,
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
      ? genEventHandler(context, prop.values[0], prop.handlerModifiers, {
          asComponentProp: true,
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
