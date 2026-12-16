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

// The position in its chain of the branch a hydrating `createIf` renders when
// its condition holds: a short `v-else-if` chain compiles to nested calls, and
// the call whose false branch is the rest of the chain (`ELSE_IF`) sets it just
// before running that branch, whose first statement is the next call.
let nextChainPosition = 0

export function createIf(
  condition: () => any,
  b1: BlockFn,
  b2?: BlockFn,
  // Default flags encode true single-root + false empty, matching the compiler's
  // only omitted-flags case.
  flags: number = VaporBlockShape.SINGLE_ROOT,
): Block {
  const _insertionParent = insertionParent
  const _insertionAnchor = insertionAnchor
  if (!isHydrating) resetInsertionState()
  let position = 0
  let inChain = false
  if (isHydrating) {
    position = nextChainPosition
    nextChainPosition = 0
    inChain = position > 0 || !!b2
  }
  let hydrationCursor: HydrationCursor = false
  let anchor: Node | undefined

  let frag: Block
  if (flags & VaporIfFlags.ONCE) {
    const ok = condition()
    let render = ok ? b1 : b2
    const branchShape = decodeIfShape(flags, ok)
    const isMultiRoot = branchShape === VaporBlockShape.MULTI_ROOT
    if (render && isKeepAliveEnabled && !_insertionParent && isMultiRoot) {
      const keepAliveCtx = getKeepAliveContext(currentInstance)
      if (keepAliveCtx) render = keepAliveCtx.uncached(render)
    }
    if (isHydrating) {
      hydrationCursor = enterHydrationCursor()
      const branch =
        branchShape === VaporBlockShape.ELSE_IF
          ? ((nextChainPosition = position + 1), null)
          : hydrateIfBranch(
              isMultiRoot,
              inChain ? (ok ? position : position + 1) : -1,
            )
      frag = hydrateOnceIf(render, branch)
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
    // DynamicFragment should be keyed for correct transition behavior
    // and KeepAlive cache identity. The encoded value is index + 1, so 0 is
    // the unkeyed sentinel and source index 0 becomes encoded index 1.
    const index = flags >> VaporIfFlags.INDEX_SHIFT
    const keyed = index > 0
    const keyBase = keyed ? (index - 1) * 2 : 0
    const trackSlotBoundary = !!(flags & VaporIfFlags.SLOT_ROOT)
    const dynamicFragment = new DynamicFragment(
      LAZY_ANCHOR,
      __DEV__ ? 'if' : undefined,
      keyed,
      trackSlotBoundary,
      _insertionAnchor,
      _insertionParent,
    )
    frag = dynamicFragment
    const keepAliveCtx =
      isKeepAliveEnabled && !(dynamicFragment.__vf & UNCACHED)
        ? dynamicFragment.keepAliveCtx
        : null
    if (keepAliveCtx) {
      if (decodeIfShape(flags, true) === VaporBlockShape.MULTI_ROOT) {
        b1 = keepAliveCtx.uncached(b1)
      }
      if (b2 && decodeIfShape(flags, false) === VaporBlockShape.MULTI_ROOT) {
        b2 = keepAliveCtx.uncached(b2)
      }
    }
    renderEffect(() => {
      const ok = condition()
      const render = ok ? b1 : b2
      const key = keyed ? keyBase + (ok ? 0 : 1) : undefined
      const noScope = isNoScopeBranch(flags, ok)
      if (isHydrating) {
        const branchShape = decodeIfShape(flags, ok)
        hydrationCursor = enterHydrationCursor()
        const branch =
          branchShape === VaporBlockShape.ELSE_IF
            ? ((nextChainPosition = position + 1), null)
            : hydrateIfBranch(
                branchShape === VaporBlockShape.MULTI_ROOT,
                inChain ? (ok ? position : position + 1) : -1,
              )
        updateHydratingIf(dynamicFragment, branch, render, key, noScope)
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

function decodeIfShape(shape: number, ok: boolean): VaporBlockShape {
  return ((shape >> (ok ? 0 : 2)) & 0b11) as VaporBlockShape
}

function isNoScopeBranch(flags: number, ok: boolean): boolean {
  return !!(
    flags & (ok ? VaporIfFlags.TRUE_NO_SCOPE : VaporIfFlags.FALSE_NO_SCOPE)
  )
}
