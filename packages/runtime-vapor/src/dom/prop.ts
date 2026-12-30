import {
  EMPTY_OBJ,
  type NormalizedStyle,
  camelize,
  canSetValueDirectly,
  extend,
  getEscapedCssVarName,
  hasChanged,
  hasOwn,
  hyphenate,
  includeBooleanAttr,
  isArray,
  isNativeOn,
  isOn,
  isReservedProp,
  isString,
  normalizeClass,
  normalizeCssVarValue,
  normalizeStyle,
  parseStringStyle,
  stringifyStyle,
} from '@vue/shared'
import {
  type Dep,
  isReactive,
  onScopeDispose,
  triggerDep,
} from '@vue/reactivity'
import { type EventHandlerValue, setListener } from './event'
import {
  type ComponentInternalInstance,
  type GenericComponentInstance,
  MismatchTypes,
  currentInstance,
  getAttributeMismatch,
  isCustomElementDefined,
  isFunctionalFallthroughKey,
  isMapEqual,
  isMismatchAllowed,
  isSetEqual,
  isUnchangedResourceProp,
  isValidHtmlOrSvgAttribute,
  logMismatchError,
  mergeProps,
  patchAttr,
  patchClass,
  patchStyle,
  popWarningContext,
  pushWarningContext,
  queuePostFlushCb,
  resolveCssVars as resolveVNodeCssVars,
  shouldSetAsProp,
  shouldSetAsPropForVueCE,
  toClassSet,
  toHandlers,
  toStyleMap,
  unsafeToTrustedHTML,
  vShowHidden,
  vShowOriginalDisplay,
  warn,
  warnPropMismatch,
} from '@vue/runtime-dom'
import {
  type VaporComponentInstance,
  isApplyingFallthroughProps,
  isVaporComponent,
  shouldUseFunctionalFallthrough,
} from '../component'
import {
  isRecreatedNode,
  queueAfterHydration,
  warnHydrationTextMismatch,
} from './hydration'
import { isHydrating } from './hydrationState'
import { type Block, normalizeBlock } from '../block'
import type { VaporElement } from '../apiDefineCustomElement'
import type { RootMeta } from './template'
import { isTransitionEnabled } from '../transition'
import { isTeleportEnabled, isTeleportFragment } from '../teleport'
import { isFragment } from '../fragment'
import { isInteropEnabled } from '../vdomInteropState'
import { isCustomElementPropEnabled } from '../customElementState'
import { currentRenderContext } from '../renderContext'

type TargetElement = Element & {
  $root?: () => RootMeta
  $tpl?: () => RootMeta
  $html?: string
  $cls?: string | null
  $clsFlags?: number
  // a root's own class / style and the fallthrough one are two layers on
  // one element; `$cls` and `$sty` are the merge last written
  $clsi?: string
  $clsi$?: string
  $styi?: NormalizedStyle
  $styi$?: NormalizedStyle
  $sty?: NormalizedStyle | string | undefined
  value?: string
  _value?: any
  $ac?: Record<string, any>
  $pc?: Record<string, any>
  $dprops?: Record<string, any>
  $dprops$?: Record<string, any>
  /**
   * @internal
   */
  _valueDep?: Dep
}

export function setProp(el: any, key: string, value: any): void {
  if (key in el) {
    setDOMProp(el, key, value)
  } else {
    setAttr(el, key, value)
  }
}

const getPropCache = (
  el: any,
  key: '$ac' | '$pc',
): Record<string, any> | undefined =>
  isApplyingFallthroughProps ? undefined : el[key] || (el[key] = {})

function holdOwnValue(
  el: any,
  key: string,
  value: any,
  cache: Record<string, any>,
): boolean | undefined {
  const instance = currentInstance as VaporComponentInstance | null
  if (
    instance &&
    instance.hasFallthrough &&
    key in instance.attrs &&
    (!shouldUseFunctionalFallthrough(instance.type) ||
      isFunctionalFallthroughKey(key))
  ) {
    const prevProps = el.$dprops$
    const old = hasOwn(cache, key) ? cache[key] : undefined
    if (prevProps && !hasOwn(prevProps, key) && value !== old) {
      ;(el.$dprops$ = extend({}, prevProps))[key] = old
    }
    cache[key] = value
    return true
  }
}

const getOwnCache = (
  el: any,
  key: string,
): Record<string, any> | undefined | false =>
  !isFunctionalFallthroughKey(key) &&
  (el.$pc && hasOwn(el.$pc, key)
    ? el.$pc
    : el.$ac && hasOwn(el.$ac, key) && el.$ac)

function skipHydratedProp(
  el: any,
  key: string,
  value: any,
  forceHydrate: boolean,
  cache?: Record<string, any>,
): boolean {
  if (!isRecreatedNode(el)) {
    ;(__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
      attributeHasMismatch(el, key, value)
    if (skipHydratedWrite(el, key, value, forceHydrate)) {
      if (cache) cache[key] = value
      return true
    }
  }
  return false
}

export function setAttr(
  el: any,
  key: string,
  value: any,
  isSVG: boolean = false,
  forceHydrate: boolean = true,
): void {
  const cache = getPropCache(el, '$ac')
  if (cache && el.$root && holdOwnValue(el, key, value, cache)) return

  // special case for <input v-model type="checkbox"> with
  // :true-value & :false-value
  // store value as dom properties since non-string values will be
  // stringified.
  if (key === 'true-value') {
    ;(el as any)._trueValue = value
  } else if (key === 'false-value') {
    ;(el as any)._falseValue = value
  }

  if (isHydrating && skipHydratedProp(el, key, value, forceHydrate, cache)) {
    return
  }

  if (!cache || value !== cache[key] || !hasOwn(cache, key)) {
    if (cache) cache[key] = value
    if (
      isHydrating &&
      !isSVG &&
      !isRecreatedNode(el) &&
      (value == null
        ? !el.hasAttribute(key)
        : isString(value) && el.getAttribute(key) === value)
    ) {
      return
    }
    patchAttr(el, key, value, isSVG)
  }
}

export function setDOMProp(
  el: any,
  key: string,
  value: any,
  // a compiled call is a static key binding, see skipHydratedWrite
  forceHydrate: boolean = true,
  attrName?: string,
): void {
  const cache = getPropCache(el, '$pc')
  if (cache && el.$root && holdOwnValue(el, key, value, cache)) return

  if (isHydrating && skipHydratedProp(el, key, value, forceHydrate, cache)) {
    return
  }

  // DOM properties may normalize values differently from reflected attributes,
  // so compare against the previous binding and always perform the initial set.
  if (cache) {
    if (value === cache[key] && hasOwn(cache, key)) {
      return
    }
    cache[key] = value
  }

  if (
    isHydrating &&
    !isRecreatedNode(el) &&
    (key === 'id' ||
      key === 'title' ||
      key === 'target' ||
      key === 'placeholder') &&
    !el.tagName.includes('-') &&
    key in el &&
    el.getAttribute(key) === (value ?? null)
  ) {
    return
  }

  let needRemove = false
  if (value === '' || value == null) {
    const type = typeof el[key]
    if (type === 'boolean') {
      value = includeBooleanAttr(value)
    } else if (value == null && type === 'string') {
      // e.g. <div :id="null">
      value = ''
      needRemove = true
    } else if (type === 'number') {
      // e.g. <img :width="null">
      value = 0
      needRemove = true
    }
  }

  // some properties perform value validation and throw,
  // some properties has getter, no setter, will error in 'use strict'
  // eg. <select :type="null"></select> <select :willValidate="null"></select>
  try {
    el[key] = value
  } catch (e: any) {
    // do not warn if value is auto-coerced from nullish values
    if (__DEV__ && !needRemove) {
      warn(
        `Failed setting prop "${key}" on <${el.tagName.toLowerCase()}>: ` +
          `value ${value} is invalid.`,
        e,
      )
    }
  }
  needRemove && el.removeAttribute(attrName || key)
  // #6007 also set form state as attributes so they work with
  // <input type="reset"> or libs / extensions that expect attributes
  if ((key === 'checked' || key === 'selected') && !el.tagName.includes('-')) {
    patchAttr(el, key, value, false, true)
  }
}

export function setClass(
  el: TargetElement,
  value: any,
  isSVG: boolean = false,
  isNormalized: boolean = false,
): void {
  // Normalized toggles clone an empty class. A missing binding stays absent.
  const skipInitialEmpty = isNormalized || value == null
  if (!isNormalized) value = normalizeClass(value)
  const isRoot = !!el.$root
  if (isRoot) {
    const layer = isApplyingFallthroughProps ? '$clsi$' : '$clsi'
    const prev = el[layer]
    if (value === prev) return
    el[layer] = value
    if (!isHydrating || isRecreatedNode(el)) {
      value = mergeClassLayers(
        el,
        isApplyingFallthroughProps && prev === undefined,
        isSVG,
      )
      // a hydrated root can be an svg element its template does not know of;
      // fallthrough already passes `el.namespaceURI === svgNS`
      if (!isApplyingFallthroughProps) isSVG = true
    }
  }
  if (isHydrating && !isRecreatedNode(el)) {
    if (__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) {
      if (!isRoot && isClonedSlotContent()) {
        queuePostFlushCb(() => classHasMismatch(el, value, !!el.$root))
      } else {
        classHasMismatch(el, value, isRoot)
      }
    }
    // what a root shows is not known without parsing its template
    el.$cls = isRoot ? null : value
    return
  }

  const prevClass = el.$cls
  if (value !== prevClass) {
    if (skipInitialEmpty && value === '' && prevClass === undefined) return
    el.$cls = value
    if (isTransitionEnabled) {
      patchClass(el, value, isSVG)
    } else if (value === undefined) {
      el.removeAttribute('class')
    } else if (isSVG) {
      el.setAttribute('class', value)
    } else {
      el.className = value
    }
  }
}

// The class of a root: its own, which its binding or else its template gives
// it, then the fallthrough one. That one first comes after the directives on
// the root ran, and keeps what they added.
function mergeClassLayers(
  el: any,
  isInitial: boolean,
  isSVG: boolean,
): string | undefined {
  const own = isInitial
    ? isSVG
      ? el.getAttribute('class')
      : el.className || null
    : el.$clsi !== undefined
      ? el.$clsi
      : el.$root().cls
  const attrs = el.$clsi$
  return own && attrs && own !== attrs
    ? `${own} ${attrs}`
    : own || (attrs == null ? own : attrs)
}

export function setClassName(
  el: TargetElement,
  flags: number,
  cls: string | string[],
  prefix: string = '',
  suffix: string = '',
): void {
  // The compiler passes static fragments/prefix/suffix, so flags uniquely
  // identify the rendered class string for this element. It is the element's
  // only own class binding, and a fallthrough class is a layer of its own.
  if (flags === el.$clsFlags) return

  if (
    !(__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
    isHydrating &&
    !el.$root &&
    !el.$tpl &&
    !isRecreatedNode(el)
  ) {
    // The server class is unknown. The first update may clear it.
    el.$cls = null
    el.$clsFlags = flags
    return
  }

  const single = isString(cls)
  let value = prefix
  if (single) {
    if (flags & 1) value += cls
  } else {
    // The compiler caps this at 31 entries because JS bitwise shifts are signed.
    for (let i = 0, bit = 1; i < cls.length; i++, bit <<= 1) {
      if (flags & bit) value += cls[i]
    }
  }
  if (!prefix && value.charCodeAt(0) === 32) {
    value = value.slice(1)
  }
  if (suffix) {
    value = value ? `${value} ${suffix}` : suffix
  }

  // Older single-key templates did not clone the empty class attribute.
  setClass(el, value, false, !single)
  el.$clsFlags = flags
}

// Defer css-var style mismatch checks until instance.block is set, so root
// ownership can be resolved before adding owner css vars to expected styles.
function shouldDeferCheckStyleMismatch(el: TargetElement): boolean {
  return (
    hasCssVarsInOwnerChain(currentInstance as VaporComponentInstance | null) ||
    hasCssVars((el as HTMLElement).style)
  )
}

function hasCssVarsInOwnerChain(
  instance: VaporComponentInstance | null,
): boolean {
  while (instance) {
    if ((instance as GenericComponentInstance).getCssVars) {
      return true
    }
    instance = instance.parent as VaporComponentInstance | null
  }
  return false
}

function hasCssVars(style: CSSStyleDeclaration): boolean {
  for (let i = 0; i < style.length; i++) {
    if (style.item(i).startsWith('--')) {
      return true
    }
  }
  return false
}

// The content of a slot whose vnode a vdom component cloned: its root becomes
// one once the slot has rendered (see `adoptRoot`), with the attrs the server
// merged into it. What it binds itself is compared knowing that.
function isClonedSlotContent(): boolean {
  if (!isInteropEnabled) return false
  const boundary = currentRenderContext.slotBoundary
  const owner = boundary && boundary.fallthroughOwner
  return !!owner && owner.instance === currentInstance
}

function checkHydrationStyleMismatch(
  el: TargetElement,
  value: any,
  normalizedValue: string | NormalizedStyle | undefined,
  isIncremental: boolean,
): void {
  if (shouldDeferCheckStyleMismatch(el)) {
    const instance = currentInstance as VaporComponentInstance
    queuePostFlushCb(() => {
      if (__DEV__ && instance) pushWarningContext(instance)
      try {
        styleHasMismatch(el, value, normalizedValue, isIncremental, instance)
      } finally {
        if (__DEV__ && instance) popWarningContext()
      }
    })
  } else if (
    !(vShowOriginalDisplay in el) &&
    (el as HTMLElement).style.display === 'none'
  ) {
    // a v-show bound later in this pass may own the server's `display: none`:
    // check once it has, against the style the server rendered
    const actual = el.getAttribute('style')
    const instance = currentInstance
    queueAfterHydration(() => {
      if (__DEV__ && instance) pushWarningContext(instance)
      styleHasMismatch(
        el,
        value,
        normalizedValue,
        isIncremental,
        instance,
        actual,
      )
      if (__DEV__ && instance) popWarningContext()
    })
  } else {
    styleHasMismatch(el, value, normalizedValue, isIncremental)
  }
}

export function setStyle(el: TargetElement, value: any): void {
  // #11372: object style values are iterated during patch instead of
  // normalization, but the patch is skipped during hydration, so iterate
  // the reactive object here to track its keys
  if (isHydrating && isReactive(value)) for (const key in value) value[key]
  const normalizedValue = normalizeStyle(value)
  const isRoot = !!el.$root
  const next = isRoot ? layerStyle(el, normalizedValue) : normalizedValue
  if (isHydrating && !isRecreatedNode(el)) {
    if (__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) {
      if (isRoot) {
        // only the merge matches the server; the fallthrough write checks it
        const instance = currentInstance as VaporComponentInstance | null
        if (
          isApplyingFallthroughProps ||
          !(instance && instance.hasFallthrough && 'style' in instance.attrs)
        ) {
          checkHydrationStyleMismatch(el, next, next, true)
        }
      } else if (isClonedSlotContent()) {
        const instance = currentInstance
        queuePostFlushCb(
          () =>
            // the attrs' own style was checked merged over this one
            '$styi$' in el ||
            styleHasMismatch(el, value, next, !!el.$root, instance),
        )
      } else {
        checkHydrationStyleMismatch(el, value, next, false)
      }
    }
    el.$sty = next
    if (onHydrateStyleVShow) onHydrateStyleVShow(el)
    return
  }

  patchStyle(el, el.$sty, (el.$sty = next))
}

// The style of a root: the fallthrough one merged over its own. Kept an object
// so that a removed layer never drops the attribute and its css vars.
function layerStyle(
  el: any,
  value: string | NormalizedStyle | undefined,
): NormalizedStyle | undefined {
  if (isString(value)) value = parseStringStyle(value)
  el[isApplyingFallthroughProps ? '$styi$' : '$styi'] = value
  if (!('$styi$' in el)) return value
  const own = el.$styi !== undefined ? el.$styi : el.$root().sty
  return own ? extend({}, own, el.$styi$) : el.$styi$ || {}
}

// Registered by vShow.ts when applyVShow runs so apps without v-show
// tree-shake hydrateVShowDisplay completely.
let onHydrateStyleVShow: ((el: TargetElement) => void) | undefined

export function registerVShowStyleHydration(
  fn: (el: TargetElement) => void,
): void {
  onHydrateStyleVShow = fn
}

/**
 * Re-applies a select's selection whenever its options change, whoever
 * renders them.
 */
export function observeSelect(el: Element, sync: () => void): void {
  const observer = new MutationObserver(records => {
    // a binding writes the select's own `value` attribute with its value
    if (records.some(r => r.target !== el || r.attributeName !== 'value')) {
      sync()
    }
  })
  observer.observe(el, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['value', 'multiple'],
  })
  onScopeDispose(() => observer.disconnect())
}

// a select with nothing selected reads '' too, but a bound '' may still
// have an option to select, e.g. a disabled placeholder
function getLiveValue(el: TargetElement): string | null | undefined {
  return (el as HTMLSelectElement).selectedIndex === -1 ? null : el.value
}

/**
 * A select's `value` is matched against its options: applied here once they
 * have rendered, and again whenever they change.
 */
export function syncSelectValue(el: TargetElement): void {
  const sync = () => {
    if ('_value' in el) {
      const value = el._value == null ? '' : String(el._value)
      if (getLiveValue(el) !== value) el.value = value
    }
  }
  sync()
  observeSelect(el, sync)
}

export function setValue(
  el: TargetElement,
  value: any,
  forceHydrate: boolean = true,
): void {
  const cache = el.$root ? getPropCache(el, '$pc') : undefined
  if (cache) {
    if (holdOwnValue(el, 'value', value, cache)) return
    cache.value = value
  }
  const { tagName } = el
  // store value as _value as well since
  // non-string values will be stringified.
  const valueDep = el._valueDep
  const oldRawValue = valueDep && ('_value' in el ? el._value : el.value)
  el._value = value
  if (valueDep && hasChanged(value, oldRawValue)) {
    triggerDep(valueDep, el, '_value', value, oldRawValue)
  }

  const isCleanHydration = isHydrating && !isRecreatedNode(el)
  if (isCleanHydration) {
    ;(__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
      attributeHasMismatch(
        el,
        'value',
        isString(value) ? getClientText(el, value) : value,
      )
    if (skipHydratedWrite(el, 'value', value, forceHydrate)) {
      return
    }
  }

  // #4956: <option> value will fallback to its text content so we need to
  // compare against its attribute value instead.
  const oldValue =
    tagName === 'OPTION' ? el.getAttribute('value') : getLiveValue(el)
  const newValue = value == null ? '' : String(value)
  if (oldValue !== newValue) {
    el.value = newValue
  }
  // #6007 also set value as an attribute so it works with
  // <input type="reset"> or libs / extensions that expect attributes
  if (value == null) {
    if (!isCleanHydration || el.hasAttribute('value')) {
      el.removeAttribute('value')
    }
  } else if (
    !isCleanHydration ||
    (tagName === 'OPTION' ? oldValue : el.getAttribute('value')) !== newValue
  ) {
    el.setAttribute('value', newValue)
  }
}

function hydrateText(
  el: Text & { $txt?: string },
  value: string,
  cache: boolean,
): boolean {
  if (el.data === value) {
    if (cache) el.$txt = value
    return true
  }
  const parent = !isRecreatedNode(el) ? el.parentNode : null
  if (parent && !isRecreatedNode(parent)) {
    const clientText = getClientText(parent, value)
    if (el.data == clientText) {
      if (cache) el.$txt = clientText
      return true
    }

    if (
      parent.nodeType === 1 &&
      !isMismatchAllowed(parent as Element, MismatchTypes.TEXT)
    ) {
      ;(__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
        warnHydrationTextMismatch(el, value)
      logMismatchError()
    }
  }
  return false
}

/**
 * Only called on text nodes!
 * Compiler should also ensure value passed here is already converted by
 * `toDisplayString`
 */
export function setText(el: Text & { $txt?: string }, value: string): void {
  if (isHydrating && hydrateText(el, value, true)) return
  if (el.$txt !== value) {
    el.data = el.$txt = value
  }
}

/**
 * One-time text initialization for text nodes that never update reactively
 * (e.g. v-for key-only bindings). Skips the `$txt` expando cache while keeping
 * SSR hydration mismatch handling.
 */
export function setTextOnce(el: Text, value: string): void {
  if (isHydrating && hydrateText(el, value, false)) return
  el.data = value
}

/**
 * Used by setDynamicProps and `textContent` bindings. Like vdom, the value is
 * assigned as it is: the dom property turns it into a string.
 */
export function setElementText(
  el: Node & { $txt?: unknown },
  value: unknown,
  forceHydrate: boolean = true,
): void {
  if (isHydrating && !isRecreatedNode(el)) {
    const clientText = getClientText(el, value == null ? '' : String(value))
    if (el.textContent === clientText) {
      el.$txt = value
      return
    }

    if (!isMismatchAllowed(el as Element, MismatchTypes.TEXT)) {
      ;(__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
        warn(
          `Hydration text content mismatch on`,
          el,
          `\n  - rendered on server: ${el.textContent}` +
            `\n  - expected on client: ${clientText}`,
        )
      logMismatchError()
    }
    if (skipHydratedWrite(el as Element, 'textContent', value, forceHydrate)) {
      el.$txt = value
      return
    }
  }

  if (el.$txt !== value) {
    el.textContent = el.$txt = value as string
  }
}

const HTML_ENTITY_RE = /&[#a-zA-Z]/

function hasSameHtml(el: Element, value: unknown): boolean {
  if (isString(value) && !value.includes('<') && !HTML_ENTITY_RE.test(value)) {
    const first = el.firstChild
    if (!value) return !first && el.tagName !== 'TEMPLATE'
    return (
      !!first &&
      first.nodeType === 3 &&
      !first.nextSibling &&
      (first as Text).data === value
    )
  }
  return el.innerHTML === `${value}`
}

export function setHtml(
  el: TargetElement,
  value: any,
  forceHydrate: boolean = true,
): void {
  // cache the raw value: a trusted types policy returns a new object per call
  value = value == null ? '' : value
  // during hydration a static key binding replaces the server content, like
  // vdom, unless it already matches: re-assigning equal html would re-create
  // every child. A spread key keeps it; neither warns
  if (
    isHydrating &&
    !isRecreatedNode(el) &&
    (skipHydratedWrite(el, 'innerHTML', value, forceHydrate) ||
      hasSameHtml(el, value))
  ) {
    el.$html = value
    return
  }
  if (el.$html !== value) {
    el.innerHTML = unsafeToTrustedHTML((el.$html = value)) as string
  }
}

export function setDynamicProps(
  el: any,
  args: any[],
  staticKeys?: string[],
  isSVG?: boolean,
): void {
  patchDynamicProps(
    el,
    // an object the element can keep: a lone one is the user's own
    args.length > 1 ? mergeProps(...args) : extend({}, args[0]),
    isSVG,
    staticKeys,
  )
}

export function setDynamicEvents(
  el: HTMLElement,
  events: Record<string, EventHandlerValue>,
): void {
  patchDynamicProps(el, toHandlers(events, true))
}

export function patchDynamicProps(
  el: any,
  props: Record<string, any>,
  isSVG?: boolean,
  staticKeys?: string[] | boolean | 0,
): void {
  if ((isCustomElementPropEnabled || isCustomElementDefined) && el._isVueCE) {
    // a Vue custom element updates once for the whole patch, like vdom's
    // patchElement
    el._beginPatch()
    try {
      doPatchDynamicProps(el, props, isSVG, staticKeys)
    } finally {
      el._endPatch()
    }
  } else {
    doPatchDynamicProps(el, props, isSVG, staticKeys)
  }
}

function doPatchDynamicProps(
  el: any,
  props: Record<string, any>,
  isSVG?: boolean,
  staticKeys?: string[] | boolean | 0,
): void {
  const isFallthrough = isApplyingFallthroughProps
  const cacheKey = isFallthrough ? '$dprops$' : '$dprops'
  const prevProps = el[cacheKey] as Record<string, any> | undefined
  const hasOwnCache = isFallthrough && (el.$pc || el.$ac)
  let valueCache = hasOwn(props, 'value') ? props : undefined

  if (prevProps) {
    for (const key in prevProps) {
      if (
        hasOwn(prevProps, key) &&
        !hasOwn(props, key) &&
        !isReservedProp(key)
      ) {
        // not null first: an element loses the focus with its tabindex.
        const cache = hasOwnCache && getOwnCache(el, key)
        const own = cache ? cache[key] : null
        if (key === 'value' && cache) {
          valueCache = cache
        } else if (own == null || hasChanged(own, prevProps[key])) {
          setDynamicProp(el, key, own, isSVG)
        }
      }
    }
  }

  for (const key in props) {
    if (!hasOwn(props, key) || isReservedProp(key) || key === 'value') continue
    const value = props[key]
    // Events, class, and style objects can mutate in place; fallthrough skips
    // $ac/$pc so non-layered objects compare here.
    const prev =
      prevProps &&
      (hasOwn(prevProps, key) ? prevProps : hasOwnCache && getOwnCache(el, key))
    if (
      prev &&
      !isOn(key) &&
      (value == null ||
        typeof value !== 'object' ||
        (isFallthrough && !isFunctionalFallthroughKey(key))) &&
      !hasChanged(prev[key], value)
    ) {
      continue
    }
    setDynamicProp(
      el,
      key,
      value,
      isSVG,
      isHydrating
        ? staticKeys === true || !!(staticKeys && staticKeys.includes(key))
        : false,
    )
  }
  // like vdom, set value after the other props since it can depend on them,
  // e.g. min/max of a range input (#2325, #4024), even if it is unchanged
  if (valueCache) {
    setDynamicProp(
      el,
      'value',
      valueCache.value,
      isSVG,
      isHydrating
        ? staticKeys === true || !!(staticKeys && staticKeys.includes('value'))
        : false,
    )
  }

  el[cacheKey] = props
}

/**
 * @internal
 */
export function setDynamicProp(
  el: TargetElement,
  key: string,
  value: any,
  isSVG: boolean = false,
  forceHydrate: boolean = false,
): void {
  const rawKey = key
  if (key === 'class') {
    // A nullish own class is omitted. During hydration adopt the empty
    // attribute rendered by SSR, just like any other normalized class.
    const omit =
      value == null &&
      !isApplyingFallthroughProps &&
      (!isHydrating || isRecreatedNode(el))
    setClass(el, omit ? undefined : value, isSVG, omit)
  } else if (key === 'style') {
    setStyle(el, value)
  } else if (isOn(key)) {
    setListener(el, key, value)
  } else if (
    // force hydrate v-bind with .prop modifiers
    key[0] === '.'
      ? ((key = key.slice(1)), (forceHydrate = true))
      : key[0] === '^'
        ? ((key = key.slice(1)), false)
        : shouldSetAsProp(el, key, value, isSVG)
  ) {
    if (key === 'innerHTML') {
      setHtml(el, value, forceHydrate)
    } else if (key === 'textContent') {
      setElementText(el, value, forceHydrate)
    } else if (key === 'value' && canSetValueDirectly(el.tagName)) {
      setValue(el, value, forceHydrate)
    } else {
      // Native handlers share one DOM slot across the prop and attr setters.
      if (isNativeOn(rawKey) && !isApplyingFallthroughProps) {
        getPropCache(el, '$ac')![key] = value
      }
      setDOMProp(el, key, value, forceHydrate)
    }
  } else if (
    (isCustomElementPropEnabled || isCustomElementDefined) &&
    // #11081 force set props for possible async custom element
    (el as VaporElement)._isVueCE &&
    // #12408 check if it's declared prop or it's async custom element
    (shouldSetAsPropForVueCE(el as VaporElement, key) ||
      // @ts-expect-error _def is private
      ((el as VaporElement)._def.__asyncLoader &&
        (/[A-Z]/.test(key) || !isString(value))))
  ) {
    setDOMProp(el, camelize(key), value, forceHydrate, key)
  } else {
    if (isNativeOn(rawKey) && !isApplyingFallthroughProps) {
      getPropCache(el, '$pc')![key] = value
    }
    setAttr(el, key, value, isSVG, forceHydrate)
  }
}

// Make an element whose own class and style were set whole a root (see
// `$root`), so a layer of fallthrough attrs merges over them. What it holds
// becomes the base layer: its template class and style, or the value its own
// binding last set. Vdom interop and Transition, for a slot content root.
export function adoptRoot(el: any, attrs?: Record<string, any>): void {
  if (el.$root) return
  const isHydrated = isHydrating && !isRecreatedNode(el)
  // A hydrated element already holds the attrs about to hydrate over it: the
  // server merged them in. Its base layer is what its template gives it (see
  // `template`); without one, what is left once the attrs (as `mergeProps`
  // normalized them) are taken off.
  const tpl: (() => RootMeta) | undefined = isHydrated ? el.$tpl : undefined
  const merged = isHydrated && attrs ? attrs : EMPTY_OBJ
  const meta: { cls?: string; sty?: NormalizedStyle } = {}
  if (el.$cls != null) {
    el.$clsi = el.$cls
  } else if (!tpl) {
    let cls = el.getAttribute('class')
    if (cls && merged.class) {
      const classes = merged.class.split(/\s+/)
      cls = cls
        .split(/\s+/)
        .filter((c: string) => !classes.includes(c))
        .join(' ')
    }
    meta.cls = cls || undefined
  }
  if (hasOwn(el, '$sty')) {
    el.$styi = isString(el.$sty) ? parseStringStyle(el.$sty) : el.$sty
  } else if (!tpl) {
    const style = el.getAttribute('style')
    if (style !== null) {
      const sty = (meta.sty = parseStringStyle(style))
      for (const key in merged.style) {
        delete sty[key.startsWith('--') ? key : hyphenate(key)]
      }
      // v-show owns `display`: what it restores is the template value
      if (vShowOriginalDisplay in el) {
        const display = el[vShowOriginalDisplay]
        if (display) sty.display = display
        else delete sty.display
      }
    }
  }
  el.$root = tpl || (() => meta)
}

let isOptimized = false

/**
 * Optimize property lookup for cache properties on Element and Text nodes
 */
export function optimizePropertyLookup(): void {
  if (isOptimized) return
  isOptimized = true
  const proto = Element.prototype as any
  proto.$transition =
    proto.$key =
    proto.$evtclick =
    proto.$evti =
    proto.$vei =
    proto.$root =
    proto.$cls =
    proto.$clsFlags =
    // same reason as $txt below: an empty string would make the first
    // setHtml(el, '') a no-op and leave the original children in place
    proto.$html =
      undefined
  proto.$sty = ''
  // Initialize $txt to undefined instead of empty string to ensure setText()
  // properly updates the text node even when the value is empty string.
  // This prevents issues where setText(node, '') would be skipped because
  // $txt === '' would return true, leaving the original node data unchanged.
  ;(Text.prototype as any).$txt = undefined
}

function classHasMismatch(
  el: TargetElement | any,
  expected: string,
  isIncremental: boolean,
): boolean {
  const actual = el.getAttribute('class')
  const actualClassSet = toClassSet(actual || '')
  const expectedClassSet = toClassSet(expected)

  let hasMismatch: boolean = false
  if (isIncremental) {
    if (expected) {
      hasMismatch = Array.from(expectedClassSet).some(
        cls => !actualClassSet.has(cls),
      )
    }
  } else {
    hasMismatch = !isSetEqual(actualClassSet, expectedClassSet)
  }

  if (hasMismatch) {
    if (warnPropMismatch(el, 'class', MismatchTypes.CLASS, actual, expected)) {
      logMismatchError()
      return true
    }
  }

  return false
}

function styleHasMismatch(
  el: TargetElement | any,
  value: any,
  normalizedValue: string | NormalizedStyle | undefined,
  isIncremental: boolean,
  instance = currentInstance,
  actual: string | null = el.getAttribute('style'),
): boolean {
  const actualStyleMap = toStyleMap(actual || '')
  const expected = isString(value) ? value : stringifyStyle(normalizedValue)
  const expectedStyleMap = toStyleMap(expected)

  // If `v-show=false`, `display: 'none'` should be added to expected
  if (el[vShowHidden]) {
    expectedStyleMap.set('display', 'none')
  }

  // handle css vars, which only dev builds expose
  if (__DEV__ && isVaporComponent(instance)) {
    resolveCssVars(instance, el, expectedStyleMap)
  }

  let hasMismatch: boolean = false
  if (isIncremental) {
    if (expected) {
      // check if the expected styles are present in the actual styles
      hasMismatch = Array.from(expectedStyleMap.entries()).some(
        ([key, val]) => actualStyleMap.get(key) !== val,
      )
    }
  } else {
    hasMismatch = !isMapEqual(actualStyleMap, expectedStyleMap)
  }

  if (hasMismatch) {
    if (warnPropMismatch(el, 'style', MismatchTypes.STYLE, actual, expected)) {
      logMismatchError()
      return true
    }
  }

  return false
}

/**
 * dev only
 */
function resolveCssVars(
  instance: VaporComponentInstance,
  block: Block,
  expectedMap: Map<string, string>,
): void {
  if (!instance.isMounted) return
  const rootBlocks = normalizeBlock(instance)
  const nodes = normalizeBlock(block)
  const isRoot = nodes.every(b => rootBlocks.includes(b))
  if (
    (instance as GenericComponentInstance).getCssVars &&
    (isRoot || isTeleportRoot(instance.block, nodes))
  ) {
    const cssVars = (instance as GenericComponentInstance).getCssVars!()
    for (const key in cssVars) {
      const value = normalizeCssVarValue(cssVars[key])
      expectedMap.set(`--${getEscapedCssVarName(key, false)}`, value)
    }
  }

  if (isRoot && instance.parent) {
    if (isVaporComponent(instance.parent)) {
      resolveCssVars(instance.parent, instance.block, expectedMap)
    } else if (isInteropEnabled && instance.interopVNode) {
      // a vdom parent resolves its css vars from the vnode rendering this root
      resolveVNodeCssVars(
        instance.parent as ComponentInternalInstance,
        instance.interopVNode,
        expectedMap,
      )
    }
  }
}

/**
 * dev only. The roots of a teleport on the root chain carry the owner's css
 * vars too.
 */
function isTeleportRoot(block: Block, nodes: Node[]): boolean {
  if (isArray(block)) {
    return block.some(b => isTeleportRoot(b, nodes))
  }
  if (isTeleportEnabled && isTeleportFragment(block)) {
    const roots = normalizeBlock(block.nodes)
    return (
      nodes.every(n => roots.includes(n)) || isTeleportRoot(block.nodes, nodes)
    )
  }
  return isFragment(block) && isTeleportRoot(block.nodes, nodes)
}

function attributeHasMismatch(el: any, key: string, value: any): boolean {
  if (isValidHtmlOrSvgAttribute(el, key)) {
    const { actual, expected } = getAttributeMismatch(el, key, value)
    if (actual !== expected) {
      if (
        warnPropMismatch(el, key, MismatchTypes.ATTRIBUTE, actual, expected)
      ) {
        logMismatchError()
        return true
      }
    }
  }
  return false
}

function getClientText(el: Node, value: string): string {
  // innerHTML normalizes \r\n and \r into a single \n in the DOM
  if (value.indexOf('\r') !== -1) value = value.replace(/\r\n?/g, '\n')
  if (
    value[0] === '\n' &&
    ((el as Element).tagName === 'PRE' ||
      (el as Element).tagName === 'TEXTAREA')
  ) {
    value = value.slice(1)
  }
  return value
}

// a compiled call is a static key binding and is written during hydration like
// every key in vdom's dynamicProps; a key setDynamicProp resolves at runtime
// only when it is one of those static keys or the server markup cannot carry
// it. Re-assigning an equal src / href can reload the resource, so an
// unchanged url is adopted as-is.
function skipHydratedWrite(
  el: Element,
  key: string,
  value: any,
  forceHydrate: boolean,
): boolean {
  return (
    (!forceHydrate && !shouldForceHydrate(el, key)) ||
    isUnchangedResourceProp(el, key, value)
  )
}

function shouldForceHydrate(el: Element, key: string): boolean {
  const { tagName } = el
  return (
    ((tagName === 'INPUT' || tagName === 'OPTION') &&
      (key.endsWith('value') || key === 'indeterminate')) ||
    (key === 'value' && tagName === 'SELECT') ||
    // force hydrate custom element dynamic props
    tagName.includes('-')
  )
}
