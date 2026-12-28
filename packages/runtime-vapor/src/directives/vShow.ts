import {
  MismatchTypes,
  type VNode,
  type VShowElement,
  logMismatchError,
  vShowHidden,
  vShowOriginalDisplay,
  warn,
  warnPropMismatch,
} from '@vue/runtime-dom'
import { hasOwn, isArray, isString, parseStringStyle } from '@vue/shared'
import { onScopeDispose, setActiveSub } from '@vue/reactivity'
import { renderEffect } from '../renderEffect'
import {
  type RootChainVisitor,
  type VaporComponentInstance,
  getRootElement,
  registerRootHook,
  staleRootHooks,
} from '../component'
import {
  type Block,
  type TransitionBlock,
  VShowFlags,
  type VaporTransitionHooks,
  isValidBlock,
} from '../block'
import { endsRootChain, isSlotOutletFragment } from '../fragment'
import { isHydrating } from '../dom/hydration'
import { registerVShowStyleHydration } from '../dom/prop'
import { isInteropEnabled } from '../vdomInteropState'
import {
  hydrateInteropVShowDisplay,
  isInteropVShowPending,
  setInteropVShow,
} from '../vdomInterop'
import { isTransitionEnabled } from '../transition'
import { isSuspenseEnabled } from '../suspense'
import { isKeepAliveEnabled } from '../keepAlive'
import { enableVShow } from '../vShowState'

/**
 * v-show is root-inherited state: it lands on the effective root element of
 * `target`, and any producer on the root chain (dynamic fragment branch,
 * interop subtree, pending async setup) can replace that root later. `apply`
 * resolves the root through the shared chain walker and registers itself on
 * every producer it passes, so a replacement root re-enters `apply` and
 * registers the producers inside it in turn.
 */
export function applyVShow(
  target: Block,
  source: () => any,
  display?: string,
): void {
  enableVShow()
  if (target instanceof Element) {
    // nothing on the chain can replace an element
    let ran = false
    renderEffect(() => {
      setDisplay(
        target as VShowElement,
        source(),
        undefined,
        ran,
        display,
        undefined,
      )
      ran = true
    })
    return
  }
  let value: unknown
  let transition: VaporTransitionHooks | undefined
  // the chain ends in content that does not exist yet; not a shape warning
  let unresolved = false
  // a slot outlet is a fragment root in vdom: nothing for v-show to land on
  let slotRoot = false
  // the binding has run once: later runs update the root, a producer's
  // re-entry initializes the root it rendered
  let ran = false
  // ...unless that root is a kept-alive component back from the cache with
  // the state this binding left on it (vdom re-patches it: `updated`)
  let updating: boolean | undefined
  // the vdom component whose hydrated root this binding lands on
  let hydratedVNode: VNode | undefined
  // pending async setups this binding already waits on
  let pendingSetups: WeakSet<VaporComponentInstance> | undefined
  let disposed = false

  const visitor: RootChainVisitor = {
    onComponent(instance) {
      if (__DEV__) registerRootHook((instance.hmrRootHooks ||= []), apply)
      if (
        __FEATURE_SUSPENSE__ &&
        isSuspenseEnabled &&
        instance.asyncDep &&
        !instance.asyncResolved
      ) {
        // the block exists only after setup settles; its mount runs `bm`
        // before insertion
        if (!(pendingSetups ||= new WeakSet()).has(instance)) {
          pendingSetups.add(instance)
          ;(instance.bm ||= []).push(() => apply(instance.block))
        }
        unresolved = true
        return true
      }
      if (instance.isDeactivated) updating = true
    },
    onDynamicFragment(frag) {
      if (endsRootChain(frag)) return (slotRoot = true)
      registerRootHook((frag.bm ||= []), apply)
    },
  }
  if (isInteropEnabled) {
    visitor.onInteropFragment = frag => {
      if (isSlotOutletFragment(frag)) return (slotRoot = true)
      if (frag.vnode) {
        setInteropVShow(frag, apply)
        if (isHydrating) hydratedVNode = frag.vnode
      }
      if (isTransitionEnabled && frag.$transition) transition = frag.$transition
      // vdom patches the content first, then notifies through `u`
      registerRootHook((frag.u ||= []), apply)
      if (!isValidBlock(frag.nodes)) unresolved = true
    }
  }

  const apply = (nodes: Block, update?: boolean) => {
    if (disposed) return
    transition = undefined
    unresolved = slotRoot = false
    updating = update
    const root = getRootElement(nodes, visitor)
    if (root) {
      setDisplay(
        root as VShowElement,
        value,
        transition,
        updating,
        display,
        hydratedVNode,
      )
    } else if (__DEV__ && (slotRoot || (!unresolved && isValidBlock(nodes)))) {
      warn(
        `v-show used on component with non-single-element root node ` +
          `and will be ignored.`,
      )
    }
    hydratedVNode = undefined
  }

  if (isKeepAliveEnabled) {
    // A kept-alive root chain outlives the branch render that bound it: the
    // hooks left there neither apply nor hold a frozen value.
    onScopeDispose(() => {
      disposed = true
      value = undefined
      staleRootHooks.add(apply)
    }, true)
  }
  renderEffect(() => {
    value = source()
    apply(target, ran)
    ran = true
  })
}

function setDisplay(
  el: VShowElement,
  value: unknown,
  transition: VaporTransitionHooks | undefined,
  updating: boolean | undefined,
  authored: string | undefined,
  hydratedVNode: VNode | undefined,
): void {
  const hidden = !value
  if (!(vShowOriginalDisplay in el)) {
    if (isHydrating) registerVShowStyleHydration(hydrateVShowDisplay)
    // First touch, before insertion: only record the display state and
    // mark the element as v-show-owned. The renderer owns enter on insert
    // (vdom's directive beforeMount/mounted role), so no transition runs.
    ;(el as TransitionBlock).$vshow! |= VShowFlags.APPLIED
    const display = el.style.display
    el[vShowOriginalDisplay] = display === 'none' ? '' : display
    // the server's `display: none` replaced the display the style authors:
    // a bound style hydrated first (v-show binds after the element's dynamic
    // children or a component's render), a literal one never binds
    if (isHydrating && display === 'none') {
      hydrateVShowDisplay(el, true, authored)
      if (isInteropEnabled && hydratedVNode) {
        hydrateInteropVShowDisplay(el, hydratedVNode)
      }
    }
    writeDisplay(el, value)
    return
  }

  const flags = (el as TransitionBlock).$vshow!
  if ((flags & VShowFlags.LEAVING ? true : el[vShowHidden]) === hidden) return

  // The VDOM mounted hook owns enter until Suspense releases the root.
  if (isInteropEnabled && isInteropVShowPending(el)) {
    writeDisplay(el, value)
    return
  }

  const $transition = isTransitionEnabled
    ? (el as TransitionBlock).$transition || transition
    : undefined
  if (updating) {
    ;(el as TransitionBlock).$vshow! &= ~(
      VShowFlags.MOUNT_SHOWN | VShowFlags.MOUNT_HIDDEN
    )
    if ($transition) {
      const prevSub = setActiveSub()
      try {
        if (value) {
          // cancels a running hide, whose done callback hides the element
          $transition.beforeEnter(el)
          writeDisplay(el, true)
          $transition.enter(el)
        } else if (el.isConnected) {
          // like vdom, hidden only once the leave ends: a style patch
          // meanwhile must not write display: none
          ;(el as TransitionBlock).$vshow! |= VShowFlags.LEAVING
          $transition.leave(el, () => writeDisplay(el, false))
        } else {
          // detached (e.g. deactivated): nothing to animate
          writeDisplay(el, false)
        }
      } finally {
        setActiveSub(prevSub)
      }
      return
    }
  } else if (value) {
    // Another v-show reaching the element before insertion (vdom's
    // beforeMount): a shown transition root stays as the first one left it,
    // the renderer still enters it on insert. Shown with no hooks yet, the
    // Transition that attaches them re-hides it.
    ;(el as TransitionBlock).$vshow! |= VShowFlags.MOUNT_SHOWN
    if ($transition) return
  }
  writeDisplay(el, value)
}

function writeDisplay(el: VShowElement, value: unknown): void {
  ;(el as TransitionBlock).$vshow! &= ~VShowFlags.LEAVING
  el[vShowHidden] = !value
  if (isHydrating) {
    // the SSR display state only counts as a mismatch when it disagrees
    // with the client value in either direction
    const hidden = el.style.display === 'none'
    if (!value === hidden) return
    if (__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) {
      const expected = value ? el[vShowOriginalDisplay]! : 'none'
      if (
        warnPropMismatch(
          el,
          'style',
          MismatchTypes.STYLE,
          `display: ${el.style.display}`,
          expected ? `display: ${expected}` : false,
        )
      ) {
        logMismatchError()
      }
    }
  }
  el.style.display = value ? el[vShowOriginalDisplay]! : 'none'
}

// Hydration skips the style patch, so mirror the client's v-show bookkeeping:
// the client style's display is what v-show restores when shown. Set after
// v-show, the style records it as patchStyle does; a v-show bound after the
// style reads it as on mount, where `display: none` restores nothing.
export function hydrateVShowDisplay(
  el: any,
  vShowBoundLast = false,
  authored?: string,
): void {
  if (vShowOriginalDisplay in el) {
    const style = hasOwn(el, '$sty') ? el.$sty : el.$root && el.$root().sty
    let display = isString(style)
      ? parseStringStyle(style).display
      : style && style.display
    if (display == null) display = authored
    if (isArray(display)) display = display[display.length - 1]
    const value =
      display == null ? '' : String(display).replace(/\s*!important$/i, '')
    ;(el as VShowElement)[vShowOriginalDisplay] =
      vShowBoundLast && value === 'none' ? '' : value
  }
}
