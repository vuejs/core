import type { Block, BlockFn } from './block'
import {
  type HydrationCursor,
  enterHydrationCursor,
  hydrateIfBranch,
  isHydrating,
} from './dom/hydration'
import {
  insertionAnchor,
  insertionParent,
  resetInsertionState,
} from './insertionState'
import {
  DynamicEffect,
  DynamicFragment,
  finishBlockCreation,
  resolveFragmentAnchor,
} from './fragment'
import { EVER_UPDATED, UNCACHED } from './fragmentFlags'
import { hydrateOnceIf, updateHydratingIf } from './dom/hydrateFragment'
import { VaporIfFlags } from '@vue/shared'
import { currentInstance } from '@vue/runtime-dom'
import { getKeepAliveContext, isKeepAliveEnabled } from './keepAlive'
import { inOnce } from './once'

export type IfBranchMask = number | number[]

function hasBranchBit(mask: IfBranchMask | undefined, i: number): boolean {
  return !!(mask && (typeof mask === 'number' ? mask : mask[i >> 5]) & (1 << i))
}

class IfEffect extends DynamicEffect {
  sel: () => any
  ren: BlockFn
  ifFlags: number
  ns: IfBranchMask | undefined
  mr: IfBranchMask | undefined
  hc?: HydrationCursor

  constructor(
    frag: DynamicFragment,
    sel: () => any,
    ren: BlockFn,
    ifFlags: number,
    ns: IfBranchMask | undefined,
    mr: IfBranchMask | undefined,
  ) {
    super(frag)
    this.sel = sel
    this.ren = ren
    this.ifFlags = ifFlags
    this.ns = ns
    if (isHydrating || isKeepAliveEnabled) this.mr = mr
  }

  render(): void {
    const frag = this.frag
    const ifFlags = this.ifFlags
    const inChain = !!(ifFlags & VaporIfFlags.CHAIN)
    const index = ifFlags >> VaporIfFlags.INDEX_SHIFT
    const raw = this.sel()
    const i = inChain ? (raw as number) : raw ? 0 : -1
    const ok = i >= 0
    const key = ok ? (index > 0 ? index - 1 : 0) + i : undefined
    if (!isHydrating && key === frag.current) {
      frag.__vf |= EVER_UPDATED
      return
    }
    const ren = this.ren
    const noScope = ok && hasBranchBit(this.ns, i)
    const isMultiRoot =
      ok && (isHydrating || isKeepAliveEnabled) && hasBranchBit(this.mr, i)
    const keepAliveCtx =
      isKeepAliveEnabled &&
      isMultiRoot &&
      !(frag.__vf & UNCACHED) &&
      frag.keepAliveCtx
    const branchRender = !ok
      ? undefined
      : keepAliveCtx
        ? keepAliveCtx.uncached(() => ren(i))
        : ren
    if (isHydrating) {
      this.hc = enterHydrationCursor()
      updateHydratingIf(
        frag,
        hydrateIfBranch(isMultiRoot, inChain ? (ok ? i : ~i) : -1),
        branchRender,
        key,
        noScope,
        i,
      )
    } else {
      frag.update(branchRender, key, noScope, undefined, i)
    }
  }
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
    let run: (() => Block) | undefined
    if (!isEmpty) {
      run = () => render(i)
      if (
        isKeepAliveEnabled &&
        !_insertionParent &&
        hasBranchBit(multiRootMask, i)
      ) {
        const keepAliveCtx = getKeepAliveContext(currentInstance)
        if (keepAliveCtx) run = keepAliveCtx.uncached(run)
      }
    }
    if (isHydrating) {
      hydrationCursor = enterHydrationCursor()
      frag = hydrateOnceIf(
        run,
        hydrateIfBranch(
          !isEmpty && hasBranchBit(multiRootMask, i),
          inChain ? (isEmpty ? ~i : i) : -1,
        ),
      )
    } else {
      frag = run
        ? run()
        : [resolveFragmentAnchor(undefined, __DEV__ ? 'if' : undefined)]
    }
  } else {
    const dynamicFragment = new DynamicFragment(
      0,
      __DEV__ ? 'if' : undefined,
      flags >> VaporIfFlags.INDEX_SHIFT > 0,
      !!(flags & VaporIfFlags.SLOT_ROOT),
      _insertionAnchor,
      _insertionParent,
    )
    anchor = dynamicFragment.anchor
    frag = dynamicFragment
    const effect = new IfEffect(
      dynamicFragment,
      select,
      render,
      flags,
      noScopeMask,
      multiRootMask,
    )
    effect.run()
    if (isHydrating) {
      hydrationCursor = effect.hc || false
      effect.hc = undefined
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
