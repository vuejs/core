import type { CodegenContext } from '../generate'
import type {
  IRPropsDynamicExpression,
  IRPropsStatic,
  SlotOutletIRNode,
} from '../ir'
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
  genPropsFactory,
  isStaticProps,
} from './component'

export function genSlotOutlet(
  oper: SlotOutletIRNode,
  context: CodegenContext,
  loc?: SourceLocation,
): CodeFragment[] {
  const { helper } = context
  const { id, name, fallback, flags } = oper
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
  const rawPropsArg = genSlotProps(oper, context, constDecls)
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
  { props, flags }: SlotOutletIRNode,
  context: CodegenContext,
  constDecls: CodeFragment[],
): CodeFragment[] | undefined {
  if (!props.length) return
  const first = props[0]
  if (!(flags & VaporSlotFlags.DYNAMIC_PROPS)) {
    const fixedProps = first as IRPropsStatic
    if (!fixedProps.length) return
    if (isStaticProps(fixedProps, context)) {
      return genComponentObjectProps(fixedProps, context, constDecls, false)
    }
    return genPropsFactory(props, context, true, () =>
      genComponentObjectProps(fixedProps, context, constDecls, true),
    )
  }

  const { helper } = context
  // a lone group of static keys is passed as is
  const plain =
    props.length === 1 &&
    isArray(first) &&
    !first.some(prop => !prop.key.isStatic && !prop.handler)
  return genPropsFactory(props, context, plain, () => {
    const groups = props.map(group => {
      if (isArray(group)) {
        return genComponentObjectProps(group, context, constDecls, true)
      }
      // Slot outlets keep dynamic keys in their original object group.
      const value = genExpression(
        (group as IRPropsDynamicExpression).value,
        context,
      )
      return group.handler ? genCall(helper('toHandlers'), value) : value
    })
    let value = groups[0]
    if (groups.length > 1) {
      value = genCall(helper('mergeProps'), ...groups)
    } else if (isArray(first)) {
      if (!plain) value = genCall(helper('normalizeProps'), value)
    } else if (!first.handler) {
      value = genCall(
        helper('normalizeProps'),
        genCall(helper('guardReactiveProps'), value),
      )
    }
    return value
  })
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
