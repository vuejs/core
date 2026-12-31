import {
  EMPTY_OBJ,
  NO,
  VaporSlotFlags,
  VaporSlotStability,
  extend,
  hasChanged,
  hasOwn,
  isForwardedSlot,
  isFunction,
  isString,
} from '@vue/shared'
import {
  type Block,
  type BlockFn,
  EMPTY_BLOCK,
  insert,
  registerNestedVDOMCleanup,
} from './block'
import {
  type PropsDeps,
  depsProto,
  registerAttrsProto,
  stabilizeDynamicSourceValue,
} from './componentProps'
import {
  type GenericComponentInstance,
  createInternalObject,
  currentInstance,
  isAsyncWrapper,
  restoreCurrentInstance,
  setCurrentInstance,
  simpleSetCurrentInstance,
} from '@vue/runtime-dom'
import {
  Dep,
  type EffectScope,
  ITERATE_KEY,
  activeSub,
  endBatch,
  setActiveSub,
  setCurrentScope,
  startBatch,
  trackDep,
  triggerDep,
} from '@vue/reactivity'
import type { VaporComponent, VaporComponentInstance } from './component'
import { BaseRenderEffect, capturingBranch, renderEffect } from './renderEffect'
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
  inTransitionContent,
  isTransitionContentRoot,
} from './fragment'
import {
  enableSlotFragment,
  getDynamicSlotKeysImpl,
  isDynamicSlotSourcesEnabled,
  isDynamicSlotsEnabled,
  isSlotFragmentEnabled,
  registerDynamicSlotReaders,
  registerDynamicSlots,
  resolveDynamicSlotImpl,
} from './slotState'
import { SLOT_FLATTENED, SLOT_FRAGMENT, SLOT_STATIC } from './fragmentFlags'
import {
  type RenderContext,
  currentRenderContext,
  deriveRenderContext,
  deriveSlotOwner,
  withRenderContext,
} from './renderContext'
import {
  enableVaporSlotOutlet,
  interopSlotsKey,
  isInteropEnabled,
} from './vdomInteropState'
import {
  isTransitionDefined,
  isTransitionEnabled,
  isVaporTransition,
} from './transition'
import { isAsyncComponentEnabled } from './asyncComponentState'
import { enableFragmentRef } from './fragmentRefState'
import { isScopeIdEnabled } from './scopeIdState'
import { getKeepAliveContext, isKeepAliveEnabled } from './keepAlive'
import { hydrateSlotOutlet } from './dom/hydrateFragment'
import { inOnce, withOnce } from './once'

export type RawSlotProps =
  | Record<string, unknown>
  | (() => Record<string, unknown> | null | undefined)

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
export type SlotEntry = VaporSlot | SlotRecord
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
// the parent's update order, and the isolated source reads it directly.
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
      ;(isolatedSources || (isolatedSources = dynamicSources.slice()))[i] =
        (() => cell.value) as DynamicSlotFn
    }
  }
  // the copy carries the owner along
  if (cells) {
    enableDynamicSlots()
    return [extend({}, rawSlots, { $: isolatedSources }), cells]
  }
}

export function collectSlotSources(cells: SlotSourceCell[]): void {
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i]
    cell.next = cell.source()
  }
}

// an unchanged descriptor keeps the identity its readers already saw
function commitSlotSources(cells: SlotSourceCell[]): boolean {
  let changed = false
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i]
    const next = stabilizeDynamicSourceValue(cell.committed, cell.next!)
    cell.next = undefined
    if (hasChanged(next, cell.committed)) {
      changed = true
      cell.committed = next
      triggerDep(cell)
    }
  }
  return changed
}

function getDynamicSlotKeys(target: RawSlots): string[] {
  const dynamicSources = target.$!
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
}

function resolveDynamicSlot(
  target: RawSlots,
  key: string,
  resolveDynamicSource?: (
    source: DynamicSlotFn,
    index: number,
  ) => ReturnType<DynamicSlotFn>,
): SlotEntry | undefined {
  const dynamicSources = target.$!
  let i = dynamicSources.length
  while (i--) {
    const source = dynamicSources[i]
    if (isFunction(source)) {
      // Only native elements evaluate a user expression here. Component
      // sources just read the value committed by the parent's input effect.
      const slot = resolveDynamicSource
        ? withSlotOwner(target, () => resolveDynamicSource(source, i))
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

export function enableInteropDynamicSlots(): void {
  if (!isDynamicSlotsEnabled) {
    registerDynamicSlotReaders(resolveDynamicSlot, getDynamicSlotKeys)
  }
}

export function enableDynamicSlots(): void {
  enableSlotFragment()
  if (!isDynamicSlotSourcesEnabled) {
    registerDynamicSlots(
      isolateSlotSources,
      collectSlotSources,
      commitSlotSources,
      resolveDynamicSlot,
      getDynamicSlotKeys,
    )
  }
}

export function createDynamicSlots(
  slots: DynamicSlotSource[],
): DynamicSlotSource[] {
  enableDynamicSlots()
  return slots
}

export function markNonStableSlot<T extends VaporSlot>(fn: T): T {
  enableSlotFragment()
  fn._ = VaporSlotStability.NON_STABLE
  return fn
}

export function createDynamicSlot(
  name: string | (() => string),
  rawProps?: RawSlotProps | null,
  fallback?: VaporSlot,
  flags: number = 0,
): Block {
  enableSlotFragment()
  return createSlot(name, rawProps, fallback, flags)
}

// the instance whose template authored these slots (see withSlotOwner)
export function getRawSlotsOwner(
  slots: RawSlots | null | undefined,
): GenericComponentInstance | null | undefined {
  return slots ? (slots as OwnedRawSlots)[slotOwnerKey] : undefined
}

export function withSlotOwner<T>(slots: OwnedRawSlots, fn: () => T): T {
  const owner = slots[slotOwnerKey]!
  if (owner === getScopeOwner()) return fn()
  return withRenderContext(deriveSlotOwner(currentRenderContext, owner), fn)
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
    return isDynamicSlotsEnabled && target.$
      ? getDynamicSlotKeysImpl!(target)
      : Object.keys(target)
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
  resolveDynamicSource?: (
    source: DynamicSlotFn,
    index: number,
  ) => ReturnType<DynamicSlotFn>,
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

export function resolveSlot(
  target: RawSlots,
  key: string,
  resolveDynamicSource?: (
    source: DynamicSlotFn,
    index: number,
  ) => ReturnType<DynamicSlotFn>,
): SlotEntry | undefined {
  if (key === '$') return
  if (isDynamicSlotsEnabled && target.$) {
    const match = resolveDynamicSlotImpl!(target, key, resolveDynamicSource)
    if (match) return match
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

type SlotPropsFactory = () => Record<string, unknown> | null | undefined

class SlotPropsEffect extends BaseRenderEffect {
  r: SlotPropsFactory
  propsValues: Record<string | symbol, unknown>
  propsDeps: PropsDeps | undefined
  k: boolean

  // A forwarded outlet must run after its guard in the rendering component, so
  // the effect is created under that one; the slot owner evaluates the factory.
  constructor(rawProps: SlotPropsFactory, dynamicKeys: boolean) {
    super()
    this.r = rawProps
    this.propsValues = EMPTY_OBJ
    this.propsDeps = undefined
    this.k = dynamicKeys
  }

  fn(): void {
    const ctx = this.ctx
    if (ctx && ctx !== currentRenderContext) {
      return withRenderContext(ctx, this.fn.bind(this), this.i)
    }
    const owner = ctx ? ctx.slotOwner : this.i
    const prevInstance = currentInstance
    let prevScope: EffectScope | undefined
    if (prevInstance !== owner) {
      prevScope = setCurrentScope(owner ? owner.scope : undefined)
      simpleSetCurrentInstance(owner)
    }
    let next: Record<string, unknown>
    try {
      next = this.r() || EMPTY_OBJ
    } finally {
      if (prevInstance !== owner) {
        setCurrentScope(prevScope)
        simpleSetCurrentInstance(prevInstance)
      }
    }
    const previous = this.propsValues
    if (!this.active || next === previous) return
    this.propsValues = next
    const deps = this.propsDeps
    if (!deps) return
    let prevSub: ReturnType<typeof setActiveSub>
    let batched = false
    try {
      if (this.k) {
        prevSub = setActiveSub()
        startBatch()
        batched = true
        for (const [key, dep] of deps as Map<string | symbol, Dep>) {
          if (key === ITERATE_KEY) {
            const prevKeys = Reflect.ownKeys(previous)
            const nextKeys = Reflect.ownKeys(next)
            if (
              prevKeys.length !== nextKeys.length ||
              prevKeys.some((k, i) => k !== nextKeys[i])
            ) {
              triggerDep(dep, next, key)
            }
            continue
          }
          // A new v-bind object can change a getter's dependencies even when
          // its value is unchanged. Let the consumer read it under tracking.
          const old = Object.getOwnPropertyDescriptor(previous, key)
          const prop = Object.getOwnPropertyDescriptor(next, key)
          if (!old && !prop) continue
          const oldValue = old && old.value
          const value = prop && prop.value
          if (
            !old ||
            !prop ||
            old.get ||
            prop.get ||
            old.enumerable !== prop.enumerable ||
            hasChanged(value, oldValue)
          ) {
            triggerDep(dep, next, key, value, oldValue)
          }
        }
      } else {
        const record = deps as Record<string, Dep>
        for (const key in record) {
          const value = next[key]
          const old = previous[key]
          if (hasChanged(value, old)) {
            if (!batched) {
              prevSub = setActiveSub()
              startBatch()
              batched = true
            }
            triggerDep(record[key], next, key, value, old)
          }
        }
      }
    } finally {
      if (batched) {
        try {
          endBatch()
        } finally {
          setActiveSub(prevSub)
        }
      }
    }
  }
}

function trackSlotProp(effect: SlotPropsEffect, key: string | symbol): void {
  if (activeSub === undefined) return
  if (!effect.k && !hasOwn(effect.propsValues, key)) return
  const deps =
    effect.propsDeps ||
    (effect.propsDeps = effect.k
      ? new Map<string | symbol, Dep>()
      : (Object.create(depsProto) as Record<string | symbol, Dep>))
  let dep: Dep | undefined
  if (effect.k) {
    dep = (deps as Map<string | symbol, Dep>).get(key)
    if (!dep)
      (deps as Map<string | symbol, Dep>).set(
        key,
        (dep = new Dep(deps as Map<string | symbol, Dep>, key)),
      )
  } else {
    dep =
      (deps as Record<string | symbol, Dep>)[key] ||
      ((deps as Record<string | symbol, Dep>)[key] = new Dep())
  }
  trackDep(dep, effect.propsValues, key)
}

function createSlotProps(
  rawProps: RawSlotProps,
  owner: GenericComponentInstance | null,
  once: boolean,
  dynamicKeys: boolean,
): Record<string, unknown> {
  registerAttrsProto(getSlotPropsProto)
  if (!isFunction(rawProps)) return rawProps
  if (once || inOnce) {
    const needSwitch = !!owner && currentInstance !== owner
    const prev = needSwitch ? setCurrentInstance(owner) : undefined
    const prevSub = setActiveSub()
    try {
      return rawProps() || EMPTY_OBJ
    } finally {
      setActiveSub(prevSub)
      if (needSwitch) restoreCurrentInstance(prev!)
    }
  }
  const effect = new SlotPropsEffect(rawProps, dynamicKeys)
  try {
    effect.run()
  } catch (err) {
    effect.stop()
    throw err
  }
  if (!effect.deps) {
    effect.stop()
    return effect.propsValues
  }
  return new Proxy(effect, slotPropsProxyHandlers) as unknown as Record<
    string,
    unknown
  >
}

// Forwarded props must be copied before normalizeProps writes to them.
// Resolved on first use: in Node, @vue/runtime-dom's CJS build does not export createInternalObject.
let slotPropsProto: object | undefined
export const getSlotPropsProto = (): object =>
  slotPropsProto ||
  (slotPropsProto = Object.getPrototypeOf(createInternalObject()))

const getSlotProp = (effect: SlotPropsEffect, key: string | symbol) => {
  trackSlotProp(effect, key)
  if (hasOwn(effect.propsValues, key)) return effect.propsValues[key]
  return (Object.prototype as any)[key]
}

const hasSlotProp = (effect: SlotPropsEffect, key: string | symbol) => {
  if (effect.k) trackSlotProp(effect, key)
  return hasOwn(effect.propsValues, key)
}

const slotPropsProxyHandlers: ProxyHandler<SlotPropsEffect> = {
  get: getSlotProp,
  has: hasSlotProp,
  ownKeys(effect) {
    if (effect.k) trackSlotProp(effect, ITERATE_KEY)
    return Reflect.ownKeys(effect.propsValues)
  },
  getPrototypeOf: getSlotPropsProto,
  getOwnPropertyDescriptor(effect, key: string | symbol) {
    if (effect.k) trackSlotProp(effect, key)
    const prop = Object.getOwnPropertyDescriptor(effect.propsValues, key)
    if (prop) {
      return {
        configurable: true,
        enumerable: prop.enumerable,
        get: () => getSlotProp(effect, key),
      }
    }
  },
}

// Only outlets with an explicit ref need fragment ref handling.
export const createRefSlot: typeof createSlot = (
  name,
  rawProps,
  fallback,
  flags,
) => {
  enableFragmentRef()
  if (fallback && isFunction(name)) enableSlotFragment()
  return createSlot(name, rawProps, fallback, flags, true)
}

export function createSlot(
  name: string | (() => string) = 'default',
  rawProps?: RawSlotProps | null,
  fallback?: VaporSlot,
  flags: number = 0,
  hasRef = false,
): Block {
  enableVaporSlotOutlet()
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
    isTransitionDefined &&
    contentRoot &&
    isVaporTransition(currentInstance!.type as VaporComponent)
      ? SLOT_FLATTENED
      : 0
  const scopeId =
    isScopeIdEnabled &&
    !(flags & VaporSlotFlags.NO_SLOTTED) &&
    !contentRoot &&
    instance.type.__scopeId
  // The outlet's id cell: its own `-s` id merged onto the outer slot context,
  // so forwarded slot content accumulates every level's ids (VDOM
  // processFragment concat semantics).
  const outerSlotScopeIds = isScopeIdEnabled
    ? currentRenderContext.slotScopeIds
    : null
  const slotScopeIds = scopeId
    ? outerSlotScopeIds
      ? [...outerSlotScopeIds, `${scopeId}-s`]
      : getRootSlotScopeIds(scopeId)
    : outerSlotScopeIds
  const once = !!(flags & VaporSlotFlags.ONCE)
  // Freeze the slot and its fallback, leaving child mounts outside v-once.
  if (once && fallback) {
    const originalFallback = fallback
    fallback = () => withOnce(originalFallback)
  }
  const dynamicKeys = !!(flags & VaporSlotFlags.DYNAMIC_PROPS)
  let fragment: VaporFragment
  const interopSlotsSource =
    isInteropEnabled && (rawSlots as any)[interopSlotsKey]
  const ctx = currentRenderContext
  const dynamicName = isFunction(name)
  const staticOnly = !(isDynamicSlotsEnabled && rawSlots.$)
  const isStatic = !dynamicName && staticOnly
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
      const slotProps = rawProps
        ? createSlotProps(rawProps, instance, once, dynamicKeys)
        : EMPTY_OBJ
      return renderCustomElementSlot(
        name,
        slotProps,
        fallback,
        once,
        isStatic && !(__DEV__ && !_insertionParent && isHotUpdatable(instance)),
        ceCtx,
        flattened,
        _insertionParent,
        _insertionAnchor,
      )
    }
  }
  const staticSlot =
    !interopSlotsSource && isStatic
      ? (resolveSlot(rawSlots, name) as VaporSlot | undefined)
      : undefined
  // Without content nothing reads the props: a fallback gets none.
  const slotProps =
    rawProps &&
    (interopSlotsSource || (isStatic ? staticSlot : rawSlots !== EMPTY_OBJ))
      ? createSlotProps(rawProps, instance, once, dynamicKeys)
      : EMPTY_OBJ
  // Only a forwarded root is content of the enclosing outlet: it reports its
  // validity flips there, like a slot-root v-if. Any other outlet is on its
  // own: nothing inside it reports to, or renders the fallback of, an
  // enclosing outlet.
  const boundary =
    isSlotFragmentEnabled && isForwardedSlot(flags) ? ctx.slotBoundary : null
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
    if (isHydrating) hydrationCursor = captureHydrationCursor()
    // Only a forwarded root or a reachable fallback needs validity tracking.
    // With no slots the fallback itself is the only possible branch.
    const needsSlotFragment =
      isSlotFragmentEnabled &&
      !!(
        boundary ||
        (fallback &&
          (isStatic
            ? staticSlot && staticSlot._ === VaporSlotStability.NON_STABLE
            : rawSlots !== EMPTY_OBJ))
      )
    if (
      isStatic &&
      _insertionParent &&
      !isHydrating &&
      !needsSlotFragment &&
      !hasRef &&
      !capturingBranch &&
      !(isKeepAliveEnabled && getKeepAliveContext(currentInstance)) &&
      !(isTransitionEnabled && inTransitionContent()) &&
      !(__DEV__ && isHotUpdatable(instance))
    ) {
      if (__DEV__ && _insertionAnchor && _insertionAnchor.nodeType === 8) {
        ;(_insertionAnchor as Comment).data = 'slot'
      }
      const render = staticSlot
        ? () => withSlotOwner(rawSlots, () => staticSlot(slotProps))
        : fallback
      if (!render) return EMPTY_BLOCK
      const prevSub = setActiveSub()
      let block: Block
      try {
        block =
          withRenderContext(
            outletCtx,
            once && staticSlot ? () => withOnce(render) : render,
          ) || EMPTY_BLOCK
      } finally {
        setActiveSub(prevSub)
      }
      insert(block, _insertionParent, _insertionAnchor, ctx.suspense)
      registerNestedVDOMCleanup(block)
      return block
    }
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
      if (isTransitionEnabled || dynamicName) {
        if (
          isSlotFragmentEnabled &&
          needsSlotFragment &&
          outlet.slotName !== slotName
        ) {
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
      if (isSlotFragmentEnabled && needsSlotFragment) {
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
const rootSlotScopeIds = /*@__PURE__*/ new Map<string, string[]>()
function getRootSlotScopeIds(scopeId: string): string[] {
  let ids = rootSlotScopeIds.get(scopeId)
  if (!ids) rootSlotScopeIds.set(scopeId, (ids = [`${scopeId}-s`]))
  return ids
}
