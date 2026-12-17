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
import { DynamicFragment, finishBlockCreation } from './fragment'
import { UNCACHED } from './fragmentFlags'
import { hydrateOnceIf, updateHydratingIf } from './dom/hydrateFragment'
import { createComment, createTextNode } from './dom/node'
import { VaporIfFlags } from '@vue/shared'
import { currentInstance } from '@vue/runtime-dom'
import { getKeepAliveContext, isKeepAliveEnabled } from './keepAlive'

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
  if (flags & VaporIfFlags.ONCE) {
    const raw = select()
    const i = inChain ? raw : raw ? 0 : -1
    const isEmpty = i < 0
    let branchRender: BlockFn | undefined = isEmpty
      ? undefined
      : inChain
        ? () => render(i)
        : render
    if (
      branchRender &&
      isKeepAliveEnabled &&
      !_insertionParent &&
      hasBranchBit(multiRootMask, i)
    ) {
      const keepAliveCtx = getKeepAliveContext(currentInstance)
      if (keepAliveCtx) branchRender = keepAliveCtx.uncached(branchRender)
    }
    if (isHydrating) {
      hydrationCursor = enterHydrationCursor()
      frag = hydrateOnceIf(
        branchRender,
        hydrateIfBranch(
          !isEmpty && hasBranchBit(multiRootMask, i),
          inChain ? (isEmpty ? ~i : i) : -1,
        ),
      )
    } else {
      frag = branchRender
        ? branchRender()
        : [
            claimUntrackedAnchor(
              __DEV__ ? createComment('if') : createTextNode(),
            ),
          ]
    }
  } else {
    const index = flags >> VaporIfFlags.INDEX_SHIFT
    const keyed = index > 0
    const keyBase = keyed ? index - 1 : 0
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
    if (!inChain) {
      const isMultiRoot = !!multiRootMask
      if (
        isKeepAliveEnabled &&
        isMultiRoot &&
        !(dynamicFragment.__vf & UNCACHED) &&
        dynamicFragment.keepAliveCtx
      ) {
        render = dynamicFragment.keepAliveCtx.uncached(render)
      }
      hydrationCursor = mountIfSingle(
        dynamicFragment,
        select,
        render,
        keyed ? keyBase : render,
        !!noScopeMask,
        isMultiRoot,
      )
    } else {
      hydrationCursor = mountIfChain(
        dynamicFragment,
        select,
        render,
        keyBase,
        noScopeMask,
        multiRootMask,
        isKeepAliveEnabled &&
          multiRootMask &&
          !(dynamicFragment.__vf & UNCACHED)
          ? dynamicFragment.keepAliveCtx
          : null,
      )
    }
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

function mountIfSingle(
  frag: DynamicFragment,
  select: () => any,
  render: BlockFn,
  trueKey: any,
  noScope: boolean,
  isMultiRoot: boolean,
): HydrationCursor {
  let hydrationCursor: HydrationCursor = false
  renderEffect(() => {
    const ok = !!select()
    const key = ok ? trueKey : undefined
    if (isHydrating) {
      hydrationCursor = enterHydrationCursor()
      updateHydratingIf(
        frag,
        hydrateIfBranch(ok && isMultiRoot, -1),
        ok ? render : undefined,
        key,
        ok && noScope,
      )
    } else {
      frag.update(ok ? render : undefined, key, ok && noScope)
    }
  })
  return hydrationCursor
}

function mountIfChain(
  frag: DynamicFragment,
  select: () => any,
  render: BlockFn,
  keyBase: number,
  noScopeMask: IfBranchMask | undefined,
  multiRootMask: IfBranchMask | undefined,
  keepAliveCtx: ReturnType<typeof getKeepAliveContext> | undefined,
): HydrationCursor {
  let hydrationCursor: HydrationCursor = false
  renderEffect(() => {
    const i = select() as number
    const isEmpty = i < 0
    const key = isEmpty ? undefined : keyBase + i
    if (isHydrating) {
      const idx = isEmpty ? ~i : i
      const noScope = !isEmpty && hasBranchBit(noScopeMask, idx)
      const isMultiRoot = !isEmpty && hasBranchBit(multiRootMask, idx)
      const branchRender = isEmpty
        ? undefined
        : isKeepAliveEnabled && keepAliveCtx && isMultiRoot
          ? keepAliveCtx.uncached(() => render(idx))
          : render
      hydrationCursor = enterHydrationCursor()
      updateHydratingIf(
        frag,
        hydrateIfBranch(isMultiRoot, idx),
        branchRender,
        key,
        noScope,
        branchRender === render ? idx : undefined,
      )
    } else {
      const noScope = !isEmpty && hasBranchBit(noScopeMask, i)
      if (
        isKeepAliveEnabled &&
        !isEmpty &&
        keepAliveCtx &&
        hasBranchBit(multiRootMask, i)
      ) {
        if (key !== frag.current) {
          frag.update(
            keepAliveCtx.uncached(() => render(i)),
            key,
            noScope,
          )
        }
      } else {
        frag.update(
          isEmpty ? undefined : render,
          key,
          noScope,
          undefined,
          isEmpty ? undefined : i,
        )
      }
    }
  })
  return hydrationCursor
}
