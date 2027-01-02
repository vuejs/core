// NOTE: This test is implemented based on the case of `runtime-core/__test__/componentProps.spec.ts`.

import {
  createApp,
  currentInstance,
  defineComponent,
  h,
  inject,
  isShallow,
  markRaw,
  mergeProps,
  nextTick,
  provide,
  reactive,
  ref,
  shallowRef,
  toRefs,
  triggerRef,
  useModel,
  watch,
  watchSyncEffect,
} from '@vue/runtime-dom'
import {
  createComponent,
  createVaporApp,
  defineVaporComponent,
  renderEffect,
  template,
  vaporInteropPlugin,
} from '../src'
import { VaporComponentFlags } from '@vue/shared'
import {
  type VaporComponentInstance,
  VaporInstanceFlags,
} from '../src/component'
import { compile, makeRender, renderParity } from './_utils'
import { setElementText } from '../src/dom/prop'

const define = makeRender<any>()

describe('component: props', () => {
  test('stateful', () => {
    let props: any
    let attrs: any

    const { render } = define({
      props: ['fooBar', 'barBaz'],
      setup(_props: any, { attrs: _attrs }: any) {
        props = _props
        attrs = _attrs
        return []
      },
    })

    render({ fooBar: 1, bar: 2 })
    expect(props).toEqual({ fooBar: 1 })
    expect(attrs).toEqual({ bar: 2 })

    // test passing kebab-case and resolving to camelCase
    render({ 'foo-bar': 2, bar: 3, baz: 4 })
    expect(props).toEqual({ fooBar: 2 })
    expect(attrs).toEqual({ bar: 3, baz: 4 })

    // test updating kebab-case should not delete it (#955)
    render({ 'foo-bar': 3, bar: 3, baz: 4, barBaz: 5 })
    expect(props).toEqual({ fooBar: 3, barBaz: 5 })
    expect(attrs).toEqual({ bar: 3, baz: 4 })

    // remove the props with camelCase key (#1412)
    render({ qux: 5 })
    expect(props).toEqual({})
    expect(attrs).toEqual({ qux: 5 })
  })

  test('stateful with setup', () => {
    let props: any
    let attrs: any

    const { render } = define({
      props: ['foo'],
      setup(_props: any, { attrs: _attrs }: any) {
        props = _props
        attrs = _attrs
        return []
      },
    })

    render({ foo: 1, bar: 2 })
    expect(props).toEqual({ foo: 1 })
    expect(attrs).toEqual({ bar: 2 })

    render({ foo: 2, bar: 3, baz: 4 })
    expect(props).toEqual({ foo: 2 })
    expect(attrs).toEqual({ bar: 3, baz: 4 })

    render({ qux: 5 })
    expect(props).toEqual({})
    expect(attrs).toEqual({ qux: 5 })
  })

  test('functional with declaration', () => {
    let props: any
    let attrs: any

    const { component: Comp, render } = define(
      (_props: any, { attrs: _attrs }: any) => {
        props = _props
        attrs = _attrs
        return []
      },
    )
    Comp.props = ['foo']

    render({ foo: 1, bar: 2 })
    expect(props).toEqual({ foo: 1 })
    expect(attrs).toEqual({ bar: 2 })

    render({ foo: 2, bar: 3, baz: 4 })
    expect(props).toEqual({ foo: 2 })
    expect(attrs).toEqual({ bar: 3, baz: 4 })

    render({ qux: 5 })
    expect(props).toEqual({})
    expect(attrs).toEqual({ qux: 5 })
  })

  test('functional without declaration', () => {
    let props: any
    let attrs: any

    const { render } = define((_props: any, { attrs: _attrs }: any) => {
      props = _props
      attrs = _attrs
      return []
    })

    render({ foo: 1 })
    expect(props).toEqual({ foo: 1 })
    expect(attrs).toEqual({ foo: 1 })
    expect(props).toBe(attrs)

    render({ bar: 2 })
    expect(props).toEqual({ bar: 2 })
    expect(attrs).toEqual({ bar: 2 })
    expect(props).toBe(attrs)
  })

  test('functional defineVaporComponent without declaration', () => {
    let props: any
    let attrs: any

    const { render } = define(
      defineVaporComponent((_props: any, { attrs: _attrs }: any) => {
        props = _props
        attrs = _attrs
        return []
      }),
    )

    render({ foo: 1 })
    expect(props).toEqual({})
    expect(attrs).toEqual({ foo: 1 })

    render({ bar: 2 })
    expect(props).toEqual({})
    expect(attrs).toEqual({ bar: 2 })
  })

  test('boolean casting', () => {
    let props: any
    const { render } = define({
      props: {
        foo: Boolean,
        bar: Boolean,
        baz: Boolean,
        qux: Boolean,
      },
      setup(_props: any) {
        props = _props
        return []
      },
    })

    render({
      // absent should cast to false
      bar: '', // empty string should cast to true
      baz: 'baz', // same string should cast to true
      qux: 'ok', // other values should be left in-tact (but raise warning)
    })

    expect(props.foo).toBe(false)
    expect(props.bar).toBe(true)
    expect(props.baz).toBe(true)
    expect(props.qux).toBe('ok')
    expect('type check failed for prop "qux"').toHaveBeenWarned()
  })

  test('default value', () => {
    let props: any
    const defaultFn = vi.fn(() => ({ a: 1 }))
    const defaultBaz = vi.fn(() => ({ b: 1 }))

    const { render } = define({
      props: {
        foo: {
          default: 1,
        },
        bar: {
          default: defaultFn,
        },
        baz: {
          type: Function,
          default: defaultBaz,
        },
      },
      setup(_props: any) {
        props = _props
        return []
      },
    })

    render({ foo: 2 })
    expect(props.foo).toBe(2)
    expect(props.bar).toEqual({ a: 1 })
    expect(props.baz).toEqual(defaultBaz)
    expect(defaultFn).toHaveBeenCalledTimes(1)
    expect(defaultBaz).toHaveBeenCalledTimes(0)

    // #999: updates should not cause default factory of unchanged prop to be
    // called again
    render({ foo: 3 })

    expect(props.foo).toBe(3)
    expect(props.bar).toEqual({ a: 1 })

    render({ bar: { b: 2 } })
    expect(props.foo).toBe(1)
    expect(props.bar).toEqual({ b: 2 })

    render({
      foo: 3,
      bar: { b: 3 },
    })
    expect(props.foo).toBe(3)
    expect(props.bar).toEqual({ b: 3 })

    render({ bar: { b: 4 } })
    expect(props.foo).toBe(1)
    expect(props.bar).toEqual({ b: 4 })
  })

  test('using inject in default value factory', () => {
    let props: any

    const Child = defineVaporComponent({
      props: {
        test: {
          default: () => inject('test', 'default'),
        },
      },
      setup(_props) {
        props = _props
        return []
      },
    })

    const { render } = define({
      setup() {
        provide('test', 'injected')
        return createComponent(Child)
      },
    })

    render()

    expect(props.test).toBe('injected')
  })

  test('optimized props updates', async () => {
    const t0 = template('<div>')
    const { component: Child } = define({
      props: ['foo'],
      setup(props: any) {
        const n0 = t0()
        renderEffect(() => setElementText(n0, props.foo))
        return n0
      },
    })

    const foo = ref(1)
    const id = ref('a')
    const { host } = define({
      setup() {
        return { foo, id }
      },
      render(_ctx: Record<string, any>) {
        return createComponent(
          Child,
          () => ({
            foo: _ctx.foo,
            id: _ctx.id,
          }),
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    }).render()
    expect(host.innerHTML).toBe('<div id="a">1</div>')

    foo.value++
    await nextTick()
    expect(host.innerHTML).toBe('<div id="a">2</div>')

    id.value = 'b'
    await nextTick()
    expect(host.innerHTML).toBe('<div id="b">2</div>')
  })

  describe('validator', () => {
    test('validator should be called with two arguments', () => {
      const mockFn = vi.fn((...args: any[]) => true)
      const props = { foo: 1, bar: 2 }

      const t0 = template('<div/>')
      define({
        props: {
          foo: {
            type: Number,
            validator: (value: any, props: any) => mockFn(value, props),
          },
          bar: {
            type: Number,
          },
        },
        setup() {
          return t0()
        },
      }).render(props)

      expect(mockFn).toHaveBeenCalledWith(1, { foo: 1, bar: 2 })
    })

    test('does not revalidate a fixed prop whose resolved value stays equal', async () => {
      const validate = vi.fn(() => true)
      const data = ref({ selected: 0 })
      const Item = compile(
        `<script setup vapor>
          defineProps({ active: { type: Boolean, validator: _components.validate } })
        </script>
        <template><div>{{ active }}</div></template>`,
        data,
        { validate },
      )
      const App = compile(
        `<template><components.Item :active="data.selected === 1" /></template>`,
        data,
        { Item },
      )
      const { app, host } = define(App).render()
      try {
        expect(validate).toHaveBeenCalledTimes(1)
        data.value.selected = 2
        await nextTick()
        expect(host.textContent).toBe('false')
        expect(validate).toHaveBeenCalledTimes(1)
        validate.mockClear()
        data.value.selected = 1
        await nextTick()
        expect(host.textContent).toBe('true')
        expect(validate).toHaveBeenCalledTimes(1)
      } finally {
        app.unmount()
      }
    })

    test('validator should not be able to mutate other props', async () => {
      const mockFn = vi.fn((...args: any[]) => true)
      define({
        props: {
          foo: {
            type: Number,
            validator: (value: any, props: any) => !!(props.bar = 1),
          },
          bar: {
            type: Number,
            validator: (value: any) => mockFn(value),
          },
        },
        setup() {
          const t0 = template('<div/>')
          const n0 = t0()
          return n0
        },
      }).render({ foo: 1, bar: 2 })

      expect(
        `Set operation on key "bar" failed: target is readonly.`,
      ).toHaveBeenWarnedLast()
      expect(mockFn).toHaveBeenCalledWith(2)
    })
  })

  test('warn props mutation', () => {
    let props: any
    const { render } = define({
      props: ['foo'],
      setup(_props: any) {
        props = _props
        return []
      },
    })
    render({ foo: 1 })
    expect(props.foo).toBe(1)

    props.foo = 2
    expect(`Attempt to mutate prop "foo" failed`).toHaveBeenWarned()
  })

  test('warn absent required props', () => {
    define({
      props: {
        bool: { type: Boolean, required: true },
        str: { type: String, required: true },
        num: { type: Number, required: true },
      },
      setup() {
        return []
      },
    }).render()
    expect(`Missing required prop: "bool"`).toHaveBeenWarned()
    expect(`Missing required prop: "str"`).toHaveBeenWarned()
    expect(`Missing required prop: "num"`).toHaveBeenWarned()
  })

  // NOTE: type check is not supported in vapor
  // test('warn on type mismatch', () => {})

  // #3495
  test('should not warn required props using kebab-case', async () => {
    define({
      props: {
        fooBar: { type: String, required: true },
      },
      setup() {
        return []
      },
    }).render({
      'foo-bar': 'hello',
    })
    expect(`Missing required prop: "fooBar"`).not.toHaveBeenWarned()
  })

  test('props type support BigInt', () => {
    const t0 = template('<div>')
    const { host } = define({
      props: {
        foo: BigInt,
      },
      setup(props: any) {
        const n0 = t0()
        renderEffect(() => setElementText(n0, props.foo))
        return n0
      },
    }).render({
      foo: BigInt(BigInt(100000111)) + BigInt(2000000000) * BigInt(30000000),
    })
    expect(host.innerHTML).toBe('<div>60000000100000111</div>')
  })

  // #3474
  test('should cache the value returned from the default factory to avoid unnecessary watcher trigger', async () => {
    let count = 0

    const Child = defineVaporComponent({
      props: {
        foo: {
          type: Object,
          default: () => ({ val: 1 }),
        },
        bar: Number,
      },
      setup(props: any) {
        watch(
          () => props.foo,
          () => {
            count++
          },
        )
        const t0 = template('<h1></h1>')
        const n0 = t0()
        renderEffect(() => {
          setElementText(n0, String(props.foo.val) + String(props.bar))
        })
        return n0
      },
    })

    const foo = ref()
    const bar = ref(0)
    const { html } = define(() =>
      createComponent(Child, () => ({ foo: foo.value, bar: bar.value })),
    ).render()
    expect(html()).toBe(`<h1>10</h1>`)
    expect(count).toBe(0)

    bar.value++
    await nextTick()
    expect(html()).toBe(`<h1>11</h1>`)
    expect(count).toBe(0)
  })

  // #3288
  test('declared prop key should be present even if not passed', async () => {
    let initialKeys: string[] = []
    const changeSpy = vi.fn()
    const passFoo = ref(false)

    const Comp: any = {
      props: {
        foo: String,
      },
      setup(props: any) {
        initialKeys = Object.keys(props)
        const { foo } = toRefs(props)
        watch(foo, changeSpy)
        return []
      },
    }

    define(() =>
      createComponent(
        Comp,
        () => (passFoo.value ? { foo: 'ok' } : {}),
        null,
        VaporComponentFlags.DYNAMIC_PROPS,
      ),
    ).render()

    expect(initialKeys).toMatchObject(['foo'])
    passFoo.value = true
    await nextTick()
    expect(changeSpy).toHaveBeenCalledTimes(1)
  })

  test('should not warn invalid watch source when directly watching props', async () => {
    const changeSpy = vi.fn()
    const Child = defineVaporComponent({
      props: {
        foo: {
          type: String,
        },
      },
      setup(props: any) {
        watch(props, changeSpy)
        const t0 = template('<h1></h1>')
        const n0 = t0()
        renderEffect(() => {
          setElementText(n0, String(props.foo))
        })
        return n0
      },
    })

    const foo = ref('foo')
    const { html } = define(() =>
      createComponent(Child, () => ({ foo: foo.value })),
    ).render()
    expect(html()).toBe(`<h1>foo</h1>`)
    expect('Invalid watch source').not.toHaveBeenWarned()

    foo.value = 'bar'
    await nextTick()
    expect(html()).toBe(`<h1>bar</h1>`)
    expect(changeSpy).toHaveBeenCalledTimes(1)
  })

  test('directly watching props should be shallow', async () => {
    const changeSpy = vi.fn()
    let props: any
    const Child = defineVaporComponent({
      props: ['foo', 'bar'],
      setup(_props: any) {
        props = _props
        watch(props, changeSpy)
        return []
      },
    })

    const foo = ref({ nested: { count: 0 } })
    const bar = ref(1)
    define(() =>
      createComponent(Child, () => ({ foo: foo.value, bar: bar.value })),
    ).render()

    const captured = props.foo
    expect(captured).toBe(foo.value)
    // nested mutation should not trigger, same as shallowReactive props in vdom
    foo.value.nested.count++
    expect(props.foo).toBe(captured)
    expect(props.foo.nested.count).toBe(1)
    await nextTick()
    expect(changeSpy).toHaveBeenCalledTimes(0)

    bar.value++
    await nextTick()
    expect(changeSpy).toHaveBeenCalledTimes(1)
    expect(isShallow(props)).toBe(true)

    foo.value = { nested: { count: 2 } }
    expect(props.foo).toBe(captured)
    await nextTick()
    expect(props.foo).toBe(foo.value)
    expect(changeSpy).toHaveBeenCalledTimes(2)
  })

  test('support null in required + multiple-type declarations', () => {
    const { render } = define({
      props: {
        foo: { type: [Function, null], required: true },
      },
      setup() {
        return []
      },
    })

    expect(() => {
      render({ foo: () => {} })
    }).not.toThrow()

    expect(() => {
      render({ foo: null })
    }).not.toThrow()
  })

  // #5016
  test('handling attr with undefined value', () => {
    const { render, host } = define({
      inheritAttrs: false,
      setup(_: any, { attrs }: any) {
        const t0 = template('<div></div>')
        const n0 = t0()
        renderEffect(() =>
          setElementText(n0, JSON.stringify(attrs) + Object.keys(attrs)),
        )
        return n0
      },
    })

    const attrs: any = { foo: undefined }
    render(attrs)

    expect(host.innerHTML).toBe(
      `<div>${JSON.stringify(attrs) + Object.keys(attrs)}</div>`,
    )
  })

  // #6915
  test('should not mutate original props long-form definition object', () => {
    const props = {
      msg: {
        type: String,
      },
    }
    define({ props, setup: () => [] }).render({ msg: 'test' })

    expect(Object.keys(props.msg).length).toBe(1)
  })

  test('should warn against reserved prop names', () => {
    const { render } = define({
      props: {
        $foo: String,
      },
      setup: () => [],
    })

    render({ msg: 'test' })
    expect(`Invalid prop name: "$foo"`).toHaveBeenWarned()
  })

  test('v-once preserves function-valued props', () => {
    const cb = vi.fn(() => 'called')
    const resolved: unknown[] = []
    const Child = defineVaporComponent({
      props: ['cb'],
      setup(props: any) {
        resolved.push(props.cb)
        return []
      },
    })

    define({
      setup() {
        return [
          createComponent(
            Child,
            () => ({ cb: cb }),
            null,
            VaporComponentFlags.SINGLE_ROOT,
            true,
          ),
          createComponent(
            Child,
            { cb },
            null,
            VaporComponentFlags.SINGLE_ROOT,
            true,
          ),
        ]
      },
    }).render()

    expect(resolved[0]).toBe(cb)
    expect(resolved[1]).toBe(cb)
    expect(cb).not.toHaveBeenCalled()
  })

  test('v-once snapshots sources without caching computeds on them', () => {
    const source = (() => ({ a: 1 })) as (() => any) & { _cache?: unknown }
    const getter = (() => 2) as (() => any) & { _cache?: unknown }
    const Child = defineVaporComponent({
      props: ['a', 'b'],
      setup(props: any) {
        expect(props.a).toBe(1)
        expect(props.b).toBe(2)
        return []
      },
    })

    // Nest one level: sources are only cached under an instance with a parent.
    const Parent = defineVaporComponent({
      setup() {
        return createComponent(
          Child,
          () => mergeProps(source(), { b: getter() }),
          null,
          VaporComponentFlags.SINGLE_ROOT | VaporComponentFlags.DYNAMIC_PROPS,
          true,
        )
      },
    })
    define({
      setup() {
        return createComponent(Parent)
      },
    }).render()

    expect(source._cache).toBeUndefined()
    expect(getter._cache).toBeUndefined()
  })

  // #15227
  test('declared class prop should be normalized', () => {
    const data = ref({ skin: { b: true, c: false } })
    const Child = compile(
      `<script setup vapor>
        const props = defineProps({ class: { type: String } })
      </script>
      <template><div>{{ props.class }}</div></template>`,
      data,
    )
    const Parent = compile(
      `<script setup vapor>
        const data = _data
        const Child = _components.Child
      </script>
      <template><Child class="a" :class="data.skin" /></template>`,
      data,
      { Child },
    )

    const { host } = define(Parent).render()
    expect(host.innerHTML).toBe('<div>a b</div>')
    expect('Invalid prop').not.toHaveBeenWarned()
  })

  test('declared class props merge static and v-bind sources', () => {
    const data = ref({ attrs: { class: 'b' }, extra: 'c' })
    const Child = compile(
      `<script setup vapor>
        const props = defineProps({ class: String })
      </script>
      <template><div>{{ props.class }}</div></template>`,
      data,
    )
    const Parent = compile(
      `<script setup vapor>
        const data = _data
        const Child = _components.Child
      </script>
      <template><Child class="a" v-bind="data.attrs" :class="data.extra" /></template>`,
      data,
      { Child },
    )

    const { host } = define(Parent).render()
    expect(host.innerHTML).toBe('<div>a b c</div>')
  })

  test('declared event props merge static and v-on sources', () => {
    const calls: string[] = []
    const data = ref({
      onStatic: () => calls.push('static'),
      listeners: { click: () => calls.push('object') },
    })
    const Child = compile(
      `<script setup vapor>
        const props = defineProps({ onClick: null })
        const trigger = () => {
          const handlers = Array.isArray(props.onClick)
            ? props.onClick
            : [props.onClick]
          handlers.forEach(handler => handler())
        }
      </script><template><button @click="trigger">click</button></template>`,
      data,
    )
    const Parent = compile(
      `<script setup vapor>
        const data = _data
        const Child = _components.Child
      </script>
      <template><Child @click="data.onStatic" v-on="data.listeners" /></template>`,
      data,
      { Child },
    )

    const { host } = define(Parent).render()
    host.querySelector('button')!.click()

    expect(calls).toEqual(['static', 'object'])
  })

  test('class prop should only normalize the value that was passed', () => {
    let props: any
    const fallback = ['a', 'b']
    const { render } = define({
      props: { class: { default: () => fallback } },
      setup(_props: any) {
        props = _props
        return []
      },
    })

    render({ class: '  a  b ' })
    expect(props.class).toBe('  a  b ')

    // class is absent or empty here, so the default is used as-is
    render()
    expect(props.class).toBe(fallback)

    render({ class: undefined })
    expect(props.class).toBe(fallback)
  })

  test('class prop should be normalized before Boolean casting', () => {
    let props: any
    const { render } = define({
      props: { class: { type: Boolean } },
      setup(_props: any) {
        props = _props
        return []
      },
    })

    // `<Child class />` casts to true and must stay true
    render({ class: '' })
    expect(props.class).toBe(true)
    expect('Invalid prop').not.toHaveBeenWarned()
  })

  // #15285
  test('declared style prop should be normalized', () => {
    const data = ref({ style: { color: 'red' } })
    const Child = compile(
      `<script setup vapor>
        const props = defineProps({ style: { type: Object } })
      </script>
      <template><div>{{ JSON.stringify(props.style) }}</div></template>`,
      data,
    )
    const Parent = compile(
      `<script setup vapor>
        const data = _data
        const Child = _components.Child
      </script>
      <template><Child style="font-weight:bold" :style="data.style" /></template>`,
      data,
      { Child },
    )

    const { host } = define(Parent).render()
    expect(host.innerHTML).toBe(
      '<div>{"font-weight":"bold","color":"red"}</div>',
    )
    expect('Invalid prop').not.toHaveBeenWarned()
  })

  test('style prop should only normalize the value that was passed', () => {
    let props: any
    const fallback = ['color:red']
    const { render } = define({
      props: { style: { default: () => fallback } },
      setup(_props: any) {
        props = _props
        return []
      },
    })

    render({ style: 'color: red' })
    expect(props.style).toBe('color: red')

    // style is absent or empty here, so the default is used as-is
    render()
    expect(props.style).toBe(fallback)

    render({ style: undefined })
    expect(props.style).toBe(fallback)

    render({ style: 42 })
    expect(props.style).toBe(42)

    const styleFn = () => {}
    render({ style: styleFn })
    expect(props.style).toBe(styleFn)
  })

  describe('dynamic props source caching', () => {
    test('v-bind object should be cached when child accesses multiple props', () => {
      let sourceCallCount = 0
      const obj = ref({ foo: 1, bar: 2, baz: 3 })

      const t0 = template('<div></div>')
      const Child = defineVaporComponent({
        props: ['foo', 'bar', 'baz'],
        setup(props: any) {
          const n0 = t0()
          // Child component accesses multiple props
          renderEffect(() => {
            setElementText(n0, `${props.foo}-${props.bar}-${props.baz}`)
          })
          return n0
        },
      })

      const { host } = define({
        setup() {
          return createComponent(
            Child,
            () => {
              sourceCallCount++
              return mergeProps(obj.value)
            },
            null,
            VaporComponentFlags.DYNAMIC_PROPS,
          )
        },
      }).render()

      expect(host.innerHTML).toBe('<div>1-2-3</div>')
      // Source should only be called once even though 3 props are accessed
      expect(sourceCallCount).toBe(1)
    })

    test('v-bind object should update when source changes', async () => {
      let sourceCallCount = 0
      const obj = ref({ foo: 1, bar: 2 })

      const t0 = template('<div></div>')
      const Child = defineVaporComponent({
        props: ['foo', 'bar'],
        setup(props: any) {
          const n0 = t0()
          renderEffect(() => {
            setElementText(n0, `${props.foo}-${props.bar}`)
          })
          return n0
        },
      })

      const { host } = define({
        setup() {
          return createComponent(
            Child,
            () => {
              sourceCallCount++
              return mergeProps(obj.value)
            },
            null,
            VaporComponentFlags.DYNAMIC_PROPS,
          )
        },
      }).render()

      expect(host.innerHTML).toBe('<div>1-2</div>')
      expect(sourceCallCount).toBe(1)

      // Update source
      obj.value = { foo: 10, bar: 20 }
      await nextTick()

      expect(host.innerHTML).toBe('<div>10-20</div>')
      // Should be called again after source changes
      expect(sourceCallCount).toBe(2)
    })

    test('v-bind object should not update child when resolved values are unchanged', async () => {
      let childRenderCount = 0
      const activeId = ref(0)

      const t0 = template('<div></div>', 1)
      const Child = defineVaporComponent({
        props: ['active', 'tone'],
        setup(props: any) {
          const n0 = t0()
          renderEffect(() => {
            childRenderCount++
            setElementText(n0, `${props.active}-${props.tone}`)
          })
          return n0
        },
      })

      const { host } = define({
        setup() {
          return createComponent(
            Child,
            () => {
              const active = activeId.value === 1
              return {
                active,
                tone: 'stable',
                class: active ? 'active' : 'inactive',
              }
            },
            null,
            VaporComponentFlags.DYNAMIC_PROPS,
          )
        },
      }).render()

      expect(host.innerHTML).toBe('<div class="inactive">false-stable</div>')
      expect(childRenderCount).toBe(1)

      activeId.value = 2
      await nextTick()

      expect(host.innerHTML).toBe('<div class="inactive">false-stable</div>')
      expect(childRenderCount).toBe(1)
    })

    test('v-bind object should be cached when child accesses multiple attrs', () => {
      let sourceCallCount = 0
      const obj = ref({ foo: 1, bar: 2, baz: 3 })

      const t0 = template('<div></div>')
      const Child = defineVaporComponent({
        // No props declaration - all become attrs
        setup(_: any, { attrs }: any) {
          const n0 = t0()
          renderEffect(() => {
            setElementText(n0, `${attrs.foo}-${attrs.bar}-${attrs.baz}`)
          })
          return n0
        },
      })

      const { host } = define({
        setup() {
          return createComponent(
            Child,
            () => {
              sourceCallCount++
              return mergeProps(obj.value)
            },
            null,
            VaporComponentFlags.DYNAMIC_PROPS,
          )
        },
      }).render()

      expect(host.innerHTML).toBe('<div foo="1" bar="2" baz="3">1-2-3</div>')
      // Source should only be called once
      expect(sourceCallCount).toBe(1)
    })

    test('mixed static and dynamic props', async () => {
      let sourceCallCount = 0
      const obj = ref({ foo: 1 })

      const t0 = template('<div></div>')
      const Child = defineVaporComponent({
        props: ['id', 'foo', 'class'],
        setup(props: any) {
          const n0 = t0()
          renderEffect(() => {
            setElementText(n0, `${props.id}-${props.foo}-${props.class}`)
          })
          return n0
        },
      })

      const { host } = define({
        setup() {
          return createComponent(
            Child,
            () => {
              sourceCallCount++
              return mergeProps({ id: 'static' }, obj.value, { class: 'bar' })
            },
            null,
            VaporComponentFlags.DYNAMIC_PROPS,
          )
        },
      }).render()

      expect(host.innerHTML).toBe('<div>static-1-bar</div>')
      expect(sourceCallCount).toBe(1)

      obj.value = { foo: 2 }
      await nextTick()

      expect(host.innerHTML).toBe('<div>static-2-bar</div>')
      expect(sourceCallCount).toBe(2)
    })

    test('static object source direct values are exposed as attrs', () => {
      const t0 = template('<div></div>')
      const Child = defineVaporComponent({
        setup(_: any, { attrs }: any) {
          const n0 = t0()
          renderEffect(() => {
            setElementText(n0, `${attrs.id}-${attrs.class}`)
          })
          return n0
        },
      })

      const { host } = define({
        setup() {
          return createComponent(Child, { id: 'foo', class: 'bar' })
        },
      }).render()

      expect(host.innerHTML).toBe('<div id="foo" class="bar">foo-bar</div>')
    })

    test('mergeProps merges event listeners across sources', () => {
      const first = vi.fn()
      const second = vi.fn()
      const third = vi.fn()
      expect(
        mergeProps(
          { onClick: first },
          { onClick: [second, third] },
          { onClick: first },
          { onClick: null },
        ).onClick,
      ).toEqual([first, second, third])
    })

    test('mergeProps supports direct values in static object sources', () => {
      expect(
        mergeProps(
          { id: 'foo', class: 'base' },
          { class: 'dynamic' },
          { class: 'bar', title: 'baz' },
        ),
      ).toEqual({
        id: 'foo',
        class: 'base dynamic bar',
        title: 'baz',
      })
    })

    test('unbound model keeps its local value when a source re-resolves', async () => {
      let setFromChild: () => void
      const Child = defineVaporComponent({
        props: {
          text: { default: '' },
          textModifiers: {},
          n: {},
        },
        emits: ['update:text'],
        setup(props: any) {
          const text = useModel(props, 'text')
          setFromChild = () => (text.value = 'set by child')

          const n0 = template('<div></div>')()
          renderEffect(() => {
            setElementText(n0, `${text.value}|${props.n}`)
          })
          return n0
        },
      })

      const n = ref(0)
      const { host } = define({
        setup() {
          // the parent never binds `v-model:text`, it only changes `n` - which
          // still re-resolves the whole source
          return createComponent(
            Child,
            () => ({ n: n.value }),
            null,
            VaporComponentFlags.DYNAMIC_PROPS,
          )
        },
      }).render()

      expect(host.innerHTML).toBe('<div>|0</div>')

      setFromChild!()
      await nextTick()
      expect(host.innerHTML).toBe('<div>set by child|0</div>')

      n.value++
      await nextTick()
      expect(host.innerHTML).toBe('<div>set by child|1</div>')
    })
  })

  test.each([
    ':class="data.classes"',
    ':class="[data.classes]"',
    'v-bind="data.input"',
    'v-bind="{}" :class="data.classes"',
    ':[data.key]="data.classes"',
  ])('v-once snapshots normalized declared class props (%s)', async binding => {
    const classes = { active: true }
    const data = ref({
      classes,
      input: { class: classes },
      key: 'class',
      readClass: () => '',
    })
    const Child = compile(
      `<script setup vapor>
        const props = defineProps({ class: String })
        _data.value.readClass = () => props.class
      </script>
      <template><div>{{ props.class }}</div></template>`,
      data,
    )
    const Parent = compile(
      `<template><components.Child v-once ${binding} /></template>`,
      data,
      { Child },
    )

    const { host } = define(Parent).render()
    expect(data.value.readClass()).toBe('active')
    expect(host.innerHTML).toBe('<div>active</div>')

    data.value.classes.active = false
    await nextTick()

    expect.soft(data.value.readClass()).toBe('active')
    expect.soft(host.innerHTML).toBe('<div>active</div>')
  })

  test.each([
    ':style="[data.styles]"',
    ':style="data.styles"',
    'v-bind="data.input"',
    'v-bind="{}" :style="[data.styles]"',
    ':[data.key]="[data.styles]"',
  ])('v-once snapshots normalized declared style props (%s)', async binding => {
    const styles = { color: 'red' }
    const data = ref({
      styles,
      input: { style: [styles] },
      key: 'style',
      readStyle: () => ({ color: '' }),
    })
    const Child = compile(
      `<script setup vapor>
        const props = defineProps({ style: Object })
        _data.value.readStyle = () => props.style
      </script>
      <template><div>{{ props.style.color }}</div></template>`,
      data,
    )
    const Parent = compile(
      `<template><components.Child v-once ${binding} /></template>`,
      data,
      { Child },
    )

    const { host } = define(Parent).render()
    expect(data.value.readStyle()).toEqual({ color: 'red' })
    expect(host.innerHTML).toBe('<div>red</div>')

    data.value.styles.color = 'blue'
    await nextTick()

    expect.soft(data.value.readStyle()).toEqual({ color: 'red' })
    expect.soft(host.innerHTML).toBe('<div>red</div>')
  })

  test.each([
    [':on-click="data.first" v-bind="data.attrs"', ['second']],
    ['v-bind="data.attrs" :on-click="data.first"', ['first']],
    [
      ':on-click="data.first" v-bind="data.attrs" :[data.key]="data.third"',
      ['second'],
    ],
    ['v-bind="{ \'on-click\': data.first, ...data.attrs }"', ['second']],
    [
      ':on-click="data.first" v-bind="{ \'on-click\': data.third }"',
      ['first', 'third'],
    ],
  ])(
    'declared event props preserve raw key precedence (%s)',
    async (binding, expected) => {
      await renderParity(
        {
          Child: `<script setup>
          const props = defineProps({ onClick: null })
          const trigger = () => {
            const handlers = Array.isArray(props.onClick)
              ? props.onClick
              : [props.onClick]
            handlers.forEach(handler => handler())
          }
        </script><template><button @click="trigger">click</button></template>`,
          App: `<template><components.Child ${binding} /></template>`,
        },
        () => {
          const calls: string[] = []
          return ref({
            calls,
            first: () => calls.push('first'),
            attrs: { onClick: () => calls.push('second') },
            third: () => calls.push('third'),
            key: 'on-click',
          })
        },
        async (data, root) => {
          root.querySelector('button')!.click()
          expect(data.value.calls).toEqual(expected)
        },
      )
    },
  )

  test('declared event props update merged sources and restore defaults', async () => {
    await renderParity(
      {
        Child: `<script setup>
          const props = defineProps({
            onClick: { default: () => () => _data.value.calls.push('default') }
          })
          const trigger = () => {
            const handlers = Array.isArray(props.onClick)
              ? props.onClick
              : [props.onClick]
            handlers.forEach(handler => handler())
          }
        </script><template><button @click="trigger">click</button></template>`,
        App: `<template><components.Child v-on="data.listeners" v-bind="data.attrs" /></template>`,
      },
      () => {
        const calls: string[] = []
        const first = () => calls.push('first')
        const second = () => calls.push('second')
        return ref({
          calls,
          listeners: { click: [first, second] } as Record<string, unknown>,
          attrs: { onClick: first } as Record<string, unknown>,
        })
      },
      async (data, root) => {
        const button = root.querySelector('button')!
        button.click()
        expect(data.value.calls).toEqual(['first', 'second'])

        data.value.calls.length = 0
        data.value.attrs = { 'on-click': () => data.value.calls.push('third') }
        await nextTick()
        button.click()
        expect(data.value.calls).toEqual(['third'])

        data.value.calls.length = 0
        data.value.attrs = {}
        await nextTick()
        button.click()
        expect(data.value.calls).toEqual(['first', 'second'])

        data.value.calls.length = 0
        data.value.listeners = {}
        await nextTick()
        button.click()
        expect(data.value.calls).toEqual(['default'])
      },
    )
  })

  test.each([undefined, 'active'])(
    'merged class props restore defaults when all sources are undefined (%s)',
    async initialClass => {
      await renderParity(
        {
          Child: `<script setup>
            const props = defineProps({ class: { type: String, default: 'fallback' } })
          </script><template><div>{{ props.class }}</div></template>`,
          App: `<template><components.Child :class="data.extra" v-bind="data.attrs" /></template>`,
        },
        () =>
          ref({
            extra: initialClass,
            attrs: { class: undefined as string | undefined },
          }),
        async (data, root) => {
          expect(root.textContent).toBe(initialClass ?? 'fallback')

          data.value.extra = undefined
          await nextTick()
          expect(root.textContent).toBe('fallback')

          data.value.attrs.class = ''
          await nextTick()
          expect(root.textContent).toBe('')

          data.value.attrs.class = undefined
          await nextTick()
          expect(root.textContent).toBe('fallback')

          data.value.extra = data.value.attrs.class = 'shared'
          await nextTick()
          expect(root.textContent).toBe('shared')
        },
      )
    },
  )

  test('prop validation does not mutate class and style source arrays', async () => {
    await renderParity(
      {
        Child: `<script setup>
          const props = defineProps({ class: String, style: Object })
        </script><template><div>{{ props.class }}|{{ JSON.stringify(props.style) }}</div></template>`,
        App: `<template><components.Child :class="data.classes" :style="data.styles" v-bind="data.attrs" /></template>`,
      },
      () =>
        ref({
          classes: ['a'],
          styles: [{ color: 'red' }],
          attrs: { class: 'b', style: { margin: '1px' } },
        }),
      async (data, root) => {
        expect.soft(data.value.classes).toEqual(['a'])
        expect.soft(data.value.styles).toEqual([{ color: 'red' }])
        expect(root.textContent).toBe('a b|{"color":"red","margin":"1px"}')

        data.value.attrs = { class: 'c', style: { padding: '2px' } }
        await nextTick()
        expect.soft(data.value.classes).toEqual(['a'])
        expect.soft(data.value.styles).toEqual([{ color: 'red' }])
        expect(root.textContent).toBe('a c|{"color":"red","padding":"2px"}')
      },
    )
  })

  // #15673: a compiled prop getter belongs to the parent's template, so once
  // the guard around it turns false the branch is going away; an inline
  // consumer of the child (a `flush: 'sync'` watcher) must not surface the
  // read that the guard made unreachable.
  describe('prop source re-read after its guard flipped', () => {
    const Child = `<script setup>
      import { watch } from 'vue'
      const data = _data
      const props = defineProps({ y: String })
      watch(() => props.y, v => data.value.seen.push(v), { flush: 'sync' })
    </script><template><p>child: {{ props.y }}</p></template>`

    // `x` goes away while Child (or a component around it) shows its `y`:
    // neither mode may see the watcher fire or the read throw
    async function expectGuardedRead(srcs: Record<string, string>) {
      const seen: Record<string, string[]> = {}
      const { vdom, vapor } = await renderParity(
        { Child, ...srcs },
        () => ref<any>({ x: { y: 'a' }, seen: [] }),
        (data, root, mode) => {
          expect(root.textContent).toBe('child: a')
          data.value.x = undefined
          seen[mode] = data.value.seen
        },
      )
      expect(seen.vdom).toEqual([])
      expect(seen.vapor).toEqual(seen.vdom)
      expect(vapor.text).toBe('x is gone')
      expect(vdom.text).toBe(vapor.text)
    }

    test('v-if child with a sync watcher', () =>
      expectGuardedRead({
        App: `<template>
          <components.Child v-if="data.x !== undefined" :y="data.x.y" />
          <p v-else>x is gone</p>
        </template>`,
      }))

    test('v-for row created after the branch rendered', async () => {
      const seen: Record<string, string[]> = {}
      const { vdom, vapor } = await renderParity(
        {
          Child,
          App: `<template>
            <div v-if="data.x !== undefined">
              <components.Child v-for="i in data.list" :key="i" :y="data.x.y" />
            </div>
            <p v-else>x is gone</p>
          </template>`,
        },
        () => ref<any>({ x: { y: 'a' }, list: [1], seen: [] }),
        async (data, root, mode) => {
          data.value.list.push(2)
          await nextTick()
          expect(root.textContent!.replace(/\s/g, '')).toBe('child:achild:a')
          data.value.x = undefined
          seen[mode] = data.value.seen
        },
      )
      expect(seen.vdom).toEqual([])
      expect(seen.vapor).toEqual(seen.vdom)
      expect(vapor.text).toBe('x is gone')
      expect(vdom.text).toBe(vapor.text)
    })

    test('grandchild watching a forwarded prop', () =>
      expectGuardedRead({
        Mid: `<script setup>
          const components = _components
          defineProps({ y: String })
        </script><template><components.Child :y="y" /></template>`,
        App: `<template>
          <components.Mid v-if="data.x !== undefined" :y="data.x.y" />
          <p v-else>x is gone</p>
        </template>`,
      }))

    test('source fixed again within the same tick', async () => {
      const seen: Record<string, string[]> = {}
      const { vdom, vapor } = await renderParity(
        {
          Child,
          App: `<template>
            <components.Child v-if="data.x !== undefined" :y="data.x.y" />
            <p v-else>x is gone</p>
          </template>`,
        },
        () => ref<any>({ x: { y: 'a' }, seen: [] }),
        async (data, root, mode) => {
          data.value.x = undefined
          data.value.x = { y: 'b' }
          await nextTick()
          seen[mode] = data.value.seen
        },
      )
      expect(seen.vdom).toEqual(['b'])
      expect(seen.vapor).toEqual(seen.vdom)
      expect(vapor.text).toBe('child: b')
      expect(vdom.text).toBe(vapor.text)
    })

    test('guard flips without the source throwing', async () => {
      const seen: Record<string, string[]> = {}
      const { vdom, vapor } = await renderParity(
        {
          Child,
          App: `<template>
            <components.Child v-if="data.x.ok" :y="data.x.y" />
            <p v-else>x is gone</p>
          </template>`,
        },
        () => ref<any>({ x: { ok: true, y: 'a' }, seen: [] }),
        (data, root, mode) => {
          expect(root.textContent).toBe('child: a')
          data.value.x = { ok: false, y: 'other' }
          seen[mode] = data.value.seen
        },
      )
      expect(seen.vdom).toEqual([])
      expect(seen.vapor).toEqual(seen.vdom)
      expect(vapor.text).toBe('x is gone')
      expect(vdom.text).toBe(vapor.text)
    })

    test('computed over the prop read before the sync watcher exists', async () => {
      const seen: Record<string, string[]> = {}
      const { vdom, vapor } = await renderParity(
        {
          Child: `<script setup>
            import { computed, watch } from 'vue'
            const data = _data
            const props = defineProps({ y: String })
            const y = computed(() => props.y)
            // a composable reads it before anything watches it
            data.value.first = y.value
            watch([y, () => data.value.local], ([v]) => data.value.seen.push(v), { flush: 'sync' })
          </script><template><p>child: {{ y }}</p></template>`,
          App: `<template>
            <components.Child v-if="data.x !== undefined" :y="data.x.y" />
            <p v-else>x is gone</p>
          </template>`,
        },
        () => ref<any>({ x: { y: 'a' }, local: 0, seen: [] }),
        (data, root, mode) => {
          expect(data.value.first).toBe('a')
          data.value.x = undefined
          data.value.local++
          seen[mode] = data.value.seen
        },
      )
      expect(seen.vdom).toEqual(['a'])
      expect(seen.vapor).toEqual(seen.vdom)
      expect(vapor.text).toBe('x is gone')
      expect(vdom.text).toBe(vapor.text)
    })

    // Only the prop reads move to the parent's commit; the watcher itself
    // stays synchronous for everything else it depends on.
    test('sync watcher over local state and a prop', async () => {
      const seen: Record<string, string[]> = {}
      await renderParity(
        {
          Child: `<script setup>
            import { watch } from 'vue'
            const data = _data
            const props = defineProps({ y: String })
            watch(
              [() => data.value.local, () => props.y],
              ([l, y]) => data.value.seen.push(l + ':' + y),
              { flush: 'sync' },
            )
          </script><template><p>child: {{ props.y }}</p></template>`,
          App: `<template>
            <components.Child v-if="data.x !== undefined" :y="data.x.y" />
          </template>`,
        },
        () => ref<any>({ x: { y: 'a' }, local: 0, seen: [] }),
        async (data, root, mode) => {
          data.value.local = 1
          seen[`${mode}:local`] = [...data.value.seen]
          data.value.x.y = 'b'
          seen[`${mode}:prop`] = [...data.value.seen]
          await nextTick()
          seen[`${mode}:flushed`] = [...data.value.seen]
        },
      )
      expect(seen['vdom:local']).toEqual(['1:a'])
      expect(seen['vapor:local']).toEqual(seen['vdom:local'])
      expect(seen['vdom:prop']).toEqual(['1:a'])
      expect(seen['vapor:prop']).toEqual(seen['vdom:prop'])
      expect(seen['vdom:flushed']).toEqual(['1:a', '1:b'])
      expect(seen['vapor:flushed']).toEqual(seen['vdom:flushed'])
    })

    test('v-bind object source', () =>
      expectGuardedRead({
        App: `<template>
          <components.Child v-if="data.x !== undefined" v-bind="{ y: data.x.y }" />
          <p v-else>x is gone</p>
        </template>`,
      }))

    test('slot content guarded by the slot owner', () =>
      expectGuardedRead({
        Wrapper: `<template><div><slot /></div></template>`,
        App: `<template>
          <components.Wrapper v-if="data.x !== undefined">
            <components.Child :y="data.x.y" />
          </components.Wrapper>
          <p v-else>x is gone</p>
        </template>`,
      }))

    test('slot content guarded inside the slot host', () =>
      expectGuardedRead({
        Wrapper: `<template>
          <slot v-if="data.x !== undefined" />
          <p v-else>x is gone</p>
        </template>`,
        App: `<template>
          <components.Wrapper><components.Child :y="data.x.y" /></components.Wrapper>
        </template>`,
      }))

    // useModel watches the prop synchronously on the component's behalf
    test('v-model child under the guard', async () => {
      const { vdom, vapor } = await renderParity(
        {
          Child: `<script setup>
            const model = defineModel()
          </script><template><p>child: {{ model }}</p></template>`,
          App: `<template>
            <components.Child v-if="data.x !== undefined" v-model="data.x.y" />
            <p v-else>x is gone</p>
          </template>`,
        },
        () => ref<any>({ x: { y: 'a' } }),
        (data, root) => {
          expect(root.textContent).toBe('child: a')
          data.value.x = undefined
        },
      )
      expect(vapor.text).toBe('x is gone')
      expect(vdom.text).toBe(vapor.text)
    })

    // the same raw props serve every component a dynamic component switches
    // to; a commit must not outlive the component that asked for it
    test('dynamic component switched away from the watching one', async () => {
      const { vdom, vapor } = await renderParity(
        {
          A: Child,
          B: `<script setup>
            defineProps({ y: String })
          </script><template><p>b: {{ y }}</p></template>`,
          App: `<template>
            <component :is="data.a ? components.A : components.B" :y="data.y" />
          </template>`,
        },
        () => ref<any>({ a: true, y: 'a', seen: [] }),
        async (data, root) => {
          expect(root.textContent).toBe('child: a')
          data.value.a = false
          await nextTick()
          expect(root.textContent).toBe('b: a')
          data.value.y = 'b'
          await nextTick()
        },
      )
      expect(vapor.text).toBe('b: b')
      expect(vdom.text).toBe(vapor.text)
    })

    // coverage guard: interop props are committed by the vdom parent's patch
    // already, so a vapor child under a vdom v-if needs no commit of its own
    test('vapor child with a sync watcher under a vdom v-if', async () => {
      const data = ref<any>({ x: { y: 'a' }, seen: [] })
      const components: Record<string, any> = {}
      components.Child = compile(Child, data, components, { vapor: true })
      const App = compile(
        `<script setup>const data = _data; const components = _components;</script>
        <template>
          <components.Child v-if="data.x !== undefined" :y="data.x.y" />
          <p v-else>x is gone</p>
        </template>`,
        data,
        components,
        { vapor: false },
      )
      const root = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin).mount(root)
      expect(root.textContent).toBe('child: a')
      data.value.x = undefined
      await nextTick()
      expect(data.value.seen).toEqual([])
      expect(root.textContent).toBe('x is gone')
      app.unmount()
    })

    test('vdom child with a sync watcher under a vapor v-if', async () => {
      const data = ref<any>({ x: { y: 'a' }, seen: [] })
      const components: Record<string, any> = {}
      components.Child = compile(Child, data, components, { vapor: false })
      const App = compile(
        `<template>
          <components.Child v-if="data.x !== undefined" :y="data.x.y" />
          <p v-else>x is gone</p>
        </template>`,
        data,
        components,
        { vapor: true },
      )
      const root = document.createElement('div')
      const app = createVaporApp(App)
      app.use(vaporInteropPlugin).mount(root)
      expect(root.textContent).toBe('child: a')
      data.value.x = undefined
      await nextTick()
      expect(data.value.seen).toEqual([])
      expect(root.textContent).toBe('x is gone')
      app.unmount()
    })

    // #15228: deactivation freezes parent inputs while local effects stay live.
    test('kept-alive child with a sync watcher', async () => {
      const seen: Record<string, string[]> = {}
      const { vdom, vapor } = await renderParity(
        {
          Child,
          App: `<template>
            <KeepAlive>
              <components.Child v-if="data.x !== undefined" :y="data.x.y" />
              <p v-else>x is gone</p>
            </KeepAlive>
          </template>`,
        },
        () => ref<any>({ x: { y: 'a' }, seen: [] }),
        async (data, root, mode) => {
          expect(root.textContent).toBe('child: a')
          data.value.x = undefined
          await nextTick()
          expect(root.textContent).toBe('x is gone')
          data.value.x = { y: 'b' }
          await nextTick()
          seen[mode] = data.value.seen
        },
      )
      expect(seen.vdom).toEqual(['b'])
      expect(seen.vapor).toEqual(seen.vdom)
      expect(vapor.text).toBe('child: b')
      expect(vdom.text).toBe(vapor.text)
    })

    // a v-bind source hands over the reactive object itself; the commit must
    // snapshot its top level so the child stops depending on the container
    test('v-bind of a reactive object', async () => {
      const seen: Record<string, string[]> = {}
      const { vdom, vapor } = await renderParity(
        {
          Child,
          App: `<template>
            <components.Child v-if="'y' in data.bag" v-bind="data.bag" />
            <p v-else>x is gone</p>
          </template>`,
        },
        () => ref<any>({ bag: { y: 'a' }, seen: [] }),
        async (data, root, mode) => {
          expect(root.textContent).toBe('child: a')
          data.value.bag.y = 'b'
          await nextTick()
          expect(root.textContent).toBe('child: b')
          delete data.value.bag.y
          seen[mode] = data.value.seen
        },
      )
      expect(seen.vdom).toEqual(['b'])
      expect(seen.vapor).toEqual(seen.vdom)
      expect(vapor.text).toBe('x is gone')
      expect(vdom.text).toBe(vapor.text)
    })

    test('computed over a v-bind prop read before the sync watcher exists', async () => {
      const seen: Record<string, string[]> = {}
      const { vdom, vapor } = await renderParity(
        {
          Child: `<script setup>
            import { computed, watch } from 'vue'
            const data = _data
            const props = defineProps({ y: String })
            const y = computed(() => props.y)
            data.value.first = y.value
            watch(y, v => data.value.seen.push(v), { flush: 'sync' })
          </script><template><p>child: {{ y }}</p></template>`,
          App: `<template>
            <components.Child v-if="'y' in data.bag" v-bind="data.bag" />
            <p v-else>x is gone</p>
          </template>`,
        },
        () => ref<any>({ bag: { y: 'a' }, seen: [] }),
        (data, root, mode) => {
          expect(data.value.first).toBe('a')
          delete data.value.bag.y
          seen[mode] = data.value.seen
        },
      )
      expect(seen.vdom).toEqual([])
      expect(seen.vapor).toEqual(seen.vdom)
      expect(vapor.text).toBe('x is gone')
      expect(vdom.text).toBe(vapor.text)
    })

    // A first read triggered outside the component must see its delivered value.
    test('input first read by a sync watcher outside the component', async () => {
      const seen: Record<string, string[]> = {}
      await renderParity(
        {
          Child: `<script setup>
            import { useAttrs, watch } from 'vue'
            defineOptions({ inheritAttrs: false })
            const data = _data
            const attrs = useAttrs()
            watch(
              () => (data.value.enabled ? attrs.y : undefined),
              v => data.value.seen.push(v),
              { flush: 'sync' },
            )
          </script><template><span /></template>`,
          App: `<template><components.Child :y="data.x.y" /></template>`,
        },
        () =>
          ref<any>({
            x: { y: 'a' },
            enabled: false,
            seen: [],
          }),
        (data, root, mode) => {
          data.value.x.y = 'b'
          data.value.enabled = true
          seen[mode] = [...data.value.seen]
        },
      )
      expect(seen.vdom).toEqual(['a'])
      expect(seen.vapor).toEqual(seen.vdom)
    })

    test('object prop keeps its identity when a sync watcher is registered', async () => {
      const same: Record<string, boolean[]> = {}
      await renderParity(
        {
          Child: `<script setup>
            import { computed, watch } from 'vue'
            const data = _data
            const props = defineProps({ y: Object, z: Array })
            const y = computed(() => props.y)
            const z = computed(() => props.z)
            void y.value, z.value
            watch([y, z], () => {}, { flush: 'sync' })
            data.value.same = [y.value === props.y, z.value === props.z]
          </script><template><p>{{ y.value }}</p></template>`,
          App: `<template>
            <components.Child :y="{ value: data.x }" :z="[data.x]" />
          </template>`,
        },
        () => ref<any>({ x: 'a' }),
        (data, root, mode) => {
          same[mode] = data.value.same
        },
      )
      expect(same.vdom).toEqual([true, true])
      expect(same.vapor).toEqual(same.vdom)
    })

    test('sync watcher callbacks do not become prop source dependencies', async () => {
      await renderParity(
        {
          Child: `<script setup>
            import { ref, watch } from 'vue'
            const props = defineProps({ y: Array })
            const count = ref(0)
            watch(() => props.y, () => count.value++, { flush: 'sync' })
          </script><template><p>{{ props.y[0] }}:{{ count }}</p></template>`,
          App: `<template><components.Child :y="[data.x]" /></template>`,
        },
        () => ref({ x: 'a' }),
        async (data, root) => {
          expect(root.textContent).toBe('a:0')
          data.value.x = 'b'
          await nextTick()
          expect(root.textContent).toBe('b:1')
          data.value.x = 'c'
          await nextTick()
          expect(root.textContent).toBe('c:2')
        },
      )
    })

    // Without a guard the read is the parent's own bug. vdom reports it from
    // the parent render; vapor must report it the same way instead of
    // throwing it at whoever assigned the ref.
    test('unguarded source reports through the app error handler', async () => {
      for (const vapor of [false, true]) {
        const data = ref<any>({ x: { y: 'a' }, seen: [] })
        const components: Record<string, any> = {}
        components.Child = compile(Child, data, components, { vapor })
        const App = compile(
          `<script setup>const data = _data; const components = _components;</script>
          <template><components.Child :y="data.x.y" /></template>`,
          data,
          components,
          { vapor },
        )
        const root = document.createElement('div')
        const app = vapor ? createVaporApp(App) : createApp(App)
        const handler = (app.config.errorHandler = vi.fn())
        app.use(vaporInteropPlugin).mount(root)
        expect(root.textContent).toBe('child: a')

        expect(() => (data.value.x = undefined)).not.toThrow()
        await nextTick()
        expect(handler).toHaveBeenCalledTimes(1)
        expect(handler.mock.calls[0][0]).toBeInstanceOf(TypeError)
        expect(data.value.seen).toEqual([])
        app.unmount()
      }
    })
  })

  test('keeps the public props identity and updates only affected key consumers', async () => {
    const data = ref({ count: 0, stable: 42 })
    let props: any
    let readProps!: () => unknown
    const countReads: unknown[] = []
    const stableReads: unknown[] = []
    let setups = 0
    const Child = defineVaporComponent({
      props: ['count', 'stable'],
      setup(received) {
        setups++
        props = received
        readProps = () => received
        watchSyncEffect(() => countReads.push(received.count))
        watchSyncEffect(() => stableReads.push(received.stable))
        return []
      },
    })
    const { app } = define(
      compile(
        `<template><components.Child :count="data.count" :stable="data.stable" /></template>`,
        data,
        { Child },
      ),
    ).render()
    const original = props

    data.value.count = 1
    expect(props.count).toBe(0)
    await nextTick()

    app.unmount()
    expect(setups).toBe(1)
    expect(readProps()).toBe(original)
    expect(props.count).toBe(1)
    expect(countReads).toEqual([0, 1])
    expect(stableReads).toEqual([42])
  })

  test('retains an unread intermediate delivery after its source becomes invalid', async () => {
    let exposed: any
    const data = ref<any>({
      x: { y: 'a' },
      capture: (instance: any) => {
        if (instance) exposed = instance
      },
    })
    const Child = defineVaporComponent({
      props: ['value'],
      setup(props, { expose }) {
        expose({ read: () => props.value })
        return []
      },
    })
    const { app } = define(
      compile(
        `<template><components.Child v-if="data.x !== undefined" :value="data.x.y" :ref="data.capture" /></template>`,
        data,
        { Child },
      ),
    ).render()
    const read = exposed.read
    // No application consumer has read the value, including its initial value.
    // This test is also run with DEV disabled to exclude validation reads.
    data.value.x = { y: 'b' }
    await nextTick()
    data.value.x = undefined

    expect(read()).toBe('b')
    await nextTick()
    expect(read()).toBe('b')
    app.unmount()
  })

  test('updates dynamic v-bind keys and attrs without invoking function values', async () => {
    const first = vi.fn()
    const second = vi.fn()
    const data = ref<any>({ bag: { known: 'a', legacy: 'old', fn: first } })
    let props: any
    let attrs: any
    const Child = defineVaporComponent({
      inheritAttrs: false,
      props: ['known', 'fn'],
      setup(received, context) {
        props = received
        attrs = context.attrs
        return []
      },
    })
    const { app } = define(
      compile(
        `<template><components.Child v-bind="data.bag" /></template>`,
        data,
        { Child },
      ),
    ).render()
    expect(props.fn).toBe(first)
    expect({ ...attrs }).toEqual({ legacy: 'old' })

    delete data.value.bag.legacy
    data.value.bag.next = 'new'
    data.value.bag.known = 'b'
    data.value.bag.fn = second
    await nextTick()

    expect(props.known).toBe('b')
    expect(props.fn).toBe(second)
    expect({ ...attrs }).toEqual({ next: 'new' })
    expect(first).not.toHaveBeenCalled()
    expect(second).not.toHaveBeenCalled()
    app.unmount()
  })

  test('uses Object.is equality for delivered NaN and signed zero values', async () => {
    const data = shallowRef({ value: NaN })
    const seen: unknown[] = []
    const Child = defineVaporComponent({
      props: ['value'],
      setup(props) {
        watchSyncEffect(() => seen.push(props.value))
        return []
      },
    })
    const { app } = define(
      compile(
        `<template><components.Child :value="data.value" /></template>`,
        data,
        { Child },
      ),
    ).render()

    // Replacing the container reruns input collection even when the prop is equal.
    data.value = { value: NaN }
    await nextTick()
    expect(seen).toEqual([NaN])

    data.value = { value: 0 }
    await nextTick()
    data.value = { value: -0 }
    await nextTick()
    data.value = { value: -0 }
    await nextTick()
    data.value = { value: 0 }
    await nextTick()

    expect(seen).toEqual([NaN, 0, -0, 0])
    app.unmount()
  })

  test('preserves ref prop identity without unwrapping or tracking its inner value', async () => {
    const first = ref('first')
    const second = ref('second')
    const data = shallowRef({ value: first })
    const seen: unknown[] = []
    let props: any
    const Child = defineVaporComponent({
      props: ['value'],
      setup(received) {
        props = received
        watchSyncEffect(() => seen.push(received.value))
        return []
      },
    })
    const { app } = define(
      compile(
        `<template><components.Child :value="data.value" /></template>`,
        data,
        { Child },
      ),
    ).render()
    expect(props.value).toBe(first)

    first.value = 'changed'
    await nextTick()
    expect(props.value).toBe(first)
    expect(props.value.value).toBe('changed')
    expect(seen).toEqual([first])

    data.value = { value: second }
    expect(props.value).toBe(first)
    await nextTick()
    expect(props.value).toBe(second)
    expect(seen).toEqual([first, second])
    app.unmount()
  })

  test('resolves Boolean and default props when dynamic inputs change', async () => {
    await renderParity(
      {
        Child: `<script setup>
          const props = defineProps({
            enabled: Boolean,
            label: { type: String, default: 'fallback' }
          })
        </script><template><span>{{ props.enabled }}:{{ props.label }}</span></template>`,
        App: `<template><components.Child v-bind="data.bag" /></template>`,
      },
      () => ref<any>({ bag: {} }),
      async (data, root) => {
        expect(root.textContent).toBe('false:fallback')
        data.value.bag = { enabled: '', label: undefined }
        await nextTick()
        expect(root.textContent).toBe('true:fallback')
        data.value.bag = { enabled: false, label: 'named' }
        await nextTick()
        expect(root.textContent).toBe('false:named')
        data.value.bag = {}
        await nextTick()
        expect(root.textContent).toBe('false:fallback')
      },
    )
  })

  test('updates ordinary props before running default factories', async () => {
    await renderParity(
      {
        Child: `<script setup>
          const props = defineProps({
            first: { default: props => {
              _data.value.reads.push(['first', props.normal, props.second])
              return 'first-default'
            } },
            normal: String,
            second: { default: props => {
              _data.value.reads.push(['second', props.normal, props.first])
              return 'second-default'
            } }
          })
        </script><template><span>{{ props.first }}:{{ props.normal }}:{{ props.second }}</span></template>`,
        App: `<template><components.Child v-bind="data.bag" /></template>`,
      },
      () =>
        ref<any>({
          bag: { first: 'first-old', normal: 'old', second: 'second-old' },
          reads: [],
        }),
      async (data, root) => {
        expect(data.value.reads).toEqual([])
        data.value.bag = { normal: 'new', first: undefined, second: undefined }
        await nextTick()
        expect(data.value.reads).toEqual([
          ['first', 'new', 'second-old'],
          ['second', 'new', 'first-default'],
        ])
        expect(root.textContent).toBe('first-default:new:second-default')
      },
    )
  })

  test.each(['getter', 'default factory'])(
    'stops collecting inputs after an initial %s failure',
    async failureStage => {
      const trigger = ref(0)
      const failure = new Error(`initial ${failureStage} failure`)
      const errors: unknown[] = []
      const setup = vi.fn(() => [])
      const read = vi.fn(() => {
        void trigger.value
        if (failureStage === 'getter') throw failure
        return undefined
      })
      const defaultValue = vi.fn(() => {
        throw failure
      })
      const Child = defineVaporComponent({
        props: {
          value:
            failureStage === 'default factory' ? { default: defaultValue } : {},
        },
        setup,
      })
      const { create, mount } = define({
        render: () => [],
        setup: () => createComponent(Child, () => ({ value: read() })),
      })
      const { app } = create()
      app.config.errorHandler = error => errors.push(error)
      mount()
      expect(errors).toEqual([failure])
      expect(setup).not.toHaveBeenCalled()
      expect(read).toHaveBeenCalledTimes(1)
      app.unmount()
      trigger.value++
      await nextTick()
      expect(read).toHaveBeenCalledTimes(1)
      expect(errors).toEqual([failure])
      expect(defaultValue).toHaveBeenCalledTimes(
        failureStage === 'default factory' ? 1 : 0,
      )
    },
  )

  describe('input evaluation', () => {
    // the inputs of a child are evaluated together, so a literal is a new
    // value whenever one of them changes
    test('a literal input is a new value when another one changes', async () => {
      const changed: Record<string, number> = {}
      await renderParity(
        {
          Child: `<script setup>
            import { watch } from 'vue'
            const data = _data
            const props = defineProps({ count: Number, items: Array })
            watch(() => props.items, () => data.value.counter.changed++)
          </script><template><i>{{ count }}</i></template>`,
          App: `<template>
            <components.Child :count="data.count" :items="[data.stable]" />
          </template>`,
        },
        () =>
          ref<any>({ count: 0, stable: 's', counter: markRaw({ changed: 0 }) }),
        async (data, root, mode) => {
          data.value.count++
          await nextTick()
          expect(root.textContent).toBe('1')
          changed[mode] = data.value.counter.changed
        },
      )
      expect(changed.vdom).toBe(1)
      expect(changed.vapor).toBe(changed.vdom)
    })

    test('the inputs of a child are evaluated together', async () => {
      const calls: Record<string, number[]> = {}
      await renderParity(
        {
          Child: `<script setup>
            defineProps({ heavy: Number, flag: Number })
          </script><template><i>{{ flag }}</i></template>`,
          App: `<script setup>
            const data = _data
            const components = _components
            const heavy = () => (data.value.counter.calls++, data.value.own)
          </script><template>
            <components.Child :heavy="heavy()" :flag="data.flag" />
          </template>`,
        },
        () => ref<any>({ flag: 0, own: 0, counter: markRaw({ calls: 0 }) }),
        async (data, root, mode) => {
          const seen = [data.value.counter.calls]
          data.value.flag++
          await nextTick()
          data.value.flag++
          await nextTick()
          seen.push(data.value.counter.calls)
          data.value.own++
          await nextTick()
          seen.push(data.value.counter.calls)
          calls[mode] = seen
        },
      )
      expect(calls.vdom).toEqual([1, 3, 4])
      expect(calls.vapor).toEqual(calls.vdom)
    })

    // normalizing a style allocates; an untouched source must not look new.
    // vdom notifies attrs as a whole, so its watcher runs again
    test.each([
      ['alone', ''],
      ['next to a v-bind source', 'v-bind="data.bag"'],
    ])(
      'a style input %s keeps its value while another one changes',
      async (_, bind) => {
        const runs: Record<string, number> = {}
        await renderParity(
          {
            Child: `<script setup>
            import { useAttrs, watchEffect } from 'vue'
            defineOptions({ inheritAttrs: false })
            const data = _data
            defineProps({ n: Number })
            const attrs = useAttrs()
            watchEffect(() => {
              void attrs.style
              data.value.counter.runs++
            })
          </script><template><i>{{ n }}</i></template>`,
            App: `<template>
            <components.Child ${bind} :style="{ color: data.c }" :n="data.n" />
          </template>`,
          },
          () =>
            ref<any>({
              c: 'red',
              n: 0,
              bag: {},
              counter: markRaw({ runs: 0 }),
            }),
          async (data, root, mode) => {
            data.value.n++
            await nextTick()
            expect(root.textContent).toBe('1')
            runs[mode] = data.value.counter.runs
          },
        )
        expect(runs.vdom).toBe(2)
        expect(runs.vapor).toBe(1)
      },
    )

    test('each kind of input follows its own source', async () => {
      const steps: Record<string, string[]> = {}
      await renderParity(
        {
          Child: `<script setup>
            import { useAttrs } from 'vue'
            defineOptions({ inheritAttrs: false })
            const data = _data
            defineProps({
              flag: Boolean,
              size: { type: String, default: 'm' },
              fooBar: Number,
            })
            const emit = defineEmits(['ping'])
            const attrs = useAttrs()
            data.value.ping = () => emit('ping')
          </script><template>
            <i>{{ flag }}|{{ size }}|{{ fooBar }}|{{ attrs.title }}|{{ attrs.class }}</i>
          </template>`,
          App: `<template>
            <components.Child
              :flag="data.flag"
              :size="data.size"
              :foo-bar="data.n"
              :title="data.title"
              :class="{ on: data.on }"
              :onPing="data.handler"
            />
          </template>`,
        },
        () =>
          ref<any>({
            flag: false,
            size: 's',
            n: 0,
            title: 't',
            on: false,
            pings: [],
            handler: markRaw(function first(this: any) {}),
          }),
        async (data, root, mode) => {
          const seen = [root.textContent!.trim()]
          const step = async (change: () => void) => {
            change()
            await nextTick()
            seen.push(root.textContent!.trim())
          }
          await step(() => (data.value.flag = ''))
          await step(() => (data.value.size = undefined))
          await step(() => (data.value.size = 'l'))
          await step(() => data.value.n++)
          await step(() => (data.value.title = 'x'))
          await step(() => (data.value.on = true))
          await step(() => {
            data.value.handler = markRaw(() => data.value.pings.push('second'))
          })
          data.value.ping()
          seen.push(data.value.pings.join())
          steps[mode] = seen
        },
      )
      expect(steps.vdom).toEqual([
        'false|s|0|t|',
        'true|s|0|t|',
        'true|m|0|t|',
        'true|l|0|t|',
        'true|l|1|t|',
        'true|l|1|x|',
        'true|l|1|x|on',
        'true|l|1|x|on',
        'second',
      ])
      expect(steps.vapor).toEqual(steps.vdom)
    })

    // a delivery that throws half-way is redone in full on the next run.
    // vdom resolves a default before the sibling props it reads, so the
    // factory cannot fail there
    test('a failed delivery is retried in full', async () => {
      const data = ref<any>({
        model: 'x',
        options: [{ value: 'a' }],
        disabled: false,
      })
      const Child = compile(
        `<script setup>
          defineProps({
            modelValue: { type: String, default: p => p.options[0].value },
            options: Array,
            disabled: Boolean,
          })
        </script><template><i>{{ modelValue }}|{{ disabled }}</i></template>`,
        data,
      )
      const App = compile(
        `<template>
          <components.Child
            :modelValue="data.model"
            :options="data.options"
            :disabled="data.disabled"
          />
        </template>`,
        data,
        { Child },
      )
      const errors: unknown[] = []
      const root = document.createElement('div')
      const app = createVaporApp(App)
      app.config.errorHandler = e => errors.push(e)
      app.mount(root)
      expect(root.textContent).toBe('x|false')
      data.value.model = undefined
      data.value.options = []
      data.value.disabled = true
      await nextTick()
      expect(errors.length).toBe(1)
      data.value.options = [{ value: 'b' }]
      await nextTick()
      expect(root.textContent).toBe('b|true')
      app.unmount()
    })

    // a sync watcher sees a delivery as a whole, whichever prop is written
    // first. vdom writes key by key, so the guarded-first order throws there
    test.each([
      ['the guard first', `:show="data.show" :item="data.item"`],
      ['the guarded one first', `:item="data.item" :show="data.show"`],
    ])('a delivery is atomic for a sync watcher, %s', async (_, attrs) => {
      const data = ref<any>({ show: true, item: { name: 'a' }, seen: [] })
      const Child = compile(
        `<script setup>
          import { watchSyncEffect } from 'vue'
          const data = _data
          const props = defineProps({ show: Boolean, item: Object })
          watchSyncEffect(() => {
            if (props.show) data.value.seen.push(props.item.name)
          })
        </script><template><i>{{ show }}</i></template>`,
        data,
      )
      const App = compile(
        `<template><components.Child ${attrs} /></template>`,
        data,
        { Child },
      )
      const root = document.createElement('div')
      const app = createVaporApp(App)
      app.mount(root)
      expect(data.value.seen).toEqual(['a'])
      data.value.show = false
      data.value.item = null
      await nextTick()
      expect(data.value.seen).toEqual(['a'])
      data.value.item = { name: 'b' }
      data.value.show = true
      await nextTick()
      expect(data.value.seen).toEqual(['a', 'b'])
      app.unmount()
    })

    // reading `attrs.toString` goes through the proxy: such a key must not
    // resolve to an inherited member of the dep table
    test('an inherited key is not a dep', () => {
      const data = ref<any>({ n: 0 })
      const Child = compile(
        `<script setup>
          import { useAttrs, watchEffect } from 'vue'
          defineOptions({ inheritAttrs: false })
          const attrs = useAttrs()
          watchEffect(() => {
            attrs.toString
            attrs.constructor
          })
        </script><template><i /></template>`,
        data,
      )
      const { app } = define(
        compile(
          `<template><components.Child :title="data.n" /></template>`,
          data,
          { Child },
        ),
      ).render()
      expect(Object.prototype.toString).not.toHaveProperty('subs')
      expect(Object).not.toHaveProperty('subs')
      app.unmount()
    })

    // the host's update job unmounts the child before its inputs can run
    test('inputs run after the vdom host that guards them', async () => {
      const data = ref<any>({ user: { name: 'n' } })
      const components: Record<string, any> = {}
      components.Modal = compile(
        `<script setup>
          defineProps({ show: Boolean })
        </script><template><div><slot v-if="show" /></div></template>`,
        data,
        components,
        { vapor: false },
      )
      components.Child = compile(
        `<script setup>
          defineProps({ name: String })
        </script><template><i>{{ name }}</i></template>`,
        data,
        components,
      )
      const App = compile(
        `<template>
          <components.Modal :show="data.user !== null">
            <components.Child :name="data.user.name" />
          </components.Modal>
        </template>`,
        data,
        components,
      )
      const root = document.createElement('div')
      const app = createVaporApp(App)
      app.use(vaporInteropPlugin).mount(root)
      expect(root.textContent).toBe('n')
      data.value.user = null
      await nextTick()
      expect(root.textContent).toBe('')
      app.unmount()
    })

    // observed on the instance: inputs that can never change are not tracked
    test('inputs that cannot change are static', () => {
      const instances: Record<string, any> = {}
      const data = ref<any>({ c: 1 })
      const Child = (name: string) =>
        compile(
          `<script setup>
            const data = _data
            defineProps({ a: String, b: Number, c: Number, opts: Object })
            defineEmits(['ping'])
            data.value.capture('${name}')
          </script><template><i /></template>`,
          data,
        )
      data.value.capture = (name: string) => (instances[name] = currentInstance)
      const { app } = define(
        compile(
          `<script setup>
            const data = _data
            const components = _components
            const OPTS = { x: 1 }
            const onPing = () => {}
          </script><template>
            <components.None />
            <components.Static a="x" :b="1" />
            <components.Constant :opts="OPTS" @ping="onPing" />
            <components.Live a="x" :c="data.c" />
          </template>`,
          data,
          {
            None: Child('none'),
            Static: Child('static'),
            Constant: Child('constant'),
            Live: Child('live'),
          },
        ),
      ).render()
      expect(!!(instances.none.vf & VaporInstanceFlags.HAS_DYNAMIC_PROPS)).toBe(
        false,
      )
      expect(
        !!(instances.static.vf & VaporInstanceFlags.HAS_DYNAMIC_PROPS),
      ).toBe(false)
      expect(
        !!(instances.constant.vf & VaporInstanceFlags.HAS_DYNAMIC_PROPS),
      ).toBe(false)
      expect(!!(instances.live.vf & VaporInstanceFlags.HAS_DYNAMIC_PROPS)).toBe(
        true,
      )
      expect(instances.constant.props.opts).toEqual({ x: 1 })
      app.unmount()
    })
  })

  test('empty fallthrough attrs are not merged into the root props', async () => {
    const child = `<script setup>
      defineProps(['style'])
    </script><template><i>{{ typeof $props.style }}</i></template>`
    const VdomChild = defineComponent({
      props: ['style'],
      setup: props => () => h('i', typeof props.style),
    })
    const wrapper = (child: string, bind = '') => `<script setup>
      const data = _data
      const components = _components
      defineEmits(['ready'])
    </script><template><components.${child} :style="data.style" ${bind} /></template>`
    const { vdom, vapor } = await renderParity(
      {
        Child: child,
        A: wrapper('Child'),
        B: wrapper('VdomChild'),
        // an explicit v-bind still merges, like mergeProps
        C: wrapper('Child', 'v-bind="data.rest"'),
        App: `<template>
          <components.A @ready="() => {}" />
          <components.B @ready="() => {}" />
          <components.C @ready="() => {}" />
        </template>`,
      },
      () => ref({ style: undefined, rest: {} }),
      () => {},
      { VdomChild },
    )
    expect(vdom.after).toBe('<i>undefined</i><i>undefined</i><i>object</i>')
    expect(vapor.after).toBe(vdom.after)
  })

  test.each([
    ['', 'defineProps({ ...baseProps, other: String })'],
    ['', 'defineProps(baseProps)'],
    ['export default { props: baseProps }', ''],
  ])('props the compiler cannot see: %s%s', async (script, setup) => {
    const { vdom, vapor } = await renderParity(
      {
        Child: `<script>
            const baseProps = { label: String, other: String }
            ${script}
          </script>
          <script setup>const sep = '-'; ${setup}</script>
          <template><i :title="label">{{ label }}{{ sep }}{{ other }}</i></template>`,
        App: `<template><components.Child :label="data.label" other="b" /></template>`,
      },
      () => ref({ label: 'a' }),
      data => {
        data.value.label = 'c'
      },
    )
    expect(vapor).toEqual(vdom)
    expect(vapor.after).toBe('<i title="c">c-b</i>')
  })

  test('props the compiler cannot see in a dev build', async () => {
    const data = ref({ label: 'a' })
    const Child = compile(
      `<script>const baseProps = { label: String }</script>
      <script setup>defineProps(baseProps)</script>
      <template><i>{{ label }}{{ missing }}</i></template>`,
      data,
      {},
      { inlineTemplate: false },
    )
    const App = compile(
      `<template><components.Child :label="data.label" /></template>`,
      data,
      { Child },
    )
    const { host } = define(App).render()
    expect(host.innerHTML).toBe('<i>a</i>')
    expect(
      'Property "missing" was accessed during render but is not defined on instance.',
    ).toHaveBeenWarned()

    data.value.label = 'c'
    await nextTick()
    expect(host.innerHTML).toBe('<i>c</i>')
  })

  test.each([
    [
      'a destructured prop',
      'Theme',
      `const { Theme } = defineProps(['Theme'])`,
    ],
    [
      'a computed',
      'ui',
      `import { computed } from 'vue'
      const props = defineProps(['ui'])
      const Theme = computed(() => props.ui)`,
    ],
    [
      'a ref returned by a composable',
      'ui',
      `import { computed } from 'vue'
      const props = defineProps(['ui'])
      const useTheme = () => computed(() => props.ui)
      const Theme = useTheme()`,
    ],
  ])('namespaced component tag rooted in %s', async (_, prop, setup) => {
    const { vdom, vapor } = await renderParity(
      {
        Layout: `<template><i>{{ data.msg }}</i></template>`,
        Child: `<script setup>${setup}</script>
          <template><Theme.Layout /></template>`,
        App: `<template><components.Child :${prop}="components" /></template>`,
      },
      () => ref({ msg: 'a' }),
      data => {
        data.value.msg = 'b'
      },
    )
    expect(vapor).toEqual(vdom)
    expect(vapor.after).toBe('<i>b</i>')
  })
})

describe('component: fallthrough props parity', () => {
  const child = `<script setup>
    defineOptions({ inheritAttrs: false })
    const props = defineProps(['style'])
  </script><template><i>{{ typeof props.style }}:{{ JSON.stringify(props.style) }}</i></template>`

  test.each([
    ['Child', ''],
    ['VdomChild', ''],
    ['VaporChild', ''],
    ['Child', 'v-bind="data.rest"'],
    ['VdomChild', 'v-bind="data.rest"'],
    ['VaporChild', 'v-bind="data.rest"'],
  ])(
    'style values and changing fallthrough attrs: %s %s',
    async (target, bind) => {
      const VdomChild = defineComponent({
        inheritAttrs: false,
        props: ['style'],
        setup: props => () =>
          h(
            'i',
            typeof props.style + ':' + (JSON.stringify(props.style) || ''),
          ),
      })
      const snapshots = { vdom: [] as string[], vapor: [] as string[] }
      await renderParity(
        {
          Child: child,
          Wrapper: `<script setup>
          const data = _data
          const components = _components
          defineEmits(['ready'])
        </script><template><components.${target} :style="data.style" ${bind} /></template>`,
          App: '<template><components.Wrapper v-bind="data.attrs" @ready="() => {}" /></template>',
        },
        () => ref({ style: undefined as any, attrs: {} as any, rest: {} }),
        async (data, root, mode) => {
          for (const style of [
            undefined,
            'color: red',
            { color: 'red' },
            [{ color: 'red' }, { background: 'blue' }],
          ]) {
            for (const attrs of [
              {},
              { id: 'inherited' },
              {},
              { style: 'background: blue' },
              {},
            ]) {
              data.value.style = style
              data.value.attrs = attrs
              await nextTick()
              snapshots[mode].push(root.textContent!)
            }
          }
        },
        { VdomChild, VaporChild: compile(child, ref({})) },
      )
      expect(snapshots.vapor).toEqual(snapshots.vdom)
    },
  )

  test.each(['', 'v-bind="data.rest"'])(
    'filtered model listener preserves VDOM merging semantics: %s',
    async bind => {
      const { vdom, vapor } = await renderParity(
        {
          Child: child,
          Wrapper: `<script setup>
            const data = _data
            const components = _components
            defineProps(['modelValue'])
          </script><template><components.Child :style="undefined" ${bind} /></template>`,
          App: '<template><components.Wrapper v-model="data.value" /></template>',
        },
        () => ref({ value: 'x', rest: {} }),
        () => {},
      )
      expect(vdom.text).toBe('object:{}')
      expect(vapor.text).toBe(vdom.text)
    },
  )
})

test('props object supports hasOwnProperty like vdom', async () => {
  const { vdom, vapor } = await renderParity(
    {
      Comp: `<script setup>
        const props = defineProps(['foo', 'bar', 'constructor'])
      </script>
      <template><p>{{ props.hasOwnProperty('foo') }}-{{ props.hasOwnProperty('bar') }}-{{ props.hasOwnProperty('baz') }}-{{ props.hasOwnProperty('constructor') }}-{{ props.constructor === undefined }}</p></template>`,
      App: `<template><components.Comp foo="1" baz="2" :constructor="undefined" /></template>`,
    },
    () => ref(null),
    () => {},
  )
  expect(vdom.text).toBe('true-true-false-true-true')
  expect(vapor.after).toBe(vdom.after)
})

test('a component v-model listener is the same function on every delivery', async () => {
  const { vdom, vapor } = await renderParity(
    {
      Child: `<script setup>
        import { ref, watch } from 'vue'
        const props = defineProps({
          modelValue: String,
          'onUpdate:modelValue': Function,
          label: String,
        })
        const changes = ref(0)
        watch(
          () => props['onUpdate:modelValue'],
          () => changes.value++,
          { flush: 'sync' },
        )
      </script>
      <template>
        <span>{{ modelValue }}|{{ label }}|{{ changes }}</span>
      </template>`,
      App: `<template>
        <components.Child v-model="data.text" :label="data.label" />
      </template>`,
    },
    () => ref({ text: 'a', label: 'l' }),
    async data => {
      data.value.text = 'b'
      await nextTick()
      data.value.label = 'm'
      await nextTick()
    },
  )
  expect(vdom.text).toBe('b|m|0')
  expect(vapor.text).toBe(vdom.text)
})

// The props proxy does not wrap the instance.
test('props have the prototype of a plain object, like vdom', async () => {
  const { vdom, vapor } = await renderParity(
    {
      Comp: `
        <script setup>
          const props = defineProps({ msg: String })
          const plain = Object.getPrototypeOf(props) === Object.prototype
        </script>
        <template>
          <p>{{ msg }} {{ plain }}</p>
        </template>
      `,
      App: `
        <template>
          <components.Comp msg="m" />
        </template>
      `,
    },
    () => ref(null),
    () => {},
  )
  expect(vdom.text).toBe('m true')
  expect(vapor.text).toBe(vdom.text)
})

test.each([0, false, ''])(
  'preserves falsy values for props starting with on (%j)',
  async value => {
    const { vdom, vapor } = await renderParity(
      {
        Child: `<script setup>defineProps(['onTime', 'onValue'])</script>
          <template><span>{{ JSON.stringify([onTime, onValue]) }}</span></template>`,
        App: `<template><components.Child v-model:onTime="data.time" :onValue="data.time" /></template>`,
      },
      () => ref({ time: 1 }),
      data => {
        data.value.time = value
      },
    )
    expect(vdom.text).toBe(JSON.stringify([value, value]))
    expect(vapor.text).toBe(vdom.text)
  },
)

test('a reactive listener preserves the type of an unrelated style prop', async () => {
  const { vdom, vapor } = await renderParity(
    {
      Child: `<script setup>defineProps(['style'])</script>
        <template><span>{{ typeof $props.style }}</span></template>`,
      Wrapper: `<template><components.Child :style="data.style" @click="data.click" /></template>`,
      App: `<template>
        <components.Wrapper />
        <components.Wrapper v-bind="data.attrs" />
        <components.Child :style="data.style" @click="data.click" v-bind="data.attrs" />
      </template>`,
    },
    () => ref({ style: undefined, click: () => {}, attrs: {} }),
    data => {
      data.value.style = 'color: red'
    },
  )
  expect(vdom.after).toBe(
    '<span>string</span><span>string</span><span>object</span>',
  )
  expect(vapor.after).toBe(vdom.after)
})

test('removing multiple dynamic attrs and a non-cast prop updates props and attrs reactively', async () => {
  const before: Record<string, string> = {}
  const { vdom, vapor } = await renderParity(
    {
      Child: `<script setup>
        import { useAttrs } from 'vue'
        defineProps({ msg: String, count: Number })
        const attrs = useAttrs()
      </script>
      <template>
        <span>{{ String(msg) }}|{{ String(count) }}|{{ Object.keys(attrs).join(',') }}</span>
      </template>`,
      App: `<template><components.Child v-bind="data.passed" /></template>`,
    },
    () => ref({ passed: { msg: 'hi', a: '1', b: '2' } as Record<string, any> }),
    (data, root, mode) => {
      before[mode] = root.innerHTML
      data.value.passed = {}
    },
  )
  expect(before.vdom).toBe('<span a="1" b="2">hi|undefined|a,b</span>')
  expect(before.vapor).toBe(before.vdom)
  expect(vdom.after).toBe('<span>undefined|undefined|</span>')
  expect(vapor.after).toBe(vdom.after)
})

test('absent prototype-named prop reads as undefined inside default factory', () => {
  const Child = compile(
    `<script setup vapor>
      const props = defineProps({
        constructor: String,
        derived: {
          default(rawProps) {
            return typeof rawProps.constructor
          },
        },
      })
    </script>
    <template><span>{{ props.derived }}</span></template>`,
    ref({}),
  )
  const App = compile(`<template><components.Child /></template>`, ref({}), {
    Child,
  })
  const { host, app } = define(App).render()
  expect(host.textContent).toBe('undefined')
  app.unmount()
})

test('switching dynamic attr keys does not retain stale propsDeps entries', async () => {
  const data = ref({ name: 'k0' })
  const Child = compile(
    `<script setup vapor>
      import { useAttrs } from 'vue'
      const props = defineProps(['name'])
      const attrs = useAttrs()
    </script>
    <template><span>{{ attrs[props.name] }}</span></template>`,
    data,
  )
  const App = compile(
    `<template>
      <components.Child :name="data.name" v-bind="{ [data.name]: data.name }" />
    </template>`,
    data,
    { Child },
  )
  const { host, app, instance } = define(App).render()
  expect(host.textContent).toBe('k0')
  const deps = (instance!.block as VaporComponentInstance).propsDeps!
  expect(deps).toBeInstanceOf(Map)
  const mapDeps = deps as Map<string | symbol, unknown>

  // The first attr change activates the deferred fallthrough effect and adds
  // its ATTRS dep; subsequent key switches must not retain stale entries.
  data.value.name = 'k1'
  await nextTick()
  expect(host.textContent).toBe('k1')
  const activeSize = mapDeps.size

  for (let i = 2; i <= 20; i++) {
    data.value.name = `k${i}`
    await nextTick()
  }
  expect(host.textContent).toBe('k20')
  expect(mapDeps.size).toBe(activeSize)
  expect(mapDeps.has('k0')).toBe(false)
  expect(mapDeps.has('k20')).toBe(true)
  app.unmount()
})

test('keeps earlier bindings when a later prop or fallthrough attr changes', async () => {
  const data = ref({ id: 'item', count: 0, title: 'first' })
  const Child = compile(
    `<script setup vapor>
      defineProps({ id: String, count: Number })
    </script>
    <template><i>{{ id }}:{{ count }}</i></template>`,
    data,
  )
  const App = compile(
    `<template>
      <components.Child :id="data.id" :count="data.count" :title="data.title" />
    </template>`,
    data,
    { Child },
  )
  const { host, app } = define(App).render()
  expect(host.innerHTML).toBe('<i title="first">item:0</i>')
  data.value.title = 'next'
  await nextTick()
  expect(host.innerHTML).toBe('<i title="next">item:0</i>')
  data.value.count++
  await nextTick()
  expect(host.innerHTML).toBe('<i title="next">item:1</i>')
  app.unmount()
})

test('a default factory sees updated fixed props and earlier Boolean casts', async () => {
  await renderParity(
    {
      Child: `<script setup>
        defineProps({
          count: Number,
          isReady: Boolean,
          label: { default: props => [props.count, props.isReady, props.size].join('/') },
          size: { default: 'm' }
        })
      </script><template><i>{{ label }}|{{ isReady }}|{{ count }}|{{ size }}</i></template>`,
      App: `<template>
        <components.Child :count="data.count" :is-ready="data.ready" :label="data.label" />
      </template>`,
    },
    () => ref<any>({ count: 0, ready: false, label: 'first' }),
    async (data, root) => {
      expect(root.textContent).toBe('first|false|0|m')
      data.value.count++
      data.value.ready = ''
      data.value.label = undefined
      await nextTick()
      expect(root.textContent).toBe('1/true/m|true|1|m')
      data.value.count++
      data.value.ready = false
      await nextTick()
      expect(root.textContent).toBe('1/true/m|false|2|m')
    },
  )
})

test('static default prop updates cleanly to undefined and back on fixed bindings', async () => {
  await renderParity(
    {
      Child: `<script setup>
        defineProps({
          count: { type: Number, default: 10 },
          label: String,
        })
      </script><template><i>{{ count }}:{{ label }}</i></template>`,
      App: `<template>
        <components.Child :count="data.count" :label="data.label" />
      </template>`,
    },
    () => ref<any>({ count: 1, label: 'a' }),
    async (data, root) => {
      expect(root.textContent).toBe('1:a')
      data.value.count = undefined
      await nextTick()
      expect(root.textContent).toBe('10:a')
      data.value.count = 2
      data.value.label = 'b'
      await nextTick()
      expect(root.textContent).toBe('2:b')
    },
  )
})

test('a camelCase declaration overrides a shared kebab-case prop default', async () => {
  const { vdom, vapor } = await renderParity(
    {
      Child: `<script>
        const sharedProps = { 'page-size': { type: Number, default: 10 } }
      </script><script setup>
        const props = defineProps({ ...sharedProps, pageSize: Number })
      </script><template><i>{{ props.pageSize }}</i></template>`,
      App: `<template><components.Child :page-size="data.size" /></template>`,
    },
    () => ref({ size: 20 }),
    () => {},
  )
  expect([vdom.text, vapor.text]).toEqual(['20', '20'])
})

test('does not synchronously evaluate computed props on notify before v-if unmounts child', async () => {
  const evals: number[] = []
  const Child = compile(
    `<script setup vapor>
      defineProps({ id: Number })
    </script><template><span>{{ id }}</span></template>`,
    ref({}),
  )
  const data = ref<{ item: { id: number } | null; evals: number[] }>({
    item: { id: 42 },
    evals,
  })
  const App = compile(
    `<script setup vapor>
      import { computed } from 'vue'
      const data = _data
      const Child = _components.Child
      const id = computed(() => {
        const v = data.value.item.id
        data.value.evals.push(v)
        return v
      })
    </script>
    <template><Child v-if="data.item" :id="id" /></template>`,
    data,
    { Child },
  )
  const { host, app } = define(App).render()
  expect(host.textContent).toBe('42')
  expect(evals).toEqual([42])

  data.value.item = null
  await nextTick()
  expect(host.textContent).toBe('')
  expect(evals).toEqual([42])
  app.unmount()
})

test('restores slot author renderContext for useId() on async prop updates', async () => {
  const { vdom, vapor } = await renderParity(
    {
      Host: `<script setup>
        import { onServerPrefetch } from 'vue'
        onServerPrefetch(() => {})
      </script><template><slot /></template>`,
      Child: `<script setup>
        defineProps({ id: String })
      </script><template><span>{{ id }}</span></template>`,
      App: `<script setup>
        import { useId } from 'vue'
        const data = _data
        const Host = _components.Host
        const Child = _components.Child
      </script>
      <template>
        <Host>
          <Child :id="data.show ? useId() : 'idle'" />
        </Host>
      </template>`,
    },
    () => ref({ show: false }),
    async (data, root) => {
      expect(root.textContent).toBe('idle')
      data.value.show = true
      await nextTick()
    },
  )
  expect(vdom.text).toBe('v-0')
  expect(vapor.text).toBe(vdom.text)
})

test('reading changing absent attr keys on fixed-key component does not accumulate propsDeps', async () => {
  const data = ref({ name: 'k0' })
  const Child = compile(
    `<script setup vapor>
      import { useAttrs } from 'vue'
      const props = defineProps(['name'])
      const attrs = useAttrs()
    </script>
    <template><span>{{ props.name }}:{{ String(attrs[props.name]) }}:{{ props.name in attrs }}</span></template>`,
    data,
  )
  const App = compile(
    `<template><components.Child :name="data.name" /></template>`,
    data,
    { Child },
  )
  const { host, app, instance } = define(App).render()
  expect(host.textContent).toBe('k0:undefined:false')
  const deps = (instance!.block as VaporComponentInstance).propsDeps!
  expect(deps).not.toBeInstanceOf(Map)
  expect(Object.keys(deps)).toEqual(['name'])

  for (let i = 1; i <= 20; i++) {
    data.value.name = `k${i}`
    await nextTick()
  }
  expect(host.textContent).toBe('k20:undefined:false')
  expect(Object.keys(deps)).toEqual(['name'])
  app.unmount()
})

test('tracks dynamic prototype-named props safely on fixed-key propsDeps', async () => {
  const data = ref({ ctor: 'a', str: 'b' })
  const Child = compile(
    `<script setup vapor>
      const props = defineProps(['constructor', 'toString'])
    </script>
    <template><span>{{ props.constructor }}:{{ props.toString }}</span></template>`,
    data,
  )
  const App = compile(
    `<template><components.Child :constructor="data.ctor" :toString="data.str" /></template>`,
    data,
    { Child },
  )
  const { host, app } = define(App).render()
  expect(host.textContent).toBe('a:b')

  data.value.ctor = 'c'
  data.value.str = 'd'
  await nextTick()
  expect(host.textContent).toBe('c:d')
  app.unmount()
})

test('updates the model before calling the inline update listener', async () => {
  const seen: string[] = []
  const state = ref({ value: 'a', log: (v: string) => seen.push(v) })
  const Child = compile(
    `<script setup vapor>
      defineProps(['bar'])
      const emit = defineEmits(['update:bar'])
    </script>
    <template><button @click="emit('update:bar', 'b')">{{ bar }}</button></template>`,
    state,
  )
  const App = compile(
    `<template>
      <components.Child v-model:bar="data.value" @update:bar="v => data.log(data.value + v)" />
    </template>`,
    state,
    { Child },
  )
  const { host, app } = define(App).render()
  expect(seen).toEqual([])
  host.querySelector('button')!.click()
  await nextTick()
  expect(seen).toEqual(['bb'])
  expect(host.textContent).toBe('b')
  app.unmount()
})

test('does not mutate static or frozen root props when normalizing class and style', () => {
  const App = compile(`<template><span>ok</span></template>`, ref({}))
  const rootProps = Object.freeze({
    class: ['a', { b: true }],
    style: Object.freeze({ color: 'red' }),
  })
  const host = document.createElement('div')
  const app = createVaporApp(App, rootProps)
  app.mount(host)
  expect(host.innerHTML).toBe('<span class="a b" style="color: red;">ok</span>')
  expect(rootProps.class).toEqual(['a', { b: true }])
  expect(rootProps.style).toEqual({ color: 'red' })
  app.unmount()
})

test('normalizes compiled dynamic class and style and static-props fallthrough wrappers', async () => {
  const data = ref({
    n: 1,
    active: true,
    color: 'red',
    extra: {} as Record<string, string>,
  })
  const Child = compile(
    `<script setup vapor>
      defineProps(['n'])
    </script>
    <template><span>{{ n }}</span></template>`,
    data,
  )
  const App = compile(
    `<template>
      <components.Child
        :n="data.n"
        :class="['base', { active: data.active }]"
        :style="{ color: data.color }"
      />
    </template>`,
    data,
    { Child },
  )
  const { host, app } = define(App).render()
  expect(host.innerHTML).toBe(
    '<span class="base active" style="color: red;">1</span>',
  )

  data.value.n = 2
  await nextTick()
  expect(host.innerHTML).toBe(
    '<span class="base active" style="color: red;">2</span>',
  )

  data.value.active = false
  data.value.color = 'blue'
  await nextTick()
  expect(host.innerHTML).toBe(
    '<span class="base" style="color: blue;">2</span>',
  )
  app.unmount()

  const StaticLeaf = compile(`<template><i>leaf</i></template>`, data)
  const Wrapper = compile(
    `<template>
      <components.StaticLeaf :class="['a', 'b']" :style="{ color: 'red' }" />
    </template>`,
    data,
    { StaticLeaf },
  )
  const WrapApp = compile(
    `<template><components.Wrapper v-bind="data.extra" /></template>`,
    data,
    { Wrapper },
  )
  const wrapRes = define(WrapApp).render()
  expect(wrapRes.host.innerHTML).toBe(
    '<i class="a b" style="color: red;">leaf</i>',
  )

  data.value.extra = { id: 'x', class: 'c' }
  await nextTick()
  expect(wrapRes.host.innerHTML).toBe(
    '<i class="a b c" style="color: red;" id="x">leaf</i>',
  )

  data.value.extra = {}
  await nextTick()
  expect(wrapRes.host.innerHTML).toBe(
    '<i class="a b" style="color: red;">leaf</i>',
  )
  wrapRes.app.unmount()
})

test('single v-bind does not mutate frozen objects and preserves nested class/style reactivity', async () => {
  const frozen = Object.freeze({
    id: 'f',
    class: ['a', { b: true }],
    style: Object.freeze({ color: 'red' }),
  })
  const innerClass = reactive({ active: false })
  const innerStyle = reactive({ color: 'red' })
  const shared = {
    id: 's',
    class: [innerClass],
    style: innerStyle,
  }
  const data = shallowRef<Record<string, any>>(frozen)
  const Child = compile(`<template><i>ok</i></template>`, data)
  const App = compile(
    `<template>
      <components.Child v-bind="data" />
      <component :is="'span'" v-bind="data" />
    </template>`,
    data,
    { Child },
  )
  const { host, app } = define(App).render()
  expect(host.innerHTML).toBe(
    '<i id="f" class="a b" style="color: red;">ok</i>' +
      '<span id="f" class="a b" style="color: red;"></span>',
  )
  expect(frozen.class).toEqual(['a', { b: true }])
  expect(frozen.style).toEqual({ color: 'red' })

  data.value = shared
  await nextTick()
  expect(host.innerHTML).toBe(
    '<i id="s" class="" style="color: red;">ok</i>' +
      '<span id="s" class="" style="color: red;"></span>',
  )
  expect(shared.class).toEqual([innerClass])
  expect(shared.style).toBe(innerStyle)

  innerClass.active = true
  innerStyle.color = 'blue'
  await nextTick()
  expect(host.innerHTML).toBe(
    '<i id="s" class="active" style="color: blue;">ok</i>' +
      '<span id="s" class="active" style="color: blue;"></span>',
  )

  data.value = null as any
  await nextTick()
  expect(host.innerHTML).toBe('<i class="" style="">ok</i><span></span>')

  data.value = 123 as any
  await nextTick()
  expect(host.innerHTML).toBe('<i class="" style="">ok</i><span></span>')
  app.unmount()
})

test('single v-bind forwards $attrs, prototypes, and null-prototype objects with vdom parity', async () => {
  const snapshots: Record<'vdom' | 'vapor', string[]> = { vdom: [], vapor: [] }
  await renderParity(
    {
      Leaf: `<template><p>{{ $attrs.id }}:{{ $attrs.title }}:{{ $attrs.extra }}</p></template>`,
      Forward: `<script setup>
          const components = _components
          defineOptions({ inheritAttrs: false })
        </script>
        <template><components.Leaf v-bind="$attrs" /></template>`,
      App: `<template>
        <components.Forward v-bind="data.attrs" />
        <component :is="'span'" v-bind="data.el" />
      </template>`,
    },
    () => {
      const inherited = Object.create({ title: 'proto' })
      inherited.id = 'own'
      return shallowRef<{ attrs: any; el: any }>({
        attrs: inherited,
        el: Object.create({ title: 'inherited' }),
      })
    },
    async (data, root, mode) => {
      snapshots[mode].push(root.innerHTML)
      data.value = {
        attrs: {},
        el: {
          id: 'e1',
          class: ['x', { y: true }],
          style: { color: 'red' },
        },
      }
      await nextTick()
      snapshots[mode].push(root.innerHTML)

      data.value = {
        attrs: { id: 'a', title: 't1' },
        el: null,
      }
      await nextTick()
      snapshots[mode].push(root.innerHTML)

      const nullProto = Object.create(null)
      nullProto.id = 'np'
      nullProto.extra = 'e'
      data.value = {
        attrs: nullProto,
        el: { id: 'e2', class: null, style: null },
      }
      await nextTick()
      snapshots[mode].push(root.innerHTML)

      data.value = {
        attrs: {},
        el: {},
      }
      await nextTick()
      snapshots[mode].push(root.innerHTML)
    },
  )
  expect(snapshots.vapor).toEqual(snapshots.vdom)
  expect(snapshots.vapor).toEqual([
    '<p id="own" title="proto">own:proto:</p><span title="inherited"></span>',
    '<p>::</p><span id="e1" class="x y" style="color: red;"></span>',
    '<p id="a" title="t1">a:t1:</p><span></span>',
    '<p id="np" extra="e">np::e</p><span id="e2"></span>',
    '<p>::</p><span></span>',
  ])
})

test('single v-on updates and clears listeners with vdom parity', async () => {
  const logs: Record<'vdom' | 'vapor', string[]> = { vdom: [], vapor: [] }
  await renderParity(
    {
      Child: `<script setup>const emit = defineEmits(['ping'])</script>
        <template><button @click="emit('ping', 'hi')">go</button></template>`,
      App: `<template><components.Child v-on="data.handlers" /></template>`,
    },
    () => {
      const log: string[] = []
      return ref({
        log,
        handlers: { ping: (v: string) => log.push('a:' + v) } as any,
      })
    },
    async (data, root, mode) => {
      root.querySelector('button')!.click()
      logs[mode].push(data.value.log.join(','))

      data.value.handlers.ping = (v: string) => data.value.log.push('b:' + v)
      await nextTick()
      root.querySelector('button')!.click()
      logs[mode].push(data.value.log.join(','))

      data.value.handlers = {}
      await nextTick()
      root.querySelector('button')!.click()
      logs[mode].push(data.value.log.join(','))
    },
  )
  expect(logs.vapor).toEqual(logs.vdom)
  expect(logs.vapor).toEqual(['a:hi', 'a:hi,b:hi', 'a:hi,b:hi'])
})

test('single v-bind="props" preserves reactivity across Vapor and VDOM boundaries', async () => {
  const active = ref(false)
  const VaporChild = compile(
    `<script setup>defineProps({ active: Boolean })</script>
      <template><i>{{ active }}</i></template>`,
    active,
  )
  const VdomChild = compile(
    `<script setup>defineProps({ active: Boolean })</script>
      <template><i>{{ active }}</i></template>`,
    active,
    {},
    { vapor: false },
  )
  const VaporForwardToVapor = compile(
    `<script setup>
      const components = _components
      const props = defineProps(['active'])
    </script>
    <template><components.Child v-bind="props" /></template>`,
    active,
    { Child: VaporChild },
  )
  const VaporForwardToVdom = compile(
    `<script setup>
      const components = _components
      const props = defineProps(['active'])
    </script>
    <template><components.Child v-bind="props" /></template>`,
    active,
    { Child: VdomChild },
  )

  // Vapor -> Vapor
  const vv = define(
    compile(
      `<template><components.Forward :active="data" /></template>`,
      active,
      { Forward: VaporForwardToVapor },
    ),
  ).render()

  // Vapor -> VDOM
  const vdomRoot = document.createElement('div')
  const vaporToVdomApp = createVaporApp(
    compile(
      `<template><components.Forward :active="data" /></template>`,
      active,
      { Forward: VaporForwardToVdom },
    ),
  )
  vaporToVdomApp.use(vaporInteropPlugin).mount(vdomRoot)

  // VDOM -> Vapor
  const vdomParentRoot = document.createElement('div')
  const vdomToVaporApp = createApp(
    compile(
      `<template><components.Forward :active="data" /></template>`,
      active,
      { Forward: VaporForwardToVapor },
      { vapor: false },
    ),
  )
  vdomToVaporApp.use(vaporInteropPlugin).mount(vdomParentRoot)

  // Vapor -> VDOM Forward -> Vapor Child
  const VdomForwardToVapor = compile(
    `<script setup>
      const components = _components
      const props = defineProps(['active'])
    </script>
    <template><components.Child v-bind="props" /></template>`,
    active,
    { Child: VaporChild },
    { vapor: false },
  )
  const vaporVdomVaporRoot = document.createElement('div')
  const vaporVdomVaporApp = createVaporApp(
    compile(
      `<template><components.Forward :active="data" /></template>`,
      active,
      { Forward: VdomForwardToVapor },
    ),
  )
  vaporVdomVaporApp.use(vaporInteropPlugin).mount(vaporVdomVaporRoot)

  expect(vv.host.innerHTML).toBe('<i>false</i>')
  expect(vdomRoot.innerHTML).toBe('<i>false</i>')
  expect(vdomParentRoot.innerHTML).toBe('<i>false</i>')
  expect(vaporVdomVaporRoot.innerHTML).toBe('<i>false</i>')

  active.value = true
  await nextTick()
  expect(vv.host.innerHTML).toBe('<i>true</i>')
  expect(vdomRoot.innerHTML).toBe('<i>true</i>')
  expect(vdomParentRoot.innerHTML).toBe('<i>true</i>')
  expect(vaporVdomVaporRoot.innerHTML).toBe('<i>true</i>')

  active.value = false
  await nextTick()
  expect(vv.host.innerHTML).toBe('<i>false</i>')
  expect(vdomRoot.innerHTML).toBe('<i>false</i>')
  expect(vdomParentRoot.innerHTML).toBe('<i>false</i>')
  expect(vaporVdomVaporRoot.innerHTML).toBe('<i>false</i>')

  vv.app.unmount()
  vaporToVdomApp.unmount()
  vdomToVaporApp.unmount()
  vaporVdomVaporApp.unmount()
})

test('single v-bind preserves previous snapshot on shallowRef mutation with triggerRef', async () => {
  const data = shallowRef<Record<string, any>>({ title: 'a', id: 'x' })
  const AttrChild = compile(`<template><i /></template>`, data)
  const PropChild = compile(
    `<script setup>defineProps(['title', 'id'])</script>
      <template><b>{{ title }}:{{ id ?? '' }}</b></template>`,
    data,
  )
  const NoInheritChild = compile(
    `<script setup>
      defineOptions({ inheritAttrs: false })
      defineProps(['title'])
    </script>
    <template><em>{{ title }}</em></template>`,
    data,
  )
  const App = compile(
    `<template>
      <components.AttrChild v-bind="data" />
      <components.PropChild v-bind="data" />
      <components.NoInheritChild v-bind="data" />
      <component :is="'i'" v-bind="data" />
    </template>`,
    data,
    { AttrChild, PropChild, NoInheritChild },
  )
  const { host, app } = define(App).render()
  expect(host.innerHTML).toBe(
    '<i title="a" id="x"></i><b>a:x</b><em>a</em><i title="a" id="x"></i>',
  )

  data.value.title = 'b'
  delete data.value.id
  data.value['data-extra'] = '1'
  triggerRef(data)
  await nextTick()
  expect(host.innerHTML).toBe(
    '<i title="b" data-extra="1"></i><b data-extra="1">b:</b><em>b</em><i title="b" data-extra="1"></i>',
  )
  app.unmount()
})

test('single v-bind ignores non-enumerable properties and reads plain object getters once on mount', () => {
  const hidden = Object.defineProperty({}, 'label', {
    value: 'hidden',
    enumerable: false,
  })
  const hiddenValue = Object.defineProperty({}, 'value', {
    value: 'secret',
    enumerable: false,
  })
  const reads = { title: 0, class: 0, style: 0 }
  const withGetters = {
    get title() {
      reads.title++
      return 'hello'
    },
    get class() {
      reads.class++
      return ['a', { b: true }]
    },
    get style() {
      reads.style++
      return { color: 'red' }
    },
  }
  const state = shallowRef({ hidden, hiddenValue, withGetters })
  const LabelChild = compile(
    `<script setup>defineProps(['label'])</script>
      <template><p>{{ String(label) }}</p></template>`,
    state,
  )
  const GetterChild = compile(
    `<script setup>defineProps(['title'])</script>
      <template><span>{{ title }}-{{ title }}</span></template>`,
    state,
  )
  const App = compile(
    `<template>
      <components.LabelChild v-bind="data.hidden" />
      <components.GetterChild v-bind="data.withGetters" />
      <component :is="'input'" v-bind="data.hiddenValue" />
    </template>`,
    state,
    { LabelChild, GetterChild },
  )
  const { host, app } = define(App).render()
  expect(host.innerHTML).toBe(
    '<p>undefined</p><span class="a b" style="color: red;">hello-hello</span><input>',
  )
  expect((host.querySelector('input') as HTMLInputElement).value).toBe('')
  expect(reads).toEqual({ title: 1, class: 1, style: 1 })
  app.unmount()
})

test('cached v-for item reads keep closures live across row updates', async () => {
  const snapshots: Record<'vdom' | 'vapor', string[]> = { vdom: [], vapor: [] }
  const readers: Record<'vdom' | 'vapor', (() => number)[]> = {
    vdom: [],
    vapor: [],
  }
  await renderParity(
    {
      Row: `<script setup>
          defineOptions({ inheritAttrs: false })
          const props = defineProps(['a', 'b', 'cb'])
          const initialCb = props.cb
          _components.register(() => initialCb())
        </script>
        <template><span>{{ a }}-{{ b }}-{{ cb() }}-{{ $attrs.extra }}</span></template>`,
      App: `<template>
        <components.Row
          v-for="row in data.rows"
          :key="row.id"
          :a="row.a"
          :b="row.b"
          :extra="row.extra"
          :cb="() => row.b"
        />
      </template>`,
    },
    () =>
      shallowRef<{
        rows: { id: number; a: string; b: number; extra: string }[]
      }>({
        rows: [{ id: 1, a: 'x', b: 1, extra: 'e1' }],
      }),
    async (data, root, mode) => {
      snapshots[mode].push(root.textContent!)
      data.value = {
        rows: [{ id: 1, a: 'y', b: 2, extra: 'e2' }],
      }
      await nextTick()
      snapshots[mode].push(root.textContent!)
    },
    {
      register: (fn: () => number) => {
        readers[readers.vdom.length ? 'vapor' : 'vdom'].push(fn)
      },
    },
  )
  expect(snapshots.vapor).toEqual(snapshots.vdom)
  expect(snapshots.vapor).toEqual(['x-1-1-e1', 'y-2-2-e2'])
  // Vapor keeps the closure reading `_for_item0.value` live instead of the cached local.
  expect(readers.vapor[0]()).toBe(2)
})

test('cached v-for reads do not shadow the inline props parameter', async () => {
  const { vdom, vapor } = await renderParity(
    {
      Item: `<script setup>defineProps(['a', 'b', 'label'])</script>
        <template>{{ a }}:{{ b }}:{{ label }}</template>`,
      List: `<script setup>
          const components = _components
          defineProps(['rows', 'label'])
        </script>
        <template>
          <components.Item v-for="_props in rows" :a="_props.a" :b="_props.b" :label="label" />
        </template>`,
      App: `<template><components.List :rows="data" label="list" /></template>`,
    },
    () => ref([{ a: 1, b: 2, label: 'row' }]),
    () => {},
  )
  expect(vdom.text).toBe('1:2:list')
  expect(vapor.text).toBe(vdom.text)
})

test('a retained callback assigning to a setup let ref reads the latest v-for item', async () => {
  const data = shallowRef([{ id: 1, label: 'first' }])
  const Child = compile(
    `<script setup>
      const props = defineProps(['id', 'label', 'select'])
      const selectInitial = props.select
    </script>
    <template><button @click="selectInitial">{{ label }}</button></template>`,
    data,
  )
  const App = compile(
    `<script setup>
      import { ref } from 'vue'
      const components = _components
      const rows = _data
      let selected = ref(null)
    </script>
    <template>
      <components.Child v-for="row in rows" :key="row.id" :id="row.id"
        :label="row.label" :select="() => { selected = row }" />
      <p>{{ selected?.label }}</p>
    </template>`,
    data,
    { Child },
  )
  const { host, app } = define(App).render()
  data.value = [{ id: 1, label: 'second' }]
  await nextTick()
  const button = host.querySelector('button')!
  expect(button.textContent).toBe('second')
  button.click()
  await nextTick()
  expect(host.querySelector('p')!.textContent).toBe('second')
  app.unmount()
})

test('an array prop can reference a v-for alias named undefined', async () => {
  const { vdom, vapor } = await renderParity(
    {
      Item: `<script setup>defineProps(['id', 'items'])</script>
        <template>{{ id }}:{{ items[0].label }}</template>`,
      App: `<template>
        <components.Item v-for="undefined in data" :id="undefined.id" :items="[undefined]" />
      </template>`,
    },
    () => ref([{ id: 1, label: 'row' }]),
    () => {},
  )
  expect(vdom.text).toBe('1:row')
  expect(vapor.text).toBe(vdom.text)
})

test('a computed over a v-bind prop stays fresh after its only watcher stops', async () => {
  await renderParity(
    {
      Child: `<script setup>
        import { computed, watch } from 'vue'
        const props = defineProps({ y: String })
        const y = computed(() => props.y)
        const stop = watch(y, () => {})
        stop()
        _data.value.read = () => y.value
      </script><template><span /></template>`,
      App: '<template><components.Child v-bind="data.bag" /></template>',
    },
    () => ref<any>({ bag: { y: 'a' } }),
    async data => {
      expect(data.value.read()).toBe('a')
      data.value.bag.y = 'b'
      await nextTick()
      expect(data.value.read()).toBe('b')
    },
  )
})
