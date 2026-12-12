import {
  EMPTY_OBJ,
  NO,
  VaporSlotFlags,
  VaporSlotStability,
  extend,
  hasOwn,
  isForwardedSlot,
  isFunction,
  isString,
} from '@vue/shared'
import type { Block, BlockFn } from './block'
import {
  type FunctionSource,
  type RawProps,
  getKeysFromRawProps,
  hasAttrFromRawProps,
  resolveFunctionSource,
  resolveSource,
} from './componentProps'
import {
  type GenericComponentInstance,
  createInternalObject,
  currentInstance,
  isAsyncWrapper,
} from '@vue/runtime-dom'
import {
  Dep,
  type EffectScope,
  getCurrentScope,
  trackDep,
} from '@vue/reactivity'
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
  isHydrating,
} from './dom/hydration'
import {
  DynamicFragment,
  SlotFragment,
  type VaporFragment,
  finishBlockCreation,
  isTransitionContentRoot,
} from './fragment'
import { SLOT_FLATTENED, SLOT_FRAGMENT, SLOT_STATIC } from './fragmentFlags'
import {
  type RenderContext,
  currentRenderContext,
  deriveRenderContext,
  deriveSlotOwner,
  withRenderContext,
} from './renderContext'
import { interopSlotsKey, isInteropEnabled } from './vdomInteropState'
import { isTransitionEnabled, isVaporTransition } from './transition'
import { isAsyncComponentEnabled } from './asyncComponentState'
import { hydrateSlotOutlet } from './dom/hydrateFragment'
import { withOnce } from './once'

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
type SlotRecord = { fn: VaporSlot }
type SlotEntry = VaporSlot | SlotRecord
export type DynamicSlot = SlotRecord & { name: string }
export type DynamicSlotMap = Map<string, SlotRecord>
export type DynamicSlotFn = () => DynamicSlot | DynamicSlotMap
export type DynamicSlotSource = StaticSlots | DynamicSlotFn

// Custom element native `<slot>` renderer, registered by
// `apiDefineCustomElement.ts` so non-CE bundles tree-shake it completely.
export type CustomElementSlotRenderer = (
  name: string | (() => string),
  slotProps: Record<string, any>,
  fallback: VaporSlot | undefined,
  once: boolean,
  isStatic: boolean,
  outletCtx: RenderContext,
  flattened: number,
  insertionParent: ParentNode | undefined,
  insertionAnchor: Node | null | undefined,
) => Block

let renderCustomElementSlot: CustomElementSlotRenderer | undefined
export function registerCustomElementSlot(fn: CustomElementSlotRenderer): void {
  renderCustomElementSlot = fn
}

// Kept on the slots object itself: a symbol key is never a slot name.
const slotOwnerKey: unique symbol = Symbol(__DEV__ ? 'Slot owner' : '')
const slotTargetKey: unique symbol = Symbol(__DEV__ ? 'Raw slots' : '')
const slotWrappersKey: unique symbol = Symbol(__DEV__ ? 'Slot wrappers' : '')
type OwnedRawSlots = RawSlots & {
  [slotOwnerKey]?: GenericComponentInstance | null
  [slotTargetKey]?: RawSlots
  [slotWrappersKey]?: WeakMap<SlotEntry, VaporSlot>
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
  // A wrapper passing $slots on hands over the original owner and dynamic
  // sources. The public proxy hides the sources from enumeration and reads.
  const target = normalized[slotTargetKey]
  if (target) return target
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

// the instance whose template authored these slots (see withSlotOwner)
export function getRawSlotsOwner(
  slots: RawSlots | null | undefined,
): GenericComponentInstance | null | undefined {
  return slots ? (slots as OwnedRawSlots)[slotOwnerKey] : undefined
}

function withSlotOwner<T>(slots: OwnedRawSlots, fn: () => T): T {
  return withRenderContext(
    deriveSlotOwner(currentRenderContext, slots[slotOwnerKey]!),
    fn,
  )
}

export const dynamicSlotsProxyHandlers: ProxyHandler<RawSlots> = {
  // fall back to Object.prototype so `slots.hasOwnProperty()` works like vdom
  get: (target, key: string | symbol) =>
    key === slotTargetKey
      ? target
      : (isString(key) && getSlot(target, key)) ||
        (Object.prototype as any)[key],
  has: (target, key: string | symbol) =>
    isString(key) && !!resolveSlot(target, key),
  getOwnPropertyDescriptor(target, key: string | symbol) {
    const slot = isString(key) ? getSlot(target, key) : undefined
    if (slot) {
      return {
        configurable: true,
        enumerable: true,
        value: slot,
      }
    }
  },
  ownKeys(target) {
    const dynamicSources = target.$
    if (!dynamicSources) return Object.keys(target)
    const keys = new Set(Object.keys(target))
    keys.delete('$')
    for (const source of dynamicSources) {
      if (isFunction(source)) {
        const slot = source()
        if (slot instanceof Map) {
          for (const name of slot.keys()) keys.add(name)
        } else if (slot) {
          keys.add(String(slot.name))
        }
      } else {
        for (const key of Object.keys(source)) keys.add(key)
      }
    }
    return [...keys]
  },
  set: NO,
  deleteProperty: NO,
}

// Component slot sources read committed cells; native elements pass a resolver
// to cache their raw dynamic sources. Keyed weakly by `entry` so replaced or
// renamed dynamic slot records (and their closures) are released immediately.
export function getSlot(
  slots: OwnedRawSlots,
  key: string,
  resolveDynamicSource?: (source: DynamicSlotFn) => ReturnType<DynamicSlotFn>,
): VaporSlot | undefined {
  const entry = resolveSlot(slots, key, resolveDynamicSource)
  if (!entry) return
  const wrappers = (slots[slotWrappersKey] ||= new WeakMap())
  let wrapped = wrappers.get(entry)
  if (!wrapped) {
    const slot = isFunction(entry) ? entry : entry.fn
    wrapped = ((...args: any[]) =>
      withSlotOwner(slots, () => slot(...args))) as VaporSlot
    wrapped._ = slot._
    wrappers.set(entry, wrapped)
  }
  return wrapped
}

function resolveSlot(
  target: RawSlots,
  key: string,
  resolveDynamicSource?: (source: DynamicSlotFn) => ReturnType<DynamicSlotFn>,
): SlotEntry | undefined {
  if (key === '$') return
  const dynamicSources = target.$
  if (dynamicSources) {
    let i = dynamicSources.length
    while (i--) {
      const source = dynamicSources[i]
      if (isFunction(source)) {
        // Only native elements evaluate a user expression here. Component
        // sources just read the value committed by the parent's input effect.
        const slot = resolveDynamicSource
          ? withSlotOwner(target, () => resolveDynamicSource(source))
          : source()
        if (slot instanceof Map) {
          const match = slot.get(key)
          if (match) return match
        } else if (slot && String(slot.name) === key) {
          return slot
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

interface SlotPropsTarget {
  r: RawProps
  // Outlet instance: slot prop getters belong to the component rendering `<slot>`.
  i: GenericComponentInstance | null
  // Outlet scope (null when none): caches computed getters for the outlet's
  // lifetime so an unmounting reader does not stop a shared computed.
  s: EffectScope | null
}

function getSlotProp(target: SlotPropsTarget, key: string): unknown {
  if (key === '$') return
  const { r: rawProps, i: owner, s: scope } = target
  const sources = rawProps.$
  if (sources) {
    let i = sources.length
    while (i--) {
      const source = sources[i]
      const dynamic = isFunction(source)
      const props = dynamic
        ? resolveFunctionSource(source, owner, scope)
        : source
      if (props && hasOwn(props, key)) {
        return dynamic ? props[key] : resolveSource(props[key], owner, scope)
      }
    }
  }
  return hasOwn(rawProps, key)
    ? resolveSource(rawProps[key], owner, scope)
    : (Object.prototype as any)[key]
}

function snapshotSlotProps(
  rawProps: RawProps,
  owner: GenericComponentInstance | null,
): Record<string, unknown> {
  const snapshot = createInternalObject() as Record<string, unknown>
  const sources: any[] = rawProps.$ ? [rawProps, ...rawProps.$] : [rawProps]
  for (const source of sources) {
    const dynamic = isFunction(source)
    const resolved = dynamic
      ? resolveFunctionSource(source, owner, null)
      : source
    if (resolved) {
      for (const key in resolved) {
        if (key !== '$' || resolved !== rawProps) {
          const val = resolved[key]
          snapshot[key] = dynamic ? val : resolveSource(val, owner, null)
        }
      }
    }
  }
  return snapshot
}

// Forwarded props must be copied before normalizeProps writes to them.
// Resolved on first use: in Node, @vue/runtime-dom's CJS build does not export createInternalObject.
let slotPropsProto: object | undefined
export const getSlotPropsProto = (): object =>
  slotPropsProto ||
  (slotPropsProto = Object.getPrototypeOf(createInternalObject()))

const slotPropsProxyHandlers: ProxyHandler<SlotPropsTarget> = {
  get: getSlotProp,
  has: (t, k: string) => hasAttrFromRawProps(t.r, k, t.i, t.s),
  ownKeys: t => getKeysFromRawProps(t.r, t.i, t.s),
  getPrototypeOf: getSlotPropsProto,
  getOwnPropertyDescriptor(t, k: string) {
    if (hasAttrFromRawProps(t.r, k, t.i, t.s)) {
      return {
        configurable: true,
        enumerable: true,
        get: () => getSlotProp(t, k),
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
  let hydrationCursor: HydrationCursor = false

  const instance = getScopeOwner() as VaporComponentInstance
  const rawSlots = instance.rawSlots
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
    ? once
      ? snapshotSlotProps(rawProps, instance)
      : new Proxy(
          { r: rawProps, i: instance, s: getCurrentScope() || null },
          slotPropsProxyHandlers,
        )
    : EMPTY_OBJ
  let fragment: VaporFragment
  const interopSlotsSource =
    isInteropEnabled && (rawSlots as any)[interopSlotsKey]
  const ctx = currentRenderContext
  // Custom element shadow DOM: render a native `<slot>` outlet. Tree-shaken
  // completely when `defineVaporCustomElement` is not used.
  if (renderCustomElementSlot && !interopSlotsSource) {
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
    if (ce && ce._hasShadowRoot()) {
      const ceCtx = deriveRenderContext(
        ctx,
        ctx.slotOwner,
        null,
        slotScopeIds,
        ctx.suspense,
      )
      const isStatic =
        !isFunction(name) &&
        !rawSlots.$ &&
        !(__DEV__ && !_insertionParent && isHotUpdatable(instance))
      return renderCustomElementSlot(
        name,
        slotProps,
        fallback,
        once,
        isStatic,
        ceCtx,
        flattened,
        _insertionParent,
        _insertionAnchor,
      )
    }
  }
  // Only a forwarded root is content of the enclosing outlet: it reports its
  // validity flips there, like a slot-root v-if. Any other outlet is on its
  // own: nothing inside it reports to, or renders the fallback of, an
  // enclosing outlet.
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
          adoptAnchor: _insertionAnchor || undefined,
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
    const dynamicName = isFunction(name)
    const staticOnly = !rawSlots.$
    const isStatic = !dynamicName && staticOnly
    const staticSlot = isStatic
      ? (resolveSlot(rawSlots, name) as VaporSlot | undefined)
      : undefined
    // Only a forwarded root or a reachable fallback needs validity tracking.
    // With no slots the fallback itself is the only possible branch.
    const needsSlotFragment =
      boundary ||
      (fallback &&
        (isStatic
          ? staticSlot && staticSlot._ === VaporSlotStability.NON_STABLE
          : rawSlots !== EMPTY_OBJ))
    // Fast path: DynamicFragment is enough, but hydration still enters the
    // slot boundary so it can own the SSR close marker.
    const outlet: DynamicFragment = withRenderContext(outletCtx, () =>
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
      const slotName = dynamicName ? String(name()) : name
      // A committed record keeps its identity while the declaration stays
      // active, even when v-for updates its props. Restoring a declaration
      // gets a new record even if the compiler reused its function.
      const entry = isStatic ? staticSlot : resolveSlot(rawSlots, slotName)
      const key = staticOnly ? slotName : entry || slotName
      if (key === outlet.current) return
      if (dynamicName || isTransitionEnabled) {
        if (needsSlotFragment && outlet.slotName !== slotName) {
          const frag = outlet as SlotFragment
          if (frag.activeFallback) frag.fallbackDirty = true
        }
        outlet.slotName = slotName
      }

      let render: BlockFn | undefined
      if (entry) {
        const slot = isFunction(entry) ? entry : entry.fn
        const invoke = () => slot(slotProps)
        const run = () => withSlotOwner(rawSlots, invoke)
        render = once ? () => withOnce(run) : run
      }
      if (needsSlotFragment) {
        ;(outlet as SlotFragment).updateSlot(render, fallback, key)
      } else if (isHydrating) {
        hydrateSlotOutlet(outlet, render || fallback, key)
      } else {
        // Fixed outlets live and die with the enclosing render scope.
        outlet.update(render || fallback, key, isStatic)
      }
    }
    if (once || isStatic) renderSlot()
    else renderEffect(renderSlot)
  }

  finishBlockCreation(
    fragment,
    fragment.anchor,
    hydrationCursor,
    _insertionParent,
    _insertionAnchor,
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
