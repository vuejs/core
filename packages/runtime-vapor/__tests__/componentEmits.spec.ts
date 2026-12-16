// NOTE: this test cases are based on paclages/runtime-core/__tests__/componentEmits.spec.ts

// Note: emits and listener fallthrough is tested in
// ./rendererAttrsFallthrough.spec.ts.

import {
  isEmitListener,
  markRaw,
  nextTick,
  onBeforeUnmount,
  ref,
  toHandlers,
  watch,
} from '@vue/runtime-dom'
import {
  type VaporComponentInstance,
  createComponent,
  createIf,
  defineVaporComponent,
  template,
} from '../src'
import { compile, makeRender, renderParity } from './_utils'

const define = makeRender()

describe('component: emit', () => {
  test('trigger handlers', () => {
    const { render } = define({
      setup(_, { emit }) {
        emit('foo')
        emit('bar')
        emit('!baz')
        return []
      },
    })
    const onFoo = vi.fn()
    const onBar = vi.fn()
    const onBaz = vi.fn()
    render({
      onfoo: () => onFoo,
      onBar,
      ['on!baz']: onBaz,
    })

    expect(onFoo).not.toHaveBeenCalled()
    expect(onBar).toHaveBeenCalled()
    expect(onBaz).toHaveBeenCalled()
  })

  test('trigger dynamic emits', () => {
    const { render } = define({
      setup(_, { emit }) {
        emit('foo')
        emit('bar')
        emit('!baz')
        return []
      },
    })
    const onFoo = vi.fn()
    const onBar = vi.fn()
    const onBaz = vi.fn()
    render({
      onfoo: () => onFoo,
      onBar,
      ['on!baz']: onBaz,
    })

    expect(onFoo).not.toHaveBeenCalled()
    expect(onBar).toHaveBeenCalled()
    expect(onBaz).toHaveBeenCalled()
  })

  test('should ignore nullish object v-bind sources when emitting', () => {
    const Child = defineVaporComponent({
      emits: ['ready'],
      setup(_, { emit }) {
        emit('ready')
        return []
      },
    })
    const Parent = compile(
      `<template><components.Child v-bind="data.attrs" /></template>`,
      ref({ attrs: null }),
      { Child },
    )

    expect(() => define(Parent).render()).not.toThrow()
  })

  test('trigger camelCase handler', () => {
    const { render } = define({
      setup(_, { emit }) {
        emit('test-event')
        return []
      },
    })

    const fooSpy = vi.fn()
    render({ onTestEvent: fooSpy })
    expect(fooSpy).toHaveBeenCalled()
  })

  test('trigger kebab-case handler', () => {
    const { render } = define({
      setup(_, { emit }) {
        emit('test-event')
        return []
      },
    })

    const fooSpy = vi.fn()
    render({ ['onTest-event']: fooSpy })
    expect(fooSpy).toHaveBeenCalledTimes(1)
  })

  test('trigger mixed case handlers', () => {
    const { render } = define({
      setup(_, { emit }) {
        emit('test-event')
        emit('testEvent')
        return []
      },
    })

    const fooSpy = vi.fn()
    const barSpy = vi.fn()
    render(
      toHandlers({
        'test-event': fooSpy,
        testEvent: barSpy,
      }),
    )
    expect(fooSpy).toHaveBeenCalledTimes(1)
    expect(barSpy).toHaveBeenCalledTimes(1)
  })

  // for v-model:foo-bar usage in DOM templates
  test('trigger hyphenated events for update:xxx events', () => {
    const { render } = define({
      setup(_, { emit }) {
        emit('update:fooProp')
        emit('update:barProp')
        return []
      },
    })

    const fooSpy = vi.fn()
    const barSpy = vi.fn()
    render({
      ['onUpdate:fooProp']: fooSpy,
      ['onUpdate:bar-prop']: barSpy,
    })

    expect(fooSpy).toHaveBeenCalled()
    expect(barSpy).toHaveBeenCalled()
  })

  test('should trigger array of listeners', async () => {
    const { render } = define({
      setup(_, { emit }) {
        emit('foo', 1)
        return []
      },
    })

    const fn1 = vi.fn()
    const fn2 = vi.fn()

    render({ onFoo: [fn1, fn2] })
    expect(fn1).toHaveBeenCalledTimes(1)
    expect(fn1).toHaveBeenCalledWith(1)
    expect(fn2).toHaveBeenCalledTimes(1)
    expect(fn2).toHaveBeenCalledWith(1)
  })

  test('warning for undeclared event (array)', () => {
    const { render } = define({
      emits: ['foo'],

      setup(_, { emit }) {
        emit('bar')
        return []
      },
    })
    render()
    expect(
      `Component emitted event "bar" but it is neither declared`,
    ).toHaveBeenWarned()
  })

  test('warning for undeclared event (object)', () => {
    const { render } = define({
      emits: {
        foo: null,
      },

      setup(_, { emit }) {
        emit('bar')
        return []
      },
    })
    render()
    expect(
      `Component emitted event "bar" but it is neither declared`,
    ).toHaveBeenWarned()
  })

  test('should not warn if has equivalent onXXX prop', () => {
    define({
      props: ['onFoo'],
      emits: [],

      setup(_, { emit }) {
        emit('foo')
        return []
      },
    }).render()
    expect(
      `Component emitted event "foo" but it is neither declared`,
    ).not.toHaveBeenWarned()
  })

  test('validator warning', () => {
    define({
      emits: {
        foo: (arg: number) => arg > 0,
      },
      setup(_, { emit }) {
        emit('foo', -1)
        return []
      },
    }).render()
    expect(`event validation failed for event "foo"`).toHaveBeenWarned()
  })

  test('.once', () => {
    const { render } = define({
      emits: {
        foo: null,
        bar: null,
      },
      setup(_, { emit }) {
        emit('foo')
        emit('foo')
        emit('bar')
        emit('bar')
        return []
      },
    })
    const fn = vi.fn()
    const barFn = vi.fn()
    render({
      onFooOnce: fn,
      onBarOnce: barFn,
    })
    expect(fn).toHaveBeenCalledTimes(1)
    expect(barFn).toHaveBeenCalledTimes(1)
  })

  test('.once with normal listener of the same name', () => {
    const { render } = define({
      emits: {
        foo: null,
      },
      setup(_, { emit }) {
        emit('foo')
        emit('foo')
        return []
      },
    })
    const onFoo = vi.fn()
    const onFooOnce = vi.fn()
    render({
      onFoo,
      onFooOnce,
    })
    expect(onFoo).toHaveBeenCalledTimes(2)
    expect(onFooOnce).toHaveBeenCalledTimes(1)
  })

  test('.number modifier should work with v-model on component', () => {
    const { render } = define({
      setup(_, { emit }) {
        emit('update:modelValue', '1')
        emit('update:foo', '2')
        return []
      },
    })
    const fn1 = vi.fn()
    const fn2 = vi.fn()
    render({
      modelValue: () => null,
      modelModifiers: { number: true },
      ['onUpdate:modelValue']: fn1,
      foo: () => null,
      fooModifiers: { number: true },
      ['onUpdate:foo']: fn2,
    })
    expect(fn1).toHaveBeenCalledTimes(1)
    expect(fn1).toHaveBeenCalledWith(1)
    expect(fn2).toHaveBeenCalledTimes(1)
    expect(fn2).toHaveBeenCalledWith(2)
  })

  test('.trim modifier should work with v-model on component', () => {
    const { render } = define({
      setup(_, { emit }) {
        emit('update:modelValue', ' one ')
        emit('update:foo', '  two  ')
        return []
      },
    })
    const fn1 = vi.fn()
    const fn2 = vi.fn()
    render({
      modelValue() {
        return null
      },
      modelModifiers: { trim: true },
      ['onUpdate:modelValue']: fn1,
      foo() {
        return null
      },
      fooModifiers: { trim: true },
      'onUpdate:foo': fn2,
    })
    expect(fn1).toHaveBeenCalledTimes(1)
    expect(fn1).toHaveBeenCalledWith('one')
    expect(fn2).toHaveBeenCalledTimes(1)
    expect(fn2).toHaveBeenCalledWith('two')
  })

  test('.trim and .number modifiers should work with v-model on component', () => {
    const { render } = define({
      setup(_, { emit }) {
        emit('update:modelValue', '    +01.2    ')
        emit('update:foo', '    1    ')
        return []
      },
    })
    const fn1 = vi.fn()
    const fn2 = vi.fn()
    render({
      modelValue() {
        return null
      },
      modelModifiers: { trim: true, number: true },
      ['onUpdate:modelValue']: fn1,
      foo() {
        return null
      },
      fooModifiers: { trim: true, number: true },
      ['onUpdate:foo']: fn2,
    })
    expect(fn1).toHaveBeenCalledTimes(1)
    expect(fn1).toHaveBeenCalledWith(1.2)
    expect(fn2).toHaveBeenCalledTimes(1)
    expect(fn2).toHaveBeenCalledWith(1)
  })

  test('only trim string parameter when work with v-model on component', () => {
    const { render } = define({
      setup(_, { emit }) {
        emit('update:modelValue', ' foo ', { bar: ' bar ' })
        return []
      },
    })
    const fn = vi.fn()
    render({
      modelValue() {
        return null
      },
      modelModifiers: { trim: true },
      ['onUpdate:modelValue']: fn,
    })
    expect(fn).toHaveBeenCalledTimes(1)
    expect(fn).toHaveBeenCalledWith('foo', { bar: ' bar ' })
  })

  test('isEmitListener', () => {
    const options = {
      get click() {
        return null
      },
      get 'test-event'() {
        return null
      },
      get fooBar() {
        return null
      },
      get FooBaz() {
        return null
      },
    }
    expect(isEmitListener(options, 'onClick')).toBe(true)
    expect(isEmitListener(options, 'onclick')).toBe(false)
    expect(isEmitListener(options, 'onBlick')).toBe(false)
    // .once listeners
    expect(isEmitListener(options, 'onClickOnce')).toBe(true)
    expect(isEmitListener(options, 'onclickOnce')).toBe(false)
    // kebab-case option
    expect(isEmitListener(options, 'onTestEvent')).toBe(true)
    // camelCase option
    expect(isEmitListener(options, 'onFooBar')).toBe(true)
    // PascalCase option
    expect(isEmitListener(options, 'onFooBaz')).toBe(true)
  })

  test('does not emit after unmount', async () => {
    const fn = vi.fn()

    const Foo = defineVaporComponent({
      emits: ['closing'],
      setup(_, { emit }) {
        onBeforeUnmount(async () => {
          await nextTick()
          emit('closing', true)
        })
        return []
      },
    })

    const { app } = define(() =>
      createComponent(Foo, { onClosing: fn }),
    ).render()

    await nextTick()
    app.unmount()
    await nextTick()
    expect(fn).not.toHaveBeenCalled()
  })

  test('should not execute handler during lookup', () => {
    const { render } = define({
      setup(_, { emit }) {
        emit('click')
        return []
      },
    })

    const handler = vi.fn()
    const props = {
      $: [
        () => ({
          onClick: handler,
        }),
      ],
    }
    render(props as any)

    expect(handler).toHaveBeenCalledTimes(1)
  })

  test('v-once should not execute handlers during lookup', () => {
    const Child = defineVaporComponent({
      setup(_, { emit }) {
        emit('click', 1)
        return []
      },
    })
    const staticHandler = vi.fn()
    const objectSourceHandler = vi.fn()

    define({
      setup() {
        return [
          createComponent(Child, { onClick: staticHandler }, null, true, true),
          createComponent(
            Child,
            { $: [{ onClick: objectSourceHandler }] },
            null,
            true,
            true,
          ),
        ]
      },
    }).render()

    expect(staticHandler.mock.calls).toEqual([[1]])
    expect(objectSourceHandler.mock.calls).toEqual([[1]])
  })

  test('should trigger once handler from dynamic source', () => {
    const { render } = define({
      setup(_, { emit }) {
        emit('foo')
        emit('foo')
        return []
      },
    })

    const handler = vi.fn()
    render({
      $: [
        () => ({
          onFooOnce: handler,
        }),
      ],
    } as any)

    expect(handler).toHaveBeenCalledTimes(1)
  })

  test('v-model modifiers should work from dynamic source', () => {
    const { render } = define({
      setup(_, { emit }) {
        emit('update:modelValue', '1')
        emit('update:foo', '  two  ')
        return []
      },
    })

    const fn1 = vi.fn()
    const fn2 = vi.fn()
    render({
      $: [
        () => ({
          modelValue: null,
          modelModifiers: { number: true },
          ['onUpdate:modelValue']: fn1,
          foo: null,
          fooModifiers: { trim: true },
          ['onUpdate:foo']: fn2,
        }),
      ],
    } as any)

    expect(fn1).toHaveBeenCalledTimes(1)
    expect(fn1).toHaveBeenCalledWith(1)
    expect(fn2).toHaveBeenCalledTimes(1)
    expect(fn2).toHaveBeenCalledWith('two')
  })

  test('v-model modifiers should work from static object source', () => {
    const { render } = define({
      setup(_, { emit }) {
        emit('update:modelValue', '1')
        emit('update:foo', '  two  ')
        return []
      },
    })

    const fn1 = vi.fn()
    const fn2 = vi.fn()
    render({
      $: [
        {
          modelValue: null,
          modelModifiers: { number: true },
          ['onUpdate:modelValue']: fn1,
          foo: null,
          fooModifiers: { trim: true },
          ['onUpdate:foo']: fn2,
        },
      ],
    } as any)

    expect(fn1).toHaveBeenCalledTimes(1)
    expect(fn1).toHaveBeenCalledWith(1)
    expect(fn2).toHaveBeenCalledTimes(1)
    expect(fn2).toHaveBeenCalledWith('two')
  })

  test('should re-queue when child emit mutates parent state during update', async () => {
    const show = ref(false)
    const calls: string[] = []

    const { component: Child } = define({
      emits: ['change'],
      setup(_: any, { emit }: any) {
        emit('change')
        return template('<p>child</p>')()
      },
    })

    const { host } = define({
      setup() {
        const onChange = () => {
          calls.push(`change:${show.value}`)
          show.value = false
        }
        return createIf(
          () => show.value,
          () =>
            createComponent(Child, {
              onChange,
            }),
        )
      },
    }).render()

    show.value = true
    await nextTick()

    expect(calls).toEqual(['change:true'])
    expect(host.innerHTML).toBe('<!--if-->')
  })

  // #15442
  test('should merge once listeners from v-on objects', () => {
    const onStatic = vi.fn()
    const onObject = vi.fn()
    const Child = compile(
      `<script setup vapor>defineEmits(['ready'])</script>
        <template><button @click="$emit('ready', 1)">emit</button></template>`,
      ref(null),
    )
    const Parent = compile(
      `<template>
          <components.Child @ready.once="data.onStatic" v-on="data.listeners" />
        </template>`,
      ref({ onStatic, listeners: { readyOnce: onObject } }),
      { Child },
    )

    const { host } = define(Parent).render()
    const button = host.querySelector('button')!
    button.click()
    expect(onStatic).toHaveBeenCalledExactlyOnceWith(1)
    expect(onObject).toHaveBeenCalledExactlyOnceWith(1)

    button.click()
    expect(onStatic).toHaveBeenCalledTimes(1)
    expect(onObject).toHaveBeenCalledTimes(1)
  })

  test('a sync watcher sees the new listener as a prop and through emit', async () => {
    const oldListener = vi.fn()
    const newListener = vi.fn()
    const data = ref({ count: 0, listener: oldListener })
    const propListeners: unknown[] = []
    let props: any
    const Child = defineVaporComponent({
      props: ['count', 'onChange'],
      emits: ['change'],
      setup(received, { emit }) {
        props = received
        watch(
          () => received.count,
          count => {
            propListeners.push(received.onChange)
            emit('change', count)
          },
          { flush: 'sync' },
        )
        return []
      },
    })
    // A bound function prop avoids a compiler-generated @change forwarding
    // closure that could mask which listener identity emit actually selected.
    const { app } = define(
      compile(
        `<template><components.Child :count="data.count" :onChange="data.listener" /></template>`,
        data,
        { Child },
      ),
    ).render()

    data.value.count = 1
    data.value.listener = newListener
    await nextTick()

    expect(propListeners).toEqual([newListener])
    expect(props.onChange).toBe(newListener)
    expect(oldListener).not.toHaveBeenCalled()
    expect(newListener).toHaveBeenCalledExactlyOnceWith(1)
    app.unmount()
  })

  test('delivers a setup emit mutation after the initial mount', async () => {
    const data = ref({ count: 0 })
    const Child = compile(
      `<script setup>
        const props = defineProps(['count'])
        const emit = defineEmits()
        emit('update', props.count + 1)
      </script><template><div>{{ props.count }}</div></template>`,
      data,
    )
    const { app, host } = define(
      compile(
        '<template><components.Child v-bind="{ count: data.count }" @update="data.count = $event" /></template>',
        data,
        { Child },
      ),
    ).render()
    expect(data.value.count).toBe(1)
    expect(host.innerHTML).toBe('<div>0</div>')
    await nextTick()
    expect(host.innerHTML).toBe('<div>1</div>')
    app.unmount()
  })

  // vdom reads listeners off the vnode, which nothing can subscribe to
  test('emitting inside an effect does not subscribe it to the inputs', async () => {
    const pings: Record<string, number> = {}
    await renderParity(
      {
        Child: `<script setup>
          import { watchEffect } from 'vue'
          const data = _data
          const emit = defineEmits(['ping'])
          defineProps({ other: String })
          watchEffect(() => emit('ping', data.value.local))
        </script><template><i /></template>`,
        App: `<template>
          <components.Child :other="data.other" @ping="data.pings.push($event)" />
        </template>`,
      },
      () => ref<any>({ other: 'a', local: 1, pings: [] }),
      async (data, root, mode) => {
        data.value.other = 'b'
        await nextTick()
        pings[mode] = data.value.pings.length
      },
    )
    expect(pings.vdom).toBe(1)
    expect(pings.vapor).toBe(pings.vdom)
  })

  test('writing a model inside an effect does not subscribe it to the inputs', async () => {
    const runs: Record<string, number> = {}
    await renderParity(
      {
        Child: `<script setup>
          import { watchEffect } from 'vue'
          const data = _data
          const model = defineModel()
          defineProps({ other: Number })
          watchEffect(() => {
            data.value.counter.runs++
            model.value = data.value.local
          })
        </script><template><i /></template>`,
        App: `<template>
          <components.Child v-model="data.m" :other="data.other" />
        </template>`,
      },
      () =>
        ref<any>({
          m: 'a',
          local: 'b',
          other: 0,
          counter: markRaw({ runs: 0 }),
        }),
      async (data, root, mode) => {
        await nextTick()
        const before = data.value.counter.runs
        data.value.other++
        await nextTick()
        runs[mode] = data.value.counter.runs - before
      },
    )
    expect(runs.vdom).toBe(0)
    expect(runs.vapor).toBe(runs.vdom)
  })

  test('direct static and reactive component listeners with v-model and v-bind', async () => {
    const calls: string[] = []
    let emitChild!: (
      event: 'click' | 'update:modelValue' | 'update:onFoo',
      ...args: any[]
    ) => void
    let childProps!: any
    const Child = defineVaporComponent({
      props: ['onFoo', 'modelValue'],
      emits: ['click', 'update:modelValue', 'update:onFoo'],
      setup(props, { emit }) {
        childProps = props
        emitChild = emit
        return []
      },
    })

    const fnA = () => calls.push('A')
    const fnB = () => calls.push('B')
    const bindFn = () => calls.push('bind')
    const data = ref({
      dyn: fnA,
      dynUpdate: (v: string) => calls.push(`u1:${v}`),
      model: 'init',
      onFooVal: 'x',
      extra: { onClick: bindFn },
    })

    const Parent = compile(
      `<template>
        <components.Child
          @click="data.dyn"
          v-bind="data.extra"
          v-model="data.model"
          @update:modelValue="data.dynUpdate"
          v-model:onFoo="data.onFooVal"
        />
      </template>`,
      data,
      { Child },
    )

    define(Parent).render()
    expect(childProps.onFoo).toBe('x')
    expect(childProps.modelValue).toBe('init')

    // @click="data.dyn" fires before v-bind="data.extra"
    emitChild('click')
    expect(calls).toEqual(['A', 'bind'])

    // reactive listener update
    calls.length = 0
    data.value.dyn = fnB
    await nextTick()
    emitChild('click')
    expect(calls).toEqual(['B', 'bind'])

    // mixed v-model + dynamic @update:modelValue
    calls.length = 0
    emitChild('update:modelValue', 'next')
    await nextTick()
    expect(data.value.model).toBe('next')
    expect(childProps.modelValue).toBe('next')
    expect(calls).toEqual(['u1:next'])

    calls.length = 0
    data.value.dynUpdate = (v: string) => calls.push(`u2:${v}`)
    await nextTick()
    emitChild('update:modelValue', 'final')
    await nextTick()
    expect(data.value.model).toBe('final')
    expect(calls).toEqual(['u2:final'])

    // v-model:onFoo reactive prop & setter
    data.value.onFooVal = 'y'
    await nextTick()
    expect(childProps.onFoo).toBe('y')
    emitChild('update:onFoo', 'z')
    await nextTick()
    expect(data.value.onFooVal).toBe('z')
    expect(childProps.onFoo).toBe('z')
  })

  test('reactive :onXxx slot prop updates on slot outlet', async () => {
    const fn1 = vi.fn()
    const fn2 = vi.fn()
    const data = ref({ handler: fn1 })

    const Wrapper = compile(
      `<template><slot :onClick="data.handler" /></template>`,
      data,
    )
    const Parent = compile(
      `<template>
        <components.Wrapper v-slot="slotProps">
          <button @click="slotProps.onClick()">run</button>
        </components.Wrapper>
      </template>`,
      ref({}),
      { Wrapper },
    )

    const { host } = define(Parent).render()
    const btn = host.querySelector('button')!
    btn.click()
    expect(fn1).toHaveBeenCalledTimes(1)
    expect(fn2).toHaveBeenCalledTimes(0)

    data.value.handler = fn2
    await nextTick()
    btn.click()
    expect(fn1).toHaveBeenCalledTimes(1)
    expect(fn2).toHaveBeenCalledTimes(1)
  })

  test('applies a dynamic listener before a following custom element setter', async () => {
    customElements.define(
      'x-listener-order',
      class extends HTMLElement {
        set count(value: number) {
          this.dispatchEvent(new CustomEvent('change', { detail: value }))
        }
      },
    )
    const calls: Record<string, string[]> = {}
    await renderParity(
      {
        App: `<template>
          <component is="x-listener-order" @change="data.handler" :count="data.count" />
        </template>`,
      },
      () => {
        const log: string[] = []
        return ref({
          log,
          handler: (e: CustomEvent) => log.push('A' + e.detail),
          count: 1,
        })
      },
      async (data, root, mode) => {
        const log = data.value.log
        data.value.handler = (e: CustomEvent) => log.push('B' + e.detail)
        data.value.count++
        await nextTick()
        calls[mode] = log
      },
    )
    expect(calls.vdom).toEqual(['A1', 'B2'])
    expect(calls.vapor).toEqual(calls.vdom)
  })

  test('updates fixed-key inputs in place with a declared event listener', async () => {
    const data = ref(1)
    const Child = compile(
      `<script setup>
        defineProps(['n'])
        defineEmits(['save'])
      </script>
      <template><button>{{ n }}</button></template>`,
      data,
    )
    const Parent = compile(
      `<script setup>
        const n = _data
        const Child = _components.Child
        const save = _components.save
      </script>
      <template><Child :n="n" @save="save" /></template>`,
      data,
      { Child, save: vi.fn() },
    )
    const { instance, host } = define(Parent).render()
    const child = instance!.block as VaporComponentInstance
    const initial = child.rawValues
    data.value++
    await nextTick()
    expect(host.textContent).toBe('2')
    expect(child.hasFallthrough).toBeFalsy()
    expect(child.rawValues).toBe(initial)
  })

  test('keeps listener getters local to their group after a spread', async () => {
    const calls: string[] = []
    const data = ref({
      first: () => calls.push('first'),
      attrs: { onSave: () => calls.push('spread') },
      last: () => calls.push('A'),
    })
    const Child = compile(
      `<script setup>defineEmits(['save'])</script>
      <template><button @click="$emit('save')" /></template>`,
      data,
    )
    const Parent = compile(
      `<template>
        <components.Child @save="data.first()" v-bind="data.attrs" :onSave="data.last" />
      </template>`,
      data,
      { Child },
    )
    const { host } = define(Parent).render()
    const button = host.querySelector('button')!
    expect(calls).toEqual([])
    button.click()
    expect(calls).toEqual(['first', 'spread', 'A'])
    data.value.last = () => calls.push('B')
    await nextTick()
    button.click()
    expect(calls.slice(3)).toEqual(['first', 'spread', 'B'])
  })
})
