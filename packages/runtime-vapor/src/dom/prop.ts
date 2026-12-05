import {
  EMPTY_ARR,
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
  isSpecialBooleanAttr,
  isString,
  isSymbol,
  normalizeClass,
  normalizeCssVarValue,
  normalizeStyle,
  parseStringStyle,
  stringifyStyle,
  toDisplayString,
} from '@vue/shared'
import { type Dep, isReactive, triggerDep } from '@vue/reactivity'
import { type EventHandlerValue, setListener } from './event'
import {
  type ComponentInternalInstance,
  type GenericComponentInstance,
  MismatchTypes,
  type VShowElement,
  currentInstance,
  getAttributeMismatch,
  isFunctionalFallthroughKey,
  isMapEqual,
  isMismatchAllowed,
  isSetEqual,
  isUnchangedResourceProp,
  isValidHtmlOrSvgAttribute,
  logMismatchError,
  mergeProps,
  patchClass,
  patchStyle,
  popWarningContext,
  pushWarningContext,
  queuePostFlushCb,
  queuePostRenderEffect,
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
  xlinkNS,
} from '@vue/runtime-dom'
import {
  type VaporComponentInstance,
  isApplyingFallthroughProps,
  isVaporComponent,
  shouldUseFunctionalFallthrough,
} from '../component'
import {
  isHydrating,
  isRecreatedNode,
  queueAfterHydration,
  warnHydrationTextMismatch,
} from './hydration'
import { type Block, normalizeBlock } from '../block'
import type { VaporElement } from '../apiDefineCustomElement'
import type { RootMeta } from './template'
import { isTransitionEnabled } from '../transition'
import { isTeleportEnabled, isTeleportFragment } from '../teleport'
import { isFragment } from '../fragment'
import { isInteropEnabled } from '../vdomInteropState'
import { currentRenderContext } from '../renderContext'
import { inOnce } from '../once'
import { queueSelectUpdates, registerSelectUpdate } from '../renderEffect'

type TargetElement = Element & {
  $root?: boolean | RootMeta
  $html?: string
  $cls?: string
  $clsFlags?: number
  // a root's own class / style and the fallthrough one are two layers on
  // one element; `$sty` is the style merge last written
  $clsi?: string
  $clsi$?: string
  // the class the server rendered on a hydrated root, until its first update
  $clsh?: string | null
  $styi?: NormalizedStyle
  $styi$?: NormalizedStyle
  $sty?: NormalizedStyle | string | undefined
  value?: string
  _value?: any
  $valueBound?: boolean
  $dprops?: Record<string, any>
  /**
   * @internal
   */
  _valueDep?: Dep
}

const shouldSkipFallthroughKey = (el: TargetElement, key: string) => {
  const instance = currentInstance! as VaporComponentInstance
  return (
    !isApplyingFallthroughProps &&
    el.$root &&
    instance.hasFallthrough &&
    instance.type.inheritAttrs !== false &&
    key in instance.attrs &&
    (!shouldUseFunctionalFallthrough(instance.type) ||
      isFunctionalFallthroughKey(key))
  )
}

export function setProp(el: any, key: string, value: any): void {
  if (key in el) {
    setDOMProp(el, key, value)
  } else {
    setAttr(el, key, value)
  }
}

export function setAttr(
  el: any,
  key: string,
  value: any,
  isSVG: boolean = false,
  forceHydrate: boolean = true,
): void {
  if (shouldSkipFallthroughKey(el, key)) {
    return
  }

  // special case for <input v-model type="checkbox"> with
  // :true-value & :false-value
  // store value as dom properties since non-string values will be
  // stringified.
  if (key === 'true-value') {
    ;(el as any)._trueValue = value
  } else if (key === 'false-value') {
    ;(el as any)._falseValue = value
  }

  // prefixed so an attribute cannot take an internal slot, e.g. `$transition`
  const cacheKey = `$a$${key}`
  if (isHydrating && !isRecreatedNode(el)) {
    ;(__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
      attributeHasMismatch(el, key, value)
    if (skipHydratedWrite(el, key, value, forceHydrate)) {
      el[cacheKey] = value
      return
    }
  }

  if (value !== el[cacheKey] || !(cacheKey in el)) {
    el[cacheKey] = value
    if (isSVG && key.startsWith('xlink:')) {
      if (value != null) {
        el.setAttributeNS(xlinkNS, key, value)
      } else {
        el.removeAttributeNS(xlinkNS, key.slice(6, key.length))
      }
    } else {
      const isBoolean = isSpecialBooleanAttr(key)
      if (value == null || (isBoolean && !includeBooleanAttr(value))) {
        el.removeAttribute(key)
      } else {
        el.setAttribute(
          key,
          isBoolean ? '' : isSymbol(value) ? String(value) : value,
        )
      }
    }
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
  if (shouldSkipFallthroughKey(el, key)) {
    return
  }

  const cacheKey = `$p$${key}`
  if (isHydrating && !isRecreatedNode(el)) {
    ;(__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
      attributeHasMismatch(el, key, value)
    if (skipHydratedWrite(el, key, value, forceHydrate)) {
      el[cacheKey] = value
      return
    }
  }

  // DOM properties may normalize values differently from reflected attributes,
  // so compare against the previous binding and always perform the initial set.
  if (value === el[cacheKey] && cacheKey in el) {
    return
  }
  el[cacheKey] = value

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
    includeBooleanAttr(value)
      ? el.setAttribute(key, '')
      : el.removeAttribute(key)
  }
}

export function setClass(
  el: TargetElement,
  value: any,
  isSVG: boolean = false,
  isNormalized: boolean = false,
): void {
  if (el.$clsFlags !== undefined) el.$clsFlags = undefined
  if (el.$root) {
    setClassIncremental(el, value, isNormalized)
  } else {
    if (!isNormalized) value = normalizeClass(value)
    if (isHydrating && !isRecreatedNode(el)) {
      if (__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) {
        if (isClonedSlotContent()) {
          queuePostFlushCb(() => classHasMismatch(el, value, !!el.$root))
        } else {
          classHasMismatch(el, value, false)
        }
      }
      el.$cls = value
      return
    }

    if (value !== el.$cls) {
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
}

export function setClassName(
  el: TargetElement,
  flags: number,
  cls: string | string[],
  prefix: string = '',
  suffix: string = '',
): void {
  // The compiler passes static fragments/prefix/suffix, so flags uniquely
  // identify the rendered class string for this element. Generic setClass()
  // calls clear this cache before writing class through the slower path.
  if (flags === el.$clsFlags) return

  let value = prefix
  if (isString(cls)) {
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

  if (el.$root || isHydrating) {
    // Root fallthrough and hydration still need the existing setClass;
    // pass the rebuilt string as normalized to avoid doing that work twice.
    setClass(el, value, false, true)
  } else {
    el.$cls = value
    if (isTransitionEnabled) {
      patchClass(el, value, false)
    } else {
      el.className = value
    }
  }
  el.$clsFlags = flags
}

function setClassIncremental(
  el: any,
  value: any,
  isNormalized: boolean = false,
): void {
  const cacheKey = isApplyingFallthroughProps ? '$clsi$' : '$clsi'
  const normalizedValue = isNormalized ? value : normalizeClass(value)

  if (isHydrating && !isRecreatedNode(el)) {
    ;(__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
      classHasMismatch(el, normalizedValue, true)
    el[cacheKey] = normalizedValue
    // the server may have rendered other classes: the first update replaces them
    if (el.$clsh === undefined) el.$clsh = el.getAttribute('class')
    return
  }

  const prev = el[cacheKey]
  if ((value = el[cacheKey] = normalizedValue) !== prev) {
    const nextList = value ? value.split(/\s+/) : EMPTY_ARR
    if (value) {
      el.classList.add(...nextList)
    }
    const hydrated = el.$clsh
    if (hydrated !== undefined) el.$clsh = null
    const stale = hydrated ? (prev ? `${prev} ${hydrated}` : hydrated) : prev
    if (stale) {
      let kept: string[] | undefined
      for (const cls of stale.split(/\s+/)) {
        if (
          !nextList.includes(cls) &&
          !(kept ||= keptClasses(el)).includes(cls)
        ) {
          el.classList.remove(cls)
        }
      }
      if (hydrated && (kept ||= keptClasses(el)).length) {
        el.classList.add(...kept)
      }
    }
    if (
      value === undefined &&
      !el.classList.length &&
      el.$clsi$ === undefined
    ) {
      el.removeAttribute('class')
    }
  }
}

// tokens the other layer still holds; a root's own binding replaces its
// template class
function keptClasses(el: any): string[] {
  const other = isApplyingFallthroughProps ? el.$clsi : el.$clsi$
  return other !== undefined ? other.split(/\s+/) : el.$root.cls || EMPTY_ARR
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
  if (el.$root) {
    setStyleIncremental(el, value)
  } else {
    const normalizedValue = normalizeStyle(value)
    if (isHydrating && !isRecreatedNode(el)) {
      if (__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) {
        if (isClonedSlotContent()) {
          const instance = currentInstance
          queuePostFlushCb(
            () =>
              // the attrs' own style was checked merged over this one
              '$styi$' in el ||
              styleHasMismatch(
                el,
                value,
                normalizedValue,
                !!el.$root,
                instance,
              ),
          )
        } else {
          checkHydrationStyleMismatch(el, value, normalizedValue, false)
        }
      }
      el.$sty = normalizedValue
      hydrateVShowDisplay(el)
      return
    }

    patchStyle(el, el.$sty, (el.$sty = normalizedValue))
  }
}

function setStyleIncremental(el: any, value: any): void {
  const normalizedValue = isString(value)
    ? parseStringStyle(value)
    : (normalizeStyle(value) as NormalizedStyle | undefined)
  el[isApplyingFallthroughProps ? '$styi$' : '$styi'] = normalizedValue

  // the merge (fallthrough wins), kept an object so a removed layer never
  // drops the attribute and its css vars
  let next: NormalizedStyle | undefined = normalizedValue
  if ('$styi$' in el) {
    const base = el.$styi !== undefined ? el.$styi : el.$root.sty
    next = base ? extend({}, base, el.$styi$) : el.$styi$ || {}
  }

  if (isHydrating && !isRecreatedNode(el)) {
    if (
      (__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
      // only the merge matches the server; the fallthrough write checks it
      !shouldSkipFallthroughKey(el, 'style')
    ) {
      checkHydrationStyleMismatch(el, next, next, true)
    }
    el.$sty = next
    hydrateVShowDisplay(el)
    return
  }

  patchStyle(el, el.$sty, (el.$sty = next))
}

// Hydration skips the style patch, so mirror the client's v-show bookkeeping:
// the client style's display is what v-show restores when shown. Set after
// v-show, the style records it as patchStyle does; a v-show bound after the
// style reads it as on mount, where `display: none` restores nothing.
export function hydrateVShowDisplay(
  el: TargetElement,
  vShowBoundLast = false,
  authored?: string,
): void {
  if (vShowOriginalDisplay in el) {
    // no binding set the style: a root has what its template gives it, any
    // other element what the compiler passed its v-show
    const style = hasOwn(el, '$sty') ? el.$sty : (el.$root as RootMeta).sty
    let display = isString(style)
      ? parseStringStyle(style).display
      : style && style.display
    if (display == null) display = authored
    if (isArray(display)) display = display[display.length - 1]
    // patchStyle reads it back from the element, without the priority
    const value =
      display == null ? '' : String(display).replace(/\s*!important$/i, '')
    ;(el as VShowElement)[vShowOriginalDisplay] =
      vShowBoundLast && value === 'none' ? '' : value
  }
}

export function setValue(
  el: TargetElement,
  value: any,
  forceHydrate: boolean = true,
): void {
  if (shouldSkipFallthroughKey(el, 'value')) {
    return
  }

  const { tagName } = el
  if (!inOnce && tagName === 'SELECT') {
    if (el.$valueBound === undefined) {
      const update = () => {
        // v-model owns selection when both bindings are present.
        if (el.$valueBound && !('_modelValue' in el)) {
          const value = el._value == null ? '' : String(el._value)
          if (el.value !== value) el.value = value
        }
      }
      const registered = registerSelectUpdate(update)
      // The running effect may not have seen this selection update yet.
      const instance = currentInstance as VaporComponentInstance
      if (instance.isMounted) {
        if (isInteropEnabled && !instance.vapor) {
          queuePostRenderEffect(registered, instance.uid, instance.suspense)
        } else {
          queueSelectUpdates(instance)
        }
      }
    }
    el.$valueBound = true
  }

  // store value as _value as well since
  // non-string values will be stringified.
  const valueDep = el._valueDep
  const oldRawValue = valueDep && ('_value' in el ? el._value : el.value)
  el._value = value
  if (valueDep && hasChanged(value, oldRawValue)) {
    triggerDep(valueDep, el, '_value', value, oldRawValue)
  }

  if (isHydrating && !isRecreatedNode(el)) {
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
  const oldValue = tagName === 'OPTION' ? el.getAttribute('value') : el.value
  const newValue = value == null ? '' : String(value)
  if (oldValue !== newValue) {
    el.value = newValue
  }
  // #6007 also set value as an attribute so it works with
  // <input type="reset"> or libs / extensions that expect attributes
  if (value == null) {
    el.removeAttribute('value')
  } else {
    el.setAttribute('value', newValue)
  }
}

/**
 * Only called on text nodes!
 * Compiler should also ensure value passed here is already converted by
 * `toDisplayString`
 */
export function setText(el: Text & { $txt?: string }, value: string): void {
  const parent = isHydrating && !isRecreatedNode(el) ? el.parentNode : null
  if (parent && !isRecreatedNode(parent)) {
    const clientText = getClientText(parent, value)
    if (el.nodeValue == clientText) {
      el.$txt = clientText
      return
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

  if (el.$txt !== value) {
    el.nodeValue = el.$txt = value
  }
}

/**
 * Used by setDynamicProps and `textContent` bindings, so need to guard with
 * `toDisplayString`
 */
export function setElementText(
  el: Node & { $txt?: string },
  value: unknown,
  forceHydrate: boolean = true,
): void {
  value = toDisplayString(value)
  if (isHydrating && !isRecreatedNode(el)) {
    let clientText = getClientText(el, value as string)
    if (el.textContent === clientText) {
      el.$txt = clientText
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
      el.$txt = value as string
      return
    }
  }

  if (el.$txt !== value) {
    el.textContent = el.$txt = value as string
  }
}

export function setHtml(
  el: TargetElement,
  value: any,
  forceHydrate: boolean = true,
): void {
  value = value == null ? '' : unsafeToTrustedHTML(value)
  // like vdom, a static key binding replaces the server content during
  // hydration and a spread key keeps it; neither compares nor warns
  if (
    isHydrating &&
    !isRecreatedNode(el) &&
    skipHydratedWrite(el, 'innerHTML', value, forceHydrate)
  ) {
    el.$html = value
    return
  }
  if (el.$html !== value) {
    el.innerHTML = el.$html = value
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
    args.length > 1 ? mergeProps(...args) : args[0] || EMPTY_OBJ,
    isSVG,
    staticKeys,
  )
}

export function syncSelectValue(
  el: TargetElement,
  staticKeys?: string[],
): void {
  const props = el.$dprops!
  let key = '.value' in props ? '.value' : undefined
  if (
    'value' in props &&
    !(
      isHydrating &&
      !isRecreatedNode(el) &&
      skipHydratedWrite(
        el,
        'value',
        props.value,
        !!(staticKeys && staticKeys.includes('value')),
      )
    )
  ) {
    key = 'value'
  }
  if (!key || shouldSkipFallthroughKey(el, 'value')) {
    return
  }
  const value = props[key] == null ? '' : String(props[key])
  if (el.value !== value) {
    el.value = value
  }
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
  staticKeys?: string[],
): void {
  if (el._isVueCE) {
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
  staticKeys?: string[],
): void {
  const cacheKey = `$dprops${isApplyingFallthroughProps ? '$' : ''}`
  const prevProps = el[cacheKey] as Record<string, any> | undefined
  const nextProps: Record<string, any> = Object.create(null)

  if (prevProps) {
    for (const key in prevProps) {
      if (!(key in props)) {
        // like vdom, an omitted class renders no attribute
        if (key === 'class' && !isApplyingFallthroughProps) {
          setClass(el, undefined, isSVG, true)
        } else {
          setDynamicProp(el, key, null, isSVG)
        }
        if (
          (key === 'value' || key === '.value') &&
          el.tagName === 'SELECT' &&
          !shouldSkipFallthroughKey(el, 'value')
        ) {
          el.$valueBound = false
        }
      }
    }
  }

  const hydratedKeys = isHydrating ? staticKeys : undefined
  for (const key of Object.keys(props)) {
    if (isReservedProp(key)) continue
    const value = props[key]
    nextProps[key] = value
    if (key === 'value') continue
    // Events and objects can have stable identity with mutable internals, so
    // only skip unchanged primitive values.
    if (
      prevProps &&
      key in prevProps &&
      !isOn(key) &&
      (value == null || typeof value !== 'object') &&
      Object.is(prevProps[key], value)
    ) {
      continue
    }
    setDynamicProp(
      el,
      key,
      value,
      isSVG,
      hydratedKeys && hydratedKeys.includes(key),
    )
  }
  // like vdom, set value after the other props since it can depend on them,
  // e.g. min/max of a range input (#2325, #4024), even if it is unchanged
  if ('value' in nextProps) {
    setDynamicProp(
      el,
      'value',
      nextProps.value,
      isSVG,
      hydratedKeys && hydratedKeys.includes('value'),
    )
  }

  el[cacheKey] = nextProps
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
    // whether this own binding has set a class before (an omitted one too)
    const isSet = hasOwn(el, el.$root ? '$clsi' : '$cls')
    const cls = normalizeClass(value)
    setClass(el, cls, isSVG, true)
    // like vdom, an empty class renders an empty attribute; a nullish one does
    // not on its first write, as before
    if (
      !cls &&
      !isApplyingFallthroughProps &&
      (value === '' || isSet) &&
      (!isHydrating || isRecreatedNode(el)) &&
      !el.hasAttribute('class')
    ) {
      el.setAttribute('class', '')
    }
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
      if (isNativeOn(rawKey)) {
        ;(el as any)[`$a$${key}`] = value
      }
      setDOMProp(el, key, value, forceHydrate)
    }
  } else if (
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
    if (isNativeOn(rawKey)) {
      ;(el as any)[`$p$${key}`] = value
    }
    setAttr(el, key, value, isSVG, forceHydrate)
  }
  return value
}

// Make an element whose own class and style were set whole a root (see
// `$root`), so a layer of fallthrough attrs merges over them incrementally.
// What it holds becomes the base layer: its template class and style, or the
// value its own binding last set. Vdom interop and Transition, for a slot
// content root.
export function adoptRoot(el: any, attrs?: Record<string, any>): void {
  if (el.$root) return
  const isHydrated = isHydrating && !isRecreatedNode(el)
  // A hydrated element already holds the attrs about to hydrate over it: the
  // server merged them in. Its base layer is what its template gives it (see
  // `template`); without one, what is left once the attrs (as `mergeProps`
  // normalized them) are taken off.
  const tpl: RootMeta | undefined = isHydrated ? el.$tpl : undefined
  const hydrated = attrs && isHydrated && !tpl ? attrs : undefined
  const meta: { cls?: string[]; sty?: NormalizedStyle } = {}
  // the caches default to '' on the prototype (optimizePropertyLookup)
  if (hasOwn(el, '$cls')) {
    el.$clsi = el.$cls
  } else if (tpl) {
    meta.cls = tpl.cls
  } else if (el.classList.length) {
    meta.cls = Array.from(el.classList)
    if (hydrated && hydrated.class) {
      const merged = hydrated.class.split(/\s+/)
      meta.cls = meta.cls.filter(cls => !merged.includes(cls))
    }
  }
  if (hasOwn(el, '$sty')) {
    el.$styi = isString(el.$sty) ? parseStringStyle(el.$sty) : el.$sty
  } else if (tpl) {
    meta.sty = tpl.sty
  } else {
    const style = el.getAttribute('style')
    if (style !== null) {
      const sty = (meta.sty = parseStringStyle(style))
      if (hydrated && hydrated.style) {
        for (const key in hydrated.style) {
          delete sty[key.startsWith('--') ? key : hyphenate(key)]
        }
      }
      // v-show owns `display`: what it restores is the template value
      if (vShowOriginalDisplay in el) {
        const display = el[vShowOriginalDisplay]
        if (display) sty.display = display
        else delete sty.display
      }
    }
  }
  el.$root = meta
}

let isOptimized = false

/**
 * Optimize property lookup for cache properties on Element and Text nodes
 */
export function optimizePropertyLookup(): void {
  if (isOptimized) return
  isOptimized = true
  const proto = Element.prototype as any
  proto.$transition = undefined
  proto.$key = undefined
  proto.$evtclick = undefined
  proto.$vei = undefined
  proto.$root = false
  proto.$clsFlags = undefined
  proto.$cls = proto.$sty = ''
  // same reason as $txt below: an empty string would make the first
  // setHtml(el, '') a no-op and leave the original children in place
  proto.$html = undefined
  // Initialize $txt to undefined instead of empty string to ensure setText()
  // properly updates the text node even when the value is empty string.
  // This prevents issues where setText(node, '') would be skipped because
  // $txt === '' would return true, leaving the original nodeValue unchanged.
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
    // force hydrate custom element dynamic props
    tagName.includes('-')
  )
}
