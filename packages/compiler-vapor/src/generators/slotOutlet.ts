import type { CodegenContext } from '../generate'
import type { IRProps, IRPropsDynamicExpression, SlotOutletIRNode } from '../ir'
import { VaporSlotFlags, isArray } from '@vue/shared'
import { genBlock, markSlotRootOperations } from './block'
import { genExpression } from './expression'
import {
  type CodeFragment,
  NEWLINE,
  buildCodeFragment,
  genCall,
  genDeclaration,
  genFlags,
  genPointMapping,
} from './utils'
import type { SourceLocation } from '@vue/compiler-dom'
import {
  genComponentObjectProps,
  isDirectStaticLiteralProp,
  isStaticListener,
} from './component'
import { genLiteralObjectProps, isListenerProp } from './prop'

export function genSlotOutlet(
  oper: SlotOutletIRNode,
  context: CodegenContext,
  loc?: SourceLocation,
): CodeFragment[] {
  const { helper } = context
  const { id, name, fallback } = oper
  const [frag, push] = buildCodeFragment()

  let fallbackArg: CodeFragment[] | undefined
  if (fallback) {
    if (context.inSlotBlock) {
      // Forwarded fallback validity affects the owning slot's exposed branch;
      markSlotRootOperations(fallback, context)
    }
    fallbackArg = genBlock(fallback, context)
  }
  const createSlot = helper(
    oper.hasRef
      ? 'createRefSlot'
      : !name.isStatic && fallback
        ? 'createDynamicSlot'
        : 'createSlot',
  )
  const constDecls: CodeFragment[] = []
  const [rawPropsArg, hasDynamicKeys] = genSlotProps(
    oper.props,
    context,
    constDecls,
  )
  const flags = hasDynamicKeys
    ? oper.flags | VaporSlotFlags.DYNAMIC_PROPS
    : oper.flags
  // When the name is the last argument, its end shares a generated column
  // with the closing parenthesis. Leave that column to the slot's end mapping.
  const nameIsLast = !rawPropsArg && !fallbackArg && !flags
  const omitDefaultName =
    name.isStatic && name.content === 'default' && nameIsLast
  const mappedName = context.getExpressionReplacement(name)
  const nameArg: CodeFragment[] | undefined = omitDefaultName
    ? undefined
    : name.isStatic
      ? loc && nameIsLast && mappedName.isStatic
        ? [
            genPointMapping(
              JSON.stringify(mappedName.content),
              mappedName.loc.start,
            ),
          ]
        : genExpression(name, context)
      : ['() => (', genExpression(name, context), ')']

  push(
    NEWLINE,
    ...constDecls,
    genDeclaration(
      id,
      loc,
      createSlot,
      nameArg,
      rawPropsArg,
      fallbackArg,
      genSlotFlags(flags),
    ),
  )

  return frag
}

function genSlotProps(
  props: IRProps[],
  context: CodegenContext,
  constDecls: CodeFragment[],
): [CodeFragment[] | undefined, boolean] {
  if (!props.length) return [undefined, false]
  const first = props[0]
  if (
    props.length === 1 &&
    isArray(first) &&
    first.every(prop => prop.key.isStatic)
  ) {
    if (!first.length) return [undefined, false]
    const allStatic = first.every(prop =>
      isListenerProp(prop)
        ? isStaticListener(prop, context)
        : isDirectStaticLiteralProp(prop, context),
    )
    const obj = genComponentObjectProps(first, context, constDecls, !allStatic)
    return [allStatic ? obj : ['() => (', obj, ')'], false]
  }

  const { helper } = context
  const groups = props.map(group => {
    if (isArray(group)) {
      return genLiteralObjectProps(group, context, true)
    }
    // Slot outlets keep dynamic keys in their original object group.
    const value = genExpression(
      (group as IRPropsDynamicExpression).value,
      context,
    )
    return group.handler ? genCall(helper('toHandlers'), value) : value
  })
  let value = groups[0]
  let isObjectLiteral = false
  if (groups.length > 1) {
    value = genCall(helper('mergeProps'), ...groups)
  } else if (isArray(first)) {
    if (first.some(prop => !prop.key.isStatic && !prop.handler)) {
      value = genCall(helper('normalizeProps'), value)
    } else {
      isObjectLiteral = true
    }
  } else if (!first.handler) {
    value = genCall(
      helper('normalizeProps'),
      genCall(helper('guardReactiveProps'), value),
    )
  }
  return [isObjectLiteral ? ['() => (', value, ')'] : ['() => ', value], true]
}

function genSlotFlags(flags: number): string | undefined {
  if (!flags) {
    return undefined
  }

  const names: string[] = []
  if (flags & VaporSlotFlags.NO_SLOTTED) {
    names.push('NO_SLOTTED')
  }
  if (flags & VaporSlotFlags.ONCE) {
    names.push('ONCE')
  }
  if (flags & VaporSlotFlags.FORWARDED) {
    names.push('FORWARDED')
  }
  if (flags & VaporSlotFlags.DYNAMIC_PROPS) {
    names.push('DYNAMIC_PROPS')
  }

  return genFlags(flags, names)
}
