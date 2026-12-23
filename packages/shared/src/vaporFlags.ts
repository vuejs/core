/**
 * Flags to optimize vapor `createFor` runtime behavior, shared between the
 * compiler and the runtime
 */
export enum VaporVForFlags {
  /**
   * v-for is the only child of a parent container, so it can take the fast
   * path with textContent = '' when the whole list is emptied
   */
  FAST_REMOVE = 1,
  /**
   * v-for used on a component-shaped item. Component items require structural
   * removal before item scope cleanup and cannot use the fast-clear path. This
   * does not guarantee the item block is a VaporComponentInstance: component
   * fallback paths may still return a DOM Node.
   */
  IS_COMPONENT = 1 << 1,
  /**
   * v-for inside v-once
   */
  ONCE = 1 << 2,
  /**
   * v-for item block is a single DOM Node.
   */
  IS_SINGLE_NODE = 1 << 3,
  /**
   * v-for item block is known to be a VaporFragment, so runtime can use
   * fragment-specific insert/remove helpers.
   */
  IS_FRAGMENT = 1 << 4,
  /**
   * v-for sits on a slot content/fallback root chain and can change slot
   * validity.
   */
  SLOT_ROOT = 1 << 5,
  /**
   * The server wraps every row in `<!--[-->...<!--]-->`: the row template is
   * not a single element and the list is not a direct child of a Transition
   * or TransitionGroup (compiler-ssr `needFragmentWrapper`). Hydration then
   * treats a leading `<!--[-->` as the row wrapper rather than as the row
   * content's own marker.
   */
  WRAPPED_ROWS = 1 << 6,
  /**
   * v-for item block is a single component with no extra row operations or
   * effects, so the component can reuse the ForBlock as its EffectScope and
   * let the list handle teardown directly.
   */
  SHARED_SCOPE = 1 << 7,
}

/**
 * Bit layout for vapor `createIf` flags.
 *
 * - bit 0: v-once (or all conditions static)
 * - bit 1: multi-branch chain (`select()` returns branch index `0..N-1` or
 *          `~N` for empty; SSR uses `<!--[i-->...<!--]-->` markers)
 * - bit 2: v-if sits on a slot content/fallback root chain
 * - bits 3+: keyed branch base index + 1 (0 = unkeyed)
 */
export enum VaporIfFlags {
  /**
   * Marks a conditional that is evaluated once and never updated.
   */
  ONCE = 1,
  /**
   * Multi-branch conditional (`v-if / v-else` or `v-else-if`): `select()`
   * returns the branch index (`0..N-1`, or `~N` for the empty state without
   * `v-else`) instead of a truthy/falsy value.
   */
  CHAIN = 1 << 1,
  /**
   * v-if sits on a slot content/fallback root chain and can change slot
   * validity.
   */
  SLOT_ROOT = 1 << 2,
  /**
   * Shift for keyed branch base index. The encoded value is `base + 1`, so
   * decoded zero means unkeyed and base 0 encodes as 1.
   */
  INDEX_SHIFT = 3,
}

/**
 * Flags used by vapor template factories, shared between the compiler and the
 * runtime.
 */
export enum TemplateFlags {
  ROOT = 1,
  STATIC = 1 << 1,
}

/**
 * Flags used by vapor slot outlets, shared between the compiler and the
 * runtime.
 */
export enum VaporSlotFlags {
  NO_SLOTTED = 1,
  ONCE = 1 << 1,
  // The outlet is a dynamic root of slot content. It exposes its validity to
  // the enclosing boundary (unless ONCE), which renders its own fallback once
  // every root is invalid.
  FORWARDED = 1 << 2,
}

export function isForwardedSlot(flags: number): boolean {
  return !!(flags & VaporSlotFlags.FORWARDED)
}

/**
 * The data of the comment a vapor server render opens the branch of a `v-if`
 * chain with, `<!--[1-->`: the digits are the branch's position in the chain,
 * and `<!--]-->` closes it like a fragment.
 */
export function isVaporBranchStart(data: string): boolean {
  if (data.length < 2 || data.charCodeAt(0) !== 91 /* [ */) return false
  for (let i = 1; i < data.length; i++) {
    const c = data.charCodeAt(i)
    if (c < 48 || c > 57) return false
  }
  return true
}

/**
 * The data of a comment opening a range only a vapor server render emits:
 * `<!--[$-->` around the roots of a component, or a v-if branch's. Like
 * every range, `<!--]-->` closes it.
 */
export function isVaporRangeStart(data: string): boolean {
  return data === '[$' || isVaporBranchStart(data)
}

/**
 * The data of a comment opening a range a hydration steps over as one, up to
 * its `<!--]-->`: a fragment, a slot fallback (`[!`) or what only a vapor
 * server render opens.
 */
export function isHydrationRangeStart(data: string): boolean {
  return data === '[' || data === '[!' || isVaporRangeStart(data)
}

// vapor v-once content never changes validity, so it has nothing to notify.
export function slotNotifiesBoundary(flags: number): boolean {
  return isForwardedSlot(flags) && !(flags & VaporSlotFlags.ONCE)
}

/**
 * Per-slot-function metadata attached by the compiler as `fn._`.
 */
export enum VaporSlotStability {
  // The slot content root can start invalid or become invalid, so fallback
  // may be reachable and needs SlotFragment tracking.
  NON_STABLE = 1,
}

export enum VaporDynamicComponentFlags {
  SINGLE_ROOT = 1,
  ONCE = 1 << 1,
  SLOT_ROOT = 1 << 2,
  // element fallback namespace, from the parser namespace of the tag
  NS_SVG = 1 << 3,
  NS_MATHML = 1 << 4,
  // the single root of a slot body (VaporSingleRoot.SLOT)
  SLOT_SINGLE_ROOT = 1 << 5,
  // the single root next to comments (VaporSingleRoot.WITH_COMMENTS)
  SINGLE_ROOT_WITH_COMMENTS = 1 << 6,
  // props come from dynamic sources (v-bind / v-on / :[key]) whose key set may change
  DYNAMIC_PROPS = 1 << 7,
}

/**
 * `isSingleRoot` of a component creation call for the single root of a slot
 * body (`true` marks the single root of a component template). See
 * resolveFallthroughOwner in runtime-vapor.
 * Bit 2 (`DYNAMIC_PROPS`) is OR'd in when props have dynamic keys.
 */
export enum VaporSingleRoot {
  SLOT = 2,
  // The single root of a component template that has comments next to it:
  // the root for fallthrough attrs as `true` is, but not the only node the
  // template renders, so it does not share the component's hydration range.
  WITH_COMMENTS = 3,
  // Props come from dynamic sources (v-bind / v-on / :[key]) whose key set may change.
  DYNAMIC_PROPS = 1 << 2,
}
