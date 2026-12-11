import type { CodegenContext } from '../generate'
import type { KeyIRNode, SetBlockKeyIRNode } from '../ir'
import { genBlock } from './block'
import { genExpression } from './expression'
import {
  type CodeFragment,
  NEWLINE,
  buildCodeFragment,
  genCall,
  genDeclaration,
} from './utils'
import type { SourceLocation } from '@vue/compiler-dom'

export function genKey(
  oper: KeyIRNode,
  context: CodegenContext,
  loc?: SourceLocation,
): CodeFragment[] {
  const { id, value, block, slotRoot } = oper
  const [frag, push] = buildCodeFragment()
  const blockFn = genBlock(block, context)

  push(
    NEWLINE,
    genDeclaration(
      id,
      loc,
      context.helper('createKeyedFragment'),
      [`() => (`, genExpression(value, context), ')'],
      blockFn,
      slotRoot ? 'true' : false,
    ),
  )

  return frag
}

export function genSetBlockKey(
  oper: SetBlockKeyIRNode,
  context: CodegenContext,
): CodeFragment[] {
  return [
    NEWLINE,
    genCall(
      context.helper('setBlockKey'),
      `n${oper.element}`,
      genExpression(oper.value, context),
    ),
  ]
}
