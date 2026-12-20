import type { CodegenContext } from '../generate'
import type { InsertNodeIRNode } from '../ir'
import { type CodeFragment, NEWLINE, genCall } from './utils'

export function genInsertNode(
  { parent, element, anchor }: InsertNodeIRNode,
  { helper }: CodegenContext,
): CodeFragment[] {
  return [
    NEWLINE,
    genCall(
      helper('insert'),
      `n${element}`,
      `n${parent}`,
      anchor === undefined ? undefined : `n${anchor}`,
    ),
  ]
}
