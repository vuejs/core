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
import { DynamicEffect, DynamicFragment, finishBlockCreation } from './fragment'
import { UNCACHED } from './fragmentFlags'
import { hydrateOnceIf, updateHydratingIf } from './dom/hydrateFragment'
import { createComment, createTextNode } from './dom/node'
import { VaporIfFlags } from '@vue/shared'
import { currentInstance } from '@vue/runtime-dom'
import { getKeepAliveContext, isKeepAliveEnabled } from './keepAlive'
import { inOnce } from './once'

export type IfBranchMask = number | number[]

function hasBranchBit(mask: IfBranchMask | undefined, i: number): boolean {
  return !!(mask && (typeof mask === 'number' ? mask : mask[i >> 5]) & (1 << i))
}

export function createIf(
  select: () => any,
  render: BlockFn,
  flags: number = 0,
  noScopeMask?: IfBranchMask,
  multiRootMask?: IfBranchMask,
): Block {
  const _insertionParent = insertionParent
  const _insertionAnchor = insertionAnchor
  if (!isHydrating) resetInsertionState()
  let hydrationCursor: HydrationCursor = false
  let anchor: Node | undefined

  const inChain = !!(flags & VaporIfFlags.CHAIN)
  let frag: Block
  if (flags & VaporIfFlags.ONCE || inOnce) {
    const raw = select()
    const i = inChain ? raw : raw ? 0 : -1
    const isEmpty = i < 0
    const keepAliveCtx =
      !isEmpty &&
      isKeepAliveEnabled &&
      !_insertionParent &&
      hasBranchBit(multiRootMask, i)
        ? getKeepAliveContext(currentInstance)
        : undefined
    if (isHydrating) {
      let branchRender: BlockFn | undefined = isEmpty
        ? undefined
        : inChain
          ? () => render(i)
          : render
      if (branchRender && keepAliveCtx) {
        branchRender = keepAliveCtx.uncached(branchRender)
      }
      hydrationCursor = enterHydrationCursor()
      frag = hydrateOnceIf(
        branchRender,
        hydrateIfBranch(
          !isEmpty && hasBranchBit(multiRootMask, i),
          inChain ? (isEmpty ? ~i : i) : -1,
        ),
      )
    } else {
      frag = isEmpty
        ? [
            claimUntrackedAnchor(
              __DEV__ ? createComment('if') : createTextNode(),
            ),
          ]
        : keepAliveCtx
          ? keepAliveCtx.uncached(inChain ? () => render(i) : render)()
          : inChain
            ? render(i)
            : render()
    }
  } else {
    const index = flags >> VaporIfFlags.INDEX_SHIFT
    const keyed = index > 0
    const dynamicFragment = new DynamicFragment(
      0,
      __DEV__ ? 'if' : undefined,
      keyed,
      !!(flags & VaporIfFlags.SLOT_ROOT),
      _insertionAnchor,
      _insertionParent,
    )
    anchor = dynamicFragment.anchor
    frag = dynamicFragment
    hydrationCursor = mountIf(
      dynamicFragment,
      select,
      render,
      inChain,
      keyed ? index - 1 : 0,
      noScopeMask,
      multiRootMask,
    )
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

function mountIf(
  frag: DynamicFragment,
  select: () => any,
  render: BlockFn,
  inChain: boolean,
  keyBase: number,
  noScopeMask: IfBranchMask | undefined,
  multiRootMask: IfBranchMask | undefined,
): HydrationCursor {
  let hydrationCursor: HydrationCursor = false
  new DynamicEffect(frag, () => {
    const raw = select()
    const i = inChain ? (raw as number) : raw ? 0 : -1
    const ok = i >= 0
    const key = ok ? keyBase + i : undefined
    const noScope = ok && hasBranchBit(noScopeMask, i)
    if (isHydrating) {
      const idx = ok ? i : ~i
      const isMultiRoot = ok && hasBranchBit(multiRootMask, idx)
      const keepAliveCtx =
        isKeepAliveEnabled &&
        isMultiRoot &&
        !(frag.__vf & UNCACHED) &&
        frag.keepAliveCtx
      const branchRender = !ok
        ? undefined
        : keepAliveCtx
          ? keepAliveCtx.uncached(inChain ? () => render(idx) : render)
          : render
      hydrationCursor = enterHydrationCursor()
      updateHydratingIf(
        frag,
        hydrateIfBranch(isMultiRoot, inChain ? idx : -1),
        branchRender,
        key,
        noScope,
        inChain && branchRender === render ? idx : undefined,
      )
    } else if (
      isKeepAliveEnabled &&
      ok &&
      multiRootMask &&
      !(frag.__vf & UNCACHED) &&
      frag.keepAliveCtx &&
      hasBranchBit(multiRootMask, i)
    ) {
      if (key !== frag.current) {
        frag.update(
          frag.keepAliveCtx.uncached(inChain ? () => render(i) : render),
          key,
          noScope,
        )
      }
    } else {
      frag.update(
        ok ? render : undefined,
        key,
        noScope,
        undefined,
        ok && inChain ? i : undefined,
      )
    }
  }).run()
  return hydrationCursor
}
