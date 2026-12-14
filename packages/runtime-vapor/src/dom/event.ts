import {
  type ReactiveEffect,
  activeSub,
  onEffectCleanup,
} from '@vue/reactivity'
import { EMPTY_ARR, isArray } from '@vue/shared'
import {
  ErrorCodes,
  type GenericComponentInstance,
  callWithAsyncErrorHandling,
  currentInstance,
  parseEventName,
  withKeys as withDomKeys,
  withModifiers as withDomModifiers,
} from '@vue/runtime-dom'
import { isApplyingFallthroughProps } from '../component'
import { inOnce } from '../once'

type EventHandler = (...args: any[]) => any
export type EventHandlerValue = EventHandler | EventHandler[]
type MaybeEventHandlerValue = EventHandlerValue | null | undefined

export function addEventListener(
  el: Element,
  event: string,
  handler: (...args: any) => any,
  options?: AddEventListenerOptions,
) {
  el.addEventListener(event, handler, options)
  return (): void => el.removeEventListener(event, handler, options)
}

export function on(
  el: Element,
  event: string,
  handler: EventHandlerValue,
  options?: AddEventListenerOptions,
): void {
  if (isArray(handler)) {
    handler.forEach(fn => on(el, event, fn, options))
  } else {
    if (!handler) return
    // no cleanup closure: static listeners live and die with the element
    el.addEventListener(event, createInvoker(handler), options)
  }
}

export function onBinding(
  el: Element,
  event: string,
  handler: EventHandlerValue,
  options?: AddEventListenerOptions,
): void {
  // a v-once region runs the binding once, outside any effect
  if (inOnce) return on(el, event, handler, options)
  if (isArray(handler)) {
    handler.forEach(fn => onBinding(el, event, fn, options))
    return
  }
  if (!handler) return
  if (options && options.once) {
    // #15378 avoid re-registering invoked once listeners on effect re-runs
    const firedKey = `$evtonce_${options.capture ? 1 : 0}_${event}`
    if ((el as any)[firedKey]) return
    const invoker = handler
    handler = (...args: any[]) => {
      ;(el as any)[firedKey] = true
      return invoker(...args)
    }
  }
  const cleanup = addEventListener(el, event, createInvoker(handler), options)
  // a re-run replaces the listener; a stopped effect leaves it to live and
  // die with the element, like a static one
  const effect = activeSub as ReactiveEffect
  onEffectCleanup(() => {
    if (effect.active) cleanup()
  })
}

interface Invoker {
  own: MaybeEventHandlerValue
  attrs: MaybeEventHandlerValue
  handlers: EventHandler[]
  remove: (() => void) | undefined
  fired: boolean
}

/**
 * A dynamic listener keeps one native listener per key across effect re-runs,
 * like a vdom invoker. A root's own `on*` binding and the fallthrough one are
 * two layers of it: the own handlers run first, then the fallthrough ones not
 * already among them, so re-binding either layer keeps that order. #15635
 */
export function setListener(
  el: Element & { $vei?: Record<string, Invoker> },
  key: string,
  value: MaybeEventHandlerValue,
): void {
  const invokers = el.$vei || (el.$vei = {})
  const invoker =
    invokers[key] ||
    (invokers[key] = {
      own: null,
      attrs: null,
      handlers: EMPTY_ARR as any,
      remove: undefined,
      fired: false,
    })
  invoker[isApplyingFallthroughProps ? 'attrs' : 'own'] = value
  if (composeHandlers(invoker).length) {
    if (!invoker.remove && !invoker.fired) attachInvoker(el, key, invoker)
  } else if (invoker.remove) {
    invoker.remove()
    invoker.remove = undefined
  }
}

function composeHandlers(invoker: Invoker): EventHandler[] {
  const { own, attrs } = invoker
  const handlers: EventHandler[] = (invoker.handlers = [])
  if (isArray(own)) {
    for (const fn of own) if (fn) handlers.push(fn)
  } else if (own) {
    handlers.push(own)
  }
  if (attrs) {
    // `$attrs` rebuilds its merged array on every read, so the fallthrough
    // handlers are compared one by one against the own ones; mergeProps
    // compares values instead, so own `[a]` with attrs `[a, b]` runs `a` once
    // here and twice in vdom
    const ownCount = handlers.length
    for (const fn of isArray(attrs) ? attrs : [attrs]) {
      if (fn) {
        const at = handlers.indexOf(fn)
        if (at < 0 || at >= ownCount) handlers.push(fn)
      }
    }
  }
  return handlers
}

function attachInvoker(el: Element, key: string, invoker: Invoker): void {
  const [event, options] = parseEventName(key)
  const once = !!options && (options as AddEventListenerOptions).once
  const i = currentInstance
  invoker.remove = addEventListener(
    el,
    event,
    (e: Event) => {
      // #15378 the browser drops a once listener after this call
      if (once) invoker.fired = true
      // a sync replaces the array, so this is a snapshot of the call
      const handlers = invoker.handlers
      if (handlers.length > 1) {
        const originalStop = e.stopImmediatePropagation
        e.stopImmediatePropagation = () => {
          originalStop.call(e)
          ;(e as any)._stopped = true
        }
      }
      const args = [e]
      for (const handler of handlers) {
        if ((e as any)._stopped) break
        callWithAsyncErrorHandling(
          handler,
          i,
          ErrorCodes.NATIVE_EVENT_HANDLER,
          args,
        )
      }
    },
    options,
  )
}

export function delegate(el: any, event: string, handler: EventHandler): void {
  const key = `$evt${event}`
  const existing = el[key]
  const invoker = createInvoker(handler)
  if (existing) {
    if (isArray(existing) && (existing as DelegatedHandlerList).__v_evt) {
      existing.push(invoker)
    } else {
      const prev = existing.__v_invoker
        ? existing
        : createInvokerWithInstance(existing, el.$evti || null)
      const list: DelegatedHandlerList = [prev, invoker]
      list.__v_evt = true
      el[key] = list
    }
  } else {
    el[key] = invoker
  }
}

type DelegatedHandler = EventHandler & { __v_invoker?: true }
type DelegatedHandlerList = DelegatedHandler[] & { __v_evt?: true }

/**
 * Event delegation borrowed from solid
 */
const delegatedEvents = /*@__PURE__*/ Object.create(null)

export const delegateEvents = (...names: string[]): void => {
  for (const name of names) {
    if (!delegatedEvents[name]) {
      delegatedEvents[name] = true
      document.addEventListener(name, delegatedEventHandler)
    }
  }
}

function invokeDelegated(handler: DelegatedHandler, node: any, e: Event): void {
  if (handler.__v_invoker) {
    handler(e)
  } else {
    callWithAsyncErrorHandling(
      handler,
      node.$evti || null,
      ErrorCodes.NATIVE_EVENT_HANDLER,
      [e],
    )
  }
}

const delegatedEventHandler = (e: Event) => {
  const target = e.target as any
  let node =
    target && target.shadowRoot && e.composedPath
      ? e.composedPath()[0] || target
      : target
  if (target !== node) {
    Object.defineProperty(e, 'target', {
      configurable: true,
      value: node,
    })
  }
  const key = `$evt${e.type}`
  let hasCurrentTarget = false
  while (node !== null) {
    const handlers = node[key] as DelegatedHandler | DelegatedHandler[]
    if (handlers && !node.disabled) {
      if (!hasCurrentTarget) {
        hasCurrentTarget = true
        Object.defineProperty(e, 'currentTarget', {
          configurable: true,
          get() {
            return node || document
          },
        })
      }
      if (isArray(handlers)) {
        if ((handlers as DelegatedHandlerList).__v_evt) {
          for (let i = 0; i < handlers.length; i++) {
            invokeDelegated(handlers[i], node, e)
            if (e.cancelBubble) return
          }
        } else {
          callWithAsyncErrorHandling(
            handlers,
            node.$evti || null,
            ErrorCodes.NATIVE_EVENT_HANDLER,
            [e],
          )
          if (e.cancelBubble) return
        }
      } else {
        invokeDelegated(handlers, node, e)
        if (e.cancelBubble) return
      }
    }
    node =
      node.nodeType === 11 && node.host && node.host !== node
        ? node.host
        : node.parentNode
  }
}

export function getEventOwner(): GenericComponentInstance | null {
  return currentInstance
}

export function withVaporModifiers<
  T extends (event: Event, ...args: unknown[]) => any,
>(fn: T | null | undefined, modifiers: string[]): T {
  return createInvoker(
    typeof fn === 'function'
      ? withDomModifiers(
          fn,
          modifiers as Parameters<typeof withDomModifiers>[1],
        )
      : fn,
  ) as T
}

export function withVaporKeys<T extends (event: KeyboardEvent) => any>(
  fn: T | null | undefined,
  modifiers: string[],
): T {
  return createInvoker(
    typeof fn === 'function'
      ? (withDomKeys(fn, modifiers) as EventHandler)
      : fn,
  ) as T
}

function createInvokerWithInstance(
  handler: MaybeEventHandlerValue,
  i: GenericComponentInstance | null,
): DelegatedHandler {
  const invoker: DelegatedHandler = (...args: any[]) =>
    callWithAsyncErrorHandling(
      handler as EventHandlerValue,
      i,
      ErrorCodes.NATIVE_EVENT_HANDLER,
      args,
    )
  invoker.__v_invoker = true
  return invoker
}

export function createInvoker(handler: MaybeEventHandlerValue): EventHandler {
  return createInvokerWithInstance(handler, currentInstance)
}
