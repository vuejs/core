import type { Block, BlockFn } from './block'
import {
  type HydrationCursor,
  claimUntrackedAnchor,
  enterHydrationCursor,
  hydrateIfBranch,
  isHydrating,
} from './dom/hydration'
import {
  insertionAnchor,
  insertionParent,
  resetInsertionState,
} from './insertionState'
import { renderEffect } from './renderEffect'
import {
  DynamicFragment,
  finishBlockCreation,
  resolveLazyAnchor,
} from './fragment'
import { LAZY_ANCHOR, UNCACHED } from './fragmentFlags'
import { hydrateOnceIf, updateHydratingIf } from './dom/hydrateFragment'
import { createComment, createTextNode } from './dom/node'
import { VaporBlockShape, VaporIfFlags } from '@vue/shared'
import { currentInstance } from '@vue/runtime-dom'
import { getKeepAliveContext, isKeepAliveEnabled } from './keepAlive'

/**
 * A long `v-if` / `v-else-if` chain as one fragment: `select` returns the
 * index of the branch to render, `blocks.length` when none matches.
 */
export function createIfChain(
  select: () => number,
  blocks: BlockFn[],
  branchFlags: number[] | null,
  flags: number,
): Block {
  const _insertionParent = insertionParent
  const _insertionAnchor = insertionAnchor
  if (!isHydrating) resetInsertionState()
  let hydrationCursor: HydrationCursor = false
  let anchor: Node | undefined

  const branchFlag = (i: number): number =>
    branchFlags
      ? branchFlags[i]
      : blocks[i]
        ? VaporBlockShape.SINGLE_ROOT
        : VaporBlockShape.EMPTY

  let frag: Block
  if (flags & VaporIfFlags.ONCE) {
    const i = select()
    let render = blocks[i]
    const isMultiRoot = (branchFlag(i) & 0b11) === VaporBlockShape.MULTI_ROOT
    if (render && isKeepAliveEnabled && !_insertionParent && isMultiRoot) {
      const keepAliveCtx = getKeepAliveContext(currentInstance)
      if (keepAliveCtx) render = keepAliveCtx.uncached(render)
    }
    if (isHydrating) {
      hydrationCursor = enterHydrationCursor()
      frag = hydrateOnceIf(render, hydrateIfBranch(isMultiRoot, i))
    } else {
      frag = render
        ? render()
        : [
            claimUntrackedAnchor(
              __DEV__ ? createComment('if') : createTextNode(),
            ),
          ]
    }
  } else {
    const keyBase = ((flags >> VaporIfFlags.INDEX_SHIFT) - 1) * 2
    const dynamicFragment = new DynamicFragment(
      LAZY_ANCHOR,
      __DEV__ ? 'if' : undefined,
      true,
      !!(flags & VaporIfFlags.SLOT_ROOT),
      _insertionAnchor,
      _insertionParent,
    )
    frag = dynamicFragment
    const keepAliveCtx =
      isKeepAliveEnabled && branchFlags && !(dynamicFragment.__vf & UNCACHED)
        ? dynamicFragment.keepAliveCtx
        : null
    if (keepAliveCtx) {
      blocks = blocks.map((block, i) =>
        (branchFlags![i] & 0b11) === VaporBlockShape.MULTI_ROOT
          ? keepAliveCtx.uncached(block)
          : block,
      )
    }
    renderEffect(() => {
      const i = select()
      const flag = branchFlag(i)
      const render = blocks[i]
      const key = keyBase + i
      const noScope = !!(flag & VaporIfFlags.TRUE_NO_SCOPE)
      if (isHydrating) {
        hydrationCursor = enterHydrationCursor()
        updateHydratingIf(
          dynamicFragment,
          hydrateIfBranch((flag & 0b11) === VaporBlockShape.MULTI_ROOT, i),
          render,
          key,
          noScope,
        )
      } else {
        dynamicFragment.update(render, key, noScope)
      }
    })
    anchor = resolveLazyAnchor(dynamicFragment)
  }

  finishBlockCreation(
    frag,
    anchor,
    hydrationCursor,
    _insertionParent,
    _insertionAnchor,
  )

  return frag
}
