import type { CodegenContext } from '../generate'
import { type BlockIRNode, IRNodeTypes, type IfIRNode } from '../ir'
import { VaporIfFlags } from '@vue/shared'
import { genBlock, genBlockContent, getSingleTemplateFactory } from './block'
import { genExpression } from './expression'
import {
  type CodeFragment,
  INDENT_END,
  INDENT_START,
  NEWLINE,
  buildCodeFragment,
  genDeclaration,
  genFlags,
  genPointMapping,
} from './utils'
import { type SourceLocation, locStub } from '@vue/compiler-dom'

export function genIf(
  oper: IfIRNode,
  context: CodegenContext,
  loc?: SourceLocation,
): CodeFragment[] {
  const { helper } = context
  const [frag, push] = buildCodeFragment()

  if (!oper.negative) {
    const {
      condition,
      positive,
      once,
      slotRoot,
      positiveNoScope,
      positiveMultiRoot,
    } = oper
    const conditionExpr: CodeFragment[] = [
      '() => (',
      genExpression(condition, context),
      ')',
    ]
    const renderArg = genBlock(positive, context)
    const flags = genIfFlags(false, once, slotRoot, undefined)
    const noScopeMask = positiveNoScope ? '1' : false
    const multiRootMask = positiveMultiRoot ? '1' : false
    push(
      NEWLINE,
      genDeclaration(
        oper.id,
        loc,
        [helper('createIf'), '0'],
        conditionExpr,
        renderArg,
        flags,
        noScopeMask,
        multiRootMask,
      ),
    )
    return frag
  }

  // Multi-branch chain (`v-if / v-else` or `v-if / v-else-if`):
  // `select` returns `0..N-1` for matching branches, or `~N` when no branch
  // matches (without `v-else`).
  const selector: CodeFragment[] = ['() => ']
  const branches: BlockIRNode[] = []
  const noScopeBits: boolean[] = []
  const multiRootBits: boolean[] = []
  let slotRoot = false
  let hasElse = false
  let node = oper
  let multiCond = false

  for (let i = 0; ; i++) {
    if (i > 0) {
      if (!multiCond) {
        selector.push(INDENT_START)
        multiCond = true
      }
      selector.push(NEWLINE)
      const { elseIfLoc } = node
      if (elseIfLoc && elseIfLoc !== locStub) {
        selector.push(genPointMapping(': ', elseIfLoc.start))
      } else {
        selector.push(': ')
      }
    }
    selector.push('(', genExpression(node.condition, context), `) ? ${i}`)
    branches.push(node.positive)
    noScopeBits.push(!!node.positiveNoScope)
    multiRootBits.push(!!node.positiveMultiRoot)
    if (node.slotRoot) slotRoot = true
    const { negative } = node
    if (negative && negative.type === IRNodeTypes.IF) {
      node = negative
      continue
    }
    if (negative) {
      hasElse = true
      branches.push(negative as BlockIRNode)
      noScopeBits.push(!!node.negativeNoScope)
      multiRootBits.push(!!node.negativeMultiRoot)
    }
    const tail = hasElse ? branches.length - 1 : ~branches.length
    if (multiCond) {
      selector.push(NEWLINE, `: ${tail}`, INDENT_END)
    } else {
      selector.push(` : ${tail}`)
    }
    break
  }

  const renderArg = genChainRender(branches, context)
  const flags = genIfFlags(true, oper.once, slotRoot, oper.index)
  const noScopeMask = genBranchMask(noScopeBits, context)
  const multiRootMask = genBranchMask(multiRootBits, context)

  push(
    NEWLINE,
    genDeclaration(
      oper.id,
      loc,
      [helper('createIf'), '0'],
      selector,
      renderArg,
      flags,
      noScopeMask,
      multiRootMask,
    ),
  )
  return frag
}

function genChainRender(
  branches: BlockIRNode[],
  context: CodegenContext,
): CodeFragment[] {
  const { sourceMap, isProd, isTS } = context.options
  const canUseFactory = !sourceMap || isProd
  const factories = canUseFactory
    ? branches.map(b => getSingleTemplateFactory(b))
    : undefined

  // Hoist pure static template branch dispatchers to module scope so each
  // component instance allocates zero branch closures. When source maps are
  // enabled in prod, emit inline so each template call maps to its branch.
  if (factories && factories.every(Boolean)) {
    const p = isTS ? '(_i: number)' : '_i'
    const hasDuplicateTemplate =
      sourceMap &&
      new Set(factories.map(f => f!.template)).size < factories.length
    if (!hasDuplicateTemplate) {
      const names = factories.map(f => context.tName(f!.template))
      let expr: string
      if (names.length === 2) {
        expr = `${p} => (_i ? ${names[1]}() : ${names[0]}())`
      } else if (names.length === 3) {
        expr = `${p} => (_i === 0 ? ${names[0]}() : _i === 1 ? ${names[1]}() : ${names[2]}())`
      } else {
        const cases = names
          .map((n, i) =>
            i === names.length - 1
              ? `default: return ${n}()`
              : `case ${i}: return ${n}()`,
          )
          .join('; ')
        expr = `${p} => { switch (_i) { ${cases} } }`
      }
      return [context.hoistDecl('_if', expr)]
    }
    const callOf = (
      f: NonNullable<(typeof factories)[number]>,
    ): CodeFragment[] => {
      const name = context.tName(f.template)
      return [
        f.loc && f.loc !== locStub ? genPointMapping(name, f.loc.start) : name,
        '()',
      ]
    }
    if (factories.length === 2) {
      return [
        `${p} => (_i ? `,
        ...callOf(factories[1]!),
        ' : ',
        ...callOf(factories[0]!),
        ')',
      ]
    }
  }

  const param = context.getUniqueLocalName('_i')
  const paramHeader = isTS ? `(${param}: number)` : param
  const [frag, push] = buildCodeFragment()
  push(`${paramHeader} => {`, INDENT_START)

  if (branches.length <= 3) {
    for (let i = 0; i < branches.length; i++) {
      const factory = factories && factories[i]
      const isLast = i === branches.length - 1
      if (isLast) {
        if (factory) {
          push(NEWLINE, `return ${context.tName(factory.template)}()`)
        } else {
          push(genBlockContent(branches[i], context))
        }
      } else if (factory) {
        push(
          NEWLINE,
          `if (${param} === ${i}) return ${context.tName(factory.template)}()`,
        )
      } else {
        push(
          NEWLINE,
          `if (${param} === ${i}) {`,
          INDENT_START,
          genBlockContent(branches[i], context),
          INDENT_END,
          NEWLINE,
          '}',
        )
      }
    }
  } else {
    push(NEWLINE, `switch (${param}) {`, INDENT_START)
    for (let i = 0; i < branches.length; i++) {
      const factory = factories && factories[i]
      const isLast = i === branches.length - 1
      const label = isLast ? 'default:' : `case ${i}:`
      if (factory) {
        push(NEWLINE, `${label} return ${context.tName(factory.template)}()`)
      } else {
        push(
          NEWLINE,
          `${label} {`,
          INDENT_START,
          genBlockContent(branches[i], context),
          INDENT_END,
          NEWLINE,
          '}',
        )
      }
    }
    push(INDENT_END, NEWLINE, '}')
  }

  push(INDENT_END, NEWLINE, '}')
  return frag
}

function genBranchMask(
  bits: boolean[],
  context: CodegenContext,
): string | false {
  if (!bits.some(Boolean)) return false
  if (bits.length <= 32) {
    let mask = 0
    for (let i = 0; i < bits.length; i++) {
      if (bits[i]) mask |= 1 << i
    }
    return String(mask)
  }
  const words = new Array<number>(Math.ceil(bits.length / 32)).fill(0)
  for (let i = 0; i < bits.length; i++) {
    if (bits[i]) words[i >> 5] |= 1 << i
  }
  return context.hoistDecl('_m', `[${words.join(', ')}]`)
}

function genIfFlags(
  inChain: boolean,
  once: boolean | undefined,
  slotRoot: boolean | undefined,
  index: number | undefined,
): string | false {
  let flags = 0
  const names: string[] = []
  if (once) {
    flags |= VaporIfFlags.ONCE
    names.push('ONCE')
  }
  if (inChain) {
    flags |= VaporIfFlags.CHAIN
    names.push('CHAIN')
  }
  if (slotRoot) {
    flags |= VaporIfFlags.SLOT_ROOT
    names.push('SLOT_ROOT')
  }
  if (!once && index !== undefined) {
    flags |= (index + 1) << VaporIfFlags.INDEX_SHIFT
    names.push(`KEYED_INDEX_${index}`)
  }
  if (!flags) return false
  return __DEV__ ? genFlags(flags, names) : String(flags)
}
