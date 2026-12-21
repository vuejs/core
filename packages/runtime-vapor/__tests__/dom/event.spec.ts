import { effectScope, ref } from '@vue/reactivity'
import { BindingTypes } from '@vue/compiler-dom'
import { nextTick } from '@vue/runtime-dom'
import {
  defineVaporComponent,
  delegate,
  delegateEvents,
  on,
  onBinding,
  renderEffect,
  setDynamicEvents,
  template,
} from '../../src'
import { compileToVaporRender, makeRender, renderParity } from '../_utils'

const define = makeRender<any>()

function renderWithElement(fn: (el: HTMLElement) => void): HTMLElement {
  const Comp = defineVaporComponent({
    setup() {
      const n0 = template('<div></div>', 1)() as HTMLElement
      fn(n0)
      return n0
    },
  })
  return define(Comp).render().host.children[0] as HTMLElement
}

describe('dom event', () => {
  delegateEvents('click')

  test('on', () => {
    const handler = vi.fn()
    const el = renderWithElement(el => {
      on(el, 'click', handler)
    })
    el.click()
    expect(handler).toHaveBeenCalled()
  })

  test('onBinding', () => {
    const el = document.createElement('div')
    const handler = vi.fn()
    const scope = effectScope()
    scope.run(() => {
      renderEffect(() => {
        onBinding(el, 'click', handler)
      })
    })
    el.click()
    expect(handler).toHaveBeenCalledTimes(1)
  })

  test('onBinding cleans previous listener on update', async () => {
    const el = document.createElement('div')
    const event = ref('click')
    const clickHandler = vi.fn()
    const mouseupHandler = vi.fn()
    const scope = effectScope()
    scope.run(() => {
      renderEffect(() => {
        onBinding(
          el,
          event.value,
          event.value === 'click' ? clickHandler : mouseupHandler,
        )
      })
    })

    el.click()
    expect(clickHandler).toHaveBeenCalledTimes(1)
    expect(mouseupHandler).not.toHaveBeenCalled()

    event.value = 'mouseup'
    await nextTick()

    el.click()
    expect(clickHandler).toHaveBeenCalledTimes(1)

    el.dispatchEvent(new MouseEvent('mouseup'))
    expect(mouseupHandler).toHaveBeenCalledTimes(1)
  })

  test('on keeps separate registrations for same handler with different options', () => {
    const handler = vi.fn()
    const el = renderWithElement(el => {
      on(el, 'click', handler, { once: true })
      on(el, 'click', handler, { passive: true })
    })
    el.click()
    expect(handler).toHaveBeenCalledTimes(2)
    el.click()
    expect(handler).toHaveBeenCalledTimes(3)
  })

  test('delegate with direct attachment', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const handler = vi.fn()
    ;(el as any).$evtclick = handler
    el.click()
    expect(handler).toHaveBeenCalled()
  })

  test('delegate skips disabled direct handlers', () => {
    const handler = vi.fn()

    const Comp = defineVaporComponent({
      setup() {
        const button = template('<button disabled></button>')() as any
        button.$evtclick = handler
        return button
      },
    })

    const { host } = define(Comp).render()
    const button = host.querySelector('button')!
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }))

    expect(handler).not.toHaveBeenCalled()
  })

  test('delegate', () => {
    const handler = vi.fn()
    const el = renderWithElement(el => {
      delegate(el, 'click', handler)
    })
    el.click()
    expect(handler).toHaveBeenCalled()
  })

  test('delegate with stopPropagation', () => {
    const parentHandler = vi.fn()
    const childHandler = vi.fn(e => e.stopPropagation())
    const parent = renderWithElement(parent => {
      const child = document.createElement('div')
      parent.appendChild(child)
      delegate(parent, 'click', parentHandler)
      delegate(child, 'click', childHandler)
    })
    const child = parent.firstChild as HTMLElement
    child.click()
    expect(parentHandler).not.toHaveBeenCalled()
    expect(childHandler).toHaveBeenCalled()
  })

  test('delegate with stopImmediatePropagation', () => {
    const parentHandler = vi.fn()
    const childHandler = vi.fn(e => e.stopImmediatePropagation())
    const parent = renderWithElement(parent => {
      const child = document.createElement('div')
      parent.appendChild(child)
      delegate(parent, 'click', parentHandler)
      delegate(child, 'click', childHandler)
    })
    const child = parent.firstChild as HTMLElement
    child.click()
    expect(parentHandler).not.toHaveBeenCalled()
    expect(childHandler).toHaveBeenCalled()
  })

  test('delegate with multiple handlers', () => {
    const handler1 = vi.fn()
    const handler2 = vi.fn()
    const el = renderWithElement(el => {
      delegate(el, 'click', handler1)
      delegate(el, 'click', handler2)
    })
    el.click()
    expect(handler1).toHaveBeenCalled()
    expect(handler2).toHaveBeenCalled()
  })

  test('delegate with multiple handlers + stopImmediatePropagation', () => {
    const handler1 = vi.fn(e => e.stopImmediatePropagation())
    const handler2 = vi.fn()
    const el = renderWithElement(el => {
      delegate(el, 'click', handler1)
      delegate(el, 'click', handler2)
    })
    el.click()
    expect(handler1).toHaveBeenCalled()
    expect(handler2).not.toHaveBeenCalled()
  })

  test('setDynamicEvents', () => {
    const handler = vi.fn()
    const Comp = defineVaporComponent({
      setup() {
        const el = template('<div></div>', 1)() as HTMLElement
        renderEffect(() => {
          setDynamicEvents(el, {
            click: handler,
          })
        })
        return el
      },
    })
    const { host } = define(Comp).render()
    const el = host.children[0] as HTMLElement
    el.click()
    expect(handler).toHaveBeenCalledTimes(1)
  })

  test('setDynamicEvents with multiple handlers', () => {
    const el = document.createElement('div')
    const handler1 = vi.fn()
    const handler2 = vi.fn()
    const scope = effectScope()
    scope.run(() => {
      renderEffect(() => {
        setDynamicEvents(el, {
          click: [handler1, handler2],
        })
      })
    })

    el.click()
    expect(handler1).toHaveBeenCalledTimes(1)
    expect(handler2).toHaveBeenCalledTimes(1)
  })

  test('setDynamicEvents accepts narrowed event handlers', () => {
    const el = document.createElement('div')
    const handler = vi.fn()
    const scope = effectScope()
    scope.run(() => {
      renderEffect(() => {
        setDynamicEvents(el, {
          click: (e: MouseEvent) => handler(e.clientX),
        })
      })
    })

    el.click()
    expect(handler).toHaveBeenCalledTimes(1)
    scope.stop()
  })

  test('onBinding with array handler', () => {
    const handler1 = vi.fn()
    const handler2 = vi.fn()
    const Comp = defineVaporComponent({
      setup() {
        const el = template('<div></div>', 1)() as HTMLElement
        renderEffect(() => {
          onBinding(el, 'click', [handler1, handler2])
        })
        return el
      },
    })
    const { host } = define(Comp).render()
    const el = host.children[0] as HTMLElement
    el.click()
    expect(handler1).toHaveBeenCalledTimes(1)
    expect(handler2).toHaveBeenCalledTimes(1)
  })

  test('setDynamicEvents replaces old wrapped invokers on update', async () => {
    const event = ref('click')
    const handler = ref(vi.fn())
    const handler1 = handler.value
    const handler2 = vi.fn()
    const Comp = defineVaporComponent({
      setup() {
        const el = template('<div></div>', 1)() as HTMLElement
        renderEffect(() => {
          setDynamicEvents(el, {
            [event.value]: handler.value,
          })
        })
        return el
      },
    })
    const { host } = define(Comp).render()
    const el = host.children[0] as HTMLElement

    el.click()
    expect(handler1).toHaveBeenCalledTimes(1)

    handler.value = handler2
    await nextTick()
    el.click()
    expect(handler1).toHaveBeenCalledTimes(1)
    expect(handler2).toHaveBeenCalledTimes(1)

    event.value = 'mouseup'
    await nextTick()
    el.click()
    expect(handler2).toHaveBeenCalledTimes(1)
    el.dispatchEvent(new MouseEvent('mouseup'))
    expect(handler2).toHaveBeenCalledTimes(2)
  })

  test('compiled direct key and non-key modifiers', () => {
    const onKeyup = vi.fn()
    const Comp = defineVaporComponent({
      setup() {
        return { onKeyup }
      },
      render: compileToVaporRender(`<input @keyup.self.enter="onKeyup" />`, {
        bindingMetadata: {
          onKeyup: BindingTypes.SETUP_CONST,
        },
      }),
    })
    const { host } = define(Comp).render()
    const input = host.children[0] as HTMLElement

    input.dispatchEvent(
      new KeyboardEvent('keyup', { key: 'Escape', bubbles: true }),
    )
    expect(onKeyup).not.toHaveBeenCalled()

    input.dispatchEvent(
      new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }),
    )
    expect(onKeyup).toHaveBeenCalledTimes(1)
  })

  test('compiled delegated missing handlers do not throw during render', () => {
    const Comp = defineVaporComponent({
      render: compileToVaporRender(
        `<button @click.delegate="missing" /><button @click.delegate.self="missing" /><input @keyup.delegate.enter="missing" /><input @keyup.delegate.self.enter="missing" />`,
        {
          bindingMetadata: {
            missing: BindingTypes.SETUP_CONST,
          },
        },
      ),
    })
    const { host } = define(Comp).render()
    const buttons = host.querySelectorAll('button')
    const inputs = host.querySelectorAll('input')

    ;(buttons[0] as HTMLButtonElement).click()
    ;(buttons[1] as HTMLButtonElement).click()
    ;(inputs[0] as HTMLInputElement).dispatchEvent(
      new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }),
    )
    ;(inputs[1] as HTMLInputElement).dispatchEvent(
      new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }),
    )
    expect(
      `Invalid value type passed to callWithAsyncErrorHandling(): undefined`,
    ).toHaveBeenWarned()
  })

  test('compiled child handlers run before parent .stop handlers', () => {
    const calls: string[] = []
    const parent = () => calls.push('parent')
    const child = () => calls.push('child')
    const Comp = defineVaporComponent({
      setup() {
        return { parent, child }
      },
      render: compileToVaporRender(
        `<div @click.stop="parent"><button @click="child" /></div>`,
        {
          bindingMetadata: {
            parent: BindingTypes.SETUP_CONST,
            child: BindingTypes.SETUP_CONST,
          },
        },
      ),
    })
    const { host } = define(Comp).render()

    host.querySelector('button')!.click()

    expect(calls).toEqual(['child', 'parent'])
  })

  test('does not rebind a once handler in dynamic props after firing', async () => {
    const hits = ref(0)
    const onOnce = () => hits.value++
    const Comp = defineVaporComponent({
      setup() {
        return { hits, onOnce }
      },
      render: compileToVaporRender(
        `<button v-bind="{ onClickOnce: onOnce }" /><p>{{ hits }}</p>`,
        {
          bindingMetadata: {
            hits: BindingTypes.SETUP_REF,
            onOnce: BindingTypes.SETUP_CONST,
          },
        },
      ),
    })
    const { host } = define(Comp).render()
    const button = host.querySelector('button')!

    button.click()
    await nextTick()
    button.click()

    expect(hits.value).toBe(1)
  })

  test('does not rebind a once handler in a v-on object after firing', async () => {
    const hits = ref(0)
    const onOnce = () => hits.value++
    const Comp = defineVaporComponent({
      setup() {
        return { hits, onOnce }
      },
      render: compileToVaporRender(
        `<button v-on="{ clickOnce: onOnce }">v-on object once listener</button><p>{{ hits }}</p>`,
        {
          bindingMetadata: {
            hits: BindingTypes.SETUP_REF,
            onOnce: BindingTypes.SETUP_CONST,
          },
        },
      ),
    })
    const { host } = define(Comp).render()
    const button = host.querySelector('button')!

    button.click()
    await nextTick()
    button.click()

    expect(hits.value).toBe(1)
  })

  describe('on* bindings of native elements', () => {
    const fire = (root: HTMLElement, id: string, type = 'click') =>
      root.querySelector(`#${id}`)!.dispatchEvent(new Event(type))

    test('binds listeners like vdom', async () => {
      const logs: Record<string, string[]> = {}
      const { vdom, vapor } = await renderParity(
        {
          App: `<template>
            <button id="a" :onClick="data.fn"></button>
            <button id="b" :onClickOnce="data.fn"></button>
            <svg id="c" :onClick="data.fn"></svg>
            <div id="d" :onMyEvent="data.fn"></div>
            <div id="e" :onUpdate:modelValue="data.fn"></div>
            <button id="f" v-once :onClick="data.fn"></button>
          </template>`,
        },
        () => {
          const log: string[] = []
          return ref({
            log,
            fn: (e: Event) => log.push(`fn:${e.type}`),
            swapped: () => log.push('swapped'),
          })
        },
        async (data, root, mode) => {
          fire(root, 'a')
          fire(root, 'b')
          fire(root, 'b')
          fire(root, 'c')
          fire(root, 'd', 'my-event')
          fire(root, 'f')
          data.value.fn = data.value.swapped
          await nextTick()
          fire(root, 'a')
          fire(root, 'f')
          logs[mode] = data.value.log
        },
      )
      expect(logs.vdom).toEqual([
        'fn:click',
        'fn:click',
        'fn:click',
        'fn:my-event',
        'fn:click',
        'swapped',
        'fn:click',
      ])
      expect(logs.vapor).toEqual(logs.vdom)
      expect(vapor.after).toBe(vdom.after)
    })

    test('uses the bound value as the handler like vdom', async () => {
      const logs: Record<string, string[]> = {}
      const errors: Record<string, string[]> = {}
      const { vdom, vapor } = await renderParity(
        {
          App: `<template>
            <button id="a" :onClick="data.enabled ? data.save : data.cancel"></button>
            <button id="b" :onClick="[data.save, data.cancel]"></button>
            <button id="c" :onClick="data.pair"></button>
            <button id="d" :onClick="data.create('created')"></button>
            <button id="e" :onClick="data.maybe"></button>
          </template>`,
        },
        () => {
          const log: string[] = []
          const save = () => log.push('save')
          const cancel = () => log.push('cancel')
          return ref({
            log,
            enabled: true,
            save,
            cancel,
            pair: [save, cancel],
            create: (msg: string) => () => log.push(msg),
            maybe: null as null | (() => void),
          })
        },
        async (data, root, mode) => {
          // jsdom reports a throwing listener on window instead of at dispatch
          errors[mode] = []
          const onError = (e: ErrorEvent) => {
            errors[mode].push(e.message)
            e.preventDefault()
          }
          window.addEventListener('error', onError)
          for (const id of ['a', 'b', 'c', 'd', 'e']) fire(root, id)
          data.value.enabled = false
          data.value.maybe = () => data.value.log.push('maybe')
          await nextTick()
          fire(root, 'a')
          fire(root, 'e')
          data.value.maybe = null
          await nextTick()
          fire(root, 'e')
          window.removeEventListener('error', onError)
          logs[mode] = data.value.log
        },
      )
      expect(logs.vdom).toEqual([
        'save',
        'save',
        'cancel',
        'save',
        'cancel',
        'created',
        'cancel',
        'maybe',
      ])
      expect(errors.vdom).toEqual([])
      expect(logs.vapor).toEqual(logs.vdom)
      expect(errors.vapor).toEqual([])
      expect(vapor.after).toBe(vdom.after)
    })

    test('merges with spread and fallthrough listeners like vdom', async () => {
      const logs: Record<string, string[]> = {}
      const { vdom, vapor } = await renderParity(
        {
          Child: `<template><button :onClick="data.own"></button></template>`,
          App: `<template>
            <button id="a" v-bind="{ onClick: data.save }" :onClick="data.save"></button>
            <button id="b" v-bind="{ onClick: data.save }" :onClick="data.own"></button>
            <button id="c" :onClick="data.own" v-bind="{ onClick: data.save }"></button>
            <components.Child id="d" @click="data.save" />
          </template>`,
        },
        () => {
          const log: string[] = []
          return ref({
            log,
            save: () => log.push('save'),
            own: () => log.push('own'),
          })
        },
        (data, root, mode) => {
          for (const id of ['a', 'b', 'c', 'd']) fire(root, id)
          logs[mode] = data.value.log
        },
      )
      // the same function bound twice runs once
      expect(logs.vdom).toEqual([
        'save',
        'save',
        'own',
        'own',
        'save',
        'own',
        'save',
      ])
      expect(logs.vapor).toEqual(logs.vdom)
      expect(vapor.after).toBe(vdom.after)
    })

    test('skips nullish entries of a bound handler array like vdom', async () => {
      const logs: Record<string, string[]> = {}
      await renderParity(
        {
          App: `<template>
            <button id="a" :onClick="[data.save, null, data.cancel, undefined]"></button>
          </template>`,
        },
        () => {
          const log: string[] = []
          return ref({
            log,
            save: () => log.push('save'),
            cancel: () => log.push('cancel'),
          })
        },
        (data, root, mode) => {
          fire(root, 'a')
          logs[mode] = data.value.log
        },
      )
      expect(logs.vdom).toEqual(['save', 'cancel'])
      expect(logs.vapor).toEqual(logs.vdom)
    })

    test('removes a capture listener and binds it again like vdom', async () => {
      const logs: Record<string, string[]> = {}
      await renderParity(
        {
          App: `<template><button id="a" :onClickCapture="data.fn"></button></template>`,
        },
        () => {
          const log: string[] = []
          const fn = () => log.push('fn')
          return ref({
            log,
            fn: fn as typeof fn | null,
            other: () => log.push('other'),
          })
        },
        async (data, root, mode) => {
          fire(root, 'a')
          data.value.fn = null
          await nextTick()
          fire(root, 'a')
          data.value.fn = data.value.other
          await nextTick()
          fire(root, 'a')
          logs[mode] = data.value.log
        },
      )
      expect(logs.vdom).toEqual(['fn', 'other'])
      expect(logs.vapor).toEqual(logs.vdom)
    })

    test('sets a string native on* binding as an attribute like vdom', async () => {
      const { vdom, vapor } = await renderParity(
        {
          App: `<template>
            <img :onerror="\`this.src='\${data.fallback}'\`" v-on="data.events">
            <button v-bind="{ onclick: data.code }" v-on="data.events"></button>
          </template>`,
        },
        () =>
          ref({
            fallback: 'a.png',
            code: 'go()',
            events: { mouseenter: vi.fn() },
          }),
        async (data, root) => {
          const img = root.querySelector('img')!
          const button = root.querySelector('button')!
          expect(img.getAttribute('onerror')).toBe("this.src='a.png'")
          expect(button.getAttribute('onclick')).toBe('go()')
          data.value.fallback = 'b.png'
          data.value.code = 'stop()'
          await nextTick()
          img.dispatchEvent(new MouseEvent('mouseenter'))
          button.dispatchEvent(new MouseEvent('mouseenter'))
          expect(data.value.events.mouseenter).toHaveBeenCalledTimes(2)
        },
      )
      expect(vdom.after).toBe(
        `<img onerror="this.src='b.png'"><button onclick="stop()"></button>`,
      )
      expect(vapor.after).toBe(vdom.after)
    })

    test.each([':onclick="data.native"', 'v-bind="{ onclick: data.native }"'])(
      'preserves %s with v-model and object listeners',
      async binding => {
        await renderParity(
          {
            App: `<template><input v-model="data.value" ${binding} v-on="data.events"></template>`,
          },
          () =>
            ref({
              value: '',
              native: vi.fn(),
              events: { mouseenter: vi.fn() },
            }),
          async (data, root) => {
            const input = root.querySelector('input')!
            for (let i = 1; i <= 2; i++) {
              input.click()
              input.dispatchEvent(new MouseEvent('mouseenter'))
              expect(data.value.native).toHaveBeenCalledTimes(i)
              expect(data.value.events.mouseenter).toHaveBeenCalledTimes(i)
              data.value.value = 'updated'
              await nextTick()
            }
          },
        )
      },
    )

    test.each([
      'v-model="data.value" :oninput="data.native" v-on="data.events"',
      ':oninput="data.native" v-on="data.events" v-model="data.value"',
      'v-on="data.events" v-model="data.value" :oninput="data.native"',
      'v-model="data.value" v-bind="{ oninput: data.native }" v-on="data.events"',
      'v-bind="{ oninput: data.native }" v-on="data.events" v-model="data.value"',
      'v-on="data.events" v-model="data.value" v-bind="{ oninput: data.native }"',
    ])('updates v-model before native listeners: %s', async bindings => {
      await renderParity(
        { App: `<template><input ${bindings}></template>` },
        () => {
          const value = ref('')
          return ref({
            value,
            native: vi.fn(() => value.value),
            events: { input: vi.fn(() => value.value) },
          })
        },
        async (data, root) => {
          const input = root.querySelector('input')!
          for (const value of ['first', 'second']) {
            input.value = value
            input.dispatchEvent(new Event('input'))
            expect(data.value.events.input).toHaveLastReturnedWith(value)
            expect(data.value.native).toHaveLastReturnedWith(value)
            await nextTick()
          }
        },
      )
    })

    test('initializes object-bound input type before v-model and native listeners', async () => {
      await renderParity(
        {
          App: `<template><input v-model="data.value" v-bind="{ type: data.type, onchange: data.native }" v-on="data.events"></template>`,
        },
        () => {
          const value = ref(false)
          return ref({
            value,
            type: 'checkbox',
            native: vi.fn(() => value.value),
            events: { change: vi.fn(() => value.value) },
          })
        },
        async (data, root) => {
          const input = root.querySelector('input')!
          expect(input.type).toBe('checkbox')
          for (const value of [true, false]) {
            input.checked = value
            input.dispatchEvent(new Event('change'))
            expect(data.value.value).toBe(value)
            expect(data.value.events.change).toHaveLastReturnedWith(value)
            expect(data.value.native).toHaveLastReturnedWith(value)
            await nextTick()
          }
        },
      )
    })

    describe.each([
      ':onclick="data.handler"',
      'v-bind="{ onclick: data.handler }"',
    ])('native handler type changes with %s', binding => {
      test.each(['null', 'undefined', 'function'])(
        'restores %s after a string handler like vdom',
        async initial => {
          await renderParity(
            {
              App: `<template><button ${binding}></button><svg ${binding}></svg></template>`,
            },
            () =>
              ref({
                handler:
                  initial === 'function'
                    ? vi.fn()
                    : initial === 'null'
                      ? null
                      : undefined,
              }),
            async (data, root) => {
              const original = data.value.handler
              const elements = root.querySelectorAll<HTMLElement | SVGElement>(
                'button, svg',
              )
              for (let i = 0; i < 2; i++) {
                data.value.handler = "this.setAttribute('fired', 'yes')"
                await nextTick()
                for (const el of elements) {
                  el.dispatchEvent(new MouseEvent('click'))
                  expect(el.getAttribute('fired')).toBe('yes')
                  el.removeAttribute('fired')
                }
                data.value.handler = original
                await nextTick()
                for (const el of elements) {
                  expect(el.onclick).toBe(original ?? null)
                  el.dispatchEvent(new MouseEvent('click'))
                  expect(el.hasAttribute('fired')).toBe(false)
                }
                if (original) {
                  expect(original).toHaveBeenCalledTimes((i + 1) * 2)
                }
              }
            },
          )
        },
      )
    })
  })

  // #16286
  describe('keeps dynamic listeners on removed elements like vdom', () => {
    test.each<{
      name: string
      srcs: Record<string, string>
      act: (data: any) => void
    }>([
      {
        name: 'fallthrough listeners on a v-if root',
        srcs: {
          Child: `
            <template>
              <div v-if="data.open">
                <button />
              </div>
            </template>
          `,
          App: `
            <template>
              <components.Child
                @keydown="data.handler"
                @focusout="data.handler"
              />
            </template>
          `,
        },
        act: data => (data.open = false),
      },
      {
        name: 'v-bind object listeners',
        srcs: {
          App: `
            <template>
              <div
                v-if="data.open"
                v-bind="{ onKeydown: data.handler, onFocusout: data.handler }"
              >
                <button />
              </div>
            </template>
          `,
        },
        act: data => (data.open = false),
      },
      {
        name: 'a dynamic event name',
        srcs: {
          App: `
            <template>
              <div
                v-if="data.open"
                @[data.event]="data.handler"
                @focusout="data.handler"
              >
                <button />
              </div>
            </template>
          `,
        },
        act: data => (data.open = false),
      },
      {
        name: 'a v-for removed with its parent branch',
        srcs: {
          App: `
            <template>
              <section v-if="data.open">
                <div
                  v-for="id in data.ids"
                  :key="id"
                  v-bind="{ onKeydown: data.handler, onFocusout: data.handler }"
                >
                  <button />
                </div>
              </section>
            </template>
          `,
        },
        act: data => (data.open = false),
      },
      {
        name: 'a replaced slot fallback',
        srcs: {
          Child: `
            <template>
              <section>
                <slot>
                  <div
                    v-bind="{ onKeydown: data.handler, onFocusout: data.handler }"
                  >
                    <button />
                  </div>
                </slot>
              </section>
            </template>
          `,
          App: `
            <template>
              <components.Child>
                <p v-if="data.filled" />
              </components.Child>
            </template>
          `,
        },
        act: data => (data.filled = true),
      },
    ])('$name', async ({ srcs, act }) => {
      const logs: Record<string, string[]> = {}
      await renderParity(
        srcs,
        () => {
          const log: string[] = []
          return ref({
            open: true,
            filled: false,
            event: 'keydown',
            ids: [1, 2],
            handler: (e: Event) => log.push(e.type),
            log,
          })
        },
        async (data, root, mode) => {
          const button = root.querySelector('button')!
          act(data.value)
          await nextTick()
          expect(root.querySelector('button')).toBeNull()
          // the removal's focusout, then the event that was already
          // propagating when a capturing listener removed the element
          button.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
          button.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }))
          logs[mode] = data.value.log
        },
      )
      expect(logs.vdom).toEqual(['focusout', 'keydown'])
      expect(logs.vapor).toEqual(logs.vdom)
    })
  })

  test('binds a constant dynamic event name once, like vdom', async () => {
    const calls: string[] = []
    await renderParity(
      {
        App: `<script setup>
          const data = _data
          const event = 'click'
        </script>
        <template>
          <button @[event]="data.fn">x</button>
        </template>`,
      },
      () => ref({ fn: (e: Event) => calls.push(e.type) }),
      (_, root) => {
        root.querySelector('button')!.click()
      },
    )
    expect(calls).toEqual(['click', 'click'])
  })

  test('delegated click inside a slot reports errors to the child owner (parity)', async () => {
    const caught: Record<string, string[]> = { vdom: [], vapor: [] }
    await renderParity(
      {
        Child: `<template><div><slot /></div></template>`,
        App: `<script setup>
          import { onErrorCaptured } from 'vue'
          const data = _data
          const components = _components
          onErrorCaptured(err => {
            data.value.caught.push(err.message)
            return false
          })
          function boom() {
            throw new Error('slot-click-boom')
          }
        </script>
        <template>
          <components.Child>
            <button @click.delegate="boom">x</button>
          </components.Child>
        </template>`,
      },
      () => ref({ caught: [] as string[] }),
      (data, root, mode) => {
        document.body.appendChild(root)
        try {
          root.querySelector('button')!.click()
        } finally {
          root.remove()
        }
        caught[mode] = data.value.caught
      },
    )
    expect(caught.vdom).toEqual(['slot-click-boom'])
    expect(caught.vapor).toEqual(caught.vdom)
  })

  test('delegated click on constant handler array runs all handlers and stays immutable', async () => {
    const calls: string[] = []
    let shouldStop = true
    const handlers = [
      (e: Event) => {
        if (shouldStop) e.stopPropagation()
        calls.push('first')
      },
      () => {
        calls.push('second')
      },
    ]
    const parent = () => calls.push('parent')
    const Comp = defineVaporComponent({
      setup() {
        return { handlers, parent }
      },
      render: compileToVaporRender(
        `<div @click.delegate="parent"><button @click.delegate="handlers">x</button></div>`,
        {
          bindingMetadata: {
            handlers: BindingTypes.SETUP_CONST,
            parent: BindingTypes.SETUP_CONST,
          },
        },
      ),
    })
    const { host } = define(Comp).render()
    document.body.appendChild(host)
    try {
      const button = host.querySelector('button')!
      button.click()
      expect(calls).toEqual(['first', 'second'])

      // Mixing delegate() onto the same element must not mutate the user array
      shouldStop = false
      delegate(button, 'click', () => calls.push('third'))
      expect(handlers).toHaveLength(2)
      button.click()
      expect(calls).toEqual([
        'first',
        'second',
        'first',
        'second',
        'third',
        'parent',
      ])
    } finally {
      host.remove()
    }
  })

  test('delegated click on anchor with href bubbles to parent without treating a.host as shadow host (parity)', async () => {
    const calls: Record<string, string[]> = { vdom: [], vapor: [] }
    await renderParity(
      {
        App: `<script setup>
          const data = _data
          function onLink(e) {
            e.preventDefault()
            data.value.calls.push('a')
          }
          function onParent() {
            data.value.calls.push('div')
          }
        </script>
        <template>
          <div @click.delegate="onParent">
            <a href="http://example.com/path" @click.delegate="onLink">go</a>
          </div>
        </template>`,
      },
      () => ref({ calls: [] as string[] }),
      async (data, root, mode) => {
        document.body.appendChild(root)
        try {
          // Ensure Date.now() advances past vdom's invoker.attached timestamp
          await new Promise(r => setTimeout(r, 5))
          root.querySelector('a')!.click()
        } finally {
          root.remove()
        }
        calls[mode] = data.value.calls
      },
    )
    expect(calls.vdom).toEqual(['a', 'div'])
    expect(calls.vapor).toEqual(calls.vdom)
  })

  test('removes and rebinds a dynamic listener on the same element (parity)', async () => {
    const calls: Record<string, string[]> = { vdom: [], vapor: [] }
    await renderParity(
      {
        App: `<template>
          <button v-bind="data.props">click</button>
        </template>`,
      },
      () => {
        const log: string[] = []
        return ref({
          log,
          props: { onClick: () => log.push('first') } as Record<string, any>,
        })
      },
      async (data, root, mode) => {
        const btn = root.querySelector('button')!
        btn.click()
        data.value.props = {}
        await nextTick()
        btn.click()
        data.value.props = { onClick: () => data.value.log.push('second') }
        await nextTick()
        btn.click()
        calls[mode] = data.value.log
      },
    )
    expect(calls.vdom).toEqual(['first', 'second'])
    expect(calls.vapor).toEqual(calls.vdom)
  })

  test('re-arms a fired once listener after its handler is removed, like vdom', async () => {
    const counts: Record<string, number[]> = {}
    await renderParity(
      {
        App: `<script setup>
          const data = _data
        </script>
        <template>
          <button id="prop" :onClickOnce="data.fn">x</button>
          <button id="object" v-on="data.events">y</button>
        </template>`,
      },
      () => ref({ hits: 0, fn: null, events: {} }),
      async (data, root, mode) => {
        const fn = () => data.value.hits++
        const seen: number[] = []
        const clickBoth = async () => {
          // vdom ignores an event fired in the millisecond its invoker was
          // attached
          await new Promise(r => setTimeout(r, 2))
          root.querySelector<HTMLElement>('#prop')!.click()
          root.querySelector<HTMLElement>('#object')!.click()
          await nextTick()
          seen.push(data.value.hits)
        }
        const arm = async (on: boolean) => {
          data.value.fn = on ? fn : null
          data.value.events = on ? { clickOnce: fn } : {}
          await nextTick()
        }
        await arm(true)
        await clickBoth()
        await clickBoth()
        await arm(false)
        await arm(true)
        await clickBoth()
        counts[mode] = seen
      },
    )
    expect(counts.vdom).toEqual([2, 2, 4])
    expect(counts.vapor).toEqual(counts.vdom)
  })

  test('a delegated handler with modifiers reports its async error once, to its owner (parity)', async () => {
    const caught: Record<string, string[]> = { vdom: [], vapor: [] }
    await renderParity(
      {
        Child: `<script setup>
          async function boom(e) {
            throw new Error(e.type + '-boom')
          }
        </script>
        <template>
          <button @click.delegate.self="boom">x</button>
          <input @keyup.delegate.enter="boom" />
        </template>`,
        App: `<script setup>
          import { onErrorCaptured } from 'vue'
          const data = _data
          const components = _components
          onErrorCaptured(err => {
            data.value.caught.push(err.message)
            return false
          })
        </script>
        <template>
          <components.Child />
        </template>`,
      },
      () => ref({ caught: [] as string[] }),
      async (data, root, mode) => {
        document.body.appendChild(root)
        try {
          root.querySelector('button')!.click()
          root
            .querySelector('input')!
            .dispatchEvent(
              new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }),
            )
          await new Promise(r => setTimeout(r))
        } finally {
          root.remove()
        }
        caught[mode] = data.value.caught
      },
    )
    expect(caught.vdom).toEqual(['click-boom', 'keyup-boom'])
    expect(caught.vapor).toEqual(caught.vdom)
    expect('Unhandled error').not.toHaveBeenWarned()
  })
})
