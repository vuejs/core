import {
  EMPTY_OBJ,
  NO,
  VaporSlotFlags,
  VaporSlotStability,
  extend,
  hasOwn,
  isArray,
  isForwardedSlot,
  isFunction,
  isString,
} from '@vue/shared'
import {
  type Block,
  type BlockFn,
  insert,
  registerNestedVDOMCleanup,
} from './block'
import {
  type FunctionSource,
  type PropsProxyTarget,
  type RawProps,
  getKeysFromRawProps,
  hasAttrFromRawProps,
  resolveFunctionSource,
  resolveSource,
  snapshotRawProps,
} from './componentProps'
import {
  type GenericComponentInstance,
  createInternalObject,
  currentInstance,
  isAsyncWrapper,
} from '@vue/runtime-dom'
import { Dep, trackDep, triggerDep } from '@vue/reactivity'
import type { VaporComponent, VaporComponentInstance } from './component'
import { renderEffect } from './renderEffect'
import {
  insertionAnchor,
  insertionParent,
  resetInsertionState,
} from './insertionState'
import {
  type HydrationCursor,
  captureHydrationCursor,
  enterHydrationCursor,
  hydrateBlock,
  isHydrating,
} from './dom/hydration'
import {
  DynamicFragment,
  SlotFragment,
  type VaporFragment,
  finishBlockCreation,
  isInteropFragment,
  isTransitionContentRoot,
} from './fragment'
import { SLOT_FLATTENED, SLOT_FRAGMENT } from './fragmentFlags'
import {
  currentRenderContext,
  deriveRenderContext,
  deriveSlotBoundary,
  deriveSlotOwner,
  withRenderContext,
} from './renderContext'
import { createElement } from './dom/node'
import { setDynamicProps } from './dom/prop'
import { interopSlotsKey, isInteropEnabled } from './vdomInteropState'
import { isTransitionEnabled, isVaporTransition } from './transition'
import { isAsyncComponentEnabled } from './asyncComponentState'
import { renderWithSlotScopeIds } from './scopeId'
import { setElementScopeIds } from './dom/scopeIdStamp'
import { hydrateSlotContent } from './dom/hydrateFragment'
import { withOnce } from './once'
import { isKeepAliveEnabled } from './keepAlive'

export type RawSlots = Record<string, VaporSlot> & {
  $?: DynamicSlotSource[]
}

// In TypeScript, it is actually impossible to have a record type with only
// specific properties that have a different type from the indexed type.
// This makes our rawSlots shape difficult to satisfy when calling
// `createComponent` - luckily this is not user-facing, so we use intentionally
// wider types to make `createComponent` ergonomic in tests and internal call sites.
export type LooseRawSlots =
  | VaporSlot
  | (Record<string, VaporSlot | DynamicSlotSource[]> & {
      $?: DynamicSlotSource[]
    })

export type StaticSlots = Record<string, VaporSlot>

export type VaporSlot = BlockFn & {
  _?: VaporSlotStability.NON_STABLE
}
export type DynamicSlot = { name: string; fn: VaporSlot; key?: unknown }
export type DynamicSlotFn = () => DynamicSlot | DynamicSlot[]
export type DynamicSlotSource = StaticSlots | DynamicSlotFn

// Kept on the slots object itself: a symbol key is never a slot name.
const slotOwnerKey: unique symbol = Symbol(__DEV__ ? 'Slot owner' : '')
const slotWrappersKey: unique symbol = Symbol(__DEV__ ? 'Slot wrappers' : '')
type OwnedRawSlots = RawSlots & {
  [slotOwnerKey]?: VaporComponentInstance | null
  [slotWrappersKey]?: Map<string, { slot: VaporSlot; wrapped: VaporSlot }>
}

export function normalizeRawSlots(
  rawSlots?: LooseRawSlots | null,
): RawSlots | null | undefined {
  if (!rawSlots) return rawSlots
  // An instance without slots holds the shared empty object and may hand it
  // on (an async wrapper to its inner component). It is no one's slots: an
  // owner registered for it would never be released.
  if (rawSlots === EMPTY_OBJ) return
  const normalized = (
    isFunction(rawSlots) ? { default: rawSlots } : rawSlots
  ) as OwnedRawSlots
  if (normalized[slotOwnerKey] === undefined) {
    normalized[slotOwnerKey] = getScopeOwner()
  }
  return normalized
}

// A dynamic slot descriptor's committed value: the input effect writes it in
// the parent's update order, the isolated source reads it as its `_cache`.
export class SlotSourceCell extends Dep {
  committed: ReturnType<DynamicSlotFn> | undefined = undefined
  next: ReturnType<DynamicSlotFn> | undefined = undefined

  constructor(public source: DynamicSlotFn) {
    super()
  }

  get value(): ReturnType<DynamicSlotFn> | undefined {
    trackDep(this)
    return this.committed
  }
}

/**
 * A dynamic slot descriptor is the parent's expression, like a prop getter:
 * replace each function source with a reader of the cell the input effect
 * commits it to. Slot functions keep their closure semantics. Returns the
 * isolated slots with their cells, or nothing when no source is a function.
 */
export function isolateSlotSources(
  rawSlots: RawSlots,
): [RawSlots, SlotSourceCell[]] | undefined {
  const dynamicSources = rawSlots.$
  if (!dynamicSources) return
  let count = 0
  for (let i = 0; i < dynamicSources.length; i++) {
    if (isFunction(dynamicSources[i])) count++
  }
  if (!count) return
  const cells: SlotSourceCell[] = new Array(count)
  const isolatedSources = dynamicSources.slice()
  for (let i = 0, n = 0; i < dynamicSources.length; i++) {
    const source = dynamicSources[i]
    if (isFunction(source)) {
      const cell = (cells[n++] = new SlotSourceCell(source))
      isolatedSources[i] = isolateSlotSource(cell)
    }
  }
  // the copy carries the owner along
  const isolated = extend({}, rawSlots, { $: isolatedSources }) as RawSlots
  return [isolated, cells]
}

function isolateSlotSource(cell: SlotSourceCell): DynamicSlotFn {
  const isolated: FunctionSource<ReturnType<DynamicSlotFn> | undefined> = () =>
    cell.value
  // readers resolve through the cell instead of a computed of their own
  isolated._cache = cell
  return isolated as DynamicSlotFn
}

export function trackSlots(instance: VaporComponentInstance): void {
  const dep = instance.slotsDep || (instance.slotsDep = new Dep())
  trackDep(dep)
}

export function triggerSlots(instance: VaporComponentInstance): void {
  if (instance.slotsDep) {
    triggerDep(instance.slotsDep)
  }
}

export function initSlots(instance: VaporComponentInstance): void {
  const canRebind = isKeepAliveEnabled && !!instance.inputScope
  const isolated = isolateSlotSources(instance.rawSlots)
  if (isolated) {
    instance.rawSlots = isolated[0]
    instance.slotSources = isolated[1]
    instance.slots = new Proxy(
      canRebind ? { i: instance } : isolated[0],
      canRebind
        ? (rebindableSlotsProxyHandlers as ProxyHandler<any>)
        : dynamicSlotsProxyHandlers,
    ) as any
  } else if (canRebind) {
    instance.slots = new Proxy(
      { i: instance },
      rebindableSlotsProxyHandlers,
    ) as any
  }
}

// the instance whose template authored these slots (see withSlotOwner)
export function getRawSlotsOwner(
  slots: RawSlots | null | undefined,
): VaporComponentInstance | null | undefined {
  return slots ? (slots as OwnedRawSlots)[slotOwnerKey] : undefined
}

function withSlotOwner<T>(slots: OwnedRawSlots, fn: () => T): T {
  const owner = slots[slotOwnerKey]
  if (owner === undefined) {
    return fn()
  }
  return withRenderContext(deriveSlotOwner(currentRenderContext, owner), fn)
}

function getOwnedSlot(
  slots: OwnedRawSlots,
  key: string,
  slot: VaporSlot,
): VaporSlot {
  if (slots[slotOwnerKey] === undefined) {
    return slot
  }
  let wrappers = slots[slotWrappersKey]
  if (!wrappers) {
    slots[slotWrappersKey] = wrappers = new Map()
  }
  const cached = wrappers.get(key)
  if (cached && cached.slot === slot) {
    return cached.wrapped
  }
  const wrapped = ((...args: any[]) =>
    withSlotOwner(slots, () => slot(...args))) as VaporSlot
  wrapped._ = slot._
  wrappers.set(key, { slot, wrapped })
  return wrapped
}

export const dynamicSlotsProxyHandlers: ProxyHandler<RawSlots> = {
  // fall back to Object.prototype so `slots.hasOwnProperty()` works like vdom
  // A wrapper can hand this proxy on as another component's slots. It takes
  // no owner: the slots it resolves already run under the target's.
  get: (target, key: string | symbol) =>
    key === slotOwnerKey
      ? undefined
      : getSlot(target, key as string) || (Object.prototype as any)[key],
  has: (target, key: string) => !!getSlot(target, key),
  getOwnPropertyDescriptor(target, key: string) {
    const slot = getSlot(target, key)
    if (slot) {
      return {
        configurable: true,
        enumerable: true,
        value: slot,
      }
    }
  },
  ownKeys(target) {
    const keys = new Set(Object.keys(target).filter(k => k !== '$'))
    const dynamicSources = target.$
    if (dynamicSources) {
      for (const source of dynamicSources) {
        if (isFunction(source)) {
          const slot = withSlotOwner(target, () => source())
          if (slot) {
            if (isArray(slot)) {
              for (const s of slot) keys.add(String(s.name))
            } else {
              keys.add(String(slot.name))
            }
          }
        } else {
          for (const key of Object.keys(source)) keys.add(key)
        }
      }
    }
    return [...keys]
  },
  set: (_, key) => key === slotOwnerKey,
  deleteProperty: NO,
}

const rebindableSlotsProxyHandlers: ProxyHandler<PropsProxyTarget> = {
  get(target, key: string | symbol) {
    if (key === slotOwnerKey) return undefined
    if (isString(key)) {
      trackSlots(target.i)
      return getSlot(target.i.rawSlots, key) || (Object.prototype as any)[key]
    }
    return (Object.prototype as any)[key]
  },
  has(target, key: string | symbol) {
    if (!isString(key)) return false
    trackSlots(target.i)
    return !!getSlot(target.i.rawSlots, key)
  },
  getOwnPropertyDescriptor(target, key: string | symbol) {
    if (!isString(key)) return
    trackSlots(target.i)
    const slot = getSlot(target.i.rawSlots, key)
    if (slot) {
      return {
        configurable: true,
        enumerable: true,
        value: slot,
      }
    }
  },
  ownKeys(target) {
    trackSlots(target.i)
    return dynamicSlotsProxyHandlers.ownKeys!(target.i.rawSlots)
  },
  set: (_, key) => key === slotOwnerKey,
  deleteProperty: NO,
}

// Component slot sources read committed cells; native elements pass a resolver
// to cache their raw dynamic sources.
export function getSlot(
  target: RawSlots,
  key: string,
  resolveDynamicSource?: (source: DynamicSlotFn) => ReturnType<DynamicSlotFn>,
): VaporSlot | undefined {
  const slot = resolveSlot(target, key, resolveDynamicSource)
  if (slot) {
    return getOwnedSlot(target, key, isFunction(slot) ? slot : slot.fn)
  }
}

function resolveSlot(
  target: RawSlots,
  key: string,
  resolveDynamicSource?: (source: DynamicSlotFn) => ReturnType<DynamicSlotFn>,
): VaporSlot | DynamicSlot | undefined {
  if (key === '$') return
  const dynamicSources = target.$
  if (dynamicSources) {
    let i = dynamicSources.length
    let source: DynamicSlotSource
    while (i--) {
      source = dynamicSources[i]
      if (isFunction(source)) {
        const slot = withSlotOwner(target, () =>
          resolveDynamicSource
            ? resolveDynamicSource(source as DynamicSlotFn)
            : (source as DynamicSlotFn)(),
        )
        if (slot) {
          if (isArray(slot)) {
            for (let j = slot.length - 1; j >= 0; j--) {
              if (String(slot[j].name) === key) {
                return slot[j]
              }
            }
          } else if (String(slot.name) === key) {
            return slot
          }
        }
      } else if (hasOwn(source, key)) {
        return source[key]
      }
    }
  }
  if (hasOwn(target, key)) {
    return target[key]
  }
}

/**
 * Get the effective slot instance for accessing rawSlots and scopeId.
 * Prefers the slot owner (if inside a slot), falls back to currentInstance.
 */
export function getScopeOwner(): VaporComponentInstance | null {
  return (currentRenderContext.slotOwner ||
    currentInstance) as VaporComponentInstance | null
}

function getSlotProp(rawProps: RawProps, key: string): unknown {
  if (key === '$') return
  const sources = rawProps.$
  if (sources) {
    let i = sources.length
    while (i--) {
      const source = sources[i]
      const dynamic = isFunction(source)
      const props = dynamic ? resolveFunctionSource(source) : source
      if (props && hasOwn(props, key)) {
        return dynamic ? props[key] : resolveSource(props[key])
      }
    }
  }
  return hasOwn(rawProps, key)
    ? resolveSource(rawProps[key])
    : (Object.prototype as any)[key]
}

// Forwarded props must be copied before normalizeProps writes to them.
// Resolved on first use: in Node, @vue/runtime-dom's CJS build does not export createInternalObject.
let slotPropsProto: object | undefined
export const getSlotPropsProto = (): object =>
  slotPropsProto ||
  (slotPropsProto = Object.getPrototypeOf(createInternalObject()))

const slotPropsProxyHandlers: ProxyHandler<RawProps> = {
  get: getSlotProp,
  has: hasAttrFromRawProps,
  ownKeys: getKeysFromRawProps,
  getPrototypeOf: getSlotPropsProto,
  getOwnPropertyDescriptor(target, key: string) {
    if (hasAttrFromRawProps(target, key)) {
      return {
        configurable: true,
        enumerable: true,
        get: () => getSlotProp(target, key),
      }
    }
  },
}

export function createSlot(
  name: string | (() => string) = 'default',
  rawProps?: RawProps | null,
  fallback?: VaporSlot,
  flags: number = 0,
): Block {
  const _insertionParent = insertionParent
  const _insertionAnchor = insertionAnchor
  if (!isHydrating) resetInsertionState()
  let hydrationCursor: HydrationCursor | null = null

  const instance = getScopeOwner()!
  const initialRawSlots = instance.rawSlots
  const canRebind = isKeepAliveEnabled && !!instance.inputScope
  // vdom flattens the slot fragment at a root position of a Transition's or
  // TransitionGroup's content into its children: the slotted id is gone with
  // it, and a Transition's child is its root
  const contentRoot =
    isTransitionEnabled && isTransitionContentRoot(_insertionParent)
  const flattened =
    contentRoot && isVaporTransition(currentInstance!.type as VaporComponent)
      ? SLOT_FLATTENED
      : 0
  const scopeId =
    !(flags & VaporSlotFlags.NO_SLOTTED) &&
    !contentRoot &&
    instance.type.__scopeId
  // The outlet's id cell: its own `-s` id merged onto the outer slot context,
  // so forwarded slot content accumulates every level's ids (VDOM
  // processFragment concat semantics).
  const outerSlotScopeIds = currentRenderContext.slotScopeIds
  const slotScopeIds = scopeId
    ? outerSlotScopeIds
      ? [...outerSlotScopeIds, `${scopeId}-s`]
      : [`${scopeId}-s`]
    : outerSlotScopeIds
  const once = !!(flags & VaporSlotFlags.ONCE)
  const slotProps = rawProps
    ? new Proxy(
        once ? snapshotRawProps(rawProps) : rawProps,
        slotPropsProxyHandlers,
      )
    : EMPTY_OBJ
  let fragment: VaporFragment
  let isCustomElementSlot = false
  // Only a forwarded root is content of the enclosing outlet: it reports its
  // validity flips there, like a slot-root v-if. Any other outlet is on its
  // own: nothing inside it reports to, or renders the fallback of, an
  // enclosing outlet.
  const ctx = currentRenderContext
  const boundary = isForwardedSlot(flags) ? ctx.slotBoundary : null
  // The outlet's own cell: late renders (fallbacks, branch switches) run
  // under it rather than the ambient context.
  const outletCtx = deriveRenderContext(
    ctx,
    ctx.slotOwner,
    boundary,
    slotScopeIds,
    ctx.suspense,
  )
  const interopSlotsSource =
    isInteropEnabled && (initialRawSlots as any)[interopSlotsKey]
  if (interopSlotsSource) {
    if (isHydrating) hydrationCursor = enterHydrationCursor()
    // the interop slot captures the cell as the base patch context for the
    // vdom-rendered content
    fragment = withRenderContext(outletCtx, () =>
      instance.appContext.vdom!.slot(
        interopSlotsSource,
        name,
        slotProps,
        instance,
        {
          fallback,
          flags,
          adoptAnchor: _insertionAnchor,
          insertionParent: _insertionParent,
        },
      ),
    )
  } else {
    // renderVDOMSlot wraps its fallback from flags itself, so only the
    // non-interop paths wrap here.
    if (once && fallback) {
      const originalFallback = fallback
      fallback = (...args: any[]) => withOnce(() => originalFallback(...args))
    }
    if (isHydrating) hydrationCursor = captureHydrationCursor()
    // A definition that resolves to another async wrapper mounts that wrapper
    // with the custom element callback, so its inner reads `ce` from it.
    const ce =
      (instance as GenericComponentInstance).ce ||
      (isAsyncComponentEnabled &&
        instance.parent &&
        isAsyncWrapper(instance.parent) &&
        instance.parent.ce)
    // Only shadow DOM needs a native <slot> for projection. Without a shadow
    // root the host hands its light DOM children over as static slots, so the
    // outlet resolves them like any other slot.
    isCustomElementSlot = !!(ce && ce._hasShadowRoot())
    // A native <slot> hands fallback to the browser, so there is nothing for
    // a SlotFragment to arbitrate, and nothing inside it is slot content.
    // A forwarded root under a boundary reports its validity flips to the
    // enclosing outlet through its SlotFragment; the rest is static analysis
    // of local fallback reachability, boundary or not.
    const needsSlotFragment =
      !isCustomElementSlot &&
      (!!boundary ||
        (canRebind && !!fallback) ||
        shouldUseSlotFragment(initialRawSlots, name, fallback))
    // Fast path: DynamicFragment is enough, but hydration still enters the
    // slot boundary so it can own the SSR close marker.
    const outlet: DynamicFragment = withRenderContext(
      isCustomElementSlot ? deriveSlotBoundary(outletCtx, null) : outletCtx,
      () =>
        needsSlotFragment
          ? new SlotFragment(
              flags,
              _insertionAnchor,
              _insertionParent,
              flattened,
            )
          : new DynamicFragment(
              SLOT_FRAGMENT | flattened,
              __DEV__ ? 'slot' : undefined,
              false,
              false,
              _insertionAnchor,
              _insertionParent,
            ),
    )
    const slotFragment = needsSlotFragment
      ? (outlet as SlotFragment)
      : undefined
    fragment = outlet

    const isDynamicName = isFunction(name)

    const renderSlot = () => {
      // in custom element mode, render <slot/> as an actual slot outlet so
      // the shadow root projects light DOM content natively. The outlet is
      // created once: a dynamic name is read inside the prop effect rather
      // than re-running this function, which would pile up orphan outlets
      // and fallbacks.
      if (isCustomElementSlot) {
        const el = createElement('slot')
        // the outlet is an element of the owner's own template, so it carries
        // the owner's own scope id plus the ids of the enclosing slot context
        // it renders under - the same pair vdom writes on the native `<slot>`
        // vnode. Its own `-s` id scopes its content, not the outlet itself.
        const ownScopeId = instance.type.__scopeId
        if (ownScopeId) el.setAttribute(ownScopeId, '')
        if (outerSlotScopeIds) setElementScopeIds(el, outerSlotScopeIds)
        const setSlotProps = () => {
          const slotName = isFunction(name) ? name() : name
          setDynamicProps(el, [
            slotProps,
            slotName !== 'default' ? { name: slotName } : {},
          ])
        }
        // Native slot outlets have no component boundary to snapshot props, so
        // v-once applies here by skipping the reactive prop effect.
        if (once) setSlotProps()
        else renderEffect(setSlotProps)
        if (fallback) {
          const fallbackFn = fallback
          // The fallback renders outside update(), so restore the outlet's
          // context explicitly.
          withRenderContext(outlet.ctx, () => {
            const block = isHydrating ? hydrateBlock(fallbackFn) : fallbackFn()
            insert(block, el)
            registerNestedVDOMCleanup(block)
          })
        }
        fragment.nodes = el
        return
      }

      const rawSlots = canRebind
        ? (trackSlots(instance), instance.rawSlots)
        : initialRawSlots
      // Static slots are never replaced, so the outlet calls them under their
      // owner itself. Dynamic sources go through the wrapper `$slots` hands out:
      // its identity is what tells every outlet that a slot was replaced.
      const staticOnly = !rawSlots.$
      const slotName = isFunction(name) ? name() : name
      const resolvedSlot = resolveSlot(rawSlots, slotName)
      const slot = resolvedSlot
        ? staticOnly
          ? (resolvedSlot as VaporSlot)
          : getOwnedSlot(
              rawSlots,
              slotName,
              isFunction(resolvedSlot) ? resolvedSlot : resolvedSlot.fn,
            )
        : undefined
      const render = slot ? getBoundSlot(slot, rawSlots, staticOnly) : undefined
      let key: any
      if (
        resolvedSlot &&
        !isFunction(resolvedSlot) &&
        hasOwn(resolvedSlot, 'key')
      ) {
        if (canRebind) {
          // Pair the slot key with the current rawSlots identity so a cache hit
          // from another call site with the same dynamic key still updates.
          if (
            rawSlots !== lastKeyRawSlots ||
            resolvedSlot.key !== lastSlotKey
          ) {
            lastKeyRawSlots = rawSlots
            lastSlotKey = resolvedSlot.key
            slotKeyToken = {}
          }
          key = slotKeyToken
        } else {
          key = resolvedSlot.key
        }
      } else {
        key = render || fallback
      }
      // Transition keys the outlet's branches by the slot's name
      if (isTransitionEnabled) outlet.slotName = slotName
      if (slotFragment) {
        slotFragment.updateSlot(render, fallback, key)
      } else {
        // When no slot render exists, the fast path hands fallback to the
        // DynamicFragment; during hydration it owns the slot SSR range, so
        // empty dynamic roots get its close marker.
        if (isHydrating) {
          hydrateSlotContent(outlet, render || fallback, key)
        } else {
          outlet.update(render || fallback, key)
        }
      }
    }

    let lastKeyRawSlots: RawSlots | undefined
    let lastSlotKey: unknown
    let slotKeyToken: object | undefined
    let cachedSlot: VaporSlot | undefined
    let cachedRawSlots: RawSlots | undefined
    let cachedBoundSlot: VaporSlot | undefined
    const getBoundSlot = (
      slot: VaporSlot,
      rawSlots: RawSlots,
      staticOnly: boolean,
    ): VaporSlot => {
      if (
        slot !== cachedSlot ||
        (canRebind && staticOnly && rawSlots !== cachedRawSlots)
      ) {
        cachedSlot = slot
        if (canRebind) cachedRawSlots = rawSlots
        // Re-establishes the outlet cell (interop may invoke the slot outside
        // the fragment's render seam) and catches up out-of-window content.
        cachedBoundSlot = () => {
          const render = () =>
            once ? withOnce(() => slot(slotProps)) : slot(slotProps)
          const owned = staticOnly
            ? () => withSlotOwner(rawSlots, render)
            : render
          return renderWithSlotScopeIds(slotScopeIds, owned)
        }
      }
      return cachedBoundSlot!
    }

    // dynamic slot name, dynamicSlots, or KeepAlive rebindable component
    if (
      !once &&
      !isCustomElementSlot &&
      (canRebind || isDynamicName || initialRawSlots.$)
    ) {
      renderEffect(renderSlot)
    } else {
      renderSlot()
    }
  }

  if (isHydrating && isInteropEnabled && isInteropFragment(fragment)) {
    fragment.hydrate!()
  }

  // Custom-element outlets assign their native <slot> directly instead of
  // rendering through update(), so they still need this initial insertion even
  // after adopting the template anchor.
  finishBlockCreation(
    fragment,
    fragment.anchor,
    hydrationCursor,
    _insertionParent,
    _insertionAnchor,
    isCustomElementSlot,
  )

  return fragment
}

function shouldUseSlotFragment(
  rawSlots: RawSlots,
  name: string | (() => string),
  fallback: VaporSlot | undefined,
): boolean {
  // Without fallback, there is no fallback branch to track.
  if (!fallback) return false

  // No slots means fallback is the only possible branch.
  if (rawSlots === EMPTY_OBJ) return false

  // Dynamic names and dynamic slot sources still need runtime resolution.
  if (isFunction(name) || rawSlots.$) return true

  // Raw resolution only: the stability marker lives on the raw function.
  const slot = resolveSlot(rawSlots, name)
  // No matching static slot means fallback is the only possible branch.
  if (!slot) return false

  // Non-stable slot content can become invalid, making fallback reachable.
  return (isFunction(slot) ? slot : slot.fn)._ === VaporSlotStability.NON_STABLE
}
