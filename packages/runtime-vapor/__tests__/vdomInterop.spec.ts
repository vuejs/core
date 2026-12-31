import {
  Comment as CommentVNode,
  type ComponentInternalInstance,
  Fragment,
  type FunctionalComponent,
  type HMRRuntime,
  KeepAlive,
  type Ref,
  type ShallowRef,
  Suspense,
  Teleport,
  Transition,
  type VNode,
  cloneVNode,
  createApp,
  createCommentVNode,
  createVNode,
  currentInstance,
  defineAsyncComponent,
  defineComponent,
  defineCustomElement,
  effectScope,
  getCurrentInstance,
  getCurrentScope,
  h,
  inject,
  markRaw,
  mergeProps,
  nextTick,
  onActivated,
  onBeforeMount,
  onBeforeUnmount,
  onBeforeUpdate,
  onDeactivated,
  onErrorCaptured,
  onMounted,
  onScopeDispose,
  onUnmounted,
  onUpdated,
  provide,
  reactive,
  ref,
  renderSlot,
  resolveComponent,
  resolveDynamicComponent,
  shallowRef,
  toDisplayString,
  useModel,
  useSlots,
  useTemplateRef,
  vShow,
  watch,
  withAsyncContext,
  withCtx,
  withDirectives,
} from '@vue/runtime-dom'
import { VaporComponentFlags, VaporIfFlags, VaporSlotFlags } from '@vue/shared'
import { VaporSlot } from '../../runtime-core/src/vnode'
import {
  compile,
  makeInteropRender,
  renderParity,
  stripAnchors,
} from './_utils'
import { type DynamicFragment, isInteropFragment } from '../src/fragment'
import { isInteropVShowPending } from '../src/vdomInterop'
import {
  enableDynamicComponent,
  enableVdomInVapor,
} from '../src/vdomInteropState'
import {
  type VaporComponentInstance,
  type VaporDirective,
  VaporKeepAlive,
  VaporTeleport,
  applyTextModel,
  applyVShow,
  child,
  createComponent,
  createDynamicBlock,
  createDynamicComponent,
  createForSlots,
  createIf,
  createSlot,
  createTemplateRefSetter,
  createVaporApp,
  defineVaporAsyncComponent,
  defineVaporComponent,
  insert,
  renderEffect,
  setText,
  template,
  txt,
  vaporInteropPlugin,
  withVaporDirectives,
} from '../src'

declare var __VUE_HMR_RUNTIME__: HMRRuntime

const define = makeInteropRender()

describe('vdomInterop', () => {
  describe('key', () => {
    test('marks vdom blocks as interop fragments and preserves keys', () => {
      const VDomChild = defineComponent({
        setup() {
          return () => h('div', 'vdom child')
        },
      })

      const app = createApp({ render: () => null })
      app.use(vaporInteropPlugin)
      enableDynamicComponent()
      enableVdomInVapor()
      const vdom = (app._context as any).vdom

      const vnodeBlock = vdom.mountVNode(h(VDomChild, { key: 'foo' }), null)
      expect(isInteropFragment(vnodeBlock)).toBe(true)
      expect(vnodeBlock.$key).toBe('foo')
      expect(vnodeBlock.vnode.key).toBe('foo')

      const componentBlock = vdom.mount(VDomChild, null, { key: 'bar' })
      expect(isInteropFragment(componentBlock)).toBe(true)
      expect(componentBlock.$key).toBe('bar')
      expect(componentBlock.vnode.key).toBe('bar')
    })

    test('preserves single slot vnode key on interop fragments', async () => {
      const key = ref('foo')

      const CompA = defineComponent({
        setup() {
          return () => h('div', 'A')
        },
      })
      const CompB = defineComponent({
        setup() {
          return () => h('div', 'B')
        },
      })
      const current = shallowRef<any>(CompA)

      const VaporChild = defineVaporComponent({
        setup() {
          return createSlot('default') as any
        },
      })

      const Parent = defineComponent({
        setup() {
          return () =>
            h(VaporChild as any, null, {
              default: () => [h(current.value, { key: key.value })],
            })
        },
      })

      const app = createApp(Parent)
      app.use(vaporInteropPlugin)
      const vdom = (app._context as any).vdom
      const originalVdomSlot = vdom.slot
      let frag: any
      vdom.slot = (...args: any[]) => (frag = originalVdomSlot(...args))

      const host = document.createElement('div')
      app.mount(host)

      expect(frag.$key).toBe('_defaultfoo')

      key.value = 'bar'
      current.value = CompB
      await nextTick()

      expect(frag.$key).toBe('_defaultbar')
    })
  })

  describe('fragment nodes', () => {
    test('refreshes interop fragment nodes after component root updates', async () => {
      const show = ref(false)
      const VDomChild = defineComponent({
        setup() {
          return () =>
            show.value ? h('div', 'child') : createCommentVNode('v-if', true)
        },
      })

      const app = createApp({ render: () => null })
      app.use(vaporInteropPlugin)
      enableVdomInVapor()
      const vdom = (app._context as any).vdom
      const host = document.createElement('div')

      const frag = vdom.mount(VDomChild, null)
      insert(frag, host)

      expect(host.innerHTML).toBe('<!--v-if-->')
      expect(frag.nodes).toBeInstanceOf(Comment)

      show.value = true
      await nextTick()

      expect(host.innerHTML).toBe('<div>child</div>')
      expect(frag.nodes).toBeInstanceOf(HTMLDivElement)
    })

    test('refreshes vdom slot fragment nodes after child root updates', async () => {
      const show = ref(false)
      const VDomChild = defineComponent({
        setup() {
          return () =>
            show.value ? h('div', 'child') : createCommentVNode('v-if', true)
        },
      })

      const VaporChild = defineVaporComponent({
        setup() {
          return createSlot('default') as any
        },
      })

      const Parent = defineComponent({
        setup() {
          return () =>
            h(VaporChild as any, null, {
              default: () => [h(VDomChild)],
            })
        },
      })

      const app = createApp(Parent)
      app.use(vaporInteropPlugin)
      const vdom = (app._context as any).vdom
      const originalVdomSlot = vdom.slot
      let frag: any
      vdom.slot = (...args: any[]) => (frag = originalVdomSlot(...args))

      const host = document.createElement('div')
      app.mount(host)

      const calls: string[] = []
      frag.bu = [() => calls.push('beforeUpdate')]
      frag.u = [() => calls.push('updated')]

      const getNodes = () =>
        (Array.isArray(frag.nodes) ? frag.nodes : [frag.nodes]).filter(Boolean)

      expect(host.innerHTML).toBe('<!--v-if-->')
      expect(getNodes().some((n: Node) => n instanceof HTMLDivElement)).toBe(
        false,
      )

      show.value = true
      await nextTick()

      expect(host.innerHTML).toContain('<div>child</div>')
      expect(getNodes().some((n: Node) => n instanceof HTMLDivElement)).toBe(
        true,
      )
      expect(calls).toEqual(['beforeUpdate', 'updated'])
    })

    test('mounts vnode slot content after active fallback without reusing invalid vnode content', async () => {
      const show = ref(false)
      const childRef = ref<any>(null)
      const mounted = vi.fn()
      const unmounted = vi.fn()

      const VDomChild = defineComponent({
        setup() {
          onMounted(mounted)
          onUnmounted(unmounted)
          return () => h('div', 'child')
        },
      })

      const VaporChild = defineVaporComponent({
        setup() {
          return createSlot('default', null, () =>
            template('<span>fallback</span>')(),
          ) as any
        },
      })

      const Parent = defineComponent({
        setup() {
          return () =>
            h(VaporChild as any, null, {
              default: () =>
                show.value ? [h(VDomChild, { ref: childRef })] : [],
            })
        },
      })

      const app = createApp(Parent)
      app.use(vaporInteropPlugin)
      const root = document.createElement('div')
      app.mount(root)

      expect(root.innerHTML).toBe('<span>fallback</span>')
      expect(childRef.value).toBe(null)
      expect(mounted).not.toHaveBeenCalled()
      expect(unmounted).not.toHaveBeenCalled()

      show.value = true
      await nextTick()

      expect(root.innerHTML).toBe('<div>child</div>')
      expect(childRef.value).not.toBe(null)
      expect(mounted).toHaveBeenCalledTimes(1)
      expect(unmounted).not.toHaveBeenCalled()

      show.value = false
      await nextTick()

      expect(root.innerHTML).toBe('<span>fallback</span>')
      expect(childRef.value).toBe(null)
      expect(mounted).toHaveBeenCalledTimes(1)
      expect(unmounted).toHaveBeenCalledTimes(1)

      show.value = true
      await nextTick()

      expect(root.innerHTML).toBe('<div>child</div>')
      expect(childRef.value).not.toBe(null)
      expect(mounted).toHaveBeenCalledTimes(2)
      expect(unmounted).toHaveBeenCalledTimes(1)

      app.unmount()
      expect(childRef.value).toBe(null)
      expect(unmounted).toHaveBeenCalledTimes(2)
    })

    test('resolves fragment nodes for a vdom row rooted at a slot outlet', async () => {
      const VDomChild = defineComponent({
        setup(_, { slots }) {
          return () => renderSlot(slots, 'default')
        },
      })

      const { vdom, vapor } = await renderParity(
        {
          App: `<template><div><components.VDomChild v-for="i in data.list" :key="i"><p>{{ i }}</p></components.VDomChild></div></template>`,
        },
        () => ref({ list: [1, 2] }),
        async (data, root) => {
          data.value.list = [2, 1]
          await nextTick()
          expect(root.textContent).toBe('21')
          data.value.list = [1, 2, 3]
          await nextTick()
          expect(root.textContent).toBe('123')
          data.value.list = [3, 1]
        },
        { VDomChild },
      )

      expect(vdom.text).toBe('31')
      expect(vapor.text).toBe('31')
    })

    test('resolves a vdom component rendering a fragment without children', async () => {
      const Provider = defineComponent({
        setup(_, { slots }) {
          return () => h(Fragment, null, slots.default?.())
        },
      })

      const { vdom, vapor } = await renderParity(
        {
          App: `<template><div><b>before</b><components.Provider /><i>after</i></div></template>`,
        },
        () => ref(null),
        () => {},
        { Provider },
      )

      expect(stripAnchors(vdom.after)).toBe(
        '<div><b>before</b><i>after</i></div>',
      )
      expect(stripAnchors(vapor.after)).toBe(stripAnchors(vdom.after))
    })
  })

  describe('props', () => {
    test('should work if props are not provided', () => {
      const VaporChild = defineVaporComponent({
        props: {
          msg: String,
        },
        setup(_, { attrs }) {
          return [document.createTextNode(attrs.class || 'foo')]
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      expect(html()).toBe('foo')
    })

    test('should handle class prop when vapor renders vdom component', () => {
      const VDomChild = defineComponent({
        setup() {
          return () => h('div', { class: 'foo' })
        },
      })

      const VaporChild = defineVaporComponent({
        setup() {
          return createComponent(VDomChild as any, () => ({ class: 'bar' }))
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      expect(html()).toBe('<div class="foo bar"></div>')
    })

    test('should warn on invalid prop when vapor renders vdom component', async () => {
      const base = ref<unknown>('invalid')
      const VDomChild = defineComponent({
        props: {
          base: Number,
        },
        render: () => h('div'),
      })

      const VaporChild = defineVaporComponent(() =>
        createComponent(VDomChild as any, () => ({
          base: base.value,
        })),
      )

      define(() => h(VaporChild as any)).render()

      expect('type check failed for prop "base"').toHaveBeenWarnedTimes(1)

      base.value = 'still invalid'
      await nextTick()
      expect('type check failed for prop "base"').toHaveBeenWarnedTimes(2)
    })

    test('should not pass reserved props into vapor attrs on update', async () => {
      const msg = ref('foo')
      const onVnodeMounted = vi.fn()

      const VaporChild = defineVaporComponent({
        setup(_, { attrs }) {
          const n0 = template(' ')() as any
          renderEffect(() => {
            setText(
              n0,
              `${String(attrs.msg)}|${String('onVnodeMounted' in attrs)}`,
            )
          })
          return n0
        },
      })

      const { html } = define({
        setup() {
          return () =>
            h(VaporChild as any, {
              msg: msg.value,
              onVnodeMounted,
            })
        },
      }).render()

      expect(html()).toBe('foo|false')

      msg.value = 'bar'
      await nextTick()
      expect(html()).toBe('bar|false')
    })

    test('should invoke onVnodeMounted and onVnodeUnmounted', async () => {
      const VaporChild = defineVaporComponent({
        setup() {
          return template('<div>vapor</div>')()
        },
      })

      const show = ref(true)
      const vnodeMounted = vi.fn()
      const vnodeUnmounted = vi.fn()

      const { html } = define({
        setup() {
          return () =>
            show.value
              ? h(VaporChild as any, {
                  onVnodeMounted: vnodeMounted,
                  onVnodeUnmounted: vnodeUnmounted,
                })
              : null
        },
      }).render()
      await nextTick()

      expect(html()).toBe('<div>vapor</div>')
      expect(vnodeMounted).toHaveBeenCalledTimes(1)
      expect(vnodeUnmounted).toHaveBeenCalledTimes(0)

      show.value = false
      await nextTick()
      expect(vnodeUnmounted).toHaveBeenCalledTimes(1)
    })

    test('should invoke vnode and directive mount hooks in VDOM order', async () => {
      const calls: string[] = []
      const vCustom = {
        created: vi.fn(() => calls.push('directive created')),
        beforeMount: vi.fn(() => calls.push('directive beforeMount')),
        mounted: vi.fn(() => calls.push('directive mounted')),
      }

      const VaporChild = defineVaporComponent({
        setup() {
          return template('<div>vapor</div>')()
        },
      })

      const App = defineComponent({
        setup() {
          return () =>
            withDirectives(
              h(VaporChild as any, {
                onVnodeBeforeMount: () => calls.push('vnode beforeMount'),
                onVnodeMounted: () => calls.push('vnode mounted'),
              }),
              [[vCustom]],
            )
        },
      })

      const root = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin)
      app.mount(root)
      await nextTick()

      expect(calls).toEqual([
        'vnode beforeMount',
        'directive created',
        'directive beforeMount',
        'directive mounted',
        'vnode mounted',
      ])
    })

    test('should invoke vnode and directive unmount hooks in VDOM order', async () => {
      const calls: string[] = []
      const vCustom = {
        beforeUnmount: vi.fn(() => calls.push('directive beforeUnmount')),
        unmounted: vi.fn(() => calls.push('directive unmounted')),
      }

      const VaporChild = defineVaporComponent({
        setup() {
          return template('<div>vapor</div>')()
        },
      })

      const show = ref(true)
      const { html } = define({
        setup() {
          return () =>
            show.value
              ? withDirectives(
                  h(VaporChild as any, {
                    onVnodeBeforeUnmount: () =>
                      calls.push('vnode beforeUnmount'),
                    onVnodeUnmounted: () => calls.push('vnode unmounted'),
                  }),
                  [[vCustom]],
                )
              : null
        },
      }).render()

      expect(html()).toBe('<div>vapor</div>')

      show.value = false
      await nextTick()

      expect(calls).toEqual([
        'vnode beforeUnmount',
        'directive beforeUnmount',
        'directive unmounted',
        'vnode unmounted',
      ])
    })

    test('should invoke update hooks in VDOM order on normal updates', async () => {
      const msg = ref('foo')
      const calls: string[] = []

      const vCustom = {
        beforeUpdate: vi.fn(() => calls.push('directive beforeUpdate')),
        updated: vi.fn(() => calls.push('directive updated')),
      }

      const VaporChild = defineVaporComponent({
        props: {
          msg: String,
        },
        setup(props: any) {
          const n0 = template('<div> </div>', 1)() as any
          const x0 = child(n0) as any
          renderEffect(() => {
            setText(x0, props.msg)
          })
          return n0
        },
      })

      const App = defineComponent({
        setup() {
          return () =>
            withDirectives(
              h(VaporChild as any, {
                msg: msg.value,
                onVnodeBeforeUpdate: () => calls.push('vnode beforeUpdate'),
                onVnodeUpdated: () => calls.push('vnode updated'),
              }),
              [[vCustom]],
            )
        },
      })

      const root = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin)
      app.mount(root)

      msg.value = 'bar'
      await nextTick()

      expect(calls).toEqual([
        'vnode beforeUpdate',
        'directive beforeUpdate',
        'directive updated',
        'vnode updated',
      ])
    })

    test('should resolve inherited props when vapor renders a vdom component', () => {
      const VDomChild = defineComponent({
        extends: {
          props: {
            modelValue: { type: Boolean, default: false },
          },
        },
        setup(props: any, { attrs }) {
          return () =>
            h(
              'div',
              `${typeof props.modelValue}:${String(props.modelValue)}:${String('model-value' in attrs)}`,
            )
        },
      })
      const App = compile(
        `<template>
          <components.VDomChild :model-value="false" />
          <components.VDomChild />
        </template>`,
        ref(null),
        { VDomChild },
      )

      const { html } = define(App as any).render()

      expect(html()).toBe(
        '<div>boolean:false:false</div><div>boolean:false:false</div>',
      )
    })

    test('vnode props of a vdom component are a plain object', async () => {
      // e.g. Vuetify's useProxiedModel checks `vm.vnode.props?.hasOwnProperty()`
      const Field = defineComponent({
        props: ['modelValue'],
        setup(props) {
          const vm = getCurrentInstance()!
          expect(vm.vnode.props!.hasOwnProperty('modelValue')).toBe(true)
          expect(vm.vnode.props!.hasOwnProperty('onUpdate:modelValue')).toBe(
            true,
          )
          return () =>
            h(
              'i',
              `${props.modelValue}:${vm.vnode.props!.hasOwnProperty('modelValue')}:${vm.vnode.props!.hasOwnProperty('onUpdate:modelValue')}`,
            )
        },
      })
      const { vdom, vapor } = await renderParity(
        {
          App: `<template><components.Field v-model="data.n" /></template>`,
        },
        () => ref({ n: 1 }),
        async data => {
          data.value.n++
        },
        { Field },
      )
      expect(vdom.after).toBe('<i>2:true:true</i>')
      expect(vapor.after).toBe(vdom.after)
    })
  })

  describe('v-model', () => {
    test('basic work', async () => {
      const VaporChild = defineVaporComponent({
        props: {
          modelValue: {},
          modelModifiers: {},
        },
        emits: ['update:modelValue'],
        setup(__props) {
          const modelValue = useModel(__props, 'modelValue')

          const n0 = template('<h1> </h1>')() as any
          const n1 = template('<input>')() as any
          const x0 = child(n0) as any
          applyTextModel(
            n1,
            () => modelValue.value,
            _value => (modelValue.value = _value),
          )
          renderEffect(() => setText(x0, toDisplayString(modelValue.value)))
          return [n0, n1]
        },
      })

      const { html, host } = define({
        setup() {
          const msg = ref('foo')
          return () =>
            h(VaporChild as any, {
              modelValue: msg.value,
              'onUpdate:modelValue': (value: string) => {
                msg.value = value
              },
            })
        },
      }).render()

      expect(html()).toBe('<h1>foo</h1><input>')

      const inputEl = host.querySelector('input')!
      inputEl.value = 'bar'
      inputEl.dispatchEvent(new Event('input'))

      await nextTick()
      expect(html()).toBe('<h1>bar</h1><input>')
    })

    test('unbound model should keep its local value when the vdom parent re-renders', async () => {
      let setFromChild: () => void
      const VaporChild = defineVaporComponent({
        props: {
          text: { default: '' },
          textModifiers: {},
          n: {},
        },
        emits: ['update:text'],
        setup(__props) {
          const text = useModel(__props, 'text')
          setFromChild = () => (text.value = 'set by child')

          const n0 = template('<h1> </h1>')() as any
          const x0 = child(n0) as any
          renderEffect(() =>
            setText(x0, toDisplayString(text.value) + '|' + __props.n),
          )
          return n0
        },
      })

      const n = ref(0)
      const { html } = define({
        setup() {
          // the parent never binds `v-model:text`, it only passes `n`
          return () => h(VaporChild as any, { n: n.value })
        },
      }).render()

      expect(html()).toBe('<h1>|0</h1>')

      setFromChild!()
      await nextTick()
      expect(html()).toBe('<h1>set by child|0</h1>')

      n.value++
      await nextTick()
      expect(html()).toBe('<h1>set by child|1</h1>')
    })

    test('slot v-model should persist when switching vapor/vdom child', async () => {
      const VaporComp1 = defineVaporComponent({
        name: 'VaporComp1',
        setup() {
          return [document.createTextNode('comp1: '), createSlot('default')]
        },
      })

      const VDomComp2 = defineComponent({
        name: 'VDomComp2',
        setup(_, { slots }) {
          return () =>
            h('div', [
              'comp2: ',
              // vdom <slot/>
              renderSlot(slots, 'default'),
            ])
        },
      })

      const VaporParent = defineVaporComponent({
        name: 'VaporParent',
        props: {
          show: Boolean,
          modelValue: {},
          modelModifiers: {},
        },
        emits: ['update:modelValue'],
        setup(__props) {
          const modelValue = useModel(__props, 'modelValue')
          return createDynamicComponent(
            () => (__props.show ? VaporComp1 : VDomComp2),
            null,
            {
              default: () => {
                const input = template('<input>')() as any
                applyTextModel(
                  input,
                  () => modelValue.value,
                  _value => (modelValue.value = _value),
                )
                return input
              },
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const show = ref(true)
      const msg = ref('')

      const { host } = define({
        setup() {
          return () =>
            h(VaporParent as any, {
              show: show.value,
              modelValue: msg.value,
              'onUpdate:modelValue': (value: string) => {
                msg.value = value
              },
            })
        },
      }).render()

      const input1 = host.querySelector('input')!
      input1.value = 'hello'
      input1.dispatchEvent(new Event('input'))
      await nextTick()
      expect(msg.value).toBe('hello')

      show.value = false
      await nextTick()

      const input2 = host.querySelector('input')!
      expect(input2.value).toBe('hello')
    })
  })

  describe('emit', () => {
    test('emit from vapor child to vdom parent', () => {
      const VaporChild = defineVaporComponent({
        emits: ['click'],
        setup(_, { emit }) {
          emit('click')
          return []
        },
      })

      const fn = vi.fn()
      define({
        setup() {
          return () => h(VaporChild as any, { onClick: fn })
        },
      }).render()

      // fn should be called once
      expect(fn).toHaveBeenCalledTimes(1)
    })
  })

  describe('directives', () => {
    test('apply v-show to vdom child', async () => {
      const VDomChild = {
        setup() {
          return () => h('div')
        },
      }

      const show = ref(false)
      const VaporChild = defineVaporComponent({
        setup() {
          const n1 = createComponent(VDomChild as any)
          applyVShow(n1, () => show.value)
          return n1
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      expect(html()).toBe('<div style="display: none;"></div>')

      show.value = true
      await nextTick()
      expect(html()).toBe('<div style=""></div>')
    })

    test('apply v-show transition to vdom child', async () => {
      let finishLeave: (() => void) | undefined
      const onBeforeEnter = vi.fn()
      const onEnter = vi.fn((_el: Element, done: () => void) => done())
      const onLeave = vi.fn((_el: Element, done: () => void) => {
        finishLeave = done
      })
      const data = ref({
        show: true,
        onBeforeEnter,
        onEnter,
        onLeave,
      })
      const VDomChild = compile(
        `<script setup>const text = 'Comp text'</script><template><div>{{ text }}</div></template>`,
        data,
        {},
        { vapor: false },
      )
      const App = compile(
        `<template>
          <Transition
            :css="false"
            @before-enter="data.onBeforeEnter"
            @enter="data.onEnter"
            @leave="data.onLeave"
          >
            <components.VDomChild v-show="data.show" />
          </Transition>
        </template>`,
        data,
        { VDomChild },
      )
      const { host } = define(App as any).render()
      document.body.appendChild(host)
      const el = host.querySelector('div')!

      data.value.show = false
      await nextTick()

      expect(onLeave).toHaveBeenCalledOnce()
      expect(el.style.display).toBe('')

      finishLeave!()
      expect(el.style.display).toBe('none')

      data.value.show = true
      await nextTick()

      expect(onBeforeEnter).toHaveBeenCalledOnce()
      expect(onEnter).toHaveBeenCalledOnce()
      expect(el.style.display).toBe('')
    })

    test('apply v-show to vapor child', async () => {
      const VaporChild = defineVaporComponent({
        setup() {
          return template('<div></div>', 1)()
        },
      })

      const show = ref(false)
      const App = defineComponent({
        setup() {
          return () =>
            h('div', null, [
              withDirectives(h(VaporChild as any), [[vShow, show.value]]),
            ])
        },
      })

      const root = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin)
      app.mount(root)

      expect(root.innerHTML).toBe(
        '<div><div style="display: none;"></div></div>',
      )

      show.value = true
      await nextTick()
      expect(root.innerHTML).toBe('<div><div style=""></div></div>')
    })

    test('apply v-show to vdom child whose root element is replaced', async () => {
      const data = ref({ b: true, show: false })
      const VDomChild = compile(
        `<script setup>const data = _data</script><template><div v-if="data.b">m</div><p v-else>p</p></template>`,
        data,
        {},
        { vapor: false },
      )
      const App = compile(
        `<template><components.VDomChild v-show="data.show" /></template>`,
        data,
        { VDomChild },
      )
      const { host } = define(App as any).render()
      expect(host.innerHTML).toBe('<div style="display: none;">m</div>')

      data.value.b = false
      await nextTick()
      expect(host.innerHTML).toBe('<p style="display: none;">p</p>')

      data.value.show = true
      await nextTick()
      expect(host.innerHTML).toBe('<p style="">p</p>')
    })

    test('apply vapor custom directive to vdom child', () => {
      const dir: VaporDirective = vi.fn(el => {
        ;(el as Element).setAttribute('data-custom', '')
      })
      const VDomChild = defineComponent({
        setup() {
          return () => h('div', 'vdom child')
        },
      })
      const App = compile(
        `<template><components.VDomChild v-custom /></template>`,
        ref(null),
        { VDomChild },
      )
      App.directives = { custom: dir }

      const { host } = define(App as any).render()
      const el = host.firstElementChild!

      expect(el).toBeInstanceOf(HTMLDivElement)
      expect(el.getAttribute('data-custom')).toBe('')
      expect(dir).toHaveBeenCalledOnce()
      expect(dir).toHaveBeenCalledWith(el, undefined, undefined, undefined)
    })

    test('re-resolve vapor custom directive when vdom child root changes', async () => {
      const teardown = vi.fn()
      const dir: VaporDirective = vi.fn(() => teardown)
      const tag = ref('div')
      const count = ref(0)
      const VDomChild = defineComponent({
        setup() {
          return () => h(tag.value, String(count.value))
        },
      })
      const App = compile(
        `<template><components.VDomChild v-custom /></template>`,
        ref(null),
        { VDomChild },
      )
      App.directives = { custom: dir }

      const { host } = define(App as any).render()
      expect(dir).toHaveBeenCalledOnce()

      count.value++
      await nextTick()
      expect(dir).toHaveBeenCalledOnce()
      expect(teardown).not.toHaveBeenCalled()

      tag.value = 'span'
      await nextTick()
      const el = host.firstElementChild!
      expect(el).toBeInstanceOf(HTMLSpanElement)
      expect(teardown).toHaveBeenCalledOnce()
      expect(dir).toHaveBeenCalledTimes(2)
      expect((dir as any).mock.calls[1][0]).toBe(el)
    })

    test('apply custom directive to vapor child', async () => {
      const vCustom = {
        created: vi.fn(),
        beforeMount: vi.fn(),
        mounted: vi.fn(),
        beforeUpdate: vi.fn(),
        updated: vi.fn(),
        beforeUnmount: vi.fn(),
        unmounted: vi.fn(),
      }

      const VaporChild = defineVaporComponent({
        setup() {
          return template('<div></div>', 1)()
        },
      })

      const count = ref(0)
      const App = defineComponent({
        setup() {
          return () =>
            h('div', null, [
              withDirectives(h(VaporChild as any), [[vCustom, count.value]]),
            ])
        },
      })

      const root = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin)
      app.mount(root)

      // root > div (App root) > div (VaporChild root)
      const el = root.querySelector('div')!.querySelector('div')!
      expect(vCustom.created).toHaveBeenCalledTimes(1)
      expect(vCustom.beforeMount).toHaveBeenCalledTimes(1)
      expect(vCustom.mounted).toHaveBeenCalledTimes(1)
      expect(vCustom.beforeUpdate).toHaveBeenCalledTimes(0)
      expect(vCustom.updated).toHaveBeenCalledTimes(0)

      expect(vCustom.created).toHaveBeenCalledWith(
        el,
        expect.objectContaining({ value: 0, oldValue: undefined }),
        expect.any(Object),
        null,
      )
      expect(vCustom.beforeMount).toHaveBeenCalledWith(
        el,
        expect.objectContaining({ value: 0, oldValue: undefined }),
        expect.any(Object),
        null,
      )
      expect(vCustom.mounted).toHaveBeenCalledWith(
        el,
        expect.objectContaining({ value: 0, oldValue: undefined }),
        expect.any(Object),
        null,
      )

      count.value++
      await nextTick()
      expect(vCustom.beforeUpdate).toHaveBeenCalledTimes(1)
      expect(vCustom.updated).toHaveBeenCalledTimes(1)

      expect(vCustom.beforeUpdate).toHaveBeenCalledWith(
        el,
        expect.objectContaining({ value: 1, oldValue: 0 }),
        expect.any(Object),
        expect.any(Object),
      )
      expect(vCustom.updated).toHaveBeenCalledWith(
        el,
        expect.objectContaining({ value: 1, oldValue: 0 }),
        expect.any(Object),
        expect.any(Object),
      )

      app.unmount()
      expect(vCustom.beforeUnmount).toHaveBeenCalledTimes(1)
      expect(vCustom.unmounted).toHaveBeenCalledTimes(1)

      expect(vCustom.beforeUnmount).toHaveBeenCalledWith(
        el,
        expect.objectContaining({ value: 1, oldValue: 0 }),
        expect.any(Object),
        null,
      )
      expect(vCustom.unmounted).toHaveBeenCalledWith(
        el,
        expect.objectContaining({ value: 1, oldValue: 0 }),
        expect.any(Object),
        null,
      )
    })

    test('warn on directive with non-element root vapor child', () => {
      const calls: string[] = []
      const vCustom = {
        created: () => calls.push('created'),
        beforeMount: () => calls.push('beforeMount'),
        mounted: () => calls.push('mounted'),
        beforeUpdate: () => calls.push('beforeUpdate'),
        updated: () => calls.push('updated'),
        beforeUnmount: () => calls.push('beforeUnmount'),
        unmounted: () => calls.push('unmounted'),
      }

      const VaporChild = defineVaporComponent({
        setup() {
          return [template('<div></div>')(), template('<div></div>')()]
        },
      })

      const App = defineComponent({
        setup() {
          return () =>
            h('div', null, [withDirectives(h(VaporChild as any), [[vCustom]])])
        },
      })

      const root = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin)
      app.mount(root)

      if (__DEV__) {
        expect(
          `Runtime directive used on component with non-element root node.`,
        ).toHaveBeenWarned()
      }
      expect(calls.length).toBe(0)
      app.unmount()
    })

    describe('follow the child render', () => {
      // `textContent` pins a hook to its side of the DOM change, `isConnected`
      // to its side of the insertion.
      const trace = (calls: string[]) =>
        Object.fromEntries(
          [
            'created',
            'beforeMount',
            'mounted',
            'beforeUpdate',
            'updated',
            'beforeUnmount',
            'unmounted',
          ].map(name => [
            name,
            (el: Element, binding: any) =>
              calls.push(
                `${name} ${el.tagName}[${el.textContent}]` +
                  `${el.isConnected ? '' : ' (detached)'} ` +
                  (name === 'beforeUpdate' || name === 'updated'
                    ? `${binding.oldValue}>${binding.value}`
                    : binding.value),
              ),
          ]),
        )

      // lets a settled async setup mount and flush
      const settle = async (resolve?: () => void) => {
        resolve && resolve()
        await new Promise(r => setTimeout(r))
        await nextTick()
      }

      const mountInBody = (render: () => any) => {
        const App = defineComponent({ setup: () => render })
        const root = document.createElement('div')
        document.body.appendChild(root)
        const app = createApp(App)
        app.use(vaporInteropPlugin)
        app.mount(root)
        return {
          root,
          done: () => {
            app.unmount()
            root.remove()
          },
        }
      }

      // Pins the vapor child to the vdom child (the control). `doomed` is the
      // one cell that cannot align: a vapor root is only known to be replaced
      // once the child has rendered, after its `beforeUpdate` already ran.
      const expectParity = async (
        run: (vapor: boolean) => Promise<string[]>,
        expected: string[],
        doomed?: string,
      ) => {
        const vdom = await run(false)
        expect(vdom).toEqual(expected)
        expect(await run(true)).toEqual(doomed ? [doomed, ...vdom] : vdom)
      }

      test('hooks interleave with vnode hooks and the child lifecycle', async () => {
        const run = async (vapor: boolean) => {
          const calls: string[] = []
          const data = ref({ n: 0, log: (hook: string) => calls.push(hook) })
          const Child = compile(
            `<script setup>
            import {
              onBeforeMount, onMounted, onBeforeUpdate, onUpdated,
              onBeforeUnmount, onUnmounted,
            } from 'vue'
            const data = _data
            onBeforeMount(() => data.value.log('child beforeMount'))
            onMounted(() => data.value.log('child mounted'))
            onBeforeUpdate(() => data.value.log('child beforeUpdate'))
            onUpdated(() => data.value.log('child updated'))
            onBeforeUnmount(() => data.value.log('child beforeUnmount'))
            onUnmounted(() => data.value.log('child unmounted'))
            </script><template><div>{{ data.n }}</div></template>`,
            data,
            {},
            { vapor },
          )
          const dir = trace(calls)
          const vnodeHook = (name: string) => () => calls.push(`vnode ${name}`)
          const { done } = mountInBody(() =>
            withDirectives(
              h(Child, {
                onVnodeBeforeMount: vnodeHook('beforeMount'),
                onVnodeMounted: vnodeHook('mounted'),
                onVnodeBeforeUpdate: vnodeHook('beforeUpdate'),
                onVnodeUpdated: vnodeHook('updated'),
                onVnodeBeforeUnmount: vnodeHook('beforeUnmount'),
                onVnodeUnmounted: vnodeHook('unmounted'),
              }),
              [[dir, 'v']],
            ),
          )
          // the parent never reads `n`, so only the child re-renders
          data.value.n++
          await nextTick()
          done()
          return calls
        }

        await expectParity(run, [
          'child beforeMount',
          'vnode beforeMount',
          'created DIV[0] (detached) v',
          'beforeMount DIV[0] (detached) v',
          'mounted DIV[0] v',
          'child mounted',
          'vnode mounted',
          'child beforeUpdate',
          'vnode beforeUpdate',
          'beforeUpdate DIV[0] v>v',
          'updated DIV[1] v>v',
          'child updated',
          'vnode updated',
          'vnode beforeUnmount',
          'child beforeUnmount',
          'beforeUnmount DIV[1] v',
          'unmounted DIV[1] (detached) v',
          'child unmounted',
          'vnode unmounted',
        ])
      })

      test('update hooks run when a nested root component updates itself', async () => {
        const run = async (vapor: boolean) => {
          const data = ref({ n: 0 })
          const Inner = compile(
            `<script setup>const data = _data</script>` +
              `<template><div>{{ data.n }}</div></template>`,
            data,
            {},
            { vapor },
          )
          const Child = compile(
            `<script setup>const components = _components</script>` +
              `<template><components.Inner/></template>`,
            data,
            { Inner },
            { vapor },
          )
          const calls: string[] = []
          const dir = trace(calls)
          const { done } = mountInBody(() =>
            withDirectives(h(Child), [[dir, 'v']]),
          )
          calls.length = 0
          data.value.n++
          await nextTick()
          const updates = calls.slice()
          done()
          return updates
        }

        await expectParity(run, [
          'beforeUpdate DIV[0] v>v',
          'updated DIV[1] v>v',
        ])
      })

      test('directives move to the new root element on a root switch', async () => {
        const run = async (vapor: boolean) => {
          const data = ref({ b: true })
          const Child = compile(
            `<script setup>const data = _data</script>` +
              `<template><div v-if="data.b">m</div><p v-else>p</p></template>`,
            data,
            {},
            { vapor },
          )
          const calls: string[] = []
          const dir = trace(calls)
          const { root, done } = mountInBody(() =>
            withDirectives(h(Child), [
              [vShow, false],
              [dir, 'v'],
            ]),
          )
          calls.length = 0
          data.value.b = false
          await nextTick()
          // v-show has to follow the root too, or the new one renders visible
          expect(root.innerHTML).toBe(
            `<p style="display: none;">p</p>${vapor ? '<!--if-->' : ''}`,
          )
          done()
          return calls
        }

        await expectParity(
          run,
          [
            'beforeUnmount DIV[m] v',
            'created P[p] (detached) v',
            'beforeMount P[p] (detached) v',
            'unmounted DIV[m] (detached) v',
            'mounted P[p] v',
            'beforeUnmount P[p] v',
            'unmounted P[p] (detached) v',
          ],
          'beforeUpdate DIV[m] v>v',
        )
      })

      test('the old root unmounts with the bindings it was mounted with', async () => {
        const run = async (vapor: boolean) => {
          const data = ref({})
          const Child = compile(
            `<script setup>const data = _data\n` +
              `const p = defineProps(['b'])</script>` +
              `<template><div v-if="p.b">m</div><p v-else>p</p></template>`,
            data,
            {},
            { vapor },
          )
          const calls: string[] = []
          const dir = trace(calls)
          const b = ref(true)
          // one parent render changes the binding value and swaps the root
          const { done } = mountInBody(() =>
            withDirectives(h(Child, { b: b.value }), [
              [dir, b.value ? 'old' : 'new'],
            ]),
          )
          calls.length = 0
          b.value = false
          await nextTick()
          done()
          return calls
        }

        await expectParity(
          run,
          [
            'beforeUnmount DIV[m] old',
            'created P[p] (detached) new',
            'beforeMount P[p] (detached) new',
            'unmounted DIV[m] (detached) old',
            'mounted P[p] new',
            'beforeUnmount P[p] new',
            'unmounted P[p] (detached) new',
          ],
          'beforeUpdate DIV[m] old>new',
        )
      })

      test('a parent update in the same tick does not invert the switch', async () => {
        const run = async (vapor: boolean) => {
          const data = ref({ b: true })
          const Child = compile(
            `<script setup>const data = _data\n` +
              `const p = defineProps(['n'])</script>` +
              `<template><div v-if="data.b">{{ p.n }}</div>` +
              `<p v-else>{{ p.n }}</p></template>`,
            data,
            {},
            { vapor },
          )
          const calls: string[] = []
          const dir = trace(calls)
          const n = ref(0)
          const { done } = mountInBody(() =>
            withDirectives(h(Child, { n: n.value }), [[dir, 'v']]),
          )
          calls.length = 0
          n.value++
          data.value.b = false
          await nextTick()
          done()
          return calls
        }

        // the root vnode type changed, so VDOM patches nothing and runs no
        // update hooks at all
        await expectParity(
          run,
          [
            'beforeUnmount DIV[0] v',
            'created P[1] (detached) v',
            'beforeMount P[1] (detached) v',
            'unmounted DIV[0] (detached) v',
            'mounted P[1] v',
            'beforeUnmount P[1] v',
            'unmounted P[1] (detached) v',
          ],
          'beforeUpdate DIV[0] v>v',
        )
      })

      test('a parent update queued after the switch updates the mounted root', async () => {
        const run = async (vapor: boolean) => {
          const n = ref(0)
          const data = ref({ b: true, bump: () => n.value++ })
          // writes parent state from setup, so the parent re-renders in the
          // same flush, after the root switch
          const Inner = compile(
            `<script setup>const data = _data; data.value.bump()</script>` +
              `<template><i>i</i></template>`,
            data,
            {},
            { vapor },
          )
          const Child = compile(
            `<script setup>const data = _data\n` +
              `const components = _components</script>` +
              `<template><div v-if="data.b">m</div>` +
              `<p v-else><components.Inner/></p></template>`,
            data,
            { Inner },
            { vapor },
          )
          const calls: string[] = []
          const dir = trace(calls)
          const { done } = mountInBody(() =>
            withDirectives(h(Child), [[dir, `v${n.value}`]]),
          )
          calls.length = 0
          data.value.b = false
          await nextTick()
          done()
          return calls
        }

        await expectParity(
          run,
          [
            'beforeUnmount DIV[m] v0',
            'created P[i] (detached) v0',
            'beforeMount P[i] (detached) v0',
            'beforeUpdate P[i] v0>v1',
            'unmounted DIV[m] (detached) v0',
            'mounted P[i] v1',
            'updated P[i] v0>v1',
            'beforeUnmount P[i] v1',
            'unmounted P[i] (detached) v1',
          ],
          'beforeUpdate DIV[m] v0>v0',
        )
      })

      test('directives come back with the latest bindings when an element root returns', async () => {
        const run = async (vapor: boolean) => {
          const data = ref({ b: true })
          const Child = compile(
            `<script setup>const data = _data</script>` +
              `<template><div v-if="data.b">m</div>` +
              `<template v-else>txt</template></template>`,
            data,
            {},
            { vapor },
          )
          const calls: string[] = []
          const dir = trace(calls)
          const v = ref('v0')
          const { done } = mountInBody(() =>
            withDirectives(h(Child), [[dir, v.value]]),
          )
          calls.length = 0
          data.value.b = false
          await nextTick()
          // the parent input changes while no element root hosts the bindings
          v.value = 'v1'
          await nextTick()
          data.value.b = true
          await nextTick()
          done()
          return calls
        }

        await expectParity(
          run,
          [
            'beforeUnmount DIV[m] v0',
            'unmounted DIV[m] (detached) v0',
            'created DIV[m] (detached) v1',
            'beforeMount DIV[m] (detached) v1',
            'mounted DIV[m] v1',
            'beforeUnmount DIV[m] v1',
            'unmounted DIV[m] (detached) v1',
          ],
          'beforeUpdate DIV[m] v0>v0',
        )
        if (__DEV__) {
          expect(
            `Runtime directive used on component with non-element root node.`,
          ).toHaveBeenWarned()
        }
      })

      test('directives mount before insertion once an async setup resolves', async () => {
        const run = async (vapor: boolean) => {
          let resolve!: () => void
          const data = ref<any>({ p: new Promise<void>(r => (resolve = r)) })
          const Child = compile(
            `<script setup>
            import { onBeforeMount, onMounted, onBeforeUnmount } from 'vue'
            const data = _data
            onMounted(() => data.value.log('child mounted'))
            await data.value.p
            // registered after the await, once the interop already looked
            onBeforeMount(() => data.value.log('child beforeMount'))
            onBeforeUnmount(() => data.value.log('child beforeUnmount'))
            </script><template><div>m</div></template>`,
            data,
            {},
            { vapor },
          )
          const calls: string[] = []
          data.value.log = (hook: string) => calls.push(hook)
          const dir = trace(calls)
          const visible = ref(false)
          const value = ref('v')
          const { root, done } = mountInBody(() =>
            h(Suspense, null, {
              default: () =>
                withDirectives(
                  h(Child, {
                    onVnodeMounted: () => calls.push('vnode mounted'),
                  }),
                  [
                    [vShow, visible.value],
                    [dir, value.value],
                  ],
                ),
              fallback: () => h('span', 'loading'),
            }),
          )
          expect(calls).toEqual([])
          // the bindings change while setup is pending
          visible.value = true
          value.value = 'w'
          await nextTick()
          await settle(resolve)
          expect(root.querySelector('div')!.style.display).toBe('')
          done()
          return calls
        }

        await expectParity(run, [
          'child beforeMount',
          'created DIV[m] (detached) w',
          'beforeMount DIV[m] (detached) w',
          // vnode mounted follows the mount the resolved setup completes
          'mounted DIV[m] w',
          'child mounted',
          'vnode mounted',
          'child beforeUnmount',
          'beforeUnmount DIV[m] w',
          'unmounted DIV[m] (detached) w',
        ])
      })

      test('vnode hooks of a pending async setup are the ones it mounts with', async () => {
        const run = async (vapor: boolean) => {
          let resolve!: () => void
          const data = ref({ p: new Promise<void>(r => (resolve = r)) })
          const Child = compile(
            `<script setup>const data = _data; await data.value.p</script>` +
              `<template><div>m</div></template>`,
            data,
            {},
            { vapor },
          )
          const calls: string[] = []
          const hooks = ref<Record<string, any>>({
            onVnodeBeforeMount: () => calls.push('beforeMount (initial)'),
            onVnodeMounted: () => calls.push('mounted (initial)'),
          })
          const { root, done } = mountInBody(() =>
            h(Suspense, null, {
              default: () => h(Child, hooks.value),
              fallback: () => h('span', 'loading'),
            }),
          )
          hooks.value = {
            onVnodeBeforeMount: () => calls.push('beforeMount (latest)'),
            onVnodeMounted: (vnode: VNode) =>
              calls.push(
                `mounted (latest) ${vnode.el === root.querySelector('div')}`,
              ),
          }
          await nextTick()
          await settle(resolve)
          done()
          return calls
        }

        await expectParity(run, [
          'beforeMount (latest)',
          'mounted (latest) true',
        ])
      })

      test('a vnode mounted hook added while setup is pending still runs', async () => {
        const run = async (vapor: boolean) => {
          let resolve!: () => void
          const data = ref({ p: new Promise<void>(r => (resolve = r)) })
          const Child = compile(
            `<script setup>const data = _data; await data.value.p</script>` +
              `<template><div>m</div></template>`,
            data,
            {},
            { vapor },
          )
          const calls: string[] = []
          const hooks = ref<Record<string, any>>({})
          const { done } = mountInBody(() =>
            h(Suspense, null, {
              default: () => h(Child, hooks.value),
              fallback: () => h('span', 'loading'),
            }),
          )
          hooks.value = { onVnodeMounted: () => calls.push('mounted') }
          await nextTick()
          await settle(resolve)
          done()
          return calls
        }

        await expectParity(run, ['mounted'])
      })

      test('directives unmount with a pending Suspense boundary', async () => {
        const run = async (vapor: boolean) => {
          const data = ref({ p: new Promise<void>(() => {}) })
          const Child = compile(
            `<script setup>const data = _data</script>` +
              `<template><div>m</div></template>`,
            data,
            {},
            { vapor },
          )
          const Pending = compile(
            `<script setup>const data = _data; await data.value.p</script>` +
              `<template><i>p</i></template>`,
            data,
            {},
            { vapor },
          )
          const calls: string[] = []
          const dir = trace(calls)
          const { done } = mountInBody(() =>
            h(Suspense, null, {
              default: () =>
                h('div', [withDirectives(h(Child), [[dir, 'v']]), h(Pending)]),
              fallback: () => h('span', 'loading'),
            }),
          )
          await nextTick()
          // the boundary never resolves: its own effect queue is discarded
          done()
          await nextTick()
          return calls
        }

        await expectParity(run, [
          'created DIV[m] (detached) v',
          'beforeMount DIV[m] (detached) v',
          'beforeUnmount DIV[m] (detached) v',
        ])
      })

      test('a kept-alive root keeps its directives across deactivation', async () => {
        const run = async (vapor: boolean) => {
          const data = ref({ view: 'A' })
          const A = compile(
            `<script setup>const data = _data</script>` +
              `<template><div style="display: flex">a</div></template>`,
            data,
            {},
            { vapor },
          )
          const B = compile(
            `<script setup>const data = _data</script>` +
              `<template><p>b</p></template>`,
            data,
            {},
            { vapor },
          )
          const Wrapper = compile(
            `<script setup>const data = _data\n` +
              `const components = _components</script>` +
              `<template><KeepAlive>` +
              `<component :is="components[data.view]"/>` +
              `</KeepAlive></template>`,
            data,
            { A, B },
            { vapor },
          )
          const calls: string[] = []
          const dir = trace(calls)
          const visible = ref(false)
          const { root, done } = mountInBody(() =>
            withDirectives(h(Wrapper), [
              [vShow, visible.value],
              [dir, 'v'],
            ]),
          )
          data.value.view = 'B'
          await nextTick()
          data.value.view = 'A'
          await nextTick()
          visible.value = true
          await nextTick()
          // v-show keeps the display it recorded on the first mount
          expect(root.querySelector('div')!.style.display).toBe('flex')
          done()
          return calls
        }

        const vdom = await run(false)
        expect(vdom).toEqual([
          'created DIV[a] (detached) v',
          'beforeMount DIV[a] (detached) v',
          'mounted DIV[a] v',
          // deactivation runs no hooks
          'created P[b] (detached) v',
          'beforeMount P[b] (detached) v',
          'mounted P[b] v',
          // reactivation patches the cached root
          'beforeUpdate DIV[a] v>v',
          'updated DIV[a] v>v',
          'beforeUpdate DIV[a] v>v',
          'updated DIV[a] v>v',
          'beforeUnmount P[b] (detached) v',
          'beforeUnmount DIV[a] v',
          'unmounted P[b] (detached) v',
          'unmounted DIV[a] (detached) v',
        ])
        // plus the doomed `beforeUpdate` before each switch
        const vapor = [...vdom]
        vapor.splice(3, 0, 'beforeUpdate DIV[a] v>v')
        vapor.splice(7, 0, 'beforeUpdate P[b] v>v')
        expect(await run(true)).toEqual(vapor)
      })

      test('an evicted kept-alive root unmounts its directives', async () => {
        const run = async (vapor: boolean) => {
          const data = ref({ view: 'A' })
          const views = ['A', 'B', 'C'].map(name =>
            compile(
              `<script setup>const data = _data</script>` +
                `<template><p>${name}</p></template>`,
              data,
              {},
              { vapor },
            ),
          )
          const Wrapper = compile(
            `<script setup>const data = _data\n` +
              `const components = _components</script>` +
              `<template><KeepAlive :max="2">` +
              `<component :is="components[data.view]"/>` +
              `</KeepAlive></template>`,
            data,
            { A: views[0], B: views[1], C: views[2] },
            { vapor },
          )
          const calls: string[] = []
          const dir = trace(calls)
          const { done } = mountInBody(() =>
            withDirectives(h(Wrapper), [[dir, 'v']]),
          )
          data.value.view = 'B'
          await nextTick()
          calls.length = 0
          // caching B evicts the deactivated A
          data.value.view = 'C'
          await nextTick()
          const evicted = calls.slice()
          done()
          return evicted
        }

        expect(await run(false)).toEqual([
          'beforeUnmount P[A] (detached) v',
          'created P[C] (detached) v',
          'beforeMount P[C] (detached) v',
          'unmounted P[A] (detached) v',
          'mounted P[C] v',
        ])
        // vapor KeepAlive prunes once the new branch is cached, after its
        // render
        expect(await run(true)).toEqual([
          'beforeUpdate P[B] v>v',
          'created P[C] (detached) v',
          'beforeMount P[C] (detached) v',
          'beforeUnmount P[A] (detached) v',
          'mounted P[C] v',
          'unmounted P[A] (detached) v',
        ])
      })

      // A and B log their own lifecycle next to the directive hooks, so the
      // trace pins which component each root goes with.
      const runKeptAlive = async (
        vapor: boolean,
        act: (
          data: Ref<any>,
          ctl: { visible: Ref<boolean>; value: Ref<string>; view: Ref<any> },
        ) => Promise<void>,
      ) => {
        const calls: string[] = []
        const data = ref({
          view: 'A',
          alt: false,
          ready: true,
          nested: false,
          local: 0,
          n: 0,
          log: (hook: string) => calls.push(hook),
        })
        const lifecycle = (name: string) =>
          `import { onBeforeUpdate, onUpdated, onBeforeUnmount, onUnmounted } from 'vue'\n` +
          `onBeforeUpdate(() => data.value.log('${name} beforeUpdate'))\n` +
          `onUpdated(() => data.value.log('${name} updated'))\n` +
          `onBeforeUnmount(() => data.value.log('${name} beforeUnmount'))\n` +
          `onUnmounted(() => data.value.log('${name} unmounted'))`
        // A's root: an element, another component, or nothing
        const Inner = compile(
          `<script setup>const data = _data</script>` +
            `<template><i>i{{ data.local || '' }}</i></template>`,
          data,
          {},
          { vapor },
        )
        const A = compile(
          `<script setup>const data = _data\n` +
            `const components = _components\n` +
            `const p = defineProps(['n'])\n${lifecycle('A')}</script>` +
            `<template><components.Inner v-if="data.nested && !data.alt"/>` +
            `<div v-else-if="data.ready && !data.alt" style="display: flex">` +
            `a{{ p.n }}{{ data.local || '' }}</div>` +
            `<section v-else-if="data.ready" style="display: grid">s{{ p.n }}</section>` +
            `</template>`,
          data,
          { Inner },
          { vapor },
        )
        const B = compile(
          `<script setup>const data = _data\n${lifecycle('B')}</script>` +
            `<template><p>b</p></template>`,
          data,
          {},
          { vapor },
        )
        // the view comes from the parent (a prop) or from the wrapper itself
        const Wrapper = compile(
          `<script setup>const data = _data\n` +
            `const components = _components\n` +
            `const p = defineProps(['view'])</script>` +
            `<template><KeepAlive>` +
            `<component :is="components[p.view || data.view]" :n="data.n"/>` +
            `</KeepAlive></template>`,
          data,
          { A, B },
          { vapor },
        )
        const dir = trace(calls)
        const visible = ref(false)
        const value = ref('v')
        const view = ref()
        const { root, done } = mountInBody(() =>
          withDirectives(h(Wrapper, { view: view.value }), [
            [vShow, visible.value],
            [dir, value.value],
          ]),
        )
        await act(data, { visible, value, view })
        const html = root.innerHTML
        done()
        return { calls, html }
      }

      test('a deactivated component keeps following its own root', async () => {
        const run = (vapor: boolean) =>
          runKeptAlive(vapor, async data => {
            data.value.view = 'B'
            await nextTick()
            data.value.log('--')
            data.value.alt = true
            await nextTick()
            data.value.log('--')
            data.value.view = 'A'
            await nextTick()
          })

        const vdom = await run(false)
        const vapor = await run(true)
        expect(vdom.html).toBe('<section style="display: none;">s0</section>')
        expect(vapor.html).toMatch(
          /^<section style="display: none;">s0<\/section>/,
        )
        expect(vdom.calls).toEqual([
          'created DIV[a0] (detached) v',
          'beforeMount DIV[a0] (detached) v',
          'mounted DIV[a0] v',
          'created P[b] (detached) v',
          'beforeMount P[b] (detached) v',
          'mounted P[b] v',
          '--',
          // A re-renders in the cache, with its root detached
          'A beforeUpdate',
          'beforeUnmount DIV[a0] (detached) v',
          'created SECTION[s0] (detached) v',
          'beforeMount SECTION[s0] (detached) v',
          'unmounted DIV[a0] (detached) v',
          'mounted SECTION[s0] (detached) v',
          'A updated',
          '--',
          'A beforeUpdate',
          'beforeUpdate SECTION[s0] v>v',
          'updated SECTION[s0] v>v',
          'A updated',
          'B beforeUnmount',
          'beforeUnmount P[b] (detached) v',
          'A beforeUnmount',
          'beforeUnmount SECTION[s0] v',
          'unmounted P[b] (detached) v',
          'B unmounted',
          'unmounted SECTION[s0] (detached) v',
          'A unmounted',
        ])
        expect(vapor.calls).toEqual([
          'created DIV[a0] (detached) v',
          'beforeMount DIV[a0] (detached) v',
          'mounted DIV[a0] v',
          'beforeUpdate DIV[a0] v>v',
          'created P[b] (detached) v',
          'beforeMount P[b] (detached) v',
          'mounted P[b] v',
          '--',
          'A beforeUpdate',
          // the doomed `beforeUpdate` again: A's render replaces its root
          'beforeUpdate DIV[a0] (detached) v>v',
          'beforeUnmount DIV[a0] (detached) v',
          'created SECTION[s0] (detached) v',
          'beforeMount SECTION[s0] (detached) v',
          'unmounted DIV[a0] (detached) v',
          'mounted SECTION[s0] (detached) v',
          'A updated',
          '--',
          'beforeUpdate P[b] v>v',
          // A has no new props, so vapor does not re-render it on reactivation
          'beforeUpdate SECTION[s0] v>v',
          'updated SECTION[s0] v>v',
          'B beforeUnmount',
          'beforeUnmount P[b] (detached) v',
          'A beforeUnmount',
          'beforeUnmount SECTION[s0] v',
          'unmounted P[b] (detached) v',
          'B unmounted',
          'unmounted SECTION[s0] (detached) v',
          'A unmounted',
        ])
      })

      test('a reactivated root updates once with the props it missed', async () => {
        const run = async (vapor: boolean) => {
          const { calls } = await runKeptAlive(vapor, async data => {
            data.value.view = 'B'
            await nextTick()
            data.value.n++
            await nextTick()
            data.value.log('--')
            data.value.view = 'A'
            await nextTick()
          })
          return calls.slice(
            calls.indexOf('--') + 1,
            calls.indexOf('B beforeUnmount'),
          )
        }

        expect(await run(false)).toEqual([
          'A beforeUpdate',
          'beforeUpdate DIV[a0] v>v',
          'updated DIV[a1] v>v',
          'A updated',
        ])
        // the reactivation patch runs before the render that commits the props
        expect(await run(true)).toEqual([
          'beforeUpdate P[b] v>v',
          'beforeUpdate DIV[a0] v>v',
          'A beforeUpdate',
          'updated DIV[a1] v>v',
          'A updated',
        ])
      })

      test('kept-alive roots unmount with their components', async () => {
        const run = async (vapor: boolean) => {
          const { calls } = await runKeptAlive(vapor, async data => {
            data.value.view = 'B'
            await nextTick()
            data.value.log('--')
          })
          return calls.slice(calls.indexOf('--') + 1)
        }

        await expectParity(run, [
          'A beforeUnmount',
          'beforeUnmount DIV[a0] (detached) v',
          'B beforeUnmount',
          'beforeUnmount P[b] v',
          'unmounted DIV[a0] (detached) v',
          'A unmounted',
          'unmounted P[b] (detached) v',
          'B unmounted',
        ])
      })

      test('a reactivated root receives the bindings it missed', async () => {
        const run = async (vapor: boolean) => {
          const { calls, html } = await runKeptAlive(
            vapor,
            async (data, { visible, value }) => {
              data.value.view = 'B'
              await nextTick()
              // both bindings change while A is deactivated
              visible.value = true
              value.value = 'w'
              await nextTick()
              data.value.log('--')
              data.value.view = 'A'
              await nextTick()
            },
          )
          expect(html).toMatch(/^<div style="display: flex;">a0<\/div>/)
          return calls.slice(
            calls.indexOf('--') + 1,
            calls.indexOf('B beforeUnmount'),
          )
        }

        expect(await run(false)).toEqual([
          'A beforeUpdate',
          'beforeUpdate DIV[a0] v>w',
          'updated DIV[a0] v>w',
          'A updated',
        ])
        expect(await run(true)).toEqual([
          'beforeUpdate P[b] w>w',
          'beforeUpdate DIV[a0] v>w',
          'updated DIV[a0] v>w',
        ])
      })

      // coverage guard: the reviewed hole did not reproduce on the previous
      // model, but nothing pinned it
      test('a root restored after an empty reactivation is the active root', async () => {
        const run = async (vapor: boolean) => {
          const { calls, html } = await runKeptAlive(
            vapor,
            async (data, { visible }) => {
              data.value.view = 'B'
              await nextTick()
              data.value.ready = false
              await nextTick()
              data.value.view = 'A'
              await nextTick()
              data.value.log('--')
              data.value.ready = true
              await nextTick()
              visible.value = true
              await nextTick()
            },
          )
          expect(html).toMatch(/^<div style="display: flex;">a0<\/div>/)
          return calls.slice(
            calls.indexOf('--') + 1,
            calls.indexOf('B beforeUnmount'),
          )
        }

        expect(await run(false)).toEqual([
          'A beforeUpdate',
          'created DIV[a0] (detached) v',
          'beforeMount DIV[a0] (detached) v',
          'mounted DIV[a0] v',
          'A updated',
          'A beforeUpdate',
          'beforeUpdate DIV[a0] v>v',
          'updated DIV[a0] v>v',
          'A updated',
        ])
        // vapor does not re-render A on the v-show change
        expect(await run(true)).toEqual([
          'A beforeUpdate',
          'created DIV[a0] (detached) v',
          'beforeMount DIV[a0] (detached) v',
          'mounted DIV[a0] v',
          'A updated',
          'beforeUpdate DIV[a0] v>v',
          'updated DIV[a0] v>v',
        ])
      })

      test('a deactivated component patches its root on its own update', async () => {
        const run = async (vapor: boolean) => {
          const { calls } = await runKeptAlive(vapor, async data => {
            data.value.view = 'B'
            await nextTick()
            data.value.log('--')
            data.value.local++
            await nextTick()
          })
          return calls.slice(
            calls.indexOf('--') + 1,
            calls.indexOf('A beforeUnmount'),
          )
        }

        await expectParity(run, [
          'A beforeUpdate',
          'beforeUpdate DIV[a0] (detached) v>v',
          'updated DIV[a01] (detached) v>v',
          'A updated',
        ])
      })

      test('a deactivated component swaps its root with the bindings it holds', async () => {
        const run = async (vapor: boolean) => {
          const { calls } = await runKeptAlive(
            vapor,
            async (data, { value }) => {
              data.value.view = 'B'
              await nextTick()
              // the parent moves on while A is deactivated
              value.value = 'w'
              await nextTick()
              data.value.log('--')
              data.value.alt = true
              await nextTick()
              data.value.log('--')
              data.value.view = 'A'
              await nextTick()
            },
          )
          return calls.slice(
            calls.indexOf('--') + 1,
            calls.indexOf('B beforeUnmount'),
          )
        }

        const vdom = await run(false)
        expect(vdom).toEqual([
          'A beforeUpdate',
          'beforeUnmount DIV[a0] (detached) v',
          'created SECTION[s0] (detached) v',
          'beforeMount SECTION[s0] (detached) v',
          'unmounted DIV[a0] (detached) v',
          'mounted SECTION[s0] (detached) v',
          'A updated',
          '--',
          'A beforeUpdate',
          'beforeUpdate SECTION[s0] v>w',
          'updated SECTION[s0] v>w',
          'A updated',
        ])
        expect(await run(true)).toEqual([
          'A beforeUpdate',
          'beforeUpdate DIV[a0] (detached) v>v',
          'beforeUnmount DIV[a0] (detached) v',
          'created SECTION[s0] (detached) v',
          'beforeMount SECTION[s0] (detached) v',
          'unmounted DIV[a0] (detached) v',
          'mounted SECTION[s0] (detached) v',
          'A updated',
          '--',
          'beforeUpdate P[b] w>w',
          'beforeUpdate SECTION[s0] v>w',
          'updated SECTION[s0] v>w',
        ])
      })

      test('a parent-driven switch leaves the deactivated root as it was', async () => {
        const run = async (vapor: boolean) => {
          const { calls } = await runKeptAlive(
            vapor,
            async (data, { value, view }) => {
              data.value.log('--')
              // one parent render switches the view and changes the binding
              view.value = 'B'
              value.value = 'w'
              await nextTick()
              data.value.local++
              await nextTick()
              view.value = 'A'
              await nextTick()
            },
          )
          return calls.slice(
            calls.indexOf('--') + 1,
            calls.indexOf('B beforeUnmount'),
          )
        }

        const vdom = await run(false)
        expect(vdom).toEqual([
          'created P[b] (detached) w',
          'beforeMount P[b] (detached) w',
          'mounted P[b] w',
          // A patches its root with the bindings it last received
          'A beforeUpdate',
          'beforeUpdate DIV[a0] (detached) v>v',
          'updated DIV[a01] (detached) v>v',
          'A updated',
          'A beforeUpdate',
          'beforeUpdate DIV[a01] v>w',
          'updated DIV[a01] v>w',
          'A updated',
        ])
        expect(await run(true)).toEqual([
          'beforeUpdate DIV[a0] v>w',
          'created P[b] (detached) w',
          'beforeMount P[b] (detached) w',
          'mounted P[b] w',
          'A beforeUpdate',
          'beforeUpdate DIV[a0] (detached) v>v',
          'updated DIV[a01] (detached) v>v',
          'A updated',
          'beforeUpdate P[b] w>w',
          'beforeUpdate DIV[a01] v>w',
          'updated DIV[a01] v>w',
        ])
      })

      test('a parent-driven switch leaves every deactivated component as it was', async () => {
        const run = async (vapor: boolean) => {
          const { calls } = await runKeptAlive(
            vapor,
            async (data, { value, view }) => {
              // A renders its root through Inner
              data.value.nested = true
              await nextTick()
              data.value.log('--')
              view.value = 'B'
              value.value = 'w'
              await nextTick()
              // A swaps its root in the cache: the new root must carry the
              // bindings A last received, not the ones B did
              data.value.alt = true
              await nextTick()
            },
          )
          return calls.slice(
            calls.indexOf('--') + 1,
            calls.findIndex(hook => hook.endsWith(' beforeUnmount')),
          )
        }

        const vdom = await run(false)
        expect(vdom).toEqual([
          'created P[b] (detached) w',
          'beforeMount P[b] (detached) w',
          'mounted P[b] w',
          'A beforeUpdate',
          'beforeUnmount I[i] (detached) v',
          'created SECTION[s0] (detached) v',
          'beforeMount SECTION[s0] (detached) v',
          'unmounted I[i] (detached) v',
          'mounted SECTION[s0] (detached) v',
          'A updated',
        ])
        expect(await run(true)).toEqual([
          'beforeUpdate I[i] v>w',
          'created P[b] (detached) w',
          'beforeMount P[b] (detached) w',
          'mounted P[b] w',
          'A beforeUpdate',
          'beforeUpdate I[i] (detached) v>v',
          'beforeUnmount I[i] (detached) v',
          'created SECTION[s0] (detached) v',
          'beforeMount SECTION[s0] (detached) v',
          'unmounted I[i] (detached) v',
          'mounted SECTION[s0] (detached) v',
          'A updated',
        ])
      })

      test('a deactivated component updates itself while the parent updates the active one', async () => {
        const run = async (vapor: boolean) => {
          const { calls } = await runKeptAlive(
            vapor,
            async (data, { value }) => {
              data.value.view = 'B'
              await nextTick()
              data.value.log('--')
              // same tick: the parent patches B, A re-renders in the cache
              value.value = 'w'
              data.value.local++
              await nextTick()
            },
          )
          return calls.slice(
            calls.indexOf('--') + 1,
            calls.indexOf('A beforeUnmount'),
          )
        }

        expect(await run(false)).toEqual([
          'B beforeUpdate',
          'beforeUpdate P[b] v>w',
          'A beforeUpdate',
          'beforeUpdate DIV[a0] (detached) v>v',
          'updated P[b] v>w',
          'B updated',
          'updated DIV[a01] (detached) v>v',
          'A updated',
        ])
        // B has no new props, so vapor does not re-render it
        expect(await run(true)).toEqual([
          'beforeUpdate P[b] v>w',
          'A beforeUpdate',
          'beforeUpdate DIV[a0] (detached) v>v',
          'updated P[b] v>w',
          'updated DIV[a01] (detached) v>v',
          'A updated',
        ])
      })

      test('bindings received while the root was empty survive a later deactivation', async () => {
        const run = async (vapor: boolean) => {
          const { calls } = await runKeptAlive(
            vapor,
            async (data, { value }) => {
              data.value.ready = false
              await nextTick()
              // A is active, with no element root, when the binding changes
              value.value = 'w'
              await nextTick()
              data.value.view = 'B'
              await nextTick()
              data.value.log('--')
              data.value.ready = true
              await nextTick()
            },
          )
          return calls.slice(
            calls.indexOf('--') + 1,
            calls.findIndex(hook => hook.endsWith(' beforeUnmount')),
          )
        }

        const vdom = await run(false)
        expect(vdom).toEqual([
          'A beforeUpdate',
          'created DIV[a0] (detached) w',
          'beforeMount DIV[a0] (detached) w',
          'mounted DIV[a0] (detached) w',
          'A updated',
        ])
        expect(await run(true)).toEqual(vdom)
      })

      test('a component deactivated by its parent still patches its own update in the same tick', async () => {
        const run = async (vapor: boolean) => {
          const { calls } = await runKeptAlive(vapor, async data => {
            data.value.log('--')
            // same tick: the wrapper switches A out, A re-renders itself
            data.value.view = 'B'
            data.value.local++
            await nextTick()
          })
          return calls.slice(
            calls.indexOf('--') + 1,
            calls.findIndex(hook => hook.endsWith(' beforeUnmount')),
          )
        }

        const vdom = await run(false)
        expect(vdom).toEqual([
          'created P[b] (detached) v',
          'beforeMount P[b] (detached) v',
          'A beforeUpdate',
          'beforeUpdate DIV[a0] (detached) v>v',
          'mounted P[b] v',
          'updated DIV[a01] (detached) v>v',
          'A updated',
        ])
        expect(await run(true)).toEqual([
          'beforeUpdate DIV[a0] v>v',
          'created P[b] (detached) v',
          'beforeMount P[b] (detached) v',
          'A beforeUpdate',
          'beforeUpdate DIV[a0] (detached) v>v',
          'mounted P[b] v',
          'updated DIV[a01] (detached) v>v',
          'A updated',
        ])
      })

      test('directives mount on a nested root once its async setup resolves', async () => {
        const run = async (vapor: boolean) => {
          let resolve!: () => void
          const calls: string[] = []
          const data = ref({
            p: new Promise<void>(r => (resolve = r)),
            log: (hook: string) => calls.push(hook),
          })
          const Inner = compile(
            `<script setup>
            import { onBeforeMount, onBeforeUnmount } from 'vue'
            const data = _data
            await data.value.p
            onBeforeMount(() => data.value.log('inner beforeMount'))
            onBeforeUnmount(() => data.value.log('inner beforeUnmount'))
            </script><template><div>i</div></template>`,
            data,
            {},
            { vapor },
          )
          // the wrapper itself is synchronous: its root is pending, not empty
          const Wrapper = compile(
            `<script setup>const components = _components</script>` +
              `<template><components.Inner/></template>`,
            data,
            { Inner },
            { vapor },
          )
          const dir = trace(calls)
          const value = ref('v')
          const { root, done } = mountInBody(() =>
            h(Suspense, null, {
              default: () =>
                withDirectives(h(Wrapper), [
                  [vShow, false],
                  [dir, value.value],
                ]),
              fallback: () => h('span', 'loading'),
            }),
          )
          expect(calls).toEqual([])
          value.value = 'w'
          await nextTick()
          await settle(resolve)
          expect(root.querySelector('div')!.style.display).toBe('none')
          value.value = 'x'
          await nextTick()
          done()
          return calls
        }

        // VDOM creates the root with its original bindings, then replays the
        // pending patch before mounted runs with the latest bindings.
        expect(await run(false)).toEqual([
          'inner beforeMount',
          'created DIV[i] (detached) v',
          'beforeMount DIV[i] (detached) v',
          'beforeUpdate DIV[i] v>w',
          'mounted DIV[i] w',
          'updated DIV[i] v>w',
          'beforeUpdate DIV[i] w>x',
          'updated DIV[i] w>x',
          'inner beforeUnmount',
          'beforeUnmount DIV[i] x',
          'unmounted DIV[i] (detached) x',
        ])
        // vapor mounts it with the bindings it last received
        expect(await run(true)).toEqual([
          'inner beforeMount',
          'created DIV[i] (detached) w',
          'beforeMount DIV[i] (detached) w',
          'mounted DIV[i] w',
          'beforeUpdate DIV[i] w>x',
          'updated DIV[i] w>x',
          'inner beforeUnmount',
          'beforeUnmount DIV[i] x',
          'unmounted DIV[i] (detached) x',
        ])
      })

      test('directives mount on a nested root once its async component loads', async () => {
        const run = async (vapor: boolean) => {
          let load!: (comp: any) => void
          const data = ref({})
          const Inner = compile(
            `<script setup>const data = _data</script>` +
              `<template><div>i</div></template>`,
            data,
            {},
            { vapor },
          )
          const loader = () => new Promise<any>(r => (load = r))
          const AsyncInner = vapor
            ? defineVaporAsyncComponent(loader)
            : defineAsyncComponent(loader)
          const Wrapper = compile(
            `<script setup>const components = _components</script>` +
              `<template><components.AsyncInner/></template>`,
            data,
            { AsyncInner },
            { vapor },
          )
          const calls: string[] = []
          const dir = trace(calls)
          const value = ref('v')
          const { root, done } = mountInBody(() =>
            withDirectives(h(Wrapper), [
              [vShow, false],
              [dir, value.value],
            ]),
          )
          expect(calls).toEqual([])
          value.value = 'w'
          await nextTick()
          load(Inner)
          await settle()
          expect(root.querySelector('div')!.style.display).toBe('none')
          value.value = 'x'
          await nextTick()
          done()
          return calls
        }

        await expectParity(run, [
          'created DIV[i] (detached) w',
          'beforeMount DIV[i] (detached) w',
          'mounted DIV[i] w',
          'beforeUpdate DIV[i] w>x',
          'updated DIV[i] w>x',
          'beforeUnmount DIV[i] x',
          'unmounted DIV[i] (detached) x',
        ])
      })

      test('a nested root torn down before its async setup settles renders once', async () => {
        const run = async (vapor: boolean) => {
          let resolve!: () => void
          const data = ref({
            show: true,
            p: new Promise<void>(r => (resolve = r)),
          })
          const Inner = compile(
            `<script setup>const data = _data; await data.value.p</script>` +
              `<template><div>i</div></template>`,
            data,
            {},
            { vapor },
          )
          const Wrapper = compile(
            `<script setup>const data = _data\n` +
              `const components = _components</script>` +
              `<template><components.Inner v-if="data.show"/></template>`,
            data,
            { Inner },
            { vapor },
          )
          const calls: string[] = []
          const dir = trace(calls)
          const { done } = mountInBody(() =>
            h(Suspense, null, {
              default: () => withDirectives(h(Wrapper), [[dir, 'v']]),
              fallback: () => h('span', 'loading'),
            }),
          )
          data.value.show = false
          await nextTick()
          await settle(resolve)
          done()
          return calls
        }

        // the wrapper's update waits for the pending root, so the torn-down
        // instance still renders when its setup settles, and that render is
        // torn down again
        expect(await run(false)).toEqual([
          'created DIV[i] (detached) v',
          'beforeMount DIV[i] (detached) v',
          'beforeUnmount DIV[i] v',
          'mounted DIV[i] (detached) v',
          'unmounted DIV[i] (detached) v',
        ])
        // vapor also reports the root replacement as an update, as it does
        // for a mounted root
        expect(await run(true)).toEqual([
          'created DIV[i] (detached) v',
          'beforeMount DIV[i] (detached) v',
          'beforeUpdate DIV[i] v>v',
          'beforeUnmount DIV[i] v',
          'mounted DIV[i] (detached) v',
          'unmounted DIV[i] (detached) v',
        ])
      })

      // vapor only: a vdom Transition renders a placeholder root while the
      // leave is pending, so the vdom child has no comparable sequence
      test('an out-in leave releases the old root once', async () => {
        const dones: (() => void)[] = []
        const data = ref({
          b: true,
          onLeave: (_el: Element, done: () => void) => dones.push(done),
        })
        const Child = compile(
          `<script setup>const data = _data</script>` +
            `<template><Transition mode="out-in" :css="false" @leave="data.onLeave">` +
            `<div v-if="data.b">m</div><p v-else>p</p></Transition></template>`,
          data,
        )
        const calls: string[] = []
        const dir = trace(calls)
        const { done } = mountInBody(() =>
          withDirectives(h(Child), [[dir, 'v']]),
        )
        calls.length = 0
        data.value.b = false
        await nextTick()
        // toggled again while the old root is still leaving
        data.value.b = true
        await nextTick()
        data.value.b = false
        await nextTick()
        dones.forEach(d => d())
        await nextTick()
        done()
        expect(calls).toEqual([
          'beforeUpdate DIV[m] v>v',
          'beforeUnmount DIV[m] v',
          'unmounted DIV[m] v',
          'created P[p] (detached) v',
          'beforeMount P[p] (detached) v',
          'mounted P[p] v',
          'beforeUnmount P[p] v',
          'unmounted P[p] (detached) v',
        ])
      })

      // the bindings a deferred `mounted` runs with
      const traceMount = (calls: string[]) => ({
        beforeUpdate: (_: Element, { value, oldValue }: any) =>
          calls.push(`beforeUpdate ${value} ${oldValue}`),
        mounted: (el: Element, { value, oldValue }: any, vnode: VNode) =>
          calls.push(
            `mounted ${el.tagName} ${value} ${oldValue} ${vnode.props!.id}`,
          ),
        updated: (_: Element, { value, oldValue }: any) =>
          calls.push(`updated ${value} ${oldValue}`),
      })

      test('mounted hook receives the latest binding after an update in the same flush', async () => {
        const run = async (vapor: boolean) => {
          const data = ref({ count: 0 })
          // an event emitted from setup updates the parent while it is mounting
          const Child = compile(
            `<script setup>
            const data = _data
            const emit = defineEmits(['setup'])
            emit('setup')
            </script>
            <template><div :id="data.count">d</div></template>`,
            data,
            {},
            { vapor },
          )
          const calls: string[] = []
          const dir = traceMount(calls)
          const show = ref(false)
          const { done } = mountInBody(() =>
            show.value
              ? withDirectives(
                  h(Child, {
                    id: data.value.count,
                    onSetup: () => data.value.count++,
                  }),
                  [[dir, data.value.count]],
                )
              : null,
          )
          show.value = true
          await nextTick()
          done()
          return calls
        }

        await expectParity(run, [
          'beforeUpdate 1 0',
          'mounted DIV 1 undefined 1',
          'updated 1 0',
        ])
      })

      test('mounted hook deferred by a pending Suspense receives the latest binding', async () => {
        const run = async (vapor: boolean) => {
          let resolve!: () => void
          const data = ref({
            count: 0,
            p: new Promise<void>(r => (resolve = r)),
          })
          const Child = compile(
            `<script setup>const data = _data</script>` +
              `<template><p :id="data.count">p</p></template>`,
            data,
            {},
            { vapor },
          )
          const Pending = compile(
            `<script setup>const data = _data; await data.value.p</script>` +
              `<template><i>p</i></template>`,
            data,
            {},
            { vapor },
          )
          const calls: string[] = []
          const dir = traceMount(calls)
          const { done } = mountInBody(() =>
            h(Suspense, null, {
              default: () =>
                h('div', [
                  withDirectives(h(Child, { id: data.value.count }), [
                    [dir, data.value.count],
                  ]),
                  h(Pending),
                ]),
              fallback: () => h('span', 'loading'),
            }),
          )
          // the pending branch re-renders before it is revealed
          data.value.count++
          await nextTick()
          expect(calls).toEqual(['beforeUpdate 1 0'])
          data.value.count++
          await nextTick()
          expect(calls).toEqual(['beforeUpdate 1 0', 'beforeUpdate 2 1'])
          await settle(resolve)
          done()
          return calls
        }

        await expectParity(run, [
          'beforeUpdate 1 0',
          'beforeUpdate 2 1',
          'mounted P 2 undefined 2',
          'updated 1 0',
          'updated 2 1',
        ])
      })

      test('pending mounted hooks use the bindings of their own root', async () => {
        const run = async (vapor: boolean) => {
          let resolve!: () => void
          const data = ref({
            editing: true,
            count: 0,
            p: new Promise<void>(r => (resolve = r)),
          })
          const Child = compile(
            `<script setup>const data = _data</script>
            <template>
              <div v-if="data.editing" :id="data.count">d</div>
              <p v-else :id="data.count">p</p>
            </template>`,
            data,
            {},
            { vapor },
          )
          const Pending = compile(
            `<script setup>const data = _data; await data.value.p</script>` +
              `<template><i>p</i></template>`,
            data,
            {},
            { vapor },
          )
          const calls: string[] = []
          const dir = traceMount(calls)
          const { done } = mountInBody(() =>
            h(Suspense, null, {
              default: () =>
                h('div', [
                  withDirectives(h(Child, { id: data.value.count }), [
                    [dir, data.value.count],
                  ]),
                  h(Pending),
                ]),
              fallback: () => h('span', 'loading'),
            }),
          )
          // the root is replaced, then the bindings the new root carries change
          data.value.editing = false
          await nextTick()
          data.value.count++
          await nextTick()
          await settle(resolve)
          done()
          return calls
        }

        await expectParity(
          run,
          [
            'beforeUpdate 1 0',
            'mounted DIV 0 undefined 0',
            'mounted P 1 undefined 1',
            'updated 1 0',
          ],
          'beforeUpdate 0 0',
        )
      })
    })

    test('should expose the latest vapor root element in updated hooks', async () => {
      const useAltRoot = ref(false)
      const updatedSpy = vi.fn((vnode: any) => {
        expect((vnode.el as Element).tagName).toBe('P')
      })

      const VaporChild = defineVaporComponent({
        props: {
          alt: Boolean,
        },
        setup(props: any) {
          return createIf(
            () => (props.alt ? 0 : 1),
            i =>
              i === 0
                ? template('<p>alt</p>')()
                : template('<div>base</div>')(),
            VaporIfFlags.CHAIN,
          )
        },
      })

      const App = defineComponent({
        setup() {
          return () =>
            h(VaporChild as any, {
              alt: useAltRoot.value,
              onVnodeUpdated: updatedSpy,
            })
        },
      })

      const root = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin)
      app.mount(root)

      useAltRoot.value = true
      await nextTick()

      expect(root.querySelector('p')).not.toBeNull()
      expect(updatedSpy).toHaveBeenCalledTimes(1)
    })
  })

  describe('slots', () => {
    test('basic', () => {
      const VDomChild = defineComponent({
        setup(_, { slots }) {
          return () => renderSlot(slots, 'default')
        },
      })

      const VaporChild = defineVaporComponent({
        setup() {
          return createComponent(
            VDomChild as any,
            null,
            {
              default: () => document.createTextNode('default slot'),
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      expect(html()).toBe('default slot')
    })

    test('does not expose Vapor dynamic slots marker to vdom slots', () => {
      const keys: string[][] = []
      const VDomChild = defineComponent({
        setup(_, { slots }) {
          return () => {
            keys.push(Object.keys(slots))
            return renderSlot(slots, 'default')
          }
        },
      })

      const VaporChild = defineVaporComponent({
        setup() {
          return createComponent(
            VDomChild as any,
            null,
            {
              default: () => document.createTextNode('static slot'),
              $: [
                () => ({
                  name: 'default',
                  fn: () => document.createTextNode('dynamic slot'),
                }),
              ],
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      expect(html()).toBe('dynamic slot')
      expect(keys).toEqual([['default']])
    })

    test('function rawSlots are normalized before mounting vdom component', () => {
      const VDomChild = defineComponent({
        setup(_, { slots }) {
          return () => h('div', null, slots.default!({ msg: 'default slot' }))
        },
      })

      const VaporChild = defineVaporComponent({
        setup() {
          return createComponent(
            VDomChild as any,
            null,
            (props: { msg: string }) => document.createTextNode(props.msg),
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      expect(html()).toBe('<div>default slot</div>')
    })

    test('normalizes raw VDOM slot function values passed to Vapor', async () => {
      const msg = ref('default slot')
      const VaporChild = defineVaporComponent(() => createSlot('default', null))

      const { html } = define({
        setup() {
          return () =>
            h(VaporChild as any, null, {
              default: () => h('span', msg.value),
            })
        },
      }).render()

      expect(html()).toBe('<span>default slot</span>')

      msg.value = 'updated'
      await nextTick()
      expect(html()).toBe('<span>updated</span>')
    })

    test('keeps normalized VDOM slot identity stable across Vapor updates', async () => {
      const tick = ref(0)
      const slot = () => h('span', 'default slot')
      const observedSlots: unknown[] = []

      const VaporChild = defineVaporComponent({
        setup() {
          const slots = useSlots()
          renderEffect(() => {
            observedSlots.push(slots.default)
          })
          return createSlot('default', null)
        },
      })

      const { html } = define({
        setup() {
          return () =>
            h(
              VaporChild as any,
              { tick: tick.value },
              {
                default: slot,
              },
            )
        },
      }).render()

      expect(html()).toBe('<span>default slot</span>')
      expect(observedSlots).toHaveLength(1)

      tick.value++
      await nextTick()

      expect(observedSlots).toHaveLength(2)
      expect(observedSlots[1]).toBe(observedSlots[0])
      // `tick` is an attr and the root is a slot outlet: vdom warns too
      expect('Extraneous non-props attributes (tick)').toHaveBeenWarned()
    })

    test('applies v-once to VDOM slot content passed to Vapor', async () => {
      const msg = ref('default slot')
      const VaporChild = defineVaporComponent(() =>
        createSlot('default', null, undefined, VaporSlotFlags.ONCE),
      )

      const { html } = define({
        setup() {
          return () =>
            h(VaporChild as any, null, {
              default: () => h('span', msg.value),
            })
        },
      }).render()

      expect(html()).toBe('<span>default slot</span>')

      msg.value = 'updated'
      await nextTick()
      expect(html()).toBe('<span>default slot</span>')
    })

    test('applies v-once to dynamic VDOM slot names passed to Vapor', async () => {
      const slotName = ref('one')
      const VaporChild = defineVaporComponent(() =>
        createSlot(() => slotName.value, null, undefined, VaporSlotFlags.ONCE),
      )

      const { html } = define({
        setup() {
          return () =>
            h(VaporChild as any, null, {
              one: () => h('span', 'one'),
              two: () => h('span', 'two'),
            })
        },
      }).render()

      expect(html()).toBe('<span>one</span>')

      slotName.value = 'two'
      await nextTick()
      expect(html()).toBe('<span>one</span>')
    })

    test('applies v-once when VDOM slot availability changes', async () => {
      const show = ref(true)
      const VaporChild = defineVaporComponent(() =>
        createSlot('default', null, undefined, VaporSlotFlags.ONCE),
      )

      const { html } = define({
        setup() {
          return () =>
            h(
              VaporChild as any,
              null,
              show.value ? { default: () => h('span', 'one') } : {},
            )
        },
      }).render()

      expect(html()).toBe('<span>one</span>')

      show.value = false
      await nextTick()
      expect(html()).toBe('<span>one</span>')
    })

    test('applies v-once to VDOM slot outlet fallback', async () => {
      const msg = ref('fallback')
      const VaporChild = defineVaporComponent(() =>
        createSlot(
          'default',
          null,
          () => {
            const n0 = template('<span> </span>')() as any
            const t0 = txt(n0) as any
            renderEffect(() => setText(t0, msg.value))
            return n0
          },
          VaporSlotFlags.ONCE,
        ),
      )

      const { html } = define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      expect(html()).toBe('<span>fallback</span>')

      msg.value = 'updated'
      await nextTick()
      expect(html()).toBe('<span>fallback</span>')
    })

    test('preserves VDOM child updates inside v-once slot content', async () => {
      let increment!: () => void
      const VDomChild = defineComponent({
        setup() {
          const count = ref(0)
          increment = () => count.value++
          return () => h('span', count.value)
        },
      })
      const VaporChild = defineVaporComponent(() =>
        createSlot('default', null, undefined, VaporSlotFlags.ONCE),
      )

      const { html } = define({
        setup() {
          return () =>
            h(VaporChild as any, null, {
              default: () => h(VDomChild),
            })
        },
      }).render()

      expect(html()).toBe('<span>0</span>')

      increment()
      await nextTick()
      expect(html()).toBe('<span>1</span>')
    })

    test('snapshots delayed slot prop reads inside v-once VDOM slot content', async () => {
      let increment!: () => void
      const label = ref('initial')
      const VDomChild = defineComponent({
        props: ['slotProps'],
        setup(props: any) {
          const count = ref(0)
          increment = () => count.value++
          return () => h('span', `${props.slotProps.label}:${count.value}`)
        },
      })
      const VaporChild = defineVaporComponent(() =>
        createSlot(
          'default',
          () => ({ label: label.value }),
          undefined,
          VaporSlotFlags.ONCE,
        ),
      )

      const { html } = define({
        setup() {
          return () =>
            h(VaporChild as any, null, {
              default: (slotProps: any) => h(VDomChild, { slotProps }),
            })
        },
      }).render()

      expect(html()).toBe('<span>initial:0</span>')

      label.value = 'updated'
      increment()
      await nextTick()
      expect(html()).toBe('<span>initial:1</span>')
    })

    test('preserves VDOM child updates inside v-once fallback', async () => {
      let increment!: () => void
      const label = ref('initial')
      const VDomChild = defineComponent({
        props: ['label'],
        setup(props) {
          const count = ref(0)
          increment = () => count.value++
          return () => h('span', `${props.label}:${count.value}`)
        },
      })
      const VaporChild = defineVaporComponent(() =>
        createSlot(
          'default',
          null,
          () =>
            createComponent(VDomChild as any, () => ({ label: label.value })),
          VaporSlotFlags.ONCE,
        ),
      )

      const { html } = define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      expect(html()).toBe('<span>initial:0</span>')

      label.value = 'updated'
      increment()
      await nextTick()
      expect(html()).toBe('<span>initial:1</span>')
    })

    test('preserves Vapor child updates inside v-once VDOM slot content', async () => {
      let increment!: () => void
      const VaporGrandChild = defineVaporComponent({
        setup() {
          const count = ref(0)
          increment = () => count.value++
          const n0 = template('<span> </span>')() as any
          const t0 = txt(n0) as any
          renderEffect(() => setText(t0, String(count.value)))
          return n0
        },
      })
      const VaporChild = defineVaporComponent(() =>
        createSlot('default', null, undefined, VaporSlotFlags.ONCE),
      )

      const { html } = define({
        setup() {
          return () =>
            h(VaporChild as any, null, {
              default: () => h(VaporGrandChild as any),
            })
        },
      }).render()

      expect(html()).toBe('<span>0</span>')

      increment()
      await nextTick()
      expect(html()).toBe('<span>1</span>')
    })

    test('preserves VDOM child local props passed to Vapor descendants inside v-once slot content', async () => {
      let increment!: () => void
      const VaporGrandChild = defineVaporComponent({
        props: ['count'],
        setup(props: any) {
          const n0 = template('<span> </span>')() as any
          const t0 = txt(n0) as any
          renderEffect(() => setText(t0, String(props.count)))
          return n0
        },
      })
      const VDomChild = defineComponent({
        setup() {
          const count = ref(0)
          increment = () => count.value++
          return () => h(VaporGrandChild as any, { count: count.value })
        },
      })
      const VaporChild = defineVaporComponent(() =>
        createSlot('default', null, undefined, VaporSlotFlags.ONCE),
      )

      const { html } = define({
        setup() {
          return () =>
            h(VaporChild as any, null, {
              default: () => h(VDomChild),
            })
        },
      }).render()

      expect(html()).toBe('<span>0</span>')

      increment()
      await nextTick()
      expect(html()).toBe('<span>1</span>')
    })

    test('keeps a VDOM component live inside v-once slot content regardless of nesting', async () => {
      const VdomMid = defineComponent({
        setup(_, { slots }) {
          return () => h('b', slots.default && slots.default())
        },
      })
      const Child = `<template><div><slot v-once/></div></template>`
      for (const content of [
        `<components.VdomMid>{{ data.msg }}</components.VdomMid>`,
        `<div><components.VdomMid>{{ data.msg }}</components.VdomMid></div>`,
      ]) {
        const { vdom, vapor } = await renderParity(
          {
            Child,
            App: `<template><components.Child>${content}</components.Child></template>`,
          },
          () => ref({ msg: 'a' }),
          data => {
            data.value.msg = 'b'
          },
          { VdomMid },
        )
        expect(vdom.text).toBe('b')
        expect(vapor.text).toBe('b')
      }
    })

    test('keeps VDOM-owned props live on Vapor descendants inside v-once slot content', async () => {
      let bump!: () => void
      const VdomMid = defineComponent({
        setup(_, { slots }) {
          const n = ref(0)
          bump = () => n.value++
          return () =>
            h('b', [n.value, slots.default && slots.default({ n: n.value })])
        },
      })
      const { vdom, vapor } = await renderParity(
        {
          Leaf: `<script setup>const props = defineProps(['n'])</script><template><i>{{ props.n }}</i></template>`,
          Child: `<template><div><slot v-once/></div></template>`,
          App: `<template><components.Child><div><components.VdomMid v-slot="{ n }"><components.Leaf :n="n"/></components.VdomMid></div></components.Child></template>`,
        },
        () => ref({}),
        () => bump(),
        { VdomMid },
      )
      expect(vdom.text).toBe('11')
      expect(vapor.text).toBe('11')
    })

    test('falls through to outlet fallback when vdom local fallback is invalidated or removed from VaporSlot', async () => {
      const mode = ref<'local' | 'empty' | 'none'>('local')
      const localText = ref('local fallback')
      const outletText = ref('outlet fallback')
      const localFallback = () =>
        mode.value === 'empty' ? [] : [h('div', localText.value)]

      const VDomOuterSlot = defineComponent({
        setup(_, { slots }) {
          return () =>
            renderSlot(slots, 'foo', {}, () => [h('section', outletText.value)])
        },
      })

      const VDomInnerSlot = defineComponent({
        setup(_, { slots }) {
          return () =>
            h(VDomOuterSlot, null, {
              foo: () => [
                renderSlot(
                  slots,
                  'bar',
                  {},
                  mode.value === 'none' ? undefined : localFallback,
                ),
              ],
              _: 3 /* FORWARDED */,
            })
        },
      })

      const VaporBridge = defineVaporComponent({
        setup() {
          return createComponent(
            VDomInnerSlot as any,
            null,
            {
              bar: () =>
                createSlot('bar', null, undefined, VaporSlotFlags.FORWARDED),
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const root = document.createElement('div')
      createVaporApp(VaporBridge).use(vaporInteropPlugin).mount(root)
      expect(root.innerHTML).toBe('<!--slot--><div>local fallback</div>')

      mode.value = 'empty'
      await nextTick()
      expect(root.innerHTML).toBe(
        '<!--slot--><section>outlet fallback</section>',
      )

      localText.value = 'stale local fallback'
      outletText.value = 'updated outlet fallback'
      await nextTick()
      expect(root.innerHTML).toBe(
        '<!--slot--><section>updated outlet fallback</section>',
      )

      mode.value = 'local'
      await nextTick()
      expect(root.innerHTML).toBe('<!--slot--><div>stale local fallback</div>')

      mode.value = 'none'
      await nextTick()
      expect(root.innerHTML).toBe(
        '<!--slot--><section>updated outlet fallback</section>',
      )
    })

    test('compiled vdom local fallback keeps outlet fallback clean across invalid updates', async () => {
      const data = ref({
        mode: 'local',
        outlet: 'outlet fallback',
      })
      const VDomOuterSlot = compile(
        `<script setup>const data = _data</script>
        <template>
          <slot name="foo"><section>{{ data.outlet }}</section></slot>
        </template>`,
        data,
        {},
        { vapor: false },
      )
      const VDomInnerSlot = compile(
        `<script setup>
          const data = _data
          const components = _components
        </script>
        <template>
          <components.VDomOuterSlot>
            <template #foo>
              <slot name="bar">
                <span v-if="data.mode === 'local'">local fallback</span>
                <template v-else-if="data.mode === 'empty-a'" />
                <template v-else-if="data.mode === 'empty-b'" />
              </slot>
            </template>
          </components.VDomOuterSlot>
        </template>`,
        data,
        { VDomOuterSlot },
        { vapor: false },
      )
      const VaporBridge = compile(
        `<template>
          <components.VDomInnerSlot>
            <template #bar><slot name="bar" /></template>
          </components.VDomInnerSlot>
        </template>`,
        data,
        { VDomInnerSlot },
      )

      const { html } = define({
        setup() {
          return () => h(VaporBridge as any)
        },
      }).render()

      expect(html()).toBe('<span>local fallback</span>')

      data.value.mode = 'empty-a'
      await nextTick()
      expect(html()).toBe('<section>outlet fallback</section>')

      data.value.mode = 'empty-b'
      await nextTick()
      expect(html()).toBe('<section>outlet fallback</section>')
    })

    test('preserves normalized VDOM slot functions passed to Vapor', async () => {
      const msg = ref('default slot')
      const VaporChild = defineVaporComponent(() => createSlot('default', null))

      const { html } = define({
        setup() {
          return () =>
            h(VaporChild as any, null, {
              default: withCtx(() => [h('span', msg.value)]),
            })
        },
      }).render()

      expect(html()).toBe('<span>default slot</span>')

      msg.value = 'updated'
      await nextTick()
      expect(html()).toBe('<span>updated</span>')
    })

    test('normalizes raw VDOM non-function slot values passed to Vapor', async () => {
      const msg = ref('default slot')
      const VaporChild = defineVaporComponent(() => createSlot('default', null))

      const { html } = define({
        setup() {
          return () =>
            h(VaporChild as any, null, {
              default: h('span', msg.value),
            })
        },
      }).render()

      expect(html()).toBe('<span>default slot</span>')

      msg.value = 'updated'
      await nextTick()
      expect(html()).toBe('<span>updated</span>')
    })

    test('normalizes raw VDOM array children as default Vapor slot', async () => {
      const msg = ref('default slot')
      const VaporChild = defineVaporComponent(() => createSlot('default', null))

      const { html } = define({
        setup() {
          return () => h(VaporChild as any, null, [h('span', msg.value)])
        },
      }).render()

      expect(html()).toBe('<span>default slot</span>')

      msg.value = 'updated'
      await nextTick()
      expect(html()).toBe('<span>updated</span>')
    })

    test('updates dynamically forwarded VDOM slot keys passed to Vapor', async () => {
      const mode = ref<'late' | 'both' | 'none'>('late')
      const Inner = defineVaporComponent(() => [
        createSlot('early', null),
        createSlot('late', null),
        template('<p>after</p>')(),
      ])
      const Forwarder = defineVaporComponent(() => {
        const slots = useSlots()
        return createComponent(Inner, null, {
          $: [
            createForSlots(
              () => slots,
              (_slot, name) => () => createSlot(() => name!.value),
              (_slot, name) => name,
            ) as any,
          ],
        })
      })

      const { html } = define({
        setup() {
          return () => {
            const slots: Record<string, () => any> = {}
            if (mode.value === 'both') {
              slots.early = () => h('span', 'early')
            }
            if (mode.value !== 'none') {
              slots.late = () => h('span', 'late')
            }
            return h(Forwarder as any, null, slots)
          }
        },
      }).render()

      expect(html()).toMatchInlineSnapshot(
        `"<!--slot--><span>late</span><!--slot--><p>after</p>"`,
      )

      mode.value = 'both'
      await nextTick()
      expect(html()).toMatchInlineSnapshot(
        `"<span>early</span><!--slot--><span>late</span><!--slot--><p>after</p>"`,
      )

      mode.value = 'none'
      await nextTick()
      expect(html()).toMatchInlineSnapshot(
        `"<!--slot--><!--slot--><p>after</p>"`,
      )
    })

    test('cloneVNode keeps vapor slot instances isolated across prop updates', async () => {
      const left = ref('left')
      const right = ref('right')

      const VDomChild = defineComponent({
        setup(_, { slots }) {
          return () => {
            const slotVNode = renderSlot(slots, 'default', { msg: left.value })
            return h('div', [
              cloneVNode(slotVNode, { key: 'left', msg: left.value }),
              cloneVNode(slotVNode, { key: 'right', msg: right.value }),
            ])
          }
        },
      })

      const VaporChild = defineVaporComponent({
        setup() {
          return createComponent(
            VDomChild as any,
            null,
            {
              default: (props: any) => {
                const span = document.createElement('span')
                renderEffect(() => {
                  span.textContent = props.msg
                })
                return span
              },
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const root = document.createElement('div')
      createApp(VaporChild as any)
        .use(vaporInteropPlugin)
        .mount(root)
      expect(root.innerHTML).toBe(
        '<div><span>left</span><span>right</span></div>',
      )

      left.value = 'left-2'
      await nextTick()
      expect(root.innerHTML).toBe(
        '<div><span>left-2</span><span>right</span></div>',
      )

      right.value = 'right-2'
      await nextTick()
      expect(root.innerHTML).toBe(
        '<div><span>left-2</span><span>right-2</span></div>',
      )
    })

    test('functional slot', () => {
      const VDomChild = defineComponent({
        setup(_, { slots }) {
          return () => createVNode(slots.default!)
        },
      })

      const VaporChild = defineVaporComponent({
        setup() {
          return createComponent(
            VDomChild as any,
            null,
            {
              default: () => document.createTextNode('default slot'),
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      expect(html()).toBe('default slot')
    })

    test('slots.default() direct invocation', () => {
      const VDomChild = defineComponent({
        setup(_, { slots }) {
          return () => h('div', null, slots.default!())
        },
      })

      const VaporChild = defineVaporComponent({
        setup() {
          return createComponent(
            VDomChild as any,
            null,
            {
              default: () => template('direct call slot')(),
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      expect(html()).toBe('<div>direct call slot</div>')
    })

    test('slots.default() delayed by VDOM child should not warn when vapor slot contains v-for', async () => {
      const data = ref(['Vue', 'Vapor'])

      const VDomClientOnly = defineComponent({
        setup(_, { slots }) {
          const show = ref(false)
          onMounted(() => {
            show.value = true
          })
          return () => h('section', null, show.value ? slots.default?.() : [])
        },
      })

      const VaporChild = compile(
        `<template>
          <components.VDomClientOnly>
            <span v-for="item in data" :key="item">{{ item }}</span>
          </components.VDomClientOnly>
        </template>`,
        data,
        {
          VDomClientOnly,
        },
      )

      const { html } = define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      expect(html()).toBe('<section></section>')

      await nextTick()

      expect(html()).toBe(
        '<section><span>Vue</span><span>Vapor</span><!--for--></section>',
      )
      expect(
        'createFor() can only be used inside setup()',
      ).not.toHaveBeenWarned()
    })

    test('slots.default() access should return a stable wrapper', () => {
      const VDomChild = defineComponent({
        setup(_, { slots }) {
          const first = slots.default
          const second = slots.default
          return () => h('div', String(first === second))
        },
      })

      const VaporChild = defineVaporComponent({
        setup() {
          return createComponent(
            VDomChild as any,
            null,
            {
              default: () => template('stable slot wrapper')(),
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      expect(html()).toBe('<div>true</div>')
    })

    test('slots.default() with slot props', () => {
      const VDomChild = defineComponent({
        setup(_, { slots }) {
          return () => h('div', null, slots.default!({ msg: 'hello' }))
        },
      })

      const VaporChild = defineVaporComponent({
        setup() {
          return createComponent(
            VDomChild as any,
            null,
            {
              default: (props: { msg: string }) => {
                const n0 = template('<span></span>')()
                n0.textContent = props.msg
                return [n0]
              },
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      expect(html()).toBe('<div><span>hello</span></div>')
    })

    test('slots.default() with falsy slot props should keep has/ownKeys semantics', () => {
      const VDomChild = defineComponent({
        setup(_, { slots }) {
          return () =>
            h('div', null, slots.default!({ flag: false, count: 0, text: '' }))
        },
      })

      const VaporChild = defineVaporComponent({
        setup() {
          return createComponent(
            VDomChild as any,
            null,
            {
              default: (props: Record<string, any>) => {
                const n0 = document.createTextNode(
                  `${'flag' in props}/${'count' in props}/${'text' in props}|` +
                    `${Object.keys(props).join(',')}|` +
                    `${String(props.flag)},${String(props.count)},${String(props.text)}`,
                )
                return [n0]
              },
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      expect(html()).toBe('<div>true/true/true|flag,count,text|false,0,</div>')
    })

    test('named slot with slots[name]() invocation', () => {
      const VDomChild = defineComponent({
        setup(_, { slots }) {
          return () =>
            h('div', null, [
              h('header', null, slots.header!()),
              h('main', null, slots.default!()),
              h('footer', null, slots.footer!()),
            ])
        },
      })

      const VaporChild = defineVaporComponent({
        setup() {
          return createComponent(
            VDomChild as any,
            null,
            {
              header: () => template('Header')(),
              default: () => template('Main')(),
              footer: () => template('Footer')(),
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      expect(html()).toBe(
        '<div><header>Header</header><main>Main</main><footer>Footer</footer></div>',
      )
    })

    test('slots.default() return directly', () => {
      const VDomChild = defineComponent({
        setup(_, { slots }) {
          return () => slots.default!()
        },
      })

      const VaporChild = defineVaporComponent({
        setup() {
          return createComponent(
            VDomChild as any,
            null,
            {
              default: () => template('direct return slot')(),
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      expect(html()).toBe('direct return slot')
    })

    test('rendering forwarding vapor slot', () => {
      const VDomChild = defineComponent({
        setup(_, { slots }) {
          return () => h('div', null, { default: slots.default })
        },
      })

      const VaporChild = defineVaporComponent({
        setup() {
          return createComponent(
            VDomChild as any,
            null,
            {
              default: () => template('forwarded slot')(),
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      expect(html()).toBe('<div>forwarded slot</div>')
    })

    test('dynamic slots via createForSlots should update in vdom child', async () => {
      const list = ref([0, 1, 2])

      const VDomChild = defineComponent({
        setup(_, { slots }) {
          return () => h('div', null, [renderSlot(slots, 'default')])
        },
      })

      const VaporParent = defineVaporComponent({
        setup() {
          return createComponent(VDomChild as any, null, {
            $: [
              createForSlots(
                () => list.value,
                value => () => {
                  const n = template('<span> </span>')() as Element
                  const t = txt(n) as Text
                  renderEffect(() => setText(t, toDisplayString(value.value)))
                  return n
                },
                () => 'default',
              ),
            ],
          })
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporParent as any)
        },
      }).render()

      // last-wins: shows last item
      expect(html()).toBe('<div><span>2</span></div>')

      list.value.push(3)
      await nextTick()
      expect(html()).toBe('<div><span>3</span></div>')

      list.value.pop()
      list.value.pop()
      await nextTick()
      expect(html()).toBe('<div><span>1</span></div>')
    })

    test('dynamic slots via createForSlots should update fragment slot in vdom child', async () => {
      const list = ref([0, 1, 2])

      const VDomChild = defineComponent({
        setup(_, { slots }) {
          return () => h('div', null, [renderSlot(slots, 'default')])
        },
      })

      const VaporParent = defineVaporComponent({
        setup() {
          return createComponent(VDomChild as any, null, {
            $: [
              createForSlots(
                () => list.value,
                value => () =>
                  createIf(
                    () => true,
                    () => {
                      const n = template('<span> </span>')() as Element
                      const t = txt(n) as Text
                      renderEffect(() =>
                        setText(t, toDisplayString(value.value)),
                      )
                      return n
                    },
                  ),
                () => 'default',
              ),
            ],
          })
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporParent as any)
        },
      }).render()

      expect(html()).toBe('<div><span>2</span></div>')

      list.value.push(3)
      await nextTick()
      expect(html()).toBe('<div><span>3</span></div>')

      list.value.pop()
      list.value.pop()
      await nextTick()
      expect(html()).toBe('<div><span>1</span></div>')
    })

    test('dynamic slot re-mount should stop stale effects from previous slot function', async () => {
      const list = ref([0, 1])
      const slotStates = new Map([
        [0, { text: ref('zero'), runs: vi.fn() }],
        [1, { text: ref('one'), runs: vi.fn() }],
        [2, { text: ref('two'), runs: vi.fn() }],
      ])

      const VDomChild = defineComponent({
        setup(_, { slots }) {
          return () => h('div', null, [renderSlot(slots, 'default')])
        },
      })

      const VaporParent = defineVaporComponent({
        setup() {
          return createComponent(VDomChild as any, null, {
            $: [
              createForSlots(
                () => list.value,
                value => () => {
                  const state = slotStates.get(value.value)!
                  const n = template('<span> </span>')() as Element
                  const t = txt(n) as Text
                  renderEffect(() => {
                    state.runs()
                    setText(t, state.text.value)
                  })
                  return n
                },
                () => 'default',
                value => value,
              ),
            ],
          })
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporParent as any)
        },
      }).render()

      const firstState = slotStates.get(1)!

      expect(html()).toBe('<div><span>one</span></div>')
      expect(firstState.runs).toHaveBeenCalledTimes(1)

      list.value.push(2)
      await nextTick()

      expect(html()).toBe('<div><span>two</span></div>')
      expect(firstState.runs).toHaveBeenCalledTimes(1)

      firstState.text.value = 'stale-one'
      await nextTick()

      expect(html()).toBe('<div><span>two</span></div>')
      expect(firstState.runs).toHaveBeenCalledTimes(1)
    })

    test('should stop vdom slot outlet effects after outlet unmount', async () => {
      const showOutlet = ref(true)
      const msg = ref('one')
      const track = vi.fn()

      const VaporChild = defineVaporComponent({
        setup() {
          return createIf(
            () => showOutlet.value,
            () => createSlot('default'),
          )
        },
      })

      const { html } = define({
        setup() {
          return () =>
            h(VaporChild as any, null, {
              default: () => {
                track()
                return [h('span', msg.value)]
              },
            })
        },
      }).render()

      expect(html()).toBe('<span>one</span>')
      expect(track).toHaveBeenCalledTimes(1)

      showOutlet.value = false
      await nextTick()
      expect(html()).toBe('<!--if-->')

      msg.value = 'two'
      await nextTick()

      expect(track).toHaveBeenCalledTimes(1)
      expect(html()).toBe('<!--if-->')
    })

    test('an unrelated owner re-render patches the vdom fallback in place', async () => {
      // the compiled fallback is a fresh closure per owner render; only a
      // fallback appearing or disappearing may re-resolve the chain
      const mount = (vapor: boolean) => {
        const data = ref({ tick: 0, show: false })
        const Child = compile(
          `<script setup>const data = _data</script>
          <template>
            <div><i>{{ data.tick }}</i><slot><p>fallback</p></slot></div>
          </template>`,
          data,
          {},
          { vapor: false },
        )
        const App = compile(
          `<script ${vapor ? 'vapor' : 'setup'}>const data = _data; const components = _components</script>
          <template>
            <components.Child><span v-if="data.show">content</span></components.Child>
          </template>`,
          data,
          { Child },
          { vapor },
        )
        const root = document.createElement('div')
        const app = vapor ? createVaporApp(App) : createApp(App)
        app.use(vaporInteropPlugin).mount(root)
        return { data, root, app }
      }
      const vdom = mount(false)
      const vapor = mount(true)
      expect(vdom.root.innerHTML).toBe('<div><i>0</i><p>fallback</p></div>')
      expect(stripAnchors(vapor.root.innerHTML)).toBe(vdom.root.innerHTML)
      const vdomFallback = vdom.root.querySelector('p')
      const vaporFallback = vapor.root.querySelector('p')

      vdom.data.value.tick++
      vapor.data.value.tick++
      await nextTick()
      expect(vdom.root.innerHTML).toBe('<div><i>1</i><p>fallback</p></div>')
      expect(stripAnchors(vapor.root.innerHTML)).toBe(vdom.root.innerHTML)
      expect(vdom.root.querySelector('p')).toBe(vdomFallback)
      expect(vapor.root.querySelector('p')).toBe(vaporFallback)

      vdom.app.unmount()
      vapor.app.unmount()
    })

    describe('vdom outlet fallback for a forwarded vapor slot', () => {
      // A vapor parent fills a chain of vdom components that forward its slot;
      // each vdom outlet on the chain must resolve its own fallback the way it
      // does under a vdom parent. Anchors are stripped for the comparison.
      const html = (root: HTMLElement) => stripAnchors(root.innerHTML)
      const vdomComponent = (
        data: any,
        template: string,
        components: Record<string, any> = {},
      ) =>
        compile(
          `<script setup>const data = _data; const components = _components</script>` +
            `<template>${template}</template>`,
          data,
          components,
          { vapor: false },
        )
      const mountBoth = (
        build: (data: any) => Record<string, any>,
        initial: Record<string, any>,
        content = `<span v-if="data.show">content</span>`,
      ) => {
        const mount = (vapor: boolean) => {
          const data = ref({ ...initial })
          const components = build(data)
          const App = compile(
            `<script ${vapor ? 'vapor' : 'setup'}>const data = _data; const components = _components</script>` +
              `<template><components.Wrapper>${content}</components.Wrapper></template>`,
            data,
            components,
            { vapor },
          )
          const root = document.createElement('div')
          const app = vapor ? createVaporApp(App) : createApp(App)
          app.use(vaporInteropPlugin).mount(root)
          return { data, root, app }
        }
        const vdom = mount(false)
        const vapor = mount(true)
        return {
          vdom,
          vapor,
          async set(patch: Record<string, any>) {
            Object.assign(vdom.data.value, patch)
            Object.assign(vapor.data.value, patch)
            await nextTick()
          },
          expect(expected: string) {
            expect(html(vdom.root)).toBe(expected)
            expect(html(vapor.root)).toBe(expected)
          },
          unmount() {
            vdom.app.unmount()
            vapor.app.unmount()
          },
        }
      }

      test.each([
        [
          'only the outermost outlet owns one',
          `<slot/>`,
          '<p>leaf fallback</p>',
        ],
        [
          'a nearer outlet owns one too',
          `<slot><i>inner fallback</i></slot>`,
          '<i>inner fallback</i>',
        ],
      ])(
        'resolves fallbacks forwarded through several vdom components, %s',
        async (_, innerOutlet, fallback) => {
          const t = mountBoth(
            data => {
              const Leaf = vdomComponent(
                data,
                `<slot><p>leaf fallback</p></slot>`,
              )
              const Inner = vdomComponent(
                data,
                `<components.Leaf>${innerOutlet}</components.Leaf>`,
                { Leaf },
              )
              const Wrapper = vdomComponent(
                data,
                `<components.Inner><slot/></components.Inner>`,
                { Inner },
              )
              return { Wrapper }
            },
            { show: false },
          )
          t.expect(fallback)
          await t.set({ show: true })
          t.expect('<span>content</span>')
          await t.set({ show: false })
          t.expect(fallback)
          t.unmount()
        },
      )

      test('resolves the outlet fallback of a slot forwarded inside a v-if fragment', async () => {
        const t = mountBoth(
          data => {
            const Inner = vdomComponent(
              data,
              `<slot><p>inner fallback</p></slot>`,
            )
            const Wrapper = vdomComponent(
              data,
              `<components.Inner><template v-if="data.forward"><slot/></template></components.Inner>`,
              { Inner },
            )
            return { Wrapper }
          },
          { forward: true, show: false },
        )
        t.expect('<p>inner fallback</p>')
        await t.set({ show: true })
        t.expect('<span>content</span>')
        // the outlet content turns into a plain comment: vdom renders the
        // fallback inline
        await t.set({ forward: false })
        t.expect('<p>inner fallback</p>')
        await t.set({ forward: true })
        t.expect('<span>content</span>')
        await t.set({ show: false })
        t.expect('<p>inner fallback</p>')
        t.unmount()
      })

      test.each([
        [
          'both',
          `<div><slot><p>A{{ data.tick }}</p></slot></div><div><slot><p>B{{ data.tick }}</p></slot></div>`,
          (tick: number) =>
            `<div><p>A${tick}</p></div><div><p>B${tick}</p></div>`,
        ],
        [
          'the first only',
          `<div><slot><p>A{{ data.tick }}</p></slot></div><div><slot/></div>`,
          (tick: number) => `<div><p>A${tick}</p></div><div></div>`,
        ],
        [
          'the second only',
          `<div><slot/></div><div><slot><p>B{{ data.tick }}</p></slot></div>`,
          (tick: number) => `<div></div><div><p>B${tick}</p></div>`,
        ],
      ])(
        'a cached slot rendered by two outlets, %s with a fallback',
        async (_, repeat, expected) => {
          // `v-once` keeps one vnode, which both outlets of the same render
          // are handed, and again on every later render
          const t = mountBoth(
            data => {
              const Repeat = vdomComponent(data, repeat)
              const Wrapper = vdomComponent(
                data,
                `<components.Repeat><slot v-once/></components.Repeat>`,
                { Repeat },
              )
              return { Wrapper }
            },
            { tick: 0, show: false },
          )
          t.expect(expected(0))
          await t.set({ tick: 1 })
          t.expect(expected(1))
          t.unmount()
        },
      )

      test('a cached outlet around the slot rendered by two outlets', async () => {
        // `v-once` keeps the outlet fragment the slot is forwarded in
        const t = mountBoth(
          data => {
            const Repeat = vdomComponent(
              data,
              `<div><slot/></div><div><slot><p>B{{ data.tick }}</p></slot></div>`,
            )
            const Mid = vdomComponent(
              data,
              `<components.Repeat><slot v-once/></components.Repeat>`,
              { Repeat },
            )
            const Wrapper = vdomComponent(
              data,
              `<components.Mid><slot/></components.Mid>`,
              { Mid },
            )
            return { Wrapper }
          },
          { tick: 0, show: false },
        )
        t.expect(`<div></div><div><p>B0</p></div>`)
        await t.set({ tick: 1 })
        t.expect(`<div></div><div><p>B1</p></div>`)
        t.unmount()
      })

      test('follows an outlet joining and leaving the chain across renders', async () => {
        // a valid sibling makes the outlet content stand on its own, so the
        // outlet only takes part in fallback resolution while the sibling is
        // gone
        const t = mountBoth(
          data => {
            const Inner = vdomComponent(
              data,
              `<slot><p>inner fallback</p></slot>`,
            )
            const Wrapper = vdomComponent(
              data,
              `<components.Inner><slot/><b v-if="data.aside">aside</b></components.Inner>`,
              { Inner },
            )
            return { Wrapper }
          },
          { aside: true, show: false },
        )
        t.expect('<b>aside</b>')
        await t.set({ aside: false })
        t.expect('<p>inner fallback</p>')
        await t.set({ aside: true })
        t.expect('<b>aside</b>')
        await t.set({ show: true })
        t.expect('<span>content</span><b>aside</b>')
        await t.set({ aside: false })
        t.expect('<span>content</span>')
        await t.set({ show: false })
        t.expect('<p>inner fallback</p>')
        t.unmount()
      })
    })
  })

  describe('provide / inject', () => {
    it('should inject value from vdom parent', async () => {
      const VaporChild = defineVaporComponent({
        setup() {
          const foo = inject('foo')
          const n0 = template(' ')() as any
          renderEffect(() => setText(n0, toDisplayString(foo)))
          return n0
        },
      })

      const value = ref('foo')
      const { html } = define({
        setup() {
          provide('foo', value)
          return () => h(VaporChild as any)
        },
      }).render()

      expect(html()).toBe('foo')

      value.value = 'bar'
      await nextTick()
      expect(html()).toBe('bar')
    })
  })

  describe('unmount', () => {
    function createVDomChild() {
      const data = ref({ show: true, inner: true, count: 0, list: ['x'] })
      const unmounted: string[] = []
      const connected: boolean[] = []
      const watched = vi.fn()
      const VDomChild = defineComponent({
        props: ['id'],
        setup(props) {
          const instance = currentInstance!
          onBeforeUnmount(() => {
            unmounted.push(`bum ${props.id}`)
            connected.push(instance.subTree!.el!.isConnected)
          })
          onUnmounted(() => unmounted.push(`um ${props.id}`))
          watch(
            () => data.value.count,
            () => watched(props.id),
          )
          return () => h('p', props.id)
        },
      })
      return { data, unmounted, connected, watched, VDomChild }
    }

    test('vdom components inside a removed element', async () => {
      const { data, unmounted, watched, VDomChild } = createVDomChild()
      const VaporRoot = compile(
        `<template><components.VDomChild id="d" /></template>`,
        data,
        { VDomChild },
      )
      const App = compile(
        `<template>
          <div v-if="data.show">
            <components.VDomChild id="a" />
            <components.VDomChild v-if="data.inner" id="b" />
            <components.VDomChild v-for="id in ['c']" :key="id" :id="id" />
            <components.VaporRoot />
            <component is="section"><components.VDomChild id="e" /></component>
            <TransitionGroup tag="ul">
              <components.VDomChild v-for="id in ['f']" :key="id" :id="id" />
            </TransitionGroup>
            <component :is="components.vnode" />
          </div>
        </template>`,
        data,
        { VDomChild, VaporRoot, vnode: h(VDomChild, { id: 'g' }) },
      )
      const { html } = define(App).render()
      expect(html()).toBe(
        '<div><p>a</p><p>b</p><p>c</p><!--for--><p>d</p>' +
          '<section><p>e</p></section><ul><p>f</p><!--for--></ul><p>g</p>' +
          '</div>',
      )
      data.value.count++
      await nextTick()
      expect(watched).toHaveBeenCalledTimes(7)

      data.value.show = false
      await nextTick()
      expect(html()).toBe('<!--if-->')
      expect(unmounted.sort()).toEqual([
        'bum a',
        'bum b',
        'bum c',
        'bum d',
        'bum e',
        'bum f',
        'bum g',
        'um a',
        'um b',
        'um c',
        'um d',
        'um e',
        'um f',
        'um g',
      ])

      data.value.count++
      await nextTick()
      expect(watched).toHaveBeenCalledTimes(7)
    })

    test('vdom components inside an element removed in the same tick as a watched change', async () => {
      const { data, unmounted, connected, watched, VDomChild } =
        createVDomChild()
      const App = compile(
        `<template>
          <div v-if="data.show">
            <components.VDomChild v-if="data.inner" id="a" />
          </div>
        </template>`,
        data,
        { VDomChild },
      )
      const { host, html } = define(App).render()
      document.body.appendChild(host)

      data.value.show = false
      data.value.count++
      await nextTick()
      expect(html()).toBe('<!--if-->')
      expect(unmounted).toEqual(['bum a', 'um a'])
      // unmounted before the element is removed, like vdom
      expect(connected).toEqual([true])
      expect(watched).not.toHaveBeenCalled()
    })

    test('vdom components in v-for rows cleared at once', async () => {
      const { data, unmounted, watched, VDomChild } = createVDomChild()
      const App = compile(
        `<template>
          <ul>
            <template v-for="id in data.list" :key="id">
              <components.VDomChild :id="id" /><i />
            </template>
          </ul>
        </template>`,
        data,
        { VDomChild },
      )
      const { html } = define(App).render()
      expect(html()).toBe('<ul><p>x</p><i></i><!--for--></ul>')

      data.value.list = []
      await nextTick()
      expect(html()).toBe('<ul><!--for--></ul>')
      expect(unmounted).toEqual(['bum x', 'um x'])

      data.value.count++
      await nextTick()
      expect(watched).not.toHaveBeenCalled()
    })

    test('vdom components inside an element on app unmount', async () => {
      const { data, unmounted, VDomChild } = createVDomChild()
      const App = compile(
        `<template><div><components.VDomChild id="a" /></div></template>`,
        data,
        { VDomChild },
      )
      const { app, html } = define(App).render()
      expect(html()).toBe('<div><p>a</p></div>')

      app.unmount()
      await nextTick()
      expect(unmounted).toEqual(['bum a', 'um a'])
    })

    test('vdom components inside an element on pending suspense unmount', async () => {
      const { data, unmounted, VDomChild } = createVDomChild()
      const AsyncChild = defineComponent({
        async setup() {
          await new Promise(() => {})
          return () => h('i')
        },
      })
      const VaporChild = compile(
        `<template>
          <div><components.VDomChild v-if="data.inner" id="a" /></div>
          <components.AsyncChild />
        </template>`,
        data,
        { VDomChild, AsyncChild },
      )
      const { app } = define({
        setup() {
          return () => h(Suspense, null, { default: () => h(VaporChild) })
        },
      }).render()

      app.unmount()
      await nextTick()
      expect(unmounted).toEqual(['bum a'])
    })

    test('vdom slot content inside a removed element', async () => {
      const { data, unmounted, watched, VDomChild } = createVDomChild()
      const VaporChild = compile(
        `<template>
          <div>
            <slot />
            <template v-if="data.inner"><slot name="inner" /></template>
          </div>
        </template>`,
        data,
      )
      const VaporRootSlot = compile(`<template><slot /></template>`, data)
      const { html } = define({
        setup() {
          return () =>
            data.value.show
              ? [
                  h(VaporChild, null, {
                    default: () => [h(VDomChild, { id: 'a' })],
                    inner: () => [h(VDomChild, { id: 'b' })],
                  }),
                  h(VaporRootSlot, null, {
                    default: () => [h(VDomChild, { id: 'c' })],
                  }),
                ]
              : null
        },
      }).render()
      expect(html()).toBe('<div><p>a</p><p>b</p></div><p>c</p>')
      data.value.count++
      await nextTick()
      expect(watched).toHaveBeenCalledTimes(3)

      data.value.show = false
      await nextTick()
      expect(html()).toBe('<!---->')
      expect(unmounted.sort()).toEqual([
        'bum a',
        'bum b',
        'bum c',
        'um a',
        'um b',
        'um c',
      ])

      data.value.count++
      await nextTick()
      expect(watched).toHaveBeenCalledTimes(3)
    })

    test('unmounts VDOM children in an embedded disabled teleport', async () => {
      const { data, unmounted, connected, watched, VDomChild } =
        createVDomChild()
      let finishLeave: (() => void) | undefined
      const onLeave = vi.fn((_el: Element, done: () => void) => {
        finishLeave = done
      })
      const target = document.createElement('div')
      target.id = 'vdom-unmount-target'
      document.body.appendChild(target)
      const App = compile(
        `<template>
          <Transition :css="false" @leave="components.onLeave">
            <div v-if="data.show">
              <Teleport to="#vdom-unmount-target" disabled>
                <components.VDomChild id="a" />
              </Teleport>
            </div>
          </Transition>
        </template>`,
        data,
        { VDomChild, onLeave },
      )
      const { host, app } = define(App).render()
      document.body.appendChild(host)
      const child = host.querySelector('p')!
      try {
        expect(child.textContent).toBe('a')

        data.value.show = false
        data.value.count++
        await nextTick()

        expect(unmounted).toEqual(['bum a', 'um a'])
        expect(connected).toEqual([true])
        expect(watched).not.toHaveBeenCalled()
        expect(onLeave).toHaveBeenCalledOnce()
        expect(child.isConnected).toBe(true)
        expect(target.childNodes).toHaveLength(0)

        finishLeave!()
        await nextTick()
        expect(child.isConnected).toBe(false)
        expect(host.textContent).toBe('')
      } finally {
        finishLeave?.()
        app.unmount()
        target.remove()
      }
    })

    test('unmounts slot fallback children before their elements are removed', async () => {
      const { data, unmounted, connected, watched, VDomChild } =
        createVDomChild()
      const Outlet = compile(
        `<template>
          <slot name="root">
            <section><components.VDomChild id="root" /></section>
          </slot>
          <div>
            <slot name="nested">
              <section>
                <components.VDomChild id="nested" />
                <span>{{ data.count }}</span>
              </section>
            </slot>
          </div>
        </template>`,
        data,
        { VDomChild },
      )
      const App = compile(
        `<template>
          <components.Outlet v-if="data.show">
            <template #root><i v-if="!data.inner" /></template>
            <template #nested><i v-if="!data.inner" /></template>
          </components.Outlet>
        </template>`,
        data,
        { Outlet },
      )
      const { host, app } = define(App).render()
      document.body.appendChild(host)
      const fallbackText = host.querySelector('span')!
      try {
        expect(host.textContent).toBe('rootnested0')

        data.value.show = false
        data.value.count++
        await nextTick()

        expect(unmounted).toEqual([
          'bum root',
          'bum nested',
          'um root',
          'um nested',
        ])
        expect(connected).toEqual([true, true])
        expect(watched).not.toHaveBeenCalled()
        expect(fallbackText.textContent).toBe('0')
        expect(host.textContent).toBe('')
      } finally {
        app.unmount()
      }
    })

    test('unmounts slot fallback children before exposing valid content', async () => {
      const { data, unmounted, connected, watched, VDomChild } =
        createVDomChild()
      const Outlet = compile(
        `<template>
          <slot><section><components.VDomChild id="fallback" /></section></slot>
        </template>`,
        data,
        { VDomChild },
      )
      const App = compile(
        `<template>
          <components.Outlet><i v-if="!data.inner">content</i></components.Outlet>
        </template>`,
        data,
        { Outlet },
      )
      const { host, app } = define(App).render()
      document.body.appendChild(host)
      try {
        expect(host.textContent).toBe('fallback')

        data.value.inner = false
        data.value.count++
        await nextTick()

        expect(unmounted).toEqual(['bum fallback', 'um fallback'])
        expect(connected).toEqual([true])
        expect(watched).not.toHaveBeenCalled()
        expect(host.textContent).toBe('content')
      } finally {
        app.unmount()
      }
    })

    test('cleans up fallbacks when VDOM replaces or removes a vapor slot', async () => {
      const { data, unmounted, connected, watched, VDomChild } =
        createVDomChild()
      const VDomHost = defineComponent({
        setup(_, { slots }) {
          return () =>
            data.value.show
              ? renderSlot(slots, 'default', {}, () => [
                  h(VDomChild, { id: 'vdom' }),
                ])
              : null
        },
      })
      const Outlet = compile(
        `<template>
          <components.VDomHost>
            <template v-if="data.list.length" #default>
              <div>
                <slot><section><components.VDomChild id="fallback" /></section></slot>
              </div>
            </template>
            <template v-else #default><i v-if="!data.inner" /></template>
          </components.VDomHost>
        </template>`,
        data,
        { VDomHost, VDomChild },
      )
      const App = compile(
        `<template>
          <components.Outlet><i v-if="!data.inner" /></components.Outlet>
        </template>`,
        data,
        { Outlet },
      )
      const { host, app } = define(App).render()
      document.body.appendChild(host)
      try {
        expect(host.textContent).toBe('fallback')

        data.value.list = []
        data.value.count++
        await nextTick()

        expect(unmounted).toEqual(['bum fallback', 'um fallback'])
        expect(connected).toEqual([true])
        expect(watched).not.toHaveBeenCalled()
        expect(host.textContent).toBe('vdom')

        data.value.list = ['x']
        data.value.count++
        await nextTick()

        expect(unmounted).toEqual([
          'bum fallback',
          'um fallback',
          'bum vdom',
          'um vdom',
        ])
        expect(connected).toEqual([true, true])
        expect(watched).not.toHaveBeenCalled()
        expect(host.textContent).toBe('fallback')

        data.value.show = false
        data.value.count++
        await nextTick()

        expect(unmounted).toEqual([
          'bum fallback',
          'um fallback',
          'bum vdom',
          'um vdom',
          'bum fallback',
          'um fallback',
        ])
        expect(connected).toEqual([true, true, true])
        expect(watched).not.toHaveBeenCalled()
        expect(host.textContent).toBe('')
      } finally {
        app.unmount()
      }
    })

    test('preserves interop slot fallback DOM until the enclosing leave finishes', async () => {
      const { data, unmounted, connected, watched, VDomChild } =
        createVDomChild()
      let finishLeave: (() => void) | undefined
      const onLeave = vi.fn((_el: Element, done: () => void) => {
        finishLeave = done
      })
      const Panel = compile(
        `<template>
          <Transition :css="false" @leave="components.onLeave">
            <div v-if="data.show">
              <slot>
                <components.VDomChild id="root" />
                <section>
                  <components.VDomChild id="nested" />
                  <span>{{ data.count }}</span>
                </section>
              </slot>
            </div>
          </Transition>
        </template>`,
        data,
        { VDomChild, onLeave },
      )
      const { host, app } = define({
        setup: () => () => h(Panel, null, { default: () => [] }),
      }).render()
      document.body.appendChild(host)
      const leavingElement = host.querySelector('div')!
      const fallbackElement = host.querySelector('section')!
      const fallbackText = host.querySelector('span')!
      try {
        expect(leavingElement.textContent).toBe('rootnested0')

        data.value.show = false
        data.value.count++
        await nextTick()

        expect(unmounted).toEqual([
          'bum nested',
          'bum root',
          'um nested',
          'um root',
        ])
        expect(connected).toEqual([true, true])
        expect(watched).not.toHaveBeenCalled()
        expect(onLeave).toHaveBeenCalledOnce()
        expect(leavingElement.isConnected).toBe(true)
        expect(fallbackElement.isConnected).toBe(true)
        expect(leavingElement.textContent).toBe('rootnested0')
        expect(fallbackText.textContent).toBe('0')

        finishLeave!()
        await nextTick()
        expect(leavingElement.isConnected).toBe(false)
        expect(fallbackElement.isConnected).toBe(false)
        expect(host.textContent).toBe('')
      } finally {
        finishLeave?.()
        app.unmount()
      }
    })

    test('preserves VDOM fallback DOM in a vapor slot during enclosing leave', async () => {
      const { data, unmounted, connected, watched, VDomChild } =
        createVDomChild()
      let finishLeave: (() => void) | undefined
      const onLeave = vi.fn((_el: Element, done: () => void) => {
        finishLeave = done
      })
      const VDomHost = defineComponent({
        setup(_, { slots }) {
          return () =>
            h('section', [
              renderSlot(slots, 'default', {}, () => [
                h(VDomChild, { id: 'fallback' }),
              ]),
            ])
        },
      })
      const App = compile(
        `<template>
          <Transition :css="false" @leave="components.onLeave">
            <div v-if="data.show">
              <components.VDomHost><i v-if="!data.inner" /></components.VDomHost>
            </div>
          </Transition>
        </template>`,
        data,
        { VDomHost, onLeave },
      )
      const { host, app } = define(App).render()
      document.body.appendChild(host)
      const fallback = host.querySelector('p')!
      try {
        data.value.show = false
        data.value.count++
        await nextTick()

        expect(unmounted).toEqual(['bum fallback', 'um fallback'])
        expect(connected).toEqual([true])
        expect(watched).not.toHaveBeenCalled()
        expect(onLeave).toHaveBeenCalledOnce()
        expect(fallback.isConnected).toBe(true)

        finishLeave!()
        await nextTick()
        expect(fallback.isConnected).toBe(false)
        expect(host.textContent).toBe('')
      } finally {
        finishLeave?.()
        app.unmount()
      }
    })

    test('cleans up empty interop fallback only when it is replaced', async () => {
      const data = ref({ content: false, count: 0 })
      const unmounted = vi.fn()
      const watched = vi.fn()
      const EmptyFallback = defineComponent({
        setup() {
          onUnmounted(unmounted)
          watch(() => data.value.count, watched)
          return () => null
        },
      })
      const Outlet = compile(
        `<template><slot><components.EmptyFallback /></slot></template>`,
        data,
        { EmptyFallback },
      )
      const App = compile(
        `<template>
          <components.Outlet><i v-if="data.content">content</i></components.Outlet>
        </template>`,
        data,
        { Outlet },
      )
      const { host, app } = define(App).render()
      try {
        expect(host.textContent).toBe('')
        data.value.count++
        await nextTick()
        expect(watched).toHaveBeenCalledOnce()
        expect(unmounted).not.toHaveBeenCalled()

        data.value.content = true
        data.value.count++
        await nextTick()
        expect(host.textContent).toBe('content')
        expect(watched).toHaveBeenCalledOnce()
        expect(unmounted).toHaveBeenCalledOnce()
      } finally {
        app.unmount()
      }
      expect(unmounted).toHaveBeenCalledOnce()
    })

    test('vdom roots of nested vapor components when vdom owns the removal', async () => {
      const { data, unmounted, watched, VDomChild } = createVDomChild()
      const VaporButton = compile(
        `<template><components.VDomChild v-bind="$attrs" /></template>`,
        data,
        { VDomChild },
      )
      const VaporButtons = compile(
        `<template>
          <components.VaporButton id="a" />
          <components.VaporButton id="b" />
        </template>`,
        data,
        { VaporButton },
      )
      const VDomLayout = defineComponent({
        setup(_, { slots }) {
          return () => h('div', slots.default!())
        },
      })
      const VDomPage = compile(
        `<script setup>const data = _data; const components = _components</script>
        <template><form v-if="data.show"><components.VaporButtons /></form></template>`,
        data,
        { VaporButtons },
        { vapor: false },
      )
      const App = compile(
        `<template>
          <components.VDomLayout v-if="data.show">
            <components.VaporButton id="c" />
          </components.VDomLayout>
          <components.VDomPage />
        </template>`,
        data,
        { VDomLayout, VaporButton, VDomPage },
      )
      const { html } = define(App).render()
      expect(html()).toBe('<div><p>c</p></div><form><p>a</p><p>b</p></form>')

      data.value.show = false
      await nextTick()
      expect(html()).toBe('<!--if--><!--v-if-->')
      expect(unmounted.sort()).toEqual([
        'bum a',
        'bum b',
        'bum c',
        'um a',
        'um b',
        'um c',
      ])

      data.value.count++
      await nextTick()
      expect(watched).not.toHaveBeenCalled()
    })

    function createUnmountOrder() {
      const calls: string[] = []
      const data = ref<any>({
        show: true,
        log: (s: string) => calls.push(s),
      })
      const components: Record<string, any> = {}
      // logs under its `id` prop, or its key
      const def = (key: string, template: string, vapor = true) =>
        (components[key] = compile(
          `<script setup>
            import { onBeforeUnmount, onUnmounted } from 'vue'
            const data = _data
            const components = _components
            const props = defineProps(['id'])
            const name = props.id || '${key}'
            onBeforeUnmount(() => data.value.log(name + ' bum'))
            onUnmounted(() => data.value.log(name + ' um'))
          </script>
          <template>${template}</template>`,
          data,
          components,
          { vapor },
        ))
      def('VDomChild', `<p>{{ id }}</p>`, false)
      def('Parent', `<components.VDomChild id="a" />`)
      def('Wrapper', `<components.Parent />`)
      def(
        'Multi',
        `<components.VDomChild id="a" />
        <components.VDomChild id="b" />`,
      )
      def('Branch', `<components.VDomChild v-if="data.show" id="a" />`)
      def('Outlet', `<slot />`)
      const render = (template: string, vapor: boolean) =>
        define(
          compile(
            `<script setup>const data = _data; const components = _components</script>
            <template>${template}</template>`,
            data,
            components,
            { vapor },
          ),
        ).render()
      return { calls, data, def, render }
    }

    const parentOrder = ['Parent bum', 'a bum', 'a um', 'Parent um']
    const wrapperOrder = [
      'Wrapper bum',
      'Parent bum',
      'a bum',
      'a um',
      'Parent um',
      'Wrapper um',
    ]

    describe.each([true, false])('vapor app: %s', vapor => {
      test.each([
        [
          'removed by v-if',
          `<components.Parent
          v-if="data.show"
          @vue:unmounted="data.log('vnode um')"
        />`,
          [...parentOrder, 'vnode um'],
        ],
        [
          'under another vapor component',
          `<components.Wrapper v-if="data.show" />`,
          wrapperOrder,
        ],
        [
          'inside a removed element',
          `<div v-if="data.show">
          <components.Wrapper />
        </div>`,
          wrapperOrder,
        ],
        [
          'several vdom roots',
          `<components.Multi v-if="data.show" />`,
          ['Multi bum', 'a bum', 'b bum', 'a um', 'b um', 'Multi um'],
        ],
        [
          'a vdom root in a branch',
          `<components.Branch v-if="data.show" />`,
          ['Branch bum', 'a bum', 'a um', 'Branch um'],
        ],
        [
          'vdom slot content at the root',
          `<components.Outlet v-if="data.show">
          <components.VDomChild id="a" />
        </components.Outlet>`,
          ['Outlet bum', 'a bum', 'a um', 'Outlet um'],
        ],
      ])(
        'vdom components at the block root unmount before their vapor parent: %s',
        async (_, template, order) => {
          const { calls, data, render } = createUnmountOrder()
          const { app, host } = render(template, vapor)
          data.value.show = false
          await nextTick()
          expect(calls).toEqual(order)
          expect(host.querySelector('p')).toBeNull()
          app.unmount()
        },
      )
    })

    test('vdom components at the block root unmount before their kept-alive vapor parent', async () => {
      const { calls, data, render } = createUnmountOrder()
      const { app } = render(
        `<KeepAlive>
          <components.Parent v-if="data.show" />
        </KeepAlive>`,
        true,
      )
      data.value.show = false
      await nextTick()
      expect(calls).toEqual([])
      app.unmount()
      await nextTick()
      expect(calls).toEqual(parentOrder)
    })

    test.each([true, false])(
      'vdom components at the block root leave after they unmount (vapor app: %s)',
      async vapor => {
        const { calls, data, render } = createUnmountOrder()
        let finishLeave: (() => void) | undefined
        const leaving: Element[] = []
        data.value.onLeave = (el: Element, done: () => void) => {
          leaving.push(el)
          finishLeave = done
        }
        const { app, host } = render(
          `<Transition :css="false" @leave="data.onLeave">
            <components.Wrapper v-if="data.show" />
          </Transition>`,
          vapor,
        )
        const el = host.querySelector('p')!
        data.value.show = false
        await nextTick()
        expect(calls).toEqual(wrapperOrder)
        expect(leaving).toEqual([el])
        expect(host.contains(el)).toBe(true)
        finishLeave!()
        expect(host.contains(el)).toBe(false)
        app.unmount()
      },
    )

    test('a vapor component discarded before it mounts leaves its vdom root alone', async () => {
      const { calls, data, def, render } = createUnmountOrder()
      data.value.onLeave = (_: Element, _done: () => void) => {}
      def(
        'Held',
        `<Transition mode="out-in" :css="false" @leave="data.onLeave">
          <slot><b>fallback</b></slot>
        </Transition>`,
      )
      const { app } = render(
        `<components.Held>
          <components.Parent v-if="!data.show" />
        </components.Held>`,
        true,
      )
      // rendered, and held while the fallback leaves
      data.value.show = false
      await nextTick()
      app.unmount()
      await nextTick()
      expect(calls).toEqual(['Held bum', 'Held um'])
    })

    test.each([true, false])(
      'a vdom root in a disabled Teleport leaves before the next branch enters (vapor app: %s)',
      async vapor => {
        const { data, def, render } = createUnmountOrder()
        const leaving: Element[] = []
        data.value.onLeave = (el: Element, done: () => void) => {
          leaving.push(el)
          done()
        }
        def(
          'Teleported',
          `<Teleport to="body" disabled>
            <p>teleported</p>
          </Teleport>`,
          false,
        )
        def('Holder', `<components.Teleported />`)
        const { app, host } = render(
          `<Transition mode="out-in" :css="false" @leave="data.onLeave">
            <components.Holder v-if="data.show" />
            <i v-else>next</i>
          </Transition>`,
          vapor,
        )
        const el = host.querySelector('p')!
        data.value.show = false
        await nextTick()
        await nextTick()
        expect(leaving).toEqual([el])
        expect(host.contains(el)).toBe(false)
        expect(host.querySelector('i')).not.toBeNull()
        app.unmount()
      },
    )

    test('vapor slot content at the root of a vdom component leaves with its vapor parent', async () => {
      const { data, def, render } = createUnmountOrder()
      let finishLeave: (() => void) | undefined
      const leaving: Element[] = []
      data.value.onLeave = (el: Element, done: () => void) => {
        leaving.push(el)
        finishLeave = done
      }
      def('VDomOutlet', `<slot />`, false)
      def(
        'Slotted',
        `<components.VDomOutlet>
          <b>content</b>
        </components.VDomOutlet>`,
      )
      const { app, host } = render(
        `<Transition :css="false" @leave="data.onLeave">
          <components.Slotted v-if="data.show" />
        </Transition>`,
        true,
      )
      const el = host.querySelector('b')!
      data.value.show = false
      await nextTick()
      expect(leaving).toEqual([el])
      expect(host.contains(el)).toBe(true)
      finishLeave!()
      expect(host.contains(el)).toBe(false)
      app.unmount()
      // vdom's, for the component rooted at the slot
      expect(`renders non-element root node`).toHaveBeenWarned()
    })

    describe.each([true, false])('vapor app: %s', vapor => {
      test.each([
        ['removed by v-if', `<components.Slotting v-if="data.show" />`],
        [
          'inside a removed element',
          `<div v-if="data.show">
          <components.Slotting />
        </div>`,
        ],
      ])(
        'vapor slot content of a vdom component unmounts after the vapor parent passing it: %s',
        async (_, template) => {
          const { calls, data, def, render } = createUnmountOrder()
          def('Kid', `<i>kid</i>`)
          def('VDomOutlet', `<slot />`, false)
          def(
            'Slotting',
            `<components.VDomOutlet>
            <components.Kid />
          </components.VDomOutlet>`,
          )
          const { app } = render(template, vapor)
          data.value.show = false
          await nextTick()
          expect(calls).toEqual([
            'Slotting bum',
            'VDomOutlet bum',
            'Kid bum',
            'Kid um',
            'VDomOutlet um',
            'Slotting um',
          ])
          app.unmount()
        },
      )
    })
  })

  describe('template ref', () => {
    it('useTemplateRef with vapor child', async () => {
      const VaporChild = defineVaporComponent({
        setup(_, { expose }) {
          const foo = ref('foo')
          expose({ foo })
          const n0 = template(' ')() as any
          renderEffect(() => setText(n0, toDisplayString(foo)))
          return n0
        },
      })

      let elRef: ShallowRef
      const { html } = define({
        setup() {
          elRef = useTemplateRef('el')
          return () => h(VaporChild as any, { ref: 'el' })
        },
      }).render()

      expect(html()).toBe('foo')

      elRef!.value.foo = 'bar'
      await nextTick()
      expect(html()).toBe('bar')
    })

    it('static ref with vapor child', async () => {
      const VaporChild = defineVaporComponent({
        setup(_, { expose }) {
          const foo = ref('foo')
          expose({ foo })
          const n0 = template(' ')() as any
          renderEffect(() => setText(n0, toDisplayString(foo)))
          return n0
        },
      })

      let elRef: ShallowRef
      const { html } = define({
        setup() {
          elRef = shallowRef()
          return { elRef }
        },
        render() {
          return h(VaporChild as any, { ref: 'elRef' })
        },
      }).render()

      expect(html()).toBe('foo')

      elRef!.value.foo = 'bar'
      await nextTick()
      expect(html()).toBe('bar')
    })

    it('dynamic component includes vdom component', async () => {
      const vdomRef = ref<any>(null)
      const VdomChild = defineComponent({
        setup(_, { expose }) {
          expose({ name: 'vdomChild' })
          return () => h('div', 'vdom child')
        },
      })

      const VaporChild = defineVaporComponent({
        setup() {
          return { vdomRef }
        },
        render() {
          const setRef = createTemplateRefSetter()
          const n0 = createDynamicComponent(() => VdomChild) as DynamicFragment
          setRef(n0, vdomRef, false, 'vdomRef')
          return n0
        },
      })

      define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      await nextTick()
      expect(vdomRef.value).toBeDefined()
      expect(vdomRef.value.name).toBe('vdomChild')
    })

    it('dynamic component includes vdom component should unmount with vapor branch', async () => {
      const show = ref(true)
      const unmounted = vi.fn()
      const VdomChild = defineComponent({
        setup() {
          onUnmounted(unmounted)
          return () => h('div', 'vdom child')
        },
      })

      const VaporChild = defineVaporComponent({
        setup() {
          return createIf(
            () => show.value,
            () => createDynamicComponent(() => VdomChild),
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      expect(html()).toContain('<div>vdom child</div>')

      show.value = false
      await nextTick()

      expect(unmounted).toHaveBeenCalledTimes(1)
      expect(html()).not.toContain('vdom child')
    })

    it('dynamic component includes vdom component should cleanup old ref', async () => {
      const VdomChild = defineComponent({
        setup(_, { expose }) {
          expose({ name: 'vdomChild' })
          return () => h('div', 'vdom child')
        },
      })

      const useA = ref(true)
      const refA = ref<any>(null)
      const refB = ref<any>(null)

      const VaporChild = defineVaporComponent({
        setup() {
          const setRef = createTemplateRefSetter()
          const n0 = createDynamicComponent(() => VdomChild) as DynamicFragment
          renderEffect(() => {
            setRef(n0, useA.value ? refA : refB, false, 'vdomRef')
          })
          return n0
        },
      })

      define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      await nextTick()
      expect(refA.value).toBeDefined()
      expect(refA.value.name).toBe('vdomChild')
      expect(refB.value).toBe(null)

      useA.value = false
      await nextTick()
      expect(refA.value).toBe(null)
      expect(refB.value).toBeDefined()
      expect(refB.value.name).toBe('vdomChild')
    })
  })

  describe('dynamic component', () => {
    it('dynamic component with vapor child', async () => {
      const VaporChild = defineVaporComponent({
        setup() {
          return template('<div>vapor child</div>')() as any
        },
      })

      const VdomChild = defineComponent({
        setup() {
          return () => h('div', 'vdom child')
        },
      })

      const view = shallowRef<any>(VaporChild)
      const { html } = define({
        setup() {
          return () => h(resolveDynamicComponent(view.value) as any)
        },
      }).render()

      expect(html()).toBe('<div>vapor child</div>')

      view.value = VdomChild
      await nextTick()
      expect(html()).toBe('<div>vdom child</div>')

      view.value = VaporChild
      await nextTick()
      expect(html()).toBe('<div>vapor child</div>')
    })

    describe('render VNodes', () => {
      it('should render VNode containing vapor component from VDOM slot', async () => {
        const VaporComp = defineVaporComponent({
          setup() {
            return template('<div>vapor comp</div>')() as any
          },
        })

        const RouterView = defineComponent({
          setup(_, { slots }) {
            return () => {
              const component = h(VaporComp as any)
              return slots.default!({ Component: component })
            }
          },
        })

        const App = defineVaporComponent({
          setup() {
            return createComponent(
              RouterView as any,
              null,
              {
                default: (slotProps: { Component: any }) => {
                  return createDynamicComponent(() => slotProps.Component)
                },
              },
              VaporComponentFlags.SINGLE_ROOT,
            )
          },
        })

        const { html } = define({
          setup() {
            return () => h(App as any)
          },
        }).render()

        expect(html()).toBe('<div>vapor comp</div>')
      })

      it('should render VNode containing vdom component from VDOM slot', async () => {
        const VdomComp = defineComponent({
          setup() {
            return () => h('div', 'vdom comp')
          },
        })

        const RouterView = defineComponent({
          setup(_, { slots }) {
            return () => {
              const component = h(VdomComp)
              return slots.default!({ Component: component })
            }
          },
        })

        const App = defineVaporComponent({
          setup() {
            return createComponent(
              RouterView as any,
              null,
              {
                default: (slotProps: { Component: any }) => {
                  return createDynamicComponent(() => slotProps.Component)
                },
              },
              VaporComponentFlags.SINGLE_ROOT,
            )
          },
        })

        const { html } = define({
          setup() {
            return () => h(App as any)
          },
        }).render()

        expect(html()).toBe('<div>vdom comp</div>')
      })

      it('should update when VNode changes', async () => {
        const VaporCompA = defineVaporComponent({
          setup() {
            return template('<div>vapor A</div>')() as any
          },
        })

        const VaporCompB = defineVaporComponent({
          setup() {
            return template('<div>vapor B</div>')() as any
          },
        })

        const current = shallowRef<any>(VaporCompA)

        const RouterView = defineComponent({
          setup(_, { slots }) {
            return () => {
              const component = h(current.value as any)
              return slots.default!({ Component: component })
            }
          },
        })

        const App = defineVaporComponent({
          setup() {
            return createComponent(
              RouterView as any,
              null,
              {
                default: (slotProps: { Component: any }) => {
                  return createDynamicComponent(() => slotProps.Component)
                },
              },
              VaporComponentFlags.SINGLE_ROOT,
            )
          },
        })

        const { html } = define({
          setup() {
            return () => h(App as any)
          },
        }).render()

        expect(html()).toBe('<div>vapor A</div>')
        current.value = VaporCompB
        await nextTick()
        expect(html()).toBe('<div>vapor B</div><!--dynamic-component-->')
      })

      describe('with VaporKeepAlive', () => {
        it('switch VNode with inner vapor components', async () => {
          const hooksA = {
            mounted: vi.fn(),
            activated: vi.fn(),
            deactivated: vi.fn(),
            unmounted: vi.fn(),
          }
          const hooksB = {
            mounted: vi.fn(),
            activated: vi.fn(),
            deactivated: vi.fn(),
            unmounted: vi.fn(),
          }

          const VaporCompA = defineVaporComponent({
            setup() {
              onMounted(() => hooksA.mounted())
              onActivated(() => hooksA.activated())
              onDeactivated(() => hooksA.deactivated())
              onUnmounted(() => hooksA.unmounted())
              return template('<div>vapor A</div>')() as any
            },
          })

          const VaporCompB = defineVaporComponent({
            setup() {
              onMounted(() => hooksB.mounted())
              onActivated(() => hooksB.activated())
              onDeactivated(() => hooksB.deactivated())
              onUnmounted(() => hooksB.unmounted())
              return template('<div>vapor B</div>')() as any
            },
          })

          const current = shallowRef<any>(VaporCompA)

          const RouterView = defineComponent({
            setup(_, { slots }) {
              return () => {
                const component = h(current.value as any)
                return slots.default!({ Component: component })
              }
            },
          })

          const App = defineVaporComponent({
            setup() {
              return createComponent(
                RouterView as any,
                null,
                {
                  default: (slotProps: { Component: any }) => {
                    return createComponent(VaporKeepAlive, null, {
                      default: () =>
                        createDynamicComponent(() => slotProps.Component),
                    })
                  },
                },
                VaporComponentFlags.SINGLE_ROOT,
              )
            },
          })

          const { html } = define({
            setup() {
              return () => h(App as any)
            },
          }).render()

          expect(html()).toBe('<div>vapor A</div>')
          // A: mounted + activated
          expect(hooksA.mounted).toHaveBeenCalledTimes(1)
          expect(hooksA.activated).toHaveBeenCalledTimes(1)
          expect(hooksA.deactivated).toHaveBeenCalledTimes(0)
          expect(hooksA.unmounted).toHaveBeenCalledTimes(0)

          current.value = VaporCompB
          await nextTick()
          expect(html()).toBe('<div>vapor B</div><!--dynamic-component-->')
          // A: deactivated (cached)
          expect(hooksA.deactivated).toHaveBeenCalledTimes(1)
          expect(hooksA.unmounted).toHaveBeenCalledTimes(0)
          // B: mounted + activated
          expect(hooksB.mounted).toHaveBeenCalledTimes(1)
          expect(hooksB.activated).toHaveBeenCalledTimes(1)

          current.value = VaporCompA
          await nextTick()
          expect(html()).toBe('<div>vapor A</div><!--dynamic-component-->')
          // B: deactivated (cached)
          expect(hooksB.deactivated).toHaveBeenCalledTimes(1)
          expect(hooksB.unmounted).toHaveBeenCalledTimes(0)
          // A: re-activated (not re-mounted)
          expect(hooksA.mounted).toHaveBeenCalledTimes(1)
          expect(hooksA.activated).toHaveBeenCalledTimes(2)
        })

        it('switch VNode with inner VDOM components', async () => {
          const hooksA = {
            mounted: vi.fn(),
            activated: vi.fn(),
            deactivated: vi.fn(),
            unmounted: vi.fn(),
          }
          const hooksB = {
            mounted: vi.fn(),
            activated: vi.fn(),
            deactivated: vi.fn(),
            unmounted: vi.fn(),
          }

          const VDOMCompA = defineComponent({
            setup() {
              onMounted(() => hooksA.mounted())
              onActivated(() => hooksA.activated())
              onDeactivated(() => hooksA.deactivated())
              onUnmounted(() => hooksA.unmounted())
              return () => h('div', 'vdom A')
            },
          })

          const VDOMCompB = defineComponent({
            setup() {
              onMounted(() => hooksB.mounted())
              onActivated(() => hooksB.activated())
              onDeactivated(() => hooksB.deactivated())
              onUnmounted(() => hooksB.unmounted())
              return () => h('div', 'vdom B')
            },
          })

          const current = shallowRef<any>(VDOMCompA)

          const RouterView = defineComponent({
            setup(_, { slots }) {
              return () => {
                const component = h(current.value as any)
                return slots.default!({ Component: component })
              }
            },
          })

          const App = defineVaporComponent({
            setup() {
              return createComponent(
                RouterView as any,
                null,
                {
                  default: (slotProps: { Component: any }) => {
                    return createComponent(VaporKeepAlive, null, {
                      default: () =>
                        createDynamicComponent(() => slotProps.Component),
                    })
                  },
                },
                VaporComponentFlags.SINGLE_ROOT,
              )
            },
          })

          const { html } = define({
            setup() {
              return () => h(App as any)
            },
          }).render()

          expect(html()).toBe('<div>vdom A</div>')
          // A: mounted + activated
          expect(hooksA.mounted).toHaveBeenCalledTimes(1)
          expect(hooksA.activated).toHaveBeenCalledTimes(1)
          expect(hooksA.deactivated).toHaveBeenCalledTimes(0)
          expect(hooksA.unmounted).toHaveBeenCalledTimes(0)

          current.value = VDOMCompB
          await nextTick()
          expect(html()).toBe('<div>vdom B</div><!--dynamic-component-->')
          // A: deactivated (cached)
          expect(hooksA.deactivated).toHaveBeenCalledTimes(1)
          expect(hooksA.unmounted).toHaveBeenCalledTimes(0)
          // B: mounted + activated
          expect(hooksB.mounted).toHaveBeenCalledTimes(1)
          expect(hooksB.activated).toHaveBeenCalledTimes(1)

          current.value = VDOMCompA
          await nextTick()
          expect(html()).toBe('<div>vdom A</div><!--dynamic-component-->')
          // B: deactivated (cached)
          expect(hooksB.deactivated).toHaveBeenCalledTimes(1)
          expect(hooksB.unmounted).toHaveBeenCalledTimes(0)
          // A: re-activated (not re-mounted)
          expect(hooksA.mounted).toHaveBeenCalledTimes(1)
          expect(hooksA.activated).toHaveBeenCalledTimes(2)
        })

        it('unmounts cached inner VDOM components', async () => {
          const hooksA = {
            unmounted: vi.fn(),
          }
          const hooksB = {
            unmounted: vi.fn(),
          }

          const VDOMCompA = defineComponent({
            setup() {
              onUnmounted(() => hooksA.unmounted())
              return () => h('div', 'vdom A')
            },
          })

          const VDOMCompB = defineComponent({
            setup() {
              onUnmounted(() => hooksB.unmounted())
              return () => h('div', 'vdom B')
            },
          })

          const current = shallowRef<any>(VDOMCompA)

          const App = defineVaporComponent({
            setup() {
              return createComponent(VaporKeepAlive, null, {
                default: () => createDynamicComponent(() => current.value),
              })
            },
          })

          const root = document.createElement('div')
          const app = createApp({
            setup() {
              return () => h(App as any)
            },
          })
          app.use(vaporInteropPlugin)
          app.mount(root)

          expect(root.innerHTML).toBe('<div>vdom A</div>')

          current.value = VDOMCompB
          await nextTick()
          expect(root.innerHTML).toBe(
            '<div>vdom B</div><!--dynamic-component-->',
          )
          expect(hooksA.unmounted).toHaveBeenCalledTimes(0)
          expect(hooksB.unmounted).toHaveBeenCalledTimes(0)

          app.unmount()
          await nextTick()
          expect(hooksA.unmounted).toHaveBeenCalledTimes(1)
          expect(hooksB.unmounted).toHaveBeenCalledTimes(1)
        })

        it.each([
          ['component type', (component: any) => component],
          ['component VNode', (component: any) => h(component)],
        ])(
          'moves a VDOM %s root through the current KeepAlive leave transition',
          async (_, toValue) => {
            const VDOMCompA = defineComponent({
              setup: () => () => h('div', 'A'),
            })
            const vdomRoot = shallowRef<any>(toValue(VDOMCompA))
            const VaporCompA = compile(
              `<template><component :is="data" /></template>`,
              vdomRoot,
            )
            const VaporCompB = compile(
              `<template><div>B</div></template>`,
              ref(),
            )
            let finishLeave: (() => void) | undefined
            const firstLeave = vi.fn(
              (_el: Element, done: () => void) => (finishLeave = done),
            )
            const secondLeave = vi.fn(
              (_el: Element, done: () => void) => (finishLeave = done),
            )
            const data = shallowRef({
              current: VaporCompA,
              onLeave: firstLeave,
            })
            const App = compile(
              `<template>
                <Transition :css="false" @leave="data.onLeave">
                  <KeepAlive :max="2">
                    <component :is="data.current" />
                  </KeepAlive>
                </Transition>
              </template>`,
              data,
            )
            const { host, app } = define(App as any).render()
            const a = host.firstElementChild

            data.value = { ...data.value, onLeave: secondLeave }
            await nextTick()
            data.value = { ...data.value, current: VaporCompB }
            await nextTick()

            expect(firstLeave).not.toHaveBeenCalled()
            expect(secondLeave).toHaveBeenCalledOnce()
            expect(a!.parentNode).toBe(host)

            finishLeave!()
            await nextTick()
            expect(a!.parentNode).not.toBe(host)

            app.unmount()
          },
        )

        it.each([
          ['component type', (component: any) => component],
          ['component VNode', (component: any) => h(component)],
        ])('prunes a VDOM %s when max is reached', async (_, toValue) => {
          const source = ref(0)
          const renderA = vi.fn()
          const unmountedA = vi.fn()

          const VDOMCompA = defineComponent({
            setup() {
              onUnmounted(unmountedA)
              return () => {
                renderA(source.value)
                return h('div', `vdom A ${source.value}`)
              }
            },
          })

          const VDOMCompB = defineComponent({
            setup() {
              return () => h('div', 'vdom B')
            },
          })

          const current = shallowRef<any>(toValue(VDOMCompA))
          const App = compile(
            `<template>
              <KeepAlive :max="1">
                <component :is="data" />
              </KeepAlive>
            </template>`,
            current,
          )
          const { host, app } = define(App as any).render()
          const a = host.firstElementChild

          current.value = toValue(VDOMCompB)
          await nextTick()

          expect(host.innerHTML).toBe(
            '<div>vdom B</div><!--dynamic-component-->',
          )
          expect(unmountedA).toHaveBeenCalledOnce()
          expect(a!.parentNode).toBeNull()

          const renderCount = renderA.mock.calls.length
          source.value++
          await nextTick()
          expect(renderA).toHaveBeenCalledTimes(renderCount)

          app.unmount()
        })

        it('unmounts a Vapor component VNode pruned during the same switch', async () => {
          const deactivatedA = vi.fn()
          const unmountedA = vi.fn()
          const renderA = vi.fn((value: number) => value)
          const data = ref({
            source: 0,
            renderA,
            deactivatedA,
            unmountedA,
          })
          const VaporCompA = compile(
            `
              <script vapor>
                import { onDeactivated, onUnmounted } from 'vue'
                const data = _data
                onDeactivated(data.value.deactivatedA)
                onUnmounted(data.value.unmountedA)
              </script>
              <template>
                <div>vapor A {{ data.renderA(data.source) }}</div>
              </template>
            `,
            data,
          )
          const VaporCompB = compile(
            `<template><div>vapor B</div></template>`,
            data,
          )

          const current = shallowRef<any>(h(VaporCompA))
          const App = compile(
            `<template>
              <KeepAlive :max="1">
                <component :is="data" />
              </KeepAlive>
            </template>`,
            current,
          )
          const { host, app } = define(App as any).render()
          const a = host.firstElementChild

          current.value = h(VaporCompB)
          await nextTick()

          expect(host.innerHTML).toBe(
            '<div>vapor B</div><!--dynamic-component-->',
          )
          expect(deactivatedA).not.toHaveBeenCalled()
          expect(unmountedA).toHaveBeenCalledOnce()
          expect(a!.parentNode).toBeNull()

          const renderCount = renderA.mock.calls.length
          data.value.source++
          await nextTick()
          expect(renderA).toHaveBeenCalledTimes(renderCount)

          app.unmount()
        })

        it('unmounts inactive cached inner VDOM components during KeepAlive hmr rerender', async () => {
          const hooksA = {
            unmounted: vi.fn(),
          }
          const hooksB = {
            unmounted: vi.fn(),
          }

          const VDOMCompA = defineComponent({
            setup() {
              onUnmounted(() => hooksA.unmounted())
              return () => h('div', 'vdom A')
            },
          })

          const VDOMCompB = defineComponent({
            setup() {
              onUnmounted(() => hooksB.unmounted())
              return () => h('div', 'vdom B')
            },
          })

          const current = shallowRef<any>(VDOMCompA)
          let keepAlive: any

          const App = defineVaporComponent({
            setup() {
              keepAlive = createComponent(VaporKeepAlive, null, {
                default: () => createDynamicComponent(() => current.value),
              })
              return keepAlive
            },
          })

          const { html } = define({
            setup() {
              return () => h(App as any)
            },
          }).render()

          expect(html()).toBe('<div>vdom A</div>')

          current.value = VDOMCompB
          await nextTick()
          expect(html()).toBe('<div>vdom B</div><!--dynamic-component-->')
          expect(hooksA.unmounted).toHaveBeenCalledTimes(0)
          expect(hooksB.unmounted).toHaveBeenCalledTimes(0)

          keepAlive.hmrRerender()
          await nextTick()

          expect(hooksA.unmounted).toHaveBeenCalledTimes(1)
          expect(hooksB.unmounted).toHaveBeenCalledTimes(1)
          expect(html()).toBe('<div>vdom B</div>')
        })

        it('switch VNode with inner mixed vapor/VDOM components', async () => {
          const hooksA = {
            mounted: vi.fn(),
            activated: vi.fn(),
            deactivated: vi.fn(),
            unmounted: vi.fn(),
          }
          const hooksB = {
            mounted: vi.fn(),
            activated: vi.fn(),
            deactivated: vi.fn(),
            unmounted: vi.fn(),
          }

          const VaporCompA = defineVaporComponent({
            setup() {
              onMounted(() => hooksA.mounted())
              onActivated(() => hooksA.activated())
              onDeactivated(() => hooksA.deactivated())
              onUnmounted(() => hooksA.unmounted())
              return template('<div>vapor A</div>')()
            },
          })

          const VDOMCompB = defineComponent({
            setup() {
              onMounted(() => hooksB.mounted())
              onActivated(() => hooksB.activated())
              onDeactivated(() => hooksB.deactivated())
              onUnmounted(() => hooksB.unmounted())
              return () => h('div', 'vdom B')
            },
          })

          const current = shallowRef<any>(VaporCompA)

          const RouterView = defineComponent({
            setup(_, { slots }) {
              return () => {
                const component = h(current.value as any)
                return slots.default!({ Component: component })
              }
            },
          })

          const App = defineVaporComponent({
            setup() {
              return createComponent(
                RouterView as any,
                null,
                {
                  default: (slotProps: { Component: any }) => {
                    return createComponent(VaporKeepAlive, null, {
                      default: () =>
                        createDynamicComponent(() => slotProps.Component),
                    })
                  },
                },
                VaporComponentFlags.SINGLE_ROOT,
              )
            },
          })

          const { html } = define({
            setup() {
              return () => h(App as any)
            },
          }).render()

          expect(html()).toBe('<div>vapor A</div>')
          // A (vapor): mounted + activated
          expect(hooksA.mounted).toHaveBeenCalledTimes(1)
          expect(hooksA.activated).toHaveBeenCalledTimes(1)
          expect(hooksA.deactivated).toHaveBeenCalledTimes(0)
          expect(hooksA.unmounted).toHaveBeenCalledTimes(0)

          current.value = VDOMCompB
          await nextTick()
          expect(html()).toBe('<div>vdom B</div><!--dynamic-component-->')
          // A (vapor): deactivated (cached)
          expect(hooksA.deactivated).toHaveBeenCalledTimes(1)
          expect(hooksA.unmounted).toHaveBeenCalledTimes(0)
          // B (vdom): mounted + activated
          expect(hooksB.mounted).toHaveBeenCalledTimes(1)
          expect(hooksB.activated).toHaveBeenCalledTimes(1)

          current.value = VaporCompA
          await nextTick()
          expect(html()).toBe('<div>vapor A</div><!--dynamic-component-->')
          // B (vdom): deactivated (cached)
          expect(hooksB.deactivated).toHaveBeenCalledTimes(1)
          expect(hooksB.unmounted).toHaveBeenCalledTimes(0)
          // A (vapor): re-activated (not re-mounted)
          expect(hooksA.mounted).toHaveBeenCalledTimes(1)
          expect(hooksA.activated).toHaveBeenCalledTimes(2)
        })

        it('moves multi-root vapor component start anchor with KeepAlive deactivation and activation', async () => {
          const VaporCompA = compile(
            `<template>
              <div>a1</div>
              <div>a2</div>
            </template>`,
            ref(),
          )
          const VaporCompASingle = compile(
            `<template>
              <div>a</div>
            </template>`,
            ref(),
          )
          const VaporCompB = compile(
            `<template>
              <div>b</div>
            </template>`,
            ref(),
          )

          const mountRouter = (initial: any) => {
            const current = shallowRef<any>(initial)
            const RouterView = defineComponent({
              setup(_, { slots }) {
                return () => slots.default!({ Component: h(current.value) })
              },
            })
            const App = compile(
              `<script vapor>
                const { RouterView } = _components
              </script>
              <template>
                <RouterView v-slot="{ Component }">
                  <KeepAlive>
                    <component :is="Component" />
                  </KeepAlive>
                </RouterView>
              </template>`,
              ref(),
              { RouterView },
            )
            const host = document.createElement('div')
            const app = createVaporApp(App).use(vaporInteropPlugin)
            app.mount(host)
            return { current, host, app, html: () => host.innerHTML }
          }

          // Control: single-root A -> B
          const single = mountRouter(VaporCompASingle)
          single.current.value = VaporCompB
          await nextTick()
          const expectedChildCountOnB = single.host.childNodes.length
          single.app.unmount()

          // Multi-root A -> B -> A -> B
          const { current, host, html, app } = mountRouter(VaporCompA)
          expect(html()).toBe('<div>a1</div><div>a2</div>')

          const a1 = host.firstElementChild!
          const a2 = a1.nextElementSibling!
          const aStartAnchor = a1.previousSibling!
          const aEndAnchor = a2.nextSibling!
          expect(aStartAnchor.nodeType).toBe(Node.TEXT_NODE)
          expect(aEndAnchor.nodeType).toBe(Node.TEXT_NODE)

          current.value = VaporCompB
          await nextTick()
          expect(html()).toBe('<div>b</div><!--dynamic-component-->')
          expect(host.childNodes.length).toBe(expectedChildCountOnB)
          expect(aStartAnchor.parentNode).not.toBe(host)
          expect(aStartAnchor.parentNode).toBe(a1.parentNode)
          expect(aEndAnchor.parentNode).toBe(a1.parentNode)

          current.value = VaporCompA
          await nextTick()
          expect(html()).toBe(
            '<div>a1</div><div>a2</div><!--dynamic-component-->',
          )
          expect(aStartAnchor.parentNode).toBe(host)
          expect(aStartAnchor.nextSibling).toBe(a1)
          expect(a2.nextSibling).toBe(aEndAnchor)

          current.value = VaporCompB
          await nextTick()
          expect(html()).toBe('<div>b</div><!--dynamic-component-->')
          expect(host.childNodes.length).toBe(expectedChildCountOnB)
          expect(aStartAnchor.parentNode).toBe(a1.parentNode)

          app.unmount()
          expect(aStartAnchor.parentNode).toBeNull()
        })
      })
    })
  })

  describe('attribute fallthrough', () => {
    it('should fallthrough attrs to vdom child', () => {
      const VDomChild = defineComponent({
        setup() {
          return () => h('div')
        },
      })

      const VaporChild = defineVaporComponent({
        setup() {
          return createComponent(
            VDomChild as any,
            () => ({ foo: 'vapor foo' }),
            null,
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporChild as any, { foo: 'foo', bar: 'bar' })
        },
      }).render()
      expect(html()).toBe('<div foo="foo" bar="bar"></div>')
    })

    it('should not fallthrough emit handlers to vdom child', () => {
      const VDomChild = defineComponent({
        emits: ['click'],
        setup(_, { emit }) {
          return () => h('button', { onClick: () => emit('click') }, 'click me')
        },
      })

      const fn = vi.fn()
      const VaporChild = defineVaporComponent({
        emits: ['click'],
        setup() {
          return createComponent(
            VDomChild as any,
            () => ({ onClick: fn }),
            null,
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { host, html } = define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      expect(html()).toBe('<button>click me</button>')
      const button = host.querySelector('button')!
      button.dispatchEvent(new Event('click'))

      // fn should be called once
      expect(fn).toHaveBeenCalledTimes(1)
    })

    it('should update attrs passed from vapor parent to vdom child', async () => {
      const msg = ref('foo')

      const VDomChild = defineComponent({
        setup(_, { attrs }) {
          return () =>
            h(
              'div',
              {
                'data-msg': attrs['data-msg'] as string,
              },
              attrs['data-msg'] as string,
            )
        },
      })

      const VaporChild = defineVaporComponent({
        setup() {
          return createComponent(
            VDomChild as any,
            () => ({
              'data-msg': msg.value,
            }),
            null,
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      expect(html()).toBe('<div data-msg="foo">foo</div>')
      msg.value = 'bar'
      await nextTick()
      expect(html()).toBe('<div data-msg="bar">bar</div>')
    })

    it('should fallthrough attrs to a vnode root rendered by a dynamic component', async () => {
      const id = ref('a')
      const VaporChild = compile(
        `<template><component :is="data" /></template>`,
        ref(h('div', null, 'vnode')),
      )

      const { html } = define({
        setup() {
          return () => h(VaporChild as any, { id: id.value })
        },
      }).render()

      expect(html()).toBe('<div id="a">vnode</div>')

      id.value = 'b'
      await nextTick()
      expect(html()).toBe('<div id="b">vnode</div>')
    })

    it('should fallthrough attrs to a component vnode root and keep its state', async () => {
      const id = ref('a')
      const VDomChild = defineComponent({
        setup() {
          const n = ref(0)
          return () => h('div', { onClick: () => n.value++ }, String(n.value))
        },
      })
      const VaporChild = compile(
        `<template><component :is="data" /></template>`,
        ref(h(VDomChild)),
      )

      const { html, host } = define({
        setup() {
          return () => h(VaporChild as any, { id: id.value })
        },
      }).render()

      expect(html()).toBe('<div id="a">0</div>')
      ;(host.children[0] as HTMLElement).click()
      await nextTick()
      expect(html()).toBe('<div id="a">1</div>')

      // an attrs update must patch, not remount: the inner state survives
      id.value = 'b'
      await nextTick()
      expect(html()).toBe('<div id="b">1</div>')
    })
  })

  describe('async component', () => {
    const duration = 5
    test('render vapor async component', async () => {
      const VdomChild = {
        setup() {
          return () => h('div', 'foo')
        },
      }
      const VaporAsyncChild = defineVaporAsyncComponent({
        loader: () => {
          return new Promise(r => {
            setTimeout(() => {
              r(VdomChild as any)
            }, duration)
          })
        },
        loadingComponent: () => h('span', 'loading...'),
        delay: 0,
      })

      const { html } = define({
        setup() {
          return () => h(VaporAsyncChild as any)
        },
      }).render()

      expect(html()).toBe('<span>loading...</span>')

      await new Promise(r => setTimeout(r, duration))
      await nextTick()
      expect(html()).toBe('<div>foo</div><!--async component-->')
    })

    describe('vdom async component slots', () => {
      const VdomChild = defineComponent({
        setup(_, { slots }) {
          return () =>
            h('div', [
              renderSlot(slots, 'default'),
              renderSlot(slots, 'foo', { msg: 'bar' }, () => ['fallback']),
            ])
        },
      })

      test('static and dynamic slots', async () => {
        const AsyncChild = defineAsyncComponent(() =>
          Promise.resolve(VdomChild),
        )
        const data = ref({ msg: 'foo', show: true })
        const App = compile(
          `<template>
            <components.AsyncChild>
              <span>{{ data.msg }}</span>
              <template v-if="data.show" #foo="{ msg }">{{ msg }}</template>
            </components.AsyncChild>
          </template>`,
          data,
          { AsyncChild },
        )

        const { html } = define(App as any).render()
        await new Promise(r => setTimeout(r))
        await nextTick()
        expect(html()).toBe('<div><span>foo</span>bar</div>')

        data.value.msg = 'baz'
        await nextTick()
        expect(html()).toBe('<div><span>baz</span>bar</div>')

        data.value.show = false
        await nextTick()
        expect(html()).toBe('<div><span>baz</span>fallback</div>')

        data.value.show = true
        await nextTick()
        expect(html()).toBe('<div><span>baz</span>bar</div>')
      })

      test('inside vdom component slot', async () => {
        const AsyncChild = defineAsyncComponent(() =>
          Promise.resolve(VdomChild),
        )
        const VdomWrapper = defineComponent({
          setup(_, { slots }) {
            return () => h('section', renderSlot(slots, 'default'))
          },
        })
        const data = ref({ show: true })
        const App = compile(
          `<template>
            <components.VdomWrapper>
              <components.AsyncChild v-if="data.show">
                <span>foo</span>
                <template #foo="{ msg }">{{ msg }}</template>
              </components.AsyncChild>
            </components.VdomWrapper>
          </template>`,
          data,
          { AsyncChild, VdomWrapper },
        )

        const root = document.createElement('div')
        createVaporApp(App).use(vaporInteropPlugin).mount(root)
        await new Promise(r => setTimeout(r))
        await nextTick()
        expect(root.innerHTML).toBe(
          '<section><div><span>foo</span>bar</div></section>',
        )

        // mount again after the component is loaded
        data.value.show = false
        await nextTick()
        data.value.show = true
        await nextTick()
        expect(root.innerHTML).toBe(
          '<section><div><span>foo</span>bar</div><!--if--></section>',
        )
      })
    })
  })

  describe('KeepAlive', () => {
    const withSetup = (template: string) =>
      `<script setup>const data = _data; const components = _components;</script>` +
      template
    const childSrc = `<script setup>
      import { onActivated, onDeactivated, onMounted, onUnmounted } from 'vue'
      const data = _data
      onMounted(() => data.value.log('mounted'))
      onActivated(() => data.value.log('activated'))
      onDeactivated(() => data.value.log('deactivated'))
      onUnmounted(() => data.value.log('unmounted'))
    </script>
    <template><span>child</span></template>`

    const VDomCommentWrapper = defineComponent({
      setup(_, { slots }) {
        return () => [
          createCommentVNode('before'),
          renderSlot(slots, 'default'),
          createCommentVNode('after'),
        ]
      },
    })

    function assertHookCalls(
      hooks: {
        beforeMount: any
        mounted: any
        activated: any
        deactivated: any
        unmounted: any
      },
      callCounts: number[],
    ) {
      expect([
        hooks.beforeMount.mock.calls.length,
        hooks.mounted.mock.calls.length,
        hooks.activated.mock.calls.length,
        hooks.deactivated.mock.calls.length,
        hooks.unmounted.mock.calls.length,
      ]).toEqual(callCounts)
    }

    let hooks: any
    beforeEach(() => {
      hooks = {
        beforeMount: vi.fn(),
        mounted: vi.fn(),
        activated: vi.fn(),
        deactivated: vi.fn(),
        unmounted: vi.fn(),
      }
    })

    test('render vapor component', async () => {
      const VaporChild = defineVaporComponent({
        setup() {
          const msg = ref('vapor')
          onBeforeMount(() => hooks.beforeMount())
          onMounted(() => hooks.mounted())
          onActivated(() => hooks.activated())
          onDeactivated(() => hooks.deactivated())
          onUnmounted(() => hooks.unmounted())

          const n0 = template('<input type="text">', 1)() as any
          applyTextModel(
            n0,
            () => msg.value,
            _value => (msg.value = _value),
          )
          return n0
        },
      })

      const show = ref(true)
      const toggle = ref(true)
      const { html, host } = define({
        setup() {
          return () =>
            show.value
              ? h(KeepAlive, null, {
                  default: () => (toggle.value ? h(VaporChild as any) : null),
                })
              : null
        },
      }).render()

      expect(html()).toBe('<input type="text">')
      let inputEl = host.firstChild as HTMLInputElement
      expect(inputEl.value).toBe('vapor')
      assertHookCalls(hooks, [1, 1, 1, 0, 0])

      // change input value
      inputEl.value = 'changed'
      inputEl.dispatchEvent(new Event('input'))
      await nextTick()

      // deactivate
      toggle.value = false
      await nextTick()
      expect(html()).toBe('<!---->')
      assertHookCalls(hooks, [1, 1, 1, 1, 0])

      // activate
      toggle.value = true
      await nextTick()
      expect(html()).toBe('<input type="text">')
      inputEl = host.firstChild as HTMLInputElement
      expect(inputEl.value).toBe('changed')
      assertHookCalls(hooks, [1, 1, 2, 1, 0])

      // unmount keepalive
      show.value = false
      await nextTick()
      expect(html()).toBe('<!---->')
      assertHookCalls(hooks, [1, 1, 2, 2, 1])

      // mount keepalive
      show.value = true
      await nextTick()
      inputEl = host.firstChild as HTMLInputElement
      expect(inputEl.value).toBe('vapor')
      assertHookCalls(hooks, [2, 2, 3, 2, 1])
    })

    test('render vapor slot', async () => {
      const show = ref(true)

      const VDomComp = defineComponent({
        setup(_, { slots }) {
          return () => renderSlot(slots, 'default')
        },
      })
      const App = defineVaporComponent({
        setup() {
          const n5 = createComponent(VaporKeepAlive, null, {
            default: () =>
              createIf(
                () => show.value,
                () =>
                  createComponent(VDomComp as any, null, {
                    default: () => template('slot text')(),
                  }),
              ),
          })
          return n5
        },
      })

      const { html } = define({
        setup() {
          return () => h(App)
        },
      }).render()

      expect(html()).toBe('slot text')
      show.value = false
      await nextTick()
      expect(html()).toBe('<!--if-->')
      show.value = true
      await nextTick()
      expect(html()).toBe('slot text<!--if-->')
    })

    test('vdom slot fallback inside VaporKeepAlive should preserve render context', async () => {
      const show = ref(true)

      const VDomComp = defineComponent({
        setup(_, { slots }) {
          return () => renderSlot(slots, 'default')
        },
      })

      const VaporFallback = defineVaporComponent({
        setup() {
          onBeforeMount(() => hooks.beforeMount())
          onMounted(() => hooks.mounted())
          onActivated(() => hooks.activated())
          onDeactivated(() => hooks.deactivated())
          onUnmounted(() => hooks.unmounted())
          return template('<div>fallback</div>')() as any
        },
      })

      const App = defineVaporComponent({
        setup() {
          return createComponent(VaporKeepAlive, null, {
            default: () =>
              createIf(
                () => show.value,
                () =>
                  createComponent(
                    VDomComp as any,
                    null,
                    {
                      default: () =>
                        createSlot('default', null, () =>
                          createComponent(VaporFallback as any),
                        ),
                    },
                    VaporComponentFlags.SINGLE_ROOT,
                  ),
              ),
          })
        },
      })

      const { html } = define({
        setup() {
          return () => h(App)
        },
      }).render()

      expect(html()).toBe('<div>fallback</div>')
      assertHookCalls(hooks, [1, 1, 1, 0, 0])

      show.value = false
      await nextTick()
      expect(html()).toBe('<!--if-->')
      assertHookCalls(hooks, [1, 1, 1, 1, 0])

      show.value = true
      await nextTick()
      expect(html()).toBe('<div>fallback</div><!--if-->')
      assertHookCalls(hooks, [1, 1, 2, 1, 0])
    })

    // the fallback of a root outlet fed by a vdom parent is not kept alive,
    // matching vdom
    test('vdom-fed root slot fallback is not kept alive', async () => {
      const calls: string[] = []
      const data = ref<any>({ show: true, log: (s: string) => calls.push(s) })
      const Counter = compile(childSrc, data, {}, { vapor: true })
      const Wrapper = compile(
        withSetup(`<template>
          <KeepAlive><slot><components.Counter /></slot></KeepAlive>
        </template>`),
        data,
        { Counter },
        { vapor: true },
      )
      const App = compile(
        withSetup(`<template>
          <components.Wrapper>
            <span v-if="data.show">content</span>
          </components.Wrapper>
        </template>`),
        data,
        { Wrapper },
        { vapor: false },
      )
      const { html } = define({ render: () => h(App) }).render()
      expect(stripAnchors(html())).toBe(`<span>content</span>`)
      expect(calls.splice(0)).toEqual([])

      data.value.show = false
      await nextTick()
      expect(stripAnchors(html())).toBe(`<span>child</span>`)
      expect(calls.splice(0)).toEqual(['mounted'])

      data.value.show = true
      await nextTick()
      expect(stripAnchors(html())).toBe(`<span>content</span>`)
      expect(calls.splice(0)).toEqual(['unmounted'])

      data.value.show = false
      await nextTick()
      expect(stripAnchors(html())).toBe(`<span>child</span>`)
      expect(calls.splice(0)).toEqual(['mounted'])
    })

    test('unmounting vapor slot should remove vnode slot content', async () => {
      const show = ref(true)

      const VaporSlotOutlet = defineVaporComponent({
        setup() {
          return createSlot('default')
        },
      })

      const { html } = define({
        setup() {
          return () =>
            h('div', null, [
              show.value
                ? h(VaporSlotOutlet as any, null, {
                    default: () => [h('span', 'slot vnode')],
                  })
                : null,
            ])
        },
      }).render()

      expect(html()).toBe('<div><span>slot vnode</span></div>')
      show.value = false
      await nextTick()
      expect(html()).toBe('<div><!----></div>')
    })

    test('should remove teleported slot content when unmounting comment-wrapped vdom slot inside VaporKeepAlive', async () => {
      const show = ref(true)
      const target = document.createElement('div')
      target.id = 'keepalive-teleport-target'
      document.body.appendChild(target)

      const App = defineVaporComponent({
        setup() {
          return createIf(
            () => show.value,
            () =>
              createComponent(VDomCommentWrapper as any, null, {
                default: () =>
                  createComponent(VaporKeepAlive, null, {
                    default: () =>
                      createComponent(
                        VaporTeleport,
                        () => ({ to: '#keepalive-teleport-target' }),
                        {
                          default: () => template('<input>')(),
                        },
                      ),
                  }),
              }),
          )
        },
      })

      const host = document.createElement('div')
      const app = createVaporApp(App)
      app.use(vaporInteropPlugin)
      app.mount(host)

      try {
        await nextTick()
        expect(target.innerHTML).toBe('<input>')

        show.value = false
        await nextTick()

        expect(target.innerHTML).toBe('')
      } finally {
        app.unmount()
        host.remove()
        target.remove()
      }
    })

    test('should remove inline teleported slot content when disabled inside comment-wrapped vdom slot under VaporKeepAlive', async () => {
      const show = ref(true)
      const target = document.createElement('div')
      target.id = 'keepalive-disabled-teleport-target'
      document.body.appendChild(target)

      const App = defineVaporComponent({
        setup() {
          return createIf(
            () => show.value,
            () =>
              createComponent(VDomCommentWrapper as any, null, {
                default: () =>
                  createComponent(VaporKeepAlive, null, {
                    default: () =>
                      createComponent(
                        VaporTeleport,
                        () => ({
                          to: '#keepalive-disabled-teleport-target',
                          disabled: true,
                        }),
                        {
                          default: () => template('<input>')(),
                        },
                      ),
                  }),
              }),
          )
        },
      })

      const host = document.createElement('div')
      const app = createVaporApp(App)
      app.use(vaporInteropPlugin)
      app.mount(host)

      try {
        await nextTick()
        expect(host.querySelector('input')).not.toBeNull()
        expect(target.innerHTML).toBe('')

        show.value = false
        await nextTick()

        expect(host.querySelector('input')).toBeNull()
        expect(target.innerHTML).toBe('')
      } finally {
        app.unmount()
        host.remove()
        target.remove()
      }
    })

    test('should remove moved teleported slot content when comment-wrapped vdom slot under VaporKeepAlive unmounts', async () => {
      const show = ref(true)
      const to = ref('#keepalive-teleport-target-a')
      const targetA = document.createElement('div')
      targetA.id = 'keepalive-teleport-target-a'
      const targetB = document.createElement('div')
      targetB.id = 'keepalive-teleport-target-b'
      document.body.append(targetA, targetB)

      const App = defineVaporComponent({
        setup() {
          return createIf(
            () => show.value,
            () =>
              createComponent(VDomCommentWrapper as any, null, {
                default: () =>
                  createComponent(VaporKeepAlive, null, {
                    default: () =>
                      createComponent(VaporTeleport, () => ({ to: to.value }), {
                        default: () => template('<input>')(),
                      }),
                  }),
              }),
          )
        },
      })

      const host = document.createElement('div')
      const app = createVaporApp(App)
      app.use(vaporInteropPlugin)
      app.mount(host)

      try {
        await nextTick()
        expect(targetA.innerHTML).toBe('<input>')
        expect(targetB.innerHTML).toBe('')

        to.value = '#keepalive-teleport-target-b'
        await nextTick()

        expect(targetA.innerHTML).toBe('')
        expect(targetB.innerHTML).toBe('<input>')

        show.value = false
        await nextTick()

        expect(targetA.innerHTML).toBe('')
        expect(targetB.innerHTML).toBe('')
      } finally {
        app.unmount()
        host.remove()
        targetA.remove()
        targetB.remove()
      }
    })

    test('should remove teleported slot content when KeepAlive is nested inside a vapor wrapper in comment-wrapped vdom slot', async () => {
      const show = ref(true)
      const target = document.createElement('div')
      target.id = 'nested-keepalive-teleport-target'
      document.body.appendChild(target)

      const NestedKeepAlive = defineVaporComponent({
        setup() {
          return createComponent(VaporKeepAlive, null, {
            default: () => createSlot('default'),
          })
        },
      })

      const App = defineVaporComponent({
        setup() {
          return createIf(
            () => show.value,
            () =>
              createComponent(VDomCommentWrapper as any, null, {
                default: () =>
                  createComponent(NestedKeepAlive, null, {
                    default: () =>
                      createComponent(
                        VaporTeleport,
                        () => ({ to: '#nested-keepalive-teleport-target' }),
                        {
                          default: () => template('<input>')(),
                        },
                      ),
                  }),
              }),
          )
        },
      })

      const host = document.createElement('div')
      const app = createVaporApp(App)
      app.use(vaporInteropPlugin)
      app.mount(host)

      try {
        await nextTick()
        expect(target.innerHTML).toBe('<input>')

        show.value = false
        await nextTick()

        expect(target.innerHTML).toBe('')
      } finally {
        app.unmount()
        host.remove()
        target.remove()
      }
    })

    test('should remove teleported content when unmounting comment-wrapped vdom vapor child inside VaporKeepAlive', async () => {
      const show = ref(true)
      const target = document.createElement('div')
      target.id = 'comment-wrapped-vdom-vapor-child-teleport-target'
      document.body.appendChild(target)

      const VaporChild = defineVaporComponent({
        setup() {
          return createComponent(VaporKeepAlive, null, {
            default: () =>
              createComponent(
                VaporTeleport,
                () => ({
                  to: '#comment-wrapped-vdom-vapor-child-teleport-target',
                }),
                {
                  default: () => template('<input>')(),
                },
              ),
          })
        },
      })

      const App = defineComponent({
        setup() {
          return () =>
            h('div', null, [
              show.value
                ? h(VDomCommentWrapper as any, null, {
                    default: () => h(VaporChild as any),
                  })
                : null,
            ])
        },
      })

      const host = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin)
      app.mount(host)

      try {
        await nextTick()
        expect(target.innerHTML).toBe('<input>')

        show.value = false
        await nextTick()

        expect(target.innerHTML).toBe('')
      } finally {
        app.unmount()
        host.remove()
        target.remove()
      }
    })

    test('should update props on reactivation of vapor child in vdom KeepAlive', async () => {
      const VaporChild = defineVaporComponent({
        props: { msg: String },
        setup(props: any) {
          const n0 = template('<div> </div>')() as any
          const x0 = child(n0) as any
          renderEffect(() => setText(x0, props.msg))
          return n0
        },
      })

      const VdomChild = defineComponent({
        setup() {
          return () => h('span', 'vdom')
        },
      })

      const current = shallowRef<any>(VaporChild)
      const msg = ref('hello')

      const App = defineComponent({
        setup() {
          return () =>
            h(KeepAlive, null, {
              default: () =>
                h(
                  resolveDynamicComponent(current.value) as any,
                  current.value === VaporChild ? { msg: msg.value } : null,
                ),
            })
        },
      })

      const root = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin)
      app.mount(root)

      expect(root.innerHTML).toBe('<div>hello</div>')

      // Switch to vdom child (deactivates vapor child)
      current.value = VdomChild
      await nextTick()
      expect(root.innerHTML).toBe('<span>vdom</span>')

      // Change props while vapor child is deactivated
      msg.value = 'updated'
      await nextTick()
      expect(root.innerHTML).toBe('<span>vdom</span>')

      // Reactivate vapor child — should reflect new props
      current.value = VaporChild
      await nextTick()
      expect(root.innerHTML).toBe('<div>updated</div>')
    })

    test('should invoke vnode hooks on activate/deactivate', async () => {
      const VaporChild = defineVaporComponent({
        setup() {
          return template('<div>vapor</div>')()
        },
      })

      const VdomChild = defineComponent({
        setup() {
          return () => h('span', 'vdom')
        },
      })

      const current = shallowRef<any>(VaporChild)
      const vnodeMounted = vi.fn()
      const vnodeUnmounted = vi.fn()

      const App = defineComponent({
        setup() {
          return () =>
            h(KeepAlive, null, {
              default: () =>
                h(
                  resolveDynamicComponent(current.value) as any,
                  current.value === VaporChild
                    ? {
                        onVnodeMounted: vnodeMounted,
                        onVnodeUnmounted: vnodeUnmounted,
                      }
                    : null,
                ),
            })
        },
      })

      const root = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin)
      app.mount(root)
      await nextTick()

      expect(vnodeMounted).toHaveBeenCalledTimes(1)
      expect(vnodeUnmounted).toHaveBeenCalledTimes(0)

      // Deactivate vapor child
      current.value = VdomChild
      await nextTick()
      expect(vnodeUnmounted).toHaveBeenCalledTimes(1)

      // Reactivate vapor child
      current.value = VaporChild
      await nextTick()
      expect(vnodeMounted).toHaveBeenCalledTimes(2)
    })

    test('should invoke update hooks in VDOM order on reactivation', async () => {
      const VaporChild = defineVaporComponent({
        props: ['msg'],
        setup(props: any) {
          return template('<div></div>')()
        },
      })

      const VdomChild = defineComponent({
        setup() {
          return () => h('span', 'vdom')
        },
      })

      const current = shallowRef<any>(VaporChild)
      const msg = ref('hello')
      const calls: string[] = []
      const vDir = {
        beforeUpdate: vi.fn(() => calls.push('directive beforeUpdate')),
        updated: vi.fn(() => calls.push('directive updated')),
      }

      const App = defineComponent({
        setup() {
          return () =>
            h(KeepAlive, null, {
              default: () =>
                current.value === VaporChild
                  ? withDirectives(
                      h(VaporChild as any, {
                        msg: msg.value,
                        onVnodeBeforeUpdate: () =>
                          calls.push('vnode beforeUpdate'),
                        onVnodeUpdated: () => calls.push('vnode updated'),
                      }),
                      [[vDir]],
                    )
                  : h(VdomChild),
            })
        },
      })

      const root = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin)
      app.mount(root)
      await nextTick()

      // Deactivate vapor child
      current.value = VdomChild
      await nextTick()

      // Change props while deactivated
      msg.value = 'world'

      // Reactivate — should trigger update hooks
      current.value = VaporChild
      await nextTick()
      expect(calls).toEqual([
        'vnode beforeUpdate',
        'directive beforeUpdate',
        'directive updated',
        'vnode updated',
      ])
    })

    test('should invoke updated before activated on reactivation', async () => {
      const calls: string[] = []

      const VaporChild = defineVaporComponent({
        props: ['msg'],
        setup(props: any) {
          onActivated(() => calls.push('activated'))
          return template('<div></div>')()
        },
      })

      const VdomChild = defineComponent({
        setup() {
          return () => h('span', 'vdom')
        },
      })

      const current = shallowRef<any>(VaporChild)
      const msg = ref('one')

      const App = defineComponent({
        setup() {
          return () =>
            h(KeepAlive, null, {
              default: () =>
                current.value === VaporChild
                  ? h(VaporChild as any, {
                      msg: msg.value,
                      onVnodeUpdated: () => calls.push('vnode updated'),
                      onVnodeMounted: () => calls.push('vnode mounted'),
                    })
                  : h(VdomChild),
            })
        },
      })

      const root = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin)
      app.mount(root)
      await nextTick()
      calls.length = 0

      current.value = VdomChild
      await nextTick()

      msg.value = 'two'
      current.value = VaporChild
      await nextTick()

      expect(calls).toEqual(['vnode updated', 'activated', 'vnode mounted'])
    })

    test('should expose the latest vapor root element in updated hooks on reactivation', async () => {
      const VaporChild = defineVaporComponent({
        props: {
          alt: Boolean,
        },
        setup(props: any) {
          return createIf(
            () => (props.alt ? 0 : 1),
            i =>
              i === 0
                ? template('<p>alt</p>')()
                : template('<div>base</div>')(),
            VaporIfFlags.CHAIN,
          )
        },
      })

      const VdomChild = defineComponent({
        setup() {
          return () => h('span', 'vdom')
        },
      })

      const current = shallowRef<any>(VaporChild)
      const useAltRoot = ref(false)
      const updatedSpy = vi.fn((vnode: any) => {
        expect((vnode.el as Element).tagName).toBe('P')
      })

      const App = defineComponent({
        setup() {
          return () =>
            h(KeepAlive, null, {
              default: () =>
                current.value === VaporChild
                  ? h(VaporChild as any, {
                      alt: useAltRoot.value,
                      onVnodeUpdated: updatedSpy,
                    })
                  : h(VdomChild),
            })
        },
      })

      const root = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin)
      app.mount(root)
      await nextTick()

      current.value = VdomChild
      await nextTick()

      useAltRoot.value = true
      current.value = VaporChild
      await nextTick()

      expect(root.querySelector('p')).not.toBeNull()
      expect(updatedSpy).toHaveBeenCalledTimes(1)
    })

    test('should bail out directive beforeUpdate/updated on reactivation for non-element root vapor child', async () => {
      const beforeUpdateSpy = vi.fn()
      const updatedSpy = vi.fn()

      const vDir = {
        beforeUpdate: beforeUpdateSpy,
        updated: updatedSpy,
      }

      const VaporChild = defineVaporComponent({
        props: ['msg'],
        setup() {
          return [template('<div></div>')(), template('<div></div>')()]
        },
      })

      const VdomChild = defineComponent({
        setup() {
          return () => h('span', 'vdom')
        },
      })

      const current = shallowRef<any>(VaporChild)
      const msg = ref('hello')

      const App = defineComponent({
        setup() {
          return () =>
            h(KeepAlive, null, {
              default: () =>
                current.value === VaporChild
                  ? withDirectives(h(VaporChild as any, { msg: msg.value }), [
                      [vDir],
                    ])
                  : h(VdomChild),
            })
        },
      })

      const root = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin)
      app.mount(root)
      await nextTick()

      if (__DEV__) {
        expect(
          `Runtime directive used on component with non-element root node.`,
        ).toHaveBeenWarnedTimes(1)
      }
      expect(beforeUpdateSpy).toHaveBeenCalledTimes(0)
      expect(updatedSpy).toHaveBeenCalledTimes(0)

      current.value = VdomChild
      await nextTick()

      msg.value = 'world'
      current.value = VaporChild
      await nextTick()

      expect(
        `Runtime directive used on component with non-element root node.`,
      ).toHaveBeenWarnedTimes(2)
      expect(beforeUpdateSpy).toHaveBeenCalledTimes(0)
      expect(updatedSpy).toHaveBeenCalledTimes(0)
    })
    test('deactivating a vapor child should move vdom slot content with leave semantics', async () => {
      const onEnter = vi.fn((_el: Element, done: () => void) => done())
      const onLeave = vi.fn((_el: Element, done: () => void) => done())
      const data = ref({ current: 'A', show: true, onEnter, onLeave })
      // a vapor outlet rendering vdom slot content
      const A = compile(`<template><slot>fallback</slot></template>`, data)
      const B = compile(
        `<script setup>const data = _data;</script><template><p>B</p></template>`,
        data,
        {},
        { vapor: false },
      )
      const App = compile(
        `<script setup>const data = _data; const components = _components;</script>
        <template>
          <KeepAlive>
            <components.A v-if="data.current === 'A'">
              <Transition :css="false" @enter="data.onEnter" @leave="data.onLeave">
                <div v-if="data.show">A</div>
              </Transition>
            </components.A>
            <components.B v-else />
          </KeepAlive>
        </template>`,
        data,
        { A, B },
        { vapor: false },
      )
      const { host } = define(App).render()
      expect(host.textContent).toContain('A')
      expect(onEnter).not.toHaveBeenCalled()

      data.value.current = 'B'
      await nextTick()
      expect(host.textContent).toContain('B')
      expect(onLeave).toHaveBeenCalledTimes(1)
      expect(onEnter).not.toHaveBeenCalled()

      data.value.current = 'A'
      await nextTick()
      expect(host.textContent).toContain('A')
      expect(onEnter).toHaveBeenCalledTimes(1)
    })

    test('should isolate props of a cached VDOM child', async () => {
      const calls: string[] = []
      const createPage = (name: string) =>
        defineComponent({
          name,
          props: ['n'],
          setup(props: any) {
            watch(
              () => props.n,
              (value, oldValue) =>
                calls.push(`${name} ${oldValue} -> ${value}`),
              { flush: 'sync' },
            )
            return () => h('div', `${name} ${props.n}`)
          },
        })
      const Foo = createPage('foo')
      const Bar = createPage('bar')
      const data = shallowRef<any>({ current: Foo, n: 1 })
      const App = compile(
        `<script setup vapor>
          const data = _data
        </script>
        <template>
          <KeepAlive>
            <component :is="data.current" :n="data.n" />
          </KeepAlive>
        </template>`,
        data,
      )
      const { html } = define(App).render()
      expect(html()).toBe(`<div>foo 1</div>`)

      data.value = { current: Bar, n: 2 }
      await nextTick()
      expect(html()).toBe(`<div>bar 2</div><!--dynamic-component-->`)
      expect(calls).toEqual([])

      data.value = { current: Bar, n: 3 }
      await nextTick()
      expect(calls).toEqual([`bar 2 -> 3`])

      data.value = { current: Foo, n: 4 }
      await nextTick()
      expect(html()).toBe(`<div>foo 4</div><!--dynamic-component-->`)
      expect(calls).toEqual([`bar 2 -> 3`, `foo 1 -> 4`])
    })

    test('should isolate dynamic prop sources of a cached VDOM branch', async () => {
      const calls: string[] = []
      const createPage = (name: string) =>
        defineComponent({
          name,
          props: ['n', 'label'],
          setup(props: any) {
            watch(
              () => props.label,
              (value, oldValue) =>
                calls.push(`${name} ${oldValue} -> ${value}`),
              { flush: 'sync' },
            )
            return () => h('div', `${name} ${props.n} ${props.label}`)
          },
        })
      const Foo = createPage('foo')
      const Bar = createPage('bar')
      const toggle = ref(true)
      const bag = reactive({ n: 1, label: 'a' })
      const App = compile(
        `<script setup vapor>
          const toggle = _data.toggle
          const bag = _data.bag
          const Foo = _components.Foo
          const Bar = _components.Bar
        </script>
        <template>
          <KeepAlive>
            <Foo v-if="toggle" v-bind="bag" />
            <Bar v-else v-bind="bag" />
          </KeepAlive>
        </template>`,
        { toggle, bag } as any,
        { Foo, Bar },
      )
      const { html } = define(App).render()
      expect(html()).toBe(`<div>foo 1 a</div>`)

      toggle.value = false
      bag.n = 2
      await nextTick()
      expect(html()).toBe(`<div>bar 2 a</div><!--if-->`)
      expect(calls).toEqual([])

      bag.label = 'b'
      await nextTick()
      expect(calls).toEqual([`bar a -> b`])

      toggle.value = true
      await nextTick()
      expect(html()).toBe(`<div>foo 2 b</div><!--if-->`)
      expect(calls).toEqual([`bar a -> b`, `foo a -> b`])
    })

    test('should stop committing props to a pruned VDOM child', async () => {
      const calls: string[] = []
      const unmounted = vi.fn()
      const createPage = (name: string) =>
        defineComponent({
          name,
          props: ['n'],
          setup(props: any) {
            watch(
              () => props.n,
              () => calls.push(`${name} ${props.n}`),
              { flush: 'sync' },
            )
            onUnmounted(unmounted)
            return () => h('div', `${name} ${props.n}`)
          },
        })
      const Foo = createPage('foo')
      const Bar = createPage('bar')
      const data = shallowRef<any>({
        current: Foo,
        n: 1,
        include: ['foo', 'bar'],
      })
      let keepAlive: any
      const App = defineVaporComponent({
        setup() {
          keepAlive = createComponent(
            VaporKeepAlive,
            () => ({ include: data.value.include }),
            {
              default: () =>
                createDynamicComponent(
                  () => data.value.current,
                  () => ({
                    n: data.value.n,
                  }),
                ),
            },
          )
          return keepAlive
        },
      })
      const { html } = define(App as any).render()
      expect(html()).toBe(`<div>foo 1</div>`)

      const cache = (keepAlive as any).__v_cache as Map<any, any>
      const fooFrag = Array.from(cache.values())[0] as DynamicFragment
      const scopeOnMount = fooFrag.inputScope?.active

      data.value = { current: Bar, n: 2, include: ['foo', 'bar'] }
      await nextTick()
      expect(unmounted).not.toHaveBeenCalled()
      const scopeWhileCached = fooFrag.inputScope?.active
      calls.length = 0

      // dropping `foo` from `include` unmounts the cached child, which must
      // not see the props committed for the active one
      data.value = { current: Bar, n: 3, include: ['bar'] }
      await nextTick()
      expect(calls).toEqual([`bar 3`])
      expect(unmounted).toHaveBeenCalledTimes(1)
      // caching only pauses the commit scope, pruning has to tear it down:
      // a merely paused scope would keep the entry's inputs subscribed
      expect([scopeOnMount, scopeWhileCached]).toEqual([true, true])
      expect(fooFrag.inputScope!.active).toBe(false)
    })

    test('should stop committing props to a VDOM child evicted by max', async () => {
      const calls: string[] = []
      const unmounted: string[] = []
      const createPage = (name: string) =>
        defineComponent({
          name,
          props: ['n'],
          setup(props: any) {
            watch(
              () => props.n,
              () => calls.push(`${name} ${props.n}`),
              { flush: 'sync' },
            )
            onUnmounted(() => unmounted.push(name))
            return () => h('div', `${name} ${props.n}`)
          },
        })
      const Foo = createPage('foo')
      const Bar = createPage('bar')
      const Baz = createPage('baz')
      const data = shallowRef<any>({ current: Foo, n: 1 })
      let keepAlive: any
      const App = defineVaporComponent({
        setup() {
          keepAlive = createComponent(VaporKeepAlive, () => ({ max: 2 }), {
            default: () =>
              createDynamicComponent(
                () => data.value.current,
                () => ({
                  n: data.value.n,
                }),
              ),
          })
          return keepAlive
        },
      })
      const { html } = define(App as any).render()
      expect(html()).toBe(`<div>foo 1</div>`)

      const cache = (keepAlive as any).__v_cache as Map<any, any>
      const fooFrag = Array.from(cache.values())[0] as DynamicFragment
      const scopeOnMount = fooFrag.inputScope?.active

      data.value = { current: Bar, n: 2 }
      await nextTick()
      expect(unmounted).toEqual([])
      calls.length = 0

      // `max` evicts the least recently used entry through the other prune
      // path, which has to tear its commit scope down the same way
      data.value = { current: Baz, n: 3 }
      await nextTick()
      expect(html()).toBe(`<div>baz 3</div><!--dynamic-component-->`)
      expect(unmounted).toEqual([`foo`])
      expect(calls).toEqual([])
      expect(scopeOnMount).toBe(true)
      expect(fooFrag.inputScope!.active).toBe(false)
    })

    test('should keep running the own effects of a cached VDOM child', async () => {
      const run = async (vapor: boolean) => {
        const renders: string[] = []
        const external = ref('x')
        const Page = defineComponent({
          name: 'page',
          props: ['n'],
          setup(props: any) {
            return () => {
              renders.push(`${props.n}:${external.value}`)
              return h('div', `page ${props.n} ${external.value}`)
            }
          },
        })
        const Other = defineComponent({
          name: 'other',
          props: ['n'],
          setup: () => () => h('div', 'other'),
        })
        const data = shallowRef<any>({ current: Page, n: 1 })
        const App = compile(
          `<script setup${vapor ? ' vapor' : ''}>
            const data = _data
          </script>
          <template>
            <KeepAlive>
              <component :is="data.current" :n="data.n" />
            </KeepAlive>
          </template>`,
          data,
          {},
          { vapor },
        )
        const root = document.createElement('div')
        const app = vapor ? createVaporApp(App) : createApp(App)
        app.use(vaporInteropPlugin).mount(root)
        const mounted = root.textContent

        data.value = { current: Other, n: 2 }
        await nextTick()
        const cached = renders.slice()

        // isolating the inputs must not freeze the child itself: a dependency
        // it owns still re-renders it offscreen, only with the props frozen
        // at the moment it was cached
        external.value = 'y'
        await nextTick()
        const whileCached = renders.slice()

        data.value = { current: Page, n: 3 }
        await nextTick()
        const after = root.textContent
        app.unmount()
        return { mounted, cached, whileCached, after, renders }
      }

      const vdom = await run(false)
      const vapor = await run(true)
      expect(vdom.whileCached).toEqual([`1:x`, `1:y`])
      expect(vdom.after).toBe(`page 3 y`)
      expect(vapor.mounted).toBe(vdom.mounted)
      expect(vapor.cached).toEqual(vdom.cached)
      expect(vapor.whileCached).toEqual(vdom.whileCached)
      expect(vapor.renders).toEqual(vdom.renders)
      expect(vapor.after).toBe(vdom.after)
    })

    test('should isolate props across a nested vapor child of a cached VDOM child', async () => {
      const calls: string[] = []
      const VaporInner = defineVaporComponent({
        props: { n: {} },
        setup(props: any) {
          watch(
            () => props.n,
            (value, oldValue) => calls.push(`inner ${oldValue} -> ${value}`),
            { flush: 'sync' },
          )
          const n0 = template('<span> </span>')() as any
          renderEffect(() => setText(child(n0) as any, props.n))
          return n0
        },
      })
      const VdomPage = defineComponent({
        name: 'page',
        props: ['n'],
        setup(props: any) {
          return () => h(VaporInner as any, { n: props.n })
        },
      })
      const Other = defineComponent({
        name: 'other',
        props: ['n'],
        setup: () => () => h('div', 'other'),
      })
      const data = shallowRef<any>({ current: VdomPage, n: 1 })
      const App = compile(
        `<script setup vapor>
          const data = _data
        </script>
        <template>
          <KeepAlive>
            <component :is="data.current" :n="data.n" />
          </KeepAlive>
        </template>`,
        data,
      )
      const { html } = define(App).render()
      expect(html()).toBe(`<span>1</span>`)

      data.value = { current: Other, n: 2 }
      await nextTick()
      expect(html()).toBe(`<div>other</div><!--dynamic-component-->`)
      expect(calls).toEqual([])

      data.value = { current: VdomPage, n: 3 }
      await nextTick()
      expect(html()).toBe(`<span>3</span><!--dynamic-component-->`)
      expect(calls).toEqual([`inner 1 -> 3`])
    })

    // vdom KeepAlive only keeps a component (or Suspense) root alive: content
    // whose root is an element is mounted and unmounted as usual, so a
    // component below that element never sees activated / deactivated
    describe('element root content is not kept alive', () => {
      test.each([
        ['direct vapor', true, true, false],
        ['direct vdom', false, false, false],
        ['direct vapor host, vdom child', true, false, false],
        ['suspense vapor', true, true, true],
        ['suspense vdom', false, false, true],
        ['suspense vapor host, vdom child', true, false, true],
      ])('%s', async (_, vapor, vaporChild, suspense) => {
        const calls: string[] = []
        const data = ref<any>({
          show: true,
          outer: true,
          log: (s: string) => calls.push(s),
        })
        const Child = compile(childSrc, data, {}, { vapor: vaporChild })
        const inner = suspense
          ? `<Suspense v-if="data.show"><div><components.Child /></div></Suspense>`
          : `<div v-if="data.show"><components.Child /></div>`
        const App = compile(
          withSetup(`<template>
            <KeepAlive v-if="data.outer">${inner}</KeepAlive>
          </template>`),
          data,
          { Child },
          { vapor },
        )
        const { html } = define({ render: () => h(App) }).render()
        expect(stripAnchors(html())).toBe(`<div><span>child</span></div>`)
        expect(calls.splice(0)).toEqual(['mounted'])

        data.value.show = false
        await nextTick()
        expect(stripAnchors(html())).toBe(``)
        expect(calls.splice(0)).toEqual(['unmounted'])

        data.value.show = true
        await nextTick()
        expect(stripAnchors(html())).toBe(`<div><span>child</span></div>`)
        expect(calls.splice(0)).toEqual(['mounted'])

        data.value.outer = false
        await nextTick()
        expect(stripAnchors(html())).toBe(``)
        expect(calls.splice(0)).toEqual(['unmounted'])
      })

      // a cached root is only reused at the root position: the same type and
      // key below an element root is a fresh instance (vdom)
      test.each([
        ['vapor', true],
        ['vdom', false],
      ])(
        '%s: a cached root is not reused below an element',
        async (_, vapor) => {
          const calls: string[] = []
          const data = ref<any>({
            root: true,
            nested: true,
            log: (s: string) => calls.push(s),
          })
          const Child = compile(childSrc, data, {}, { vapor })
          const App = compile(
            withSetup(`<template>
            <KeepAlive>
              <components.Child v-if="data.root" key="shared" />
              <div v-else>
                <components.Child v-if="data.nested" key="shared" />
              </div>
            </KeepAlive>
          </template>`),
            data,
            { Child },
            { vapor },
          )
          const { html } = define({ render: () => h(App) }).render()
          expect(stripAnchors(html())).toBe(`<span>child</span>`)
          expect(calls.splice(0).sort()).toEqual(['activated', 'mounted'])

          data.value.root = false
          await nextTick()
          expect(stripAnchors(html())).toBe(`<div><span>child</span></div>`)
          expect(calls.splice(0).sort()).toEqual(['deactivated', 'mounted'])

          data.value.root = true
          await nextTick()
          expect(stripAnchors(html())).toBe(`<span>child</span>`)
          expect(calls.splice(0).sort()).toEqual(['activated', 'unmounted'])
        },
      )

      // the fallback of a slot outlet below an element is plain content as
      // well: it mounts a fresh instance instead of taking over a cached root
      // of the same key (vdom)
      test.each([
        ['vapor', true, true],
        ['vdom', false, false],
        ['vapor wrapper in a vdom parent', true, false],
      ])(
        '%s: a cached root is not reused by a slot fallback below an element',
        async (_, vapor, vaporParent) => {
          const calls: string[] = []
          const data = ref<any>({
            root: true,
            provided: true,
            log: (s: string) => calls.push(s),
          })
          const Child = compile(childSrc, data, {}, { vapor })
          const Wrapper = compile(
            withSetup(`<template>
            <KeepAlive>
              <components.Child v-if="data.root" key="shared" />
              <div v-else>
                <slot><components.Child key="shared" /></slot>
              </div>
            </KeepAlive>
          </template>`),
            data,
            { Child },
            { vapor },
          )
          const App = compile(
            withSetup(`<template>
            <components.Wrapper>
              <span v-if="data.provided">content</span>
            </components.Wrapper>
          </template>`),
            data,
            { Wrapper },
            { vapor: vaporParent },
          )
          const { html } = define({ render: () => h(App) }).render()
          expect(stripAnchors(html())).toBe(`<span>child</span>`)
          expect(calls.splice(0).sort()).toEqual(['activated', 'mounted'])

          data.value.provided = false
          await nextTick()
          data.value.root = false
          await nextTick()
          expect(stripAnchors(html())).toBe(`<div><span>child</span></div>`)
          expect(calls.splice(0).sort()).toEqual(['deactivated', 'mounted'])

          data.value.provided = true
          await nextTick()
          expect(stripAnchors(html())).toBe(`<div><span>content</span></div>`)
          expect(calls.splice(0)).toEqual(['unmounted'])

          data.value.root = true
          await nextTick()
          expect(stripAnchors(html())).toBe(`<span>child</span>`)
          expect(calls.splice(0)).toEqual(['activated'])
        },
      )

      // a Teleport's children are not a cache position either: one with the
      // key of a cached root mounts a fresh instance (vdom)
      test.each([
        ['vapor', true],
        ['vdom', false],
      ])(
        '%s: a cached root is not reused by a Teleport child',
        async (_, vapor) => {
          const calls: string[] = []
          const data = ref<any>({
            root: true,
            to: document.createElement('div'),
            log: (s: string) => calls.push(s),
          })
          const Child = compile(childSrc, data, {}, { vapor })
          const App = compile(
            withSetup(`<template>
            <KeepAlive>
              <components.Child v-if="data.root" key="shared" />
              <Teleport v-else :to="data.to">
                <components.Child key="shared" />
              </Teleport>
            </KeepAlive>
          </template>`),
            data,
            { Child },
            { vapor },
          )
          const { html } = define({ render: () => h(App) }).render()
          const target = () => stripAnchors(data.value.to.innerHTML)
          expect(stripAnchors(html())).toBe(`<span>child</span>`)
          expect(calls.splice(0).sort()).toEqual(['activated', 'mounted'])

          data.value.root = false
          await nextTick()
          expect(stripAnchors(html())).toBe('')
          expect(target()).toBe(`<span>child</span>`)
          expect(calls.splice(0).sort()).toEqual(['deactivated', 'mounted'])

          data.value.root = true
          await nextTick()
          expect(stripAnchors(html())).toBe(`<span>child</span>`)
          expect(target()).toBe('')
          expect(calls.splice(0).sort()).toEqual(['activated', 'unmounted'])
        },
      )

      // an async root cached while pending, deactivated, then resolved to an
      // excluded name is not reused: re-entering the branch mounts a fresh
      // instance and leaving it unmounts (vdom)
      test.each([
        ['vapor host, vdom async', true, false],
        ['vapor host, vapor async', true, true],
        ['vdom', false, false],
      ])(
        '%s: pending async root resolved to an excluded name while deactivated',
        async (_, vapor, vaporAsync) => {
          const timeout = () => new Promise(r => setTimeout(r))
          let resolve!: (comp: any) => void
          const loader = () =>
            new Promise<any>(r => {
              resolve = r
            })
          const AsyncComp = vaporAsync
            ? defineVaporAsyncComponent(loader)
            : defineAsyncComponent(loader)
          const calls: string[] = []
          const data = ref<any>({
            show: true,
            log: (s: string) => calls.push(s),
          })
          const Foo = compile(
            `<script setup>
              import { ref, onActivated, onDeactivated, onUnmounted } from 'vue'
              defineOptions({ name: 'Foo' })
              const data = _data
              const count = ref(0)
              onActivated(() => data.value.log('activated'))
              onDeactivated(() => data.value.log('deactivated'))
              onUnmounted(() => data.value.log('unmounted'))
            </script>
            <template><button @click="count++">{{ count }}</button></template>`,
            data,
            {},
            { vapor },
          )
          const App = compile(
            withSetup(`<template>
              <KeepAlive exclude="Foo">
                <components.AsyncComp v-if="data.show" />
                <span v-else>off</span>
              </KeepAlive>
            </template>`),
            data,
            { AsyncComp },
            { vapor },
          )
          const { html, host } = define({ render: () => h(App) }).render()
          const button = () => host.querySelector('button')!

          data.value.show = false
          await nextTick()
          resolve(Foo)
          await timeout()
          await nextTick()

          data.value.show = true
          await nextTick()
          await nextTick()
          expect(stripAnchors(html())).toBe(`<button>0</button>`)
          expect(calls.splice(0)).toEqual([])

          button().click()
          await nextTick()
          expect(stripAnchors(html())).toBe(`<button>1</button>`)

          data.value.show = false
          await nextTick()
          expect(stripAnchors(html())).toBe(`<span>off</span>`)
          expect(calls.splice(0)).toEqual(['unmounted'])

          data.value.show = true
          await nextTick()
          await nextTick()
          expect(stripAnchors(html())).toBe(`<button>0</button>`)
          expect(calls.splice(0)).toEqual([])
        },
      )
    })
  })

  describe('Teleport', () => {
    test('mounts VDOM Teleport from createDynamicComponent', async () => {
      const target = document.createElement('div')
      target.id = 'interop-teleport-target'
      document.body.appendChild(target)

      try {
        const VaporChild = defineVaporComponent({
          setup() {
            return createDynamicComponent(
              () => Teleport,
              () => ({ to: '#interop-teleport-target' }),
              {
                default: () => template('<span>teleported</span>')(),
              },
              VaporComponentFlags.SINGLE_ROOT,
            )
          },
        })

        define({
          setup() {
            return () => h(VaporChild as any)
          },
        }).render()

        await nextTick()
        expect(target.innerHTML).toContain('<span>teleported</span>')
      } finally {
        target.remove()
      }
    })

    test('should patch vdom slot content in the new teleport target after move', async () => {
      const targetA = document.createElement('div')
      targetA.id = 'interop-slot-target-a'
      const targetB = document.createElement('div')
      targetB.id = 'interop-slot-target-b'
      document.body.append(targetA, targetB)

      const to = ref('#interop-slot-target-a')
      const useAltRoot = ref(false)

      try {
        const VaporChild = defineVaporComponent({
          setup() {
            return createComponent(
              VaporTeleport,
              () => ({
                to: to.value,
              }),
              {
                default: () => createSlot('default'),
              },
            )
          },
        })

        const App = defineComponent({
          setup() {
            return () =>
              h(VaporChild as any, null, {
                default: () => [
                  useAltRoot.value ? h('p', 'moved') : h('div', 'initial'),
                ],
              })
          },
        })

        const host = document.createElement('div')
        const app = createApp(App)
        app.use(vaporInteropPlugin)
        app.mount(host)
        await nextTick()

        expect(targetA.innerHTML).toBe('<div>initial</div>')
        expect(targetB.innerHTML).toBe('')

        to.value = '#interop-slot-target-b'
        await nextTick()

        expect(targetA.innerHTML).toBe('')
        expect(targetB.innerHTML).toBe('<div>initial</div>')

        useAltRoot.value = true
        await nextTick()

        expect(targetA.innerHTML).toBe('')
        expect(targetB.innerHTML).toBe('<p>moved</p>')
      } finally {
        targetA.remove()
        targetB.remove()
      }
    })

    test('keeps slot fallback before slot anchor after teleport move and fallback update', async () => {
      const targetA = document.createElement('div')
      targetA.id = 'interop-slot-fallback-target-a'
      const targetB = document.createElement('div')
      targetB.id = 'interop-slot-fallback-target-b'
      document.body.append(targetA, targetB)

      const to = ref('#interop-slot-fallback-target-a')
      const fallbackText = ref('fallback A')

      try {
        const VDomSlotOutlet = defineComponent({
          setup(_, { slots }) {
            return () =>
              renderSlot(slots, 'default', {}, () => [
                h('div', fallbackText.value),
              ])
          },
        })

        const VaporChild = defineVaporComponent({
          setup() {
            return createComponent(
              VaporTeleport,
              () => ({
                to: to.value,
              }),
              {
                default: () =>
                  createComponent(
                    VDomSlotOutlet as any,
                    null,
                    {
                      default: () =>
                        createSlot(
                          'default',
                          null,
                          undefined,
                          VaporSlotFlags.FORWARDED,
                        ),
                    },
                    VaporComponentFlags.SINGLE_ROOT,
                  ),
              },
            )
          },
        })

        const host = document.createElement('div')
        const app = createApp({
          render: () => h(VaporChild as any),
        })
        app.use(vaporInteropPlugin)
        app.mount(host)
        await nextTick()

        expect(targetA.innerHTML).toBe('<div>fallback A</div>')
        expect(targetB.innerHTML).toBe('')

        to.value = '#interop-slot-fallback-target-b'
        await nextTick()

        expect(targetA.innerHTML).toBe('')
        expect(targetB.innerHTML).toBe('<div>fallback A</div>')

        fallbackText.value = 'fallback B'
        await nextTick()

        expect(targetA.innerHTML).toBe('')
        expect(targetB.innerHTML).toBe('<div>fallback B</div>')
      } finally {
        targetA.remove()
        targetB.remove()
      }
    })

    test('patches a vdom child in a vapor teleport instead of remounting it', async () => {
      const target = document.createElement('div')
      target.id = 'interop-teleport-patch-target'
      document.body.appendChild(target)
      const data = ref({ flag: true })
      const mounted = vi.fn()
      const unmounted = vi.fn()
      const VDomChild = defineComponent({
        props: { flag: Boolean },
        setup(props) {
          onMounted(mounted)
          onUnmounted(unmounted)
          return () => h('p', String(props.flag))
        },
      })
      const App = compile(
        `<template>
          <Teleport to="#interop-teleport-patch-target">
            <components.VDomChild :flag="data.flag" />
          </Teleport>
        </template>`,
        data,
        { VDomChild },
      )
      const app = createVaporApp(App)
      app.use(vaporInteropPlugin)
      try {
        app.mount(document.createElement('div'))
        await nextTick()
        expect(target.innerHTML).toBe('<p>true</p>')

        data.value.flag = false
        await nextTick()
        expect(target.innerHTML).toBe('<p>false</p>')
        expect(mounted).toHaveBeenCalledTimes(1)
        expect(unmounted).not.toHaveBeenCalled()
      } finally {
        app.unmount()
        target.remove()
      }
    })
  })

  describe('Suspense', () => {
    function deferred() {
      let resolve!: () => void
      const promise = new Promise<void>(r => (resolve = r))
      return { promise, resolve }
    }

    async function flushResolution(promise: Promise<unknown>) {
      await promise
      await Promise.resolve()
      await nextTick()
      await nextTick()
    }

    test('preserves source order when an async vapor child precedes a dynamic sibling', async () => {
      const pending = deferred()
      const Tail = compile(`<template><i>tail</i></template>`, ref(null))
      const data = ref({ wait: pending.promise, current: shallowRef(Tail) })
      const AsyncChild = compile(
        `<script vapor>
          const data = _data
          await data.value.wait
        </script>
        <template><span>async</span></template>`,
        data,
      )
      const VaporParent = compile(
        `<template>
          <div>
            <components.AsyncChild />
            <component :is="data.current" />
          </div>
        </template>`,
        data,
        { AsyncChild },
      )
      const host = document.createElement('div')
      const app = createApp({
        render: () =>
          h(Suspense, null, {
            default: () => h(VaporParent),
            fallback: () => h('p', 'pending'),
          }),
      })
      app.use(vaporInteropPlugin)

      try {
        app.mount(host)
        expect(host.innerHTML).toBe('<p>pending</p>')

        pending.resolve()
        await flushResolution(pending.promise)

        expect(host.innerHTML).toBe('<div><span>async</span><i>tail</i></div>')
      } finally {
        app.unmount()
        host.remove()
      }
    })

    test('uses the live placeholder after a directive removes the old insertion anchor', async () => {
      const pending = deferred()
      const data = ref({ wait: pending.promise })
      const AsyncChild = compile(
        `<script vapor>
          const data = _data
          await data.value.wait
        </script>
        <template><span>async</span></template>`,
        data,
      )
      const VaporParent = compile(
        `<template>
          <div>
            <components.AsyncChild />
            <span v-remove>tail</span>
          </div>
        </template>`,
        data,
        { AsyncChild },
      )
      const host = document.createElement('div')
      const errorHandler = vi.fn()
      const remove = vi.fn((el: Element) => el.remove())
      const app = createApp({
        render: () =>
          h(Suspense, null, {
            default: () => h(VaporParent),
            fallback: () => h('p', 'pending'),
          }),
      })
      app.use(vaporInteropPlugin)
      app.directive('remove', remove)
      app.config.errorHandler = errorHandler

      try {
        app.mount(host)
        expect(host.innerHTML).toBe('<p>pending</p>')
        expect(remove).toHaveBeenCalledOnce()

        pending.resolve()
        await flushResolution(pending.promise)

        expect(errorHandler).not.toHaveBeenCalled()
        // the async child's `<!>` insertion anchor survives the directive
        // removing its sibling, keeping the deferred mount position stable
        expect(host.innerHTML).toBe('<div><span>async</span><!----></div>')
      } finally {
        app.unmount()
        host.remove()
      }
    })

    test('removes a pending async placeholder when its VDOM parent unmounts', async () => {
      const pending = deferred()
      const data = ref({ wait: pending.promise })
      let instance!: VaporComponentInstance
      const AsyncChild = compile(
        `<script vapor>
          const data = _data
          await data.value.wait
        </script>
        <template><span>async</span></template>`,
        data,
      )
      const setup = AsyncChild.setup
      AsyncChild.setup = (props: any, child: VaporComponentInstance) => {
        instance = child
        return setup(props, child)
      }
      const host = document.createElement('div')
      const errorHandler = vi.fn()
      const app = createApp({
        render: () =>
          h(Suspense, null, {
            default: () => h('div', [h(AsyncChild)]),
            fallback: () => h('p', 'pending'),
          }),
      })
      app.use(vaporInteropPlugin)
      app.config.errorHandler = errorHandler
      let mounted = false

      try {
        app.mount(host)
        mounted = true
        const placeholder = instance.block as Node
        expect(placeholder).toBeInstanceOf(Comment)

        app.unmount()
        mounted = false

        expect(placeholder.parentNode).toBeNull()

        pending.resolve()
        await flushResolution(pending.promise)
        expect(errorHandler).not.toHaveBeenCalled()
        expect(host.innerHTML).toBe('')
      } finally {
        pending.resolve()
        if (mounted) app.unmount()
        host.remove()
      }
    })

    test('removes a pending async placeholder disposed through its vapor parent scope', async () => {
      const pending = deferred()
      const data = ref({ wait: pending.promise })
      let instance!: VaporComponentInstance
      const AsyncChild = compile(
        `<script vapor>
          const data = _data
          await data.value.wait
        </script>
        <template><span>async</span></template>`,
        data,
      )
      const setup = AsyncChild.setup
      AsyncChild.setup = (props: any, child: VaporComponentInstance) => {
        instance = child
        return setup(props, child)
      }
      const VaporParent = compile(
        `<template><div><components.AsyncChild /><i>tail</i></div></template>`,
        data,
        { AsyncChild },
      )
      const host = document.createElement('div')
      const app = createApp({
        render: () =>
          h(Suspense, null, {
            default: () => h(VaporParent),
            fallback: () => h('p', 'pending'),
          }),
      })
      app.use(vaporInteropPlugin)
      let mounted = false

      try {
        app.mount(host)
        mounted = true
        const placeholder = instance.block as Node
        expect(placeholder.parentNode).not.toBeNull()

        app.unmount()
        mounted = false

        expect(placeholder.parentNode).toBeNull()
      } finally {
        if (mounted) app.unmount()
        pending.resolve()
        await flushResolution(pending.promise)
        host.remove()
      }
    })

    test('first-mounts a pending async component re-entered from KeepAlive cache', async () => {
      const pending = deferred()
      const data = ref({ wait: pending.promise })
      let instance!: VaporComponentInstance
      let setupCalls = 0
      const AsyncChild = compile(
        `<script vapor>
          const data = _data
          await data.value.wait
        </script>
        <template><span>async</span></template>`,
        data,
      )
      const setup = AsyncChild.setup
      AsyncChild.setup = (props: any, child: VaporComponentInstance) => {
        setupCalls++
        instance = child
        return setup(props, child)
      }
      const SyncChild = defineVaporComponent({
        setup: () => template('<span>sync</span>')(),
      })
      const current = shallowRef<any>(SyncChild)
      const VaporParent = defineVaporComponent({
        setup() {
          return createComponent(VaporKeepAlive, null, {
            default: () => createDynamicComponent(() => current.value),
          })
        },
      })
      const host = document.createElement('div')
      const app = createApp({
        render: () =>
          h(Suspense, null, {
            default: () => h(VaporParent),
            fallback: () => h('p', 'pending'),
          }),
      })
      app.use(vaporInteropPlugin)

      try {
        app.mount(host)
        current.value = AsyncChild
        await nextTick()
        current.value = SyncChild
        await nextTick()
        current.value = AsyncChild
        await nextTick()

        expect(setupCalls).toBe(1)
        expect(instance.isDeactivated).toBe(false)
        pending.resolve()
        await flushResolution(pending.promise)

        expect(instance.isMounted).toBe(true)
        expect(host.innerHTML).toBe(
          '<span>async</span><!--dynamic-component-->',
        )
      } finally {
        pending.resolve()
        app.unmount()
        host.remove()
      }
    })

    test('defers KeepAlive updates until its async setup child resolves', async () => {
      const pending = deferred()
      const asyncSetup = vi.fn()
      const syncSetup = vi.fn()
      const data = ref({
        wait: pending.promise,
        asyncSetup,
        syncSetup,
        current: shallowRef<any>(null),
      })
      const AsyncChild = compile(
        `<script vapor>
          const data = _data
          data.value.asyncSetup()
          await data.value.wait
        </script>
        <template><span>async</span></template>`,
        data,
      )
      const SyncChild = compile(
        `<script vapor>
          const data = _data
          data.value.syncSetup()
        </script>
        <template><span>sync</span></template>`,
        data,
      )
      data.value.current = AsyncChild
      const VaporParent = compile(
        `<script setup vapor>
          const data = _data
          const VaporKeepAlive = _components.VaporKeepAlive
        </script>
        <template>
          <VaporKeepAlive>
            <component :is="data.current" />
          </VaporKeepAlive>
        </template>`,
        data,
        { VaporKeepAlive },
      )
      const host = document.createElement('div')
      const app = createApp({
        render: () =>
          h(Suspense, null, {
            default: () => h(VaporParent),
            fallback: () => h('p', 'pending'),
          }),
      })
      app.use(vaporInteropPlugin)

      try {
        app.mount(host)

        data.value.current = SyncChild
        await nextTick()
        data.value.current = AsyncChild
        await nextTick()

        expect(asyncSetup).toHaveBeenCalledOnce()
        expect(syncSetup).not.toHaveBeenCalled()

        pending.resolve()
        await flushResolution(pending.promise)

        expect(asyncSetup).toHaveBeenCalledOnce()
        expect(syncSetup).not.toHaveBeenCalled()
        expect(host.innerHTML).toBe('<span>async</span>')

        data.value.current = SyncChild
        await nextTick()

        expect(syncSetup).toHaveBeenCalledOnce()
        expect(host.innerHTML).toBe('<span>sync</span><!--dynamic-component-->')
      } finally {
        pending.resolve()
        app.unmount()
        host.remove()
      }
    })

    test('defers KeepAlive updates for pending async wrappers', async () => {
      const pending = deferred()
      const syncSetup = vi.fn()
      const data = ref({ current: shallowRef<any>(null), syncSetup })
      const ResolvedChild = compile(
        `<template><span>async</span></template>`,
        data,
      )
      const loader = vi.fn(() => pending.promise.then(() => ResolvedChild))
      const AsyncChild = defineVaporAsyncComponent(loader)
      const SyncChild = compile(
        `<script vapor>
          const data = _data
          data.value.syncSetup()
        </script>
        <template><span>sync</span></template>`,
        data,
      )
      data.value.current = AsyncChild
      const VaporParent = compile(
        `<script setup vapor>
          const data = _data
          const VaporKeepAlive = _components.VaporKeepAlive
        </script>
        <template>
          <VaporKeepAlive>
            <component :is="data.current" />
          </VaporKeepAlive>
        </template>`,
        data,
        { VaporKeepAlive },
      )
      const host = document.createElement('div')
      const app = createApp({
        render: () =>
          h(Suspense, null, {
            default: () => h(VaporParent),
            fallback: () => h('p', 'pending'),
          }),
      })
      app.use(vaporInteropPlugin)
      let loaded!: Promise<unknown>

      try {
        app.mount(host)
        loaded = AsyncChild.__asyncLoader!()

        data.value.current = SyncChild
        await nextTick()
        data.value.current = AsyncChild
        await nextTick()

        expect(loader).toHaveBeenCalledOnce()
        expect(syncSetup).not.toHaveBeenCalled()

        pending.resolve()
        await flushResolution(loaded)

        expect(syncSetup).not.toHaveBeenCalled()
        expect(host.textContent).toBe('async')
      } finally {
        pending.resolve()
        await flushResolution(loaded)
        app.unmount()
        host.remove()
      }
    })

    test('skips transient components behind a KeepAlive root wrapper', async () => {
      const pending = deferred()
      const asyncSetup = vi.fn()
      const syncSetup = vi.fn()
      const data = ref({
        wait: pending.promise,
        asyncSetup,
        syncSetup,
        current: shallowRef<any>(null),
      })
      const AsyncChild = compile(
        `<script vapor>
          const data = _data
          data.value.asyncSetup()
          await data.value.wait
        </script>
        <template><span>async</span></template>`,
        data,
      )
      const SyncChild = compile(
        `<script vapor>
          const data = _data
          data.value.syncSetup()
        </script>
        <template><span>sync</span></template>`,
        data,
      )
      data.value.current = AsyncChild
      const Wrapper = compile(
        `<script setup vapor>
          const data = _data
        </script>
        <template><component :is="data.current" /></template>`,
        data,
      )
      const VaporParent = compile(
        `<script setup vapor>
          const VaporKeepAlive = _components.VaporKeepAlive
          const Wrapper = _components.Wrapper
        </script>
        <template>
          <VaporKeepAlive>
            <Wrapper />
          </VaporKeepAlive>
        </template>`,
        data,
        { VaporKeepAlive, Wrapper },
      )
      const host = document.createElement('div')
      const app = createApp({
        render: () =>
          h(Suspense, null, {
            default: () => h(VaporParent),
            fallback: () => h('p', 'pending'),
          }),
      })
      app.use(vaporInteropPlugin)

      try {
        app.mount(host)

        data.value.current = SyncChild
        await nextTick()
        data.value.current = AsyncChild
        await nextTick()

        expect([
          asyncSetup.mock.calls.length,
          syncSetup.mock.calls.length,
        ]).toEqual([1, 0])

        pending.resolve()
        await flushResolution(pending.promise)

        expect([
          asyncSetup.mock.calls.length,
          syncSetup.mock.calls.length,
        ]).toEqual([1, 0])
        expect(host.textContent).toBe('async')
      } finally {
        pending.resolve()
        await flushResolution(pending.promise)
        app.unmount()
        host.remove()
      }
    })

    test('skips transient components across nested KeepAlive roots', async () => {
      const pending = deferred()
      const asyncSetup = vi.fn()
      const syncSetup = vi.fn()
      const data = ref({
        wait: pending.promise,
        asyncSetup,
        syncSetup,
        current: shallowRef<any>(null),
      })
      const AsyncChild = compile(
        `<script vapor>
          const data = _data
          data.value.asyncSetup()
          await data.value.wait
        </script>
        <template><span>async</span></template>`,
        data,
      )
      const InnerRoot = compile(
        `<script setup vapor>
          const VaporKeepAlive = _components.VaporKeepAlive
          const AsyncChild = _components.AsyncChild
        </script>
        <template>
          <VaporKeepAlive>
            <AsyncChild />
          </VaporKeepAlive>
        </template>`,
        data,
        { VaporKeepAlive, AsyncChild },
      )
      const SyncChild = compile(
        `<script vapor>
          const data = _data
          data.value.syncSetup()
        </script>
        <template><span>sync</span></template>`,
        data,
      )
      data.value.current = InnerRoot
      const VaporParent = compile(
        `<script setup vapor>
          const data = _data
          const VaporKeepAlive = _components.VaporKeepAlive
        </script>
        <template>
          <VaporKeepAlive>
            <component :is="data.current" />
          </VaporKeepAlive>
        </template>`,
        data,
        { VaporKeepAlive },
      )
      const host = document.createElement('div')
      const app = createApp({
        render: () =>
          h(Suspense, null, {
            default: () => h(VaporParent),
            fallback: () => h('p', 'pending'),
          }),
      })
      app.use(vaporInteropPlugin)

      try {
        app.mount(host)

        data.value.current = SyncChild
        await nextTick()
        data.value.current = InnerRoot
        await nextTick()

        expect([
          asyncSetup.mock.calls.length,
          syncSetup.mock.calls.length,
        ]).toEqual([1, 0])

        pending.resolve()
        await flushResolution(pending.promise)

        expect([
          asyncSetup.mock.calls.length,
          syncSetup.mock.calls.length,
        ]).toEqual([1, 0])
        expect(host.textContent).toBe('async')
      } finally {
        pending.resolve()
        await flushResolution(pending.promise)
        app.unmount()
        host.remove()
      }
    })

    test('skips transient KeepAlive components in removed branches', async () => {
      const pending = deferred()
      const syncSetup = vi.fn()
      const data = ref({
        wait: pending.promise,
        syncSetup,
        show: true,
        current: shallowRef<any>(null),
      })
      const AsyncChild = compile(
        `<script vapor>
          const data = _data
          await data.value.wait
        </script>
        <template><span>async</span></template>`,
        data,
      )
      const SyncChild = compile(
        `<script vapor>
          const data = _data
          data.value.syncSetup()
        </script>
        <template><span>sync</span></template>`,
        data,
      )
      data.value.current = AsyncChild
      const Wrapper = compile(
        `<script setup vapor>
          const data = _data
        </script>
        <template>
          <component v-if="data.show" :is="data.current" />
        </template>`,
        data,
      )
      const VaporParent = compile(
        `<script setup vapor>
          const VaporKeepAlive = _components.VaporKeepAlive
          const Wrapper = _components.Wrapper
        </script>
        <template>
          <VaporKeepAlive>
            <Wrapper />
          </VaporKeepAlive>
        </template>`,
        data,
        { VaporKeepAlive, Wrapper },
      )
      const host = document.createElement('div')
      const app = createApp({
        render: () =>
          h(Suspense, null, {
            default: () => h(VaporParent),
            fallback: () => h('p', 'pending'),
          }),
      })
      app.use(vaporInteropPlugin)

      try {
        app.mount(host)

        data.value.current = SyncChild
        await nextTick()
        data.value.show = false
        await nextTick()

        expect(syncSetup).not.toHaveBeenCalled()

        pending.resolve()
        await flushResolution(pending.promise)

        expect(syncSetup).not.toHaveBeenCalled()
        expect(host.textContent).toBe('')
      } finally {
        pending.resolve()
        await flushResolution(pending.promise)
        app.unmount()
        host.remove()
      }
    })

    test.each([
      [
        'preserves deferred KeepAlive updates across nested async roots',
        false,
        1,
        'sync',
      ],
      [
        'skips transient KeepAlive components across nested async roots',
        true,
        0,
        '',
      ],
    ] as const)('%s', async (_, removeBranch, syncCalls, textContent) => {
      const outerPending = deferred()
      const innerPending = deferred()
      const outerBeforeMount = deferred()
      const asyncSetup = vi.fn()
      const syncSetup = vi.fn()
      const data = ref({
        outerWait: outerPending.promise,
        innerWait: innerPending.promise,
        outerBeforeMount: outerBeforeMount.resolve,
        asyncSetup,
        syncSetup,
        show: true,
        current: shallowRef<any>(null),
      })
      const InnerAsync = compile(
        `<script vapor>
          const data = _data
          data.value.asyncSetup()
          await data.value.innerWait
        </script>
        <template><span>async</span></template>`,
        data,
      )
      const OuterAsync = compile(
        `<script vapor>
          import { onBeforeMount } from 'vue'
          const data = _data
          const InnerAsync = _components.InnerAsync
          const VaporKeepAlive = _components.VaporKeepAlive
          onBeforeMount(() => data.value.outerBeforeMount())
          await data.value.outerWait
        </script>
        <template>
          <VaporKeepAlive>
            <InnerAsync />
          </VaporKeepAlive>
        </template>`,
        data,
        { InnerAsync, VaporKeepAlive },
      )
      const SyncChild = compile(
        `<script vapor>
          const data = _data
          data.value.syncSetup()
        </script>
        <template><span>sync</span></template>`,
        data,
      )
      data.value.current = OuterAsync
      const Wrapper = compile(
        `<script setup vapor>
          const data = _data
        </script>
        <template>
          <component v-if="data.show" :is="data.current" />
        </template>`,
        data,
      )
      const VaporParent = compile(
        `<script setup vapor>
          const VaporKeepAlive = _components.VaporKeepAlive
          const Wrapper = _components.Wrapper
        </script>
        <template>
          <VaporKeepAlive>
            <Wrapper />
          </VaporKeepAlive>
        </template>`,
        data,
        { VaporKeepAlive, Wrapper },
      )
      const host = document.createElement('div')
      const app = createApp({
        render: () =>
          h(Suspense, null, {
            default: () => h(VaporParent),
            fallback: () => h('p', 'pending'),
          }),
      })
      app.use(vaporInteropPlugin)

      try {
        app.mount(host)

        data.value.current = SyncChild
        await nextTick()

        outerPending.resolve()
        await outerBeforeMount.promise

        expect(asyncSetup).toHaveBeenCalledOnce()

        if (removeBranch) {
          data.value.show = false
          await nextTick()
        }

        innerPending.resolve()
        await flushResolution(innerPending.promise)

        expect(syncSetup).toHaveBeenCalledTimes(syncCalls)
        expect(host.textContent).toBe(textContent)
      } finally {
        outerPending.resolve()
        innerPending.resolve()
        await flushResolution(innerPending.promise)
        app.unmount()
        host.remove()
      }
    })

    test('does not defer KeepAlive updates across a nested Suspense boundary', async () => {
      const pending = deferred()
      const asyncSetup = vi.fn()
      const syncSetup = vi.fn()
      const data = ref({ wait: pending.promise, asyncSetup, syncSetup })
      const AsyncChild = compile(
        `<script vapor>
          const data = _data
          data.value.asyncSetup()
          await data.value.wait
        </script>
        <template><span>async</span></template>`,
        data,
      )
      const SyncChild = compile(
        `<script vapor>
          const data = _data
          data.value.syncSetup()
        </script>
        <template><span>sync</span></template>`,
        data,
      )
      const current = shallowRef<any>(AsyncChild)
      const Root = defineVaporComponent({
        setup() {
          // Exclude raw Suspense from caching to isolate boundary ownership.
          return createComponent(
            VaporKeepAlive,
            { include: 'Never' },
            {
              default: () =>
                createDynamicComponent(() =>
                  h(Suspense, null, {
                    default: () => h(current.value),
                    fallback: () => h('p', 'pending'),
                  }),
                ),
            },
          )
        },
      })
      const host = document.createElement('div')
      const app = createVaporApp(Root)
      app.use(vaporInteropPlugin)

      try {
        app.mount(host)
        expect(host.textContent).toBe('pending')

        current.value = SyncChild
        await nextTick()

        expect(asyncSetup).toHaveBeenCalledOnce()
        expect(syncSetup).toHaveBeenCalledOnce()
        expect(host.textContent).toBe('sync')
      } finally {
        pending.resolve()
        app.unmount()
        host.remove()
      }
    })

    test('skips transient KeepAlive branches when async setup starts after Suspense resolves', async () => {
      const pending = deferred()
      const asyncSetup = vi.fn()
      const syncSetup = vi.fn()
      const onResolve = vi.fn()
      const data = ref({
        wait: pending.promise,
        asyncSetup,
        syncSetup,
        current: shallowRef<any>(null),
      })
      const InitialChild = compile(
        `<template><span>initial</span></template>`,
        data,
      )
      const AsyncChild = compile(
        `<script vapor>
          const data = _data
          data.value.asyncSetup()
          await data.value.wait
        </script>
        <template><span>async</span></template>`,
        data,
      )
      const SyncChild = compile(
        `<script vapor>
          const data = _data
          data.value.syncSetup()
        </script>
        <template><span>sync</span></template>`,
        data,
      )
      data.value.current = InitialChild
      const VaporParent = compile(
        `<script setup vapor>
          const data = _data
          const VaporKeepAlive = _components.VaporKeepAlive
        </script>
        <template>
          <VaporKeepAlive>
            <component :is="data.current" />
          </VaporKeepAlive>
        </template>`,
        data,
        { VaporKeepAlive },
      )
      const host = document.createElement('div')
      const app = createApp({
        render: () =>
          h(
            Suspense,
            { onResolve },
            {
              default: () => h(VaporParent),
              fallback: () => h('p', 'pending'),
            },
          ),
      })
      app.use(vaporInteropPlugin)

      try {
        app.mount(host)
        await nextTick()

        expect(onResolve).toHaveBeenCalledOnce()
        expect(host.innerHTML).toBe('<span>initial</span>')

        data.value.current = AsyncChild
        await nextTick()
        data.value.current = SyncChild
        await nextTick()
        data.value.current = AsyncChild
        await nextTick()

        expect(asyncSetup).toHaveBeenCalledOnce()
        expect(syncSetup).not.toHaveBeenCalled()

        pending.resolve()
        await flushResolution(pending.promise)

        expect(asyncSetup).toHaveBeenCalledOnce()
        expect(syncSetup).not.toHaveBeenCalled()
        expect(host.innerHTML).toBe(
          '<span>async</span><!--dynamic-component-->',
        )

        data.value.current = SyncChild
        await nextTick()

        expect(syncSetup).toHaveBeenCalledOnce()
        expect(host.innerHTML).toBe('<span>sync</span><!--dynamic-component-->')
      } finally {
        pending.resolve()
        app.unmount()
        host.remove()
      }
    })

    describe('stale deferred KeepAlive updates', () => {
      function makeChildren(data: any) {
        const InitialChild = compile(
          `<template><span>initial</span></template>`,
          data,
        )
        const AsyncChild = compile(
          `<script vapor>
            const data = _data
            data.value.asyncSetup()
            await data.value.wait
          </script>
          <template><span>async</span></template>`,
          data,
        )
        const SyncChild = compile(
          `<script vapor>
            const data = _data
            data.value.syncSetup()
          </script>
          <template><span>sync</span></template>`,
          data,
        )
        return { InitialChild, AsyncChild, SyncChild }
      }

      // A VDOM async branch that stays pending while the suspense root is
      // toggled away from the active vapor branch.
      function makeOtherAsync(otherPending: { promise: Promise<void> }) {
        return defineComponent({
          async setup() {
            await otherPending.promise
            return () => h('span', 'other')
          },
        })
      }

      function mountSuspenseApp(branch: ShallowRef<any>) {
        const host = document.createElement('div')
        const app = createApp({
          render: () =>
            h(Suspense, null, {
              default: () => h(branch.value),
              fallback: () => h('p', 'fallback'),
            }),
        })
        app.use(vaporInteropPlugin)
        app.mount(host)
        return { host, app }
      }

      test('replays already-buffered updates when the pending root is skipped', async () => {
        const pending = deferred()
        const otherPending = deferred()
        const asyncSetup = vi.fn()
        const syncSetup = vi.fn()
        const data = ref({
          wait: pending.promise,
          asyncSetup,
          syncSetup,
          current: shallowRef<any>(null),
        })
        const { InitialChild, AsyncChild, SyncChild } = makeChildren(data)
        data.value.current = InitialChild
        const VaporParent = compile(
          `<script setup vapor>
            const data = _data
            const VaporKeepAlive = _components.VaporKeepAlive
          </script>
          <template>
            <VaporKeepAlive>
              <component :is="data.current" />
            </VaporKeepAlive>
          </template>`,
          data,
          { VaporKeepAlive },
        )
        const branch = shallowRef<any>(VaporParent)
        const { host, app } = mountSuspenseApp(branch)

        try {
          await nextTick()
          data.value.current = AsyncChild
          await nextTick()
          expect(asyncSetup).toHaveBeenCalledOnce()

          // buffered while armed; the effect stays dirty and will not be
          // re-notified for this dependency again
          data.value.current = SyncChild
          await nextTick()
          expect(syncSetup).not.toHaveBeenCalled()

          branch.value = makeOtherAsync(otherPending)
          await nextTick()
          branch.value = VaporParent
          await nextTick()

          // settling the skipped root must replay the buffered switch even
          // though no further owner effect is triggered
          pending.resolve()
          await flushResolution(pending.promise)

          expect(syncSetup).toHaveBeenCalledOnce()
          expect(host.innerHTML).toBe(
            '<span>sync</span><!--dynamic-component-->',
          )
        } finally {
          pending.resolve()
          otherPending.resolve()
          app.unmount()
          host.remove()
        }
      })

      test('replays stale updates in scheduler order across owner effects', async () => {
        const pending = deferred()
        const otherPending = deferred()
        const asyncSetup = vi.fn()
        const syncSetup = vi.fn()
        const data = ref({
          wait: pending.promise,
          asyncSetup,
          syncSetup,
          show: true,
          current: shallowRef<any>(null),
        })
        const { InitialChild, AsyncChild, SyncChild } = makeChildren(data)
        data.value.current = InitialChild
        const Wrapper = compile(
          `<script setup vapor>
            const data = _data
          </script>
          <template>
            <component v-if="data.show" :is="data.current" />
          </template>`,
          data,
        )
        const VaporParent = compile(
          `<script setup vapor>
            const VaporKeepAlive = _components.VaporKeepAlive
            const Wrapper = _components.Wrapper
          </script>
          <template>
            <VaporKeepAlive>
              <Wrapper />
            </VaporKeepAlive>
          </template>`,
          data,
          { VaporKeepAlive, Wrapper },
        )
        const branch = shallowRef<any>(VaporParent)
        const { host, app } = mountSuspenseApp(branch)

        try {
          await nextTick()
          data.value.current = AsyncChild
          await nextTick()
          expect(asyncSetup).toHaveBeenCalledOnce()

          // buffer the inner dynamic-component update
          data.value.current = SyncChild
          await nextTick()

          branch.value = makeOtherAsync(otherPending)
          await nextTick()
          branch.value = VaporParent
          await nextTick()

          // the outer v-if removal is buffered too; on replay it must run
          // before the buffered inner update so the removed branch never
          // mounts a transient component
          data.value.show = false
          await nextTick()

          expect(syncSetup).not.toHaveBeenCalled()
          expect(host.textContent).toBe('')

          pending.resolve()
          await flushResolution(pending.promise)
          expect(syncSetup).not.toHaveBeenCalled()
          expect(host.textContent).toBe('')
        } finally {
          pending.resolve()
          otherPending.resolve()
          app.unmount()
          host.remove()
        }
      })

      test('replays a gated flush when its pending branch is discarded', async () => {
        const pending = deferred()
        const otherPending = deferred()
        const asyncSetup = vi.fn()
        const syncSetup = vi.fn()
        const data = ref({
          wait: pending.promise,
          asyncSetup,
          syncSetup,
          current: shallowRef<any>(null),
        })
        const { InitialChild, AsyncChild, SyncChild } = makeChildren(data)
        data.value.current = InitialChild
        const VaporParent = compile(
          `<script setup vapor>
            const data = _data
            const VaporKeepAlive = _components.VaporKeepAlive
          </script>
          <template>
            <VaporKeepAlive>
              <component :is="data.current" />
            </VaporKeepAlive>
          </template>`,
          data,
          { VaporKeepAlive },
        )
        const branch = shallowRef<any>(VaporParent)
        const { host, app } = mountSuspenseApp(branch)

        try {
          await nextTick()
          expect(host.innerHTML).toBe('<span>initial</span>')

          // a foreign branch starts pending while the vapor branch stays the
          // visible active branch
          branch.value = makeOtherAsync(otherPending)
          await nextTick()

          // the async root mounts into the active branch but registers under
          // the foreign pending generation, so its registerDep callback runs
          data.value.current = AsyncChild
          await nextTick()
          expect(asyncSetup).toHaveBeenCalledOnce()

          // buffered while armed
          data.value.current = SyncChild
          await nextTick()
          expect(syncSetup).not.toHaveBeenCalled()

          // the root resolves; the flush parks in the foreign generation's
          // suspense effects, gated exactly like VDOM's retry
          pending.resolve()
          await flushResolution(pending.promise)
          expect(host.innerHTML).toBe(
            '<span>async</span><!--dynamic-component-->',
          )

          // toggling back discards the foreign generation while the active
          // branch survives. The retained flush must leave that generation
          // and replay the already-buffered switch.
          branch.value = VaporParent
          await nextTick()
          expect(syncSetup).toHaveBeenCalledOnce()
          expect(host.innerHTML).toBe(
            '<span>sync</span><!--dynamic-component-->',
          )
        } finally {
          pending.resolve()
          otherPending.resolve()
          app.unmount()
          host.remove()
        }
      })

      test('keeps a pending-branch flush gated on the boundary', async () => {
        const aPending = deferred()
        const bPending = deferred()
        const sibPending = deferred()
        const aSetup = vi.fn()
        const bSetup = vi.fn()
        const cSetup = vi.fn()
        const data = ref({
          aWait: aPending.promise,
          bWait: bPending.promise,
          aSetup,
          bSetup,
          cSetup,
          show: 1,
          current: shallowRef<any>(null),
        })
        const AsyncA = compile(
          `<script vapor>
            const data = _data
            data.value.aSetup()
            await data.value.aWait
          </script>
          <template><span>a</span></template>`,
          data,
        )
        const AsyncB = compile(
          `<script vapor>
            const data = _data
            data.value.bSetup()
            await data.value.bWait
          </script>
          <template><span>b</span></template>`,
          data,
        )
        const SyncC = compile(
          `<script vapor>
            const data = _data
            data.value.cSetup()
          </script>
          <template><span>c</span></template>`,
          data,
        )
        data.value.current = AsyncA
        const Wrapper = compile(
          `<script setup vapor>
            const data = _data
          </script>
          <template>
            <component v-if="data.show > 0" :is="data.current" />
          </template>`,
          data,
        )
        const VaporParent = compile(
          `<script setup vapor>
            const VaporKeepAlive = _components.VaporKeepAlive
            const Wrapper = _components.Wrapper
          </script>
          <template>
            <VaporKeepAlive>
              <Wrapper />
            </VaporKeepAlive>
          </template>`,
          data,
          { VaporKeepAlive, Wrapper },
        )
        // an unrelated async sibling keeps the boundary pending after the
        // KeepAlive root resolves
        const Sibling = defineComponent({
          async setup() {
            await sibPending.promise
            return () => h('span', 'sibling')
          },
        })

        const host = document.createElement('div')
        const app = createApp({
          render: () =>
            h(Suspense, null, {
              default: () => h('div', [h(VaporParent), h(Sibling)]),
              fallback: () => h('p', 'fallback'),
            }),
        })
        app.use(vaporInteropPlugin)
        app.mount(host)

        try {
          await nextTick()
          expect(host.textContent).toBe('fallback')
          expect(aSetup).toHaveBeenCalledOnce()

          // buffered while A is pending inside the pending branch
          data.value.current = AsyncB
          await nextTick()
          expect(bSetup).not.toHaveBeenCalled()

          // resolving only A must NOT replay the buffered switch yet - the
          // owners live in the pending branch, so the flush stays gated on
          // boundary resolution (VDOM parity); B mounting now would join the
          // current suspense cycle and keep the fallback up indefinitely
          aPending.resolve()
          await flushResolution(aPending.promise)
          expect(bSetup).not.toHaveBeenCalled()
          expect(host.textContent).toBe('fallback')

          // A different, still-clean owner effect must see the parked flush as
          // live. Otherwise it replays the buffered switch and mounts B early.
          data.value.show = 2
          await nextTick()
          expect(bSetup).not.toHaveBeenCalled()
          expect(cSetup).not.toHaveBeenCalled()
          expect(host.textContent).toBe('fallback')

          // The dirty dynamic-component effect already represents the latest
          // `current` value without another notification.
          data.value.current = SyncC
          await nextTick()
          expect(bSetup).not.toHaveBeenCalled()
          expect(cSetup).not.toHaveBeenCalled()
          expect(host.textContent).toBe('fallback')

          // the boundary resolves once the sibling settles; the gated flush
          // now renders only the latest switch
          sibPending.resolve()
          await flushResolution(sibPending.promise)
          expect(bSetup).not.toHaveBeenCalled()
          expect(cSetup).toHaveBeenCalledOnce()
          expect(host.textContent).toContain('sibling')
          expect(host.textContent).not.toContain('fallback')
          expect(host.innerHTML).toContain('<span>c</span>')
        } finally {
          aPending.resolve()
          bPending.resolve()
          sibPending.resolve()
          app.unmount()
          host.remove()
        }
      })

      test('flushes on the owning boundary resolve without waiting for a pending ancestor', async () => {
        const aPending = deferred()
        const otherPending = deferred()
        const aSetup = vi.fn()
        const syncSetup = vi.fn()
        const data = ref({
          wait: aPending.promise,
          asyncSetup: aSetup,
          syncSetup,
          current: shallowRef<any>(null),
        })
        const { AsyncChild, SyncChild } = makeChildren(data)
        data.value.current = AsyncChild
        const VaporParent = compile(
          `<script setup vapor>
            const data = _data
            const VaporKeepAlive = _components.VaporKeepAlive
          </script>
          <template>
            <VaporKeepAlive>
              <component :is="data.current" />
            </VaporKeepAlive>
          </template>`,
          data,
          { VaporKeepAlive },
        )
        // the VDOM layer between the inner boundary and the vapor chain makes
        // the chain register with the INNER boundary
        const Mid = defineComponent({ render: () => h(VaporParent) })
        const Wrap = defineComponent({
          render: () =>
            h(Suspense, null, {
              default: () => h(Mid),
              fallback: () => h('p', 'inner fallback'),
            }),
        })
        const branch = shallowRef<any>(Wrap)
        const { host, app } = mountSuspenseApp(branch)

        try {
          await nextTick()
          expect(aSetup).toHaveBeenCalledOnce()
          expect(host.textContent).toContain('inner fallback')

          // buffered while the root is pending
          data.value.current = SyncChild
          await nextTick()
          expect(syncSetup).not.toHaveBeenCalled()

          // the OUTER boundary starts a foreign pending branch; the inner
          // boundary (whose generation the state is keyed to) is untouched
          branch.value = makeOtherAsync(otherPending)
          await nextTick()

          // Recovery runs when its own boundary resolves, before ordinary
          // mount hooks are handed off to the pending ancestor, like VDOM.
          aPending.resolve()
          await flushResolution(aPending.promise)
          expect(host.innerHTML).toContain('<span>sync</span>')
          expect(syncSetup).toHaveBeenCalledOnce()

          // Discarding the ancestor's pending branch must not replay it.
          branch.value = Wrap
          await nextTick()
          expect(syncSetup).toHaveBeenCalledOnce()
          expect(host.innerHTML).toContain('<span>sync</span>')
        } finally {
          aPending.resolve()
          otherPending.resolve()
          app.unmount()
          host.remove()
        }
      })

      test('finishes a still-active async root after its Suspense generation is replaced', async () => {
        const pending = deferred()
        const otherPending = deferred()
        const asyncSetup = vi.fn()
        const data = ref({
          wait: pending.promise,
          asyncSetup,
          syncSetup: vi.fn(),
          current: shallowRef<any>(null),
        })
        const { InitialChild, AsyncChild } = makeChildren(data)
        data.value.current = InitialChild
        const VaporParent = compile(
          `<script setup vapor>
              const data = _data
              const VaporKeepAlive = _components.VaporKeepAlive
            </script>
            <template>
              <VaporKeepAlive>
                <component :is="data.current" />
              </VaporKeepAlive>
            </template>`,
          data,
          { VaporKeepAlive },
        )
        const branch = shallowRef<any>(VaporParent)
        const { host, app } = mountSuspenseApp(branch)

        try {
          await nextTick()
          data.value.current = AsyncChild
          await nextTick()
          expect(asyncSetup).toHaveBeenCalledOnce()

          branch.value = makeOtherAsync(otherPending)
          await nextTick()
          branch.value = VaporParent
          await nextTick()

          pending.resolve()
          await flushResolution(pending.promise)

          expect(asyncSetup).toHaveBeenCalledOnce()
          expect(host.innerHTML).toBe(
            '<span>async</span><!--dynamic-component-->',
          )
        } finally {
          pending.resolve()
          otherPending.resolve()
          app.unmount()
          host.remove()
        }
      })
    })

    test('renders vapor async wrapper with directive inside VDOM Suspense', async () => {
      const duration = 5
      const calls: string[] = []
      const error = new Error('directive error')
      const dir: VaporDirective = vi.fn(el => {
        ;(el as Element).setAttribute('data-custom', '')
        calls.push('directive')
        throw error
      })

      const VaporAsyncChild = defineVaporAsyncComponent({
        loader: () =>
          new Promise(resolve => {
            setTimeout(() => {
              resolve(
                defineVaporComponent({
                  setup() {
                    onBeforeMount(() => calls.push('beforeMount'))
                    onMounted(() => calls.push('mounted'))
                    return template('<div><button>click</button></div>')()
                  },
                }) as any,
              )
            }, duration)
          }),
      })

      const VaporParent = defineVaporComponent({
        setup() {
          return createComponent(
            Suspense as any,
            null,
            {
              default: () => {
                const child = createComponent(
                  VaporAsyncChild,
                  null,
                  null,
                  VaporComponentFlags.SINGLE_ROOT,
                )
                withVaporDirectives(child, [[dir]])
                return child
              },
              fallback: () => template('loading')(),
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { app, html } = define({
        setup() {
          return () => h(VaporParent as any)
        },
      }).render()
      const errorHandler = (app.config.errorHandler = vi.fn())

      expect(html()).toContain('loading')
      expect(dir).not.toHaveBeenCalled()

      await new Promise(resolve => setTimeout(resolve, duration + 1))
      await nextTick()

      expect(html()).toContain(
        '<div data-custom=""><button>click</button></div>',
      )
      expect(dir).toHaveBeenCalledOnce()
      expect(calls).toEqual(['directive', 'beforeMount', 'mounted'])
      expect(errorHandler).toHaveBeenCalledOnce()
      expect(errorHandler.mock.calls[0][0]).toBe(error)
      expect(
        'Runtime directive used on component with non-element root node',
      ).not.toHaveBeenWarned()
    })

    test('does not suspend vapor async wrapper with suspensible false inside VDOM Suspense', async () => {
      const duration = 5

      const VaporAsyncChild = defineVaporAsyncComponent({
        loader: () =>
          new Promise(resolve => {
            setTimeout(() => {
              resolve(
                defineVaporComponent({
                  setup() {
                    return template('<div><button>click</button></div>')()
                  },
                }) as any,
              )
            }, duration)
          }),
        suspensible: false,
      })

      const VaporParent = defineVaporComponent({
        setup() {
          return createComponent(
            Suspense as any,
            null,
            {
              default: () =>
                createComponent(
                  VaporAsyncChild,
                  null,
                  null,
                  VaporComponentFlags.SINGLE_ROOT,
                ),
              fallback: () => template('loading')(),
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporParent as any)
        },
      }).render()

      expect(html()).not.toContain('loading')
      expect(html()).toContain('<!--async component-->')

      await new Promise(resolve => setTimeout(resolve, duration + 1))
      await nextTick()

      expect(html()).toContain('<div><button>click</button></div>')
    })

    test('does not render a vapor async wrapper unmounted while loading inside VDOM Suspense', async () => {
      const innerSetup = vi.fn()
      let resolve!: (comp: any) => void
      const VaporAsyncChild = defineVaporAsyncComponent(
        () =>
          new Promise(r => {
            resolve = r
          }),
      )
      const Inner = defineVaporComponent({
        setup() {
          innerSetup()
          return template('<div>inner</div>')()
        },
      })
      const show = ref(true)
      const VaporParent = defineVaporComponent({
        setup() {
          return createComponent(
            Suspense as any,
            null,
            {
              default: () =>
                createIf(
                  () => show.value,
                  () =>
                    createComponent(
                      VaporAsyncChild,
                      null,
                      null,
                      VaporComponentFlags.SINGLE_ROOT,
                    ),
                ),
              fallback: () => template('loading')(),
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporParent as any)
        },
      }).render()
      expect(html()).toContain('loading')

      show.value = false
      await nextTick()
      resolve(Inner)
      await new Promise(r => setTimeout(r))
      await nextTick()

      expect(innerSetup).not.toHaveBeenCalled()
      expect(html()).not.toContain('inner')
    })

    test('owns the resolved branch of a vapor async wrapper inside VDOM Suspense', async () => {
      let wrapper!: VaporComponentInstance
      const VaporAsyncChild = defineVaporAsyncComponent(() =>
        Promise.resolve(
          defineVaporComponent({
            setup(_, instance) {
              wrapper = (instance as any).parent
              return template('<div>inner</div>')()
            },
          }) as any,
        ),
      )
      const VaporParent = defineVaporComponent({
        setup() {
          return createComponent(
            Suspense as any,
            null,
            {
              default: () =>
                createComponent(
                  VaporAsyncChild,
                  null,
                  null,
                  VaporComponentFlags.SINGLE_ROOT,
                ),
              fallback: () => template('loading')(),
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporParent as any)
        },
      }).render()
      await new Promise(r => setTimeout(r))
      await nextTick()
      expect(html()).toContain('<div>inner</div>')

      // the branch rendered after the loader settled is owned by the wrapper
      const frag = wrapper.block as DynamicFragment
      expect((frag.scope as any).subs.sub).toBe(wrapper.scope)
    })

    test('renders error component for vapor async wrapper inside VDOM Suspense', async () => {
      const tick = () => new Promise(resolve => setTimeout(resolve))

      let reject!: (error: Error) => void
      const VaporAsyncChild = defineVaporAsyncComponent({
        loader: () =>
          new Promise((_resolve, _reject) => {
            reject = _reject as (error: Error) => void
          }),
        errorComponent: defineVaporComponent({
          props: ['error'],
          setup(props: { error: Error }) {
            return template(props.error.message)()
          },
        }),
      })

      const VaporParent = defineVaporComponent({
        setup() {
          return createComponent(
            Suspense as any,
            null,
            {
              default: () =>
                createComponent(
                  VaporAsyncChild,
                  null,
                  null,
                  VaporComponentFlags.SINGLE_ROOT,
                ),
              fallback: () => template('loading')(),
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const host = document.createElement('div')
      const app = createApp({
        render: () => h(VaporParent as any),
      })
      const errorHandler = vi.fn()
      app.use(vaporInteropPlugin)
      app.config.errorHandler = errorHandler
      try {
        app.mount(host)

        expect(host.innerHTML).toContain('loading')

        reject(new Error('errored out'))
        await tick()
        await nextTick()

        expect(errorHandler).toHaveBeenCalled()
        expect(host.innerHTML).toContain('errored out')
      } finally {
        app.unmount()
        host.remove()
      }
    })

    test('does not fall through slots to error component for vapor async wrapper inside VDOM Suspense', async () => {
      const tick = () => new Promise(resolve => setTimeout(resolve))

      let reject!: (error: Error) => void
      const VaporAsyncChild = defineVaporAsyncComponent({
        loader: () =>
          new Promise((_resolve, _reject) => {
            reject = _reject as (error: Error) => void
          }),
        errorComponent: defineVaporComponent({
          setup() {
            const n0 = template('<div>error</div>')()
            insert(createSlot('default'), n0 as any as ParentNode)
            return n0
          },
        }),
      })

      const VaporParent = defineVaporComponent({
        setup() {
          return createComponent(
            Suspense as any,
            null,
            {
              default: () =>
                createComponent(
                  VaporAsyncChild,
                  null,
                  {
                    default: () => template('<span>slot content</span>')(),
                  },
                  VaporComponentFlags.SINGLE_ROOT,
                ),
              fallback: () => template('loading')(),
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const host = document.createElement('div')
      const app = createApp({
        render: () => h(VaporParent as any),
      })
      app.use(vaporInteropPlugin)
      const errorHandler = vi.fn()
      app.config.errorHandler = errorHandler
      try {
        app.mount(host)

        expect(host.innerHTML).toContain('loading')

        reject(new Error('errored out'))
        await tick()
        await nextTick()

        expect(errorHandler).toHaveBeenCalled()
        expect(host.innerHTML).toContain('error')
        expect(host.innerHTML).not.toContain('slot content')
      } finally {
        app.unmount()
        host.remove()
      }
    })

    test('renders async setup vapor component inside VDOM Suspense', async () => {
      const duration = 5

      const VaporAsyncChild = defineVaporComponent({
        async setup() {
          await new Promise(resolve => setTimeout(resolve, duration))
          return template('<div><button>click</button></div>')()
        },
      })

      const VaporParent = defineVaporComponent({
        setup() {
          return createComponent(
            Suspense as any,
            null,
            {
              default: () =>
                createComponent(
                  VaporAsyncChild,
                  null,
                  null,
                  VaporComponentFlags.SINGLE_ROOT,
                ),
              fallback: () => template('loading')(),
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporParent as any)
        },
      }).render()

      expect(html()).toContain('loading')

      await new Promise(resolve => setTimeout(resolve, duration + 1))
      await nextTick()

      expect(html()).toContain('<div><button>click</button></div>')
    })

    test('applies directive to async setup vapor component inside VDOM Suspense', async () => {
      const pending = deferred()
      const dir: VaporDirective = vi.fn(el => {
        ;(el as Element).setAttribute('data-custom', '')
      })
      const VaporAsyncChild = defineVaporComponent({
        async setup() {
          await pending.promise
          return template('<div>resolved</div>')()
        },
      })
      const VaporParent = defineVaporComponent({
        setup() {
          return createComponent(
            Suspense as any,
            null,
            {
              default: () => {
                const child = createComponent(
                  VaporAsyncChild,
                  null,
                  null,
                  VaporComponentFlags.SINGLE_ROOT,
                )
                withVaporDirectives(child, [[dir]])
                return child
              },
              fallback: () => template('loading')(),
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporParent as any)
        },
      }).render()

      expect(html()).toContain('loading')
      expect(dir).not.toHaveBeenCalled()

      pending.resolve()
      await flushResolution(pending.promise)

      expect(html()).toContain('<div data-custom="">resolved</div>')
      expect(dir).toHaveBeenCalledOnce()
      expect(
        'Runtime directive used on component with non-element root node',
      ).not.toHaveBeenWarned()
    })

    test('preserves render context for setup-returned helpers after async setup resumes', async () => {
      const duration = 5

      const Resolved = defineVaporComponent({
        setup() {
          return template('<div>resolved</div>')()
        },
      })

      const VaporAsyncChild = defineVaporComponent({
        components: {
          Page: Resolved,
        },
        async setup() {
          await new Promise(resolve => setTimeout(resolve, duration))
          function resolveLayout(name: string) {
            const component = resolveComponent(name)
            return typeof component === 'string' ? null : component
          }
          return { resolveLayout }
        },
        render(_ctx: any) {
          const Page = _ctx.resolveLayout('page')
          return Page
            ? createComponent(Page, null, null, VaporComponentFlags.SINGLE_ROOT)
            : []
        },
      })

      const { html } = define({
        render() {
          return h(Suspense as any, null, {
            default: () => h(VaporAsyncChild as any),
            fallback: () => h('span', 'loading'),
          })
        },
      }).render()

      expect(html()).toContain('<span>loading</span>')

      await new Promise(resolve => setTimeout(resolve, duration + 1))
      await nextTick()

      expect(html()).toContain('<div>resolved</div>')
      expect(
        'resolveComponent can only be used in render() or setup()',
      ).not.toHaveBeenWarned()
    })

    test('render effects created in render() after async setup are owned by the instance', async () => {
      const duration = 5
      const msg = ref('pending')
      let instanceInRender: any

      const VaporAsyncChild = defineVaporComponent({
        async setup() {
          let __temp: any, __restore: any
          ;(([__temp, __restore] = withAsyncContext(
            () => new Promise(resolve => setTimeout(resolve, duration)),
          )),
            (__temp = await __temp),
            __restore())
          return { msg }
        },
        render(_ctx: any) {
          instanceInRender = currentInstance
          const n = template('<div> </div>')()
          const x = child(n as any) as any
          renderEffect(() => setText(x, toDisplayString(_ctx.msg)))
          return n
        },
      })

      const { html } = define({
        render() {
          return h(Suspense as any, null, {
            default: () => h(VaporAsyncChild as any),
            fallback: () => h('span', 'loading'),
          })
        },
      }).render()

      expect(html()).toContain('<span>loading</span>')

      await new Promise(resolve => setTimeout(resolve, duration + 1))
      await nextTick()

      expect(html()).toContain('<div>pending</div>')
      expect(instanceInRender).not.toBe(null)

      msg.value = 'updated'
      await nextTick()
      expect(html()).toContain('<div>updated</div>')
    })

    test('renders async VDOM child inside VDOM Suspense', async () => {
      const duration = 5

      const VDomAsyncChild = defineComponent({
        async setup() {
          await new Promise(resolve => setTimeout(resolve, duration))
          return () => h('div', [h('button', 'click')])
        },
      })

      const VaporParent = defineVaporComponent({
        setup() {
          return createComponent(
            Suspense as any,
            null,
            {
              default: () =>
                createComponent(
                  VDomAsyncChild as any,
                  null,
                  null,
                  VaporComponentFlags.SINGLE_ROOT,
                ),
              fallback: () => template('loading')(),
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporParent as any)
        },
      }).render()

      expect(html()).toContain('loading')

      await new Promise(resolve => setTimeout(resolve, duration + 1))
      await nextTick()

      expect(html()).toContain('<div><button>click</button></div>')
    })

    test('renders async VDOM child from vapor slot outlet inside VDOM Suspense', async () => {
      const duration = 5

      const VaporSlotOutlet = defineVaporComponent({
        setup() {
          return createSlot('default')
        },
      })

      const VDomAsyncChild = defineComponent({
        async setup() {
          await new Promise(resolve => setTimeout(resolve, duration))
          return () => h('div', 'slot async')
        },
      })

      const App = defineComponent({
        setup() {
          return () =>
            h(Suspense, null, {
              default: () =>
                h(VaporSlotOutlet as any, null, {
                  default: () => [h(VDomAsyncChild as any)],
                }),
              fallback: () => h('div', 'loading'),
            })
        },
      })

      const { html } = define(App).render()

      expect(html()).toContain('loading')

      await new Promise(resolve => setTimeout(resolve, duration + 1))
      await nextTick()

      expect(html()).toContain('<div>slot async</div>')
    })

    test('renders async VDOM vnode via createDynamicComponent inside VDOM Suspense', async () => {
      const duration = 5

      const VDomAsyncChild = defineComponent({
        async setup() {
          await new Promise(resolve => setTimeout(resolve, duration))
          return () => h('button', 'vnode async')
        },
      })

      const VaporParent = defineVaporComponent({
        setup() {
          return createComponent(
            Suspense as any,
            null,
            {
              default: () =>
                createDynamicComponent(
                  () => h(VDomAsyncChild as any),
                  null,
                  null,
                  VaporComponentFlags.SINGLE_ROOT,
                ),
              fallback: () => template('loading')(),
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporParent as any)
        },
      }).render()

      expect(html()).toContain('loading')

      await new Promise(resolve => setTimeout(resolve, duration + 1))
      await nextTick()

      expect(html()).toContain('<button>vnode async</button>')
    })

    test('mounts VDOM Suspense from createDynamicComponent', async () => {
      const VaporChild = defineVaporComponent({
        setup() {
          return createDynamicComponent(
            () => Suspense,
            null,
            {
              default: () => template('<span>resolved</span>')(),
              fallback: () => template('<span>fallback</span>')(),
            },
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })

      const { html } = define({
        setup() {
          return () => h(VaporChild as any)
        },
      }).render()

      await nextTick()
      expect(html()).toContain('<span>resolved</span>')
    })

    test('mounted/activated hooks defer to the owning suspense boundary', async () => {
      const timeout = (n = 0) => new Promise(r => setTimeout(r, n))
      const order: string[] = []

      const VaporChild = defineVaporComponent({
        setup() {
          onMounted(() => order.push('vapor mounted'))
          return template('<div>vapor</div>', 1)()
        },
      })

      const AsyncSibling = defineComponent({
        async setup() {
          await timeout(5)
          return () => h('span', 'async')
        },
      })

      const { html } = define({
        setup() {
          return () =>
            h(
              Suspense,
              { onResolve: () => order.push('suspense resolved') },
              {
                default: () =>
                  h('div', [h(VaporChild as any), h(AsyncSibling)]),
                fallback: () => h('span', 'loading'),
              },
            )
        },
      }).render()

      await timeout(20)
      await nextTick()

      expect(html()).toContain('<div>vapor</div>')
      expect(order).toEqual(['suspense resolved', 'vapor mounted'])
    })

    // a page logging its mount, the hooks of a transition it nests, and the
    // async child keeping the boundary pending
    const HEAD = `<script setup>
      import { onMounted } from 'vue'
      const data = _data
      const components = _components
      onMounted(() => data.value.log('page mounted'))
    </script>`
    const hooks = `appear :css="false"
      @before-appear="data.log('nested beforeAppear')"
      @appear="data.log('nested appear')"`
    const ASYNC_CHILD = `<script setup>
      const data = _data
      await data.value.wait
      </script>
      <template><span>async</span></template>`

    // mounts `template` as the page of a pending boundary, applies `change`
    // while it pends, then reveals it
    const runWhilePending = async (
      vapor: boolean,
      template: string,
      data: Ref<any>,
      change: () => void,
      components: Record<string, any> = {},
    ) => {
      const calls: string[] = []
      const pending = deferred()
      data.value.wait = pending.promise
      data.value.log = (s: string) => calls.push(s)
      const AsyncChild = compile(ASYNC_CHILD, data, {}, { vapor })
      const Page = compile(
        HEAD + template,
        data,
        { AsyncChild, ...components },
        { vapor },
      )
      const host = document.createElement('div')
      document.body.appendChild(host)
      const app = createApp({
        setup: () => () => h(Suspense, null, { default: () => h(Page) }),
      })
      app.use(vaporInteropPlugin)
      try {
        app.mount(host)
        change()
        await nextTick()
        const whilePending = calls.slice()
        pending.resolve()
        await flushResolution(pending.promise)
        return { whilePending, calls: calls.slice(), host: host.innerHTML }
      } finally {
        app.unmount()
        host.remove()
      }
    }

    test('enters a transition nested in the pending branch on reveal', async () => {
      const nested = `<Transition ${hooks}><p>p</p></Transition>`
      const rows: {
        label: string
        vapor: boolean
        first: string
        components?: (data: Ref<any>) => Record<string, any>
      }[] = [
        { label: 'vdom', vapor: false, first: nested },
        { label: 'vapor', vapor: true, first: nested },
        {
          label: 'vdom Transition under a vapor parent',
          vapor: true,
          first: `<components.VdomTransition ${hooks}>
            <p>p</p>
          </components.VdomTransition>`,
          components: () => ({ VdomTransition: Transition }),
        },
        {
          label:
            'vdom component nesting its own Transition, under a vapor parent',
          vapor: true,
          first: `<components.VdomCard />`,
          components: data => ({
            VdomCard: compile(
              `<script setup>const data = _data</script>
              <template>
                <div>${nested}</div>
              </template>`,
              data,
              {},
              { vapor: false },
            ),
          }),
        },
        {
          label: 'vapor Transition under a vdom parent',
          vapor: false,
          first: `<components.VaporT />`,
          components: data => ({
            VaporT: compile(`<template>${nested}</template>`, data),
          }),
        },
      ]
      for (const { label, vapor, first, components } of rows) {
        const data = ref<any>({})
        const out = await runWhilePending(
          vapor,
          `<template>
            <div>
              ${first}
              <components.AsyncChild />
            </div>
          </template>`,
          data,
          () => {},
          components && components(data),
        )
        expect(out.whilePending, label).toEqual([])
        expect(out.calls, label).toEqual([
          'nested beforeAppear',
          'nested appear',
          'page mounted',
        ])
        expect(out.host, label).toContain('<p>p</p>')
      }
    })

    test('mounts a teleport of the pending branch on reveal with its transition', async () => {
      const run = async (vapor: boolean, disabled: boolean) => {
        const calls: string[] = []
        const pending = deferred()
        const data = ref<any>({
          wait: pending.promise,
          log: (s: string) => calls.push(s),
        })
        const AsyncChild = compile(ASYNC_CHILD, data, {}, { vapor })
        const Page = compile(
          HEAD +
            `<template>
            <div>
              <Teleport to="#tele-reveal" ${disabled ? 'disabled' : ''}>
                <Transition ${hooks}><p>p</p></Transition>
              </Teleport>
              <components.AsyncChild />
            </div>
          </template>`,
          data,
          { AsyncChild },
          { vapor },
        )
        const host = document.createElement('div')
        const target = document.createElement('div')
        target.id = 'tele-reveal'
        document.body.appendChild(host)
        document.body.appendChild(target)
        const app = createApp({
          setup: () => () => h(Suspense, null, { default: () => h(Page) }),
        })
        app.use(vaporInteropPlugin)
        try {
          app.mount(host)
          await nextTick()
          const whilePending = {
            calls: calls.slice(),
            target: target.innerHTML,
          }
          pending.resolve()
          await flushResolution(pending.promise)
          return {
            whilePending,
            calls: calls.slice(),
            target: target.innerHTML,
            host: host.innerHTML,
          }
        } finally {
          app.unmount()
          host.remove()
          target.remove()
        }
      }

      for (const disabled of [false, true]) {
        for (const vapor of [false, true]) {
          const label = `${vapor ? 'vapor' : 'vdom'} ${disabled ? 'disabled' : 'enabled'}`
          const out = await run(vapor, disabled)
          expect(out.whilePending, label).toEqual({ calls: [], target: '' })
          // the mount waits for the reveal: the content enters in the document
          expect(out.calls, label).toEqual([
            'nested beforeAppear',
            'page mounted',
            'nested appear',
          ])
          expect(out.target, label).toBe(disabled ? '' : '<p>p</p>')
          expect(out.host, label).toBe(
            disabled
              ? '<div><!--teleport start--><p>p</p><!--teleport end--><span>async</span></div>'
              : '<div><!--teleport start--><!--teleport end--><span>async</span></div>',
          )
        }
      }
    })

    test('enters a branch toggled into the pending branch on reveal', async () => {
      for (const vapor of [false, true]) {
        const label = vapor ? 'vapor' : 'vdom'
        const data = ref<any>({ show: false })
        const out = await runWhilePending(
          vapor,
          `<template>
            <div>
              <Transition ${hooks}><p v-if="data.show">p</p></Transition>
              <components.AsyncChild />
            </div>
          </template>`,
          data,
          () => (data.value.show = true),
        )
        expect(out.whilePending, label).toEqual([])
        expect(out.calls, label).toEqual([
          'nested beforeAppear',
          'nested appear',
          'page mounted',
        ])
        expect(out.host, label).toContain('<p>p</p>')
      }
    })

    test('enters rows added to the pending branch on reveal', async () => {
      const groupHooks = `appear :css="false"
        @before-appear="el => data.log('beforeAppear ' + el.textContent)"
        @appear="el => data.log('appear ' + el.textContent)"`
      // the rows of a fragment group are inserted by the list, those of a
      // tag group by the group into its element
      for (const tag of ['', 'tag="ul"']) {
        for (const vapor of [false, true]) {
          const label = `${vapor ? 'vapor' : 'vdom'} ${tag || 'fragment'}`
          const data = ref<any>({ items: [1] })
          const out = await runWhilePending(
            vapor,
            `<template>
              <div>
                <TransitionGroup ${tag} ${groupHooks}>
                  <li v-for="i in data.items" :key="i">{{ i }}</li>
                </TransitionGroup>
                <components.AsyncChild />
              </div>
            </template>`,
            data,
            () => data.value.items.push(2),
          )
          expect(out.whilePending, label).toEqual([])
          expect(out.calls, label).toEqual([
            'beforeAppear 1',
            'beforeAppear 2',
            'appear 1',
            'appear 2',
            'page mounted',
          ])
          expect(out.host, label).toContain('<li>1</li><li>2</li>')
        }
      }
    })
  })

  describe('current scope', () => {
    test('does not leak active scope after mounting sync-setup vapor child', () => {
      const VaporChild = defineVaporComponent({
        setup() {
          return template('<div>vapor</div>')()
        },
      })

      const host = document.createElement('div')
      const app = createApp({
        render: () => h(VaporChild as any),
      })
      app.use(vaporInteropPlugin)
      app.mount(host)

      expect(getCurrentScope()).toBeUndefined()
    })

    test('vapor component mounted via Suspense branch swap is not unmounted on resolve', async () => {
      const unmounted = vi.fn()

      const VaporChild = defineVaporComponent({
        setup() {
          return template('<span>sync vapor</span>')()
        },
      })

      const Page1 = defineComponent({
        setup() {
          return () => h('div', [h(VaporChild as any)])
        },
      })

      const VaporPage2 = defineVaporComponent({
        async setup() {
          onUnmounted(unmounted)
          return template('<div>page 2</div>')()
        },
      })

      const current = shallowRef<any>(Page1)
      const host = document.createElement('div')
      const app = createApp({
        render: () =>
          h(Suspense, null, {
            default: () => h(current.value),
          }),
      })
      app.use(vaporInteropPlugin)
      app.mount(host)
      await nextTick()
      expect(host.innerHTML).toContain('sync vapor')

      current.value = VaporPage2
      await nextTick()
      await new Promise(resolve => setTimeout(resolve))
      await nextTick()

      expect(host.innerHTML).toContain('page 2')
      expect(unmounted).not.toHaveBeenCalled()
    })
  })

  describe('VaporSlot vnode vs metadata', () => {
    beforeAll(() => enableVdomInVapor())

    test('mount and update do not throw when vs is missing (nuxt/ui #6395)', async () => {
      const tick = ref(0)
      const App = defineComponent({
        setup() {
          return () => {
            tick.value
            const vnode = createVNode(VaporSlot, {})
            delete (vnode as any).vs
            return vnode
          }
        },
      })

      const root = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin)
      const errorHandler = vi.fn()
      app.config.errorHandler = errorHandler

      expect(() => app.mount(root)).not.toThrow()

      tick.value++
      await nextTick()
      expect(root.childNodes.length).toBeGreaterThan(0)
      expect(errorHandler).not.toHaveBeenCalled()
      app.unmount()
    })

    test('mount and update do not throw when vs slot is missing', async () => {
      const tick = ref(0)
      const App = defineComponent({
        setup() {
          return () => {
            const vnode = createVNode(VaporSlot, {})
            ;(vnode as any).vs = {}
            return tick.value ? cloneVNode(vnode) : vnode
          }
        },
      })

      const root = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin)
      const errorHandler = vi.fn()
      app.config.errorHandler = errorHandler

      expect(() => app.mount(root)).not.toThrow()

      tick.value++
      await nextTick()
      expect(errorHandler).not.toHaveBeenCalled()
      app.unmount()
    })
  })

  describe('vnode hooks', () => {
    test('should invoke onVnodeBeforeMount/onVnodeBeforeUnmount on vapor child', async () => {
      const beforeMountSpy = vi.fn()
      const beforeUnmountSpy = vi.fn()

      const VaporChild = defineVaporComponent({
        setup() {
          return template('<div>vapor</div>')()
        },
      })

      const show = ref(true)
      const App = defineComponent({
        setup() {
          return () =>
            show.value
              ? h(VaporChild as any, {
                  onVnodeBeforeMount: beforeMountSpy,
                  onVnodeBeforeUnmount: beforeUnmountSpy,
                })
              : null
        },
      })

      const root = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin)
      app.mount(root)
      await nextTick()

      expect(beforeMountSpy).toHaveBeenCalledTimes(1)

      // unmount
      show.value = false
      await nextTick()
      expect(beforeUnmountSpy).toHaveBeenCalledTimes(1)
    })

    test('should invoke update hooks in VDOM order on vapor child self-update', async () => {
      const calls: string[] = []
      let flip!: () => void

      const VaporChild = defineVaporComponent({
        setup() {
          const alt = ref(false)
          onBeforeUpdate(() => calls.push('component beforeUpdate'))
          onUpdated(() => calls.push('component updated'))
          flip = () => {
            alt.value = true
          }
          return createIf(
            () => (alt.value ? 0 : 1),
            i =>
              i === 0
                ? template('<p>alt</p>')()
                : template('<div>base</div>')(),
            VaporIfFlags.CHAIN,
          )
        },
      })

      const App = defineComponent({
        setup() {
          return () =>
            h(VaporChild as any, {
              onVnodeBeforeUpdate: (vnode: any, prevVNode: any) => {
                expect((vnode.el as Element).tagName).toBe('DIV')
                expect((prevVNode.el as Element).tagName).toBe('DIV')
                calls.push('vnode beforeUpdate')
              },
              onVnodeUpdated: (vnode: any) => {
                expect((vnode.el as Element).tagName).toBe('P')
                calls.push('vnode updated')
              },
            })
        },
      })

      const root = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin)
      app.mount(root)

      expect(root.querySelector('div')!.textContent).toBe('base')

      flip()
      await nextTick()

      expect(root.querySelector('p')!.textContent).toBe('alt')
      expect(calls).toEqual([
        'component beforeUpdate',
        'vnode beforeUpdate',
        'component updated',
        'vnode updated',
      ])
    })

    test('vnode mounted runs before the activated hooks of a kept-alive child', async () => {
      const run = async (vapor: boolean) => {
        const calls: string[] = []
        const data = ref({ log: (hook: string) => calls.push(hook) })
        const Child = compile(
          `<script setup>
          import { onActivated, onMounted } from 'vue'
          const data = _data
          onMounted(() => data.value.log('child mounted'))
          onActivated(() => data.value.log('child activated'))
          </script>
          <template>
            <div>child</div>
          </template>`,
          data,
          {},
          { vapor },
        )
        const App = compile(
          `<script setup>
          const data = _data
          const components = _components
          </script>
          <template>
            <KeepAlive>
              <components.Child @vue:mounted="data.log('vnode mounted')" />
            </KeepAlive>
          </template>`,
          data,
          { Child },
          { vapor: false },
        )
        const app = createApp(App)
        app.use(vaporInteropPlugin)
        app.mount(document.createElement('div'))
        await nextTick()
        app.unmount()
        return calls
      }

      const vdom = await run(false)
      expect(vdom).toEqual([
        'child mounted',
        'vnode mounted',
        'child activated',
      ])
      expect(await run(true)).toEqual(vdom)
    })

    test.each([false, true])(
      'hooks of an async component fire on the component it resolves to (KeepAlive: %s)',
      async keepAlive => {
        const run = async (vapor: boolean) => {
          const calls: string[] = []
          const hook = (name: string) => (vnode: any) =>
            calls.push(`vnode ${name}: ${vnode ? 'vnode' : 'no vnode'}`)
          const data = ref({
            show: true,
            log: (entry: string) => calls.push(entry),
            beforeMount: hook('beforeMount'),
            mounted: hook('mounted'),
            beforeUnmount: hook('beforeUnmount'),
            unmounted: hook('unmounted'),
          })
          const Inner = compile(
            `<script setup>
            import {
              onActivated, onDeactivated, onMounted, onUnmounted,
            } from 'vue'
            const data = _data
            onMounted(() => data.value.log('inner mounted'))
            onUnmounted(() => data.value.log('inner unmounted'))
            onActivated(() => data.value.log('inner activated'))
            onDeactivated(() => data.value.log('inner deactivated'))
            </script>
            <template>
              <div>inner</div>
            </template>`,
            data,
            {},
            { vapor },
          )
          let resolve!: (comp: any) => void
          const loader = () => new Promise<any>(r => (resolve = r))
          const Async = vapor
            ? defineVaporAsyncComponent(loader)
            : defineAsyncComponent(loader)
          const child = `<components.Async
            v-if="data.show"
            @vue:before-mount="data.beforeMount"
            @vue:mounted="data.mounted"
            @vue:before-unmount="data.beforeUnmount"
            @vue:unmounted="data.unmounted"
          />`
          const App = compile(
            `<script setup>
            const data = _data
            const components = _components
            </script>
            <template>
              ${keepAlive ? `<KeepAlive>${child}</KeepAlive>` : child}
            </template>`,
            data,
            { Async },
            { vapor: false },
          )
          const app = createApp(App)
          app.use(vaporInteropPlugin)
          app.mount(document.createElement('div'))

          resolve(Inner)
          await new Promise(r => setTimeout(r))
          await nextTick()
          data.value.show = false
          await nextTick()
          if (keepAlive) {
            data.value.show = true
            await nextTick()
          }
          app.unmount()
          return calls
        }

        const vdom = await run(false)
        expect(vdom).toEqual(
          keepAlive
            ? [
                'vnode beforeMount: vnode',
                'inner mounted',
                'vnode mounted: vnode',
                'inner activated',
                'inner deactivated',
                'vnode unmounted: vnode',
                'inner activated',
                'vnode mounted: vnode',
                'vnode beforeUnmount: vnode',
                'inner deactivated',
                'inner unmounted',
                'vnode unmounted: vnode',
              ]
            : [
                'vnode beforeMount: vnode',
                'inner mounted',
                'vnode mounted: vnode',
                'vnode beforeUnmount: vnode',
                'inner unmounted',
                'vnode unmounted: vnode',
              ],
        )
        expect(await run(true)).toEqual(vdom)
      },
    )

    test('hooks of an async component resolving to an async component get the vnode', async () => {
      const run = async (vapor: boolean) => {
        const calls: string[] = []
        const hook = (name: string) => (vnode: any) =>
          calls.push(`vnode ${name}: ${vnode ? 'vnode' : 'no vnode'}`)
        const data = ref({
          show: true,
          log: (entry: string) => calls.push(entry),
          beforeMount: hook('beforeMount'),
          mounted: hook('mounted'),
          beforeUnmount: hook('beforeUnmount'),
          unmounted: hook('unmounted'),
        })
        const Leaf = compile(
          `<script setup>
          import { onMounted, onUnmounted } from 'vue'
          const data = _data
          onMounted(() => data.value.log('leaf mounted'))
          onUnmounted(() => data.value.log('leaf unmounted'))
          </script>
          <template>
            <div>leaf</div>
          </template>`,
          data,
          {},
          { vapor },
        )
        const defineAsync: (loader: () => Promise<any>) => any = vapor
          ? defineVaporAsyncComponent
          : defineAsyncComponent
        const Inner = defineAsync(() => Promise.resolve(Leaf))
        const Outer = defineAsync(() => Promise.resolve(Inner))
        const App = compile(
          `<script setup>
          const data = _data
          const components = _components
          </script>
          <template>
            <components.Outer
              v-if="data.show"
              @vue:before-mount="data.beforeMount"
              @vue:mounted="data.mounted"
              @vue:before-unmount="data.beforeUnmount"
              @vue:unmounted="data.unmounted"
            />
          </template>`,
          data,
          { Outer },
          { vapor: false },
        )
        const app = createApp(App)
        app.use(vaporInteropPlugin)
        app.mount(document.createElement('div'))

        await new Promise(r => setTimeout(r))
        await nextTick()
        data.value.show = false
        await nextTick()
        app.unmount()
        return calls
      }

      const vdom = await run(false)
      expect(vdom).toEqual([
        'vnode beforeMount: vnode',
        'leaf mounted',
        'vnode mounted: vnode',
        'vnode beforeUnmount: vnode',
        'leaf unmounted',
        'vnode unmounted: vnode',
      ])
      expect(await run(true)).toEqual(vdom)
    })
  })

  describe('transition', () => {
    const timeout = (n = 0) => new Promise(r => setTimeout(r, n))

    const makeHooks = () => {
      let finishLeave: (() => void) | undefined
      return {
        onLeave: vi.fn((_el: Element, done: () => void) => {
          finishLeave = done
        }),
        onEnter: vi.fn((_el: Element, done: () => void) => done()),
        onBeforeEnter: vi.fn(),
        onAfterEnter: vi.fn(),
        finishLeave: () => {
          finishLeave!()
          finishLeave = undefined
        },
      }
    }

    test('out-in + suspense: leaving async vapor component resolves leave and mounts next branch', async () => {
      const hooks = makeHooks()
      const VaporChild = defineVaporComponent({
        async setup() {
          await timeout()
          return template('<div>vapor</div>', 1)()
        },
      })
      const VdomChild = { setup: () => () => h('div', 'vdom') }
      const current = shallowRef<any>(VaporChild)
      const { host, html } = define({
        setup() {
          return () =>
            h(
              Transition,
              {
                mode: 'out-in',
                css: false,
                onLeave: hooks.onLeave,
                onEnter: hooks.onEnter,
              },
              {
                default: () =>
                  h(Suspense, null, {
                    default: () =>
                      h(current.value, {
                        key: current.value === VaporChild ? 'a' : 'b',
                      }),
                  }),
              },
            )
        },
      }).render()
      document.body.appendChild(host)

      await timeout(10)
      expect(html()).toContain('vapor')

      current.value = VdomChild
      await timeout(10)
      expect(hooks.onLeave).toHaveBeenCalledTimes(1)
      expect(html()).toContain('vapor')

      hooks.finishLeave()
      await timeout(10)
      expect(html()).toContain('vdom')
      expect(html()).not.toContain('vapor')
    })

    test('out-in + suspense: entering vapor component fires enter hooks once', async () => {
      const hooks = makeHooks()
      const VaporChild = compile(
        `<template><!-- ignored root --><div>vapor</div></template>`,
        ref(null),
      )
      const VdomChild = { setup: () => () => h('div', 'vdom') }
      const current = shallowRef<any>(VdomChild)
      const { host, html } = define({
        setup() {
          return () =>
            h(
              Transition,
              {
                mode: 'out-in',
                css: false,
                onLeave: hooks.onLeave,
                onEnter: hooks.onEnter,
                onBeforeEnter: hooks.onBeforeEnter,
                onAfterEnter: hooks.onAfterEnter,
              },
              {
                default: () =>
                  h(Suspense, null, {
                    default: () =>
                      h(current.value, {
                        key: current.value === VaporChild ? 'a' : 'b',
                      }),
                  }),
              },
            )
        },
      }).render()
      document.body.appendChild(host)

      expect(html()).toContain('vdom')
      current.value = VaporChild
      await nextTick()
      expect(hooks.onLeave).toHaveBeenCalledTimes(1)
      hooks.finishLeave()
      await nextTick()
      await nextTick()
      expect(html()).toContain('vapor')
      expect(hooks.onBeforeEnter).toHaveBeenCalledTimes(1)
      expect(hooks.onAfterEnter).toHaveBeenCalledTimes(1)
    })

    test('out-in + suspense: entering async vapor component fires enter hooks once', async () => {
      const hooks = makeHooks()
      const VaporChild = defineVaporComponent({
        async setup() {
          await timeout()
          return template('<div>vapor</div>', 1)()
        },
      })
      const VdomChild = { setup: () => () => h('div', 'vdom') }
      const current = shallowRef<any>(VdomChild)
      const { host, html } = define({
        setup() {
          return () =>
            h(
              Transition,
              {
                mode: 'out-in',
                css: false,
                onLeave: hooks.onLeave,
                onEnter: hooks.onEnter,
                onBeforeEnter: hooks.onBeforeEnter,
                onAfterEnter: hooks.onAfterEnter,
              },
              {
                default: () =>
                  h(Suspense, null, {
                    default: () =>
                      h(current.value, {
                        key: current.value === VaporChild ? 'a' : 'b',
                      }),
                  }),
              },
            )
        },
      }).render()
      document.body.appendChild(host)

      expect(html()).toContain('vdom')
      current.value = VaporChild
      await timeout(10)
      expect(hooks.onLeave).toHaveBeenCalledTimes(1)
      hooks.finishLeave()
      await timeout(10)
      expect(html()).toContain('vapor')
      expect(hooks.onBeforeEnter).toHaveBeenCalledTimes(1)
      expect(hooks.onAfterEnter).toHaveBeenCalledTimes(1)
    })

    test('default mode: leaving vapor component is removed after leave finishes', async () => {
      const hooks = makeHooks()
      const VaporChild = defineVaporComponent({
        async setup() {
          await timeout()
          return template('<div>vapor</div>', 1)()
        },
      })
      const VdomChild = { setup: () => () => h('div', 'vdom') }
      const current = shallowRef<any>(VaporChild)
      const { host, html } = define({
        setup() {
          return () =>
            h(
              Transition,
              { css: false, onLeave: hooks.onLeave },
              {
                default: () =>
                  h(Suspense, null, {
                    default: () =>
                      h(current.value, {
                        key: current.value === VaporChild ? 'a' : 'b',
                      }),
                  }),
              },
            )
        },
      }).render()
      document.body.appendChild(host)

      await timeout(10)
      current.value = VdomChild
      await nextTick()
      expect(hooks.onLeave).toHaveBeenCalledTimes(1)
      expect(html()).toContain('vapor')
      hooks.finishLeave()
      await nextTick()
      expect(html()).not.toContain('vapor')
      expect(html()).toContain('vdom')
    })

    test('out-in + suspense: leaving vapor branch completes after hooks re-clone', async () => {
      const hooks = makeHooks()
      const VaporChild = defineVaporComponent({
        setup() {
          return template('<div>vapor</div>', 1)()
        },
      })
      const VdomChild = { setup: () => () => h('div', 'vdom') }
      const current = shallowRef<any>(VaporChild)
      const tick = ref(0)
      const { host, html } = define({
        setup() {
          return () => {
            // reading tick makes a bump re-render the tree, which re-clones the
            // transition hooks onto the branch vnode (mirrors an intervening
            // parent render during an async page's resolve window in Nuxt).
            void tick.value
            return h(
              Transition,
              {
                mode: 'out-in',
                css: false,
                onLeave: hooks.onLeave,
                onEnter: hooks.onEnter,
              },
              {
                default: () =>
                  h(Suspense, null, {
                    default: () =>
                      h(current.value, {
                        key: current.value === VaporChild ? 'a' : 'b',
                      }),
                  }),
              },
            )
          }
        },
      }).render()
      document.body.appendChild(host)

      await timeout(10)
      expect(html()).toContain('vapor')

      tick.value++
      await nextTick()

      current.value = VdomChild
      await timeout(10)
      expect(hooks.onLeave).toHaveBeenCalledTimes(1)
      expect(html()).toContain('vapor')

      hooks.finishLeave()
      await timeout(10)
      expect(html()).toContain('vdom')
      expect(html()).not.toContain('vapor')
    })

    test('uses latest transition hooks when a vapor root branch switches', async () => {
      const data = ref({ show: true })
      const useSecondHook = ref(false)
      const firstLeave = vi.fn((_el: Element, done: () => void) => done())
      const secondLeave = vi.fn((_el: Element, done: () => void) => done())
      const VaporChild = compile(
        `<template>
          <div v-if="data.show">first</div>
          <div v-else>second</div>
        </template>`,
        data,
      )
      const { html } = define({
        setup() {
          return () =>
            h(
              Transition,
              {
                css: false,
                onLeave: useSecondHook.value ? secondLeave : firstLeave,
              },
              { default: () => h(VaporChild as any) },
            )
        },
      }).render()

      expect(html()).toContain('first')

      useSecondHook.value = true
      await nextTick()

      data.value.show = false
      await nextTick()

      expect(firstLeave).not.toHaveBeenCalled()
      expect(secondLeave).toHaveBeenCalledTimes(1)
      expect(html()).toContain('second')
    })
  })

  describe('css vars', () => {
    test('applies vdom owner css vars through a vapor root child', async () => {
      const data = ref({ color: 'red', show: true })
      const Child = compile(
        `<template><div v-if="data.show">a</div><span v-else>b</span></template>`,
        data,
      )
      const App = compile(
        `<script setup>const data = _data; const components = _components</script>
        <template><components.Child /></template>
        <style>div { color: v-bind('data.color') }</style>`,
        data,
        { Child },
        { vapor: false },
      )
      const { html } = define(App as any).render()
      await nextTick()
      expect(html()).toBe('<div style="--v51566ce1: red;">a</div>')

      data.value.color = 'green'
      await nextTick()
      expect(html()).toBe('<div style="--v51566ce1: green;">a</div>')

      // a root swap inside the vapor child is re-applied by the owner's observer
      data.value.show = false
      await nextTick()
      expect(html()).toBe('<span style="--v51566ce1: green;">b</span><!--if-->')
    })

    // coverage guard: the owner rewrites through the interop fragment's
    // updated hook once the vdom child has patched its root
    test('vapor owner css vars follow a vdom root child re-render', async () => {
      const data = ref({ color: 'red', show: true })
      const VDomChild = compile(
        `<script setup>const data = _data</script>
        <template><div v-if="data.show">a</div><span v-else>b</span></template>`,
        data,
        {},
        { vapor: false },
      )
      const App = compile(
        `<template><components.VDomChild /></template>
        <style>div { color: v-bind('data.color') }</style>`,
        data,
        { VDomChild },
      )
      const { html } = define(App as any).render()
      expect(html()).toBe('<div style="--v51566ce1: red;">a</div>')

      data.value.show = false
      await nextTick()
      expect(html()).toBe('<span style="--v51566ce1: red;">b</span>')
    })

    test('vapor owner css vars reach replacement slot roots in a vdom child', async () => {
      const data = ref({ color: 'red', show: true })
      const VDomChild = compile(
        `<script setup>const data = _data</script>
        <template><slot /></template>`,
        data,
        {},
        { vapor: false },
      )
      const App = compile(
        `<template><components.VDomChild><p v-if="data.show">a</p><span v-else>b</span></components.VDomChild></template>
        <style>p, span { color: v-bind('data.color') }</style>`,
        data,
        { VDomChild },
      )
      const { host } = define(App as any).render()
      await nextTick()
      expect(host.firstElementChild!.outerHTML).toBe(
        '<p style="--v51566ce1: red;">a</p>',
      )

      data.value.show = false
      await nextTick()
      expect(host.firstElementChild!.outerHTML).toBe(
        '<span style="--v51566ce1: red;">b</span>',
      )

      data.value.color = 'green'
      await nextTick()
      expect(host.firstElementChild!.outerHTML).toBe(
        '<span style="--v51566ce1: green;">b</span>',
      )

      data.value.show = true
      await nextTick()
      expect(host.firstElementChild!.outerHTML).toBe(
        '<p style="--v51566ce1: green;">a</p>',
      )
    })

    test('vapor owner css vars reach a vdom child rooted at a slot outlet', async () => {
      const data = ref({ color: 'red' })
      const VDomChild = compile(
        `<script setup>const data = _data</script>
        <template><slot /></template>`,
        data,
        {},
        { vapor: false },
      )
      const App = compile(
        `<template><components.VDomChild><p>a</p></components.VDomChild></template>
        <style>p { color: v-bind('data.color') }</style>`,
        data,
        { VDomChild },
      )
      const { html } = define(App as any).render()
      await nextTick()
      expect(html()).toBe('<p style="--v51566ce1: red;">a</p>')

      data.value.color = 'green'
      await nextTick()
      expect(html()).toBe('<p style="--v51566ce1: green;">a</p>')
    })
  })

  describe('error handling', () => {
    test('vdom parent captures error thrown in vapor child setup', async () => {
      const err = new Error('foo')
      const fn = vi.fn()
      const show = ref(false)

      const VaporChild = defineVaporComponent({
        setup() {
          throw err
        },
      })

      const Parent = defineComponent({
        setup() {
          onErrorCaptured((err, instance, info) => {
            fn(err, info)
            return false
          })
          return () => (show.value ? h(VaporChild as any) : h('div', 'ok'))
        },
      })

      const root = document.createElement('div')
      const app = createApp(Parent)
      app.use(vaporInteropPlugin)
      app.mount(root)
      expect(root.innerHTML).toBe('<div>ok</div>')

      show.value = true
      await nextTick()
      expect(fn).toHaveBeenCalledWith(err, 'setup function')

      show.value = false
      await nextTick()
      expect(root.innerHTML).toBe('<div>ok</div>')

      expect(() => app.unmount()).not.toThrow()
      expect(`returned non-block value`).toHaveBeenWarned()
    })
  })

  // #15442
  test.each([true, false])(
    'should merge component listeners across interop (Vapor parent: %s)',
    vaporParent => {
      const onStatic = vi.fn()
      const onObject = vi.fn()
      const data = ref({ onStatic, listeners: { click: onObject } })
      const Child = compile(
        `<script setup ${vaporParent ? '' : 'vapor'}>
          defineEmits(['click'])
        </script>
        <template><button @click="$emit('click')">click</button></template>`,
        ref(null),
        {},
        { vapor: !vaporParent },
      )
      const Parent = compile(
        `<script setup ${vaporParent ? 'vapor' : ''}>
          const data = _data
          const Child = _components.Child
        </script>
        <template><Child @click="data.onStatic" v-on="data.listeners" /></template>`,
        data,
        { Child },
        { vapor: vaporParent },
      )
      const { host } = define(Parent).render()
      const button = host.querySelector('button')!
      button.click()
      expect(onStatic).toHaveBeenCalledTimes(1)
      expect(onObject).toHaveBeenCalledTimes(1)
    },
  )

  // #15493
  test.each([false, true])(
    'should pass props to functional vdom components (declared: %s)',
    async declared => {
      const data = ref({ msg: 'hello' })
      const VDomChild: FunctionalComponent<{ msg: string }> = props =>
        h('div', props.msg)
      if (declared) VDomChild.props = ['msg']

      const App = compile(
        `<template><components.VDomChild :msg="data.msg" /></template>`,
        data,
        { VDomChild },
      )
      const { html } = define(App).render()

      expect(html()).toBe('<div>hello</div>')

      data.value.msg = 'world'
      await nextTick()
      expect(html()).toBe('<div>world</div>')
    },
  )

  test('should exclude declared emit listeners from optional functional vdom props', () => {
    const onClick = vi.fn()
    const VDomChild: FunctionalComponent<any> = (props, { attrs, emit }) => {
      expect(props).toBe(attrs)
      expect(props.onClick).toBeUndefined()
      expect('onClick' in props).toBe(false)
      expect(Object.keys(props)).toEqual(['msg'])
      return h('button', { onClick: () => emit('click') }, props.msg)
    }
    VDomChild.emits = ['click']

    const App = compile(
      `<template>
        <components.VDomChild msg="hello" @click="data.onClick" />
      </template>`,
      ref({ onClick }),
      { VDomChild },
    )
    const { html, host } = define(App).render()

    expect(html()).toBe('<button>hello</button>')
    host.querySelector('button')!.click()
    expect(onClick).toHaveBeenCalledTimes(1)
  })
  test.each([
    [true, true],
    [true, false],
    [false, true],
    [false, false],
  ])(
    'should invoke component vnode hooks once across interop (Vapor parent: %s, inheritAttrs: %s)',
    async (vaporParent, inheritAttrs) => {
      const hooks = {
        onVnodeBeforeMount: vi.fn(),
        onVnodeMounted: vi.fn(),
        onVnodeBeforeUpdate: vi.fn(),
        onVnodeUpdated: vi.fn(),
        onVnodeBeforeUnmount: vi.fn(),
        onVnodeUnmounted: vi.fn(),
      }
      const data = ref({
        show: true,
        id: 'a',
        bindings: { key: 'child', ref_for: true, ref_key: 'r', ...hooks },
        readAttrs: (): Record<string, unknown> => ({}),
      })
      const Child = compile(
        `<script setup ${vaporParent ? '' : 'vapor'}>
          import { useAttrs } from 'vue'
          defineOptions({ inheritAttrs: ${inheritAttrs} })
          defineProps(['id'])
          const attrs = useAttrs()
          _data.value.readAttrs = () => attrs
        </script>
        <template><div>{{ id }}</div></template>`,
        data,
        {},
        { vapor: !vaporParent },
      )
      const Parent = compile(
        `<script setup ${vaporParent ? 'vapor' : ''}>
          const data = _data
          const Child = _components.Child
        </script>
        <template><Child v-if="data.show" :id="data.id" title="parent" v-bind="data.bindings" /></template>`,
        data,
        { Child },
        { vapor: vaporParent },
      )
      const { host, app } = define(Parent).render()
      expect(host.textContent).toBe('a')
      expect(hooks.onVnodeBeforeMount).toHaveBeenCalledTimes(1)
      expect(hooks.onVnodeMounted).toHaveBeenCalledTimes(1)

      data.value.id = 'b'
      await nextTick()
      expect(host.textContent).toBe('b')
      expect(hooks.onVnodeBeforeUpdate).toHaveBeenCalledTimes(1)
      expect(hooks.onVnodeUpdated).toHaveBeenCalledTimes(1)

      const attrs = data.value.readAttrs()
      expect({ ...attrs }).toEqual({ title: 'parent' })
      for (const key of Object.keys(data.value.bindings)) {
        expect(attrs[key]).toBeUndefined()
        expect(key in attrs).toBe(false)
        expect(Object.getOwnPropertyDescriptor(attrs, key)).toBeUndefined()
      }

      data.value.show = false
      await nextTick()
      expect(host.querySelector('div')).toBeNull()
      expect(hooks.onVnodeBeforeUnmount).toHaveBeenCalledTimes(1)
      expect(hooks.onVnodeUnmounted).toHaveBeenCalledTimes(1)
      for (const hook of Object.values(hooks)) {
        expect(hook.mock.calls[0][0].type).toBe(Child)
      }

      data.value.show = true
      await nextTick()
      expect(host.textContent).toBe('b')
      app.unmount()
      expect(hooks.onVnodeBeforeUnmount).toHaveBeenCalledTimes(2)
      expect(hooks.onVnodeUnmounted).toHaveBeenCalledTimes(2)
    },
  )

  test('should refresh emit listeners when no child update is triggered', async () => {
    const childBeforeUpdate = vi.fn()
    const removed: string[] = []
    const data = ref({
      items: [
        { id: 1, name: 'a' },
        { id: 2, name: 'b' },
        { id: 3, name: 'c' },
      ],
      remove: (i: number) => {
        removed.push(`${i}:${data.value.items[i].name}`)
        data.value.items = data.value.items.filter((_, n) => n !== i)
      },
    })
    const Row = compile(
      `<script setup vapor>
        import { onBeforeUpdate } from 'vue'
        defineProps(['name'])
        const emit = defineEmits(['remove'])
        onBeforeUpdate(_components.childBeforeUpdate)
      </script>
      <template><button @click="emit('remove')">{{ name }}</button></template>`,
      data,
      { childBeforeUpdate },
    )
    const App = compile(
      `<script setup>
        const data = _data
        const Row = _components.Row
      </script>
      <template>
        <Row
          v-for="(item, i) in data.items"
          :key="item.id"
          :name="item.name"
          @remove="data.remove(i)"
        />
      </template>`,
      data,
      { Row },
      { vapor: false },
    )
    const { host } = define(App).render()

    // each click must reach the listener from the parent's latest render
    for (let i = 0; i < 3; i++) {
      host.querySelector('button')!.click()
      await nextTick()
    }
    expect(removed).toEqual(['0:a', '0:b', '0:c'])
    expect(host.innerHTML).toBe('')
    // ...without updating the child, which vdom also skips
    expect(childBeforeUpdate).not.toHaveBeenCalled()
  })

  test('should skip updating the child for listener-only changes in production', async () => {
    const childBeforeUpdate = vi.fn()
    const data = ref({ todos: ['a', 'b'], text: '' })
    const TodoItem = compile(
      `<script setup vapor>
        import { onBeforeUpdate } from 'vue'
        defineProps(['title'])
        const emit = defineEmits(['remove'])
        onBeforeUpdate(_components.childBeforeUpdate)
      </script>
      <template><li @click="emit('remove')">{{ title }}</li></template>`,
      data,
      { childBeforeUpdate },
    )
    const App = compile(
      `<script setup>
        const data = _data
        const TodoItem = _components.TodoItem
      </script>
      <template>
        <p>{{ data.text }}</p>
        <TodoItem
          v-for="(todo, index) in data.todos"
          :key="todo"
          :title="todo"
          @remove="data.todos.splice(index, 1)"
        />
      </template>`,
      data,
      { TodoItem },
      { vapor: false },
    )
    __DEV__ = false
    try {
      const { host } = define(App).render()
      data.value.text = 'x'
      await nextTick()
      expect(host.innerHTML).toBe('<p>x</p><li>a</li><li>b</li>')
      expect(childBeforeUpdate).not.toHaveBeenCalled()

      // the skipped child must still call the listener from the latest render
      host.querySelector('li')!.click()
      await nextTick()
      host.querySelector('li')!.click()
      await nextTick()
      expect(data.value.todos).toEqual([])
      expect(childBeforeUpdate).not.toHaveBeenCalled()
    } finally {
      __DEV__ = true
    }
  })

  test('should refresh emit listeners on KeepAlive reactivation', async () => {
    const calls: string[] = []
    const data = ref({
      view: 'row',
      handler: () => calls.push('first'),
    })
    const Row = compile(
      `<script setup vapor>
        const emit = defineEmits(['foo'])
      </script>
      <template><button @click="emit('foo')">row</button></template>`,
      data,
    )
    const App = compile(
      `<script setup>
        const data = _data
        const { Row, Other } = _components
      </script>
      <template>
        <KeepAlive>
          <component
            :is="data.view === 'row' ? Row : Other"
            @foo="data.handler"
          />
        </KeepAlive>
      </template>`,
      data,
      { Row, Other: { render: () => h('i', 'other') } },
      { vapor: false },
    )
    const { host } = define(App).render()

    host.querySelector('button')!.click()
    data.value.view = 'other'
    await nextTick()
    data.value.handler = () => calls.push('second')
    data.value.view = 'row'
    await nextTick()
    host.querySelector('button')!.click()
    expect(calls).toEqual(['first', 'second'])
  })

  describe('emit reads the current vnode after a skipped update', () => {
    test('listener swap after a forced-but-equal reactivation', async () => {
      const calls: string[] = []
      const data = ref({ view: 'row', handler: () => calls.push('first') })
      const Row = compile(
        `<script setup vapor>
          defineProps(['name'])
          const emit = defineEmits(['foo'])
        </script>
        <template><button @click="emit('foo')">{{ name }}</button></template>`,
        data,
      )
      const App = compile(
        `<script setup>
          const data = _data
          const { Row, Other } = _components
        </script>
        <template>
          <KeepAlive>
            <component
              :is="data.view === 'row' ? Row : Other"
              name="x"
              @foo="data.handler"
            ><span>slot</span></component>
          </KeepAlive>
        </template>`,
        data,
        { Row, Other: { render: () => h('i', 'other') } },
        { vapor: false },
      )
      const { host } = define(App).render()

      host.querySelector('button')!.click()
      expect(calls).toEqual(['first'])

      // reactivating with equal props still forces an update (children), so
      // the props source computed re-runs and stabilizes to the previous
      // snapshot object; the listener must not be read through it
      data.value.view = 'other'
      await nextTick()
      data.value.view = 'row'
      await nextTick()
      expect(host.innerHTML).toContain('<button>x</button>')

      data.value.handler = () => calls.push('second')
      await nextTick()
      host.querySelector('button')!.click()
      expect(calls).toEqual(['first', 'second'])
    })

    test('v-model in v-for writes through the latest index after a removal', async () => {
      const data = ref({
        items: [
          { id: 1, val: 'a' },
          { id: 2, val: 'b' },
          { id: 3, val: 'c' },
        ],
      })
      const Item = compile(
        `<script setup vapor>
          const model = defineModel()
        </script>
        <template><button @click="model = 'x'">{{ model }}</button></template>`,
        data,
      )
      const App = compile(
        `<script setup>
          const data = _data
          const Item = _components.Item
        </script>
        <template>
          <Item v-for="(item, i) in data.items" :key="item.id" v-model="data.items[i].val" />
        </template>`,
        data,
        { Item },
        { vapor: false },
      )
      const { host } = define(App).render()
      // rows 2 and 3 keep their modelValue; only the uncached
      // onUpdate:modelValue closure over `i` changes, which vdom skips
      data.value.items = data.value.items.slice(1)
      await nextTick()
      expect(host.innerHTML).toBe('<button>b</button><button>c</button>')
      host.querySelector('button')!.click()
      await nextTick()
      expect(data.value.items.map(i => i.val)).toEqual(['x', 'c'])
      expect(host.innerHTML).toBe('<button>x</button><button>c</button>')
    })

    test('dynamic event name swap between two declared emits', async () => {
      const calls: string[] = []
      const bu = vi.fn()
      const data = ref({ evt: 'foo', handler: (e: string) => calls.push(e) })
      const Child = compile(
        `<script setup vapor>
          import { onBeforeUpdate } from 'vue'
          const emit = defineEmits(['foo', 'bar'])
          onBeforeUpdate(_components.bu)
        </script>
        <template>
          <button id="f" @click="emit('foo', 'foo')">f</button>
          <button id="b" @click="emit('bar', 'bar')">b</button>
        </template>`,
        data,
        { bu },
      )
      const App = compile(
        `<script setup>
          const data = _data
          const Child = _components.Child
        </script>
        <template><Child @[data.evt]="data.handler" /></template>`,
        data,
        { Child },
        { vapor: false },
      )
      const { host } = define(App).render()
      ;(host.querySelector('#f') as HTMLElement).click()
      expect(calls).toEqual(['foo'])
      // onFoo -> onBar keeps the key count, and both are emit listeners, so
      // vdom skips the update although the key set changed
      data.value.evt = 'bar'
      await nextTick()
      ;(host.querySelector('#f') as HTMLElement).click()
      ;(host.querySelector('#b') as HTMLElement).click()
      expect(calls).toEqual(['foo', 'bar'])
      expect(bu).not.toHaveBeenCalled()
    })

    test('.once listener swapped before and after the first emit', async () => {
      const calls: string[] = []
      const data = ref({ handler: () => calls.push('h1') })
      const Child = compile(
        `<script setup vapor>
          const emit = defineEmits(['foo'])
        </script>
        <template><button @click="emit('foo')">f</button></template>`,
        data,
      )
      const App = compile(
        `<script setup>
          const data = _data
          const Child = _components.Child
        </script>
        <template><Child @foo.once="data.handler" /></template>`,
        data,
        { Child },
        { vapor: false },
      )
      const { host } = define(App).render()
      data.value.handler = () => calls.push('h2')
      await nextTick()
      host.querySelector('button')!.click()
      expect(calls).toEqual(['h2'])
      data.value.handler = () => calls.push('h3')
      await nextTick()
      host.querySelector('button')!.click()
      expect(calls).toEqual(['h2'])
    })

    // the same tree in pure vdom and pure vapor already behaves this way
    for (const vapor of [false, true]) {
      test(`parity: KeepAlive listener swap in pure ${vapor ? 'vapor' : 'vdom'}`, async () => {
        const calls: string[] = []
        const data = ref({ view: 'row', handler: () => calls.push('first') })
        const Row = compile(
          `<script setup ${vapor ? 'vapor' : ''}>
            defineProps(['name'])
            const emit = defineEmits(['foo'])
          </script>
          <template><button @click="emit('foo')">{{ name }}</button></template>`,
          data,
          {},
          { vapor },
        )
        const App = compile(
          `<script setup ${vapor ? 'vapor' : ''}>
            const data = _data
            const { Row, Other } = _components
          </script>
          <template>
            <KeepAlive>
              <component :is="data.view === 'row' ? Row : Other" name="x" @foo="data.handler"><span>slot</span></component>
            </KeepAlive>
          </template>`,
          data,
          { Row, Other: { render: () => h('i', 'other') } },
          { vapor },
        )
        const { host } = define(App).render()
        host.querySelector('button')!.click()
        data.value.view = 'other'
        await nextTick()
        data.value.view = 'row'
        await nextTick()
        data.value.handler = () => calls.push('second')
        await nextTick()
        host.querySelector('button')!.click()
        expect(calls).toEqual(['first', 'second'])
      })
    }
  })
  // a vdom child under a KeepAlive root takes the attrs as props; the vapor
  // descent must not re-apply them onto its cached nodes on reactivation
  describe('KeepAlive root fallthrough into a vdom child', () => {
    test('installs a listener once, across reactivations', async () => {
      const calls: string[] = []
      const data = ref({ ok: true, spy: () => calls.push('c') })
      const VdomButton = defineComponent({ render: () => h('button', 'btn') })
      const Child = compile(
        `<script setup vapor>
          const data = _data
          const VdomButton = _components.VdomButton
        </script>
        <template>
          <KeepAlive><VdomButton v-if="data.ok" /></KeepAlive>
        </template>`,
        data,
        { VdomButton },
      )
      const App = compile(
        `<script setup>
          const data = _data
          const Child = _components.Child
        </script>
        <template><Child @click="data.spy" /></template>`,
        data,
        { Child },
        { vapor: false },
      )
      const { host } = define(App).render()
      host.querySelector('button')!.click()
      expect(calls).toEqual(['c'])

      data.value.ok = false
      await nextTick()
      data.value.ok = true
      await nextTick()
      host.querySelector('button')!.click()
      expect(calls).toEqual(['c', 'c'])

      // a second cycle must not stack another listener either
      data.value.ok = false
      await nextTick()
      data.value.ok = true
      await nextTick()
      host.querySelector('button')!.click()
      expect(calls).toEqual(['c', 'c', 'c'])
    })

    test('a compiled vdom child receives the listener and the class', async () => {
      const calls: string[] = []
      const data = ref({ ok: true, spy: () => calls.push('c') })
      const VdomButton = compile(
        `<script setup>
          const label = 'btn'
        </script>
        <template><button>{{ label }}</button></template>`,
        data,
        {},
        { vapor: false },
      )
      const Child = compile(
        `<script setup vapor>
          const data = _data
          const VdomButton = _components.VdomButton
        </script>
        <template>
          <KeepAlive><VdomButton v-if="data.ok" /></KeepAlive>
        </template>`,
        data,
        { VdomButton },
      )
      const App = compile(
        `<script setup>
          const data = _data
          const Child = _components.Child
        </script>
        <template><Child class="outer" @click="data.spy" /></template>`,
        data,
        { Child },
        { vapor: false },
      )
      const { host } = define(App).render()
      expect(host.querySelector('button')!.className).toBe('outer')
      host.querySelector('button')!.click()
      expect(calls).toEqual(['c'])

      data.value.ok = false
      await nextTick()
      data.value.ok = true
      await nextTick()
      expect(host.querySelector('button')!.className).toBe('outer')
      host.querySelector('button')!.click()
      expect(calls).toEqual(['c', 'c'])
    })

    test('a vdom child that declares the event consumes it as an emit', async () => {
      const calls: string[] = []
      const data = ref({ ok: true, spy: () => calls.push('c') })
      const VdomButton = compile(
        `<script setup>
          const emit = defineEmits(['click'])
        </script>
        <template><button @click="emit('click')">btn</button></template>`,
        data,
        {},
        { vapor: false },
      )
      const Child = compile(
        `<script setup vapor>
          const data = _data
          const VdomButton = _components.VdomButton
        </script>
        <template>
          <KeepAlive><VdomButton v-if="data.ok" /></KeepAlive>
        </template>`,
        data,
        { VdomButton },
      )
      const App = compile(
        `<script setup>
          const data = _data
          const Child = _components.Child
        </script>
        <template><Child @click="data.spy" /></template>`,
        data,
        { Child },
        { vapor: false },
      )
      const { host } = define(App).render()
      data.value.ok = false
      await nextTick()
      data.value.ok = true
      await nextTick()
      // the declared emit is the only route to the handler; a native
      // listener installed on top of it would report the click twice
      host.querySelector('button')!.click()
      expect(calls).toEqual(['c'])
    })

    test('a vapor child under a KeepAlive root still inherits attrs', async () => {
      const calls: string[] = []
      const data = ref({ ok: true, spy: () => calls.push('c') })
      const VaporButton = compile(
        `<script setup vapor>
          const label = 'btn'
        </script>
        <template><button>{{ label }}</button></template>`,
        data,
      )
      const Child = compile(
        `<script setup vapor>
          const data = _data
          const VaporButton = _components.VaporButton
        </script>
        <template>
          <KeepAlive><VaporButton v-if="data.ok" /></KeepAlive>
        </template>`,
        data,
        { VaporButton },
      )
      const App = compile(
        `<script setup>
          const data = _data
          const Child = _components.Child
        </script>
        <template><Child class="outer" @click="data.spy" /></template>`,
        data,
        { Child },
        { vapor: false },
      )
      const { host } = define(App).render()
      expect(host.querySelector('button')!.className).toBe('outer')
      host.querySelector('button')!.click()
      expect(calls).toEqual(['c'])

      data.value.ok = false
      await nextTick()
      data.value.ok = true
      await nextTick()
      expect(host.querySelector('button')!.className).toBe('outer')
      host.querySelector('button')!.click()
      expect(calls).toEqual(['c', 'c'])
    })

    test('a native element under a KeepAlive root still inherits attrs', async () => {
      const calls: string[] = []
      const data = ref({ ok: true, spy: () => calls.push('c') })
      const Child = compile(
        `<script setup vapor>
          const data = _data
        </script>
        <template>
          <KeepAlive><button v-if="data.ok">btn</button></KeepAlive>
        </template>`,
        data,
      )
      const App = compile(
        `<script setup>
          const data = _data
          const Child = _components.Child
        </script>
        <template><Child class="outer" @click="data.spy" /></template>`,
        data,
        { Child },
        { vapor: false },
      )
      const { host } = define(App).render()
      host.querySelector('button')!.click()
      data.value.ok = false
      await nextTick()
      data.value.ok = true
      await nextTick()
      expect(host.querySelector('button')!.className).toBe('outer')
      host.querySelector('button')!.click()
      expect(calls).toEqual(['c', 'c'])
    })
  })

  // a vapor slot outlet fed by a vdom parent is a fragment root: vdom warns
  // and never inherits the attrs, whether the slot renders content or fallback
  describe('fallthrough attrs on a vdom-fed slot outlet root', () => {
    const shapes = {
      content: {
        Child: `<template><slot /></template>`,
        App: `<template><Child class="outer"><div id="x">c</div></Child></template>`,
      },
      fallback: {
        Child: `<template><slot><div id="x">f</div></slot></template>`,
        App: `<template><Child class="outer" /></template>`,
      },
      'KeepAlive content': {
        Child: `<template><KeepAlive><slot /></KeepAlive></template>`,
        App: `<template><Child class="outer"><div id="x">c</div></Child></template>`,
      },
    }
    for (const [name, { Child: childSrc, App: appSrc }] of Object.entries(
      shapes,
    )) {
      test(name, () => {
        const data = ref(null)
        const Child = compile(childSrc, data)
        const App = compile(
          `<script setup>
            const Child = _components.Child
          </script>
          ${appSrc}`,
          data,
          { Child },
          { vapor: false },
        )
        const { host } = define(App).render()
        expect(host.querySelector('#x')!.className).toBe('')
        expect('Extraneous non-props attributes (class)').toHaveBeenWarnedTimes(
          1,
        )
      })
    }
  })

  test('vdom template ref to an exposing vapor child only exposes its own keys', () => {
    const data = ref<any>(null)
    const Child = compile(
      `<script setup vapor>
        import { ref } from 'vue'
        const foo = ref('foo')
        defineExpose({ foo })
      </script>
      <template><div>{{ foo }}</div></template>`,
      data,
    )
    const App = compile(
      `<script setup>
        import { ref } from 'vue'
        const Child = _components.Child
        const child = ref()
        _data.value = () => child.value
      </script>
      <template><Child ref="child" /></template>`,
      data,
      { Child },
      { vapor: false },
    )
    define(App).render()

    const child = data.value()
    expect(child.foo).toBe('foo')
    for (const key of ['$el', '$forceUpdate', '$attrs', '$parent', '$']) {
      expect(child[key]).toBeUndefined()
      expect(key in child).toBe(false)
    }
  })

  test('vdom template ref to a vapor child without defineExpose is a closed object', () => {
    const data = ref<any>(null)
    const Child = compile(`<template><div /></template>`, data)
    const App = compile(
      `<script setup>
        import { ref } from 'vue'
        const Child = _components.Child
        const child = ref()
        _data.value = () => child.value
      </script>
      <template>
        <Child ref="child" />
      </template>`,
      data,
      { Child },
      { vapor: false },
    )
    define(App).render()
    expect(Object.keys(data.value())).toEqual([])
  })

  test.each([
    ['sees what it exposes after an await', 'defineExpose({ foo })', ['foo']],
    ['without defineExpose is a closed object', '', []],
  ])(
    'vdom template ref to an async setup vapor child %s',
    async (_, expose, keys) => {
      const data = ref<any>({})
      const Child = compile(
        `<script setup vapor>
          const foo = await Promise.resolve('foo')
          ${expose}
        </script>
        <template>
          <div>{{ foo }}</div>
        </template>`,
        data,
      )
      const App = compile(
        `<script setup>
          import { ref } from 'vue'
          const Child = _components.Child
          const child = ref()
          const n = ref(0)
          _data.value.child = () => child.value
          _data.value.update = () => n.value++
        </script>
        <template>
          <Suspense>
            <Child ref="child" :data-n="n" />
          </Suspense>
        </template>`,
        data,
        { Child },
        { vapor: false },
      )
      const { html } = define(App).render()
      await new Promise(r => setTimeout(r))
      expect(html()).toBe('<div data-n="0">foo</div>')

      data.value.update()
      await nextTick()
      expect(html()).toBe('<div data-n="1">foo</div>')
      expect(Object.keys(data.value.child())).toEqual(keys)
    },
  )

  test('vapor template ref set again after an async setup child exposed sees what it exposes', async () => {
    const data = ref<any>({})
    const Child = compile(
      `<script setup vapor>
        const foo = await Promise.resolve('foo')
        defineExpose({ foo })
      </script>
      <template>
        <div>{{ foo }}</div>
      </template>`,
      data,
    )
    const Parent = compile(
      `<script setup vapor>
        import { ref } from 'vue'
        const Child = _components.Child
        const again = ref(false)
        let child
        const setFirst = () => {}
        const setAgain = el => (child = el)
        _data.value.child = () => child
        _data.value.update = () => (again.value = true)
      </script>
      <template>
        <Child :ref="again ? setAgain : setFirst" />
      </template>`,
      data,
      { Child },
    )
    const App = compile(
      `<script setup>
        const Parent = _components.Parent
      </script>
      <template>
        <Suspense>
          <Parent />
        </Suspense>
      </template>`,
      data,
      { Parent },
      { vapor: false },
    )
    const { html } = define(App).render()
    await new Promise(r => setTimeout(r))
    expect(html()).toBe('<div>foo</div>')

    data.value.update()
    await nextTick()
    expect(data.value.child().foo).toBe('foo')
  })

  test('KeepAlive caches a vdom child by its explicit key over a spread one', async () => {
    const setups: string[] = []
    const child = (name: string) =>
      defineComponent({
        setup() {
          setups.push(name)
          return () => h('i', name)
        },
      })
    const data = ref({ show: true, bindings: { key: 'spread-key' } })
    const App = compile(
      `<template><KeepAlive>
        <components.Foo v-if="data.show" v-bind="data.bindings" key="foo" />
        <components.Bar v-else key="bar" />
      </KeepAlive></template>`,
      data,
      { Foo: child('Foo'), Bar: child('Bar') },
    )
    const root = document.createElement('div')
    createVaporApp(App).use(vaporInteropPlugin).mount(root)
    data.value.show = false
    await nextTick()
    data.value.show = true
    await nextTick()
    expect(root.textContent).toBe('Foo')
    expect(setups).toEqual(['Foo', 'Bar'])
  })

  // `<RouterView v-slot="{ Component }"><component :is="Component" /></RouterView>`:
  // a vdom slot hands down a fresh vnode each render, which vdom patches
  // when it keeps (type, key)
  describe('dynamic component fed a fresh vnode from a vdom slot', () => {
    let hmrUid = 0
    function mountRouterView(
      parentVapor: boolean,
      vdomPages: boolean,
      inner: string,
      wrap?: string,
    ) {
      const log: string[] = []
      const dones: (() => void)[] = []
      // pages log their hooks and keep a click count, which tells a patch
      // from a remount
      const setupPage = (name: string) => {
        if (data.value.logUpdates) log.push(`s${name}`)
        onMounted(() => log.push(`m${name}`))
        onActivated(() => log.push(`a${name}`))
        onDeactivated(() => log.push(`d${name}`))
        onUnmounted(() => log.push(`u${name}`))
        onBeforeUpdate(() => data.value.logUpdates && log.push(`bu${name}`))
        onUpdated(() => data.value.logUpdates && log.push(`up${name}`))
        return ref(0)
      }
      const data = ref({
        setupPage,
        logUpdates: false,
        onLeave: (_el: Element, done: () => void) => dones.push(done),
        onEnter: (el: Element, done: () => void) => {
          log.push(`enter:${el.textContent}`)
          done()
        },
        onClick: () => log.push('click'),
        cls: 'c1',
        fixedKey: 'fixed',
        bindings: { key: 'a' },
        ownStyle: { color: 'red' },
      })
      const makePage = (name: string): any =>
        vdomPages
          ? defineComponent({
              name,
              props: ['id'],
              setup(props) {
                const n = setupPage(name)
                return () =>
                  h('button', { onClick: () => n.value++ }, [
                    `${name}:${props.id}:${n.value}`,
                  ])
              },
            })
          : compile(
              `<script setup vapor>
                defineProps(['id'])
                const n = _data.value.setupPage('${name}')
              </script>
              <template><button @click="n++">${name}:{{ id }}:{{ n }}</button></template>`,
              data,
            )
      const PageA = makePage('A')
      const PageB = makePage('B')
      const hmrId = (PageA.__hmrId = `router-view-${hmrUid++}`)
      const route = shallowRef<any>({ page: PageA, id: 1 })
      const RouterView = defineComponent({
        setup(_, { slots }) {
          return () => {
            const { page, id, key } = route.value
            return slots.default!({
              Component: page && h(page, { id, key }),
              route: route.value,
            })
          }
        },
      })
      const Wrap =
        wrap &&
        compile(
          `<script setup${parentVapor ? ' vapor' : ''}>defineProps(['comp', 'ownStyle'])</script>
          <template>${wrap}</template>`,
          data,
          {},
          { vapor: parentVapor },
        )
      const App = compile(
        `<script setup${parentVapor ? ' vapor' : ''}>
          const { RouterView, Wrap } = _components
          const data = _data
        </script>
        <template><RouterView v-slot="{ Component, route }">${inner}</RouterView></template>`,
        data,
        { RouterView, Wrap },
        { vapor: parentVapor },
      )
      const root = document.createElement('div')
      const app = (parentVapor ? createVaporApp(App) : createApp(App)).use(
        vaporInteropPlugin,
      )
      app.mount(root)
      // each step records the rendered text and the hooks fired since the
      // last one
      const steps: string[] = []
      const snap = () => steps.push(`${root.textContent} [${log.splice(0)}]`)
      return {
        PageA,
        PageB,
        root,
        data,
        steps,
        snap,
        go: async (page: any, id: number, key?: string) => {
          route.value = { page, id, key }
          await nextTick()
          snap()
        },
        set: (page: any, id: number) => (route.value = { page, id }),
        click: () => root.querySelector('button')!.click(),
        leave: async () => {
          dones.splice(0).forEach(done => done())
          await nextTick()
          snap()
        },
        reload: async (name: string) => {
          const next = makePage(name)
          next.__hmrId = hmrId
          __VUE_HMR_RUNTIME__.reload(hmrId, next)
          await nextTick()
          snap()
        },
        unmount: () => {
          app.unmount()
          expect(root.innerHTML).toBe('')
        },
      }
    }

    // runs `script` under a vdom and a vapor parent and checks that both
    // produce the same result
    async function compare(
      vdomPages: boolean,
      inner: string,
      script: (r: ReturnType<typeof mountRouterView>) => Promise<string[]>,
      wrap?: string,
    ) {
      const runs: string[][] = []
      for (const parentVapor of [false, true]) {
        runs.push(
          await script(mountRouterView(parentVapor, vdomPages, inner, wrap)),
        )
      }
      expect(runs[1]).toEqual(runs[0])
      return runs[0]
    }

    const dynamic = `<component :is="Component" />`
    const kept = `<KeepAlive>${dynamic}</KeepAlive>`
    const transition = (mode: string, content: string) =>
      `<Transition mode="${mode}" :css="false" @leave="data.onLeave">${content}</Transition>`
    const entering = `<Transition :css="false" @enter="data.onEnter" @leave="data.onLeave">${dynamic}</Transition>`
    const cases = [
      [false, false],
      [false, true],
      [true, false],
      [true, true],
    ]

    test.each(cases)(
      'patches same-type pages like vdom (KeepAlive: %s, vdom pages: %s)',
      async (keepAlive, vdomPages) => {
        const inner = keepAlive ? kept : dynamic
        const steps = await compare(vdomPages, inner, async r => {
          r.click()
          await r.go(r.PageA, 2)
          await r.go(r.PageA, 3, 'k')
          await r.go(r.PageB, 4)
          await r.go(r.PageA, 5)
          await r.go(r.PageA, 6)
          r.unmount()
          r.snap()
          return r.steps
        })
        expect(steps[0]).toMatch(/^A:2:1 /)
      },
    )

    test.each(cases)(
      'out-in: a page updated while the previous one leaves (KeepAlive: %s, vdom pages: %s)',
      async (keepAlive, vdomPages) => {
        const inner = transition('out-in', keepAlive ? kept : dynamic)
        const steps = await compare(vdomPages, inner, async r => {
          await r.go(r.PageB, 2)
          await r.go(r.PageB, 3)
          await r.leave()
          // same type, new key, then a same-key successor while leaving
          if (!keepAlive) {
            await r.go(r.PageB, 4, 'x')
            await r.go(r.PageB, 5, 'x')
            await r.leave()
          }
          // not snapped: a vdom page misses `unmounted` here (pre-existing)
          r.unmount()
          return r.steps
        })
        expect(steps[2]).toMatch(/^B:3:0 /)
      },
    )

    // vdom mounts the async wrapper as its own cache entry; vapor reuses the
    // cached resolved component, which must not be patched with the wrapper.
    // Only texts are compared, the last one cut to the page name: the vapor
    // cache hit keeps id 1 where vdom shows 4 (pre-existing).
    test('KeepAlive: an async wrapper of a cached page does not patch it', async () => {
      const inner = `<KeepAlive include="A">${dynamic}</KeepAlive>`
      const texts = await compare(true, inner, async r => {
        const AsyncA = defineAsyncComponent(() => Promise.resolve(r.PageA))
        const texts: string[] = []
        const text = () => texts.push(r.root.textContent!)
        await r.go(AsyncA, 2)
        await new Promise(r => setTimeout(r))
        text()
        await r.go(r.PageB, 3)
        text()
        await r.go(AsyncA, 4)
        await new Promise(r => setTimeout(r))
        texts.push(r.root.textContent!.slice(0, 2))
        r.unmount()
        return texts
      })
      expect(texts).toEqual(['A:2:0', 'B:3:0', 'A:'])
    })

    test.each([false, true])(
      'HMR reload remounts the current page (vdom pages: %s)',
      async vdomPages => {
        const steps = await compare(vdomPages, dynamic, async r => {
          r.click()
          await r.reload('A2')
          await r.go(r.PageA, 2)
          r.unmount()
          return r.steps
        })
        expect(steps[0]).toMatch(/^A2:1:0 /)
      },
    )

    test.each([false, true])(
      'HMR reload under KeepAlive remounts the current page once (vdom pages: %s)',
      async vdomPages => {
        const r = mountRouterView(true, vdomPages, kept)
        r.data.value.logUpdates = true
        await r.reload('A2')
        await r.go(r.PageA, 2)
        r.unmount()
        r.snap()
        // the reload recreates the KeepAlive through its vapor ancestor, which
        // deactivates the page before unmounting it, as under a vapor parent;
        // vdom re-renders the KeepAlive: [uA,mA2,aA2]
        expect(r.steps).toEqual([
          'A2:1:0 [mA,aA,sA2,dA,uA,mA2,aA2]',
          'A2:2:0 [buA2,upA2]',
          ' [dA2,uA2]',
        ])
      },
    )

    test.each([false, true])(
      'HMR reload under two KeepAlives recreates their vapor ancestor once (vdom pages: %s)',
      async vdomPages => {
        const page = `<KeepAlive><component :is="route.page" :id="route.id" /></KeepAlive>`
        const r = mountRouterView(true, vdomPages, page + page)
        r.data.value.logUpdates = true
        await r.reload('A2')
        await r.go(r.PageA, 2)
        r.unmount()
        r.snap()
        expect(r.steps).toEqual([
          'A2:1:0A2:1:0 [mA,aA,mA,aA,sA2,sA2,dA,uA,dA,uA,mA2,aA2,mA2,aA2]',
          'A2:2:0A2:2:0 [buA2,buA2,upA2,upA2]',
          ' [dA2,uA2,dA2,uA2]',
        ])
      },
    )

    test.each([false, true])(
      'a `:key` from the slot keeps or replaces the page (vdom pages: %s)',
      async vdomPages => {
        const inner = `<component :is="Component" :key="route.key" />`
        const steps = await compare(vdomPages, inner, async r => {
          r.click()
          await r.go(r.PageA, 2)
          await r.go(r.PageA, 3, 'k')
          await r.go(r.PageA, 4, 'k')
          r.unmount()
          return r.steps
        })
        expect(steps.slice(0, 3)).toEqual([
          'A:2:1 [mA]',
          'A:3:0 [uA,mA]',
          'A:4:0 []',
        ])
      },
    )

    test.each([false, true])(
      'in-out: the entered page is patched while the previous one leaves (vdom pages: %s)',
      async vdomPages => {
        const inner = transition('in-out', dynamic)
        const steps = await compare(vdomPages, inner, async r => {
          await r.go(r.PageB, 2)
          await r.go(r.PageB, 3)
          await r.leave()
          r.unmount()
          return r.steps
        })
        expect(steps[1]).toBe('A:1:0B:3:0 []')
      },
    )

    test.each(cases)(
      'out-in: going back to the leaving page (KeepAlive: %s, vdom pages: %s)',
      async (keepAlive, vdomPages) => {
        const inner = transition('out-in', keepAlive ? kept : dynamic)
        const steps = await compare(vdomPages, inner, async r => {
          r.click()
          await r.go(r.PageB, 2)
          await r.go(r.PageA, 3)
          await r.leave()
          await r.go(r.PageA, 4)
          r.unmount()
          return r.steps
        })
        expect(steps[3]).toMatch(keepAlive ? /^A:4:1 / : /^A:4:0 /)
      },
    )

    test.each([
      ['key="fixed"', false],
      ['key="fixed"', true],
      [':key="data.fixedKey"', false],
      [':key="data.fixedKey"', true],
    ])(
      "%s wins over the vnode's own key (vdom pages: %s)",
      async (keyAttr, vdomPages) => {
        const inner = `<component :is="Component" ${keyAttr} />`
        const steps = await compare(vdomPages, inner, async r => {
          r.click()
          await r.go(r.PageA, 2, 'k1')
          await r.go(r.PageA, 3, 'k2')
          r.unmount()
          return r.steps
        })
        expect(steps.slice(0, 2)).toEqual(['A:2:1 [mA]', 'A:3:1 []'])
      },
    )

    test('Transition: a page switching its own root enters the new one', async () => {
      const Page = defineComponent({
        props: ['id'],
        setup() {
          const n = ref(1)
          return () =>
            h(
              'div',
              { key: n.value, onClick: () => n.value++ },
              String(n.value),
            )
        },
      })
      const steps = await compare(true, entering, async r => {
        await r.go(Page, 1)
        await r.leave()
        ;(r.root.querySelector('div') as HTMLElement).click()
        await nextTick()
        r.snap()
        await r.leave()
        r.unmount()
        return r.steps
      })
      expect(steps[2]).toBe('2 [enter:2]')
    })

    test('KeepAlive: a page patched and left in the same flush stays cached', async () => {
      const steps = await compare(true, kept, async r => {
        const Page = defineComponent({
          props: ['id'],
          setup(props) {
            r.data.value.setupPage('P')
            watch(
              () => props.id,
              id => id === 2 && r.set(r.PageB, 3),
            )
            return () => h('i', String(props.id))
          },
        })
        await r.go(Page, 1)
        await r.go(Page, 2)
        await r.go(Page, 4)
        r.unmount()
        r.snap()
        return r.steps
      })
      expect(steps[1]).toBe('B:3:0 [dP,mB,aB]')
    })

    test.each([
      'key="fixed"',
      `:key="'fix' + 'ed'"`,
      ':key="data.fixedKey"',
      'key="fixed" data-nested',
    ])('the page vnode is keyed by %s', async attr => {
      const Page = defineComponent({
        props: ['id'],
        setup(props) {
          const i = getCurrentInstance()!
          return () => h('i', `${String(i.vnode.key)}:${props.id}`)
        },
      })
      const component = `<component :is="Component" ${attr.replace(' data-nested', '')} />`
      const inner = attr.endsWith('data-nested')
        ? `<div>${component}</div>`
        : component
      const steps = await compare(true, inner, async r => {
        await r.go(Page, 1, 'own1')
        await r.go(Page, 2, 'own2')
        r.unmount()
        return r.steps
      })
      expect(steps.slice(0, 2)).toEqual(['fixed:1 [mA,uA]', 'fixed:2 []'])
    })

    test('a patched page gives its new root the inherited root scope ids', async () => {
      const data = ref({ id: 1 })
      let mounts = 0
      const Page = defineComponent({
        props: ['id'],
        setup(props) {
          onMounted(() => mounts++)
          return () =>
            h('div', { key: props.id, class: 'page' }, String(props.id))
        },
      })
      const Wrapper = compile(
        `<script setup vapor>defineProps(['node'])</script>
        <template><component :is="node" /></template>`,
        data,
      )
      const Parent = compile(
        `<script setup vapor>
          import { computed, h } from 'vue'
          const data = _data
          const { Page, Wrapper } = _components
          const node = computed(() => h(Page, { id: data.value.id }))
        </script>
        <template><Wrapper :node="node" /></template>`,
        data,
        { Page, Wrapper },
      )
      Parent.__scopeId = 'data-v-parent'
      const root = document.createElement('div')
      createVaporApp(Parent).use(vaporInteropPlugin).mount(root)
      const page = () => root.querySelector('.page')!
      expect(page().textContent).toBe('1')
      expect(page().hasAttribute('data-v-parent')).toBe(true)
      data.value.id = 2
      await nextTick()
      expect(page().textContent).toBe('2')
      expect(page().hasAttribute('data-v-parent')).toBe(true)
      expect(mounts).toBe(1)
    })

    test('Transition: a patched page enters its new root', async () => {
      const Page = defineComponent({
        props: ['id'],
        setup: props => () => h('div', { key: props.id }, String(props.id)),
      })
      const steps = await compare(true, entering, async r => {
        await r.go(Page, 1)
        await r.leave()
        await r.go(Page, 2)
        await r.leave()
        r.unmount()
        return r.steps
      })
      expect(steps[2]).toBe('2 [enter:2]')
    })

    test.each(['B', 'null'])(
      'KeepAlive: a page re-entered via %s still gets fallthrough attrs',
      async via => {
        const inner = `<Wrap :comp="Component" :class="data.cls" />`
        const wrap = `<KeepAlive><component :is="comp" /></KeepAlive>`
        const classes = await compare(
          false,
          inner,
          async r => {
            await r.go(via === 'B' ? r.PageB : null, 2)
            await r.go(r.PageA, 3)
            r.data.value.cls = 'c2'
            await nextTick()
            const cls = r.root.querySelector('button')!.className
            r.unmount()
            return [cls]
          },
          wrap,
        )
        expect(classes).toEqual(['c2'])
      },
    )

    test.each([false, true])(
      'KeepAlive: keyed and unkeyed entries of one page stay apart (vdom pages: %s)',
      async vdomPages => {
        const steps = await compare(vdomPages, kept, async r => {
          r.click()
          await r.go(r.PageA, 2, 'k')
          r.click()
          r.click()
          await r.go(r.PageB, 3)
          await r.go(r.PageA, 4, 'k')
          await r.go(r.PageA, 5)
          r.unmount()
          r.snap()
          return r.steps
        })
        expect(steps.slice(2).map(s => s.split(' ')[0])).toEqual([
          'A:4:2',
          'A:5:1',
          '',
        ])
      },
    )

    test.each(cases)(
      'attrs, props and listeners on the component reach the page (KeepAlive: %s, vdom pages: %s)',
      async (keepAlive, vdomPages) => {
        const component = `<component :is="Component" :class="data.cls" data-x="1" :id="data.cls" @click="data.onClick" />`
        const inner = keepAlive
          ? `<KeepAlive>${component}</KeepAlive>`
          : component
        const steps = await compare(vdomPages, inner, async r => {
          const html = () =>
            r.steps.push(r.root.innerHTML.replace(/<!--[^>]*-->/g, ''))
          html()
          r.click()
          await nextTick()
          r.snap()
          r.data.value.cls = 'c2'
          await nextTick()
          html()
          await r.go(r.PageA, 2)
          await r.go(r.PageB, 3)
          html()
          await r.go(r.PageA, 4)
          r.data.value.cls = 'c3'
          await nextTick()
          html()
          r.unmount()
          return r.steps
        })
        expect(steps[0]).toBe('<button class="c1" data-x="1">A:c1:0</button>')
        expect(steps[1]).toMatch(/^A:c1:1 \[.*click\]$/)
        expect(steps[2]).toBe('<button class="c2" data-x="1">A:c2:1</button>')
        expect(steps[5]).toBe('<button class="c2" data-x="1">B:c2:0</button>')
        expect(steps[7]).toBe(
          `<button class="c3" data-x="1">A:c3:${keepAlive ? 1 : 0}</button>`,
        )
      },
    )

    test.each([false, true])(
      'a key in spread props does not override `:key` (vdom pages: %s)',
      async vdomPages => {
        const inner = `<component :is="Component" v-bind="data.bindings" :key="data.fixedKey" />`
        const steps = await compare(vdomPages, inner, async r => {
          r.click()
          r.data.value.bindings = { key: 'b' }
          await nextTick()
          r.snap()
          r.unmount()
          return r.steps
        })
        expect(steps[0]).toBe('A:1:1 [mA]')
      },
    )

    test.each([false, true])(
      'v-once freezes the props on the component (vdom pages: %s)',
      async vdomPages => {
        const inner = `<component :is="Component" v-once :id="data.cls" />`
        const steps = await compare(vdomPages, inner, async r => {
          r.click()
          r.data.value.cls = 'c2'
          await nextTick()
          r.snap()
          r.unmount()
          return r.steps
        })
        expect(steps[0]).toBe('A:c1:1 [mA]')
      },
    )

    test.each([false, true])(
      'a key in spread props does not re-key an async page (vdom pages: %s)',
      async vdomPages => {
        const inner = `<component :is="Component" v-bind="data.bindings" :key="data.fixedKey" />`
        const steps = await compare(vdomPages, inner, async r => {
          await r.go(
            defineAsyncComponent(() => Promise.resolve(r.PageA)),
            2,
          )
          await new Promise(r => setTimeout(r))
          r.click()
          r.data.value.bindings = { key: 'b' }
          await nextTick()
          r.snap()
          r.unmount()
          return r.steps
        })
        expect(steps[1]).toBe('A:2:1 [mA]')
      },
    )

    test.each([false, true])(
      'v-once on a root component keeps its fallthrough attrs live (vdom pages: %s)',
      async vdomPages => {
        const inner = `<Wrap :comp="Component" :own-style="data.ownStyle" :class="data.cls" />`
        const wrap = `<component :is="comp" v-once id="fixed" :style="ownStyle" />`
        const steps = await compare(
          vdomPages,
          inner,
          async r => {
            r.data.value.ownStyle.color = 'blue'
            r.data.value.cls = 'c2'
            await nextTick()
            r.steps.push(r.root.innerHTML.replace(/<!--[^>]*-->/g, ''))
            r.unmount()
            return r.steps
          },
          wrap,
        )
        expect(steps[0]).toBe(
          '<button style="color: red;" class="c2">A:fixed:0</button>',
        )
      },
    )
  })

  describe('functional child of a vdom component mounted by vapor', () => {
    // `inject` in a functional component falls back to the rendering instance
    // only while no setup instance is current, as in a VDOM render
    const data = ref(0)
    const F = (props: { n: number }) =>
      h('i', `${inject('k', 'none')}:${props.n}`)
    const G = compile(
      `<script setup>
        import { provide } from 'vue'
        defineProps(['n'])
        provide('k', 'G')
        const components = _components
      </script>
      <template><components.F :n="n" /></template>`,
      data,
      { F },
      { vapor: false },
    )
    const vdomSfc = (template: string, components: Record<string, any>) =>
      compile(
        `<script setup>const components = _components; const data = _data</script>` +
          template,
        data,
        components,
        { vapor: false },
      )

    async function expectInjected(App: any, value = 'G') {
      data.value = 0
      const { html } = define(App).render()
      expect(html()).toContain(`<i>${value}:0</i>`)
      data.value++
      await nextTick()
      expect(html()).toContain(`<i>${value}:1</i>`)
    }

    test('rendered by a vapor provider', async () => {
      const App = compile(
        `<script setup vapor>
          import { provide } from 'vue'
          provide('k', 'A')
          const components = _components
          const data = _data
        </script>
        <template><components.F :n="data" /></template>`,
        data,
        { F },
      )
      await expectInjected(App, 'A')
    })

    test('rendered by a vapor parent', async () => {
      await expectInjected(
        compile(`<template><components.G :n="data" /></template>`, data, { G }),
      )
    })

    test('passed as a vnode to a vapor dynamic component', async () => {
      const RouterView = defineComponent({
        setup(_, { slots }) {
          return () => slots.default!({ Component: h(G, { n: data.value }) })
        },
      })
      const App = compile(
        `<template><components.RouterView v-slot="{ Component }"><component :is="Component" /></components.RouterView></template>`,
        data,
        { RouterView },
      )
      await expectInjected(App)
    })

    test('rendered in a vdom slot of a vapor child', async () => {
      const VaporChild = compile(
        `<template><div><slot /></div></template>`,
        data,
      )
      await expectInjected(
        vdomSfc(
          `<template><components.VaporChild><components.G :n="data" /></components.VaporChild></template>`,
          { VaporChild, G },
        ),
      )
    })

    test('rendered as a vdom outlet fallback of a forwarded vapor slot', async () => {
      const Outer = vdomSfc(
        `<template><slot name="foo"><components.G v-if="data !== 1" :n="data" /></slot></template>`,
        { G },
      )
      const Inner = vdomSfc(
        `<template><components.Outer><template #foo><slot name="bar" /></template></components.Outer></template>`,
        { Outer },
      )
      const Bridge = compile(
        `<template><components.Inner><template #bar><slot name="bar" /></template></components.Inner></template>`,
        data,
        { Inner },
      )
      data.value = 0
      const { html } = define(Bridge).render()
      expect(html()).toContain('<i>G:0</i>')
      // the fallback becomes invalid, then valid again
      data.value = 1
      await nextTick()
      expect(html()).not.toContain('<i>')
      data.value = 2
      await nextTick()
      expect(html()).toContain('<i>G:2</i>')
    })
  })

  test('VDOM prop defaults can inject from a Vapor parent', () => {
    const Child = defineComponent({
      props: {
        value: {
          default: () => inject('k', 'missing'),
        },
      },
      setup: props => () => h('i', props.value),
    })

    const App = compile(
      `<script setup vapor>
        import { provide } from 'vue'
        const components = _components
        provide('k', 'parent')
      </script>
      <template><components.Child /></template>`,
      ref(0),
      { Child },
    )

    const { html } = define(App).render()
    expect(html()).toContain('<i>parent</i>')
  })

  describe('template ref on a vdom async component', () => {
    const Inner = defineComponent({
      setup(_, { expose }) {
        expose({ tag: 'inner' })
        return () => h('div', 'inner')
      },
    })
    const Loading = defineComponent({
      setup(_, { expose }) {
        expose({ tag: 'loading' })
        return () => h('div', 'loading')
      },
    })
    const Other = defineComponent({ render: () => h('div', 'other') })
    // a getter, so that each mode loads its own async component
    const components = {
      get Async() {
        return defineAsyncComponent(() => Promise.resolve(Inner))
      },
      Other,
    }
    const flush = async () => {
      await new Promise(r => setTimeout(r))
      await nextTick()
    }
    const withRef = (template: string) => `<script setup>
      import { useTemplateRef } from 'vue'
      const data = _data
      const components = _components
      const c = useTemplateRef('c')
    </script>
    <template>${template}<p>{{ String(c && c.tag) }}</p></template>`

    test('points to the inner component once it loads', async () => {
      const { vdom, vapor } = await renderParity(
        { App: withRef('<components.Async ref="c" />') },
        () => ref({}),
        flush,
        components,
      )
      expect(vapor.text).toBe(vdom.text)
      expect(vdom.text).toBe('innerinner')
    })

    test('points to a loaded inner component rendered again by :is', async () => {
      const { vdom, vapor } = await renderParity(
        {
          App: withRef(
            '<component :is="data.show ? components.Async : components.Other" ref="c" />',
          ),
        },
        () => ref({ show: true }),
        async data => {
          await flush()
          data.value.show = false
          await nextTick()
          data.value.show = true
        },
        components,
      )
      expect(vapor.text).toBe(vdom.text)
      expect(vdom.text).toBe('innerinner')
    })

    test.each([
      [false, 0],
      [true, 0],
      [false, 1],
      [true, 1],
    ] as const)(
      'points to the loading component (nested: %s, delay: %s)',
      async (nested, delay) => {
        let resolve: (component: typeof Inner) => void
        const loading: Record<string, string> = {}
        const template = '<components.Async ref="c" />'
        const { vdom, vapor } = await renderParity(
          { App: withRef(nested ? `<div>${template}</div>` : template) },
          () => ref({}),
          async (_data, root, mode) => {
            if (delay) await new Promise(r => setTimeout(r, delay))
            await nextTick()
            loading[mode] = root.textContent!
            resolve(Inner)
            await flush()
          },
          {
            get Async() {
              return defineAsyncComponent({
                loader: () => new Promise<typeof Inner>(r => (resolve = r)),
                loadingComponent: Loading,
                delay,
              })
            },
          },
        )
        expect(loading.vdom).toBe('loadingloading')
        expect(loading.vapor).toBe(loading.vdom)
        expect(vapor.text).toBe(vdom.text)
        expect(vdom.text).toBe('innerinner')
      },
    )

    test.each(['c', null])(
      'updates a dynamic ref from %s while the loading component is mounted',
      async name => {
        let resolve: (component: typeof Inner) => void
        const loading: Record<string, string> = {}
        const { vdom, vapor } = await renderParity(
          {
            App: `<script setup>
              import { useTemplateRef } from 'vue'
              const data = _data
              const components = _components
              const c = useTemplateRef('c')
              const d = useTemplateRef('d')
            </script>
            <template>
              <div><components.Async :ref="data.name" /></div>
              <p>{{ String(c && c.tag) }}|{{ String(d && d.tag) }}</p>
            </template>`,
          },
          () => ref({ name }),
          async (data, root, mode) => {
            await nextTick()
            data.value.name = 'd'
            await nextTick()
            loading[mode] = root.textContent!
            resolve(Inner)
            await flush()
          },
          {
            get Async() {
              return defineAsyncComponent({
                loader: () => new Promise<typeof Inner>(r => (resolve = r)),
                loadingComponent: Loading,
                delay: 0,
              })
            },
          },
        )
        // VDOM forwards the changed ref when the async component resolves.
        expect(loading.vdom).toBe(`loading${name ? 'loading' : 'null'}|null`)
        expect(loading.vapor).toBe(loading.vdom)
        expect(vapor.text).toBe(vdom.text)
        expect(vdom.text).toBe('innernull|inner')
      },
    )

    test.each([false, true])(
      'does not forward a ref to the error component (cached: %s)',
      async cached => {
        let reject: (error: Error) => void
        const template = cached
          ? `<KeepAlive>
              <components.Async v-if="data.step === 0" :key="data.keyA" />
              <components.Other v-else-if="data.step === 1" />
              <components.Async v-else :key="data.keyB" ref="c" />
            </KeepAlive>`
          : '<div><components.Async :ref="data.name" /></div>'
        const { vdom, vapor } = await renderParity(
          {
            App: `<script setup>
              import { onErrorCaptured, useTemplateRef } from 'vue'
              const data = _data
              const components = _components
              const c = useTemplateRef('c')
              onErrorCaptured(() => false)
            </script>
            <template>${template}<p>{{ String(c && c.tag) }}</p></template>`,
          },
          () => ref({ name: null, step: 0, keyA: 'async', keyB: 'async' }),
          async data => {
            reject(new Error('failed to load'))
            await flush()
            if (cached) {
              data.value.step = 1
              await nextTick()
              data.value.step = 2
            } else {
              data.value.name = 'c'
            }
          },
          {
            Other,
            get Async() {
              return defineAsyncComponent({
                loader: () =>
                  new Promise<typeof Inner>((_resolve, r) => (reject = r)),
                errorComponent: {
                  setup(_, { expose }) {
                    expose({ tag: 'error' })
                    return () => h('div', 'error')
                  },
                },
              })
            },
          },
        )
        expect(vapor.text).toBe(vdom.text)
        expect(vdom.text).toBe('errornull')
      },
    )

    test('unsets a loading component function ref like a vdom parent', async () => {
      let resolve: (component: typeof Inner) => void
      const calls: Record<string, string[]> = {}
      await renderParity(
        {
          App: `<template><div>
            <components.Async
              v-if="data.show"
              :ref="el => data.calls.push(el ? el.tag : 'null')"
            />
          </div></template>`,
        },
        () => ref({ show: true, calls: [] as string[] }),
        async (data, _root, mode) => {
          await nextTick()
          data.value.show = false
          await nextTick()
          calls[mode] = data.value.calls
          resolve(Inner)
          await flush()
        },
        {
          get Async() {
            return defineAsyncComponent({
              loader: () => new Promise<typeof Inner>(r => (resolve = r)),
              loadingComponent: Loading,
              delay: 0,
            })
          },
        },
      )
      expect(calls.vdom).toEqual(['loading', 'null', 'null'])
      expect(calls.vapor).toEqual(calls.vdom)
    })

    test('calls a function ref like a vdom parent', async () => {
      const calls: Record<string, string[]> = {}
      await renderParity(
        {
          App: `<template>
            <components.Async
              v-if="data.show"
              :ref="el => data.calls.push(el ? el.tag : 'null')"
            />
          </template>`,
        },
        () => ref({ show: true, calls: [] as string[] }),
        async (data, _root, mode) => {
          await flush()
          data.value.show = false
          await nextTick()
          calls[mode] = data.value.calls
        },
        components,
      )
      expect(calls.vapor).toEqual(calls.vdom)
      expect(calls.vdom).toEqual(['inner', 'null', 'null'])
    })

    test.each([false, true])(
      'preserves the slot ref when a loading component gets a new inner ref (clear first: %s)',
      async clearFirst => {
        let resolve!: (component: typeof Inner) => void
        const Async = defineAsyncComponent({
          loader: () => new Promise<typeof Inner>(r => (resolve = r)),
          loadingComponent: Loading,
          delay: 0,
        })
        const first = ref<any>(null)
        const second = ref<any>(null)
        const outer = ref<any>(null)
        const msg = ref('a')
        const data = shallowRef({ inner: first as Ref<any> | null, msg })
        const Wrapper = compile(
          `<template><slot :ref="data.outer" /></template>`,
          shallowRef({ outer }),
        )
        const App = compile(
          `<template>
            <components.Wrapper>
              <components.Async :ref="data.inner" :msg="data.msg.value" />
            </components.Wrapper>
          </template>`,
          data,
          { Wrapper, Async },
        )

        const { app } = define(App).render()
        expect(first.value?.tag).toBe('loading')
        expect(outer.value).toBe(first.value)

        if (clearFirst) {
          data.value = { inner: null, msg }
          await nextTick()
        }
        data.value = { inner: second, msg }
        await nextTick()
        msg.value = 'b'
        await nextTick()
        expect(first.value).toBeNull()
        expect(second.value?.tag).toBe('loading')
        expect(outer.value).toBe(second.value)

        resolve(Inner)
        await flush()
        expect(second.value?.tag).toBe('inner')
        expect(outer.value).toBe(second.value)
        app.unmount()
        expect(second.value).toBeNull()
        expect(outer.value).toBeNull()
      },
    )
  })

  test('vdom component passing its empty slots on to a child', async () => {
    const Img = defineComponent({
      setup(_, { slots }) {
        return () => h('i', slots.default ? slots.default() : 'img')
      },
    })
    const Item = defineComponent({
      setup(_, { slots }) {
        return () => h('div', [createVNode(Img, null, slots)])
      },
    })

    const { vdom, vapor } = await renderParity(
      { App: '<template><components.Item /></template>' },
      () => ref({}),
      () => {},
      { Item },
    )
    expect(vdom.after).toBe('<div><i>img</i></div>')
    expect(vapor.after).toBe(vdom.after)
  })

  describe('VDOM child input delivery', () => {
    test('delivers listener changes before notifying child watchers', async () => {
      const first = vi.fn()
      const second = vi.fn()
      const data = ref({ count: 0, onPing: first })
      const Child = defineComponent({
        props: ['count'],
        emits: ['ping'],
        setup(props, { emit }) {
          watch(
            () => props.count,
            value => emit('ping', value),
            { flush: 'sync' },
          )
          return () =>
            h(
              'button',
              { onClick: () => emit('ping', props.count) },
              props.count,
            )
        },
      })
      const App = compile(
        '<template><components.Child v-bind="data" /></template>',
        data,
        { Child },
      )
      const { app, host } = define(App).render()
      try {
        const button = host.querySelector('button')!
        button.click()
        expect(first).toHaveBeenCalledExactlyOnceWith(0)

        data.value.onPing = second
        button.click()
        expect(first).toHaveBeenCalledTimes(2)
        expect(second).not.toHaveBeenCalled()
        await nextTick()
        button.click()
        expect(second).toHaveBeenCalledExactlyOnceWith(0)

        data.value.count = 1
        data.value.onPing = first
        await nextTick()
        expect(host.textContent).toBe('1')
        expect(first.mock.calls).toEqual([[0], [0], [1]])
        expect(second).toHaveBeenCalledTimes(1)
      } finally {
        app.unmount()
      }
    })

    test.each(['direct', 'spread'])(
      'evaluates %s inputs once per delivery',
      async binding => {
        const value = ref('first')
        const read = vi.fn(() =>
          binding === 'spread' ? { value: value.value } : value.value,
        )
        const data = ref({ read })
        const Child = defineComponent({
          props: ['value'],
          setup: props => () => h('span', props.value),
        })
        const Parent = compile(
          `<template><components.Child ${
            binding === 'spread'
              ? 'v-bind="data.read()"'
              : ':value="data.read()"'
          } /></template>`,
          data,
          { Child },
        )
        const App = compile(
          '<template><components.Parent /></template>',
          data,
          { Parent },
        )
        const { app, host } = define(App).render()
        try {
          expect(host.textContent).toBe('first')
          expect(read).toHaveBeenCalledTimes(1)
          value.value = 'second'
          await nextTick()
          expect(host.textContent).toBe('second')
          expect(read).toHaveBeenCalledTimes(2)
        } finally {
          app.unmount()
        }
        value.value = 'after unmount'
        await nextTick()
        expect(read).toHaveBeenCalledTimes(2)
      },
    )

    test('evaluates v-once spread inputs only once', async () => {
      const value = ref('first')
      const read = vi.fn(() => ({ value: value.value }))
      const Child = defineComponent({
        props: ['value'],
        setup: props => () => h('span', props.value),
      })
      const App = compile(
        '<template><components.Child v-once v-bind="data.read()" /></template>',
        ref({ read }),
        { Child },
      )
      const { app, host } = define(App).render()
      try {
        expect(host.textContent).toBe('first')
        expect(read).toHaveBeenCalledTimes(1)
        value.value = 'second'
        await nextTick()
        expect(host.textContent).toBe('first')
        expect(read).toHaveBeenCalledTimes(1)
      } finally {
        app.unmount()
      }
    })

    test.each(['collect', 'normalize'])(
      'stops input collection when initial %s fails',
      async phase => {
        const value = ref(0)
        const error = new Error('input initialization failed')
        const read = vi.fn(() => {
          const current = value.value
          if (phase === 'collect') throw error
          return current
        })
        const Child = {
          props: {
            count: Number,
            other: {
              default: () => {
                throw error
              },
            },
          },
          render: () => null,
        }
        const app = createApp({ render: () => null }).use(vaporInteropPlugin)
        const owner = effectScope()
        try {
          owner.run(() => {
            expect(() => {
              const frag = app._context.vdom!.mount(Child, null, () => ({
                count: read(),
              }))
              frag.insert(document.createElement('div'), null)
            }).toThrow(error)
            expect(getCurrentScope()).toBe(owner)
          })
          value.value++
          await nextTick()
          expect(read).toHaveBeenCalledTimes(1)
        } finally {
          owner.stop()
        }
      },
    )
  })

  describe('inject in vdom slot content forwarded through a vapor outlet', () => {
    test('resolves providers from the component rendering the outlet', async () => {
      const Consumer = defineComponent({
        setup() {
          const k = inject('k', 'none')
          return () => h('b', k)
        },
      })
      const Provider = compile(
        `<script setup vapor>
        import { provide } from 'vue'
        const props = defineProps(['name'])
        provide('k', props.name)
        </script>
        <template><slot /></template>`,
        ref(null),
      )
      const Wrapper = compile(
        `<script setup vapor>
        const props = defineProps(['name'])
        const Provider = _components.Provider
        </script>
        <template><Provider :name="props.name"><slot /></Provider></template>`,
        ref(null),
        { Provider },
      )
      const data = ref({ show: false })
      const App = compile(
        `<script setup>
        const data = _data
        const Wrapper = _components.Wrapper
        const Consumer = _components.Consumer
        </script>
        <template>
          <Wrapper name="outer">
            <Consumer />
            <Wrapper name="inner"><Consumer v-if="data.show" /></Wrapper>
          </Wrapper>
        </template>`,
        data,
        { Wrapper, Consumer },
        { vapor: false },
      )
      const { html } = define(App).render()
      expect(html()).toBe('<b>outer</b>')

      data.value.show = true
      await nextTick()
      expect(html()).toBe('<b>outer</b><b>inner</b>')
    })
  })

  test('vapor Transition attrs fall through to a vnode of a vapor component', () => {
    const Child = defineVaporComponent({
      setup: () => template('<s>vc</s>')(),
    })
    const data = ref({ vn: h(Child as any) })
    const Comp = compile(
      `<script setup vapor>
      const data = _data
      </script>
      <template>
        <Transition class="t"><component :is="data.vn" /></Transition>
      </template>`,
      data,
    )
    const { html } = define({ setup: () => () => h(Comp) }).render()
    expect(html()).toBe('<s class="t">vc</s>')
  })

  test('update props of a VDOM async component pending in Suspense', async () => {
    let resolve!: (comp: any) => void
    const AsyncChild = defineAsyncComponent(
      () => new Promise(r => (resolve = r)),
    )
    const data = ref({ msg: 'foo' })
    const App = compile(
      `<template>
        <components.Suspense>
          <components.AsyncChild :msg="data.msg" />
          <template #fallback>loading</template>
        </components.Suspense>
      </template>`,
      data,
      { AsyncChild, Suspense },
    )

    const { html } = define(App as any).render()
    expect(html()).toBe('loading')

    data.value.msg = 'bar'
    await nextTick()
    expect(html()).toBe('loading')

    resolve(
      defineComponent({
        props: ['msg'],
        setup: props => () => h('div', props.msg),
      }),
    )
    await new Promise(r => setTimeout(r))
    await nextTick()
    expect(html()).toBe('<div>bar</div>')
  })

  test.each([false, true])(
    'only updates a VDOM async component when inputs change (dynamic slots: %s)',
    async dynamic => {
      const data = ref({ count: 1, slotCount: 1 })
      const childBeforeUpdate = vi.fn()
      const childUpdated = vi.fn()
      let child!: ComponentInternalInstance
      const Child = compile(
        `<script setup>
          import { getCurrentInstance, onBeforeUpdate, onUpdated } from 'vue'
          defineProps(['active'])
          const instance = getCurrentInstance()
          _components.capture(instance)
          onBeforeUpdate(_components.childBeforeUpdate)
          onUpdated(_components.childUpdated)
        </script>
        <template><div>{{ active }}:<slot>fallback</slot></div></template>`,
        data,
        {
          capture: (instance: ComponentInternalInstance) => (child = instance),
          childBeforeUpdate,
          childUpdated,
        },
        { vapor: false },
      )
      const AsyncChild = defineAsyncComponent(() => Promise.resolve(Child))
      const App = compile(
        `<template>
          <components.AsyncChild :active="data.count > 0">
            <template ${dynamic ? 'v-if="data.slotCount > 0"' : ''} #default>slot</template>
          </components.AsyncChild>
        </template>`,
        data,
        { AsyncChild },
      )
      const { app, html } = define(App).render()
      try {
        await new Promise(r => setTimeout(r))
        await nextTick()
        expect(html()).toBe('<div>true:slot</div>')
        const childRender = (child.render = vi.fn(child.render!))
        const wrapper = child.parent as ComponentInternalInstance
        const wrapperRender = (wrapper.render = vi.fn(wrapper.render!))
        const updates = [
          childRender,
          childBeforeUpdate,
          childUpdated,
          wrapperRender,
        ]

        data.value.count = 2
        await nextTick()
        expect(html()).toBe('<div>true:slot</div>')
        for (const hook of updates) {
          expect(hook).not.toHaveBeenCalled()
        }

        if (dynamic) {
          data.value.slotCount = 2
          await nextTick()
          expect(wrapperRender).not.toHaveBeenCalled()
          expect(childRender).not.toHaveBeenCalled()
        }

        data.value.count = 0
        await nextTick()
        expect(html()).toBe('<div>false:slot</div>')
        for (const hook of updates) {
          expect(hook).toHaveBeenCalledTimes(1)
        }

        if (dynamic) {
          data.value.slotCount = 0
          await nextTick()
          expect(html()).toBe('<div>false:fallback</div>')
          expect(wrapperRender).toHaveBeenCalledTimes(2)
          expect(childRender).toHaveBeenCalledTimes(2)

          data.value.count = 1
          data.value.slotCount = 1
          await nextTick()
          expect(html()).toBe('<div>true:slot</div>')
          expect(wrapperRender).toHaveBeenCalledTimes(3)
          expect(childRender).toHaveBeenCalledTimes(3)
        }
      } finally {
        app.unmount()
      }
    },
  )

  describe('v-show mount lifecycle', () => {
    function deferred() {
      let resolve!: () => void
      const promise = new Promise<void>(r => (resolve = r))
      return { promise, resolve }
    }

    async function flushResolution(promise: Promise<unknown>) {
      await promise
      await Promise.resolve()
      await nextTick()
      await nextTick()
    }

    test.each([false, true])(
      'enters before child lifecycle hooks and follows replacement roots (HOC: %s)',
      async hoc => {
        const calls: string[] = []
        const data = ref({
          alternate: false,
          show: true,
          beforeEnter: (el: Element) => calls.push(`before:${el.isConnected}`),
          enter: (el: Element, done: () => void) => {
            calls.push(`enter:${el.isConnected}`)
            done()
          },
          mounted: () => calls.push('mounted'),
          updated: () => calls.push('updated'),
        })
        const Inner = compile(
          `<script setup>
            import { onMounted, onUpdated } from 'vue'
            const data = _data
            onMounted(data.value.mounted)
            onUpdated(data.value.updated)
          </script>
          <template><div v-if="!data.alternate">one</div><p v-else>two</p></template>`,
          data,
          {},
          { vapor: false },
        )
        const Child = hoc
          ? compile(
              `<script setup>const components = _components</script>
              <template><components.Inner /></template>`,
              data,
              { Inner },
              { vapor: false },
            )
          : Inner
        const App = compile(
          `<template>
            <Transition appear :css="false" @before-enter="data.beforeEnter" @enter="data.enter">
              <components.Child v-show="data.show" />
            </Transition>
          </template>`,
          data,
          { Child },
        )
        const host = document.createElement('div')
        document.body.appendChild(host)
        const app = createVaporApp(App).use(vaporInteropPlugin)
        try {
          app.mount(host)
          expect(calls).toEqual(['before:false', 'enter:true', 'mounted'])

          calls.length = 0
          data.value.alternate = true
          await nextTick()
          expect(host.firstElementChild!.tagName).toBe('P')
          expect(calls).toEqual(['before:false', 'enter:true', 'updated'])

          data.value.show = false
          await nextTick()
          expect((host.firstElementChild as HTMLElement).style.display).toBe(
            'none',
          )

          calls.length = 0
          data.value.show = true
          await nextTick()
          expect((host.firstElementChild as HTMLElement).style.display).toBe('')
          expect(calls).toEqual(['before:true', 'enter:true'])
        } finally {
          app.unmount()
          host.remove()
        }
      },
    )

    test('enters a Vapor root reached through a VDOM wrapper only once', () => {
      const beforeEnter = vi.fn()
      const enter = vi.fn((_el: Element, done: () => void) => done())
      const data = ref({ show: true, beforeEnter, enter })
      const Inner = compile(`<template><div>child</div></template>`, data)
      const Child = compile(
        `<script setup>const components = _components</script>
        <template><components.Inner /></template>`,
        data,
        { Inner },
        { vapor: false },
      )
      const App = compile(
        `<template>
          <Transition appear :css="false" @before-enter="data.beforeEnter" @enter="data.enter">
            <components.Child v-show="data.show" />
          </Transition>
        </template>`,
        data,
        { Child },
      )
      const { app } = define(App).render()
      try {
        expect(beforeEnter).toHaveBeenCalledTimes(1)
        expect(enter).toHaveBeenCalledTimes(1)
        if (__DEV__) {
          expect(
            'v-show used on component with non-single-element root node',
          ).toHaveBeenWarned()
        }
      } finally {
        app.unmount()
      }
    })

    test('preserves existing directives and mount hooks on fresh VNodes and extra prop clones', async () => {
      const beforeMount = vi.fn()
      const mounted = vi.fn()
      const enter = vi.fn((_el: Element, done: () => void) => done())
      const data = ref({ alternate: false, show: true, title: 'one', enter })
      const Child = compile(
        `<script setup>const props = defineProps(['alternate'])</script>
        <template><div v-if="!props.alternate">one</div><p v-else>two</p></template>`,
        data,
        {},
        { vapor: false },
      )
      const App = compile(
        `<script setup vapor>
          const props = defineProps(['node'])
          const data = _data
        </script>
        <template>
          <Transition appear :css="false" @enter="data.enter">
            <component :is="props.node" :title="data.title" v-show="data.show" />
          </Transition>
        </template>`,
        data,
      )
      const directive = { beforeMount, mounted }
      const { host, app } = define({
        setup: () => () =>
          h(App, {
            node: withDirectives(
              h(Child, { alternate: data.value.alternate }),
              [[directive]],
            ),
          }),
      }).render()
      try {
        expect(host.firstElementChild!.getAttribute('title')).toBe('one')
        expect(beforeMount).toHaveBeenCalledTimes(1)
        expect(mounted).toHaveBeenCalledTimes(1)
        expect(enter).toHaveBeenCalledTimes(1)

        data.value.title = 'two'
        await nextTick()
        expect(host.firstElementChild!.getAttribute('title')).toBe('two')
        expect(beforeMount).toHaveBeenCalledTimes(1)
        expect(enter).toHaveBeenCalledTimes(1)

        data.value.alternate = true
        await nextTick()
        expect(host.firstElementChild!.tagName).toBe('P')
        expect(host.firstElementChild!.getAttribute('title')).toBe('two')
        expect(beforeMount).toHaveBeenCalledTimes(2)
        expect(mounted).toHaveBeenCalledTimes(2)
        expect(enter).toHaveBeenCalledTimes(2)

        data.value.alternate = false
        await nextTick()
        expect(host.firstElementChild!.tagName).toBe('DIV')
        expect(beforeMount).toHaveBeenCalledTimes(3)
        expect(mounted).toHaveBeenCalledTimes(3)
        expect(enter).toHaveBeenCalledTimes(3)

        data.value.show = false
        await nextTick()
        expect((host.firstElementChild as HTMLElement).style.display).toBe(
          'none',
        )
      } finally {
        app.unmount()
      }
    })

    test('applies enter classes before inserting the VDOM root', () => {
      const data = ref({ show: true })
      const Child = compile(
        `<script setup>const data = _data</script><template><div>child</div></template>`,
        data,
        {},
        { vapor: false },
      )
      const App = compile(
        `<template><Transition name="fade" appear><components.Child v-show="data.show" /></Transition></template>`,
        data,
        { Child },
      )
      const host = document.createElement('div')
      document.body.appendChild(host)
      const classes: string[][] = []
      const insertBefore = host.insertBefore.bind(host)
      const insert = vi
        .spyOn(host, 'insertBefore')
        .mockImplementation((node, anchor) => {
          if (node instanceof HTMLElement) classes.push([...node.classList])
          return insertBefore(node, anchor)
        })
      const app = createVaporApp(App).use(vaporInteropPlugin)
      try {
        app.mount(host)
        expect(classes).toEqual([['fade-enter-from', 'fade-enter-active']])
      } finally {
        app.unmount()
        insert.mockRestore()
        host.remove()
      }
    })

    test.each([
      { nested: true, states: [true] },
      { nested: true, states: [true, false] },
      { nested: false, states: [false, true] },
      { nested: true, states: [false, true] },
      { nested: false, states: [true, false, true] },
      { nested: true, states: [true, false, true] },
    ])(
      'defers enter until Suspense resolves (nested: $nested, visibility: $states)',
      async ({ nested, states }) => {
        const fast = deferred()
        const slow = deferred()
        const calls: string[] = []
        const data = ref({
          show: states[0],
          fast: fast.promise,
          slow: slow.promise,
          beforeEnter: (el: Element) => calls.push(`before:${el.isConnected}`),
          enter: (el: Element, done: () => void) => {
            calls.push(`enter:${el.isConnected}`)
            done()
          },
        })
        const Fast = compile(
          `<script setup>const data = _data; await data.value.fast</script>
        <template><div>fast</div></template>`,
          data,
          {},
          { vapor: false },
        )
        const Slow = compile(
          `<script setup>const data = _data; await data.value.slow</script>
        <template><div>slow</div></template>`,
          data,
          {},
          { vapor: false },
        )
        const App = compile(
          `<template>
          <Suspense>
            <section>
              ${nested ? '<Suspense suspensible>' : ''}
                <Transition appear :css="false" @before-enter="data.beforeEnter" @enter="data.enter">
                  <components.Fast v-show="data.show" />
                </Transition>
              ${nested ? '</Suspense>' : ''}
              <components.Slow />
            </section>
            <template #fallback><p>outer pending</p></template>
          </Suspense>
        </template>`,
          data,
          { Fast, Slow },
        )
        const host = document.createElement('div')
        document.body.appendChild(host)
        const app = createVaporApp(App).use(vaporInteropPlugin)
        try {
          app.mount(host)
          expect(host.textContent).toBe('outer pending')
          expect(calls).toEqual([])

          fast.resolve()
          await flushResolution(fast.promise)
          expect(host.textContent).toBe('outer pending')
          const pendingCalls = states[0] ? ['before:false'] : []
          expect(calls).toEqual(pendingCalls)

          for (const show of states.slice(1)) {
            data.value.show = show
            await nextTick()
            expect(host.textContent).toBe('outer pending')
            expect(calls).toEqual(pendingCalls)
          }

          slow.resolve()
          await flushResolution(slow.promise)
          expect(host.textContent).toBe('fastslow')
          expect(
            (host.querySelector('section > div') as HTMLElement).style.display,
          ).toBe(data.value.show ? '' : 'none')
          expect(calls).toEqual(
            data.value.show
              ? [states[0] ? 'before:false' : 'before:true', 'enter:true']
              : pendingCalls,
          )
        } finally {
          fast.resolve()
          slow.resolve()
          app.unmount()
          host.remove()
        }
      },
    )

    test.each([false, true])(
      'initializes an async root under an element and follows later toggles (show: %s)',
      async show => {
        const pending = deferred()
        const enter = vi.fn((_el: Element, done: () => void) => done())
        const data = ref({ wait: pending.promise, show, enter })
        const Child = compile(
          `<script setup>const data = _data; await data.value.wait</script>
          <template><div style="display: inline-block">child</div></template>`,
          data,
          {},
          { vapor: false },
        )
        const App = compile(
          `<template>
            <Suspense>
              <section>
                <Transition appear :css="false" @enter="data.enter">
                  <components.Child v-show="data.show" />
                </Transition>
              </section>
              <template #fallback><p>pending</p></template>
            </Suspense>
          </template>`,
          data,
          { Child },
        )
        const { host, app } = define(App).render()
        try {
          expect(host.textContent).toBe('pending')
          pending.resolve()
          await flushResolution(pending.promise)
          const root = host.querySelector('section > div') as HTMLElement
          expect(root.style.display).toBe(show ? 'inline-block' : 'none')
          expect(enter).toHaveBeenCalledTimes(show ? 1 : 0)

          data.value.show = !show
          await nextTick()
          expect(root.style.display).toBe(show ? 'none' : 'inline-block')
          expect(enter).toHaveBeenCalledTimes(1)
        } finally {
          pending.resolve()
          app.unmount()
        }
      },
    )

    test.each(['element', 'HOC', 'comment'])(
      'preserves cached v-once roots when an eagerly mounted child updates (%s)',
      async root => {
        const data = ref({ msg: 'one', show: true })
        const Inner = compile(
          `<script setup>const props = defineProps(['msg'])</script>
          <template>${root === 'comment' ? '<!-- root -->' : ''}<div v-once>{{ props.msg }}</div></template>`,
          data,
          {},
          { vapor: false, compilerOptions: { comments: true } },
        )
        const Child =
          root === 'HOC'
            ? compile(
                `<script setup>
                const props = defineProps(['msg'])
                const components = _components
              </script>
              <template><components.Inner :msg="props.msg" /></template>`,
                data,
                { Inner },
                { vapor: false },
              )
            : Inner
        const App = compile(
          `<template><section><components.Child :msg="data.msg" v-show="data.show" /></section></template>`,
          data,
          { Child },
        )
        const { host, app } = define(App).render()
        try {
          expect(host.textContent).toBe('one')
          if (__DEV__ && root === 'comment') {
            expect(
              'v-show used on component with non-single-element root node',
            ).toHaveBeenWarned()
          }
          data.value.msg = 'two'
          await nextTick()
          expect(host.textContent).toBe('one')

          if (root !== 'comment') {
            data.value.show = false
            await nextTick()
            expect(
              (host.querySelector('section > div') as HTMLElement).style
                .display,
            ).toBe('none')
          }
        } finally {
          app.unmount()
        }
      },
    )

    test('does not accumulate mount bindings on a reused dynamic VNode', async () => {
      const beforeEnter = vi.fn()
      const enter = vi.fn((_el: Element, done: () => void) => done())
      const data = ref({ present: true, show: true, beforeEnter, enter })
      const Child = compile(
        `<script setup>const data = _data</script><template><div>child</div></template>`,
        data,
        {},
        { vapor: false },
      )
      const node = h(Child)
      const App = compile(
        `<template>
          <section>
            <Transition v-if="data.present" appear :css="false"
              @before-enter="data.beforeEnter" @enter="data.enter">
              <component :is="components.node" v-show="data.show" />
            </Transition>
          </section>
        </template>`,
        data,
        { node },
      )
      const { host, app } = define(App).render()
      try {
        for (let count = 1; count <= 3; count++) {
          expect(host.textContent).toBe('child')
          expect(beforeEnter).toHaveBeenCalledTimes(count)
          expect(enter).toHaveBeenCalledTimes(count)

          data.value.present = false
          await nextTick()
          expect(host.textContent).toBe('')
          if (count < 3) {
            data.value.present = true
            await nextTick()
          }
        }
        expect(node.dirs === null).toBe(true)
      } finally {
        app.unmount()
      }
    })

    test.each([
      { keepAlive: false, resolveWhileInactive: false, vnode: false },
      { keepAlive: false, resolveWhileInactive: false, vnode: true },
      { keepAlive: false, resolveWhileInactive: true, vnode: false },
      { keepAlive: false, resolveWhileInactive: true, vnode: true },
      { keepAlive: true, resolveWhileInactive: false, vnode: false },
      { keepAlive: true, resolveWhileInactive: false, vnode: true },
      { keepAlive: true, resolveWhileInactive: true, vnode: false },
      { keepAlive: true, resolveWhileInactive: true, vnode: true },
    ])(
      'preserves v-show transitions after leaving a pending tree (KeepAlive: $keepAlive, resolve while inactive: $resolveWhileInactive, VNode: $vnode)',
      async ({ keepAlive, resolveWhileInactive, vnode }) => {
        const fast = deferred()
        const slow = deferred()
        const calls: string[] = []
        const roots: HTMLElement[] = []
        const data = ref({
          present: false,
          show: true,
          fast: fast.promise,
          slow: slow.promise,
          beforeEnter: (el: HTMLElement) => {
            roots.push(el)
            calls.push(`before:${el.isConnected}`)
          },
          enter: (el: Element, done: () => void) => {
            calls.push(`enter:${el.isConnected}`)
            done()
          },
        })
        const Child = compile(
          `<script setup>const data = _data; await data.value.fast</script>
          <template><div>child</div></template>`,
          data,
          {},
          { vapor: false },
        )
        const Slow = compile(
          `<script setup>const data = _data; await data.value.slow</script>
          <template><p>slow</p></template>`,
          data,
          {},
          { vapor: false },
        )
        const App = compile(
          `<template>
            <Suspense>
              <section>
                <Transition mode="out-in" persisted appear :css="false" @before-enter="data.beforeEnter" @enter="data.enter">
                  ${keepAlive ? '<KeepAlive>' : ''}
                  ${vnode ? '<component :is="components.node"' : '<components.Child'} v-if="data.present" v-show="data.show" />
                  ${keepAlive ? '</KeepAlive>' : ''}
                </Transition>
                <components.Slow />
              </section>
              <template #fallback><p>pending</p></template>
            </Suspense>
          </template>`,
          data,
          { Child, Slow, node: h(Child) },
        )
        const host = document.createElement('div')
        document.body.appendChild(host)
        const app = createVaporApp(App).use(vaporInteropPlugin)
        try {
          app.mount(host)
          data.value.present = true
          await nextTick()
          fast.resolve()
          await flushResolution(fast.promise)
          expect(host.textContent).toBe('pending')
          expect(calls).toEqual(['before:false'])
          const original = roots[0]
          expect(isInteropVShowPending(original)).toBe(true)

          data.value.show = false
          await nextTick()
          data.value.present = false
          await nextTick()
          if (resolveWhileInactive) {
            slow.resolve()
            await flushResolution(slow.promise)
          }

          data.value.present = true
          await flushResolution(fast.promise)
          if (keepAlive) {
            expect(isInteropVShowPending(original)).toBe(!resolveWhileInactive)
            if (!resolveWhileInactive) {
              data.value.show = true
              await nextTick()
              expect(calls).toEqual(['before:false'])
            }
          }
          slow.resolve()
          await flushResolution(slow.promise)
          expect(host.textContent).toBe('childslow')
          const root = host.querySelector('section > div') as HTMLElement
          expect(root === original).toBe(keepAlive)
          expect(root.style.display).toBe(data.value.show ? '' : 'none')
          expect(isInteropVShowPending(root)).toBe(false)
          if (keepAlive && !resolveWhileInactive) {
            expect(calls).toEqual(['before:false', 'enter:true'])
          }

          data.value.show = false
          await nextTick()

          calls.length = 0
          data.value.show = true
          await nextTick()
          expect(root.style.display).toBe('')
          expect(calls).toEqual(['before:true', 'enter:true'])
        } finally {
          fast.resolve()
          slow.resolve()
          app.unmount()
          host.remove()
        }
      },
    )

    test.each([
      { vapor: false, nested: false, vnode: false },
      { vapor: true, nested: false, vnode: false },
      { vapor: false, nested: true, vnode: false },
      { vapor: true, nested: true, vnode: false },
      { vapor: false, nested: false, vnode: true },
      { vapor: true, nested: false, vnode: true },
      { vapor: false, nested: true, vnode: true },
      { vapor: true, nested: true, vnode: true },
    ])(
      'resumes transitions after Suspense discards mounted hooks (vapor: $vapor, nested: $nested, VNode: $vnode)',
      async ({ vapor, nested, vnode }) => {
        const fast = deferred()
        const slow = deferred()
        const calls: string[] = []
        const data = ref({
          pending: false,
          alternate: false,
          show: true,
          fast: fast.promise,
          slow: slow.promise,
          beforeEnter: (el: Element) => calls.push(`before:${el.isConnected}`),
          enter: (el: Element, done: () => void) => {
            calls.push(`enter:${el.isConnected}`)
            done()
          },
        })
        const Inner = compile(
          `<script setup>const data = _data; ${nested ? 'await data.value.fast' : ''}</script>
          <template><div v-if="!data.alternate">child</div><p v-else>changed</p></template>`,
          data,
          {},
          { vapor: false },
        )
        const Existing = compile(
          `<script setup>
            const data = _data; const components = _components
            ${nested && vnode ? 'await data.value.fast' : ''}
          </script>
          <template>
            <Transition persisted appear :css="false" @before-enter="data.beforeEnter" @enter="data.enter">
              ${
                vnode
                  ? '<component :is="data.alternate ? components.changed : components.child" v-show="data.show" />'
                  : '<components.Inner v-show="data.show" />'
              }
            </Transition>
          </template>`,
          data,
          { Inner, child: h('div', 'child'), changed: h('p', 'changed') },
          { vapor },
        )
        const Current = nested
          ? compile(
              `<script setup>const components = _components</script>
              <template>
                <Suspense>
                  <components.Existing />
                  <template #fallback><p>inner pending</p></template>
                </Suspense>
              </template>`,
              data,
              { Existing },
              { vapor: false },
            )
          : Existing
        const Slow = compile(
          `<script setup>const data = _data; await data.value.slow</script>
          <template><p>slow</p></template>`,
          data,
          {},
          { vapor: false },
        )
        const App = compile(
          `<script setup>const data = _data; const components = _components</script>
          <template>
            <Suspense :timeout="-1">
              <component :is="data.pending ? components.Slow : components.Current" />
              <template #fallback><p>pending</p></template>
            </Suspense>
          </template>`,
          data,
          { Current, Slow },
          { vapor: false },
        )
        const host = document.createElement('div')
        document.body.appendChild(host)
        const app = createApp(App).use(vaporInteropPlugin)
        try {
          app.mount(host)
          expect(host.textContent).toBe(nested ? 'inner pending' : 'child')

          data.value.pending = true
          await nextTick()
          expect(host.textContent).toBe(nested ? 'inner pending' : 'child')

          if (nested) {
            fast.resolve()
            await flushResolution(fast.promise)
          } else {
            data.value.alternate = true
            await nextTick()
          }
          expect(host.textContent).toBe(nested ? 'child' : 'changed')
          const root = host.firstElementChild as HTMLElement

          data.value.pending = false
          await nextTick()
          expect(host.firstElementChild).toBe(root)

          data.value.show = false
          await nextTick()
          expect(root.style.display).toBe('none')
          calls.length = 0
          data.value.show = true
          await nextTick()
          expect(root.style.display).toBe('')
          expect(calls).toEqual(['before:true', 'enter:true'])
        } finally {
          fast.resolve()
          slow.resolve()
          app.unmount()
          host.remove()
        }
      },
    )

    test('preserves directives on an eagerly mounted root with comments', async () => {
      const updated = vi.fn()
      const data = ref({ show: true, text: 'one' })
      const Child = compile(
        `<script setup>
          const data = _data
          const vCustom = _components.directive
        </script>
        <template><!-- root --><div v-custom>{{ data.text }}</div></template>`,
        data,
        { directive: { updated } },
        { vapor: false, compilerOptions: { comments: true } },
      )
      const App = compile(
        `<template><section><components.Child v-show="data.show" /></section></template>`,
        data,
        { Child },
      )
      const { host, app } = define(App).render()
      try {
        expect(host.textContent).toBe('one')
        if (__DEV__) {
          expect(
            'v-show used on component with non-single-element root node',
          ).toHaveBeenWarned()
        }

        data.value.text = 'two'
        await nextTick()
        expect(host.textContent).toBe('two')
        expect(updated).toHaveBeenCalledTimes(1)
      } finally {
        app.unmount()
      }
    })
  })

  test.each(['implicit', 'explicit'])(
    'merges %s bindings on a dynamic vnode root like vdom',
    async binding => {
      const Child = defineComponent({
        props: ['style', 'id'],
        setup: props => () =>
          h('i', [typeof props.style, props.id, props.style?.color].join('|')),
      })
      const seen: Record<string, string[]> = {}
      await renderParity(
        {
          Wrapper: `<script setup>
            import { h } from 'vue'
            const data = _data
            const components = _components
            defineEmits(['ready'])
            const vnode = h(components.Child, { style: undefined })
          </script><template><component :is="vnode" ${
            binding === 'explicit' ? 'v-bind="data.rest"' : ''
          } /></template>`,
          App: `<template>
            <components.Wrapper @ready="() => {}" v-bind="data.attrs" />
          </template>`,
        },
        () => ref({ attrs: {}, rest: {} }),
        async (data, root, mode) => {
          seen[mode] = [root.textContent!]
          for (const attrs of [
            { id: 'root' },
            { style: { color: 'red' } },
            {},
          ]) {
            data.value.attrs = attrs
            await nextTick()
            seen[mode].push(root.textContent!)
          }
        },
        { Child },
      )
      const emptyStyle = binding === 'explicit' ? 'object||' : 'undefined||'
      expect(seen.vdom).toEqual([
        emptyStyle,
        'object|root|',
        'object||red',
        emptyStyle,
      ])
      expect(seen.vapor).toEqual(seen.vdom)
    },
  )

  test('merges filtered model listeners on a dynamic vnode root like vdom', async () => {
    const Child = defineComponent({
      props: ['style'],
      setup: props => () => h('i', typeof props.style),
    })
    const { vdom, vapor } = await renderParity(
      {
        Wrapper: `<script setup>
          import { h } from 'vue'
          const components = _components
          defineProps(['modelValue'])
          const vnode = h(components.Child, { style: undefined })
        </script><template><component :is="vnode" /></template>`,
        App: `<template><components.Wrapper v-model="data.value" /></template>`,
      },
      () => ref({ value: 0 }),
      () => {},
      { Child },
    )
    expect(vdom.text).toBe('object')
    expect(vapor.text).toBe(vdom.text)
  })

  test.each([':value="data.value"', 'v-model="data.value"'])(
    'syncs a %s select in a vapor slot when its vdom host updates',
    async binding => {
      const data = ref({ value: 'b', options: [] as string[] })
      const Host = compile(
        `<script setup>const data = _data</script>
        <template><div :data-options="data.options.length"><slot /></div></template>`,
        data,
        {},
        { vapor: false },
      )
      const Options = compile(
        `<script setup>const data = _data</script>
        <template><option v-for="option in data.options" :value="option">{{ option }}</option></template>`,
        data,
        {},
        { vapor: false },
      )
      const App = compile(
        `<template><components.Host><select ${binding}><components.Options /></select></components.Host></template>`,
        data,
        { Host, Options },
      )
      const { host, app } = define(App).render()
      try {
        const select = host.querySelector('select')!
        expect(select.value).toBe('')
        for (const options of [
          ['a', 'b'],
          ['c', 'b'],
        ]) {
          data.value.options = options
          await nextTick()
          expect(select.value).toBe('b')
        }
      } finally {
        app.unmount()
      }
    },
  )

  test.each([
    ':value="data.value"',
    'v-model="data.value"',
    'v-bind="data.attrs"',
  ])(
    'syncs a vapor select with %s when a vdom slot adds options',
    async binding => {
      const data = ref({
        value: 'b',
        attrs: { value: 'b' },
        options: [] as string[],
      })
      const Select = compile(
        `<template><select ${binding}><slot /></select></template>`,
        data,
      )
      const App = compile(
        `<script setup>const components = _components; const data = _data</script>
         <template><components.Select><option v-for="o in data.options" :value="o">{{ o }}</option></components.Select></template>`,
        data,
        { Select },
        { vapor: false },
      )
      const { host, app } = define(App).render()
      try {
        const select = host.querySelector('select')!
        expect(select.value).toBe('')
        data.value.options = ['a', 'b']
        await nextTick()
        expect(select.value).toBe('b')
      } finally {
        app.unmount()
      }
    },
  )

  test.each([true, false])(
    'slots object supports hasOwnProperty (parent vapor: %s)',
    async vapor => {
      const data = ref({ ok: true })
      const Comp = compile(
        `<script setup>
          import { useSlots } from 'vue'
          const slots = useSlots()
        </script>
        <template><p>{{ slots.hasOwnProperty('header') }}<b v-if="$slots.hasOwnProperty('footer')"><slot name="footer" /></b><i v-if="$slots.hasOwnProperty('extra')">extra</i></p></template>`,
        data,
        {},
        { vapor: !vapor },
      )
      const App = compile(
        `<script setup>
          const data = _data
          const components = _components
        </script>
        <template><components.Comp><template #header>H</template><template #footer v-if="data.ok">F</template></components.Comp></template>`,
        data,
        { Comp },
        { vapor },
      )
      const { host, app } = define(App).render()
      try {
        expect(host.textContent).toBe('trueF')

        data.value.ok = false
        await nextTick()
        expect(host.textContent).toBe('true')

        data.value.ok = true
        await nextTick()
        expect(host.textContent).toBe('trueF')
      } finally {
        app.unmount()
      }
    },
  )
})

describe('vdom host re-renders for vapor slot content updates', () => {
  // a vdom host with `data` (and `n`) from the parent
  const plainHost = (template: string, script = '', components = {}) =>
    compile(
      `<script setup>const components = _components
      const props = defineProps(['data', 'n'])
      ${script}
      </script><template>${template}</template>`,
      ref(),
      components,
      { vapor: false },
    )

  // the host renders once in each mode while `act` runs
  async function expectHostRendersOnce(
    App: string,
    template: string,
    init: () => any,
    act: (data: any) => unknown,
  ) {
    const renders = { vdom: 0, vapor: 0 }
    await renderParity(
      { App },
      () => ref({ render: null, ...init() }),
      async (data, _root, mode) => {
        data.value.render = () => renders[mode]++
        await act(data.value)
      },
      {
        Host: plainHost(
          template,
          `import { onBeforeUpdate } from 'vue'
          onBeforeUpdate(() => props.data.render())`,
        ),
      },
    )
    expect(renders).toEqual({ vdom: 1, vapor: 1 })
  }

  test.each([
    ['a slot update alone', (d: any) => d.m++],
    ['a host render alone', (d: any) => d.n++],
    ['a host render and a slot update in one tick', (d: any) => (d.n++, d.m++)],
  ])('%s renders the host once', async (_, change) => {
    await expectHostRendersOnce(
      `<template><components.Host :data="data"><i>{{ data.m }}</i></components.Host></template>`,
      // renders from its own job, ahead of the slot content
      `<p :title="data.n"><slot /></p>`,
      () => ({ n: 0, m: 0 }),
      change,
    )
  })

  test('scoped slot props updated by the host render do not render it again', async () => {
    await expectHostRendersOnce(
      `<template><components.Host :data="data" :n="data.n"><template #default="{ v }"><i>{{ v }}</i></template></components.Host></template>`,
      `<p><slot :v="n" /></p>`,
      () => ({ n: 0 }),
      d => d.n++,
    )
  })

  test('kept v-for rows the list updates do not render the host again', async () => {
    await expectHostRendersOnce(
      `<template><components.Host :data="data"><i v-for="o in data.list" :key="o.id">{{ o.t }}</i></components.Host></template>`,
      `<p><slot /></p>`,
      () => ({
        list: [
          { id: 1, t: 'a' },
          { id: 2, t: 'b' },
        ],
      }),
      d =>
        (d.list = [
          { id: 1, t: 'c' },
          { id: 2, t: 'd' },
        ]),
    )
  })

  test('slot props a v-for consumes do not render the host again', async () => {
    await expectHostRendersOnce(
      `<template><components.Host :data="data" :n="data.n"><template #default="{ items }"><i v-for="i in items">{{ i }}</i></template></components.Host></template>`,
      `<p><slot :items="[n]" /></p>`,
      () => ({ n: 0 }),
      d => d.n++,
    )
  })

  test('a host removed in the tick of a slot update is not rendered', async () => {
    const { vdom, vapor } = await renderParity(
      {
        App: `<template><components.Host v-if="data.show" :data="data"><i>{{ data.m }}</i></components.Host></template>`,
      },
      () => ref({ show: true, m: 0 }),
      async data => {
        data.value.m++
        data.value.show = false
      },
      // switches its root when it renders for the update
      { Host: plainHost(`<p v-if="!data.m"><slot /></p><b v-else />`) },
    )
    expect(vdom.text).toBe('')
    expect(vapor.text).toBe(vdom.text)
  })

  describe('select v-model fed options by the slot', () => {
    const optionsApp = `<template><components.SelectBox :data="data"><option v-for="o in data.opts" :key="o" :value="o">{{ o }}</option></components.SelectBox></template>`
    const vModel = `<select v-model="data.model" :title="data.tick"><slot /></select>`

    // model fixed at `b`: the selected option goes away, comes back, then an
    // unrelated host render
    test.each([
      ['options in the slot', plainHost(vModel), optionsApp],
      [
        'options rendered by a component in the slot',
        plainHost(vModel),
        `<template><components.SelectBox :data="data"><components.Opts :opts="data.opts" /></components.SelectBox></template>`,
      ],
      [
        'the select in a forwarded vdom slot',
        plainHost(`<components.Forward>${vModel}</components.Forward>`, '', {
          Forward: plainHost(`<slot />`),
        }),
        optionsApp,
      ],
    ])('re-syncs the selection with %s', async (_, SelectBox, App) => {
      const seen = { vdom: [] as number[], vapor: [] as number[] }
      await renderParity(
        {
          Opts: `<script setup>defineProps(['opts'])</script><template><option v-for="o in opts" :key="o" :value="o">{{ o }}</option></template>`,
          App,
        },
        () => ref({ model: 'b', opts: ['a', 'b'], tick: 0 }),
        async (data, root, mode) => {
          const select = root.querySelector('select')!
          const read = () => seen[mode].push(select.selectedIndex)
          read()
          data.value.opts = ['a', 'c']
          await nextTick()
          read()
          data.value.opts = ['b', 'c']
          await nextTick()
          read()
          data.value.tick++
          await nextTick()
          read()
        },
        { SelectBox },
      )
      expect(seen.vdom).toEqual([1, -1, 0, 0])
      expect(seen.vapor).toEqual(seen.vdom)
    })
  })
})

describe('vdom component template refs', () => {
  test.each(['function', 'object', 'string'])(
    'refreshes a functional vdom component %s ref before post watchers',
    async refType => {
      const Child: FunctionalComponent<{ isLink: boolean }> = props =>
        props.isLink
          ? h('a', { href: '#docs' }, 'action')
          : h('button', 'action')
      Child.props = ['isLink']
      const seen: Record<string, unknown[]> = {}

      await renderParity(
        {
          App: `<script setup>
            import { ref, useTemplateRef, watch } from 'vue'
            const data = _data
            const components = _components
            let current
            const action = ${
              refType === 'function'
                ? 'el => { current = el }'
                : refType === 'object'
                  ? '{ ref: ref(null) }'
                  : "useTemplateRef('action')"
            }
            watch(() => data.value.isLink, () => {
              const el = ${refType === 'function' ? 'current' : refType === 'object' ? 'action.ref.value' : 'action.value'}
              data.value.seen.push([el?.tagName, el?.isConnected])
            }, { flush: 'post' })
          </script>
          <template>
            <button @click="data.isLink = !data.isLink">change</button>
            <components.Child :is-link="data.isLink" ${refType === 'string' ? 'ref' : ':ref'}="${refType === 'object' ? 'action.ref' : 'action'}" />
          </template>`,
        },
        () => ref({ isLink: false, seen: [] }),
        async (data, root, mode) => {
          document.body.appendChild(root)
          try {
            const button = root.querySelector('button')!
            button.click()
            await nextTick()
            expect(root.querySelector('a')).not.toBeNull()
            button.click()
            await nextTick()
            seen[mode] = data.value.seen
          } finally {
            root.remove()
          }
        },
        { Child },
      )

      expect(seen.vdom).toEqual([
        ['A', true],
        ['BUTTON', true],
      ])
      expect(seen.vapor).toEqual(seen.vdom)
    },
  )

  test.each([false, true])(
    'cancels a pending ref refresh when removed (KeepAlive: %s)',
    async keepAlive => {
      const seen: Record<string, string[]> = {}
      const components: Record<string, any> = {}
      await renderParity(
        {
          App: `<template>
            ${keepAlive ? '<KeepAlive>' : ''}
            <components.Child v-if="data.show" :tick="data.tick" :ref="data.setRef" />
            ${keepAlive ? '</KeepAlive>' : ''}
          </template>`,
        },
        () => {
          const calls: string[] = []
          const data = ref({
            show: true,
            tick: 0,
            calls,
            setRef: (value: unknown) => calls.push(value ? 'set' : 'clear'),
          })
          components.Child = compile(
            `<script setup>
              import { watch } from 'vue'
              const data = _data
              const props = defineProps(['tick'])
              watch(() => props.tick, () => { data.value.show = false })
            </script><template><div>{{ tick }}</div></template>`,
            data,
            {},
            { vapor: false },
          )
          return data
        },
        async (data, root, mode) => {
          data.value.tick++
          await nextTick()
          expect(root.querySelector('div')).toBeNull()
          const calls = data.value.calls
          seen[mode] = calls.slice(calls.indexOf('clear'))
        },
        components,
      )
      expect(seen.vdom).toEqual(['clear'])
      expect(seen.vapor).toEqual(seen.vdom)
    },
  )

  test('refreshes refs for unused input changes without waiting for a child render', async () => {
    const seen: Record<string, number[]> = {}
    const components: Record<string, any> = {}
    await renderParity(
      {
        App: `<template>
          <components.Child :unused="data.unused" :ref="data.setRef" />
        </template>`,
      },
      () => {
        const data = ref({ unused: 0, own: 0, setRef: vi.fn() })
        components.Child = compile(
          `<script setup>
            const data = _data
            defineProps(['unused'])
          </script><template><div>{{ data.own }}</div></template>`,
          data,
          {},
          { vapor: false },
        )
        return data
      },
      async (data, root, mode) => {
        seen[mode] = [data.value.setRef.mock.calls.length]
        data.value.unused++
        await nextTick()
        seen[mode].push(data.value.setRef.mock.calls.length)
        data.value.own++
        await nextTick()
        expect(root.textContent).toBe('1')
        seen[mode].push(data.value.setRef.mock.calls.length)
      },
      components,
    )
    expect(seen.vdom).toEqual([1, 2, 2])
    expect(seen.vapor).toEqual(seen.vdom)
  })
})

test.each([true, false])(
  'props and attrs support hasOwnProperty (parent vapor: %s)',
  async vapor => {
    const data = ref<any>({ id: 'a' })
    const Comp = compile(
      `<script setup>
        import { useAttrs } from 'vue'
        defineOptions({ inheritAttrs: false })
        const props = defineProps(['foo', 'bar'])
        const attrs = useAttrs()
      </script>
      <template><p>{{ props.hasOwnProperty('foo') }}-{{ props.hasOwnProperty('bar') }}-{{ attrs.hasOwnProperty('id') }}-{{ attrs.hasOwnProperty('constructor') }}</p></template>`,
      data,
      {},
      { vapor: !vapor },
    )
    const App = compile(
      `<script setup>
        const data = _data
        const components = _components
      </script>
      <template><components.Comp foo="1" v-bind="data" /></template>`,
      data,
      { Comp },
      { vapor },
    )
    const { host, app } = define(App).render()
    try {
      expect(host.textContent).toBe('true-true-true-false')
      data.value = {}
      await nextTick()
      expect(host.textContent).toBe('true-true-false-false')
    } finally {
      app.unmount()
    }
  },
)

test.each([true, false])(
  'scoped slot props support hasOwnProperty (parent vapor: %s)',
  async vapor => {
    const data = ref<any>({ id: 'a' })
    const Comp = compile(
      `<script setup>const data = _data</script>
      <template><slot v-bind="data" /></template>`,
      data,
      {},
      { vapor: !vapor },
    )
    const App = compile(
      `<script setup>const components = _components</script>
      <template><components.Comp v-slot="props"><p>{{ props.hasOwnProperty('id') }}-{{ props.hasOwnProperty('toString') }}-{{ props.toString === undefined }}</p></components.Comp></template>`,
      data,
      { Comp },
      { vapor },
    )
    const { host, app } = define(App).render()
    try {
      expect(host.textContent).toBe('true-false-false')
      data.value = { id: 'a', toString: undefined }
      await nextTick()
      expect(host.textContent).toBe('true-true-true')
      data.value = {}
      await nextTick()
      expect(host.textContent).toBe('false-false-false')
    } finally {
      app.unmount()
    }
  },
)

// vdom places a sibling entering before the next vnode's `el`, and a keyed
// row moving before it: a vapor slot vnode in a vdom outlet starts on a node
// of its own, like a vdom Fragment, instead of ending on its anchor.
const vdomScript = `
  <script setup>
    const data = _data
    const components = _components
  </script>`

// the app all-vdom against the app with the components in `vaporOnes`
// compiled vapor, the DOM compared after every step
async function parity(
  srcs: Record<string, string>,
  vaporOnes: string[],
  init: () => Record<string, any>,
  steps: ((data: any) => void)[],
) {
  const run = async (vapor: boolean) => {
    const data: any = ref(init())
    const components: Record<string, any> = {}
    const compileOne = (name: string) => {
      const asVapor = vapor && vaporOnes.includes(name)
      // a source may bring its own script
      const script = asVapor || srcs[name].includes('<script') ? '' : vdomScript
      return compile(`${script}${srcs[name]}`, data, components, {
        vapor: asVapor,
      })
    }
    for (const name in srcs) {
      if (name !== 'App') components[name] = compileOne(name)
    }
    const App = compileOne('App')
    const root = document.createElement('div')
    const app = (
      vapor && vaporOnes.includes('App') ? createVaporApp(App) : createApp(App)
    ).use(vaporInteropPlugin)
    app.mount(root)
    const seen = [stripAnchors(root.innerHTML)]
    for (const step of steps) {
      step(data)
      await nextTick()
      seen.push(stripAnchors(root.innerHTML))
    }
    app.unmount()
    return seen
  }
  const vdom = await run(false)
  expect(await run(true)).toEqual(vdom)
  return vdom
}

describe('a vapor slot in a vdom outlet starts on a node of its own', () => {
  const strip = stripAnchors

  test.each([
    [
      'a fallback on the forwarding outlet',
      `<components.Child><i v-if="data.x">x</i><slot><p>outer</p></slot></components.Child>`,
      `<div><slot /></div>`,
    ],
    [
      'a fallback on the inner outlet',
      `<components.Child><i v-if="data.x">x</i><slot /></components.Child>`,
      `<div><slot><p>inner</p></slot></div>`,
    ],
    [
      'no fallback',
      `<components.Child><i v-if="data.x">x</i><slot /></components.Child>`,
      `<div><slot /></div>`,
    ],
  ])(
    'a vdom sibling entering before the slot, with %s',
    async (_, wrapper, child) => {
      const seen = await parity(
        {
          Child: `<template>${child}</template>`,
          Wrapper: `<template>${wrapper}</template>`,
          App: `
          <template>
            <components.Wrapper>
              <b v-if="data.c">c</b>
            </components.Wrapper>
          </template>`,
        },
        ['App'],
        () => ({ c: false, x: false }),
        [data => (data.value.x = true), data => (data.value.c = true)],
      )
      expect(seen[2]).toBe('<div><i>x</i><b>c</b></div>')
    },
  )

  describe('keyed slot outlets reordered', () => {
    const srcs = {
      List: `
        <template>
          <div>
            <slot v-for="it in data.list" :key="it.id" :it="it">
              <i v-if="it.fb">f{{ it.id }}</i>
            </slot>
          </div>
        </template>`,
      App: `
        <template>
          <components.List>
            <template #default="{ it }">
              <b v-if="it.c">c{{ it.id }}</b>
            </template>
          </components.List>
        </template>`,
    }
    const row = (id: number, c: boolean) => ({ id, c, fb: true })

    test('a row added before one showing content', async () => {
      const seen = await parity(
        srcs,
        ['App'],
        () => ({ list: [row(1, true)] }),
        [data => data.value.list.unshift(row(2, true))],
      )
      expect(seen[1]).toBe('<div><b>c2</b><b>c1</b></div>')
    })

    test('a row added before one showing its fallback', async () => {
      const seen = await parity(
        srcs,
        ['App'],
        () => ({ list: [row(1, false)] }),
        [data => data.value.list.unshift(row(2, true))],
      )
      expect(seen[1]).toBe('<div><b>c2</b><i>f1</i></div>')
    })

    test('rows reversed, then every row switching', async () => {
      const seen = await parity(
        srcs,
        ['App'],
        () => ({ list: [row(1, true), row(2, false), row(3, true)] }),
        [
          data => data.value.list.reverse(),
          data => data.value.list.forEach((r: any) => (r.c = !r.c)),
        ],
      )
      expect(seen[2]).toBe('<div><i>f3</i><b>c2</b><i>f1</i></div>')
    })
  })

  describe('keyed by its vdom outlet', () => {
    test('rows of a keyed <template v-for> move with their key', async () => {
      const data = ref({ list: [1, 2, 3] })
      const components: Record<string, any> = {}
      components.List = compile(
        `${vdomScript}
        <template>
          <div>
            <template v-for="it in data.list" :key="it">
              <slot :it="it" />
            </template>
          </div>
        </template>`,
        data,
        components,
        { vapor: false },
      )
      const App = compile(
        `<template>
          <components.List v-slot="{ it }"><input :name="it" /></components.List>
        </template>`,
        data,
        components,
      )
      const root = document.createElement('div')
      createVaporApp(App).use(vaporInteropPlugin).mount(root)
      const first = root.querySelector('input')

      data.value.list.reverse()
      await nextTick()
      expect(strip(root.innerHTML)).toBe(
        '<div><input name="3"><input name="2"><input name="1"></div>',
      )
      expect(root.querySelectorAll('input')[2]).toBe(first)
    })

    test('switching between v-if / v-else outlets remounts the slot', async () => {
      const data = ref({ ok: true })
      const components: Record<string, any> = {}
      components.Child = compile(
        `${vdomScript}
        <template>
          <div><slot v-if="data.ok" /><slot v-else /></div>
        </template>`,
        data,
        components,
        { vapor: false },
      )
      const App = compile(
        `<template><components.Child><input /></components.Child></template>`,
        data,
        components,
      )
      const root = document.createElement('div')
      createVaporApp(App).use(vaporInteropPlugin).mount(root)
      const first = root.querySelector('input')

      data.value.ok = false
      await nextTick()
      expect(strip(root.innerHTML)).toBe('<div><input></div>')
      expect(root.querySelector('input')).not.toBe(first)
    })

    test('the branch key is not a slot prop, also on a TransitionGroup clone', async () => {
      const data = ref({ list: [1, 2] })
      const components: Record<string, any> = {}
      components.List = compile(
        `${vdomScript}
        <template>
          <TransitionGroup tag="div">
            <template v-for="it in data.list" :key="it">
              <slot :it="it" />
            </template>
          </TransitionGroup>
        </template>`,
        data,
        components,
        { vapor: false },
      )
      const App = compile(
        `<template>
          <components.List v-slot="p">
            <i>{{ Object.keys(p).join() }}{{ p.it }}</i>
          </components.List>
        </template>`,
        data,
        components,
      )
      const root = document.createElement('div')
      createVaporApp(App).use(vaporInteropPlugin).mount(root)
      expect(strip(root.innerHTML)).toBe('<div><i>it1</i><i>it2</i></div>')

      data.value.list.reverse()
      await nextTick()
      expect(strip(root.innerHTML)).toBe('<div><i>it2</i><i>it1</i></div>')
    })

    test.each([
      ['length', 'p.length', '2', '1', 'div'],
      ['iteration', "[...p].join(',')", 'foo,bar', 'baz', 'div'],
      [
        'cloned iteration',
        "[...p].join(',')",
        'foo,bar',
        'baz',
        'TransitionGroup',
      ],
    ])(
      'preserves array slot props %s',
      async (_, expression, initial, updated, tag) => {
        const data = shallowRef(['foo', 'bar'])
        const Child = compile(
          `${vdomScript}<template>
          <${tag}${tag === 'TransitionGroup' ? ' tag="div"' : ''}>
            <slot v-if="true" v-bind="data" />
          </${tag}>
        </template>`,
          data,
          {},
          { vapor: false },
        )
        const App = compile(
          `<template>
          <components.Child v-slot="p"><i>{{ ${expression} }}</i></components.Child>
        </template>`,
          data,
          { Child },
        )
        const root = document.createElement('div')
        const app = createVaporApp(App).use(vaporInteropPlugin)
        app.mount(root)
        expect(strip(root.innerHTML)).toBe(`<div><i>${initial}</i></div>`)

        data.value = ['baz']
        await nextTick()
        expect(strip(root.innerHTML)).toBe(`<div><i>${updated}</i></div>`)
        app.unmount()
      },
    )

    test('preserves symbol slot props', async () => {
      const prop = Symbol()
      const data = shallowRef({ [prop]: 'foo' })
      const Child = compile(
        `${vdomScript}<template><div><slot v-if="true" v-bind="data" /></div></template>`,
        data,
        {},
        { vapor: false },
      )
      const App = compile(
        `<script setup>
          const components = _components
          const prop = Object.getOwnPropertySymbols(_data.value)[0]
        </script>
        <template>
          <components.Child v-slot="p"><i>{{ p[prop] }}</i></components.Child>
        </template>`,
        data,
        { Child },
      )
      const root = document.createElement('div')
      const app = createVaporApp(App).use(vaporInteropPlugin)
      app.mount(root)
      expect(strip(root.innerHTML)).toBe('<div><i>foo</i></div>')

      data.value = { [prop]: 'bar' }
      await nextTick()
      expect(strip(root.innerHTML)).toBe('<div><i>bar</i></div>')
      app.unmount()
    })

    test('clones merge extra slot props without exposing the branch key', async () => {
      const data = ref('foo')
      const Child = {
        setup(_: any, { slots }: any) {
          return () => {
            const vnode = renderSlot(
              slots,
              'default',
              { msg: 'original', class: 'original' },
              undefined,
              undefined,
              0,
            )
            return h('div', [
              vnode,
              cloneVNode(vnode, {
                key: 'clone',
                msg: data.value,
                class: 'extra',
              }),
            ])
          }
        },
      }
      const App = compile(
        `<template>
          <components.Child v-slot="p">
            <i>{{ p.msg }}:{{ p.class }}:{{ Object.keys(p).join() }}</i>
          </components.Child>
        </template>`,
        data,
        { Child },
      )
      const root = document.createElement('div')
      const app = createVaporApp(App).use(vaporInteropPlugin)
      app.mount(root)
      expect(strip(root.innerHTML)).toBe(
        '<div><i>original:original:msg,class</i><i>foo:original extra:msg,class</i></div>',
      )

      data.value = 'bar'
      await nextTick()
      expect(strip(root.innerHTML)).toBe(
        '<div><i>original:original:msg,class</i><i>bar:original extra:msg,class</i></div>',
      )
      app.unmount()
    })
  })
})

describe('cloneVNode extras fall through to vapor slot content', () => {
  // Reka UI `Slot` (`asChild`): take the first non-comment child and clone it
  // with the attrs merged in
  const AsChild = defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      return () => {
        const children = slots.default!()
        const i = children.findIndex((c: any) => c.type !== CommentVNode)
        if (i === -1) return children
        const child = children[i] as any
        const cloned = cloneVNode(
          { ...child, props: {} } as VNode,
          child.props ? mergeProps(attrs, child.props) : attrs,
        )
        if (children.length === 1) return cloned
        children[i] = cloned
        return children
      }
    },
  })
  const flatten = (children: VNode[]): VNode[] =>
    children.flatMap(c =>
      c.type === Fragment ? flatten(c.children as VNode[]) : [c],
    )
  // the same over the flattened slot fragments, as it reaches a forwarded slot
  const FlatAsChild = defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      return () => {
        const children = flatten(slots.default!())
        const i = children.findIndex(c => c.type !== CommentVNode)
        const child = children[i]
        children[i] = cloneVNode(
          { ...child, props: {} } as VNode,
          child.props ? mergeProps(attrs, child.props) : attrs,
        )
        return children
      }
    },
  })
  const vdomScript = `<script setup>const data = _data; const components = _components</script>`
  // vdom `mergeProps` repeats a class both sides carry; the DOM does not
  const classes = (el: Element) => Array.from(el.classList).sort()

  test('attrs, class and listeners land on a single element root', async () => {
    const clicks: string[] = []
    await renderParity(
      {
        App: `<template>
          <components.AsChild
            data-cloned="yes"
            class="extra"
            @click="data.onClick(data.mode)"
          >
            <button class="initial">x</button>
          </components.AsChild>
        </template>`,
      },
      () => ref({ mode: '', onClick: (mode: string) => clicks.push(mode) }),
      (data, root, mode) => {
        data.value.mode = mode
        const btn = root.querySelector('button')!
        expect(btn.getAttribute('data-cloned')).toBe('yes')
        expect(classes(btn)).toEqual(['extra', 'initial'])
        btn.click()
      },
      { AsChild },
    )
    expect(clicks).toEqual(['vdom', 'vapor'])
  })

  test('follow the root across a v-if switch, past a leading comment', async () => {
    await renderParity(
      {
        App: `<template>
          <components.AsChild data-cloned="yes">
            <!-- c -->
            <button v-if="data.ok">a</button>
            <span v-else>b</span>
          </components.AsChild>
        </template>`,
      },
      () => ref({ ok: true }),
      async (data, root) => {
        expect(root.querySelector('button')!.getAttribute('data-cloned')).toBe(
          'yes',
        )
        data.value.ok = false
        await nextTick()
        expect(root.querySelector('button')).toBeNull()
        expect(root.querySelector('span')!.getAttribute('data-cloned')).toBe(
          'yes',
        )
        data.value.ok = true
        await nextTick()
        expect(root.querySelector('button')!.getAttribute('data-cloned')).toBe(
          'yes',
        )
      },
      { AsChild },
      { comments: true },
    )
  })

  test('merge into the attrs of a component root', async () => {
    await renderParity(
      {
        Btn: `<template><button class="btn">x</button></template>`,
        App: `<template>
          <components.AsChild class="extra">
            <components.Btn class="a" :data-x="data.x" />
          </components.AsChild>
        </template>`,
      },
      () => ref({ x: '1' }),
      async (data, root) => {
        const btn = root.querySelector('button')!
        expect(classes(btn)).toEqual(['a', 'btn', 'extra'])
        expect(btn.getAttribute('data-x')).toBe('1')
        data.value.x = '2'
        await nextTick()
        expect(classes(btn)).toEqual(['a', 'btn', 'extra'])
        expect(btn.getAttribute('data-x')).toBe('2')
      },
      { AsChild },
    )
  })

  test('layer over the root element class binding', async () => {
    await renderParity(
      {
        App: `<template>
          <components.AsChild :class="data.extra">
            <span class="static" :class="data.own">t</span>
          </components.AsChild>
        </template>`,
      },
      () => ref({ extra: 'extra', own: 'base' }),
      async (data, root) => {
        const span = root.querySelector('span')!
        expect(classes(span)).toEqual(['base', 'extra', 'static'])
        data.value.own = 'base-2'
        await nextTick()
        expect(classes(span)).toEqual(['base-2', 'extra', 'static'])
        data.value.extra = ''
        await nextTick()
        expect(classes(span)).toEqual(['base-2', 'static'])
        data.value.extra = 'extra-2'
        await nextTick()
        expect(classes(span)).toEqual(['base-2', 'extra-2', 'static'])
      },
      { AsChild },
    )
  })

  test('keep a template class the removed attrs also carried', async () => {
    await renderParity(
      {
        App: `<template>
          <components.AsChild :class="data.extra">
            <button class="initial">x</button>
          </components.AsChild>
        </template>`,
      },
      () => ref({ extra: 'initial extra' }),
      async (data, root) => {
        const btn = root.querySelector('button')!
        expect(classes(btn)).toEqual(['extra', 'initial'])
        data.value.extra = ''
        await nextTick()
        expect(classes(btn)).toEqual(['initial'])
      },
      { AsChild },
    )
  })

  test('reach a vdom component root as props', async () => {
    const data = ref({ c: 'base' })
    const VBtn = compile(
      vdomScript + `<template><button :class="data.c">x</button></template>`,
      data,
      {},
      { vapor: false },
    )
    const VBtnP = compile(
      `<script setup>const p = defineProps(['c'])</script>
      <template><button :class="p.c">x</button></template>`,
      data,
      {},
      { vapor: false },
    )
    const App = compile(
      `<template>
        <components.AsChild class="extra" data-cloned="yes">
          <components.VBtn />
        </components.AsChild>
        <components.AsChild class="extra" data-cloned="yes">
          <components.VBtnP :c="data.c" />
        </components.AsChild>
      </template>`,
      data,
      { AsChild, VBtn, VBtnP },
    )
    const root = document.createElement('div')
    const app = createVaporApp(App).use(vaporInteropPlugin)
    app.mount(root)
    const check = (c: string) => {
      for (const btn of root.querySelectorAll('button')) {
        expect(classes(btn)).toEqual([c, 'extra'])
        expect(btn.getAttribute('data-cloned')).toBe('yes')
      }
    }
    check('base')
    data.value.c = 'base-2'
    await nextTick()
    check('base-2')
    app.unmount()
  })

  test('stop at a forwarding component, like its own attrs', async () => {
    await renderParity(
      {
        Mid: `<template><slot /></template>`,
        Btn: `<template><button>x</button></template>`,
        App: `<template>
          <components.AsChild data-cloned="yes">
            <components.Mid><components.Btn /></components.Mid>
          </components.AsChild>
        </template>`,
      },
      () => ref({}),
      (_, root) => {
        expect(root.querySelector('button')!.hasAttribute('data-cloned')).toBe(
          false,
        )
      },
      { AsChild },
    )
    expect('Extraneous non-props attributes (data-cloned)').toHaveBeenWarned()
  })

  test('pass through a KeepAlive root referenced dynamically', async () => {
    const data = ref({ KA: markRaw(VaporKeepAlive) })
    const Btn = compile(`<template><button>x</button></template>`, data)
    const App = compile(
      `<template>
        <components.AsChild data-cloned="yes">
          <component :is="data.KA"><components.Btn /></component>
        </components.AsChild>
        <components.AsChild data-cloned="yes">
          <components.KA><components.Btn /></components.KA>
        </components.AsChild>
      </template>`,
      data,
      { AsChild, Btn, KA: VaporKeepAlive },
    )
    const root = document.createElement('div')
    const app = createVaporApp(App).use(vaporInteropPlugin)
    app.mount(root)
    const buttons = root.querySelectorAll('button')
    expect(buttons).toHaveLength(2)
    for (const btn of buttons) {
      expect(btn.getAttribute('data-cloned')).toBe('yes')
    }
    app.unmount()
  })

  test('leave the content of a Teleport root alone', async () => {
    const target = document.createElement('div')
    target.id = 'tp'
    document.body.appendChild(target)
    await renderParity(
      {
        Btn: `<template><button>x</button></template>`,
        App: `<template>
          <components.AsChild data-cloned="yes">
            <Teleport to="#tp"><components.Btn /></Teleport>
          </components.AsChild>
        </template>`,
      },
      () => ref({}),
      () => {
        expect(
          target.querySelector('button')!.hasAttribute('data-cloned'),
        ).toBe(false)
        target.innerHTML = ''
      },
      { AsChild },
    )
    target.remove()
    // vapor only: the attrs land on the Teleport, which has no root for them
    expect('Extraneous non-props attributes (data-cloned)').toHaveBeenWarned()
  })

  test('seed the style v-show restores, not the hidden one', async () => {
    await renderParity(
      {
        App: `<template>
          <components.AsChild :style="data.extra">
            <div v-show="data.show">t</div>
          </components.AsChild>
        </template>`,
      },
      () => ref({ show: false, extra: { color: 'red' } }),
      async (data, root) => {
        const div = root.querySelector('div')!
        expect(div.style.display).toBe('none')
        expect(div.style.color).toBe('red')
        data.value.show = true
        await nextTick()
        expect(div.style.display).toBe('')
        expect(div.style.color).toBe('red')
      },
      { AsChild },
    )
  })

  test('pass through a Transition or KeepAlive root', async () => {
    for (const host of ['Transition', 'KeepAlive']) {
      await renderParity(
        {
          Btn: `<template><button>x</button></template>`,
          App: `<template>
            <components.AsChild data-cloned="yes">
              <${host}><components.Btn /></${host}>
            </components.AsChild>
          </template>`,
        },
        () => ref({}),
        (_, root) => {
          expect(
            root.querySelector('button')!.getAttribute('data-cloned'),
          ).toBe('yes')
        },
        { AsChild },
      )
    }
  })

  test('multi-root content takes nothing', async () => {
    // vdom content is a vnode list the consumer picks from; vapor content is a
    // block, which inherits like a component root: single root or nothing
    const { vdom, vapor } = await renderParity(
      {
        App: `<template>
          <components.AsChild data-cloned="yes">
            <button>a</button>
            <span>b</span>
          </components.AsChild>
        </template>`,
      },
      () => ref({}),
      () => {},
      { AsChild },
    )
    expect(stripAnchors(vdom.after)).toBe(
      '<button data-cloned="yes">a</button><span>b</span>',
    )
    expect(stripAnchors(vapor.after)).toBe('<button>a</button><span>b</span>')
    expect('Extraneous non-props attributes (data-cloned)').toHaveBeenWarned()
  })

  test('stay out of the scoped slot props', async () => {
    await renderParity(
      {
        App: `<template>
          <components.AsChild data-cloned="yes" v-slot="p">
            <button>{{ Object.keys(p || {}).join() }}</button>
          </components.AsChild>
        </template>`,
      },
      () => ref({}),
      (_, root) => {
        expect(root.querySelector('button')!.textContent).toBe('')
      },
      { AsChild },
    )
  })

  test('attach once attrs arrive, and drop with them', async () => {
    await renderParity(
      {
        App: `<template>
          <components.AsChild v-bind="data.attrs">
            <button class="initial">x</button>
          </components.AsChild>
        </template>`,
      },
      () => ref({ attrs: {} as Record<string, string> }),
      async (data, root) => {
        const btn = root.querySelector('button')!
        expect(btn.hasAttribute('data-cloned')).toBe(false)
        data.value.attrs = { 'data-cloned': 'yes', class: 'extra' }
        await nextTick()
        expect(btn.getAttribute('data-cloned')).toBe('yes')
        expect(classes(btn)).toEqual(['extra', 'initial'])
        data.value.attrs = {}
        await nextTick()
        expect(btn.hasAttribute('data-cloned')).toBe(false)
        expect(classes(btn)).toEqual(['initial'])
      },
      { AsChild },
    )
  })

  test('attach attrs after initially returning plain or cloned slot content', async () => {
    const Cloner = defineComponent({
      inheritAttrs: false,
      props: { on: Boolean, alwaysClone: Boolean },
      setup(props, { slots }) {
        return () => {
          const child = slots.default!()[0]
          if (props.on) return cloneVNode(child, { 'data-cloned': 'yes' })
          return props.alwaysClone ? cloneVNode(child) : child
        }
      },
    })
    await renderParity(
      {
        Btn: `<template><button>x</button></template>`,
        App: `<template>
          <components.Cloner :on="data.on"><button>e</button></components.Cloner>
          <components.Cloner :on="data.on"><components.Btn /></components.Cloner>
          <components.Cloner :on="data.on" always-clone><button>e</button></components.Cloner>
          <components.Cloner :on="data.on" always-clone><components.Btn /></components.Cloner>
        </template>`,
      },
      () => ref({ on: false }),
      async (data, root) => {
        const buttons = root.querySelectorAll('button')
        expect(buttons).toHaveLength(4)
        for (const btn of buttons) {
          expect(btn.hasAttribute('data-cloned')).toBe(false)
        }
        data.value.on = true
        await nextTick()
        for (const btn of buttons) {
          expect(btn.getAttribute('data-cloned')).toBe('yes')
        }
        data.value.on = false
        await nextTick()
        for (const btn of buttons) {
          expect(btn.hasAttribute('data-cloned')).toBe(false)
        }
      },
      { Cloner },
    )
  })

  // coverage guard: only interop content roots become fallthrough roots, so a
  // vapor slot root keeps its own binding for a key in the outlet owner's attrs
  test('a vapor slot root keeps a binding the outlet owner also receives', () => {
    const data = ref({ y: 'y' })
    const C = compile(`<template><div><slot /></div></template>`, data)
    const App = compile(
      `<template>
        <components.C id="x"><span :id="data.y">t</span></components.C>
      </template>`,
      data,
      { C },
    )
    const root = document.createElement('div')
    createVaporApp(App).mount(root)
    expect(stripAnchors(root.innerHTML)).toBe(
      '<div id="x"><span id="y">t</span></div>',
    )
  })

  test('reach the content of a vapor slot a vdom component forwards', async () => {
    // Reka UI triggers: `<Primitive as-child><slot /></Primitive>`, whose
    // `Slot` flattens the forwarded slot fragment before cloning (n8n wraps
    // one with `<slot v-if="slots.trigger" name="trigger" />`)
    const Trigger = compile(
      `<script setup>const p = defineProps(['open']); const components = _components</script>
      <template>
        <components.FlatAsChild data-state="x" :aria-expanded="p.open">
          <slot v-if="$slots.default" :open="p.open" />
        </components.FlatAsChild>
      </template>`,
      ref(),
      { FlatAsChild },
      { vapor: false },
    )
    const clicks: string[] = []
    await renderParity(
      {
        App: `<template>
          <components.Trigger :open="data.open" class="t" @click="data.onClick" v-slot="p">
            <button class="b">{{ p.open }}:{{ Object.keys(p).join() }}</button>
          </components.Trigger>
        </template>`,
      },
      () => ref({ open: false, onClick: () => {} }),
      async (data, root, mode) => {
        data.value.onClick = () => clicks.push(mode)
        const btn = root.querySelector('button')!
        expect(btn.getAttribute('data-state')).toBe('x')
        expect(btn.getAttribute('aria-expanded')).toBe('false')
        expect(classes(btn)).toEqual(['b', 't'])
        // the slot props stay in the slot
        expect(btn.hasAttribute('open')).toBe(false)
        data.value.open = true
        await nextTick()
        expect(btn.getAttribute('aria-expanded')).toBe('true')
        expect(btn.textContent).toBe('true:open')
        btn.click()
      },
      { Trigger },
    )
    expect(clicks).toEqual(['vdom', 'vapor'])
  })

  test('keep the slot props a consumer passes off the content root', async () => {
    // Headless UI `as="template"`: passes slot props, merges the child props
    const PropsAsChild = defineComponent({
      inheritAttrs: false,
      setup(_, { attrs, slots }) {
        return () => {
          const [child] = slots.default!({ open: true }) as VNode[]
          return cloneVNode(child, mergeProps(child.props || {}, attrs))
        }
      },
    })
    // forwards its slot from a slot function, which runs as a slot called by hand
    const Fwd = defineComponent({
      setup(_, { slots }) {
        return () =>
          h(
            PropsAsChild,
            { 'data-x': '1' },
            { default: (p: any) => slots.default!(p) },
          )
      },
    })
    await renderParity(
      {
        App: `<template>
          <components.PropsAsChild data-x="1" v-slot="p"><i>{{ p.open }}</i></components.PropsAsChild>
          <components.Fwd v-slot="p"><b>{{ p.open }}</b></components.Fwd>
        </template>`,
      },
      () => ref({}),
      (_, root) => {
        for (const el of root.querySelectorAll('i, b')) {
          expect(el.getAttribute('data-x')).toBe('1')
          expect(el.hasAttribute('open')).toBe(false)
          expect(el.textContent).toBe('true')
        }
      },
      { PropsAsChild, Fwd },
    )
  })

  test('reach the fallback of a vapor slot a vdom component forwards', async () => {
    const Wrapper = compile(
      `<script setup>
        const p = defineProps(['clicked'])
        const components = _components
      </script>
      <template>
        <components.FlatAsChild data-x="x" @click="p.clicked">
          <slot>
            <button>default</button>
          </slot>
        </components.FlatAsChild>
      </template>`,
      ref(),
      { FlatAsChild },
      { vapor: false },
    )
    const log: Record<string, any[]> = { vdom: [], vapor: [] }
    await renderParity(
      {
        App: `<template>
          <components.Wrapper :clicked="data.onClick">
            <button v-if="data.show">custom</button>
          </components.Wrapper>
        </template>`,
      },
      () => ref({ show: false, onClick: () => {} }),
      async (data, root, mode) => {
        let n = 0
        data.value.onClick = () => n++
        for (const show of [false, true, false, true]) {
          data.value.show = show
          await nextTick()
          const btn = root.querySelector('button')!
          btn.click()
          log[mode].push([btn.textContent, btn.getAttribute('data-x'), n])
        }
      },
      { Wrapper },
    )
    expect(log.vdom).toEqual([
      ['default', 'x', 1],
      ['custom', 'x', 2],
      ['default', 'x', 3],
      ['custom', 'x', 4],
    ])
    expect(log.vapor).toEqual(log.vdom)
  })

  test('follow the attrs on the single root of a forwarded fallback', async () => {
    const Btn = compile(
      `<template>
        <button class="btn">x</button>
      </template>`,
      ref(),
      {},
      { vapor: false },
    )
    const run = async (fallback: string) => {
      const Wrapper = compile(
        `<script setup>
          const p = defineProps(['attrs'])
          const components = _components
        </script>
        <template>
          <components.FlatAsChild v-bind="p.attrs">
            <slot>${fallback}</slot>
          </components.FlatAsChild>
        </template>`,
        ref(),
        { FlatAsChild, Btn },
        { vapor: false, compilerOptions: { comments: true } },
      )
      const log: Record<string, any[]> = { vdom: [], vapor: [] }
      await renderParity(
        {
          App: `<template>
            <components.Wrapper :attrs="data.attrs">
              <i v-if="data.show" />
            </components.Wrapper>
          </template>`,
        },
        () => ref({ show: false, attrs: {} as Record<string, any> }),
        async (data, root, mode) => {
          let n = 0
          for (const attrs of [
            {},
            { 'data-x': 'x', class: 'extra', onClick: () => n++ },
            { 'data-x': 'y' },
            {},
          ]) {
            data.value.attrs = attrs
            await nextTick()
            const btn = root.querySelector('button')!
            btn.click()
            log[mode].push([btn.getAttribute('data-x'), classes(btn), n])
          }
        },
        { Wrapper },
      )
      return log
    }

    const el = await run(`<!-- c --><button class="own">default</button>`)
    expect(el.vdom).toEqual([
      [null, ['own'], 0],
      ['x', ['extra', 'own'], 1],
      ['y', ['own'], 1],
      [null, ['own'], 1],
    ])
    expect(el.vapor).toEqual(el.vdom)

    const comp = await run(`<components.Btn class="own" />`)
    expect(comp.vdom[1]).toEqual(['x', ['btn', 'extra', 'own'], 1])
    expect(comp.vapor).toEqual(comp.vdom)

    // coverage guard: vdom fallback is a vnode list the consumer picks from;
    // through the interop it inherits like a component root, single root or
    // nothing (as 'multi-root content takes nothing')
    const multi = await run(`<button>a</button><span>b</span>`)
    expect(multi.vdom.map(r => r[0])).toEqual([null, 'x', 'y', null])
    expect(multi.vapor.map(r => r[0])).toEqual([null, null, null, null])
  })

  test.each([
    { flattened: true, outlet: '<slot v-once label="open" />' },
    { flattened: false, outlet: '<slot v-once label="open" />' },
    {
      flattened: true,
      outlet: '<slot v-once><button>open</button></slot>',
      fallback: true,
    },
    {
      flattened: true,
      outlet:
        '<template v-if="true"><slot v-once label="open" /><i /></template>',
    },
    {
      flattened: true,
      outlet:
        '<template v-if="true" v-once><slot label="open" /><i /></template>',
    },
  ])(
    'switch a cached $outlet from an element to asChild (flattened: $flattened)',
    async ({ flattened, outlet, fallback }) => {
      const Child = flattened ? FlatAsChild : AsChild
      const Primitive = defineComponent({
        props: { asChild: Boolean },
        inheritAttrs: false,
        setup(props, { attrs, slots }) {
          return () =>
            props.asChild ? h(Child, attrs, slots) : h('div', attrs, slots)
        },
      })
      const Wrapper = compile(
        `${vdomScript}
        <template><components.Primitive>${outlet}</components.Primitive></template>`,
        ref(),
        { Primitive },
        { vapor: false },
      )
      await renderParity(
        {
          App: `<template>
            <components.Wrapper
              :as-child="data.asChild" id="trigger"
              @click="data.onClick" v-slot="{ label }"
            >
              <button v-if="!data.empty">{{ label }}</button>
            </components.Wrapper>
          </template>`,
        },
        () => ref({ asChild: false, onClick: vi.fn(), empty: fallback }),
        async (data, root) => {
          expect(root.querySelector('#trigger > button')).not.toBeNull()
          data.value.asChild = true
          await nextTick()
          const button = root.querySelector('button')!
          button.click()
          expect(button.textContent).toBe('open')
          expect(button.hasAttribute('label')).toBe(false)
          expect(button.id).toBe(flattened ? 'trigger' : '')
          expect(data.value.onClick).toHaveBeenCalledTimes(flattened ? 1 : 0)

          data.value.asChild = false
          await nextTick()
          expect(root.querySelector('#trigger > button')!.outerHTML).toBe(
            '<button>open</button>',
          )
        },
        { Wrapper },
      )
    },
  )

  test.each([
    ['<slot />', '<button>open</button>'],
    ['<slot v-once />', '<components.Btn />'],
  ])(
    'switch %s to flattened content in the same element',
    async (outlet, content) => {
      const Consumer = defineComponent({
        props: { active: Boolean },
        inheritAttrs: false,
        setup(props, { attrs, slots }) {
          return () => {
            if (!props.active) return h('div', null, slots)
            const child = flatten(slots.default!())[0]
            return h('div', null, [cloneVNode(child, attrs)])
          }
        },
      })
      const Wrapper = compile(
        `${vdomScript}
        <template><components.Consumer>${outlet}</components.Consumer></template>`,
        ref(),
        { Consumer },
        { vapor: false },
      )
      await renderParity(
        {
          Btn: '<template><button>open</button></template>',
          App: `<template>
            <components.Wrapper :active="data.active" id="trigger" @click="data.click">
              ${content}
            </components.Wrapper>
          </template>`,
        },
        () => ref({ active: false, click: vi.fn() }),
        async (data, root) => {
          const host = root.querySelector('div')!
          for (const active of [true, false, true]) {
            data.value.active = active
            await nextTick()
            expect(root.querySelector('div')).toBe(host)
            const button = host.querySelector('button')!
            button.click()
            expect(button.id).toBe(active ? 'trigger' : '')
            expect(data.value.click).toHaveBeenCalledTimes(active ? 1 : 0)
            data.value.click.mockClear()
          }
        },
        { Wrapper },
      )
    },
  )

  test('keep them off the content of a forwarded slot cloned unflattened', async () => {
    // ant-design-vue `Dropdown` trigger: clones `slots.default()[0]`, which a
    // forwarding component hands out as its slot fragment
    const FirstAsChild = defineComponent({
      setup(_, { slots }) {
        return () =>
          cloneVNode(slots.default!()[0], { id: 'trigger', class: 'extra' })
      },
    })
    const Trigger = compile(
      `<script setup>const components = _components</script>
      <template>
        <components.FirstAsChild><slot /></components.FirstAsChild>
      </template>`,
      ref(),
      { FirstAsChild },
      { vapor: false },
    )
    await renderParity(
      {
        App: `<template>
          <components.Trigger>
            <button id="own" class="b">{{ data.n }}</button>
          </components.Trigger>
        </template>`,
      },
      () => ref({ n: 0 }),
      async (data, root) => {
        const btn = root.querySelector('button')!
        expect(btn.id).toBe('own')
        expect(classes(btn)).toEqual(['b'])
        data.value.n++
        await nextTick()
        expect(btn.textContent).toBe('1')
        expect(btn.id).toBe('own')
        expect(classes(btn)).toEqual(['b'])
      },
      { Trigger },
    )
  })

  test('keep the key of a forwarded slot on its fragment', async () => {
    const Div = defineComponent({
      setup(_, { slots }) {
        return () => h('div', slots.default!())
      },
    })
    const List = compile(
      `<script setup>const p = defineProps(['names']); const components = _components</script>
      <template>
        <components.Div><slot v-for="n in p.names" :key="n" :name="n" /></components.Div>
      </template>`,
      ref(),
      { Div },
      { vapor: false },
    )
    await renderParity(
      {
        App: `<template>
          <components.List :names="data.names">
            <template #x><input id="x" /></template>
            <template #y><input id="y" /></template>
          </components.List>
        </template>`,
      },
      () => ref({ names: ['x', 'y'] }),
      async (data, root) => {
        const x = root.querySelector('#x')
        data.value.names = ['y', 'x']
        await nextTick()
        expect(stripAnchors(root.innerHTML)).toBe(
          '<div><input id="y"><input id="x"></div>',
        )
        expect(root.querySelector('#x')).toBe(x)
      },
      { List },
    )
  })

  test('inherit the attrs of a vdom component rooted in the content', async () => {
    // TDesign `Popup` trigger: the first slot vnode as its own root
    const First = defineComponent({
      setup(_, { slots }) {
        return () => slots.default!()[0]
      },
    })
    const log: Record<string, any[]> = { vdom: [], vapor: [] }
    await renderParity(
      {
        App: `<template>
          <components.First v-bind="data.attrs">
            <button class="own">x</button>
          </components.First>
        </template>`,
      },
      () => ref({ attrs: {} as Record<string, any> }),
      async (data, root, mode) => {
        let n = 0
        for (const attrs of [
          {},
          { 'data-x': 'x', class: 'extra', onClick: () => n++ },
          { 'data-x': 'y' },
        ]) {
          data.value.attrs = attrs
          await nextTick()
          const btn = root.querySelector('button')!
          btn.click()
          log[mode].push([btn.getAttribute('data-x'), classes(btn), n])
        }
      },
      { First },
    )
    expect(log.vdom).toEqual([
      [null, ['own'], 0],
      ['x', ['extra', 'own'], 1],
      ['y', ['own'], 1],
    ])
    expect(log.vapor).toEqual(log.vdom)
  })

  test('inherit them through a forwarded slot once flattened', async () => {
    const FlatFirst = defineComponent({
      setup(_, { slots }) {
        return () => flatten(slots.default!())[0]
      },
    })
    const First = defineComponent({
      setup(_, { slots }) {
        return () => slots.default!()[0]
      },
    })
    const Mid = compile(
      `<script setup>const components = _components</script>
      <template>
        <components.FlatFirst data-x="x" class="extra"><slot /></components.FlatFirst>
        <components.First data-x="x" class="extra"><slot /></components.First>
      </template>`,
      ref(),
      { FlatFirst, First },
      { vapor: false },
    )
    await renderParity(
      {
        App: `<template>
          <components.Mid><button class="own">x</button></components.Mid>
        </template>`,
      },
      () => ref(),
      (_, root) => {
        const [flat, plain] = root.querySelectorAll('button')
        expect(flat.getAttribute('data-x')).toBe('x')
        expect(classes(flat)).toEqual(['extra', 'own'])
        // unflattened, the forwarded slot is a fragment root, as in vdom
        expect(plain.hasAttribute('data-x')).toBe(false)
        expect(classes(plain)).toEqual(['own'])
      },
      { Mid },
    )
    expect(
      'Extraneous non-props attributes (data-x, class)',
    ).toHaveBeenWarnedTimes(2)
  })

  test.each([
    ['binding', ':id="data.own.id"'],
    ['v-bind object', 'v-bind="data.own"'],
  ])('a dropped attr restores the latest value of a %s', async (_, binding) => {
    await renderParity(
      {
        App: `<template>
          <components.AsChild v-bind="data.attrs">
            <button ${binding} />
          </components.AsChild>
        </template>`,
      },
      () => ref<any>({ own: { id: 'a' }, attrs: { id: 'b', title: 'b' } }),
      async (data, root) => {
        const btn = root.querySelector('button')!
        data.value.own = { id: 'c' }
        await nextTick()
        data.value.attrs = { title: 'b' }
        await nextTick()
        expect(btn.id).toBe('c')
        expect(btn.title).toBe('b')
      },
      { AsChild },
    )
  })

  test('an unrelated update of the root leaves the attr that covers its binding', async () => {
    await renderParity(
      {
        App: `<template>
          <components.AsChild v-bind="data.attrs">
            <button :id="data.own" :data-n="data.n" />
          </components.AsChild>
        </template>`,
      },
      () => ref<any>({ own: 'a', n: 0, attrs: { id: 'b' } }),
      async (data, root, mode) => {
        const btn = root.querySelector('button')!
        const { id } = btn
        data.value.n++
        await nextTick()
        expect(btn.getAttribute('data-n')).toBe('1')
        expect(btn.id).toBe(id)
        mode === 'vapor' && expect(id).toBe('b')
      },
      { AsChild },
    )
  })
})

describe('vdom content in a vapor outlet, sequenced by the outlet', () => {
  const vdomScript = `<script setup>const data = _data; const components = _components</script>`

  test('the vdom root element follows an enclosing outlet switching back to content', async () => {
    const data = ref({ show: true, c: false })
    const Outer = compile(
      `<template><slot><span>outer</span></slot></template>`,
      data,
    )
    const Mid = compile(
      `<template><components.Outer><slot /></components.Outer></template>`,
      data,
      { Outer },
    )
    const App = compile(
      `${vdomScript}
      <template>
        <div>
          <components.Mid v-if="data.show">
            <b v-if="data.c">content</b>
          </components.Mid>
        </div>
      </template>`,
      data,
      { Mid },
      { vapor: false },
    )
    const root = document.createElement('div')
    const app = createApp(App).use(vaporInteropPlugin)
    app.mount(root)
    expect(root.textContent).toBe('outer')

    data.value.c = true
    await nextTick()
    expect(root.textContent).toBe('content')

    data.value.show = false
    await nextTick()
    expect(root.innerHTML).toBe('<div><!--v-if--></div>')
    app.unmount()
  })

  // forwarded v-once content resolves after creation too: it reports its
  // validity like any forwarded root
  test('a forwarded v-once outlet with empty vdom content shows the enclosing fallback', () => {
    const data = ref({ c: false })
    const Outer = compile(
      `<template><div><slot><span>fallback</span></slot></div></template>`,
      data,
    )
    const Parent = compile(
      `<template><components.Outer><slot v-once /></components.Outer></template>`,
      data,
      { Outer },
    )
    const App = compile(
      `${vdomScript}
      <template>
        <components.Parent>
          <b v-if="data.c">content</b>
        </components.Parent>
      </template>`,
      data,
      { Parent },
      { vapor: false },
    )
    const root = document.createElement('div')
    const app = createApp(App).use(vaporInteropPlugin)
    app.mount(root)
    expect(root.textContent).toBe('fallback')
    app.unmount()
  })

  // vapor vs vdom outlet: the hook order and the visible classes after every
  // step, content off / leave done / on / leave done unless given. `vdomOnly`
  // names the components the vapor run keeps vdom, the App unless given.
  const interopTransitionLog = async (
    srcs: Record<string, string>,
    {
      init = {},
      steps = ['off', 'done', 'on', 'done'],
      vdomOnly = ['App'],
      selector = 'div, span',
    }: {
      init?: Record<string, any>
      // `done` releases the latest leave, `done:<class>` that element's
      steps?: string[]
      vdomOnly?: string[]
      selector?: string
    } = {},
  ) => {
    const run = async (vapor: boolean) => {
      const data: any = ref({
        show: true,
        ...init,
        log: [] as string[],
        dones: {} as Record<string, () => void>,
        onEnter: (el: Element) => data.value.log.push('enter:' + el.className),
        onLeave: (el: Element, done: () => void) => {
          data.value.log.push('leave:' + el.className)
          data.value.done = done
          data.value.dones[el.className] = done
        },
        onEnterAsync: (el: Element, done: () => void) => {
          data.value.enterDone = done
        },
      })
      const isVapor = (name: string) => vapor && !vdomOnly.includes(name)
      const components: Record<string, any> = {}
      for (const name in srcs) {
        if (name !== 'App') {
          // a script-less SFC compiles as vapor whatever the option says
          components[name] = compile(
            (isVapor(name) ? '' : vdomScript) + srcs[name],
            data,
            components,
            { vapor: isVapor(name) },
          )
        }
      }
      const App = compile(
        (isVapor('App') ? '' : vdomScript) + srcs.App,
        data,
        components,
        { vapor: isVapor('App') },
      )
      const root = document.createElement('div')
      const app = (isVapor('App') ? createVaporApp(App) : createApp(App)).use(
        vaporInteropPlugin,
      )
      app.mount(root)
      const log: string[] = data.value.log
      for (const step of steps) {
        if (step === 'done') {
          data.value.done && data.value.done()
          data.value.done = undefined
        } else if (step.startsWith('done:')) {
          const done = data.value.dones[step.slice(5)]
          done && done()
          delete data.value.dones[step.slice(5)]
        } else if (step === 'enterDone') {
          data.value.enterDone && data.value.enterDone()
          data.value.enterDone = undefined
        } else if (step === 'off' || step === 'on') {
          data.value.show = step === 'on'
        } else {
          const [key, value] = step.split('=')
          data.value[key] =
            value === 'true' || value === 'false'
              ? value === 'true'
              : value === 'null'
                ? null
                : value
        }
        await nextTick()
        log.push(
          step +
            ' ' +
            Array.from(root.querySelectorAll(selector))
              .map(el => el.className)
              .join(','),
        )
      }
      app.unmount()
      log.push('unmount ' + root.innerHTML)
      return log
    }
    expect(await run(true)).toEqual(await run(false))
  }
  const interopTransitionOutlet = (
    mode: string,
    fallback: string,
    asyncEnter = false,
  ) => `
    <template>
      <Transition mode="${mode}" :css="false" @before-enter="data.onEnter" @leave="data.onLeave"${
        asyncEnter ? ' @enter="data.onEnterAsync"' : ''
      }>
        <slot>${fallback}</slot>
      </Transition>
    </template>`
  const contentApp = (outlet: string) => `
    <template>
      <components.${outlet}>
        <span v-if="data.show" class="content">c</span>
      </components.${outlet}>
    </template>`

  test.each(['default', 'out-in', 'in-out'])(
    '%s between forwarded vdom content and the enclosing fallback, like vdom',
    mode =>
      interopTransitionLog({
        Outer: interopTransitionOutlet(mode, '<div class="fallback">fb</div>'),
        Parent: `<template><components.Outer><slot /></components.Outer></template>`,
        App: contentApp('Parent'),
      }),
  )

  // forwarded through a fallback-free outlet: the host reports to that
  // outlet's boundary, the fallback is further up
  test.each(['default', 'out-in', 'in-out'])(
    '%s between vdom content forwarded twice and the enclosing fallback, like vdom',
    mode =>
      interopTransitionLog({
        Outer: interopTransitionOutlet(mode, '<div class="fallback">fb</div>'),
        Mid: `<template><components.Outer><slot /></components.Outer></template>`,
        Parent: `<template><components.Mid><slot /></components.Mid></template>`,
        App: contentApp('Parent'),
      }),
  )

  // A fallback rendering no element at the swap is no transition child: the
  // content leaves on its own, and the element the fallback renders
  // meanwhile enters at once, as it does after vdom's comment child.
  describe('out-in: a fallback growing an element while the content leaves', () => {
    const fallback = '<div v-if="data.ready" class="fallback">fb</div>'
    const forwardingParent = `<template><components.Outer><slot /></components.Outer></template>`
    const shapes = Object.entries<Record<string, string>>({
      local: {
        Outer: interopTransitionOutlet('out-in', fallback),
        App: contentApp('Outer'),
      },
      forwarded: {
        Outer: interopTransitionOutlet('out-in', fallback),
        Parent: forwardingParent,
        App: contentApp('Parent'),
      },
    })
    describe.each(shapes)('%s', (_, srcs) => {
      const scripts: [string, string[]][] = [
        [
          'growing it after the swap',
          ['off', 'ready=true', 'done', 'on', 'done'],
        ],
        [
          'with the element at the swap',
          ['ready=true', 'off', 'done', 'on', 'done'],
        ],
        [
          'the content back meanwhile',
          ['off', 'ready=true', 'on', 'done', 'done'],
        ],
      ]
      test.each(scripts)('%s', (_, steps) =>
        interopTransitionLog(srcs, { init: { ready: false }, steps }),
      )
    })

    // forwarded vdom content toggled off, on and off again while its leave
    // runs: the swaps suspended on that leave resume when it ends
    test('forwarded, toggled off and on and off during the leave', () =>
      interopTransitionLog(
        {
          Outer: interopTransitionOutlet(
            'out-in',
            '<div class="fallback">fb</div>',
          ),
          Parent: forwardingParent,
          App: contentApp('Parent'),
        },
        { steps: ['off', 'on', 'off', 'done', 'done', 'on', 'done', 'done'] },
      ))

    // a vapor slot in a vdom outlet: the Transition around the outlet
    // sequences the fallback, its own child, on its own state
    test('a vapor slot whose vdom outlet fallback empties while the content leaves', () =>
      interopTransitionLog(
        {
          Child: interopTransitionOutlet(
            'out-in',
            '<div v-if="data.fb" class="fallback">fb</div>',
          ),
          App: contentApp('Child'),
        },
        {
          init: { fb: true },
          steps: ['off', 'fb=false', 'done', 'on', 'done', 'done'],
          vdomOnly: ['Child'],
        },
      ))

    // a vapor slot in a vdom outlet: the fallback waiting on the content's
    // leave is a vdom fragment never mounted, discarded as such
    test('a vapor slot whose content returns while the vdom outlet fallback waits', () =>
      interopTransitionLog(
        {
          Child: interopTransitionOutlet(
            'out-in',
            '<p class="fallback">fb</p>',
          ),
          App: contentApp('Child'),
        },
        { steps: ['off', 'on', 'done', 'done'], vdomOnly: ['Child'] },
      ))

    // a vapor forwarding outlet given empty vdom content: the root that
    // leaves is its own fallback's, exposed by the interop host itself
    test('the fallback root of a forwarding outlet with empty vdom content leaving', () =>
      interopTransitionLog(
        {
          Outer: interopTransitionOutlet(
            'out-in',
            '<div class="fallback">fb</div>',
          ),
          Mid: `
            <template>
              <components.Outer>
                <slot><i v-if="data.local" class="local">local</i></slot>
              </components.Outer>
            </template>`,
          App: `
            <template>
              <components.Mid>
                <template #default></template>
              </components.Mid>
            </template>`,
        },
        {
          init: { local: true },
          steps: ['local=false', 'done', 'local=true', 'done'],
        },
      ))

    // a root that left to nothing and was rendered past: the leave of the
    // root after it is the one the fallback and a suspended swap wait on,
    // whichever of the two ends first
    const dynamicContentApp = `
      <template>
        <components.Outer>
          <component :is="data.tag" :class="data.tag" />
        </components.Outer>
      </template>`
    test('the fallback waits on the latest leave, not one the content rendered past', () =>
      interopTransitionLog(
        {
          Outer: interopTransitionOutlet(
            'out-in',
            '<i v-if="data.ready" class="fallback">fb</i>',
          ),
          App: dynamicContentApp,
        },
        {
          init: { tag: 'div', ready: false },
          steps: [
            'tag=null',
            'tag=p',
            'ready=true',
            'tag=null',
            'done:div',
            'done:p',
          ],
          selector: 'div, p, i',
        },
      ))

    test('a swap suspended on its own leave resumes after it, not after one the content rendered past', () =>
      interopTransitionLog(
        {
          Outer: interopTransitionOutlet(
            'out-in',
            '<i v-if="data.ready" class="fallback">fb</i>',
          ),
          App: dynamicContentApp,
        },
        {
          init: { tag: 'div', ready: false },
          steps: ['tag=null', 'tag=p', 'tag=span', 'done:div', 'done:p'],
          selector: 'div, p, span',
        },
      ))
  })

  // a vapor slot in a vdom outlet: the static fallback returns while its
  // previous copy is still leaving
  test.each(['default', 'out-in', 'in-out'])(
    '%s: a vapor slot in a vdom outlet emptied while the fallback leaves',
    mode =>
      interopTransitionLog(
        {
          Child: interopTransitionOutlet(
            mode,
            '<div class="fallback">fb</div>',
          ),
          App: contentApp('Child'),
        },
        {
          init: { show: false },
          steps: ['on', 'off', 'on', 'off', 'done:content', 'done:fallback'],
          vdomOnly: ['Child'],
        },
      ),
  )

  // the order vdom runs the hooks, animatable or not
  test.each(['default', 'out-in', 'in-out'])(
    '%s between vdom content and the local fallback, like vdom',
    mode =>
      interopTransitionLog({
        Outer: interopTransitionOutlet(mode, '<div class="fallback">fb</div>'),
        App: contentApp('Outer'),
      }),
  )

  // a vdom component forwarding a vapor-provided slot conditionally: the
  // vapor slot vnode it takes away is still valid, and leaves to the fallback
  test.each(['default', 'out-in', 'in-out'])(
    '%s between a vapor slot a vdom component stops forwarding and the fallback, like vdom',
    mode =>
      interopTransitionLog(
        {
          Outer: interopTransitionOutlet(
            mode,
            '<div class="fallback">fb</div>',
          ),
          Mid: `
            <template>
              <components.Outer><slot v-if="data.show" /></components.Outer>
            </template>`,
          App: `
            <template>
              <components.Mid><span class="content">c</span></components.Mid>
            </template>`,
        },
        { vdomOnly: ['Mid'] },
      ),
  )

  // a fallback component entering takes the leave over: its root's enter
  // being done runs it, as under vdom's delayLeave
  test.each(['vapor', 'vdom'])(
    'in-out: vdom content leaves once a %s fallback component entered',
    kind =>
      interopTransitionLog(
        {
          Fb: `<template><div class="fallback">fb</div></template>`,
          Outer: interopTransitionOutlet('in-out', '<components.Fb />', true),
          App: contentApp('Outer'),
        },
        {
          steps: ['off', 'enterDone', 'done', 'on', 'enterDone', 'done'],
          vdomOnly: kind === 'vdom' ? ['App', 'Fb'] : ['App'],
        },
      ),
  )

  // however long its root stays empty: the root entering later runs it
  test.each(['vapor', 'vdom'])(
    'in-out: vdom content leaves once a %s fallback component rendered its root',
    kind =>
      interopTransitionLog(
        {
          Fb: `
            <template>
              <div v-if="data.fbReady" class="fallback">fb</div>
            </template>`,
          Outer: interopTransitionOutlet('in-out', '<components.Fb />'),
          App: contentApp('Outer'),
        },
        {
          init: { fbReady: false },
          steps: ['off', 'fbReady=true', 'done'],
          vdomOnly: kind === 'vdom' ? ['App', 'Fb'] : ['App'],
        },
      ),
  )

  // hooks a vdom Transition relays through a vapor component: the fallback
  // and the content are different children to it, as a vdom root switching
  // elements is; its same-child early removal must not take the fallback
  test('a vdom Transition over a forwarding vapor component keeps the fallback leaving while vdom content enters', async () => {
    await interopTransitionLog(
      {
        Outer: `<template><slot><div class="fallback">fb</div></slot></template>`,
        Mid: `<template><components.Outer><slot /></components.Outer></template>`,
        App: `
          <template>
            <Transition :css="false" @before-enter="data.onEnter" @leave="data.onLeave">
              <components.Mid><span v-if="data.show" class="content">c</span></components.Mid>
            </Transition>
          </template>`,
      },
      { init: { show: false }, steps: ['on', 'done', 'off', 'done'] },
    )
    // vdom's complaint about the outlet root; it animates the branch anyway
    expect(
      'renders non-element root node that cannot be animated',
    ).toHaveBeenWarned()
  })

  // content a vdom component forwards from a vapor slot, held back by the
  // enclosing outlet: placing it inserts the roots the vapor slot kept out of
  // the DOM, which a vdom move would leave there
  test.each(['default', 'out-in', 'in-out'])(
    '%s: a vapor slot forwarded through a vdom component is placed with its roots once the fallback is out of the way',
    mode =>
      interopTransitionLog(
        {
          Outer: interopTransitionOutlet(
            mode,
            '<div class="fallback">fb</div>',
          ),
          Mid: `<template><components.Outer><slot /></components.Outer></template>`,
          Pass: `<template><components.Mid><slot /></components.Mid></template>`,
          App: `
            <template>
              <components.Pass>
                <span v-if="data.show" class="content">c</span>
              </components.Pass>
            </template>`,
        },
        {
          init: { show: false },
          steps: ['on', 'done', 'off', 'done', 'on', 'done'],
          vdomOnly: ['Pass'],
        },
      ),
  )

  // A vdom component mounted from vapor is a component to the enclosing
  // outlet: the vapor slots its own outlets render do not report to it.
  test('vapor slots rendered inside a vdom component stay out of the enclosing vapor outlet', async () => {
    const N = 5
    const data = ref({
      show: true,
      cell: true,
      rows: Array.from({ length: N }, (_, i) => i),
    })
    const Outer = compile(`<template><slot>fb</slot></template>`, data)
    const VdomTable = compile(
      `${vdomScript}
      <template>
        <div>
          <p v-for="i in data.rows" :key="i"><slot name="cell" :i="i" /></p>
        </div>
      </template>`,
      data,
      {},
      { vapor: false },
    )
    const App = compile(
      `<template>
        <components.Outer>
          <div v-if="data.show">
            <components.VdomTable>
              <template #cell="{ i }"><b v-if="data.cell">{{ i }}</b></template>
            </components.VdomTable>
          </div>
        </components.Outer>
      </template>`,
      data,
      { Outer, VdomTable },
    )
    const root = document.createElement('div')
    const app = createVaporApp(App).use(vaporInteropPlugin)
    app.mount(root)
    expect(root.querySelectorAll('b').length).toBe(N)
    const outlet = (app as any)._instance.block.block as any
    const recheck = vi.spyOn(outlet, 'isContentValid')

    data.value.cell = false
    await nextTick()
    expect(root.querySelectorAll('b').length).toBe(0)
    expect(recheck).not.toHaveBeenCalled()
    data.value.show = false
    await nextTick()
    expect(root.textContent).toBe('fb')
    data.value.show = true
    await nextTick()
    expect(root.querySelectorAll('p').length).toBe(N)
    app.unmount()
  })

  // The fallback is taken away before the content mounts, as vdom unmounts
  // the old child first: the content lands after the leaving element.
  test.each(['default', 'in-out'])(
    '%s: vdom content returning to a fallback shown since mount enters after it, like vdom',
    mode =>
      interopTransitionLog(
        {
          Outer: interopTransitionOutlet(
            mode,
            '<div class="fallback">fb</div>',
          ),
          App: contentApp('Outer'),
        },
        { init: { show: false }, steps: ['on', 'done'] },
      ),
  )

  // the forwarding outlet itself is conditional: the content goes with the
  // branch, which leaves with the hooks the enclosing Transition resolved
  // for it, so the out-in swap completes and the next one runs
  test('out-in: a conditional forwarding outlet turned off and on keeps sequencing', () =>
    interopTransitionLog(
      {
        Outer: interopTransitionOutlet(
          'out-in',
          '<div class="fallback">fb</div>',
        ),
        Parent: `
          <template>
            <components.Outer><slot v-if="data.show" /></components.Outer>
          </template>`,
        App: `
          <template>
            <components.Parent><span class="content">c</span></components.Parent>
          </template>`,
      },
      {
        init: { show: false },
        steps: ['on', 'done', 'off', 'done', 'on', 'done', 'off', 'done'],
      },
    ))

  // a branch switched while the vdom content leaves waits for that leave
  test.each([
    ['nothing', '<slot v-if="data.show" />', ['tag=p', 'off']],
    [
      'a sibling branch',
      '<slot v-if="data.show" /><div v-else class="loading" />',
      ['tag=p', 'off'],
    ],
    [
      'a sibling branch, the content leaving to a fallback',
      '<slot v-if="data.show"><p class="fallback" /></slot><div v-else class="loading" />',
      ['tag=null', 'off'],
    ],
    [
      'a sibling branch, unmounted meanwhile',
      '<slot v-if="data.show" /><div v-else class="loading" />',
      ['tag=p', 'off', 'alive=false'],
    ],
  ])('out-in: a conditional outlet switched to %s', (_, outlet, steps) =>
    interopTransitionLog(
      {
        Outer: `
          <template>
            <Transition mode="out-in" :css="false" @before-enter="data.onEnter" @leave="data.onLeave">
              ${outlet}
            </Transition>
          </template>`,
        App: `
          <template>
            <section v-if="data.alive">
              <components.Outer>
                <component :is="data.tag" v-if="data.tag" :class="data.tag" />
              </components.Outer>
            </section>
          </template>`,
      },
      {
        init: { tag: 'div', alive: true },
        steps: [...steps, 'done', 'on', 'done'],
        selector: 'div, p',
      },
    ),
  )
})

describe('vapor slot rows inside a vdom keyed list', () => {
  const script = `<script setup>const data = _data; const components = _components</script>`
  // vdom Row / List, vapor App providing the slot; the vdom reference runs
  // the same sources all-vdom. Returns the vdom frames.
  async function frames(
    steps: ((d: any) => void)[],
    items = () => [1, 2, 3].map(id => ({ id, show: true })),
    fallback = `<i>f{{ props.it.id }}</i>`,
  ): Promise<string[]> {
    const srcs = {
      Row: `
        <script setup>
        const data = _data
        const components = _components
        const props = defineProps(['it'])
        </script>
        <template><slot>${fallback}</slot></template>`,
      List: `${script}
        <template>
          <div>
            <components.Row v-for="it in data.items" :key="it.id" :it="it">
              <slot :it="it" />
            </components.Row>
          </div>
        </template>`,
      App: `${script}
        <template>
          <components.List #default="{ it }">
            <b v-if="it.show">c{{ it.id }}</b>
          </components.List>
        </template>`,
    }
    const run = async (vapor: boolean) => {
      const data: any = ref({ items: items() })
      const components: Record<string, any> = {}
      for (const [name, src] of Object.entries(srcs)) {
        components[name] = compile(src, data, components, {
          vapor: vapor && name === 'App',
        })
      }
      const root = document.createElement('div')
      const app = (vapor ? createVaporApp : createApp)(components.App).use(
        vaporInteropPlugin,
      )
      const out: string[] = []
      app.mount(root)
      for (const step of steps) {
        step(data.value)
        await nextTick()
        out.push(stripAnchors(root.innerHTML))
      }
      app.unmount()
      return out
    }
    const vdom = await run(false)
    expect(await run(true)).toEqual(vdom)
    return vdom
  }

  test('fallbacks keep their row positions across keyed moves', () =>
    frames([
      d => d.items.reverse(),
      d => d.items.forEach((i: any) => (i.show = false)),
      d => d.items.forEach((i: any) => (i.show = true)),
      d => d.items.reverse(),
      d => d.items.forEach((i: any) => (i.show = false)),
    ]))

  test('a fallback shown after the row that was moved next to it is removed', () =>
    frames([
      d => d.items.reverse(),
      d => d.items.splice(1, 1),
      d => d.items.forEach((i: any) => (i.show = false)),
    ]))

  test('an existing fallback keeps its own anchor after a keyed move', async () => {
    const vdom = await frames(
      [
        d => d.items.reverse(),
        d => d.items.forEach((i: any) => (i.fb = true)),
        d => d.items.splice(0, 1),
      ],
      () => [1, 2].map(id => ({ id, show: false, fb: false })),
      `<i v-if="props.it.fb">f{{ props.it.id }}</i>`,
    )
    expect(vdom[2]).toBe('<div><i>f1</i></div>')
  })
})

describe('slot fallback owned by the providing outlet', () => {
  const vdomScript = `<script setup>const data = _data; const components = _components</script>`

  test('a vdom outlet fallback rendered by a vapor slot follows KeepAlive moves', async () => {
    const data = ref({ show: true, c: false, x: true })
    const Comp = compile(
      `${vdomScript}
      <template><slot><span v-if="data.x">fb</span></slot></template>`,
      data,
      {},
      { vapor: false },
    )
    const W = compile(
      `<template><components.Comp><slot /></components.Comp></template>`,
      data,
      { Comp },
    )
    const App = compile(
      `<template>
        <KeepAlive>
          <components.W v-if="data.show">
            <b v-if="data.c">content</b>
          </components.W>
        </KeepAlive>
      </template>`,
      data,
      { W },
    )
    const root = document.createElement('div')
    const app = createVaporApp(App).use(vaporInteropPlugin)
    app.mount(root)
    expect(root.textContent).toBe('fb')

    data.value.x = false
    await nextTick()
    expect(root.textContent).toBe('')

    data.value.show = false
    await nextTick()
    data.value.x = true
    await nextTick()
    expect(root.textContent).toBe('')

    data.value.show = true
    await nextTick()
    expect(root.textContent).toBe('fb')
    app.unmount()
  })

  test('a vdom outlet fallback rendered by a vapor slot follows Teleport target switches', async () => {
    const a = document.createElement('div')
    const b = document.createElement('div')
    const data = ref({ to: a as Element, c: false, x: true })
    const Comp = compile(
      `${vdomScript}
      <template><slot><span v-if="data.x">fb</span></slot></template>`,
      data,
      {},
      { vapor: false },
    )
    const W = compile(
      `<template><components.Comp><slot /></components.Comp></template>`,
      data,
      { Comp },
    )
    const App = compile(
      `<template>
        <Teleport :to="data.to">
          <components.W><b v-if="data.c">content</b></components.W>
        </Teleport>
      </template>`,
      data,
      { W },
    )
    const root = document.createElement('div')
    const app = createVaporApp(App).use(vaporInteropPlugin)
    app.mount(root)
    expect(a.textContent).toBe('fb')

    data.value.x = false
    await nextTick()
    data.value.to = b
    await nextTick()
    data.value.x = true
    await nextTick()
    expect(a.textContent).toBe('')
    expect(b.textContent).toBe('fb')
    app.unmount()
  })

  test('a vdom outlet fallback behind a forwarded vapor slot mounts and toggles', async () => {
    const data = ref({ inner: false, fb: false })
    const VaporChild = compile(
      `<template><slot>child fb</slot></template>`,
      data,
    )
    const VdomParent = compile(
      `${vdomScript}
      <template>
        <components.VaporChild>
          <slot><template v-if="data.fb">vdom fb</template></slot>
        </components.VaporChild>
      </template>`,
      data,
      { VaporChild },
      { vapor: false },
    )
    const App = compile(
      `<template>
        <components.VdomParent>
          <span v-if="data.inner">inner</span>
        </components.VdomParent>
      </template>`,
      data,
      { VdomParent },
    )
    const root = document.createElement('div')
    const app = createVaporApp(App).use(vaporInteropPlugin)
    app.mount(root)
    expect(root.textContent).toBe('child fb')

    data.value.fb = true
    await nextTick()
    expect(root.textContent).toBe('vdom fb')

    data.value.fb = false
    await nextTick()
    expect(root.textContent).toBe('child fb')

    data.value.fb = true
    await nextTick()
    expect(root.textContent).toBe('vdom fb')

    data.value.inner = true
    await nextTick()
    expect(root.textContent).toBe('inner')

    data.value.inner = false
    await nextTick()
    expect(root.textContent).toBe('vdom fb')
    app.unmount()
  })
})

describe('updates of a component whose root is a pending async setup child', () => {
  // vdom holds back the update of each component whose root resolves to an
  // async setup child still pending, until that child resolves
  const branches = `
    <components.AsyncItem v-if="data.show" />
    <div v-else class="fallback">fb</div>`
  const transition = (mode: string) => `
    <Transition
      ${mode ? `mode="${mode}"` : ''}
      :css="false"
      @before-enter="data.enter"
      @leave="data.leave"
    >
      ${branches}
    </Transition>`
  const dynamic = `
    <component
      :is="data.show ? components.AsyncItem : components.Fallback"
    />`
  const hosts: Record<string, string> = {
    'a v-if root': branches,
    'a v-if root through a sync wrapper': `
      <components.Wrapper v-if="data.show" />
      <div v-else class="fallback">fb</div>`,
    'a dynamic component root': dynamic,
    'a Transition root': transition(''),
    'an in-out Transition root': transition('in-out'),
    'an out-in Transition root': transition('out-in'),
    // the component above them roots at an element
    'a Transition inside an element': `
      <div class="wrap">${transition('')}</div>`,
    'a KeepAlive inside an element': `
      <div class="wrap">
        <KeepAlive>${dynamic}</KeepAlive>
      </div>`,
  }
  const sequences: Record<string, [boolean, string[]]> = {
    'switched away while pending': [
      false,
      ['on', 'off', 'open', 'done', 'done'],
    ],
    'switched away and back while pending': [
      false,
      ['on', 'off', 'on', 'open', 'done', 'done', 'done'],
    ],
    'switched away while the next one is pending': [
      true,
      ['off', 'done', 'on', 'off', 'done', 'open', 'done'],
    ],
  }
  const script = `<script setup>const data = _data; const components = _components;</script>`
  const flush = async () => {
    await nextTick()
    await new Promise(r => setTimeout(r))
    await nextTick()
  }

  async function parity(host: string, show: boolean, steps: string[]) {
    const logs: Record<string, string[]> = {}
    for (const vapor of [false, true]) {
      const log: string[] = (logs[vapor ? 'vapor' : 'vdom'] = [])
      const opens: (() => void)[] = []
      const dones: (() => void)[] = []
      const openAll = () => {
        for (const open of opens.splice(0)) open()
      }
      const data = ref<any>({
        show,
        gate: () => new Promise<void>(r => opens.push(r)),
        enter: (el: Element) => log.push('enter:' + el.className),
        leave: (el: Element, done: () => void) => {
          log.push('leave:' + el.className)
          dones.push(done)
        },
      })
      const components: Record<string, any> = {}
      const define = (name: string, src: string) =>
        (components[name] = compile(src, data, components, { vapor }))
      define(
        'AsyncItem',
        `<script setup>
          const data = _data
          await data.value.gate()
        </script>
        <template>
          <div class="item">item</div>
        </template>`,
      )
      define(
        'Wrapper',
        script +
          `<template>
            <components.AsyncItem />
          </template>`,
      )
      define(
        'Fallback',
        script +
          `<template>
            <div class="fallback">fb</div>
          </template>`,
      )
      define('Host', script + `<template>${hosts[host]}</template>`)
      const App = compile(
        script +
          `<template>
            <Suspense>
              <components.Host />
            </Suspense>
          </template>`,
        data,
        components,
        { vapor: false },
      )
      const root = document.createElement('div')
      const app = createApp(App).use(vaporInteropPlugin)
      app.mount(root)
      const dom = () =>
        Array.from(root.querySelectorAll('div'))
          .map(el => el.className)
          .join(',')
      openAll()
      await flush()
      log.push('init ' + dom())
      for (const step of steps) {
        if (step === 'done') {
          const done = dones.shift()
          if (done) done()
        } else if (step === 'open') {
          openAll()
        } else {
          data.value.show = step === 'on'
        }
        await flush()
        log.push(step + ' ' + dom())
      }
      openAll()
      await flush()
      app.unmount()
    }
    expect(logs.vapor).toEqual(logs.vdom)
  }

  for (const host in hosts) {
    test.each(Object.keys(sequences))(`${host}, %s`, name =>
      parity(host, ...sequences[name]),
    )
  }

  const macrotask = () => new Promise(r => setTimeout(r))
  const divs = (root: Element) =>
    Array.from(root.querySelectorAll('div'))
      .map(el => el.className)
      .join(',')
  const gated = (name: string) =>
    `<script setup>
      const data = _data
      await data.value.gate('${name}')
    </script>
    <template>
      <p>${name}</p>
    </template>`
  // the state of one run: components compiled in its mode, and named gates
  // their async setups wait on
  function createRun(vapor: boolean, init: Record<string, any>) {
    const gates: Record<string, (() => void)[]> = {}
    const data = ref<any>({
      ...init,
      gate: (name: string) =>
        new Promise<void>(r => (gates[name] || (gates[name] = [])).push(r)),
    })
    const components: Record<string, any> = {}
    return {
      data,
      components,
      define: (name: string, src: string, v = vapor) =>
        (components[name] = compile(src, data, components, { vapor: v })),
      // every gate when no name is given
      open(name?: string) {
        for (const key in gates) {
          if (!name || key === name) for (const fn of gates[key].splice(0)) fn()
        }
      },
    }
  }

  test('a dynamic component root, switched while pending after the boundary toggled away and back', async () => {
    const logs: Record<string, string[]> = {}
    for (const vapor of [false, true]) {
      const log: string[] = (logs[vapor ? 'vapor' : 'vdom'] = [])
      const { data, components, define, open } = createRun(vapor, {
        branch: 'host',
        current: 'Fallback',
        setup: (name: string) => log.push('setup:' + name),
      })
      define(
        'Fallback',
        script +
          `<template>
            <div class="fallback">fb</div>
          </template>`,
      )
      define(
        'AsyncItem',
        `<script setup>
          const data = _data
          data.value.setup('async')
          await data.value.gate('item')
        </script>
        <template>
          <div class="item">item</div>
        </template>`,
      )
      define(
        'Sync',
        `<script setup>
          const data = _data
          data.value.setup('sync')
        </script>
        <template>
          <div class="sync">sync</div>
        </template>`,
      )
      define(
        'Host',
        script +
          `<template>
            <component :is="components[data.current]" />
          </template>`,
      )
      // stays pending, so toggling to it and back supersedes the boundary's
      // cycle without ever replacing the host
      define(
        'Other',
        `<script setup>
          const data = _data
          await data.value.gate('other')
        </script>
        <template>
          <div class="other">other</div>
        </template>`,
        false,
      )
      const App = compile(
        script +
          `<template>
            <Suspense>
              <components.Host v-if="data.branch === 'host'" />
              <components.Other v-else />
            </Suspense>
          </template>`,
        data,
        components,
        { vapor: false },
      )
      const root = document.createElement('div')
      const app = createApp(App).use(vaporInteropPlugin)
      app.mount(root)
      const step = async (name: string, fn: () => void) => {
        fn()
        await flush()
        log.push(name + ' ' + divs(root))
      }
      await step('init', () => {})
      await step('async', () => (data.value.current = 'AsyncItem'))
      await step('away', () => (data.value.branch = 'other'))
      await step('back', () => (data.value.branch = 'host'))
      await step('sync', () => (data.value.current = 'Sync'))
      await step('async again', () => (data.value.current = 'AsyncItem'))
      await step('open', () => open('item'))
      open()
      await flush()
      app.unmount()
    }
    // neither the transient Sync nor a second AsyncItem is ever set up
    expect(logs.vdom.filter(l => l.startsWith('setup:'))).toEqual([
      'setup:async',
    ])
    expect(logs.vapor).toEqual(logs.vdom)
  })

  // the host stays the active branch while the boundary is pending on another
  // root, so its held back update must not mount an async child into that cycle
  test.each([
    [
      'replaced by another pending root',
      ['Async1', 'Async2', 'route:b', 'open:Async1', 'route:c', 'open:PageC'],
    ],
    ['resolved', ['Async1', 'Async2', 'route:b', 'open:Async1', 'open:PageB']],
  ])(
    'a dynamic component root, settled while the boundary is pending on another root that is then %s',
    async (_, steps) => {
      const logs: Record<string, string[]> = {}
      for (const vapor of [false, true]) {
        const log: string[] = (logs[vapor ? 'vapor' : 'vdom'] = [])
        const { data, components, define, open } = createRun(vapor, {
          route: 'a',
          current: 'Fallback',
          setup: (name: string) => log.push('setup:' + name),
        })
        define(
          'Fallback',
          script +
            `<template>
              <div class="fallback">fb</div>
            </template>`,
        )
        for (const name of ['Async1', 'Async2']) {
          define(
            name,
            `<script setup>
              const data = _data
              data.value.setup('${name}')
              await data.value.gate('${name}')
            </script>
            <template>
              <div class="${name}">item</div>
            </template>`,
          )
        }
        define(
          'Host',
          script +
            `<template>
              <component :is="components[data.current]" />
            </template>`,
        )
        for (const name of ['PageB', 'PageC']) {
          define(
            name,
            `<script setup>
              const data = _data
              await data.value.gate('${name}')
            </script>
            <template>
              <div class="${name}">page</div>
            </template>`,
            false,
          )
        }
        const App = compile(
          script +
            `<template>
              <Suspense>
                <components.Host v-if="data.route === 'a'" />
                <components.PageB v-else-if="data.route === 'b'" />
                <components.PageC v-else />
              </Suspense>
            </template>`,
          data,
          components,
          { vapor: false },
        )
        const root = document.createElement('div')
        const app = createApp(App).use(vaporInteropPlugin)
        app.mount(root)
        await flush()
        log.push('init ' + divs(root))
        for (const step of steps) {
          if (step.startsWith('open:')) open(step.slice(5))
          else if (step.startsWith('route:')) data.value.route = step.slice(6)
          else data.value.current = step
          await flush()
          log.push(step + ' ' + divs(root))
        }
        open()
        await flush()
        app.unmount()
      }
      // the new root is revealed as soon as its own setup resolves
      expect(logs.vdom[logs.vdom.length - 1]).toMatch(/ Page[BC]$/)
      expect(logs.vapor).toEqual(logs.vdom)
    },
  )

  // with nothing held back, the host answers again once its root has rendered
  test.each(['another root', 'the same root'])(
    'a v-if root, switched away after it rendered while the boundary is pending on %s',
    async pending => {
      const result: string[] = []
      for (const vapor of [false, true]) {
        const { data, components, define, open } = createRun(vapor, {
          page: 0,
          show: false,
        })
        define('Item', gated('item'))
        define(
          'Host',
          script +
            `<template>
              <components.Item v-if="data.show" />
              <p v-else>ready</p>
            </template>`,
        )
        define('Page', gated('page'), false)
        const App = compile(
          script +
            `<template>
              <Suspense>
                <components.Page v-if="data.page" :key="data.page" />
                <components.Host v-else />
              </Suspense>
            </template>`,
          data,
          components,
          { vapor: false },
        )
        const root = document.createElement('div')
        const app = createApp(App).use(vaporInteropPlugin)
        app.mount(root)
        try {
          data.value.page = 1
          await nextTick()
          data.value.show = true
          await nextTick()
          open('item')
          await macrotask()
          expect(root.textContent).toBe('item')
          if (pending === 'another root') {
            data.value.page = 2
            await nextTick()
          }
          data.value.show = false
          await nextTick()
          result.push(root.textContent!)
        } finally {
          open()
          await macrotask()
          app.unmount()
        }
      }
      expect(result).toEqual(['ready', 'ready'])
    },
  )

  test('a KeepAlive root, mounted by a parked render before the held back switch deactivates it', async () => {
    const result: string[][] = []
    for (const vapor of [false, true]) {
      const log: string[] = []
      const { data, components, define, open } = createRun(vapor, {
        page: false,
        show: false,
        mounted: () => log.push('mounted'),
      })
      define(
        'Item',
        `<script setup>
          import { onMounted } from 'vue'
          const data = _data
          await data.value.gate('item')
          onMounted(data.value.mounted)
        </script>
        <template>
          <p>item</p>
        </template>`,
      )
      define(
        'Ready',
        script +
          `<template>
            <p>ready</p>
          </template>`,
      )
      define(
        'Host',
        script +
          `<template>
            <KeepAlive>
              <component :is="data.show ? components.Item : components.Ready" />
            </KeepAlive>
          </template>`,
      )
      define('Page', gated('page'), false)
      const App = compile(
        script +
          `<template>
            <Suspense>
              <components.Page v-if="data.page" />
              <components.Host v-else />
            </Suspense>
          </template>`,
        data,
        components,
        { vapor: false },
      )
      const root = document.createElement('div')
      const app = createApp(App).use(vaporInteropPlugin)
      app.mount(root)
      try {
        data.value.show = true
        await nextTick()
        data.value.page = true
        await nextTick()
        // held back: the item is still pending
        data.value.show = false
        await nextTick()
        // the boundary is pending on the page, so it parks the item's render
        open('item')
        await macrotask()
        data.value.page = false
        await macrotask()
        expect(root.textContent).toBe('ready')
        data.value.show = true
        await nextTick()
        await macrotask()
        expect(root.textContent).toBe('item')
        result.push(log)
      } finally {
        open()
        app.unmount()
      }
    }
    expect(result).toEqual([['mounted'], ['mounted']])
  })

  test('a v-if root of a host kept alive across its boundary, updated after the boundary unmounted while pending', async () => {
    const result: string[] = []
    for (const vapor of [false, true]) {
      let hosts = 0
      const { data, components, define, open } = createRun(vapor, {
        inside: true,
        page: false,
        show: false,
        keep: true,
        setup: () => hosts++,
      })
      define('Item', gated('item'))
      define(
        'Inner',
        script +
          `<template>
            <components.Item v-if="data.show" />
            <p v-else>idle</p>
          </template>`,
      )
      define(
        'Host',
        `<script setup>
          const data = _data
          const components = _components
          data.value.setup()
        </script>
        <template>
          <components.Inner v-if="data.keep" />
          <p v-else>ready</p>
        </template>`,
      )
      define('Page', gated('page'), false)
      // the outer KeepAlive caches the host by key, with or without the
      // boundary around it
      const App = compile(
        script +
          `<template>
            <KeepAlive>
              <Suspense v-if="data.inside">
                <components.Page v-if="data.page" />
                <components.Host v-else key="host" />
              </Suspense>
              <components.Host v-else key="host" />
            </KeepAlive>
          </template>`,
        data,
        components,
        { vapor: false },
      )
      const root = document.createElement('div')
      const app = createApp(App).use(vaporInteropPlugin)
      app.mount(root)
      try {
        data.value.page = true
        await nextTick()
        data.value.show = true
        await nextTick()
        // held back: the item is still pending
        data.value.show = false
        await nextTick()
        open('item')
        await macrotask()
        expect(root.textContent).toBe('item')
        data.value.inside = false
        await nextTick()
        open('page')
        await macrotask()
        expect(hosts).toBe(1)
        data.value.keep = false
        await nextTick()
        result.push(root.textContent!)
      } finally {
        app.unmount()
      }
    }
    expect(result).toEqual(['ready', 'ready'])
  })
})

describe('vdom conditional slot branches in a vapor outlet', () => {
  const vdomScript = `<script setup>const data = _data; const components = _components</script>`
  const html = (root: Element) => root.innerHTML.replace(/<!--[^>]*-->/g, '')

  test.each(['Child', 'Middle'])(
    'switching v-if / v-else slot branches remounts the content (vapor %s)',
    async outer => {
      const data = ref({ ok: true, n: 0 })
      const components: Record<string, any> = {}
      components.Child = compile(
        `<template><div><slot /></div></template>`,
        data,
        components,
      )
      // forwards its slot to Child
      components.Middle = compile(
        `<template><components.Child><slot /></components.Child></template>`,
        data,
        components,
      )
      const App = compile(
        `${vdomScript}
        <template>
          <components.${outer}>
            <template v-if="data.ok" #default><input :name="data.n" /></template>
            <template v-else #default><input :name="data.n" /></template>
          </components.${outer}>
        </template>`,
        data,
        components,
        { vapor: false },
      )
      const root = document.createElement('div')
      createApp(App).use(vaporInteropPlugin).mount(root)
      const first = root.querySelector('input')

      // same branch: patched in place
      data.value.n++
      await nextTick()
      expect(html(root)).toBe('<div><input name="1"></div>')
      expect(root.querySelector('input')).toBe(first)

      // other branch: remounted
      data.value.ok = false
      await nextTick()
      expect(html(root)).toBe('<div><input name="1"></div>')
      expect(root.querySelector('input')).not.toBe(first)
    },
  )

  test('each branch of a v-if / v-else-if / v-else named slot remounts', async () => {
    const data = ref({ n: 0 })
    const components: Record<string, any> = {}
    components.Child = compile(
      `<template><div><slot name="head" :n="data.n" /></div></template>`,
      data,
      components,
    )
    const App = compile(
      `${vdomScript}
      <template>
        <components.Child>
          <template v-if="data.n === 0" #head="{ n }"><input :name="n" /></template>
          <template v-else-if="data.n === 1" #head="{ n }"><input :name="n" /></template>
          <template v-else #head="{ n }"><input :name="n" /></template>
        </components.Child>
      </template>`,
      data,
      components,
      { vapor: false },
    )
    const root = document.createElement('div')
    createApp(App).use(vaporInteropPlugin).mount(root)
    const seen = [root.querySelector('input')]
    for (const n of [1, 2]) {
      data.value.n = n
      await nextTick()
      expect(html(root)).toBe(`<div><input name="${n}"></div>`)
      seen.push(root.querySelector('input'))
    }
    expect(new Set(seen).size).toBe(3)
  })
})

test.each([
  [false, false],
  [false, true],
  [true, false],
  [true, true],
])(
  'normalized slot props reach typed consumers (vapor outlet: %s, content: %s)',
  async (outletVapor, contentVapor) => {
    const data = ref<any>({
      o: { class: ['a'], style: [{ color: 'red' }] },
    })
    const components: Record<string, any> = {}
    const script = `<script setup>const data = _data; const components = _components;</script>`
    components.Child = compile(
      `${script}<template><slot class="base" :style="{ fontSize: '12px' }" v-bind="data.o" /></template>`,
      data,
      components,
      { vapor: outletVapor },
    )
    components.Sink = compile(
      `<script setup>defineProps({ value: String, styles: Object })</script>
       <template><span>{{ value.split(' ').join('|') }}:{{ styles.color || '-' }}</span></template>`,
      data,
      components,
      { vapor: contentVapor },
    )
    const App = compile(
      `${script}<template><components.Child v-slot="p"><components.Sink :value="p.class" :styles="p.style" /></components.Child></template>`,
      data,
      components,
      { vapor: contentVapor },
    )
    const root = document.createElement('div')
    const app = contentVapor ? createVaporApp(App) : createApp(App)
    app.use(vaporInteropPlugin).mount(root)
    expect(root.textContent).toBe('base|a:red')
    data.value.o.class.push('b')
    data.value.o.style[0].color = 'blue'
    await nextTick()
    expect(root.textContent).toBe('base|a|b:blue')
    data.value.o = { class: 'c', style: { color: 'green' } }
    await nextTick()
    expect(root.textContent).toBe('base|c:green')
    delete data.value.o.class
    delete data.value.o.style
    await nextTick()
    expect(root.textContent).toBe('base:-')
    app.unmount()
  },
)

test.each([false, true])(
  'forwards VDOM slot props through a Vapor component (vapor content: %s)',
  async contentVapor => {
    const data = ref({ s: { color: 'red' } })
    const components: Record<string, any> = {}
    const script = `<script setup>const data = _data; const components = _components;</script>`
    components.Child = compile(
      `${script}<template><slot :style="data.s" /></template>`,
      data,
      components,
      { vapor: false },
    )
    components.Relay = compile(
      `${script}<template><components.Child v-slot="p"><slot v-bind="p" /></components.Child></template>`,
      data,
      components,
      { vapor: true },
    )
    const App = compile(
      `${script}<template><components.Relay v-slot="p"><span :style="p.style">content</span></components.Relay></template>`,
      data,
      components,
      { vapor: contentVapor },
    )
    const root = document.createElement('div')
    const app = contentVapor ? createVaporApp(App) : createApp(App)
    app.use(vaporInteropPlugin).mount(root)
    expect(root.textContent).toBe('content')
    expect(root.querySelector('span')!.style.color).toBe('red')

    data.value.s.color = 'blue'
    await nextTick()
    expect(root.querySelector('span')!.style.color).toBe('blue')

    data.value.s = { color: 'green' }
    await nextTick()
    expect(root.querySelector('span')!.style.color).toBe('green')
    app.unmount()
  },
)

describe('vdom component passing its slots on to a child', () => {
  const Inner = defineComponent({
    setup(_, { slots }) {
      return () => h('div', slots.default ? slots.default() : 'none')
    },
  })

  test('this.$slots', async () => {
    const Outer = defineComponent({
      render() {
        return h(Inner, null, this.$slots)
      },
    })
    const { vdom, vapor } = await renderParity(
      {
        App: '<template><components.Outer><span>hello</span></components.Outer></template>',
      },
      () => ref({}),
      () => {},
      { Outer },
    )
    expect(vdom.after).toBe('<div><span>hello</span></div>')
    expect(vapor.after).toBe(vdom.after)
  })

  test('setup slots', async () => {
    let outerSlots: any
    const hasCtx: Record<string, boolean> = {}
    const Outer = defineComponent({
      setup(_, { slots }) {
        outerSlots = slots
        return () => h(Inner, null, slots)
      },
    })
    const { vdom, vapor } = await renderParity(
      {
        App: '<template><components.Outer><span>hello</span></components.Outer></template>',
      },
      () => ref({}),
      (_, __, mode) => {
        hasCtx[mode] = '_ctx' in outerSlots
      },
      { Outer },
    )
    expect(vapor.after).toBe(vdom.after)
    // the slots stay normalized, nothing is written into them
    expect(hasCtx).toEqual({ vdom: false, vapor: false })
  })
})

describe('vdom component given a ref in a v-bind object', () => {
  const Btn = defineComponent({
    setup: () => () => h('button', 'open'),
  })

  test('unmounts without a ref owner', async () => {
    // the activator pattern of UI libraries: slot props carrying a function ref
    const Overlay = defineComponent({
      setup(_, { slots }) {
        const activatorRef = () => {}
        return () => slots.activator!({ props: { ref: activatorRef } })
      },
    })
    const { vdom, vapor } = await renderParity(
      {
        App:
          '<template><components.Overlay><template #activator="{ props }">' +
          '<components.Btn v-bind="props" />' +
          '</template></components.Overlay></template>',
      },
      () => ref({}),
      () => {},
      { Overlay, Btn },
    )
    expect(vdom.after).toBe('<button>open</button>')
    expect(vapor.after).toBe(vdom.after)
  })

  test('mounts as a vnode of a dynamic component without a ref owner', async () => {
    const { vdom, vapor } = await renderParity(
      {
        App: '<template><component :is="data.vnode" v-bind="data.props" /></template>',
      },
      () => ref({ vnode: h(Btn), props: { ref: () => {} } }),
      () => {},
    )
    expect(vdom.after).toBe('<button>open</button>')
    expect(stripAnchors(vapor.after)).toBe(vdom.after)
  })
})

describe('moving an interop child that is active in a vapor KeepAlive', () => {
  let calls: string[] = []
  const leaf = (name: string) =>
    defineComponent({
      props: ['n'],
      setup(props) {
        onActivated(() => calls.push(`${name}:activated`))
        onDeactivated(() => calls.push(`${name}:deactivated`))
        return () => h('div', `${name}${props.n}`)
      },
    })
  const V = leaf('V')
  const W = leaf('W')
  const vaporLeaf = (name: string) =>
    compile(
      `<script setup vapor>
        import { onActivated, onDeactivated } from 'vue'
        const log = _data.value
        defineProps(['n'])
        onActivated(() => log('${name}:activated'))
        onDeactivated(() => log('${name}:deactivated'))
      </script>
      <template>
        <div>${name}{{ n }}</div>
      </template>`,
      ref((s: string) => calls.push(s)),
    )

  // text and keep-alive hooks after each step, in a vdom app and a vapor app
  async function run(
    srcs: Record<string, string>,
    makeData: () => Record<string, any>,
    steps: Record<string, any>[],
  ) {
    const logs: Record<string, string[]> = { vdom: [], vapor: [] }
    await renderParity(
      srcs,
      () => ref(makeData()),
      async (data, root, mode) => {
        await nextTick()
        calls = []
        for (const step of steps) {
          Object.assign(data.value, step)
          await nextTick()
          logs[mode].push(`${root.textContent} [${calls.splice(0)}]`)
        }
      },
      { V, W },
    )
    return logs
  }

  const nested = `<template>
    <KeepAlive>
      <components.Outer v-if="data.outer" />
      <i v-else>off</i>
    </KeepAlive>
  </template>`
  const roundTripThenOuter = [
    { on: false },
    { on: true, n: 2 },
    { outer: false },
    { outer: true },
  ]

  test('an outer KeepAlive deactivating it does not activate it first', async () => {
    const { vdom, vapor } = await run(
      {
        Outer: `<template>
          <KeepAlive>
            <components.V v-if="data.on" :n="data.n" />
            <components.W v-else :n="data.n" />
          </KeepAlive>
        </template>`,
        App: nested,
      },
      () => ({ outer: true, on: true, n: 1 }),
      roundTripThenOuter,
    )
    expect(vdom).toEqual([
      'W1 [V:deactivated,W:activated]',
      'V2 [W:deactivated,V:activated]',
      'off [V:deactivated]',
      'V2 [V:activated]',
    ])
    expect(vapor).toEqual(vdom)
  })

  test.each([
    ['vdom', V, W],
    ['vapor', vaporLeaf('V'), vaporLeaf('W')],
  ])(
    'an outer KeepAlive deactivating it as a vnode of a %s component does not activate it first',
    async (_, v, w) => {
      const { vdom, vapor } = await run(
        {
          Outer: `<template>
          <KeepAlive>
            <component :is="data.on ? data.v : data.w" :n="data.n" />
          </KeepAlive>
        </template>`,
          App: nested,
        },
        () => ({ outer: true, on: true, n: 1, v: h(v), w: h(w) }),
        roundTripThenOuter,
      )
      expect(vdom).toEqual([
        'W1 [V:deactivated,W:activated]',
        'V2 [W:deactivated,V:activated]',
        'off [V:deactivated]',
        'V2 [V:activated]',
      ])
      expect(vapor).toEqual(vdom)
    },
  )

  test('reordering the rows it is the KeepAlive root of does not activate it', async () => {
    const { vdom, vapor } = await run(
      {
        App: `<template>
          <template v-for="i in data.list" :key="i">
            <KeepAlive>
              <components.V v-if="data.on" :n="i" />
              <components.W v-else :n="i" />
            </KeepAlive>
          </template>
        </template>`,
      },
      () => ({ list: [1, 2], on: true }),
      [{ on: false }, { on: true }, { list: [2, 1] }],
    )
    expect(vdom).toEqual([
      'W1W2 [V:deactivated,W:activated,V:deactivated,W:activated]',
      'V1V2 [W:deactivated,V:activated,W:deactivated,V:activated]',
      'V2V1 []',
    ])
    expect(vapor).toEqual(vdom)
  })
})

describe('async component of the other mode in a vdom KeepAlive', () => {
  test.each([
    ['vdom', 'vapor'],
    ['vapor', 'vdom'],
  ])(
    '%s wrapper, %s inner: activated when it first mounts',
    async (wrapper, inner) => {
      const run = async (wrapper: string, inner: string) => {
        const calls: string[] = []
        const data = ref({
          show: true,
          log: (entry: string) => calls.push(entry),
        })
        const Inner = compile(
          `<script setup>
          import { onActivated, onDeactivated, onMounted } from 'vue'
          const data = _data
          onMounted(() => data.value.log('inner mounted'))
          onActivated(() => data.value.log('inner activated'))
          onDeactivated(() => data.value.log('inner deactivated'))
          </script>
          <template>
            <div>inner</div>
          </template>`,
          data,
          {},
          { vapor: inner === 'vapor' },
        )
        let resolve!: (comp: any) => void
        const loader = () => new Promise<any>(r => (resolve = r))
        const Async =
          wrapper === 'vapor'
            ? defineVaporAsyncComponent(loader)
            : defineAsyncComponent(loader)
        const App = compile(
          `<script setup>
          const data = _data
          const components = _components
          </script>
          <template>
            <KeepAlive>
              <components.Async v-if="data.show" />
            </KeepAlive>
          </template>`,
          data,
          { Async },
          { vapor: false },
        )
        const app = createApp(App)
        app.use(vaporInteropPlugin)
        app.mount(document.createElement('div'))

        resolve(Inner)
        await new Promise(r => setTimeout(r))
        await nextTick()
        data.value.show = false
        await nextTick()
        data.value.show = true
        await nextTick()
        app.unmount()
        return calls
      }

      const vdom = await run('vdom', 'vdom')
      expect(vdom).toEqual([
        'inner mounted',
        'inner activated',
        'inner deactivated',
        'inner activated',
        'inner deactivated',
      ])
      expect(await run(wrapper, inner)).toEqual(vdom)
    },
  )
})

describe('vdom directives on a vapor slot vnode', () => {
  // element-plus `ElOnlyChild`: the first child out of the slot fragments,
  // cloned with the attrs and a directive that forwards its element
  const flatten = (children: VNode[]): VNode[] =>
    children.flatMap(c =>
      c.type === Fragment ? flatten(c.children as VNode[]) : [c],
    )
  const OnlyChild = defineComponent({
    props: ['dir', 'value', 'show'],
    setup(props, { slots, attrs }) {
      return () => {
        const child = flatten(slots.default!()).find(
          c => c.type !== CommentVNode,
        )
        if (!child) return null
        const cloned = cloneVNode(child, attrs)
        if (!props.dir) return cloned
        return withDirectives(
          cloned,
          props.show === undefined
            ? [[props.dir, props.value]]
            : [
                [props.dir, props.value],
                [vShow, props.show],
              ],
        )
      }
    },
  })
  const Fwd = compile(
    `<script setup>
      const props = defineProps(['dir', 'value', 'show'])
      const components = _components
    </script>
    <template>
      <components.OnlyChild :dir="props.dir" :value="props.value" :show="props.show">
        <slot />
      </components.OnlyChild>
    </template>`,
    ref(),
    { OnlyChild },
    { vapor: false },
  )
  const VdomRoot = compile(
    `<script setup>defineProps(['n', 'root'])</script>
    <template><button v-if="root === 'button'">{{ n }}</button><b v-else-if="root">b</b></template>`,
    ref(),
    {},
    { vapor: false },
  )

  // records each hook with the element (whether in place yet) and value
  const run = async (
    content: string,
    init: Record<string, any>,
    act: (data: any, root: HTMLElement) => Promise<void>,
    connected = true,
  ) => {
    const logs: Record<string, string[]> = {}
    await renderParity(
      {
        App: `<template>
          <components.${init.fwd ? 'Fwd' : 'OnlyChild'}
            :dir="data.dir" :value="data.value" :show="data.show" data-x="x"
          >${content}</components.${init.fwd ? 'Fwd' : 'OnlyChild'}>
        </template>`,
      },
      () => {
        const log: string[] = []
        const record =
          (name: string) => (el: Element, binding: { value: any }) =>
            log.push(
              `${name} ${el.tagName.toLowerCase()}` +
                (connected && !el.parentNode ? ' (detached)' : '') +
                ` ${binding.value}`,
            )
        const dir = markRaw({
          created: record('created'),
          beforeMount: record('beforeMount'),
          mounted: record('mounted'),
          beforeUpdate: record('beforeUpdate'),
          updated: record('updated'),
          beforeUnmount: record('beforeUnmount'),
          unmounted: record('unmounted'),
        })
        return ref({ dir, value: 1, n: 0, ok: true, log, ...init })
      },
      async (data, root, mode) => {
        logs[mode] = data.value.log
        await act(data, root)
      },
      { OnlyChild, Fwd, VdomRoot },
    )
    await nextTick()
    return logs
  }
  // the vdom host re-renders ahead of a branch switch in the content, so
  // `beforeUpdate` reaches the old root first, as with a vapor component root
  const mounts = (log: string[]) =>
    log.filter(entry => !entry.startsWith('beforeUpdate'))

  test.each([false, true])(
    'run on the root element of the content (forwarded: %s)',
    async fwd => {
      const logs = await run(
        `<button>{{ data.n }}</button>`,
        { fwd, show: true },
        async (data, root) => {
          data.value.n++
          await nextTick()
          data.value.value = 2
          await nextTick()
          data.value.show = false
          await nextTick()
          expect(root.querySelector('button')!.style.display).toBe('none')
        },
      )
      expect(logs.vdom).toEqual([
        'created button (detached) 1',
        'beforeMount button (detached) 1',
        'mounted button 1',
        'beforeUpdate button 1',
        'updated button 1',
        'beforeUpdate button 2',
        'updated button 2',
        'beforeUpdate button 2',
        'updated button 2',
        'beforeUnmount button 2',
        'unmounted button (detached) 2',
      ])
      expect(logs.vapor).toEqual(logs.vdom)
    },
  )

  test('follow the root across a branch switch in the content', async () => {
    const logs = await run(
      `<i v-if="data.ok">a</i><b v-else>b</b>`,
      {},
      async data => {
        // the old root goes with the bindings it was mounted with
        data.value.ok = false
        data.value.value = 2
        await nextTick()
      },
    )
    expect(mounts(logs.vdom)).toEqual([
      'created i (detached) 1',
      'beforeMount i (detached) 1',
      'mounted i 1',
      'beforeUnmount i 1',
      'created b (detached) 2',
      'beforeMount b (detached) 2',
      'unmounted i (detached) 1',
      'mounted b 2',
      'beforeUnmount b 2',
      'unmounted b (detached) 2',
    ])
    expect(mounts(logs.vapor)).toEqual(mounts(logs.vdom))
  })

  test('wait for a root in the content', async () => {
    const logs = await run(
      `<i v-if="data.ok">a</i>`,
      { ok: false },
      async data => {
        data.value.value = 2
        await nextTick()
        data.value.ok = true
        await nextTick()
        data.value.ok = false
        await nextTick()
      },
    )
    expect(logs.vdom).toEqual([
      'created i (detached) 2',
      'beforeMount i (detached) 2',
      'mounted i 2',
      'beforeUnmount i 2',
      'unmounted i (detached) 2',
    ])
    expect(mounts(logs.vapor)).toEqual(logs.vdom)
  })

  test('follow the root of vdom content once it is mounted', async () => {
    const logs = await run(
      `<components.VdomRoot :n="data.n" :root="data.root" />`,
      { root: 'button' },
      async data => {
        data.value.n++
        await nextTick()
        data.value.value = 2
        await nextTick()
        data.value.root = 'b'
        await nextTick()
        data.value.root = ''
        await nextTick()
      },
      false,
    )
    // vdom content re-renders after the host's update has settled
    const mounts = (log: string[]) => log.filter(entry => !/pdate/.test(entry))
    expect(mounts(logs.vdom)).toEqual([
      'created button 1',
      'beforeMount button 1',
      'mounted button 1',
      'beforeUnmount button 2',
      'created b 2',
      'beforeMount b 2',
      'unmounted button 2',
      'mounted b 2',
      'beforeUnmount b 2',
      'unmounted b 2',
    ])
    expect(mounts(logs.vapor)).toEqual(mounts(logs.vdom))
  })

  test('move to the content of a slot switched for another', async () => {
    const logs = await run(
      `<template v-if="data.ok" #default><i>a</i></template>
      <template v-else #default><b>b</b></template>`,
      {},
      async data => {
        data.value.ok = false
        await nextTick()
      },
    )
    expect(logs.vdom).toEqual([
      'created i (detached) 1',
      'beforeMount i (detached) 1',
      'mounted i 1',
      'beforeUnmount i 1',
      'created b (detached) 1',
      'beforeMount b (detached) 1',
      'unmounted i (detached) 1',
      'mounted b 1',
      'beforeUnmount b 1',
      'unmounted b (detached) 1',
    ])
    expect(logs.vapor).toEqual(logs.vdom)
  })

  test('keep the root while a branch kept alive updates', async () => {
    await renderParity(
      {
        A: `<template><i v-if="data.x">a</i><s v-else>s</s></template>`,
        B: `<template><b>b</b></template>`,
        App: `<template>
          <components.OnlyChild :dir="data.dir">
            <KeepAlive>
              <components.A v-if="data.ok" /><components.B v-else />
            </KeepAlive>
          </components.OnlyChild>
        </template>`,
      },
      () => {
        const log: string[] = []
        const record = (name: string) => (el: Element) =>
          log.push(`${name} ${el.tagName.toLowerCase()}`)
        const dir = markRaw({
          mounted: record('mounted'),
          unmounted: record('unmounted'),
        })
        return ref({ dir, ok: true, x: true, log })
      },
      async (data, _root, mode) => {
        data.value.ok = false
        await nextTick()
        const log = data.value.log.slice()
        data.value.x = false
        await nextTick()
        // vdom hands the directives to each cached root; the root of the
        // content stays the active branch's
        if (mode === 'vapor') expect(data.value.log).toEqual(log)
      },
      { OnlyChild },
    )
  })

  // element-plus `ElDropdown`: its `ElOnlyChild` inside the one of the
  // tooltip trigger, which clones the inner one with its own directive
  test('run the ones a component rooted in the content inherits', async () => {
    const Nested = compile(
      `<script setup>
        const props = defineProps(['dir', 'value'])
        const components = _components
      </script>
      <template>
        <components.OnlyChild :dir="props.dir" :value="props.value + 1">
          <components.OnlyChild :dir="props.dir" :value="props.value">
            <slot />
          </components.OnlyChild>
        </components.OnlyChild>
      </template>`,
      ref(),
      { OnlyChild },
      { vapor: false },
    )
    const logs: Record<string, string[]> = {}
    await renderParity(
      {
        App: `<template>
          <components.Nested :dir="data.dir" :value="data.value">
            <button>b</button>
          </components.Nested>
        </template>`,
      },
      () => {
        const log: string[] = []
        const dir = markRaw({
          mounted: (el: Element, { value }: { value: number }) =>
            log.push(`mounted ${el.tagName.toLowerCase()} ${value}`),
        })
        return ref({ dir, value: 1, log })
      },
      (data, _root, mode) => {
        logs[mode] = data.value.log
      },
      { Nested },
    )
    expect(logs.vdom).toEqual(['mounted button 1', 'mounted button 2'])
    expect(logs.vapor).toEqual(logs.vdom)
    expect(
      'Runtime directive used on component with non-element root node',
    ).not.toHaveBeenWarned()
  })

  test('wait for an async setup in the content to settle', async () => {
    const logs: Record<string, string[]> = {}
    await renderParity(
      {
        Pending: `<script setup>
          const data = _data
          await data.value.settled()
        </script>
        <template><i>a</i></template>`,
        App: `<template>
          <Suspense>
            <components.OnlyChild :dir="data.dir">
              <components.Pending />
            </components.OnlyChild>
          </Suspense>
        </template>`,
      },
      () => {
        const log: string[] = []
        let settle!: () => void
        const settled = new Promise<void>(r => (settle = r))
        const record = (name: string) => (el: Element) =>
          log.push(`${name} ${el.tagName.toLowerCase()}`)
        const dir = markRaw({
          mounted: record('mounted'),
          unmounted: record('unmounted'),
        })
        return ref({ dir, settled: () => settled, settle, log })
      },
      async (data, _root, mode) => {
        logs[mode] = data.value.log
        data.value.settle()
        await new Promise(r => setTimeout(r))
      },
      { OnlyChild },
    )
    expect(logs.vdom).toEqual(['mounted i', 'unmounted i'])
    expect(logs.vapor).toEqual(logs.vdom)
  })

  // the interop does not animate a content root: dev keeps saying so
  test('still warn about a content root under a Transition', async () => {
    const Root = defineComponent({
      setup(_, { slots }) {
        return () => slots.default!()[0]
      },
    })
    const Animated = defineComponent({
      setup(_, { slots }) {
        return () => h(Transition, null, () => h(Root, null, slots))
      },
    })
    await renderParity(
      {
        App: `<template>
          <components.Animated><i>a</i></components.Animated>
        </template>`,
      },
      () => ref({}),
      () => {},
      { Animated },
    )
    expect(
      'Component inside <Transition> renders non-element root node',
    ).toHaveBeenWarnedTimes(1)
  })

  test('stop once a re-render leaves them out', async () => {
    const logs = await run(`<button>b</button>`, {}, async data => {
      data.value.dir = null
      await nextTick()
    })
    expect(logs.vdom).toEqual([
      'created button (detached) 1',
      'beforeMount button (detached) 1',
      'mounted button 1',
    ])
    expect(logs.vapor).toEqual(logs.vdom)
  })
})

// The vdom parent puts the directive on Wrapper, whose root is Fade, itself
// rooted in a Transition wrapping its slot: vdom flattens the slot fragment,
// so the directive lands on the content root. Wrapper and Fade render as
// vdom, then as vapor.
describe('vdom directives through a Transition wrapping a slot', () => {
  const run = (parent: string, content = `<div>x</div>`) =>
    parity(
      {
        Fade: `
          <template>
            <Transition :css="false">
              <slot />
            </Transition>
          </template>`,
        Wrapper: `
          <template>
            <components.Fade>${content}</components.Fade>
          </template>`,
        App: `
          <script setup>
            const data = _data; const components = _components
            const vMark = { mounted: el => el.setAttribute('mark', '') }
          </script>
          <template>${parent}</template>`,
      },
      ['Fade', 'Wrapper'],
      () => ({}),
      [data => (data.value = { alt: true })],
    )

  test('v-show lands on the content root', async () => {
    expect(await run(`<components.Wrapper v-show="!data.alt" />`)).toEqual([
      '<div>x</div>',
      '<div style="display: none;">x</div>',
    ])
  })

  test('a custom directive lands on the content root', async () => {
    expect(await run(`<components.Wrapper v-mark />`)).toEqual([
      '<div mark="">x</div>',
      '<div mark="">x</div>',
    ])
  })

  test('a custom directive follows the content root switched by v-if', async () => {
    expect(
      await run(
        `<components.Wrapper v-mark />`,
        `<div v-if="!data.alt">a</div>
        <p v-else>b</p>`,
      ),
    ).toEqual(['<div mark="">a</div>', '<p mark="">b</p>'])
  })
})

describe('vdom slot content asks the vapor outlet to refresh', () => {
  function mount(content: string) {
    const data = ref<any>({ list: ['a', 'b', 'c'] })
    const Item = compile(
      `<script setup>
        defineProps({ label: String })
      </script>
      <template>
        <li>{{ label }}</li>
      </template>`,
      data,
      {},
      { vapor: false },
    )
    const List = compile(
      `<template>
        <ul>
          <slot />
        </ul>
      </template>`,
      data,
    )
    const App = compile(
      `<script setup>
        const data = _data
        const components = _components
      </script>
      <template>
        <components.List>
          ${content}
        </components.List>
      </template>`,
      data,
      { List, Item },
      { vapor: false },
    )
    const root = document.createElement('div')
    createApp(App).use(vaporInteropPlugin).mount(root)
    // the hooks a patch of the node invokes
    const asking = () =>
      [...root.querySelectorAll('li')].filter(
        (li: any) => li.__vnode.iu || li.__vueParentComponent.vnode?.iu,
      ).length
    return { data, root, asking }
  }

  // The outlet refreshes after each patch of the content, which is the only
  // thing that patches an element.
  test('not for its elements', async () => {
    const { data, root, asking } = mount(
      `<li v-for="label in data.list" :key="label">{{ label }}</li>`,
    )
    expect(asking()).toBe(0)
    data.value.list = ['a', 'b', 'c', 'd']
    await nextTick()
    expect(root.querySelectorAll('li').length).toBe(4)
    expect(asking()).toBe(0)
  })

  // guard
  test('for its components, which update on their own', async () => {
    const { asking } = mount(
      `<components.Item v-for="label in data.list" :key="label" :label="label" />`,
    )
    expect(asking()).toBe(3)
  })
})

describe('template ref on vapor slot content', () => {
  // Reka UI `Presence`: renders the first slot vnode with a ref, the element
  // it reads the animation state from
  const Presence = defineComponent({
    props: ['onRef'],
    setup(props, { slots }) {
      return () => h(slots.default!()[0], { ref: props.onRef })
    },
  })
  // what each mode's ref received, the vdom run first
  const track = (
    record: (v: any) => any,
    // what else the data holds, which may depend on the mode it is made for
    init?: object | ((vapor: boolean) => object),
  ) => {
    const seen: any[][] = []
    const makeData = () => {
      const log: any[] = []
      seen.push(log)
      return ref({
        show: true,
        ...(typeof init === 'function' ? init(seen.length === 2) : init),
        onRef: (v: any) => log.push(record(v)),
      })
    }
    // the log of the run under way
    const current = () => seen[seen.length - 1]
    return { seen, makeData, current }
  }
  const exposing = (name: string) =>
    defineComponent({
      setup(_, { expose }) {
        expose({ name })
        return () => h('button', name)
      },
    })
  // the same as an SFC, compiled in the mode of the run
  const named = (name: string) => `<script setup>
      defineExpose({ name: '${name}' })
    </script>
    <template>
      <button>${name}</button>
    </template>`

  test('resolves to the element the content renders', async () => {
    const { seen, makeData } = track(v =>
      v == null ? v : v instanceof Element ? v.tagName : typeof v,
    )
    await renderParity(
      {
        App: `<template>
          <components.Presence v-if="data.show" :on-ref="data.onRef">
            <button>x</button>
          </components.Presence>
        </template>`,
      },
      makeData,
      async data => {
        data.value.show = false
        await nextTick()
      },
      { Presence },
    )
    expect(seen[0]).toEqual(['BUTTON', null])
    expect(seen[1]).toEqual(seen[0])
  })

  test.each([
    // a vapor Mid forwards its slot into the content
    `<components.Mid :on-ref="data.onRef">
      <button>x</button>
    </components.Mid>`,
    `<components.Outlet :on-ref="data.onRef">
      <button>x</button>
    </components.Outlet>`,
  ])(
    'stays on the fragment of a forwarded slot or a slot outlet: %s',
    async app => {
      const Outlet = defineComponent({
        props: ['onRef'],
        setup(props, { slots }) {
          return () => h(renderSlot(slots, 'default'), { ref: props.onRef })
        },
      })
      const { seen, makeData } = track(v => v && v.nodeName)
      await renderParity(
        {
          Mid: `<script setup>
          const components = _components
          defineProps(['onRef'])
        </script>
        <template>
          <components.Presence :on-ref="onRef">
            <slot />
          </components.Presence>
        </template>`,
          App: `<template>${app}</template>`,
        },
        makeData,
        () => {},
        { Presence, Outlet },
      )
      expect(seen[0]).toEqual(['#text', null])
      expect(seen[1]).toEqual(seen[0])
    },
  )

  test.each([
    '<button v-if="data.show">a</button><a v-else>b</a>',
    "<component :is=\"data.show ? 'button' : 'a'\">a</component>",
    '<button :key="data.show">a</button>',
    '<template v-if="data.show" #default><button>a</button></template><template v-else #default><a>b</a></template>',
  ])('updates a function ref when the root changes: %s', async content => {
    const { seen, makeData, current } = track(v => v)
    await renderParity(
      {
        App: `<template>
          <components.Presence :on-ref="data.onRef">
            ${content}
          </components.Presence>
        </template>`,
      },
      makeData,
      async (data, root) => {
        const log = current()
        const initial = root.firstElementChild
        expect(log).toEqual([initial])
        data.value.show = false
        await nextTick()
        const updated = root.firstElementChild
        expect(updated).not.toBe(initial)
        expect(log[log.length - 1]).toBe(updated)
        expect(log).toEqual([initial, null, updated])
      },
      { Presence },
    )
    for (const log of seen) {
      expect(log[log.length - 1]).toBe(null)
    }
  })

  test.each(['object', 'string', 'ref_for'])(
    'updates and clears a %s ref when the root changes',
    async kind => {
      let read!: () => any
      const wrap = (v: any) => (kind === 'ref_for' ? [v] : v)
      const Consumer = defineComponent({
        setup(_, { slots }) {
          const target = shallowRef()
          const instance = getCurrentInstance()!
          read = () => (kind === 'string' ? instance.refs.target : target.value)
          return () =>
            h(slots.default!()[0], {
              ref: kind === 'string' ? 'target' : target,
              ref_for: kind === 'ref_for',
            })
        },
      })
      await renderParity(
        {
          App: `<template>
            <components.Consumer v-if="data.mounted">
              <button v-if="data.show">a</button><a v-else>b</a>
            </components.Consumer>
          </template>`,
        },
        () => ref({ show: true, mounted: true }),
        async (data, root) => {
          await nextTick()
          expect(read()).toEqual(wrap(root.firstElementChild))
          data.value.show = false
          await nextTick()
          expect(read()).toEqual(wrap(root.firstElementChild))
          data.value.mounted = false
          await nextTick()
          expect(read()).toEqual(kind === 'ref_for' ? [] : null)
        },
        { Consumer },
      )
    },
  )

  test.each([false, true])(
    'follows an empty root and back (initially visible: %s)',
    async show => {
      const { seen, makeData, current } = track(v => v, { show })
      await renderParity(
        {
          App: `<template>
            <components.Presence :on-ref="data.onRef">
              <button v-if="data.show">a</button>
            </components.Presence>
          </template>`,
        },
        makeData,
        async (data, root) => {
          const log = current()
          // empty: the v-if comment in vdom, the slot's anchor in vapor
          const shown = () => root.firstElementChild || root.firstChild
          expect(log).toEqual([shown()])
          for (let i = 0; i < 2; i++) {
            log.length = 0
            data.value.show = !data.value.show
            await nextTick()
            expect(log).toEqual([null, shown()])
          }
        },
        { Presence },
      )
      for (const log of seen) {
        expect(log[log.length - 1]).toBe(null)
      }
    },
  )

  test('replaces and removes refs while the content keeps updating', async () => {
    const { makeData, current } = track(v => v, { n: 0 })
    await renderParity(
      {
        App: `<template>
          <components.Presence :on-ref="data.onRef">
            <button v-if="data.show">{{ data.n }}</button><a v-else>b</a>
          </components.Presence>
        </template>`,
      },
      makeData,
      async (data, root) => {
        const log = current()
        const initial = root.firstElementChild
        data.value.n++
        await nextTick()
        expect(log).toEqual([initial, initial])

        const replacement = vi.fn()
        data.value.onRef = replacement
        data.value.show = false
        await nextTick()
        expect(log[log.length - 1]).toBe(null)
        expect(replacement).toHaveBeenLastCalledWith(root.firstElementChild, {})

        data.value.onRef = null
        data.value.show = true
        await nextTick()
        expect(replacement).toHaveBeenLastCalledWith(null, {})
        const calls = replacement.mock.calls.length
        data.value.show = false
        await nextTick()
        expect(replacement).toHaveBeenCalledTimes(calls)

        data.value.onRef = replacement
        await nextTick()
        expect(replacement).toHaveBeenLastCalledWith(root.firstElementChild, {})
      },
      { Presence },
    )
  })

  test('removes only the replaced target from a shared ref_for array', async () => {
    const targets = shallowRef<Element[]>([])
    const Consumer = defineComponent({
      setup(_, { slots }) {
        return () => h(slots.default!()[0], { ref: targets, ref_for: true })
      },
    })
    await renderParity(
      {
        App: `<template>
          <components.Consumer>
            <button v-if="data.show">a</button><a v-else>b</a>
          </components.Consumer>
          <components.Consumer><i>c</i></components.Consumer>
        </template>`,
      },
      () => ref({ show: true }),
      async (data, root) => {
        await nextTick()
        const sibling = root.querySelector('i')!
        expect(targets.value).toEqual([root.querySelector('button'), sibling])
        data.value.show = false
        await nextTick()
        expect(targets.value).toEqual([sibling, root.querySelector('a')])
      },
      { Consumer },
    )
    expect(targets.value).toEqual([])
  })

  test('resolves a component root to what it exposes', async () => {
    const { seen, makeData, current } = track(v =>
      v == null ? v : v instanceof Element ? v.tagName : v.name,
    )
    await renderParity(
      {
        Child: `<script setup>
          const data = _data
          defineExpose({ name: 'child' })
        </script>
        <template>
          <button v-if="data.inner">a</button><a v-else>b</a>
        </template>`,
        App: `<template>
          <components.Presence :on-ref="data.onRef">
            <components.Child v-if="data.show" /><i v-else>c</i>
          </components.Presence>
        </template>`,
      },
      makeData,
      async (data, root) => {
        // the component's own root is not the ref's
        data.value.inner = true
        await nextTick()
        expect(root.querySelector('button')).not.toBe(null)
        expect(current()).toEqual(['child'])
        data.value.show = false
        await nextTick()
      },
      { Presence },
    )
    expect(seen[0]).toEqual(['child', null, 'I', null])
    expect(seen[1]).toEqual(seen[0])
  })

  test('resolves a vdom component root to its instance', async () => {
    const Inner = defineComponent({
      props: ['n'],
      setup(props) {
        return () => h('button', props.n)
      },
    })
    const { seen, makeData } = track(v => v && v.$el && v.$el.tagName)
    await renderParity(
      {
        App: `<template>
          <components.Presence :on-ref="data.onRef">
            <components.Inner :n="data.n" />
          </components.Presence>
        </template>`,
      },
      makeData,
      async data => {
        data.value.n = 1
        await nextTick()
      },
      { Presence, Inner },
    )
    expect(seen[0]).toEqual(['BUTTON', 'BUTTON', null])
    expect(seen[1]).toEqual(seen[0])
  })

  test.each([
    ['of its own mode', true, false],
    // `defineAsyncComponent` in a vapor App as well
    ['in vdom', false, false],
    ['in vdom that loads another one', false, true],
  ])(
    'resolves an async component root %s to the component it loads',
    async (_, own, nested) => {
      const srcs: Record<string, string> = own ? { Child: named('child') } : {}
      srcs.App = `<script setup>
          import { defineAsyncComponent, defineVaporAsyncComponent } from 'vue'
          const data = _data; const components = _components
          const define = data.value.vaporAsync
            ? defineVaporAsyncComponent
            : defineAsyncComponent
          const load = () => Promise.resolve(components.Child)
          const Async = define(
            data.value.nested ? () => Promise.resolve(define(load)) : load,
          )
        </script>
        <template>
          <components.Presence :on-ref="data.onRef">
            <Async />
          </components.Presence>
        </template>`
      const { seen, makeData, current } = track(
        v => v && v.name,
        vapor => ({ nested, vaporAsync: own && vapor }),
      )
      await renderParity(
        srcs,
        makeData,
        async data => {
          const log = current()
          // nothing to resolve to while it loads
          expect(log).toEqual([])
          await new Promise(r => setTimeout(r))
          expect(log).toEqual(['child'])
        },
        { Presence, Child: exposing('child') },
      )
      for (const log of seen) {
        expect(log[log.length - 1]).toBe(null)
      }
    },
  )

  test('resolves an async component root a Suspense waits for', async () => {
    const { makeData, current } = track(v => v && v.name)
    await renderParity(
      {
        App: `<script setup>
          import { defineAsyncComponent } from 'vue'
          const data = _data; const components = _components
          const Async = defineAsyncComponent(
            () => Promise.resolve(components.Child),
          )
        </script>
        <template>
          <Suspense>
            <div>
              <components.Presence :on-ref="data.onRef">
                <Async />
              </components.Presence>
            </div>
          </Suspense>
        </template>`,
      },
      makeData,
      async (data, root) => {
        const log = current()
        expect(log).toEqual([])
        await new Promise(r => setTimeout(r))
        expect(root.textContent).toBe('child')
        expect(log).toEqual(['child'])
      },
      { Presence, Child: exposing('child') },
    )
  })

  test.each([
    ['of its own mode', true],
    ['in vdom', false],
  ])(
    'leaves the error component of an async component root %s without the ref',
    async (_, own) => {
      const srcs: Record<string, string> = own
        ? { Loading: named('loading'), Failed: named('failed') }
        : {}
      srcs.App = `<script setup>
          import {
            defineAsyncComponent,
            defineVaporAsyncComponent,
            onErrorCaptured,
          } from 'vue'
          const data = _data; const components = _components
          const define = data.value.vaporAsync
            ? defineVaporAsyncComponent
            : defineAsyncComponent
          const Async = define({
            loader: () => Promise.reject(new Error('failed')),
            loadingComponent: components.Loading,
            errorComponent: components.Failed,
            delay: 0,
          })
          onErrorCaptured(() => false)
        </script>
        <template>
          <components.Presence :on-ref="data.onRef">
            <Async />
          </components.Presence>
        </template>`
      const { makeData, current } = track(
        v => v && v.name,
        vapor => ({ vaporAsync: own && vapor }),
      )
      await renderParity(
        srcs,
        makeData,
        async (data, root) => {
          const log = current()
          expect(log).toEqual(['loading'])
          await new Promise(r => setTimeout(r))
          expect(root.textContent).toBe('failed')
          expect(log).toEqual(['loading', null])
        },
        { Presence, Loading: exposing('loading'), Failed: exposing('failed') },
      )
    },
  )

  test('keeps following an async component root whose own ref changes while it loads', async () => {
    const { makeData, current } = track(v => v && v.name, { own: () => {} })
    await renderParity(
      {
        App: `<script setup>
          import { defineAsyncComponent } from 'vue'
          const data = _data; const components = _components
          const Async = defineAsyncComponent(() => data.value.load())
        </script>
        <template>
          <components.Presence :on-ref="data.onRef">
            <Async :ref="data.own" />
          </components.Presence>
        </template>`,
      },
      () => {
        const data = makeData()
        let loaded!: (comp: any) => void
        const loading = new Promise(r => (loaded = r))
        ;(data.value as any).load = () => loading
        ;(data.value as any).loaded = loaded
        return data
      },
      async data => {
        const log = current()
        const own = vi.fn()
        data.value.own = own
        await nextTick()
        data.value.loaded(exposing('child'))
        await new Promise(r => setTimeout(r))
        expect(own.mock.lastCall![0].name).toBe('child')
        expect(log).toEqual(['child'])
      },
      { Presence },
    )
  })

  test.each([
    ['added back', true],
    ['first added', false],
  ])(
    'leaves an error component showing without the ref when it is %s',
    async (_, initially) => {
      const { makeData, current } = track(v => v && v.name)
      await renderParity(
        {
          App: `<script setup>
            import { defineAsyncComponent, onErrorCaptured } from 'vue'
            const data = _data; const components = _components
            const Async = defineAsyncComponent({
              loader: () => data.value.load(),
              loadingComponent: components.Loading,
              errorComponent: components.Failed,
              delay: 0,
            })
            onErrorCaptured(() => false)
          </script>
          <template>
            <components.Presence :on-ref="data.onRef">
              <Async />
            </components.Presence>
          </template>`,
        },
        () => {
          const data = makeData() as any
          let fail!: (err: Error) => void
          const loading = new Promise((_, reject) => (fail = reject))
          data.value.load = () => loading
          data.value.fail = fail
          data.value.ref = data.value.onRef
          if (!initially) data.value.onRef = null
          return data
        },
        async (data, root) => {
          const log = current()
          expect(log).toEqual(initially ? ['loading'] : [])
          data.value.onRef = null
          await nextTick()
          data.value.fail(new Error('failed'))
          await new Promise(r => setTimeout(r))
          expect(root.textContent).toBe('failed')
          const calls = log.length
          data.value.onRef = data.value.ref
          await nextTick()
          expect(log.length).toBe(calls)
        },
        { Presence, Loading: exposing('loading'), Failed: exposing('failed') },
      )
    },
  )

  test('sets an inline function ref again on each owner render', async () => {
    const logs: any[][] = []
    let rerender!: () => void
    const Consumer = defineComponent({
      setup(_, { slots }) {
        const n = ref(0)
        rerender = () => n.value++
        const log: any[] = []
        logs.push(log)
        return () => {
          n.value
          return h(slots.default!()[0], {
            ref: (v: any) => log.push(v && v.tagName),
          })
        }
      },
    })
    await renderParity(
      {
        App: `<template>
          <components.Consumer>
            <button>a</button>
          </components.Consumer>
        </template>`,
      },
      () => ref({}),
      async () => {
        rerender()
        await nextTick()
      },
      { Consumer },
    )
    expect(logs[0]).toEqual(['BUTTON', 'BUTTON', null])
    expect(logs[1]).toEqual(logs[0])
  })

  test('updates merged refs and clears them on unmount', async () => {
    const targets = shallowRef<Element[]>([])
    const onRef = vi.fn()
    const Consumer = defineComponent({
      setup(_, { slots }) {
        return () =>
          cloneVNode(
            h(slots.default!()[0], { ref: targets, ref_for: true }),
            { ref: onRef },
            true,
          )
      },
    })
    await renderParity(
      {
        App: `<template>
          <components.Consumer>
            <button v-if="data.show">a</button><a v-else>b</a>
          </components.Consumer>
        </template>`,
      },
      () => ref({ show: true }),
      async (data, root) => {
        await nextTick()
        expect(targets.value).toEqual([root.firstElementChild])
        data.value.show = false
        await nextTick()
        expect(targets.value).toEqual([root.firstElementChild])
        expect(onRef).toHaveBeenLastCalledWith(root.firstElementChild, {})
      },
      { Consumer },
    )
    expect(targets.value).toEqual([])
    expect(onRef).toHaveBeenLastCalledWith(null, {})
  })

  test('updates function refs while a suspense branch is pending', async () => {
    await renderParity(
      {
        Pending: `<script setup>
          const data = _data
          await data.value.pending()
        </script>
        <template>
          <i>ready</i>
        </template>`,
        App: `<template>
          <Suspense>
            <div>
              <components.Presence :on-ref="data.onRef">
                <button v-if="data.show">a</button><a v-else>b</a>
              </components.Presence>
              <components.Pending />
            </div>
          </Suspense>
        </template>`,
      },
      () => {
        let resolve!: () => void
        const pending = new Promise<void>(r => (resolve = r))
        return ref({
          show: true,
          pending: () => pending,
          resolve,
          onRef: vi.fn(),
        })
      },
      async data => {
        expect(data.value.onRef.mock.lastCall[0].tagName).toBe('BUTTON')
        data.value.show = false
        await nextTick()
        expect(data.value.onRef.mock.lastCall[0].tagName).toBe('A')
        data.value.resolve()
        await new Promise(r => setTimeout(r))
      },
      { Presence },
    )
  })
})

describe('vdom child root replaced without a parent update', () => {
  test('re-resolve vapor custom directive', async () => {
    const teardown = vi.fn()
    const dir: VaporDirective = vi.fn(() => teardown)
    const ok = ref(true)
    const Inner = defineComponent({
      setup() {
        return () => (ok.value ? h('div') : h('span'))
      },
    })
    const VDomChild = defineComponent({
      setup() {
        return () => h(Inner)
      },
    })
    const App = compile(
      `<template><components.VDomChild v-custom /></template>`,
      ref(null),
      { VDomChild },
    )
    App.directives = { custom: dir }

    const { host } = define(App as any).render()
    expect(dir).toHaveBeenCalledOnce()

    ok.value = false
    await nextTick()
    expect(host.innerHTML).toBe('<span></span>')
    expect(teardown).toHaveBeenCalledOnce()
    expect(dir).toHaveBeenCalledTimes(2)
    expect(dir).toHaveBeenLastCalledWith(
      host.firstElementChild,
      undefined,
      undefined,
      undefined,
    )
  })

  test('v-for inserts before a resolved async root', async () => {
    let resolve!: (comp: any) => void
    const AsyncChild = defineAsyncComponent(
      () => new Promise<any>(r => (resolve = r)),
    )
    const VDomChild = defineComponent({
      props: ['id'],
      setup(props) {
        return () => h(AsyncChild, { id: props.id })
      },
    })
    const data = ref({ list: ['b', 'a'] })
    const App = compile(
      `<template>
        <components.VDomChild v-for="id in data.list" :key="id" :id="id" />
      </template>`,
      data,
      { VDomChild },
    )

    const { host } = define(App as any).render()
    resolve(
      defineComponent({
        props: ['id'],
        setup(props) {
          return () => h('div', props.id)
        },
      }),
    )
    await new Promise(r => setTimeout(r))
    expect(host.innerHTML).toBe('<div>b</div><div>a</div><!--for-->')

    data.value.list = ['c', 'b', 'a']
    await nextTick()
    expect(host.innerHTML).toBe(
      '<div>c</div><div>b</div><div>a</div><!--for-->',
    )
  })

  test('v-for moves and inserts around a resolved Suspense root', async () => {
    const resolvers: (() => void)[] = []
    const AsyncChild = defineComponent({
      props: ['id'],
      async setup(props) {
        await new Promise<void>(r => resolvers.push(r))
        return () => h('div', props.id)
      },
    })
    const VDomChild = defineComponent({
      props: ['id'],
      setup(props) {
        return () =>
          h(Suspense, null, {
            default: () => h(AsyncChild, { id: props.id }),
            fallback: () => h('span', props.id),
          })
      },
    })
    const data = ref({ list: ['a', 'b'] })
    const App = compile(
      `<template>
        <components.VDomChild v-for="id in data.list" :key="id" :id="id" />
      </template>`,
      data,
      { VDomChild },
    )

    const { host } = define(App as any).render()
    resolvers.forEach(r => r())
    await new Promise(r => setTimeout(r))
    expect(host.innerHTML).toBe('<div>a</div><div>b</div><!--for-->')

    data.value.list = ['b', 'x', 'a']
    await nextTick()
    expect(host.innerHTML).toBe(
      '<div>b</div><span>x</span><div>a</div><!--for-->',
    )
  })

  test('v-for inserts while a Suspense root is pending again', async () => {
    const ok = ref(true)
    const pending = reactive(new Set<string>())
    const Never = defineComponent({
      async setup() {
        await new Promise(() => {})
        return () => h('i')
      },
    })
    const Inner = defineComponent({
      props: ['id'],
      setup(props) {
        return () => (ok.value ? h('div', props.id) : h('p', props.id))
      },
    })
    const VDomChild = defineComponent({
      props: ['id'],
      setup(props) {
        return () =>
          h(Suspense, null, {
            default: () =>
              pending.has(props.id) ? h(Never) : h(Inner, { id: props.id }),
          })
      },
    })
    const data = ref({ list: ['a', 'b'] })
    const App = compile(
      `<template>
        <components.VDomChild v-for="id in data.list" :key="id" :id="id" />
      </template>`,
      data,
      { VDomChild },
    )
    const { host } = define(App as any).render()
    expect(host.innerHTML).toBe('<div>a</div><div>b</div><!--for-->')
    pending.add('b')
    await nextTick()
    expect(host.innerHTML).toBe('<div>a</div><div>b</div><!--for-->')
    ok.value = false
    await nextTick()
    expect(host.innerHTML).toBe('<p>a</p><p>b</p><!--for-->')
    data.value.list = ['a', 'x', 'b']
    await nextTick()
    expect(host.innerHTML).toBe('<p>a</p><p>x</p><p>b</p><!--for-->')
  })
})

describe('vdom slot of a vnode made outside a render function', () => {
  test.each([
    ['<slot />', true],
    ['<slot />', false],
    ['<div><slot /></div>', true],
    ['<div><slot /></div>', false],
  ])('sets a ref in the content of %s (__DEV__: %s)', (template, dev) => {
    const Comp = compile(`<template>${template}</template>`, ref())
    const el = ref<HTMLElement | null>(null)
    const vnode = h(Comp, null, {
      default: () => h('span', { ref: el }, 'slot'),
    })
    __DEV__ = dev
    try {
      const { host } = define({ render: () => vnode }).render()
      expect(el.value).toBeInstanceOf(HTMLSpanElement)
      expect(el.value).toBe(host.querySelector('span'))
    } finally {
      __DEV__ = true
    }
  })

  test('gives the content to the component that renders the outlet', () => {
    const Child = defineComponent({
      setup(_, { slots }) {
        return () => h('section', slots.default!())
      },
    })
    const Comp = compile(
      `<template><components.Child><slot /></components.Child></template>`,
      ref(),
      { Child },
    )
    const vnode = h(Comp, null, { default: () => h('span', { ref: 'el' }) })
    const { host } = define({ render: () => vnode }).render()
    expect(vnode.component!.refs.el).toBeInstanceOf(HTMLSpanElement)
    expect(vnode.component!.refs.el).toBe(host.querySelector('span'))
  })
})

// vdom places a sibling entering before the next vnode's `el`, and a keyed
// row moving before it: a vapor component vnode whose root is not a single
// element starts on a node of its own, like a vdom Fragment.
describe('a vapor component in vdom starts on a node of its own', () => {
  const withLabel = (content: string) => `
    <script setup>
      const data = _data
      const components = _components
      defineProps({ label: String })
    </script>
    <template>${content}</template>`
  const Item = withLabel(`<b>{{ label }}</b><i>.</i>`)
  const rows = (attrs = '') =>
    `<components.Item v-for="label in data.list" :key="label" :label="label" ${attrs} />`
  const list = (content: string) => `<template><div>${content}</div></template>`
  // the `el` of each row mounted
  const tracked = (list: string[]) => {
    const els: Node[] = []
    return { list, els, mounted: (vnode: VNode) => els.push(vnode.el as Node) }
  }
  const html = (labels: string[], row = (l: string) => `<b>${l}</b><i>.</i>`) =>
    `<div>${labels.map(row).join('')}</div>`

  test.each([
    ['added before the others', ['b', 'c'], ['a', 'b', 'c']],
    ['reversed', ['a', 'b', 'c'], ['c', 'b', 'a']],
    ['removed from the middle', ['a', 'b', 'c'], ['a', 'c']],
    ['shuffled', ['a', 'b', 'c', 'd', 'e'], ['d', 'b', 'e', 'a', 'c']],
  ])('rows %s', async (_, initial, updated) => {
    const seen = await parity(
      { Item, App: list(rows('@vue:mounted="data.mounted"')) },
      ['Item'],
      () => tracked(initial),
      [
        data => (data.value.list = updated),
        data => (data.value.list = []),
        // removed with its row
        data =>
          data.value.els.forEach((el: Node) =>
            expect(el.parentNode).toBeNull(),
          ),
      ],
    )
    expect(seen[1]).toBe(html(updated))
    expect(seen[2]).toBe('<div></div>')
  })

  // its root changes between one element, another element and more nodes
  const Inner = withLabel(`
    <template v-if="data.multi"><b>{{ label }}</b><i>.</i></template>
    <p v-else-if="data.p">{{ label }}</p>
    <b v-else>{{ label }}</b>`)
  const child = withLabel(`<components.Inner :label="label" />`)
  test.each([
    ['its own root', { Item: Inner }, ['Item'], ''],
    [
      'the root of a vapor child',
      { Inner, Item: child },
      ['Inner', 'Item'],
      '',
    ],
    [
      'the first root of a vapor child',
      { Inner, Item: withLabel(`<components.Inner :label="label" /><u>!</u>`) },
      ['Inner', 'Item'],
      '<u>!</u>',
    ],
    [
      'its root, as the root of a vdom component',
      { Inner, Item: child },
      ['Inner'],
      '',
    ],
  ])('rows whose root changes: %s', async (_, srcs, vaporOnes, tail) => {
    const seen = await parity(
      { ...srcs, App: list(rows()) },
      vaporOnes,
      () => ({ list: ['c'], multi: false, p: false }),
      [
        // before a root element, then the root grows more nodes
        data => data.value.list.unshift('b'),
        data => (data.value.multi = true),
        data => data.value.list.unshift('a'),
        data => data.value.list.reverse(),
        data => (data.value.multi = false),
        data => data.value.list.unshift('d'),
        // another element
        data => (data.value.p = true),
        data => data.value.list.unshift('e'),
        data => (data.value.multi = true),
        data => data.value.list.reverse(),
      ],
    )
    const row = (l: string) => `<b>${l}</b><i>.</i>${tail}`
    expect(seen[4]).toBe(html(['c', 'b', 'a'], row))
    expect(seen[10]).toBe(html(['a', 'b', 'c', 'd', 'e'], row))
  })

  test('rows deactivated and activated by KeepAlive', async () => {
    // stored and restored with its row
    const startsRow = (data: any) =>
      data.value.els.forEach((el: Node) =>
        expect(el.nextSibling!.nodeName).toBe('B'),
      )
    const seen = await parity(
      {
        Item,
        App: list(`
          <KeepAlive v-for="label in data.list" :key="label">
            <components.Item v-if="data.show" :label="label" @vue:mounted="data.mounted" />
          </KeepAlive>`),
      },
      ['Item'],
      () => ({ ...tracked(['b', 'c']), show: true }),
      [
        data => (data.value.show = false),
        startsRow,
        data => (data.value.show = true),
        startsRow,
        data => data.value.list.unshift('a'),
        data => data.value.list.reverse(),
        data => (data.value.list = []),
      ],
    )
    expect(seen[1]).toBe('<div></div>')
    expect(seen[6]).toBe(html(['c', 'b', 'a']))
  })

  test.each([
    [
      'leaving and entering before keyed rows',
      `<Transition :css="false">
        <components.Item v-if="data.show" label="t" />
      </Transition>
      ${rows()}`,
    ],
    [
      'out-in, in keyed rows',
      `<template v-for="label in data.list" :key="label">
        <Transition mode="out-in" :css="false">
          <components.Item :key="data.show + label" :label="label" />
        </Transition>
      </template>`,
    ],
  ])('rows with a Transition: %s', async (_, content) => {
    await parity(
      { Item, App: list(content) },
      ['Item'],
      () => ({ list: ['b'], show: true }),
      [
        data => (data.value.show = false),
        data => data.value.list.unshift('a'),
        data => (data.value.show = true),
        data => data.value.list.reverse(),
      ],
    )
    expect(
      'Component inside <Transition> renders non-element root node that cannot be animated',
    ).toHaveBeenWarned()
  })

  test('rows removed with a vdom fragment around them', async () => {
    const seen = await parity(
      {
        Item,
        App: list(`
          <template v-if="data.show">${rows('@vue:mounted="data.mounted"')}</template>
          <u>end</u>`),
      },
      ['Item'],
      () => ({ ...tracked(['a', 'b']), show: true }),
      [
        data => (data.value.show = false),
        data =>
          data.value.els.forEach((el: Node) =>
            expect(el.parentNode).toBeNull(),
          ),
        data => (data.value.show = true),
        data => data.value.list.reverse(),
      ],
    )
    expect(seen[4]).toBe(
      '<div><b>b</b><i>.</i><b>a</b><i>.</i><u>end</u></div>',
    )
  })

  test.each([
    ['as a row', (row: string) => `<b>${row}</b><i>.</i>`, false],
    // its root element replaces the start node once setup resolves
    [
      'as the root of a vdom row, with one root element',
      (row: string) => `<b>${row}</b>`,
      true,
    ],
  ])('rows with an async setup under Suspense, %s', async (_, row, wrapped) => {
    const data = ref({ list: ['b', 'c'] })
    const components: Record<string, any> = {}
    components.Item = compile(
      `<script setup vapor>
        defineProps({ label: String })
        await Promise.resolve()
      </script>
      <template>${row('{{ label }}')}</template>`,
      data,
      components,
    )
    if (wrapped) {
      components.Row = compile(
        withLabel(`<components.Item :label="label" />`),
        data,
        components,
        { vapor: false },
      )
    }
    const App = compile(
      `${vdomScript}<template><Suspense><div>
        <components.${wrapped ? 'Row' : 'Item'} v-for="label in data.list" :key="label" :label="label" />
      </div></Suspense></template>`,
      data,
      components,
      { vapor: false },
    )
    const root = document.createElement('div')
    createApp(App).use(vaporInteropPlugin).mount(root)
    const settled = async () => {
      await new Promise(r => setTimeout(r))
      return stripAnchors(root.innerHTML)
    }
    expect(await settled()).toBe(html(['b', 'c'], row))
    data.value.list.unshift('a')
    expect(await settled()).toBe(html(['a', 'b', 'c'], row))
    data.value.list.reverse()
    expect(await settled()).toBe(html(['c', 'b', 'a'], row))
  })

  describe('vdom rows of a vapor list', () => {
    const Row = withLabel(
      `<components.Item :label="label" @vue:mounted="data.mounted" />`,
    )

    test('in a vapor slot', async () => {
      const seen = await parity(
        {
          Item,
          Row,
          List: list(
            `<slot v-for="label in data.list" :key="label" :label="label" />`,
          ),
          App: `<template>
            <components.List v-slot="{ label }"><components.Row :label="label" /></components.List>
          </template>`,
        },
        ['Item', 'List'],
        () => tracked(['a', 'b', 'c']),
        [
          data => data.value.list.reverse(),
          // moved with its row
          data =>
            data.value.els.forEach((el: Node) =>
              expect(el.nextSibling!.nodeName).toBe('B'),
            ),
          data => (data.value.list = []),
          data =>
            data.value.els.forEach((el: Node) =>
              expect(el.parentNode).toBeNull(),
            ),
        ],
      )
      expect(seen[1]).toBe(html(['c', 'b', 'a']))
      expect(seen[3]).toBe('<div></div>')
    })

    // the vapor list keeps the nodes of a vdom row from when it rendered
    test('in a vapor v-for, with a root that changes', async () => {
      await parity(
        {
          Item: Inner,
          Row,
          List: list(
            `<components.Row v-for="label in data.list" :key="label" :label="label" />`,
          ),
          App: `<template><components.List /></template>`,
        },
        ['Item', 'List'],
        () => ({ ...tracked(['a', 'b', 'c']), multi: false, p: false }),
        [
          data => (data.value.multi = true),
          data => data.value.list.reverse(),
          data => data.value.list.splice(1, 1),
          data => (data.value.multi = false),
          data => data.value.list.reverse(),
          data => (data.value.list = []),
        ],
      )
    })
  })
})

describe('interop root el', () => {
  test.each([
    ['VDOM', false],
    ['VDOM', true],
    ['Vapor', false],
    ['Vapor', true],
  ] as const)(
    'self update follows the root (%s app, Suspense: %s)',
    async (mode, suspense) => {
      const capture = vi.fn()
      const inner = vi.fn()
      const updated = vi.fn()
      const data = ref({ capture, inner, updated })
      const Part = compile(
        `<script setup>
        import { ref } from 'vue'
        const show = ref(true)
      </script><template>
        <div v-if="show" @click="show = false">one</div>
        <span v-else @click="show = true">two</span>
      </template>`,
        data,
      )
      const Inner = compile(
        `<script setup>
        import { onUpdated } from 'vue'
        const components = _components
        onUpdated(_data.value.updated)
      </script><template>${suspense ? '<Suspense><components.Part /></Suspense>' : '<components.Part />'}</template>`,
        data,
        { Part },
        { vapor: false },
      )
      const Wrapper = compile(
        `<script setup>
        import { onUpdated } from 'vue'
        const data = _data
        const components = _components
        onUpdated(data.value.updated)
      </script><template><components.Inner :ref="data.inner" /></template>`,
        data,
        { Inner },
        { vapor: false },
      )
      const App = compile(
        `<script setup>const data = _data; const components = _components</script>
        <template><main><components.Wrapper :ref="data.capture" /><i>tail</i></main></template>`,
        data,
        { Wrapper },
        { vapor: mode === 'Vapor' },
      )
      const container = document.createElement('div')
      const app = (mode === 'Vapor' ? createVaporApp : createApp)(App)
      app.use(vaporInteropPlugin).mount(container)
      try {
        const main = container.querySelector('main')!
        const tail = container.querySelector('i')!
        const vm = inner.mock.calls[0][0]
        expect(capture.mock.calls[0][0].$el).toBe(
          container.querySelector('div'),
        )
        expect(vm.$el).toBe(container.querySelector('div'))
        for (const [from, to] of [
          ['div', 'span'],
          ['span', 'div'],
        ]) {
          container.querySelector<HTMLElement>(from)!.click()
          await nextTick()
          const el = container.querySelector(to)!
          expect(el).not.toBeNull()
          expect.soft(capture.mock.calls[0][0].$el).toBe(el)
          expect.soft(vm.$el).toBe(el)
          expect.soft(vm.$.subTree.el).toBe(el)
          if (suspense)
            expect.soft(vm.$.subTree.suspense.activeBranch.el).toBe(el)
          expect(container.querySelector('main')).toBe(main)
          expect(container.querySelector('i')).toBe(tail)
        }
        expect(updated).not.toHaveBeenCalled()
      } finally {
        app.unmount()
      }
    },
  )

  // the outlet's `bm` hook sets the vnode's el to the fallback before the
  // update ends: the vdom components above must still follow it
  test('a vdom Transition over a forwarding vapor component follows its fallback root', async () => {
    const capture = vi.fn()
    const data = ref({ capture, show: false })
    const Outer = compile(
      `<template><slot><div class="fallback">fb</div></slot></template>`,
      data,
    )
    const Mid = compile(
      `<template><components.Outer><slot /></components.Outer></template>`,
      data,
      { Outer },
    )
    const Wrapper = compile(
      `<script setup>const data = _data; const components = _components</script>
      <template>
        <Transition :css="false">
          <components.Mid><span v-if="data.show">c</span></components.Mid>
        </Transition>
      </template>`,
      data,
      { Mid },
      { vapor: false },
    )
    const App = compile(
      `<script setup>const data = _data; const components = _components</script>
      <template><main><components.Wrapper :ref="data.capture" /></main></template>`,
      data,
      { Wrapper },
      { vapor: false },
    )
    const container = document.createElement('div')
    const app = createApp(App).use(vaporInteropPlugin)
    app.mount(container)
    const vm = capture.mock.calls[0][0]
    expect(container.querySelector('.fallback')).not.toBeNull()
    expect(vm.$el).toBe(vm.$.subTree.component.subTree.el)
    expect(vm.$.subTree.el).toBe(vm.$el)

    data.value.show = true
    await nextTick()
    expect(container.querySelector('.fallback')).toBeNull()
    expect(vm.$el).toBe(vm.$.subTree.component.subTree.el)

    data.value.show = false
    await nextTick()
    expect(container.querySelector('.fallback')).not.toBeNull()
    expect(vm.$el).toBe(vm.$.subTree.component.subTree.el)
    expect(vm.$.subTree.el).toBe(vm.$el)
    app.unmount()
  })

  test.each(['VDOM', 'Vapor'] as const)(
    'sync vapor root forwarding to async vapor child updates ancestors (%s app)',
    async mode => {
      const capture = vi.fn()
      let resolve!: () => void
      const data = ref({
        capture,
        wait: new Promise<void>(r => {
          resolve = r
        }),
      })
      const Leaf = compile(
        `<script setup>await _data.value.wait</script>
        <template><div>leaf</div></template>`,
        data,
      )
      const Part = compile(`<template><components.Leaf /></template>`, data, {
        Leaf,
      })
      const Wrapper = compile(
        `<script setup>const components = _components</script>
        <template><components.Part /></template>`,
        data,
        { Part },
        { vapor: false },
      )
      const App = compile(
        `<script setup>const data = _data; const components = _components</script>
        <template>
          <Suspense>
            <section>
              <components.Wrapper :ref="data.capture" />
            </section>
          </Suspense>
        </template>`,
        data,
        { Wrapper },
        { vapor: mode === 'Vapor' },
      )
      const container = document.createElement('div')
      const app = (mode === 'Vapor' ? createVaporApp : createApp)(App)
      app.use(vaporInteropPlugin).mount(container)
      try {
        resolve()
        await new Promise(r => setTimeout(r))
        await nextTick()
        const div = container.querySelector('section > div')
        expect(div).not.toBeNull()
        expect(capture.mock.calls[0][0].$el).toBe(div)
      } finally {
        app.unmount()
      }
    },
  )
})

describe('function ref of vapor content removed by a vdom component', () => {
  function mountTree(App: any) {
    const app = createApp(App).use(vaporInteropPlugin)
    app.mount(document.createElement('div'))
    return app
  }

  test('a vapor child', async () => {
    const id = ref(1)
    const show = ref(true)
    const setRef = vi.fn()
    const updated = vi.fn()
    const data = shallowRef({ id, show, setRef, updated })
    const Child = compile(
      `<script setup vapor>
        const { id, setRef } = _data.value
      </script>
      <template>
        <span :ref="el => setRef(id, el)" />
      </template>`,
      data,
    )
    const App = compile(
      `<script setup>
        import { onUpdated } from 'vue'
        const { Child } = _components
        const { show, updated } = _data.value
        onUpdated(updated)
      </script>
      <template>
        <div><Child v-if="show" /></div>
      </template>`,
      data,
      { Child },
      { vapor: false },
    )
    const app = mountTree(App)
    show.value = false
    await nextTick()
    expect(setRef).toHaveBeenLastCalledWith(1, null)
    expect(updated).toHaveBeenCalledTimes(1)

    id.value++
    await nextTick()
    expect(updated).toHaveBeenCalledTimes(1)
    app.unmount()
  })

  test('a vapor slot', async () => {
    const id = ref(1)
    const show = ref(true)
    const setRef = vi.fn()
    const updated = vi.fn()
    const data = shallowRef({ id, show, setRef, updated })
    const Child = compile(
      `<script setup>
        import { onUpdated } from 'vue'
        const { show, updated } = _data.value
        onUpdated(updated)
      </script>
      <template>
        <div><slot v-if="show" /></div>
      </template>`,
      data,
      {},
      { vapor: false },
    )
    const App = compile(
      `<script setup vapor>
        const { Child } = _components
        const { id, setRef } = _data.value
      </script>
      <template>
        <Child>
          <span :ref="el => setRef(id, el)" />
        </Child>
      </template>`,
      data,
      { Child },
    )
    const app = mountTree(App)
    show.value = false
    await nextTick()
    expect(setRef).toHaveBeenLastCalledWith(1, null)
    expect(updated).toHaveBeenCalledTimes(1)

    id.value++
    await nextTick()
    expect(updated).toHaveBeenCalledTimes(1)
    app.unmount()
  })

  test('a vapor slot replaced by another', async () => {
    const id = ref(1)
    const first = ref(true)
    const setRef = vi.fn()
    const updated = vi.fn()
    const data = shallowRef({ id, first, setRef, updated })
    const Child = compile(
      `<script setup>
        import { onUpdated } from 'vue'
        const { updated } = _data.value
        onUpdated(updated)
      </script>
      <template>
        <div><slot /></div>
      </template>`,
      data,
      {},
      { vapor: false },
    )
    const App = compile(
      `<script setup vapor>
        const { Child } = _components
        const { id, first, setRef } = _data.value
      </script>
      <template>
        <Child>
          <template v-if="first" #default>
            <span :ref="el => setRef(id, el)" />
          </template>
          <template v-else #default>
            <p />
          </template>
        </Child>
      </template>`,
      data,
      { Child },
    )
    const app = mountTree(App)
    first.value = false
    await nextTick()
    expect(setRef).toHaveBeenLastCalledWith(1, null)
    updated.mockClear()

    id.value++
    await nextTick()
    expect(updated).not.toHaveBeenCalled()
    app.unmount()
  })
})

test('delivers extra props once when a dynamic vnode and its props update together', async () => {
  const seen = vi.fn()
  const Child = defineComponent({
    props: ['item'],
    setup(props) {
      watch(() => props.item, seen, { flush: 'sync' })
      return () => h('p', props.item.label)
    },
  })
  await renderParity(
    {
      Wrap: `<script setup>
        import { h } from 'vue'
        const data = _data
        const Child = _components.Child
      </script>
      <template>
        <component :is="h(Child, { id: data.label })" :item="{ label: data.label }" />
      </template>`,
      App: `<template><components.Wrap /></template>`,
    },
    () => ref({ label: 'a' }),
    async (data, root) => {
      expect(root.textContent).toBe('a')
      seen.mockClear()
      data.value.label = 'b'
      await nextTick()
      expect(root.textContent).toBe('b')
      expect(seen).toHaveBeenCalledTimes(1)
    },
    { Child },
  )
})

test('injects Vapor child styles into a VDOM custom element shadow root', () => {
  const Child = compile('<template><span>child</span></template>', ref(null))
  const css = 'span { color: red; }'
  Child.styles = [css]
  const Host = defineCustomElement({
    configureApp(app) {
      app.use(vaporInteropPlugin)
    },
    render: () => h(Child),
  })
  customElements.define('vdom-with-vapor-child', Host)
  const host = new Host()
  document.body.appendChild(host)
  try {
    expect(host.shadowRoot!.querySelector('span')!.textContent).toBe('child')
    expect(host.shadowRoot!.querySelector('style')?.textContent).toBe(css)
  } finally {
    host.remove()
  }
})

test('tracks live VDOM grandchild root swap for lazy Vapor v-if anchor', async () => {
  const flag = ref(true)
  const ok = ref(true)
  const VdomLeaf = defineComponent({
    setup() {
      return () => (flag.value ? h('div', 'a') : h('span', 'b'))
    },
  })
  const VdomWrap = defineComponent({
    setup() {
      return () => h(VdomLeaf)
    },
  })
  const Child = compile(
    `<template><components.VdomWrap v-if="data.ok" /></template>`,
    ref({ ok }),
    { VdomWrap },
  )
  const App = compile(
    `<template><i>head</i><components.Child /><p>tail</p></template>`,
    ref(null),
    { Child },
  )
  const root = document.createElement('div')
  const app = createVaporApp(App).use(vaporInteropPlugin)
  app.mount(root)
  try {
    expect(root.innerHTML).toBe('<i>head</i><div>a</div><p>tail</p>')

    flag.value = false
    await nextTick()
    expect(root.innerHTML).toBe('<i>head</i><span>b</span><p>tail</p>')

    ok.value = false
    await nextTick()
    expect(root.innerHTML).toBe('<i>head</i><!--if--><p>tail</p>')

    ok.value = true
    await nextTick()
    expect(root.innerHTML).toBe('<i>head</i><span>b</span><!--if--><p>tail</p>')
  } finally {
    app.unmount()
  }
})

test('a nested component keeps its own root slot live inside a v-once outlet', async () => {
  const data = ref('a')
  const Outer = compile(`<template><div><slot v-once /></div></template>`, data)
  const Inner = compile(`<template><slot /></template>`, data)
  const App = compile(
    `<script setup>const data = _data; const components = _components</script>
    <template>
      <components.Outer>
        <b>{{ data }}</b>
        <components.Inner><i>{{ data }}</i></components.Inner>
      </components.Outer>
    </template>`,
    data,
    { Outer, Inner },
    { vapor: false },
  )
  const { html, app } = define(App).render()
  try {
    expect(html()).toBe('<div><b>a</b><i>a</i></div>')
    data.value = 'b'
    await nextTick()
    expect(html()).toBe('<div><b>a</b><i>b</i></div>')
  } finally {
    app.unmount()
  }
})

test.each(['App', 'Wrap'])(
  'a forwarded slot runs after its guard and evaluates props in its owner with a vdom %s',
  async vdom => {
    const seen = await parity(
      {
        Wrap: `<template><div><slot /></div></template>`,
        Forward: `<script setup>
          import { inject, provide } from 'vue'
          const components = _components
          const data = _data
          provide('source', 'inner')
          const read = () => inject('source', 'outer')
        </script>
        <template>
          <components.Wrap>
            <slot v-if="data.item" :id="data.item.id" :source="read()" />
          </components.Wrap>
        </template>`,
        App: `<template>
          <components.Forward v-slot="p">{{ p.source }}-{{ p.id }}</components.Forward>
        </template>`,
      },
      vdom === 'App' ? ['Forward', 'Wrap'] : ['App', 'Forward'],
      () => ({ item: { id: 1 } }),
      [
        data => data.value.item.id++,
        data => (data.value.item = null),
        data => (data.value.item = { id: 3 }),
      ],
    )
    expect(seen).toEqual([
      '<div>outer-1</div>',
      '<div>outer-2</div>',
      '<div></div>',
      '<div>outer-3</div>',
    ])
  },
)

describe('first interop render', () => {
  beforeEach(() => {
    vi.resetModules()
  })
  afterEach(() => {
    vi.resetModules()
  })

  test('unmounts a VDOM child first rendered in a nested v-if after mount', async () => {
    const { compile, runtimeDom, runtimeVapor } = await import('./_utils')
    const show = runtimeDom.ref(false)
    const watched = vi.fn()
    const unmounted = vi.fn()
    const Child = {
      setup() {
        runtimeDom.watch(show, watched)
        runtimeDom.onUnmounted(unmounted)
        return () => runtimeDom.h('p', 'child')
      },
    }
    const Parent = compile(
      `<template><div><components.Child v-if="data" /></div></template>`,
      show,
      { Child },
    )
    const host = document.createElement('div')
    const app = runtimeDom
      .createApp(Parent)
      .use(runtimeVapor.vaporInteropPlugin)
    app.mount(host)
    expect(host.textContent).toBe('')
    show.value = true
    await runtimeDom.nextTick()
    expect(host.textContent).toBe('child')
    app.unmount()
    show.value = false
    await runtimeDom.nextTick()
    expect(unmounted).toHaveBeenCalledOnce()
    expect(watched).not.toHaveBeenCalled()
  })

  test('mounts a preloaded VDOM component through a Vapor async wrapper', async () => {
    const { compile, runtimeDom, runtimeVapor } = await import('./_utils')
    const Child = compile(
      `<script setup>defineProps(['msg'])</script><template><p>{{ msg }}</p></template>`,
      runtimeDom.ref(),
      {},
      { vapor: false },
    )
    const Async = runtimeVapor.defineVaporAsyncComponent(async () => Child)
    await Async.__asyncLoader!()
    const host = document.createElement('div')
    const app = runtimeDom
      .createApp({ render: () => runtimeDom.h(Async, { msg: 'ready' }) })
      .use(runtimeVapor.vaporInteropPlugin)
    app.mount(host)
    try {
      expect(host.textContent).toBe('ready')
    } finally {
      app.unmount()
    }
  })

  test('keeps a Vapor slot root hidden by v-show on a VDOM wrapper', async () => {
    const { compile, runtimeDom, runtimeVapor } = await import('./_utils')
    const first = runtimeDom.ref(true)
    const OnlyChild = runtimeDom.defineComponent({
      setup(_, { slots }) {
        return () => slots.default!()[0]
      },
    })
    const App = compile(
      `<template>
        <components.OnlyChild v-show="false">
          <span v-if="data">first</span><p v-else>second</p>
        </components.OnlyChild>
      </template>`,
      first,
      { OnlyChild },
    )
    const host = document.createElement('div')
    const app = runtimeDom.createApp(App).use(runtimeVapor.vaporInteropPlugin)
    app.mount(host)
    try {
      if (__DEV__) {
        expect(
          'v-show used on component with non-single-element root node',
        ).toHaveBeenWarned()
      }
      expect(host.querySelector('span')!.style.display).toBe('none')
      first.value = false
      await runtimeDom.nextTick()
      expect(host.querySelector('p')!.style.display).toBe('none')
    } finally {
      app.unmount()
    }
  })

  test('runs leave transition for a kept-alive Vapor wrapper rendering a VDOM child on first mount', async () => {
    const { compile, runtimeDom, runtimeVapor } = await import('./_utils')
    const show = runtimeDom.ref(true)
    const onLeave = vi.fn((_el: Element, done: () => void) => done())
    const VdomChild = runtimeDom.defineComponent({
      setup() {
        return () => runtimeDom.h('div', 'child')
      },
    })
    const VaporWrapper = compile(
      `<template><components.VdomChild /></template>`,
      runtimeDom.ref(),
      { VdomChild },
    )
    const App = runtimeDom.defineComponent({
      setup() {
        return () =>
          runtimeDom.h(
            runtimeDom.Transition,
            { css: false, onLeave },
            {
              default: () =>
                show.value
                  ? runtimeDom.h(runtimeDom.KeepAlive, null, {
                      default: () => runtimeDom.h(VaporWrapper, { key: 'a' }),
                    })
                  : runtimeDom.createCommentVNode('v-if', true),
            },
          )
      },
    })
    const host = document.createElement('div')
    const app = runtimeDom.createApp(App).use(runtimeVapor.vaporInteropPlugin)
    app.mount(host)
    try {
      expect(host.textContent).toBe('child')
      show.value = false
      await runtimeDom.nextTick()
      expect(onLeave).toHaveBeenCalledOnce()
    } finally {
      app.unmount()
    }
  })

  test.each([true, false])(
    'does not leak scope disposal tracking into VDOM parent render effect when unmounting Vapor child (__DEV__: %s)',
    async dev => {
      const enabled = ref(true)
      const external = ref(0)
      const watchSource = ref(0)
      let parentRenders = 0

      const vLog: VaporDirective = () => {
        onScopeDispose(() => {
          void external.value
        })
        watch(
          watchSource,
          (_v, _o, onCleanup) => {
            onCleanup(() => {
              void external.value
            })
          },
          { immediate: true },
        )
      }

      const Leaf = compile(`<template><span>leaf</span></template>`, ref())
      const Panel = compile(
        `<template><components.Leaf v-log /></template>`,
        ref(),
        { Leaf },
      )
      Panel.directives = { log: vLog }

      const App = defineComponent({
        setup() {
          return () => {
            parentRenders++
            return h('section', [enabled.value ? h(Panel) : null])
          }
        },
      })

      const host = document.createElement('div')
      const app = createApp(App).use(vaporInteropPlugin)
      __DEV__ = dev
      try {
        app.mount(host)
        expect(parentRenders).toBe(1)

        enabled.value = false
        await nextTick()
        expect(parentRenders).toBe(2)

        external.value++
        await nextTick()
        expect(parentRenders).toBe(2)
      } finally {
        app.unmount()
        __DEV__ = true
      }
    },
  )

  test.each([true, false])(
    'does not leak scope disposal tracking into VDOM parent render effect when unmounting Vapor slot (__DEV__: %s)',
    async dev => {
      const enabled = ref(true)
      const external = ref(0)
      const watchSource = ref(0)
      let gateUpdates = 0

      const vLog: VaporDirective = () => {
        onScopeDispose(() => {
          void external.value
        })
        watch(
          watchSource,
          (_v, _o, onCleanup) => {
            onCleanup(() => {
              void external.value
            })
          },
          { immediate: true },
        )
      }

      const Gate = defineComponent({
        setup(_, { slots }) {
          onUpdated(() => {
            gateUpdates++
          })
          return () =>
            h('main', [enabled.value ? renderSlot(slots, 'default') : null])
        },
      })
      const Leaf = compile(`<template><span>leaf</span></template>`, ref())
      const App = compile(
        `<template><components.Gate><components.Leaf v-log /></components.Gate></template>`,
        ref(),
        { Gate, Leaf },
      )
      App.directives = { log: vLog }

      const host = document.createElement('div')
      const app = createVaporApp(App).use(vaporInteropPlugin)
      __DEV__ = dev
      try {
        app.mount(host)
        expect(gateUpdates).toBe(0)

        enabled.value = false
        await nextTick()
        expect(gateUpdates).toBe(1)

        external.value++
        await nextTick()
        expect(gateUpdates).toBe(1)
      } finally {
        app.unmount()
        __DEV__ = true
      }
    },
  )
})

test('unmounts the exposed vapor slot in a memoized fragment after switching consumers', async () => {
  const unmounted = vi.fn()
  const data = ref({ manual: false, ver: 0, unmounted })
  const setup =
    '<script setup>const data = _data; const components = _components</script>'
  const Template = compile(
    `${setup}<template><slot /></template>`,
    data,
    {},
    { vapor: false },
  )
  const Manual = defineComponent({
    setup(_, { slots }) {
      return () => slots.default!()
    },
  })
  const Wrapper = compile(
    `${setup}<template>
      <component :is="data.manual ? components.Manual : components.Template">
        <template v-for="n in 1" :key="n" v-memo="[data.ver]">
          <slot /><i />
        </template>
      </component>
    </template>`,
    data,
    { Manual, Template },
    { vapor: false },
  )
  const Leaf = compile(
    `<script setup vapor>
      import { onUnmounted } from 'vue'
      onUnmounted(_data.value.unmounted)
    </script>
    <template><span>leaf</span></template>`,
    data,
  )
  const App = compile(
    '<template><components.Wrapper><components.Leaf /></components.Wrapper></template>',
    data,
    { Wrapper, Leaf },
  )
  const root = document.createElement('div')
  const app = createVaporApp(App).use(vaporInteropPlugin)
  app.mount(root)
  try {
    expect(root.textContent).toBe('leaf')
    data.value.manual = true
    await nextTick()
    expect(root.textContent).toBe('leaf')
    expect(unmounted).toHaveBeenCalledTimes(1)
    data.value.manual = false
    await nextTick()
    expect(root.textContent).toBe('leaf')
    expect(unmounted).toHaveBeenCalledTimes(2)
  } finally {
    app.unmount()
  }
  expect(unmounted).toHaveBeenCalledTimes(3)
})

test('keeps a reused nested vapor slot live when its first copy unmounts', async () => {
  const show = ref(true)
  const text = ref('a')
  const Host = defineComponent({
    setup(_, { slots }) {
      return () => {
        const outlet = slots.default!()[0]
        return h('div', [
          show.value ? h('aside', [outlet]) : null,
          h('section', [outlet]),
        ])
      }
    },
  })
  const Wrapper = compile(
    `<script setup>const components = _components</script>
    <template>
      <components.Host>
        <template v-for="n in 1" :key="n"><slot /><i /></template>
      </components.Host>
    </template>`,
    text,
    { Host },
    { vapor: false },
  )
  const App = compile(
    '<template><components.Wrapper><b>{{ data }}</b></components.Wrapper></template>',
    text,
    { Wrapper },
  )
  const { host, app } = define(App).render()
  try {
    expect(host.textContent).toBe('aa')
    show.value = false
    await nextTick()
    expect(host.textContent).toBe('a')
    text.value = 'b'
    await nextTick()
    expect(host.textContent).toBe('b')
  } finally {
    app.unmount()
  }
})

describe('multiple template refs on a vdom component', () => {
  test('preserves both inner and slot outlet refs on a vdom component', async () => {
    const inner = ref<any>(null)
    const outer = ref<any>(null)
    const data = shallowRef({
      show: true,
      inner,
      outer: outer as Ref<any> | null,
    })

    const VdomChild = defineComponent({
      setup(_, { expose }) {
        expose({ tag: 'vdom-child' })
        return () => h('p', 'child')
      },
    })
    const Wrapper = compile(
      `<template><slot :ref="data.outer" /></template>`,
      data,
    )
    const App = compile(
      `<template>
        <components.Wrapper v-if="data.show">
          <components.VdomChild :ref="data.inner" />
        </components.Wrapper>
      </template>`,
      data,
      { Wrapper, VdomChild },
    )

    const { app } = define(App as any).render()
    await nextTick()
    expect(inner.value).toBeTruthy()
    expect(inner.value.tag).toBe('vdom-child')
    expect(outer.value).toBe(inner.value)

    // clearing one ref must not clear the other
    data.value = { show: true, inner, outer: null }
    await nextTick()
    expect(outer.value).toBeNull()
    expect(inner.value.tag).toBe('vdom-child')

    data.value = { show: false, inner, outer: null }
    await nextTick()
    expect(inner.value).toBeNull()
    app.unmount()
  })

  test('preserves dynamic block ref alongside static, dynamic, and null outer refs', async () => {
    const innerRef = ref<any>(null)
    const outerA = ref<any>(null)
    const outerB = ref<any>(null)
    const data = shallowRef<{ outer: Ref<any> | null }>({ outer: null })

    const VdomChild = defineComponent({
      setup(_, { expose }) {
        expose({ secret: () => 'ok' })
        return () => h('p', 'vdom')
      },
    })
    const Outlet = defineVaporComponent({
      setup() {
        const setRef = createTemplateRefSetter()
        const block = createDynamicBlock((rawProps, rawSlots, flags, once) => {
          const created = createComponent(
            VdomChild as any,
            rawProps,
            rawSlots,
            flags,
            once,
          )
          setRef(created, innerRef)
          return created
        })
        return createSlot('default', {
          get Component() {
            return block
          },
        })
      },
    })
    const App = compile(
      `<template>
        <components.Outlet v-slot="{ Component }">
          <component :is="Component" :ref="data.outer" />
        </components.Outlet>
      </template>`,
      data,
      { Outlet },
    )

    const { app } = define(App as any).render()
    await nextTick()
    // dynamic :ref="null" must not wipe innerRef or skip exposeProxy creation
    expect(innerRef.value?.secret?.()).toBe('ok')

    data.value = { outer: outerA }
    await nextTick()
    expect(outerA.value).toBe(innerRef.value)
    expect(innerRef.value?.secret?.()).toBe('ok')

    data.value = { outer: outerB }
    await nextTick()
    expect(outerA.value).toBeNull()
    expect(outerB.value).toBe(innerRef.value)

    data.value = { outer: null }
    await nextTick()
    expect(outerB.value).toBeNull()
    expect(innerRef.value?.secret?.()).toBe('ok')

    app.unmount()
    expect(innerRef.value).toBeNull()
  })

  test('preserves multiple refs across KeepAlive deactivation and reactivation', async () => {
    const innerRef = ref<any>(null)
    const outerRef = ref<any>(null)
    const current = ref<'a' | 'b'>('a')

    const makeVdom = (label: string) =>
      defineComponent({
        name: label,
        setup(_, { expose }) {
          expose({ label })
          return () => h('p', label)
        },
      })
    const CompA = makeVdom('A')
    const CompB = makeVdom('B')

    const Outlet = defineVaporComponent({
      setup() {
        const setRef = createTemplateRefSetter()
        const makeBlock = (Comp: any) =>
          createDynamicBlock((rawProps, rawSlots, flags, once) => {
            const created = createComponent(
              Comp,
              rawProps,
              rawSlots,
              flags,
              once,
            )
            setRef(created, innerRef)
            return created
          })
        const blockA = makeBlock(CompA)
        const blockB = makeBlock(CompB)
        return createSlot('default', {
          get Component() {
            return current.value === 'a' ? blockA : blockB
          },
        })
      },
    })
    const data = shallowRef({ outerRef })
    const App = compile(
      `<template>
        <components.Outlet v-slot="{ Component }">
          <KeepAlive>
            <component :is="Component" :ref="data.outerRef" />
          </KeepAlive>
        </components.Outlet>
      </template>`,
      data,
      { Outlet },
    )

    const { app } = define(App as any).render()
    await nextTick()
    expect(innerRef.value?.label).toBe('A')
    expect(outerRef.value).toBe(innerRef.value)

    current.value = 'b'
    await nextTick()
    expect(innerRef.value?.label).toBe('B')
    expect(outerRef.value).toBe(innerRef.value)

    current.value = 'a'
    await nextTick()
    expect(innerRef.value?.label).toBe('A')
    expect(outerRef.value).toBe(innerRef.value)

    app.unmount()
    expect(innerRef.value).toBeNull()
    expect(outerRef.value).toBeNull()
  })

  test('preserves dynamic block ref alongside static string ref under KeepAlive', async () => {
    const innerRef = ref<any>(null)
    const current = ref<'a' | 'b'>('a')
    let outerRef!: Ref<any>

    const makeVdom = (label: string) =>
      defineComponent({
        name: label,
        setup(_, { expose }) {
          expose({ label })
          return () => h('p', label)
        },
      })
    const CompA = makeVdom('A')
    const CompB = makeVdom('B')

    const Outlet = defineVaporComponent({
      setup() {
        const setRef = createTemplateRefSetter()
        const makeBlock = (Comp: any) =>
          createDynamicBlock((rawProps, rawSlots, flags, once) => {
            const created = createComponent(
              Comp,
              rawProps,
              rawSlots,
              flags,
              once,
            )
            setRef(created, innerRef)
            return created
          })
        const blockA = makeBlock(CompA)
        const blockB = makeBlock(CompB)
        return createSlot('default', {
          get Component() {
            return current.value === 'a' ? blockA : blockB
          },
        })
      },
    })
    const data = ref({
      capture(r: Ref<any>) {
        outerRef = r
      },
    })
    const App = compile(
      `<script setup vapor>
        import { useTemplateRef } from 'vue'
        const components = _components
        _data.value.capture(useTemplateRef('outer'))
      </script>
      <template>
        <components.Outlet v-slot="{ Component }">
          <KeepAlive>
            <component :is="Component" ref="outer" />
          </KeepAlive>
        </components.Outlet>
      </template>`,
      data,
      { Outlet },
    )

    const { app } = define(App as any).render()
    await nextTick()
    expect(innerRef.value?.label).toBe('A')
    expect(outerRef.value).toBe(innerRef.value)

    current.value = 'b'
    await nextTick()
    expect(innerRef.value?.label).toBe('B')
    expect(outerRef.value).toBe(innerRef.value)

    current.value = 'a'
    await nextTick()
    expect(innerRef.value?.label).toBe('A')
    expect(outerRef.value).toBe(innerRef.value)

    app.unmount()
    expect(innerRef.value).toBeNull()
    expect(outerRef.value).toBeNull()
  })

  test('forwards multiple refs through a vdom defineAsyncComponent', async () => {
    const innerRef = ref<any>(null)
    const outerRef = ref<any>(null)
    let resolveAsync!: (c: any) => void
    const AsyncComp = defineAsyncComponent(
      () =>
        new Promise(r => {
          resolveAsync = r
        }),
    )
    const RealComp = defineComponent({
      setup(_, { expose }) {
        expose({ tag: 'resolved' })
        return () => h('p', 'resolved')
      },
    })

    const Outlet = defineVaporComponent({
      setup() {
        const setRef = createTemplateRefSetter()
        const block = createDynamicBlock((rawProps, rawSlots, flags, once) => {
          const created = createComponent(
            AsyncComp as any,
            rawProps,
            rawSlots,
            flags,
            once,
          )
          setRef(created, innerRef)
          return created
        })
        return createSlot('default', {
          get Component() {
            return block
          },
        })
      },
    })
    const data = shallowRef({ outerRef })
    const App = compile(
      `<template>
        <components.Outlet v-slot="{ Component }">
          <component :is="Component" :ref="data.outerRef" />
        </components.Outlet>
      </template>`,
      data,
      { Outlet },
    )

    const { app } = define(App as any).render()
    await nextTick()
    expect(innerRef.value).toBeNull()
    expect(outerRef.value).toBeNull()

    resolveAsync(RealComp)
    await new Promise(r => setTimeout(r, 10))
    await nextTick()
    expect(innerRef.value?.tag).toBe('resolved')
    expect(outerRef.value).toBe(innerRef.value)

    app.unmount()
    expect(innerRef.value).toBeNull()
    expect(outerRef.value).toBeNull()
  })

  test('keeps reactive function ref independent from sibling ref under KeepAlive', async () => {
    const innerRef = ref<any>(null)
    const tick = ref(0)
    const current = ref<'a' | 'b'>('a')
    const calls: string[] = []

    const CompA = defineComponent({
      setup(_, { expose }) {
        expose({ label: 'A' })
        return () => h('p', 'A')
      },
    })
    const CompB = defineComponent({
      setup(_, { expose }) {
        expose({ label: 'B' })
        return () => h('p', 'B')
      },
    })

    const Outlet = defineVaporComponent({
      setup() {
        const setRef = createTemplateRefSetter()
        const makeBlock = (Comp: any) =>
          createDynamicBlock((rawProps, rawSlots, flags, once) => {
            const created = createComponent(
              Comp,
              rawProps,
              rawSlots,
              flags,
              once,
            )
            setRef(created, innerRef)
            return created
          })
        const blockA = makeBlock(CompA)
        const blockB = makeBlock(CompB)
        return createSlot('default', {
          get Component() {
            return current.value === 'a' ? blockA : blockB
          },
        })
      },
    })
    const onRef = (el: any) => {
      calls.push(`${tick.value}:${el ? el.label : 'null'}`)
    }
    const data = shallowRef({ onRef })
    const App = compile(
      `<template>
        <components.Outlet v-slot="{ Component }">
          <KeepAlive>
            <component :is="Component" :ref="data.onRef" />
          </KeepAlive>
        </components.Outlet>
      </template>`,
      data,
      { Outlet },
    )

    const { app } = define(App as any).render()
    await nextTick()
    expect(innerRef.value?.label).toBe('A')
    expect(calls).toEqual(['0:A'])

    tick.value++
    await nextTick()
    expect(calls).toEqual(['0:A', '1:A'])
    expect(innerRef.value?.label).toBe('A')

    current.value = 'b'
    await nextTick()
    expect(innerRef.value?.label).toBe('B')
    expect(calls).toEqual(['0:A', '1:A', '1:null', '1:B'])

    current.value = 'a'
    await nextTick()
    expect(innerRef.value?.label).toBe('A')
    expect(calls).toEqual(['0:A', '1:A', '1:null', '1:B', '1:null', '1:A'])

    app.unmount()
    expect(innerRef.value).toBeNull()
    expect(calls).toEqual([
      '0:A',
      '1:A',
      '1:null',
      '1:B',
      '1:null',
      '1:A',
      // active A unmounts, then cached B unmounts from KeepAlive
      '1:null',
      '1:null',
    ])
  })

  test('does not refresh a ref added during the same update', async () => {
    const first = vi.fn()
    const second = vi.fn()
    const Child = defineComponent({ render: () => h('p') })
    let addRef!: () => void
    const block = createDynamicBlock((...args) => {
      const child = createComponent(Child as any, ...args)
      const setRef = createTemplateRefSetter()
      addRef = () => setRef(child, second)
      return child
    })
    const data = ref({ block, first, id: 'a' })
    const App = compile(
      `<template>
        <component :is="data.block" :ref="data.first" :id="data.id" />
      </template>`,
      data,
    )

    const { app } = define(App).render()
    first.mockImplementationOnce(addRef)
    data.value.id = 'b'
    await nextTick()
    expect(second).toHaveBeenCalledTimes(1)

    data.value.id = 'c'
    await nextTick()
    expect(second).toHaveBeenCalledTimes(2)
    app.unmount()
  })

  test.fails('updates both slot and component refs when the dynamic child changes', async () => {
    const inner = ref<any>(null)
    const outer = ref<any>(null)
    const A = defineComponent({ render: () => h('p', 'A') })
    const B = defineComponent({ render: () => h('p', 'B') })
    const current = shallowRef(A)
    const data = shallowRef({ inner, outer, current })
    const Wrapper = compile(
      `<template><slot :ref="data.outer" /></template>`,
      data,
    )
    const App = compile(
      `<template>
        <components.Wrapper>
          <component :is="data.current.value" :ref="data.inner" />
        </components.Wrapper>
      </template>`,
      data,
      { Wrapper },
    )

    const { app } = define(App).render()
    expect(inner.value?.$el.textContent).toBe('A')
    expect(outer.value?.$el.textContent).toBe('A')

    current.value = B
    await nextTick()
    const values = [inner.value?.$el.textContent, outer.value?.$el.textContent]
    app.unmount()
    expect(values).toEqual(['B', 'B'])
  })
})
