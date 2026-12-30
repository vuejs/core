import type { Mock } from 'vitest'
import Vue from '@vue/compat'
import { createApp } from '../src/esm-index'
import { CompilerDeprecationTypes } from '@vue/compiler-dom'
import {
  createBlock,
  h,
  nextTick,
  openBlock,
  watchPostEffect,
} from '@vue/runtime-core'
import type { Slots } from '../../runtime-core/src/componentSlots'
import { Text } from '../../runtime-core/src/vnode'
import { ref } from '@vue/reactivity'
import { PatchFlags } from '@vue/shared'
import {
  DeprecationTypes,
  deprecationData,
  toggleDeprecationWarning,
} from '../../runtime-core/src/compat/compatConfig'
import type { LegacyPublicInstance } from '../../runtime-core/src/compat/instance'

beforeEach(() => {
  toggleDeprecationWarning(true)
  Vue.configureCompat({
    MODE: 2,
    GLOBAL_MOUNT: 'suppress-warning',
    PRIVATE_APIS: 'suppress-warning',
  })
})

afterEach(() => {
  toggleDeprecationWarning(false)
  Vue.configureCompat({ MODE: 3 })
})

describe('compat root: created-triggered pre watcher runs before mounted', () => {
  const makeOptions = (order: string[]) => ({
    data() {
      return { count: 0 }
    },
    watch: {
      count() {
        order.push('watch')
      },
    },
    created(this: any) {
      this.count++
    },
    mounted() {
      order.push('mounted')
    },
    template: '<div></div>',
  })

  test('direct $mount', () => {
    const order: string[] = []
    new Vue(makeOptions(order)).$mount(document.createElement('div'))
    expect(order).toEqual(['watch', 'mounted'])
  })

  test('post watcher triggered in created runs before mounted', async () => {
    const order: string[] = []
    let prepared = 0
    new Vue({
      data() {
        return { count: 0 }
      },
      watch: {
        count: {
          flush: 'post',
          handler(value: number) {
            prepared = value
            order.push(`post:${value}`)
          },
        },
      },
      created(this: any) {
        this.count++
      },
      mounted() {
        order.push(`mounted:${prepared}`)
      },
      template: '<div></div>',
    }).$mount(document.createElement('div'))
    expect(order).toEqual(['post:1', 'mounted:1'])
  })

  test('watchPostEffect in setup runs before mounted', async () => {
    const order: string[] = []
    new Vue({
      setup() {
        watchPostEffect(() => order.push('effect'))
      },
      mounted() {
        order.push('mounted')
      },
      template: '<div></div>',
    }).$mount(document.createElement('div'))
    expect(order).toEqual(['effect', 'mounted'])
  })

  test('$mount inside a pre watcher', async () => {
    const order: string[] = []
    const vm = new Vue({
      data() {
        return { source: 0 }
      },
      watch: {
        source() {
          new Vue(makeOptions(order)).$mount(document.createElement('div'))
        },
      },
      template: '<div></div>',
    }).$mount(document.createElement('div')) as any
    vm.source++
    await nextTick()
    expect(order).toEqual(['watch', 'mounted'])
  })
})

test('INSTANCE_SET', () => {
  const obj: any = {}
  new Vue().$set(obj, 'foo', 1)
  expect(obj.foo).toBe(1)
  expect(
    deprecationData[DeprecationTypes.INSTANCE_SET].message,
  ).toHaveBeenWarned()
})

test('INSTANCE_DELETE', () => {
  const obj: any = { foo: 1 }
  new Vue().$delete(obj, 'foo')
  expect('foo' in obj).toBe(false)
  expect(
    deprecationData[DeprecationTypes.INSTANCE_DELETE].message,
  ).toHaveBeenWarned()
})

test('INSTANCE_DESTROY', () => {
  new Vue({ template: 'foo' }).$mount().$destroy()
  expect(
    deprecationData[DeprecationTypes.INSTANCE_DESTROY].message,
  ).toHaveBeenWarned()
})

// https://github.com/vuejs/vue/blob/dev/test/unit/features/instance/methods-events.spec.js
describe('INSTANCE_EVENT_EMITTER', () => {
  let vm: LegacyPublicInstance
  let spy: Mock

  beforeEach(() => {
    vm = new Vue()
    spy = vi.fn()
  })

  it('$on', () => {
    vm.$on('test', function (this: any) {
      // expect correct context
      expect(this).toBe(vm)
      spy.apply(this, arguments as unknown as any[])
    })
    vm.$emit('test', 1, 2, 3, 4)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith(1, 2, 3, 4)
    expect(
      deprecationData[DeprecationTypes.INSTANCE_EVENT_EMITTER].message,
    ).toHaveBeenWarned()
  })

  it('$on multi event', () => {
    vm.$on(['test1', 'test2'], function (this: any) {
      expect(this).toBe(vm)
      spy.apply(this, arguments as unknown as any[])
    })
    vm.$emit('test1', 1, 2, 3, 4)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith(1, 2, 3, 4)
    vm.$emit('test2', 5, 6, 7, 8)
    expect(spy).toHaveBeenCalledTimes(2)
    expect(spy).toHaveBeenCalledWith(5, 6, 7, 8)
    expect(
      deprecationData[DeprecationTypes.INSTANCE_EVENT_EMITTER].message,
    ).toHaveBeenWarned()
  })

  it('$off multi event', () => {
    vm.$on(['test1', 'test2', 'test3'], spy)
    vm.$off(['test1', 'test2'], spy)
    vm.$emit('test1')
    vm.$emit('test2')
    expect(spy).not.toHaveBeenCalled()
    vm.$emit('test3', 1, 2, 3, 4)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(
      deprecationData[DeprecationTypes.INSTANCE_EVENT_EMITTER].message,
    ).toHaveBeenWarned()
  })

  it('$off multi event without callback', () => {
    vm.$on(['test1', 'test2'], spy)
    vm.$off(['test1', 'test2'])
    vm.$emit('test1')
    expect(spy).not.toHaveBeenCalled()
    expect(
      deprecationData[DeprecationTypes.INSTANCE_EVENT_EMITTER].message,
    ).toHaveBeenWarned()
  })

  it('$once', () => {
    vm.$once('test', spy)
    vm.$emit('test', 1, 2, 3)
    vm.$emit('test', 2, 3, 4)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith(1, 2, 3)
    expect(
      deprecationData[DeprecationTypes.INSTANCE_EVENT_EMITTER].message,
    ).toHaveBeenWarned()
  })

  it('$off event added by $once', () => {
    vm.$once('test', spy)
    vm.$off('test', spy) // test off event and this event added by once
    vm.$emit('test', 1, 2, 3)
    expect(spy).not.toHaveBeenCalled()
    expect(
      deprecationData[DeprecationTypes.INSTANCE_EVENT_EMITTER].message,
    ).toHaveBeenWarned()
  })

  it('$off', () => {
    vm.$on('test1', spy)
    vm.$on('test2', spy)
    vm.$off()
    vm.$emit('test1')
    vm.$emit('test2')
    expect(spy).not.toHaveBeenCalled()
    expect(
      deprecationData[DeprecationTypes.INSTANCE_EVENT_EMITTER].message,
    ).toHaveBeenWarned()
  })

  it('$off event', () => {
    vm.$on('test1', spy)
    vm.$on('test2', spy)
    vm.$off('test1')
    vm.$off('test1') // test off something that's already off
    vm.$emit('test1', 1)
    vm.$emit('test2', 2)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith(2)
    expect(
      deprecationData[DeprecationTypes.INSTANCE_EVENT_EMITTER].message,
    ).toHaveBeenWarned()
  })

  it('$off event + fn', () => {
    const spy2 = vi.fn()
    vm.$on('test', spy)
    vm.$on('test', spy2)
    vm.$off('test', spy)
    vm.$emit('test', 1, 2, 3)
    expect(spy).not.toHaveBeenCalled()
    expect(spy2).toHaveBeenCalledTimes(1)
    expect(spy2).toHaveBeenCalledWith(1, 2, 3)
    expect(
      deprecationData[DeprecationTypes.INSTANCE_EVENT_EMITTER].message,
    ).toHaveBeenWarned()
  })
})

describe('INSTANCE_EVENT_HOOKS', () => {
  test('instance API', () => {
    const spy = vi.fn()
    const vm = new Vue({ template: 'foo' })
    vm.$on('hook:mounted', spy)
    vm.$mount()
    expect(spy).toHaveBeenCalled()
    expect(
      (
        deprecationData[DeprecationTypes.INSTANCE_EVENT_HOOKS]
          .message as Function
      )('hook:mounted'),
    ).toHaveBeenWarned()
  })

  test('via template', () => {
    const spy = vi.fn()
    new Vue({
      template: `<child @hook:mounted="spy"/>`,
      methods: { spy },
      components: {
        child: {
          template: 'foo',
        },
      },
    }).$mount()
    expect(spy).toHaveBeenCalled()
    expect(
      (
        deprecationData[DeprecationTypes.INSTANCE_EVENT_HOOKS]
          .message as Function
      )('hook:mounted'),
    ).toHaveBeenWarned()
  })
})

test('INSTANCE_EVENT_CHILDREN', () => {
  const vm = new Vue({
    template: `<child/><div><child v-for="i in 3"/></div>`,
    components: {
      child: {
        template: 'foo',
        data() {
          return { n: 1 }
        },
      },
    },
  }).$mount()
  expect(vm.$children.length).toBe(4)
  vm.$children.forEach((c: any) => {
    expect(c.n).toBe(1)
  })
  expect(
    deprecationData[DeprecationTypes.INSTANCE_CHILDREN].message,
  ).toHaveBeenWarned()
})

test('INSTANCE_LISTENERS', () => {
  const foo = () => 'foo'
  const bar = () => 'bar'
  let listeners: Record<string, Function>

  new Vue({
    template: `<child @click="foo" @custom="bar" />`,
    methods: { foo, bar },
    components: {
      child: {
        template: `<div/>`,
        mounted() {
          listeners = this.$listeners
        },
      },
    },
  }).$mount()

  expect(Object.keys(listeners!)).toMatchObject(['click', 'custom'])
  expect(listeners!.click()).toBe('foo')
  expect(listeners!.custom()).toBe('bar')

  expect(
    deprecationData[DeprecationTypes.INSTANCE_LISTENERS].message,
  ).toHaveBeenWarned()
})

test('INSTANCE_LISTENERS: PROPS fast path should not leak on* listeners into $props (fix #16202)', async () => {
  const onChange = () => {}
  const options = ref([1])
  let child: any

  const Child = {
    props: { options: Array },
    compatConfig: { RENDER_FUNCTION: false },
    created(this: any) {
      child = this
    },
    render: () => h('div'),
  }

  // exactly what the compiler emits for `:options="..."` + `@change="..."`
  // in a production build: patchFlag 8 (PROPS) with the dynamic prop keys
  // listed, so the update takes the fast path in `updateProps` instead of
  // the full `setFullProps` diff.
  new Vue({
    compatConfig: { RENDER_FUNCTION: false },
    render() {
      return (
        openBlock(),
        createBlock(
          Child,
          { options: options.value, onChange },
          null,
          8 /* PROPS */,
          ['options', 'onChange'],
        )
      )
    },
  }).$mount()

  // on mount `setFullProps` keeps the listener out of both $props and $attrs
  expect(child.$props.onChange).toBeUndefined()
  expect(child.$attrs.onChange).toBeUndefined()
  // the listener stays reachable via $listeners
  expect(child.$listeners.change).toBe(onChange)

  options.value = [1, 2]
  await nextTick()

  expect(child.$props.options).toEqual([1, 2])
  // the update must not write the listener into $props
  expect(child.$props.onChange).toBeUndefined()
  expect(child.$attrs.onChange).toBeUndefined()
  expect(child.$listeners.change).toBe(onChange)

  expect(
    deprecationData[DeprecationTypes.INSTANCE_LISTENERS].message,
  ).toHaveBeenWarned()
})

test('INSTANCE_LISTENERS: PROPS fast path should not leak .native listeners into $props (fix #16202)', async () => {
  const onClickNative1 = vi.fn()
  const onClickNative2 = vi.fn()
  const onClickNative = ref<typeof onClickNative1 | undefined>(onClickNative1)
  const options = ref([1])
  let child: any

  const Child = {
    props: { options: Array },
    compatConfig: { RENDER_FUNCTION: false },
    created(this: any) {
      child = this
    },
    render: () => h('button'),
  }

  // `.native` (`onClickNative`) is routed to $attrs as `onClick` on mount
  const vm = new Vue({
    compatConfig: { RENDER_FUNCTION: false },
    render() {
      return (
        openBlock(),
        createBlock(
          Child,
          { options: options.value, onClickNative: onClickNative.value },
          null,
          8 /* PROPS */,
          ['options', 'onClickNative'],
        )
      )
    },
  }).$mount()

  const button = vm.$el as HTMLButtonElement
  expect(child.$props.onClickNative).toBeUndefined()
  expect(child.$attrs.onClick).toBe(onClickNative1)
  button.click()
  expect(onClickNative1).toHaveBeenCalledTimes(1)

  options.value = [1, 2]
  onClickNative.value = onClickNative2
  await nextTick()

  expect(child.$props.options).toEqual([1, 2])
  // the update must not write the listener into $props under its full
  // `onClickNative` key, and must keep it routed to $attrs as `onClick`
  expect(child.$props.onClickNative).toBeUndefined()
  expect(child.$attrs.onClick).toBe(onClickNative2)
  button.click()
  expect(onClickNative1).toHaveBeenCalledTimes(1)
  expect(onClickNative2).toHaveBeenCalledTimes(1)

  onClickNative.value = undefined
  await nextTick()
  expect(child.$attrs.onClick).toBeUndefined()
  button.click()
  expect(onClickNative2).toHaveBeenCalledTimes(1)
})

test('INSTANCE_LISTENERS: PROPS fast path still updates a declared on* prop (fix #16202)', async () => {
  const onChange1 = () => 1
  const onChange2 = () => 2
  const onChange = ref(onChange1)
  let child: any

  // a prop literally declared as `onChange` is a real prop, not a
  // listener: `setFullProps` puts it in $props on mount, so the fast
  // path must keep updating it.
  const Child = {
    props: { onChange: Function },
    compatConfig: { RENDER_FUNCTION: false },
    created(this: any) {
      child = this
    },
    render: () => h('div'),
  }

  new Vue({
    compatConfig: { RENDER_FUNCTION: false },
    render() {
      return (
        openBlock(),
        createBlock(Child, { onChange: onChange.value }, null, 8, ['onChange'])
      )
    },
  }).$mount()

  expect(child.$props.onChange).toBe(onChange1)

  onChange.value = onChange2
  await nextTick()

  expect(child.$props.onChange).toBe(onChange2)
})

test('keeps unrelated native listeners on functional component updates', async () => {
  const click = ref(vi.fn())
  const input = vi.fn()
  const Child = () => h('input')
  Child.compatConfig = { INSTANCE_LISTENERS: false }
  const vm = new Vue({
    compatConfig: { RENDER_FUNCTION: false, COMPONENT_ASYNC: false },
    render() {
      return (
        openBlock(),
        createBlock(
          Child,
          {
            onClick: () => {},
            onClickNative: click.value,
            onInputNative: input,
          },
          null,
          PatchFlags.PROPS,
          ['onClickNative'],
        )
      )
    },
  }).$mount()
  vm.$el.dispatchEvent(new Event('input'))
  click.value = vi.fn()
  await nextTick()
  vm.$el.dispatchEvent(new Event('click'))
  vm.$el.dispatchEvent(new Event('input'))
  expect(click.value).toHaveBeenCalledTimes(1)
  expect(input).toHaveBeenCalledTimes(2)
})

test.each([false, true])(
  'removes stale fallthrough listeners when the native key is a declared event (props: %s)',
  async withProps => {
    const onClick = vi.fn()
    const useComponentListener = ref(false)
    const Child = () => h('button')
    Child.props = withProps ? ['label'] : undefined
    Child.emits = ['click-native']
    Child.compatConfig = { INSTANCE_LISTENERS: false }

    const vm = new Vue({
      compatConfig: { RENDER_FUNCTION: false, COMPONENT_ASYNC: false },
      render() {
        return h(
          Child,
          useComponentListener.value
            ? { onClickNative: () => {} }
            : { onClick },
        )
      },
    }).$mount()

    vm.$el.click()
    expect(onClick).toHaveBeenCalledTimes(1)
    useComponentListener.value = true
    await nextTick()
    vm.$el.click()
    expect(onClick).toHaveBeenCalledTimes(1)
  },
)

test.each([
  [
    '@click.native="dynamicHandler" @click="staticHandler()"',
    'onClickNative',
    ['static', 'static'],
  ],
  [
    '@click="staticHandler()" @click.native="dynamicHandler"',
    'onClickNative',
    ['dynamic', 'updated'],
  ],
  [
    '@click="dynamicHandler" @click.native="staticHandler()"',
    'onClick',
    ['static', 'static'],
  ],
  [
    '@click.native="staticHandler()" @click="dynamicHandler"',
    'onClick',
    ['dynamic', 'updated'],
  ],
])(
  'uses the last fallthrough listener before and after a PROPS update (%s)',
  async (listeners, dynamicProp, [initial, updated]) => {
    const calls: string[] = []
    const count = ref(0)
    const staticHandler = () => calls.push('static')
    const dynamicHandler = ref(() => calls.push('dynamic'))
    const compilerOptions = {
      comments: false,
      prefixIdentifiers: true,
      cacheHandlers: true,
    }
    const container = document.createElement('div')
    const vm = new Vue({
      components: {
        Child: {
          props: { count: Number },
          compatConfig: { RENDER_FUNCTION: false, INSTANCE_LISTENERS: false },
          render: ({ count }: { count: number }) => h('button', count),
        },
      },
      setup: () => ({ count, staticHandler, dynamicHandler }),
      compilerOptions,
      template: `<Child :count="count" ${listeners} />`,
    }).$mount(container)
    if (__DEV__) {
      expect(CompilerDeprecationTypes.COMPILER_V_ON_NATIVE).toHaveBeenWarned()
    }

    const { patchFlag, dynamicProps } = vm.$.subTree
    expect(patchFlag).toBe(PatchFlags.PROPS)
    expect(dynamicProps).toEqual(['count', dynamicProp])
    const button = container.querySelector('button')!
    button.click()
    expect(calls).toEqual([initial])

    count.value++
    await nextTick()
    expect(button.textContent).toBe('1')
    button.click()
    expect(calls).toEqual([initial, initial])

    dynamicHandler.value = () => calls.push('updated')
    await nextTick()
    button.click()
    expect(calls).toEqual([initial, initial, updated])
  },
)

describe('INSTANCE_SCOPED_SLOTS', () => {
  test('explicit usage', () => {
    let slots: Slots
    new Vue({
      template: `<child v-slot="{ msg }">{{ msg }}</child>`,
      components: {
        child: {
          compatConfig: { RENDER_FUNCTION: false },
          render() {
            slots = this.$scopedSlots
          },
        },
      },
    }).$mount()

    expect(slots!.default!({ msg: 'hi' })).toMatchObject([
      {
        type: Text,
        children: 'hi',
      },
    ])

    expect(
      deprecationData[DeprecationTypes.INSTANCE_SCOPED_SLOTS].message,
    ).toHaveBeenWarned()
  })

  test('should include legacy slot usage in $scopedSlots', () => {
    let normalSlots: Slots
    let scopedSlots: Slots
    new Vue({
      template: `<child><div>default</div></child>`,
      components: {
        child: {
          compatConfig: { RENDER_FUNCTION: false },
          render(this: LegacyPublicInstance) {
            normalSlots = this.$slots
            scopedSlots = this.$scopedSlots
          },
        },
      },
    }).$mount()

    expect('default' in normalSlots!).toBe(true)
    expect('default' in scopedSlots!).toBe(true)

    expect(
      deprecationData[DeprecationTypes.INSTANCE_SCOPED_SLOTS].message,
    ).toHaveBeenWarned()
  })
})

describe('RENDER_FUNCTION', () => {
  test('should not auto invoke scoped slot accessed via $slots in a render function', () => {
    new Vue({
      template: `<child v-slot="{ msg }">{{ msg }}</child>`,
      components: {
        child: {
          compatConfig: { MODE: 2 },
          render() {
            expect(() => this.$slots.default).not.toThrow()
            expect(this.$slots.default).toBeTypeOf('function')
          },
        },
      },
    }).$mount()

    expect(
      deprecationData[DeprecationTypes.RENDER_FUNCTION].message,
    ).toHaveBeenWarned()
  })

  test('should auto invoke non-scoped slot accessed via $slots in a render function', () => {
    const DEFAULT_SLOT_CONTENTS = 'foo'

    new Vue({
      template: `<child>${DEFAULT_SLOT_CONTENTS}</child>`,
      components: {
        child: {
          compatConfig: { MODE: 2 },
          render() {
            expect(this.$slots.default[0].children).toEqual(
              DEFAULT_SLOT_CONTENTS,
            )
          },
        },
      },
    }).$mount()

    expect(
      deprecationData[DeprecationTypes.RENDER_FUNCTION].message,
    ).toHaveBeenWarned()
  })
})

test('INSTANCE_ATTR_CLASS_STYLE', () => {
  const vm = new Vue({
    template: `<child class="foo" style="color:red" id="ok" />`,
    components: {
      child: {
        inheritAttrs: false,
        template: `<div><div v-bind="$attrs" /></div>`,
      },
    },
  }).$mount()

  expect(vm.$el).toBeInstanceOf(HTMLDivElement)
  expect(vm.$el.outerHTML).toBe(
    `<div class="foo" style="color: red;"><div id="ok"></div></div>`,
  )

  expect(
    (
      deprecationData[DeprecationTypes.INSTANCE_ATTRS_CLASS_STYLE]
        .message as Function
    )('Anonymous'),
  ).toHaveBeenWarned()
})

test('$options mutation', () => {
  const Comp = {
    props: ['id'],
    template: '<div/>',
    data() {
      return {
        foo: '',
      }
    },
    created(this: any) {
      expect(this.$options.parent).toBeDefined()
      expect(this.$options.test).toBeUndefined()
      this.$options.test = this.id
      expect(this.$options.test).toBe(this.id)
    },
  }

  new Vue({
    template: `<div><Comp id="1"/><Comp id="2"/></div>`,
    components: { Comp },
  }).$mount()
})

test('$options cache does not leak parent instance or propsData (#16628)', () => {
  const parents: any[] = []
  const propsDataList: any[] = []
  const defaultParents: any[] = []
  const Child = {
    props: {
      id: null,
      parentName: {
        default(this: any) {
          defaultParents.push(this.$options.parent?.$options.name)
          return this.$options.parent?.$options.name
        },
      },
    },
    template: '<div/>',
    created(this: any) {
      parents.push(this.$options.parent)
      propsDataList.push(this.$options.propsData)
    },
  }

  const ParentA = {
    name: 'ParentA',
    components: { Child },
    template: '<Child id="a"/>',
  }
  const ParentB = {
    name: 'ParentB',
    components: { Child },
    template: '<Child id="b"/>',
  }

  const app = createApp({
    components: { ParentA, ParentB },
    template: '<div><ParentA/><ParentB/></div>',
  })
  const container = document.createElement('div')
  app.mount(container)

  expect(parents[0]).not.toBe(parents[1])
  expect(parents[0].$options.name).toBe('ParentA')
  expect(parents[1].$options.name).toBe('ParentB')
  expect(defaultParents).toEqual(['ParentA', 'ParentB'])
  expect(propsDataList).toEqual([{ id: 'a' }, { id: 'b' }])
  expect(
    (deprecationData[DeprecationTypes.PROPS_DEFAULT_THIS].message as Function)(
      'parentName',
    ),
  ).toHaveBeenWarned()

  app.unmount()

  const cached = app._context.optionsCache.get(Child)
  expect(cached).toBeDefined()
  expect(cached!.parent).toBeUndefined()
  expect(cached!.propsData).toBeUndefined()
})

// #11164
test('_setupProxy', () => {
  const count = ref(1)
  const vm = new Vue({
    compatConfig: { RENDER_FUNCTION: 'suppress-warning' },
    setup() {
      return { msg: 'hi', $count: count }
    },
    render(this: any) {
      const _setup = this._self._setupProxy
      return this._c('div', `${_setup.msg} ${_setup.$count}`)
    },
  }).$mount() as any
  expect(vm.$el.outerHTML).toBe('<div>hi 1</div>')
  vm._setupProxy.$count++
  expect(count.value).toBe(2)
  expect('reserved prefixes').toHaveBeenWarned()
})

test('other private APIs', () => {
  new Vue({
    created() {
      expect(this.$createElement).toBeTruthy()
    },
  })

  new Vue({
    compatConfig: {
      PRIVATE_APIS: false,
    },
    created() {
      expect(this.$createElement).toBeUndefined()
    },
  })
})
