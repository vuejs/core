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
} from '@vue/shared'
import {
  type Block,
  type BlockFn,
  findBlockBoundary,
  getBlockFirstNode,
  insert,
  registerNestedVDOMCleanup,
} from './block'
import {
  type FunctionSource,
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
  restoreCurrentInstance,
  setCurrentInstance,
} from '@vue/runtime-dom'
import { Dep, getCurrentScope, onScopeDispose, trackDep } from '@vue/reactivity'
import type { VaporComponent, VaporComponentInstance } from './component'
import { RenderEffect, renderEffect } from './renderEffect'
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
  isTransitionContentRoot,
  resolveFragmentAnchor,
} from './fragment'
import { SLOT_FLATTENED, SLOT_FRAGMENT, SLOT_STATIC } from './fragmentFlags'
import {
  currentRenderContext,
  deriveRenderContext,
  deriveSlotOwner,
  setRenderContext,
  withRenderContext,
} from './renderContext'
import { createElement } from './dom/node'
import { setDynamicProps } from './dom/prop'
import { interopSlotsKey, isInteropEnabled } from './vdomInteropState'
import { isTransitionEnabled, isVaporTransition } from './transition'
import { isAsyncComponentEnabled } from './asyncComponentState'
import { getCurrentScopeIds } from './scopeId'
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
  [slotOwnerKey]?: GenericComponentInstance | null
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

function unwrapSlots(target: any): RawSlots {
  if (target.slotsDep) {
    trackDep(target.slotsDep)
    return target.rawSlots
  }
  return target
}

function getSlotsHost(
  instance: VaporComponentInstance,
): VaporComponentInstance {
  const parent = instance.parent as VaporComponentInstance | null
  return parent && parent.slotsDep && instance.slots === parent.slots
    ? parent
    : instance
}

export function initRebindableSlots(instance: VaporComponentInstance): void {
  instance.slotsDep = new Dep()
  instance.slots = new Proxy(instance as any, dynamicSlotsProxyHandlers) as any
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
  let cells: SlotSourceCell[] | undefined
  let isolatedSources: DynamicSlotSource[] | undefined
  for (let i = 0; i < dynamicSources.length; i++) {
    const source = dynamicSources[i]
    if (isFunction(source)) {
      const cell = new SlotSourceCell(source)
      ;(cells || (cells = [])).push(cell)
      const isolated: FunctionSource<
        ReturnType<DynamicSlotFn> | undefined
      > = () => cell.value
      // readers resolve through the cell instead of a computed of their own
      isolated._cache = cell
      ;(isolatedSources || (isolatedSources = dynamicSources.slice()))[i] =
        isolated as DynamicSlotFn
    }
  }
  // the copy carries the owner along
  if (cells) return [extend({}, rawSlots, { $: isolatedSources }), cells]
}

export function initSlots(instance: VaporComponentInstance): void {
  const isolated = isolateSlotSources(instance.rawSlots)
  if (isolated) {
    instance.rawSlots = isolated[0]
    instance.slotSources = isolated[1]
    instance.slots = new Proxy(isolated[0], dynamicSlotsProxyHandlers)
  }
  if (isKeepAliveEnabled) {
    if (instance.inputScope) {
      initRebindableSlots(instance)
    } else if (isAsyncComponentEnabled) {
      const parent = instance.parent as VaporComponentInstance | null
      if (
        parent &&
        parent.slotsDep &&
        isAsyncWrapper(parent) &&
        instance.rawSlots === parent.rawSlots
      ) {
        instance.slots = parent.slots
      }
    }
  }
}

export function rebindSlots(
  instance: VaporComponentInstance | undefined,
  rawSlots?: LooseRawSlots | null,
): [RawSlots, SlotSourceCell[] | undefined] {
  const normalized = normalizeRawSlots(rawSlots) || EMPTY_OBJ
  const isolated = isolateSlotSources(normalized)
  const next = isolated ? isolated[0] : normalized
  const cells = isolated ? isolated[1] : undefined
  if (instance) {
    instance.nextRawSlots = next
    instance.slotSources = cells
  }
  return [next, cells]
}

// the instance whose template authored these slots (see withSlotOwner)
export function getRawSlotsOwner(
  slots: RawSlots | null | undefined,
): GenericComponentInstance | null | undefined {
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
  if (isKeepAliveEnabled && (slots as any).slotsDep) {
    slots = (slots as any).rawSlots
  }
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
    if (isKeepAliveEnabled) target = unwrapSlots(target)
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
  if (isKeepAliveEnabled) target = unwrapSlots(target)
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
 * A vdom instance owns the slots it passes to a vapor child, and is current
 * when a vapor component is created from vdom code.
 */
export function getScopeOwner(): GenericComponentInstance | null {
  return currentRenderContext.slotOwner || currentInstance
}

function isHotUpdatable(instance: GenericComponentInstance | null): boolean {
  for (; instance; instance = instance.parent) {
    if (instance.type.__hmrId) return true
  }
  return false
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

  const instance = getScopeOwner() as VaporComponentInstance
  let rawSlots = instance.rawSlots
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
      : getRootSlotScopeIds(scopeId)
    : outerSlotScopeIds
  const once = !!(flags & VaporSlotFlags.ONCE)
  const slotProps = rawProps
    ? new Proxy(
        once ? snapshotRawProps(rawProps) : rawProps,
        slotPropsProxyHandlers,
      )
    : EMPTY_OBJ
  let fragment: VaporFragment
  const interopSlotsSource =
    isInteropEnabled && (rawSlots as any)[interopSlotsKey]
  // A definition that resolves to another async wrapper mounts that wrapper
  // with the custom element callback, so its inner reads `ce` from it.
  const ce =
    !interopSlotsSource &&
    ((instance as GenericComponentInstance).ce ||
      (isAsyncComponentEnabled &&
        instance.parent &&
        isAsyncWrapper(instance.parent) &&
        instance.parent.ce))
  // Only shadow DOM needs a native <slot> for projection. Without a shadow
  // root the host hands its light DOM children over as static slots, so the
  // outlet resolves them like any other slot.
  const isCustomElementSlot = !!(ce && ce._hasShadowRoot())
  // Only a forwarded root is content of the enclosing outlet: it reports its
  // validity flips there, like a slot-root v-if. Any other outlet is on its
  // own: nothing inside it reports to, or renders the fallback of, an
  // enclosing outlet. A native <slot> hands fallback to the browser, so
  // nothing inside it is slot content.
  const ctx = currentRenderContext
  const boundary =
    isForwardedSlot(flags) && !isCustomElementSlot ? ctx.slotBoundary : null
  // The outlet's own cell: late renders (fallbacks, branch switches) run
  // under it rather than the ambient context.
  const outletCtx = deriveRenderContext(
    ctx,
    ctx.slotOwner,
    boundary,
    slotScopeIds,
    ctx.suspense,
  )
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
    if (isHydrating) fragment.hydrate!()
  } else {
    // renderVDOMSlot wraps its fallback from flags itself, so only the
    // non-interop paths wrap here.
    if (once && fallback) {
      const originalFallback = fallback
      fallback = () => withOnce(originalFallback)
    }
    if (isHydrating) hydrationCursor = captureHydrationCursor()
    // A native <slot> leaves nothing for a SlotFragment to arbitrate. A
    // forwarded root under a boundary reports its validity flips to the
    // enclosing outlet through its SlotFragment; the rest is static analysis
    // of local fallback reachability, boundary or not.
    let needsSlotFragment =
      !isCustomElementSlot &&
      (!!boundary || shouldUseSlotFragment(rawSlots, name, fallback))
    const isDynamicName = isFunction(name)
    // Static slots are never replaced, so the outlet calls them under their
    // owner itself. Dynamic sources go through the wrapper `$slots` hands out:
    // its identity is what tells every outlet that a slot was replaced.
    let staticOnly = !rawSlots.$
    const isStatic = !isDynamicName && staticOnly
    // Fast path: DynamicFragment is enough, but hydration still enters the
    // slot boundary so it can own the SSR close marker.
    let outlet: DynamicFragment = withRenderContext(outletCtx, () =>
      needsSlotFragment
        ? new SlotFragment(flags, _insertionAnchor, _insertionParent, flattened)
        : new DynamicFragment(
            SLOT_FRAGMENT |
              flattened |
              // a root-level outlet in or below a hot-updatable component
              // keeps its anchor: hmr finds a component that renders nothing
              // else by it
              (isStatic &&
              !(__DEV__ && !_insertionParent && isHotUpdatable(instance))
                ? SLOT_STATIC
                : 0),
            __DEV__ ? 'slot' : undefined,
            false,
            false,
            _insertionAnchor,
            _insertionParent,
          ),
    )
    fragment = outlet

    const renderSlot = () => {
      if (isKeepAliveEnabled) {
        const host = isAsyncComponentEnabled ? getSlotsHost(instance) : instance
        if (host.slotsDep) {
          trackDep(host.slotsDep)
          rawSlots = host.rawSlots
          staticOnly = !rawSlots.$
        }
      }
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
      const render = slot ? getBoundSlot(slot) : undefined
      const key =
        resolvedSlot && !isFunction(resolvedSlot) && hasOwn(resolvedSlot, 'key')
          ? resolvedSlot.key
          : (isKeepAliveEnabled ? slot : render) || fallback
      if (
        isKeepAliveEnabled &&
        !needsSlotFragment &&
        shouldUseSlotFragment(rawSlots, name, fallback)
      ) {
        outlet.update(
          () => new SlotFragment(flags, undefined, undefined, flattened),
        )
        outlet = outlet.nodes as SlotFragment
        needsSlotFragment = true
      }
      // Transition keys the outlet's branches by the slot's name
      if (isTransitionEnabled) outlet.slotName = slotName
      if (needsSlotFragment) {
        ;(outlet as SlotFragment).updateSlot(render, fallback, key)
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

    let cachedSlot: VaporSlot | undefined
    let cachedBoundSlot: VaporSlot | undefined
    const getBoundSlot = (slot: VaporSlot): VaporSlot => {
      if (slot !== cachedSlot) {
        cachedSlot = slot
        const render = () =>
          once ? withOnce(() => slot(slotProps)) : slot(slotProps)
        cachedBoundSlot = staticOnly
          ? () => withSlotOwner(rawSlots, render)
          : render
      }
      return cachedBoundSlot!
    }

    if (isCustomElementSlot) {
      // in custom element mode, render <slot/> as an actual slot outlet so
      // the shadow root projects light DOM content natively. A dynamic name
      // is read inside the prop effect.
      const el = createElement('slot')
      // as vdom stamps its native `<slot>`: the outlet's own `-s` id scopes
      // its content only
      const scopeIds = getCurrentScopeIds()
      if (scopeIds) setElementScopeIds(el, scopeIds)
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
      outlet.nodes = el
    } else if (!once && !isStatic) {
      // dynamic slot name or has dynamicSlots
      renderEffect(renderSlot)
    } else {
      renderSlot()
      if (isKeepAliveEnabled && !once) {
        const host = isAsyncComponentEnabled ? getSlotsHost(instance) : instance
        if (host.inputScope) {
          registerStaticSlotRebind(
            host,
            instance,
            outlet,
            renderSlot,
            _insertionParent,
            _insertionAnchor,
          )
        }
      }
    }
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

// Stamped template clones are cached by cell identity, so every top-level
// outlet of a component shares one cell. Forwarded cells stay per outlet:
// interning them would keep a clone alive for every forwarding path.
const rootSlotScopeIds = new Map<string, string[]>()
function getRootSlotScopeIds(scopeId: string): string[] {
  let ids = rootSlotScopeIds.get(scopeId)
  if (!ids) rootSlotScopeIds.set(scopeId, (ids = [`${scopeId}-s`]))
  return ids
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
  const slot = resolveSlot(rawSlots, name) as VaporSlot | undefined
  // No matching static slot means fallback is the only possible branch.
  if (!slot) return false

  // Non-stable slot content can become invalid, making fallback reachable.
  return slot._ === VaporSlotStability.NON_STABLE
}

function registerStaticSlotRebind(
  host: VaporComponentInstance,
  instance: VaporComponentInstance,
  outlet: DynamicFragment,
  renderSlot: () => void,
  insertionParent: ParentNode | undefined,
  insertionAnchor: Node | undefined,
): void {
  if (
    !isHydrating &&
    !insertionParent &&
    !outlet.anchor &&
    !getBlockFirstNode(outlet.nodes)
  ) {
    outlet.anchor = resolveFragmentAnchor(
      undefined,
      __DEV__ ? 'slot' : undefined,
    )
  }
  const ownerScope = getCurrentScope()
  const rebinds = (host.slotRebinds ||= new Set())
  const rebind = () => {
    if (!outlet.anchor) {
      const anchor = (outlet.anchor = resolveFragmentAnchor(
        undefined,
        __DEV__ ? 'slot' : undefined,
      ))
      const { parentNode, nextNode } = findBlockBoundary(outlet.nodes)
      const parent = parentNode || insertionParent
      if (parent) {
        parent.insertBefore(
          anchor,
          parentNode ? nextNode : insertionAnchor || null,
        )
      }
    }
    const prev = setCurrentInstance(instance, ownerScope)
    const prevCtx = setRenderContext(outlet.ctx)
    new RenderEffect(renderSlot).notify()
    setRenderContext(prevCtx)
    restoreCurrentInstance(prev)
  }
  rebinds.add(rebind)
  if (ownerScope && ownerScope !== host.scope) {
    onScopeDispose(() => {
      rebinds.delete(rebind)
    })
  }
}
