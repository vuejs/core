import { NOOP, hyphenate, isArray, isFunction } from '@vue/shared'
import {
  type ComponentInternalInstance,
  ErrorCodes,
  callWithAsyncErrorHandling,
  warn,
} from '@vue/runtime-core'

interface Invoker extends EventListener {
  value: EventValue
  attached: number
}

type EventValue = Function | Function[]

export function addEventListener(
  el: Element,
  event: string,
  handler: EventListener,
  options?: EventListenerOptions,
): void {
  el.addEventListener(event, handler, options)
}

export function removeEventListener(
  el: Element,
  event: string,
  handler: EventListener,
  options?: EventListenerOptions,
): void {
  el.removeEventListener(event, handler, options)
}

const veiKey: unique symbol = Symbol('_vei')

export function patchEvent(
  el: Element & { [veiKey]?: Record<string, Invoker | undefined> },
  rawName: string,
  prevValue: EventValue | null,
  nextValue: EventValue | unknown,
  instance: ComponentInternalInstance | null = null,
): void {
  // vei = vue event invokers
  const invokers = el[veiKey] || (el[veiKey] = {})
  const existingInvoker = invokers[rawName]
  if (nextValue && existingInvoker) {
    // patch
    existingInvoker.value = __DEV__
      ? sanitizeEventValue(nextValue, rawName)
      : (nextValue as EventValue)
  } else {
    const [name, options] = parseEventName(rawName)
    if (nextValue) {
      // add
      const invoker = (invokers[rawName] = createInvoker(
        __DEV__
          ? sanitizeEventValue(nextValue, rawName)
          : (nextValue as EventValue),
        instance,
      ))
      addEventListener(el, name, invoker, options)
    } else if (existingInvoker) {
      // remove
      removeEventListener(el, name, existingInvoker, options)
      invokers[rawName] = undefined
    }
  }
}

const optionsModifierRE = /(Once|Passive|Capture)$/
const optionsModifierEventRE = /^on:?(?:Once|Passive|Capture)$/

export function parseEventName(
  name: string,
): [string, EventListenerOptions | undefined] {
  let options: EventListenerOptions | undefined
  let m
  while (
    (m = name.match(optionsModifierRE)) &&
    !optionsModifierEventRE.test(name)
  ) {
    if (!options) options = {}
    name = name.slice(0, name.length - m[1].length)
    ;(options as any)[m[1].toLowerCase()] = true
  }
  const event = name[2] === ':' ? name.slice(3) : hyphenate(name.slice(2))
  return [event, options]
}

// A monotonic logical clock, only advanced when an event is seen by a vue
// invoker for the first time. Handlers record the current value on attach, so
// comparing the two tells whether a handler existed before the event started.
let eventClock = 0
const vtsKey: unique symbol = Symbol('_vts')

function createInvoker(
  initialValue: EventValue,
  instance: ComponentInternalInstance | null,
) {
  const invoker: Invoker = (e: Event & { [vtsKey]?: number }) => {
    // async edge case vuejs/vue#6566
    // inner click event triggers patch, event handler
    // attached to outer element during patch, and triggered again. This
    // happens because browsers fire microtask ticks between event propagation.
    // this no longer happens for templates in Vue 3, but could still be
    // theoretically possible for hand-written render functions.
    // the solution: we stamp the clock value when a handler is attached, and
    // also stamp any event that was handled by vue for the first time with the
    // next clock value (instead of a timestamp, to avoid inconsistent event
    // timestamp implementations or events fired from iframes, e.g. #2513).
    // The handler would only fire if the event passed to it was fired
    // AFTER it was attached. Using a counter rather than Date.now() keeps
    // handlers attached in the same millisecond as the dispatch from being
    // mistaken for handlers attached by the event itself (#16908).
    if (!e[vtsKey]) {
      e[vtsKey] = ++eventClock
    } else if (e[vtsKey] <= invoker.attached) {
      return
    }
    const value = invoker.value
    if (isArray(value)) {
      const originalStop = e.stopImmediatePropagation
      e.stopImmediatePropagation = () => {
        originalStop.call(e)
        ;(e as any)._stopped = true
      }
      const handlers = value.slice()
      const args = [e]
      for (let i = 0; i < handlers.length; i++) {
        if ((e as any)._stopped) {
          break
        }
        const handler = handlers[i]
        if (handler) {
          callWithAsyncErrorHandling(
            handler,
            instance,
            ErrorCodes.NATIVE_EVENT_HANDLER,
            args,
          )
        }
      }
    } else {
      callWithAsyncErrorHandling(
        value,
        instance,
        ErrorCodes.NATIVE_EVENT_HANDLER,
        [e],
      )
    }
  }
  invoker.value = initialValue
  invoker.attached = eventClock
  return invoker
}

function sanitizeEventValue(value: unknown, propName: string): EventValue {
  if (isFunction(value) || isArray(value)) {
    return value as EventValue
  }
  warn(
    `Wrong type passed as event handler to ${propName} - did you forget @ or : ` +
      `in front of your prop?\nExpected function or array of functions, received type ${typeof value}.`,
  )
  return NOOP
}
