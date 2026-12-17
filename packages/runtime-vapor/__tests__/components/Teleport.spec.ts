import {
  type VaporComponent,
  createComponent as createComp,
  createComponent,
} from '../../src/component'
import type { RawProps } from '../../src/componentProps'
import {
  type VaporDirective,
  VaporKeepAlive,
  VaporTeleport,
  VaporTransition,
  child,
  createFor,
  createIf,
  createTemplateRefSetter,
  createVaporApp,
  defineVaporComponent,
  renderEffect,
  setInsertionState,
  setText,
  template,
  useVaporCssVars,
  vaporInteropPlugin,
  withVaporDirectives,
} from '@vue/runtime-vapor'
import { compile, makeRender } from '../_utils'
import { VaporIfFlags } from '@vue/shared'
import {
  createApp,
  defineComponent,
  effectScope,
  h,
  nextTick,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  onUnmounted,
  queuePostFlushCb,
  reactive,
  ref,
  renderSlot,
  shallowRef,
} from 'vue'

import { type HMRRuntime, warn } from '@vue/runtime-dom'
declare var __VUE_HMR_RUNTIME__: HMRRuntime
const { createRecord, rerender, reload } = __VUE_HMR_RUNTIME__

const define = makeRender()

describe('renderer: VaporTeleport', () => {
  describe('eager mode', () => {
    runSharedTests(false)
  })

  describe('defer mode', () => {
    runSharedTests(true)

    test('should be able to target content appearing later than the teleport with defer', () => {
      const root = document.createElement('div')
      document.body.appendChild(root)

      const { mount } = define({
        setup() {
          const n1 = createComp(
            VaporTeleport,
            {
              to: () => '#target',
              defer: () => true,
            },
            {
              default: () => template('<div>teleported</div>')(),
            },
          )
          const n2 = template('<div id=target></div>')()
          return [n1, n2]
        },
      }).create()
      mount(root)

      expect(root.innerHTML).toBe(
        '<!--teleport start--><!--teleport end--><div id="target"><div>teleported</div></div>',
      )
    })

    test('deferred disabled teleports preserve later target order when enabled out of order', async () => {
      const disabled1 = ref(true)
      const disabled2 = ref(true)

      const { host } = define({
        setup() {
          return [
            createComp(
              VaporTeleport,
              {
                to: () => '#deferred-disabled-target',
                defer: () => true,
                disabled: () => disabled1.value,
              },
              { default: () => template('<div>one</div>')() },
            ),
            createComp(
              VaporTeleport,
              {
                to: () => '#deferred-disabled-target',
                defer: () => true,
                disabled: () => disabled2.value,
              },
              { default: () => template('<div>two</div>')() },
            ),
            template('<div id="deferred-disabled-target"></div>')(),
          ]
        },
      }).render()

      await nextTick()
      const target = host.querySelector('#deferred-disabled-target')!
      expect(target.innerHTML).toBe('')

      disabled2.value = false
      await nextTick()
      expect(target.innerHTML).toBe('<div>two</div>')

      disabled1.value = false
      await nextTick()
      expect(target.innerHTML).toBe('<div>one</div><div>two</div>')
    })

    test.todo('defer mode should work inside suspense', () => {})

    test('update before mounted with defer', async () => {
      const root = document.createElement('div')
      document.body.appendChild(root)

      const show = ref(false)
      const foo = ref('foo')
      const Header = defineVaporComponent({
        props: { foo: String },
        setup(props) {
          const n0 = template(`<div> </div>`)()
          const x0 = child(n0 as any)
          renderEffect(() => setText(x0 as any, String(props.foo)))
          return [n0]
        },
      })
      const Footer = defineVaporComponent({
        setup() {
          foo.value = 'bar'
          return template('<div>Footer</div>')()
        },
      })

      const { mount } = define({
        setup() {
          return createIf(
            () => (show.value ? 0 : 1),
            i => {
              if (i === 0) {
                const n1 = createComp(
                  VaporTeleport,
                  { to: () => '#targetId', defer: () => true },
                  {
                    default: () => createComp(Header, { foo: () => foo.value }),
                  },
                )
                const n2 = createComp(Footer)
                const n3 = template('<div id="targetId"></div>')()
                return [n1, n2, n3]
              }
              return template('<div></div>')()
            },
            VaporIfFlags.CHAIN,
          )
        },
      }).create()
      mount(root)

      expect(root.innerHTML).toBe('<div></div>')

      show.value = true
      await nextTick()
      expect(root.innerHTML).toBe(
        `<!--teleport start--><!--teleport end--><div>Footer</div><div id="targetId"><div>bar</div></div><!--if-->`,
      )
    })

    test('should not mount deferred teleport content after unmount', async () => {
      const root = document.createElement('div')
      const target = document.createElement('div')
      const show = ref(true)
      const { mount } = define({
        setup() {
          return createIf(
            () => (show.value ? 0 : 1),
            i =>
              i === 0
                ? createComp(
                    VaporTeleport,
                    {
                      to: () => target,
                      defer: () => true,
                    },
                    { default: () => template('<div>teleported</div>')() },
                  )
                : template('<div>root</div>')(),
            VaporIfFlags.CHAIN,
          )
        },
      }).create()
      mount(root)

      show.value = false
      await nextTick()

      expect(target.innerHTML).toBe('')
    })

    test('should not initialize deferred children after owner scope stops', () => {
      const root = document.createElement('div')
      const target = document.createElement('div')
      const mounted = vi.fn()
      const Probe = defineVaporComponent(() => {
        onMounted(mounted)
        return template('<div>teleported</div>')()
      })
      const { mount } = define({
        setup() {
          const scope = effectScope()
          const teleport = scope.run(() =>
            createComp(
              VaporTeleport,
              {
                to: () => target,
                defer: () => true,
              },
              { default: () => createComp(Probe) },
            ),
          )!
          queuePostFlushCb(() => scope.stop(), -1)
          return teleport
        },
      }).create()

      mount(root)

      expect(mounted).not.toHaveBeenCalled()
      expect(target.innerHTML).toBe('')
    })
  })

  describe('HMR', () => {
    test('rerender child + rerender parent', async () => {
      const target = document.createElement('div')
      const root = document.createElement('div')
      const childId = 'test1-child-rerender'
      const parentId = 'test1-parent-rerender'

      const { component: Child } = define({
        __hmrId: childId,
        render() {
          return template('<div>teleported</div>')()
        },
      })
      createRecord(childId, Child as any)

      const { mount, component: Parent } = define({
        __hmrId: parentId,
        render() {
          const n0 = createComp(
            VaporTeleport,
            {
              to: () => target,
            },
            {
              default: () => createComp(Child),
            },
          )
          const n1 = template('<div>root</div>')()
          return [n0, n1]
        },
      }).create()
      createRecord(parentId, Parent as any)
      mount(root)

      expect(root.innerHTML).toBe(
        '<!--teleport start--><!--teleport end--><div>root</div>',
      )
      expect(target.innerHTML).toBe('<div>teleported</div>')

      // rerender child
      rerender(childId, () => {
        return template('<div>teleported 2</div>')()
      })

      expect(root.innerHTML).toBe(
        '<!--teleport start--><!--teleport end--><div>root</div>',
      )
      expect(target.innerHTML).toBe('<div>teleported 2</div>')

      // rerender parent
      rerender(parentId, () => {
        const n0 = createComp(
          VaporTeleport,
          {
            to: () => target,
          },
          {
            default: () => createComp(Child),
          },
        )
        const n1 = template('<div>root 2</div>')()
        return [n0, n1]
      })

      expect(root.innerHTML).toBe(
        '<!--teleport start--><!--teleport end--><div>root 2</div>',
      )
      await nextTick()
      expect(target.innerHTML).toBe('<div>teleported 2</div>')
    })

    test('parent rerender + toggle disabled', async () => {
      const target = document.createElement('div')
      const root = document.createElement('div')
      const parentId = 'test3-parent-rerender'
      const disabled = ref(true)

      const Child = defineVaporComponent({
        render() {
          return template('<div>teleported</div>')()
        },
      })

      const { mount, component: Parent } = define({
        __hmrId: parentId,
        render() {
          const n2 = template('<div><!><div>root</div></div>', 1)() as any
          setInsertionState(n2, child(n2))
          createComp(
            VaporTeleport,
            {
              to: () => target,
              disabled: () => disabled.value,
            },
            {
              default: () => createComp(Child),
            },
          )
          return n2
        },
      }).create()
      createRecord(parentId, Parent as any)
      mount(root)

      expect(root.innerHTML).toBe(
        '<div><!--teleport start--><div>teleported</div><!--teleport end--><div>root</div></div>',
      )
      expect(target.innerHTML).toBe('')

      // rerender parent
      rerender(parentId, () => {
        const n2 = template('<div><!><div>root 2</div></div>', 1)() as any
        setInsertionState(n2, child(n2))
        createComp(
          VaporTeleport,
          {
            to: () => target,
            disabled: () => disabled.value,
          },
          {
            default: () => createComp(Child),
          },
        )
        return n2
      })

      expect(root.innerHTML).toBe(
        '<div><!--teleport start--><div>teleported</div><!--teleport end--><div>root 2</div></div>',
      )
      expect(target.innerHTML).toBe('')

      // toggle disabled
      disabled.value = false
      await nextTick()
      expect(root.innerHTML).toBe(
        '<div><!--teleport start--><!--teleport end--><div>root 2</div></div>',
      )
      expect(target.innerHTML).toBe('<div>teleported</div>')
    })

    test('reload child + reload parent', async () => {
      const target = document.createElement('div')
      const root = document.createElement('div')
      const childId = 'test1-child-reload'
      const parentId = 'test1-parent-reload'

      const { component: Child } = define({
        __hmrId: childId,
        setup() {
          const msg = ref('teleported')
          return { msg }
        },
        render(ctx) {
          const n0 = template(`<div> </div>`)()
          const x0 = child(n0 as any)
          renderEffect(() => setText(x0 as any, ctx.msg))
          return [n0]
        },
      })
      createRecord(childId, Child as any)

      const { mount, component: Parent } = define({
        __hmrId: parentId,
        setup() {
          const msg = ref('root')
          const disabled = ref(false)
          return { msg, disabled }
        },
        render(ctx) {
          const n0 = createComp(
            VaporTeleport,
            {
              to: () => target,
              disabled: () => ctx.disabled,
            },
            {
              default: () => createComp(Child),
            },
          )
          const n1 = template(`<div> </div>`)()
          const x0 = child(n1 as any)
          renderEffect(() => setText(x0 as any, ctx.msg))
          return [n0, n1]
        },
      }).create()
      createRecord(parentId, Parent as any)
      mount(root)

      expect(root.innerHTML).toBe(
        '<!--teleport start--><!--teleport end--><div>root</div>',
      )
      expect(target.innerHTML).toBe('<div>teleported</div>')

      // reload child by changing msg
      reload(childId, {
        __hmrId: childId,
        __vapor: true,
        setup() {
          const msg = ref('teleported 2')
          return { msg }
        },
        render(ctx: any) {
          const n0 = template(`<div> </div>`)()
          const x0 = child(n0 as any)
          renderEffect(() => setText(x0 as any, ctx.msg))
          return [n0]
        },
      })
      await nextTick()
      expect(root.innerHTML).toBe(
        '<!--teleport start--><!--teleport end--><div>root</div>',
      )
      expect(target.innerHTML).toBe('<div>teleported 2</div>')

      // reload parent by changing msg
      reload(parentId, {
        __hmrId: parentId,
        __vapor: true,
        setup() {
          const msg = ref('root 2')
          const disabled = ref(false)
          return { msg, disabled }
        },
        render(ctx: any) {
          const n0 = createComp(
            VaporTeleport,
            {
              to: () => target,
              disabled: () => ctx.disabled,
            },
            {
              default: () => createComp(Child),
            },
          )
          const n1 = template(`<div> </div>`)()
          const x0 = child(n1 as any)
          renderEffect(() => setText(x0 as any, ctx.msg))
          return [n0, n1]
        },
      })

      expect(root.innerHTML).toBe(
        '<!--teleport start--><!--teleport end--><div>root 2</div>',
      )
      await nextTick()
      expect(target.innerHTML).toBe('<div>teleported 2</div>')

      // reload parent again by changing disabled
      reload(parentId, {
        __hmrId: parentId,
        __vapor: true,
        setup() {
          const msg = ref('root 2')
          const disabled = ref(true)
          return { msg, disabled }
        },
        render(ctx: any) {
          const n0 = createComp(
            VaporTeleport,
            {
              to: () => target,
              disabled: () => ctx.disabled,
            },
            {
              default: () => createComp(Child),
            },
          )
          const n1 = template(`<div> </div>`)()
          const x0 = child(n1 as any)
          renderEffect(() => setText(x0 as any, ctx.msg))
          return [n0, n1]
        },
      })

      expect(root.innerHTML).toBe(
        '<!--teleport start--><div>teleported 2</div><!--teleport end--><div>root 2</div>',
      )
      expect(target.innerHTML).toBe('')
    })

    test('reload single root child + toggle disabled', async () => {
      const target = document.createElement('div')
      const root = document.createElement('div')
      const childId = 'test2-child-reload'
      const parentId = 'test2-parent-reload'

      const disabled = ref(true)
      const { component: Child } = define({
        __hmrId: childId,
        setup() {
          const msg = ref('teleported')
          return { msg }
        },
        render(ctx) {
          const n0 = template(`<div> </div>`)()
          const x0 = child(n0 as any)
          renderEffect(() => setText(x0 as any, ctx.msg))
          return [n0]
        },
      })
      createRecord(childId, Child as any)

      const { mount, component: Parent } = define({
        __hmrId: parentId,
        setup() {
          const msg = ref('root')
          return { msg, disabled }
        },
        render(ctx) {
          const n0 = createComp(
            VaporTeleport,
            {
              to: () => target,
              disabled: () => ctx.disabled,
            },
            {
              // with single root child
              default: () => createComp(Child),
            },
          )
          const n1 = template(`<div> </div>`)()
          const x0 = child(n1 as any)
          renderEffect(() => setText(x0 as any, ctx.msg))
          return [n0, n1]
        },
      }).create()
      createRecord(parentId, Parent as any)
      mount(root)

      expect(root.innerHTML).toBe(
        '<!--teleport start--><div>teleported</div><!--teleport end--><div>root</div>',
      )
      expect(target.innerHTML).toBe('')

      // reload child by changing msg
      reload(childId, {
        __hmrId: childId,
        __vapor: true,
        setup() {
          const msg = ref('teleported 2')
          return { msg }
        },
        render(ctx: any) {
          const n0 = template(`<div> </div>`)()
          const x0 = child(n0 as any)
          renderEffect(() => setText(x0 as any, ctx.msg))
          return [n0]
        },
      })
      expect(root.innerHTML).toBe(
        '<!--teleport start--><div>teleported 2</div><!--teleport end--><div>root</div>',
      )
      expect(target.innerHTML).toBe('')

      // reload child again by changing msg
      reload(childId, {
        __hmrId: childId,
        __vapor: true,
        setup() {
          const msg = ref('teleported 3')
          return { msg }
        },
        render(ctx: any) {
          const n0 = template(`<div> </div>`)()
          const x0 = child(n0 as any)
          renderEffect(() => setText(x0 as any, ctx.msg))
          return [n0]
        },
      })
      expect(root.innerHTML).toBe(
        '<!--teleport start--><div>teleported 3</div><!--teleport end--><div>root</div>',
      )
      expect(target.innerHTML).toBe('')

      // toggle disabled
      disabled.value = false
      await nextTick()
      expect(root.innerHTML).toBe(
        '<!--teleport start--><!--teleport end--><div>root</div>',
      )
      expect(target.innerHTML).toBe('<div>teleported 3</div>')
    })

    test('reload multiple root children + toggle disabled', async () => {
      const target = document.createElement('div')
      const root = document.createElement('div')
      const childId = 'test3-child-reload'
      const parentId = 'test3-parent-reload'

      const disabled = ref(true)
      const { component: Child } = define({
        __hmrId: childId,
        setup() {
          const msg = ref('teleported')
          return { msg }
        },
        render(ctx) {
          const n0 = template(`<div> </div>`)()
          const x0 = child(n0 as any)
          renderEffect(() => setText(x0 as any, ctx.msg))
          return [n0]
        },
      })
      createRecord(childId, Child as any)

      const { mount, component: Parent } = define({
        __hmrId: parentId,
        setup() {
          const msg = ref('root')
          return { msg, disabled }
        },
        render(ctx) {
          const n0 = createComp(
            VaporTeleport,
            {
              to: () => target,
              disabled: () => ctx.disabled,
            },
            {
              default: () => {
                // with multiple root children
                return [createComp(Child), template(`<span>child</span>`)()]
              },
            },
          )
          const n1 = template(`<div> </div>`)()
          const x0 = child(n1 as any)
          renderEffect(() => setText(x0 as any, ctx.msg))
          return [n0, n1]
        },
      }).create()
      createRecord(parentId, Parent as any)
      mount(root)

      expect(root.innerHTML).toBe(
        '<!--teleport start--><div>teleported</div><span>child</span><!--teleport end--><div>root</div>',
      )
      expect(target.innerHTML).toBe('')

      // reload child by changing msg
      reload(childId, {
        __hmrId: childId,
        __vapor: true,
        setup() {
          const msg = ref('teleported 2')
          return { msg }
        },
        render(ctx: any) {
          const n0 = template(`<div> </div>`)()
          const x0 = child(n0 as any)
          renderEffect(() => setText(x0 as any, ctx.msg))
          return [n0]
        },
      })
      expect(root.innerHTML).toBe(
        '<!--teleport start--><div>teleported 2</div><span>child</span><!--teleport end--><div>root</div>',
      )
      expect(target.innerHTML).toBe('')

      // reload child again by changing msg
      reload(childId, {
        __hmrId: childId,
        __vapor: true,
        setup() {
          const msg = ref('teleported 3')
          return { msg }
        },
        render(ctx: any) {
          const n0 = template(`<div> </div>`)()
          const x0 = child(n0 as any)
          renderEffect(() => setText(x0 as any, ctx.msg))
          return [n0]
        },
      })
      expect(root.innerHTML).toBe(
        '<!--teleport start--><div>teleported 3</div><span>child</span><!--teleport end--><div>root</div>',
      )
      expect(target.innerHTML).toBe('')

      // toggle disabled
      disabled.value = false
      await nextTick()
      expect(root.innerHTML).toBe(
        '<!--teleport start--><!--teleport end--><div>root</div>',
      )
      expect(target.innerHTML).toBe('<div>teleported 3</div><span>child</span>')
    })
  })

  describe('VDOM interop', () => {
    test('render vdom component', async () => {
      const target = document.createElement('div')
      const root = document.createElement('div')

      const VDOMComp = {
        setup() {
          return () => h('h1', null, 'vdom comp')
        },
      }

      const disabled = ref(true)
      const App = defineVaporComponent({
        setup() {
          const n1 = createComponent(
            VaporTeleport,
            {
              to: () => target,
              defer: () => '',
              disabled: () => disabled.value,
            },
            {
              default: () => {
                const n0 = createComponent(VDOMComp)
                return n0
              },
            },
            true,
          )
          return n1
        },
      })

      const app = createVaporApp(App)
      app.use(vaporInteropPlugin)
      app.mount(root)

      expect(target.innerHTML).toBe('')
      expect(root.innerHTML).toBe(
        '<!--teleport start--><h1>vdom comp</h1><!--teleport end-->',
      )

      disabled.value = false
      await nextTick()
      expect(root.innerHTML).toBe('<!--teleport start--><!--teleport end-->')
      expect(target.innerHTML).toBe('<h1>vdom comp</h1>')
    })
  })
})

function runSharedTests(deferMode: boolean): void {
  const createComponent = deferMode
    ? (
        component: VaporComponent,
        rawProps?: RawProps | null,
        ...args: any[]
      ) => {
        if (component === VaporTeleport) {
          rawProps!.defer = () => true
        }
        return createComp(component, rawProps, ...args)
      }
    : createComp

  test('should work', () => {
    const target = document.createElement('div')
    const root = document.createElement('div')

    const { mount } = define({
      setup() {
        const n0 = createComponent(
          VaporTeleport,
          {
            to: () => target,
          },
          {
            default: () => template('<div>teleported</div>')(),
          },
        )
        const n1 = template('<div>root</div>')()
        return [n0, n1]
      },
    }).create()
    mount(root)

    expect(root.innerHTML).toBe(
      '<!--teleport start--><!--teleport end--><div>root</div>',
    )
    expect(target.innerHTML).toBe('<div>teleported</div>')
  })

  test('should treat function rawSlots as default slot', () => {
    const target = document.createElement('div')
    const root = document.createElement('div')

    const { mount } = define({
      setup() {
        const n0 = createComponent(
          VaporTeleport,
          {
            to: () => target,
          },
          () => template('<div>teleported</div>')(),
        )
        const n1 = template('<div>root</div>')()
        return [n0, n1]
      },
    }).create()
    mount(root)

    expect(root.innerHTML).toBe(
      '<!--teleport start--><!--teleport end--><div>root</div>',
    )
    expect(target.innerHTML).toBe('<div>teleported</div>')
  })

  test('should handle missing slots without crashing', () => {
    const target = document.createElement('div')
    const root = document.createElement('div')

    const { mount } = define({
      setup() {
        const n0 = createComponent(VaporTeleport, {
          to: () => target,
        })
        const n1 = template('<div>root</div>')()
        return [n0, n1]
      },
    }).create()
    mount(root)

    expect(root.innerHTML).toBe(
      '<!--teleport start--><!--teleport end--><div>root</div>',
    )
    expect(target.innerHTML).toBe('')
  })

  test('should work with SVG', async () => {
    const svg = ref()
    const circle = ref()
    const { host } = define({
      setup() {
        const _setTemplateRef = createTemplateRefSetter()
        const n0 = template('<svg></svg>', 0, 1)() as any
        const n1 = createIf(
          () => svg.value,
          () => {
            const n4 = createComponent(
              VaporTeleport,
              { to: () => svg.value },
              {
                default: () => {
                  const n3 = template('<circle></circle>', 0, 1)() as any
                  _setTemplateRef(n3, circle, undefined, 'circle')
                  return n3
                },
              },
            )
            return n4
          },
        )
        _setTemplateRef(n0, svg, undefined, 'svg')
        return [n0, n1]
      },
    }).render()

    await nextTick()
    expect(host.innerHTML).toBe(
      '<svg><circle></circle></svg><!--teleport start--><!--teleport end--><!--if-->',
    )
    expect(svg.value.namespaceURI).toBe('http://www.w3.org/2000/svg')
    expect(circle.value.namespaceURI).toBe('http://www.w3.org/2000/svg')
  })

  test('should update target', async () => {
    const targetA = document.createElement('div')
    const targetB = document.createElement('div')
    const target = ref(targetA)
    const root = document.createElement('div')

    const { mount } = define({
      setup() {
        const n0 = createComponent(
          VaporTeleport,
          {
            to: () => target.value,
          },
          {
            default: () => template('<div>teleported</div>')(),
          },
        )
        const n1 = template('<div>root</div>')()
        return [n0, n1]
      },
    }).create()
    mount(root)

    expect(root.innerHTML).toBe(
      '<!--teleport start--><!--teleport end--><div>root</div>',
    )
    expect(targetA.innerHTML).toBe('<div>teleported</div>')
    expect(targetB.innerHTML).toBe('')

    target.value = targetB
    await nextTick()

    expect(root.innerHTML).toBe(
      '<!--teleport start--><!--teleport end--><div>root</div>',
    )
    expect(targetA.innerHTML).toBe('')
    expect(targetB.innerHTML).toBe('<div>teleported</div>')
  })

  test('should clean up anchors when target becomes invalid', async () => {
    const targetA = document.createElement('div')
    const target = ref<any>(targetA)
    const root = document.createElement('div')

    const { app } = define({
      setup() {
        const n0 = createComponent(
          VaporTeleport,
          {
            to: () => target.value,
          },
          {
            default: () => template('<div>teleported</div>')(),
          },
        )
        const n1 = template('<div>root</div>')()
        return [n0, n1]
      },
    }).create()

    app.mount(root)

    expect(root.innerHTML).toBe(
      '<!--teleport start--><!--teleport end--><div>root</div>',
    )
    expect(targetA.innerHTML).toBe('<div>teleported</div>')
    expect(targetA.childNodes.length).toBe(3)

    target.value = '#missing-teleport-target'
    await nextTick()
    expect('Failed to locate Teleport target').toHaveBeenWarned()
    expect('Invalid Teleport target on update').toHaveBeenWarned()

    expect(root.innerHTML).toBe(
      '<!--teleport start--><!--teleport end--><div>root</div>',
    )
    expect(targetA.innerHTML).toBe('<div>teleported</div>')
    expect(targetA.childNodes.length).toBe(3)

    app.unmount()
    expect(targetA.innerHTML).toBe('')
    expect(targetA.childNodes.length).toBe(0)
  })

  test('should update children', async () => {
    const target = document.createElement('div')
    const root = document.createElement('div')
    const data = ref({ target, content: 'element' })
    const app = createVaporApp(
      compile(
        `<template>
          <Teleport :to="data.target" ${deferMode ? 'defer' : ''}>
            <div v-if="data.content === 'element'">teleported</div>
            <template v-else-if="data.content === 'text'">teleported</template>
          </Teleport>
          <div>root</div>
        </template>`,
        data,
      ),
    )
    app.mount(root)

    expect(target.innerHTML).toBe('<div>teleported</div>')

    data.value.content = 'none'
    await nextTick()
    expect(target.innerHTML).toBe('<!--if-->')

    data.value.content = 'text'
    await nextTick()
    expect(target.innerHTML).toBe('teleported<!--if-->')
    app.unmount()
  })

  test('should remove children when unmounted', async () => {
    const target = document.createElement('div')
    const root = document.createElement('div')

    function testUnmount(props: any) {
      const { app } = define({
        setup() {
          const n0 = createComponent(VaporTeleport, props, {
            default: () => template('<div>teleported</div>')(),
          })
          const n1 = template('<div>root</div>')()
          return [n0, n1]
        },
      }).create()
      app.mount(root)

      expect(target.innerHTML).toBe(
        props.disabled() ? '' : '<div>teleported</div>',
      )

      app.unmount()
      expect(target.innerHTML).toBe('')
      expect(target.children.length).toBe(0)
    }

    testUnmount({ to: () => target, disabled: () => false })
    testUnmount({ to: () => target, disabled: () => true })
    testUnmount({ to: () => null, disabled: () => true })
  })

  test('component with multi roots should be removed when unmounted', async () => {
    const target = document.createElement('div')
    const root = document.createElement('div')

    const { component: Comp } = define({
      setup() {
        return [template('<p>')(), template('<p>')()]
      },
    })

    const { app } = define({
      setup() {
        const n0 = createComponent(
          VaporTeleport,
          {
            to: () => target,
          },
          {
            default: () => createComponent(Comp),
          },
        )
        const n1 = template('<div>root</div>')()
        return [n0, n1]
      },
    }).create()

    app.mount(root)
    expect(target.innerHTML).toBe('<p></p><p></p>')

    app.unmount()
    expect(target.innerHTML).toBe('')
  })

  test('descendent component should be unmounted when teleport is disabled and unmounted', async () => {
    const root = document.createElement('div')
    const beforeUnmount = vi.fn()
    const unmounted = vi.fn()
    const { component: Comp } = define({
      setup() {
        onBeforeUnmount(beforeUnmount)
        onUnmounted(unmounted)
        return [template('<p>')(), template('<p>')()]
      },
    })

    const { app } = define({
      setup() {
        const n0 = createComponent(
          VaporTeleport,
          {
            to: () => null,
            disabled: () => true,
          },
          {
            default: () => createComponent(Comp),
          },
        )
        return [n0]
      },
    }).create()
    app.mount(root)

    expect(beforeUnmount).toHaveBeenCalledTimes(0)
    expect(unmounted).toHaveBeenCalledTimes(0)

    app.unmount()
    await nextTick()
    expect(beforeUnmount).toHaveBeenCalledTimes(1)
    expect(unmounted).toHaveBeenCalledTimes(1)
  })

  test('multiple teleport with same target', async () => {
    const target = document.createElement('div')
    const root = document.createElement('div')
    const data = ref({ target, one: ['one'], two: ['two'] })
    const app = createVaporApp(
      compile(
        `<template>
          <div>
            <Teleport :to="data.target" ${deferMode ? 'defer' : ''}>
              <div v-for="item in data.one" :key="item">{{ item }}</div>
            </Teleport>
            <Teleport :to="data.target" ${deferMode ? 'defer' : ''}>
              <template v-for="item in data.two" :key="item">{{ item }}</template>
            </Teleport>
          </div>
        </template>`,
        data,
      ),
    )
    app.mount(root)
    const teleports =
      '<div><!--teleport start--><!--teleport end--><!--teleport start--><!--teleport end--></div>'
    expect(root.innerHTML).toBe(teleports)
    expect(target.innerHTML).toBe('<div>one</div><!--for-->two<!--for-->')

    // update existing content
    data.value.one = ['one', 'two']
    data.value.two = ['three']
    await nextTick()
    expect(target.innerHTML).toBe(
      '<div>one</div><div>two</div><!--for-->three<!--for-->',
    )

    // toggling
    data.value.one = []
    await nextTick()
    expect(root.innerHTML).toBe(teleports)
    expect(target.innerHTML).toBe('<!--for-->three<!--for-->')

    // toggle back
    data.value.one = ['one', 'two']
    await nextTick()
    expect(root.innerHTML).toBe(teleports)
    // should append
    expect(target.innerHTML).toBe(
      '<div>one</div><div>two</div><!--for-->three<!--for-->',
    )

    // toggle the other teleport
    data.value.two = []
    await nextTick()
    expect(root.innerHTML).toBe(teleports)
    expect(target.innerHTML).toBe(
      '<div>one</div><div>two</div><!--for--><!--for-->',
    )
    app.unmount()
  })

  test('multiple disabled teleports preserve target order when enabled out of order', async () => {
    const target = document.createElement('div')
    const disabled1 = ref(true)
    const disabled2 = ref(true)

    define({
      setup() {
        return [
          createComponent(
            VaporTeleport,
            {
              to: () => target,
              disabled: () => disabled1.value,
            },
            { default: () => template('<div>one</div>')() },
          ),
          createComponent(
            VaporTeleport,
            {
              to: () => target,
              disabled: () => disabled2.value,
            },
            { default: () => template('<div>two</div>')() },
          ),
        ]
      },
    }).render()

    expect(target.innerHTML).toBe('')

    disabled2.value = false
    await nextTick()
    expect(target.innerHTML).toBe('<div>two</div>')

    disabled1.value = false
    await nextTick()
    expect(target.innerHTML).toBe('<div>one</div><div>two</div>')
  })

  test('should work when using template ref as target', async () => {
    const root = document.createElement('div')
    const target = ref<HTMLElement | null>(null)
    const disabled = ref(true)

    const { mount } = define({
      setup() {
        const setTemplateRef = createTemplateRefSetter()
        const n0 = template('<div></div>')() as any
        setTemplateRef(n0, target)

        const n1 = createComponent(
          VaporTeleport,
          {
            to: () => target.value,
            disabled: () => disabled.value,
          },
          {
            default: () => template('<div>teleported</div>')(),
          },
        )
        return [n0, n1]
      },
    }).create()
    mount(root)

    expect(root.innerHTML).toBe(
      '<div></div><!--teleport start--><div>teleported</div><!--teleport end-->',
    )
    disabled.value = false
    await nextTick()
    expect(root.innerHTML).toBe(
      '<div><div>teleported</div></div><!--teleport start--><!--teleport end-->',
    )
  })

  test('disabled', async () => {
    const target = document.createElement('div')
    const root = document.createElement('div')

    const disabled = ref(false)
    const { mount } = define({
      setup() {
        const n0 = createComponent(
          VaporTeleport,
          {
            to: () => target,
            disabled: () => disabled.value,
          },
          {
            default: () => template('<div>teleported</div>')(),
          },
        )
        const n1 = template('<div>root</div>')()
        return [n0, n1]
      },
    }).create()
    mount(root)

    expect(root.innerHTML).toBe(
      '<!--teleport start--><!--teleport end--><div>root</div>',
    )
    expect(target.innerHTML).toBe('<div>teleported</div>')

    disabled.value = true
    await nextTick()
    expect(root.innerHTML).toBe(
      '<!--teleport start--><div>teleported</div><!--teleport end--><div>root</div>',
    )
    expect(target.innerHTML).toBe('')

    // toggle back
    disabled.value = false
    await nextTick()
    expect(root.innerHTML).toBe(
      '<!--teleport start--><!--teleport end--><div>root</div>',
    )
    expect(target.innerHTML).toBe('<div>teleported</div>')
  })

  test(`the dir hooks of the Teleport's children should be called correctly`, async () => {
    const target = document.createElement('div')
    const root = document.createElement('div')
    const toggle = ref(true)

    const spy = vi.fn()
    const teardown = vi.fn()
    const dir: VaporDirective = vi.fn((el, source) => {
      spy()
      return teardown
    })

    const { mount } = define({
      setup() {
        return createComponent(
          VaporTeleport,
          {
            to: () => target,
          },
          {
            default: () => {
              return createIf(
                () => toggle.value,
                () => {
                  const n1 = template('<div>foo</div>')() as any
                  withVaporDirectives(n1, [[dir]])
                  return n1
                },
              )
            },
          },
        )
      },
    }).create()

    mount(root)
    expect(root.innerHTML).toBe('<!--teleport start--><!--teleport end-->')
    expect(target.innerHTML).toBe('<div>foo</div>')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(teardown).not.toHaveBeenCalled()

    toggle.value = false
    await nextTick()
    expect(root.innerHTML).toBe('<!--teleport start--><!--teleport end-->')
    expect(target.innerHTML).toBe('<!--if-->')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(teardown).toHaveBeenCalledTimes(1)
  })

  test(`should run directive cleanup when teleport branch is unmounted`, async () => {
    const target = document.createElement('div')
    const root = document.createElement('div')
    const show = ref(false)

    const spy = vi.fn()
    const teardown = vi.fn()
    const dir: VaporDirective = vi.fn(() => {
      spy()
      return teardown
    })

    const { mount } = define({
      setup() {
        return createIf(
          () => show.value,
          () =>
            createComponent(
              VaporTeleport,
              {
                to: () => target,
              },
              {
                default: () => {
                  const n1 = template('<div>foo</div>')() as any
                  withVaporDirectives(n1, [[dir]])
                  return n1
                },
              },
            ),
        )
      },
    }).create()

    mount(root)
    expect(root.innerHTML).toBe('<!--if-->')
    expect(target.innerHTML).toBe('')
    expect(spy).not.toHaveBeenCalled()

    show.value = true
    await nextTick()
    expect(root.innerHTML).toBe(
      '<!--teleport start--><!--teleport end--><!--if-->',
    )
    expect(target.innerHTML).toBe('<div>foo</div>')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(teardown).not.toHaveBeenCalled()

    show.value = false
    await nextTick()
    expect(root.innerHTML).toBe('<!--if-->')
    expect(target.innerHTML).toBe('')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(teardown).toHaveBeenCalledTimes(1)
  })

  test(`ensure that target changes when disabled are updated correctly when enabled`, async () => {
    const root = document.createElement('div')
    const target1 = document.createElement('div')
    const target2 = document.createElement('div')
    const target3 = document.createElement('div')
    const target = ref(target1)
    const disabled = ref(true)

    const { mount } = define({
      setup() {
        return createComponent(
          VaporTeleport,
          {
            to: () => target.value,
            disabled: () => disabled.value,
          },
          {
            default: () => template('<div>teleported</div>')(),
          },
        )
      },
    }).create()
    mount(root)

    disabled.value = false
    await nextTick()
    expect(target1.innerHTML).toBe('<div>teleported</div>')
    expect(target2.innerHTML).toBe('')
    expect(target3.innerHTML).toBe('')

    disabled.value = true
    await nextTick()
    target.value = target2
    await nextTick()
    expect(target1.innerHTML).toBe('')
    expect(target2.innerHTML).toBe('')
    expect(target3.innerHTML).toBe('')

    target.value = target3
    await nextTick()
    expect(target1.innerHTML).toBe('')
    expect(target2.innerHTML).toBe('')
    expect(target3.innerHTML).toBe('')

    disabled.value = false
    await nextTick()
    expect(target1.innerHTML).toBe('')
    expect(target2.innerHTML).toBe('')
    expect(target3.innerHTML).toBe('<div>teleported</div>')
  })

  test('toggle sibling node inside target node', async () => {
    const root = document.createElement('div')
    const show = ref(false)
    const { mount } = define({
      setup() {
        return createIf(
          () => (show.value ? 0 : 1),
          i =>
            i === 0
              ? createComponent(
                  VaporTeleport,
                  {
                    to: () => root,
                  },
                  {
                    default: () => template('<div>teleported</div>')(),
                  },
                )
              : template('<div>foo</div>')(),
          VaporIfFlags.CHAIN,
        )
      },
    }).create()

    mount(root)
    expect(root.innerHTML).toBe('<div>foo</div>')

    show.value = true
    await nextTick()
    expect(root.innerHTML).toBe(
      '<!--teleport start--><!--teleport end--><!--if--><div>teleported</div>',
    )

    show.value = false
    await nextTick()
    expect(root.innerHTML).toBe('<div>foo</div><!--if-->')
  })

  test('should remove teleport with insertion parent when toggled off', async () => {
    const root = document.createElement('div')
    const target = document.createElement('div')
    const show = ref(true)

    const { mount } = define({
      setup() {
        return createIf(
          () => show.value,
          () => {
            const n0 = template('<div></div>')()
            setInsertionState(n0 as any)
            createComponent(
              VaporTeleport,
              {
                to: () => target,
              },
              {
                default: () => template('<input>')(),
              },
            )
            return n0
          },
        )
      },
    }).create()

    mount(root)

    expect(root.innerHTML).toBe(
      '<div><!--teleport start--><!--teleport end--></div>',
    )
    expect(target.innerHTML).toBe('<input>')

    show.value = false
    await nextTick()

    expect(root.innerHTML).toBe('<!--if-->')
    expect(target.innerHTML).toBe('')
  })

  test('should unmount teleport nested under vdom components when toggled off', async () => {
    const root = document.createElement('div')
    document.body.appendChild(root)
    const show = ref(true)

    const Comp1 = defineComponent({
      setup(_, { slots }) {
        return () => renderSlot(slots, 'default')
      },
    })

    const Comp2 = defineComponent({
      setup(_, { slots }) {
        return () => renderSlot(slots, 'default')
      },
    })

    const App = defineVaporComponent({
      setup() {
        const n0 = template('<button></button>')()
        const n1 = createIf(
          () => show.value,
          () =>
            createComponent(Comp1 as any, null, {
              default: () =>
                createComponent(Comp2 as any, null, {
                  default: () =>
                    createComponent(
                      VaporTeleport,
                      {
                        to: () => 'body',
                      },
                      {
                        default: () => template('<input>')(),
                      },
                    ),
                }),
            }),
        )
        return [n0, n1]
      },
    })

    const app = createVaporApp(App)
    app.use(vaporInteropPlugin)
    try {
      app.mount(root)

      expect(document.body.querySelectorAll('input')).toHaveLength(1)

      show.value = false
      await nextTick()

      expect(root.innerHTML).toBe('<button></button><!--if-->')
      expect(document.body.querySelectorAll('input')).toHaveLength(0)

      show.value = true
      await nextTick()

      expect(root.innerHTML).toBe(
        '<button></button><!--teleport start--><!--teleport end--><!--if-->',
      )
      expect(document.body.querySelectorAll('input')).toHaveLength(1)
    } finally {
      app.unmount()
      root.remove()
    }
  })

  test('unmount previous sibling node inside target node', async () => {
    const root = document.createElement('div')
    const parentShow = ref(false)
    const childShow = ref(true)

    const { component: Comp } = define({
      setup() {
        return createComponent(
          VaporTeleport,
          { to: () => root },
          {
            default: () => {
              return template('<div>foo</div>')()
            },
          },
        )
      },
    })

    const { mount } = define({
      setup() {
        return createIf(
          () => (parentShow.value ? 0 : 1),
          i =>
            i === 0
              ? createIf(
                  () => (childShow.value ? 0 : 1),
                  j => (j === 0 ? createComponent(Comp) : template('bar')()),
                  VaporIfFlags.CHAIN,
                )
              : template('foo')(),
          VaporIfFlags.CHAIN,
        )
      },
    }).create()

    mount(root)
    expect(root.innerHTML).toBe('foo')

    parentShow.value = true
    await nextTick()
    expect(root.innerHTML).toBe(
      '<!--teleport start--><!--teleport end--><!--if--><div>foo</div>',
    )

    parentShow.value = false
    await nextTick()
    expect(root.innerHTML).toBe('foo<!--if-->')
  })

  test('accessing template refs inside teleport', async () => {
    const target = document.createElement('div')
    const tRef = ref()
    let tRefInMounted

    const { mount } = define({
      setup() {
        onMounted(() => {
          tRefInMounted = tRef.value
        })
        const n1 = createComponent(
          VaporTeleport,
          {
            to: () => target,
          },
          {
            default: () => {
              const setTemplateRef = createTemplateRefSetter()
              const n0 = template('<div>teleported</div>')() as any
              setTemplateRef(n0, tRef)
              return n0
            },
          },
        )
        return n1
      },
    }).create()
    mount(target)

    const child = target.children[0]
    expect(child.outerHTML).toBe(`<div>teleported</div>`)
    expect(tRefInMounted).toBe(child)
  })

  test('template ref on teleport points to its start placeholder', async () => {
    const target = document.createElement('div')
    const root = document.createElement('div')
    const tRef = ref()
    const fnRefValues: any[] = []
    let tRefInMounted

    const { app, mount } = define({
      setup() {
        onMounted(() => {
          tRefInMounted = tRef.value
        })
        const setTemplateRef = createTemplateRefSetter()
        const n0 = createComponent(
          VaporTeleport,
          { to: () => target },
          { default: () => template('<div>one</div>')() },
        )
        setTemplateRef(n0, tRef)
        const n1 = createComponent(
          VaporTeleport,
          { to: () => target },
          { default: () => template('<div>two</div>')() },
        )
        setTemplateRef(n1, el => {
          fnRefValues.push(el)
        })
        return [n0, n1]
      },
    }).create()
    mount(root)
    await nextTick()

    expect(root.innerHTML).toBe(
      `<!--teleport start--><!--teleport end-->` +
        `<!--teleport start--><!--teleport end-->`,
    )
    expect(target.innerHTML).toBe(`<div>one</div><div>two</div>`)

    // as vdom, the ref holds the teleport's start node in the main view
    expect(tRef.value).toBe(root.childNodes[0])
    expect(tRefInMounted).toBe(root.childNodes[0])
    expect(fnRefValues).toEqual([root.childNodes[2]])

    app.unmount()
    expect(tRef.value).toBe(null)
  })

  test('template ref on disabled teleport points to its start placeholder', async () => {
    const target = document.createElement('div')
    const root = document.createElement('div')
    const tRef = ref()

    const { mount } = define({
      setup() {
        const setTemplateRef = createTemplateRefSetter()
        const n0 = createComponent(
          VaporTeleport,
          { to: () => target, disabled: () => true },
          { default: () => template('<div>teleported</div>')() },
        )
        setTemplateRef(n0, tRef)
        return n0
      },
    }).create()
    mount(root)
    await nextTick()

    expect(tRef.value).toBe(root.childNodes[0])
    expect(tRef.value.data).toBe('teleport start')
  })

  test('with insertion state', async () => {
    const root = document.createElement('div')
    document.body.appendChild(root)

    const Comp = defineVaporComponent({
      setup() {
        return template('content')()
      },
    })

    const { app, mount } = define({
      setup() {
        const n0 = template('<div id="tt"></div>')()
        const n4 = template('<div></div>')() as any
        setInsertionState(n4)
        createComponent(
          VaporTeleport,
          { to: () => '#tt' },
          {
            default: () =>
              createComponent(Comp, null, {
                default: () => template('content')(),
              }),
          },
        )
        return [n0, n4]
      },
    }).create()

    mount(root)

    await nextTick()
    const target = document.querySelector('#tt')!
    expect(target.innerHTML).toBe('content')
    app.unmount()
  })

  describe('keeps creation order of teleports to the same target', () => {
    const tp = (text: string) =>
      createComponent(
        VaporTeleport,
        { to: () => '#tp-order' },
        { default: () => template(`<p>${text}</p>`)() },
      )
    // a teleport inside an element that is not in the document yet
    const inElement = (text: string) => {
      const el = template('<div></div>')() as any
      setInsertionState(el)
      tp(text)
      return el
    }
    // a component whose root is a teleport
    const Child = defineVaporComponent({
      props: { text: String },
      setup(props: any) {
        return tp(props.text)
      },
    })

    async function expectOrder(
      setup: () => any,
      expected = '<p>A</p><p>B</p><p>C</p>',
    ) {
      const root = document.createElement('div')
      document.body.appendChild(root)
      const target = document.createElement('div')
      target.id = 'tp-order'
      document.body.appendChild(target)
      const { app, mount } = define({ setup }).create()
      try {
        mount(root)
        await nextTick()
        expect(target.innerHTML).toBe(expected)
      } finally {
        app.unmount()
        target.remove()
        root.remove()
      }
    }

    test('in an element, then at a root', () =>
      expectOrder(() => [inElement('A'), tp('B'), inElement('C')]))

    test('at a root, then in an element', () =>
      expectOrder(() => [tp('A'), inElement('B'), tp('C')]))

    test('at the root of a child component', () =>
      expectOrder(() => [
        createComponent(Child, { text: () => 'A' }),
        inElement('B'),
        createComponent(Child, { text: () => 'C' }),
      ]))

    test('nested in a teleport', () =>
      expectOrder(
        () => {
          const el = template('<div></div>')() as any
          setInsertionState(el)
          createComponent(
            VaporTeleport,
            { to: () => '#tp-order' },
            { default: () => [tp('B'), template('<p>A</p>')()] },
          )
          return [el, tp('C')]
        },
        // the inner teleport's main-view markers are the outer's content.
        // As vdom, a deferred nested teleport is queued when the deferred
        // mount of its parent runs.
        '<!--teleport start--><!--teleport end-->' +
          (deferMode ? '<p>A</p><p>C</p><p>B</p>' : '<p>A</p><p>B</p><p>C</p>'),
      ))
  })

  test('avoid unnecessary update and transition', async () => {
    const target1 = document.createElement('div')
    const target2 = document.createElement('div')

    const target = shallowRef(target1)
    const defer = ref(false)
    const disabled = ref(false)
    const beforeEnter = vi.fn()

    define({
      setup() {
        const n4 = createComponent(
          VaporTeleport,
          {
            defer: () => defer.value,
            to: () => target.value,
            disabled: () => disabled.value,
          },
          {
            default: () =>
              createComponent(
                VaporTransition,
                {
                  appear: true,
                  css: false,
                  onBeforeEnter: beforeEnter,
                },
                {
                  default: () => template('<div>Teleport')(),
                },
              ),
          },
        )
        return n4
      },
    }).render()

    expect(beforeEnter).toHaveBeenCalledTimes(1)
    beforeEnter.mockClear()
    defer.value = true
    await nextTick()
    expect(beforeEnter).toHaveBeenCalledTimes(0)

    disabled.value = true
    await nextTick()
    expect(beforeEnter).toHaveBeenCalledTimes(0)

    target.value = target2
    await nextTick()
    expect(beforeEnter).toHaveBeenCalledTimes(0)
  })
}

test('should dispose target after v-for fast remove clears it', async () => {
  const items = ref([1])
  const App = compile(
    `<template>
      <div id="teleport-fast-remove-target">
        <template v-for="item in data" :key="item">
          <Teleport to="#teleport-fast-remove-target">
            <span>teleported</span>
          </Teleport>
          <i>item</i>
        </template>
      </div>
    </template>`,
    items,
  )
  const root = document.createElement('div')
  document.body.appendChild(root)
  const app = createVaporApp(App)

  try {
    app.mount(root)
    await nextTick()
    expect(
      root.querySelector('#teleport-fast-remove-target')!.textContent,
    ).toContain('teleported')

    items.value = []
    await nextTick()

    expect(
      root.querySelector('#teleport-fast-remove-target')!.textContent,
    ).toBe('')
  } finally {
    app.unmount()
    root.remove()
  }
})

test('should clean up old anchors when target changes', async () => {
  const targetA = document.createElement('div')
  const targetB = document.createElement('div')
  const target = ref(targetA)

  const { mount } = define({
    setup() {
      const n0 = createComponent(
        VaporTeleport,
        { to: () => target.value },
        { default: () => template('<div>teleported</div>')() },
      )
      return n0
    },
  }).create()
  const root = document.createElement('div')
  mount(root)
  await nextTick()

  const oldChildCount = targetA.childNodes.length
  expect(oldChildCount).toBeGreaterThan(0) // has targetStart + content + targetAnchor

  target.value = targetB
  await nextTick()

  // Old target should have no residual anchor nodes
  expect(targetA.childNodes.length).toBe(0)
  // New target should have the content
  expect(targetB.childNodes.length).toBe(oldChildCount)
})

test('should not duplicate main-view anchors when keyed list reorders teleport roots', async () => {
  const target = document.createElement('div')
  const items = ref([
    { id: 'one', text: 'one' },
    { id: 'two', text: 'two' },
  ])

  const { host } = define(() =>
    createFor(
      () => items.value,
      item =>
        createComponent(
          VaporTeleport,
          { to: () => target },
          { default: () => template(item.value.text)() },
        ),
      item => item.id,
    ),
  ).render()

  const countAnchors = (label: 'start' | 'end') =>
    (host.innerHTML.match(new RegExp(`<!--teleport ${label}-->`, 'g')) || [])
      .length

  expect(countAnchors('start')).toBe(2)
  expect(countAnchors('end')).toBe(2)

  items.value = [items.value[1], items.value[0]]
  await nextTick()

  expect(countAnchors('start')).toBe(2)
  expect(countAnchors('end')).toBe(2)
})

test('should anchor mid-list reorders on the teleport main-view placeholder', async () => {
  const target = document.createElement('div')
  const items = ref([
    { id: 'one', text: 'one' },
    { id: 'two', text: 'two' },
    { id: 'three', text: 'three' },
  ])

  const { host } = define(() =>
    createFor(
      () => items.value,
      item =>
        createComponent(
          VaporTeleport,
          { to: () => target },
          { default: () => template(item.value.text)() },
        ),
      item => item.id,
    ),
  ).render()

  const countAnchors = (label: 'start' | 'end') =>
    (host.innerHTML.match(new RegExp(`<!--teleport ${label}-->`, 'g')) || [])
      .length

  expect(countAnchors('start')).toBe(3)
  expect(target.textContent).toBe('onetwothree')

  // the moved row must resolve its anchor through the following teleport
  // row's main-view placeholder, not its teleported content
  items.value = [items.value[1], items.value[0], items.value[2]]
  await nextTick()

  expect(countAnchors('start')).toBe(3)
  expect(countAnchors('end')).toBe(3)
  expect(target.textContent).toBe('onetwothree')
})

test('should not move target children when keyed list reorders enabled teleport roots', async () => {
  const target = document.createElement('div')
  const items = ref([
    { id: 'one', text: 'one' },
    { id: 'two', text: 'two' },
  ])

  define(() =>
    createFor(
      () => items.value,
      item =>
        createComponent(
          VaporTeleport,
          { to: () => target },
          { default: () => template(item.value.text)() },
        ),
      item => item.id,
    ),
  ).render()

  const insertSpy = vi.spyOn(target, 'insertBefore')
  items.value = [items.value[1], items.value[0]]
  await nextTick()

  expect(insertSpy).not.toHaveBeenCalled()
})

test('should delay child setup until teleport target becomes available', async () => {
  const version = ref('one')
  const target = ref<any>('#missing-teleport-target')
  const setups: string[] = []

  const Child = defineVaporComponent({
    props: { msg: String },
    setup(props) {
      setups.push(String(props.msg))
      const n0 = template('<div> </div>')() as any
      const x0 = child(n0) as any
      renderEffect(() => setText(x0, String(props.msg)))
      return n0
    },
  })

  const { mount } = define({
    setup() {
      return createComponent(
        VaporTeleport,
        { to: () => target.value },
        {
          default: () => {
            const current = version.value
            return createComponent(Child, { msg: () => current })
          },
        },
      )
    },
  }).create()

  const root = document.createElement('div')
  mount(root)
  expect('Failed to locate Teleport target').toHaveBeenWarned()
  expect('Invalid Teleport target on mount').toHaveBeenWarned()
  expect(setups).toEqual([])
  expect(root.innerHTML).toBe('<!--teleport start--><!--teleport end-->')

  version.value = 'two'
  await nextTick()
  version.value = 'three'
  await nextTick()
  expect(setups).toEqual([])

  const targetEl = document.createElement('div')
  target.value = targetEl
  await nextTick()

  expect(setups).toEqual(['three'])
  expect(targetEl.innerHTML).toBe('<div>three</div>')
})

test('should not call update hooks when mounting teleport inside an element', async () => {
  const target = document.createElement('div')
  const state = reactive({ msg: 'one' })
  const beforeUpdate = vi.fn()
  const updated = vi.fn()
  const App = compile(
    `<script setup vapor>
      import { onBeforeUpdate, onUpdated } from 'vue'
      const data = _data
      onBeforeUpdate(data.beforeUpdate)
      onUpdated(data.updated)
    </script>
    <template>
      <div>
        <Teleport :to="data.target"><p>{{ data.state.msg }}</p></Teleport>
      </div>
    </template>`,
    { target, state, beforeUpdate, updated } as any,
  )

  define(App).render()
  await nextTick()
  expect(target.innerHTML).toBe('<p>one</p>')
  expect(beforeUpdate).toHaveBeenCalledTimes(0)
  expect(updated).toHaveBeenCalledTimes(0)

  state.msg = 'two'
  await nextTick()
  expect(target.innerHTML).toBe('<p>two</p>')
  expect(beforeUpdate).toHaveBeenCalledTimes(1)
  expect(updated).toHaveBeenCalledTimes(1)
})

// a Teleport root is not kept alive (vdom): the delayed child mounts once the
// target is available and is unmounted with its branch
test('does not keep a delayed teleported child alive under KeepAlive', async () => {
  const show = ref(true)
  const target = ref<any>('#missing-teleport-target-keepalive')
  const hooks = {
    mounted: vi.fn(),
    activated: vi.fn(),
    deactivated: vi.fn(),
    unmounted: vi.fn(),
  }

  const Child = defineVaporComponent({
    name: 'DelayedTeleportKeepAliveChild',
    setup() {
      onMounted(hooks.mounted)
      onActivated(hooks.activated)
      onDeactivated(hooks.deactivated)
      onUnmounted(hooks.unmounted)
      return template('<div>child</div>')()
    },
  })

  const { mount } = define({
    setup() {
      return createComponent(VaporKeepAlive, null, {
        default: () =>
          createIf(
            () => show.value,
            () =>
              createComponent(
                VaporTeleport,
                { to: () => target.value },
                {
                  default: () => createComponent(Child),
                },
              ),
          ),
      })
    },
  }).create()

  const root = document.createElement('div')
  mount(root)

  expect('Failed to locate Teleport target').toHaveBeenWarned()
  expect('Invalid Teleport target on mount').toHaveBeenWarned()
  expect(hooks.mounted).toHaveBeenCalledTimes(0)
  expect(root.innerHTML).toBe('<!--teleport start--><!--teleport end-->')

  const targetEl = document.createElement('div')
  target.value = targetEl
  await nextTick()

  expect(targetEl.innerHTML).toBe('<div>child</div>')
  expect(hooks.mounted).toHaveBeenCalledTimes(1)
  expect(hooks.activated).toHaveBeenCalledTimes(0)

  show.value = false
  await nextTick()

  expect(targetEl.innerHTML).toBe('')
  expect(hooks.deactivated).toHaveBeenCalledTimes(0)
  expect(hooks.unmounted).toHaveBeenCalledTimes(1)

  show.value = true
  await nextTick()

  expect(targetEl.innerHTML).toBe('<div>child</div>')
  expect(hooks.mounted).toHaveBeenCalledTimes(2)
  expect(hooks.activated).toHaveBeenCalledTimes(0)
})

test('should reapply css vars when teleport root children are replaced', async () => {
  const target = document.createElement('div')
  document.body.appendChild(target)

  const state = reactive({ color: 'red' })
  const showAlt = ref(false)

  define({
    setup() {
      useVaporCssVars(() => state)
      return createComponent(
        VaporTeleport,
        { to: () => target },
        {
          default: () =>
            createIf(
              () => (showAlt.value ? 0 : 1),
              i =>
                i === 0
                  ? template('<p>alt</p>', 1)()
                  : template('<span>base</span>', 1)(),
              VaporIfFlags.CHAIN,
            ),
        },
      )
    },
  }).render()
  await nextTick()

  showAlt.value = true
  await nextTick()

  const teleported = target.firstElementChild as HTMLElement
  expect(teleported.tagName).toBe('P')
  expect(teleported.style.getPropertyValue('--color')).toBe('red')

  state.color = 'blue'
  await nextTick()

  expect(teleported.style.getPropertyValue('--color')).toBe('blue')
})

test('should reapply css vars when invalid target keeps children in main view', async () => {
  const state = reactive({ color: 'red' })
  const disabled = ref(true)
  const showAlt = ref(false)

  const { host } = define({
    setup() {
      useVaporCssVars(() => state)
      return createComponent(
        VaporTeleport,
        {
          to: () => '#missing-teleport-target',
          disabled: () => disabled.value,
        },
        {
          default: () =>
            createIf(
              () => (showAlt.value ? 0 : 1),
              i =>
                i === 0
                  ? template('<p>alt</p>', 1)()
                  : template('<span>base</span>', 1)(),
              VaporIfFlags.CHAIN,
            ),
        },
      )
    },
  }).render()
  await nextTick()

  expect((host.firstElementChild as HTMLElement).tagName).toBe('SPAN')

  disabled.value = false
  await nextTick()
  expect('Failed to locate Teleport target').toHaveBeenWarned()
  expect('Invalid Teleport target').toHaveBeenWarned()

  showAlt.value = true
  await nextTick()

  const teleported = host.firstElementChild as HTMLElement
  expect(teleported.tagName).toBe('P')
  expect(teleported.style.getPropertyValue('--color')).toBe('red')

  state.color = 'blue'
  await nextTick()

  expect(teleported.style.getPropertyValue('--color')).toBe('blue')
})

describe('mounts the content before the mounted hooks of its children', () => {
  const Child = compile(
    `<script setup vapor>
      import { onMounted, useTemplateRef } from 'vue'
      const input = useTemplateRef('input')
      onMounted(() => input.value.focus())
    </script>
    <template>
      <input ref="input">
    </template>`,
    ref(),
  )
  const Wrapper = compile(
    `<template>
      <Teleport to="#tp-mounted">
        <section>
          <components.Child />
        </section>
      </Teleport>
    </template>`,
    ref(),
    { Child },
  )

  async function expectFocused(template: string) {
    const root = document.createElement('div')
    const target = document.createElement('div')
    target.id = 'tp-mounted'
    document.body.append(root, target)
    const app = createVaporApp(compile(template, ref(), { Child, Wrapper }))
    try {
      app.mount(root)
      await nextTick()
      const input = target.querySelector('input')
      expect(input).not.toBeNull()
      expect(document.activeElement).toBe(input)
    } finally {
      app.unmount()
      target.remove()
      root.remove()
    }
  }

  test('teleport inside an element', () =>
    expectFocused(
      `<template>
        <div>
          <Teleport to="#tp-mounted">
            <section>
              <components.Child />
            </section>
          </Teleport>
        </div>
      </template>`,
    ))

  test('teleport at the root of a component inside an element', () =>
    expectFocused(
      `<template>
        <div>
          <components.Wrapper />
        </div>
      </template>`,
    ))
})

test('places an initially disabled teleport after the teleports nested in it', async () => {
  const data = ref({ disabled: true })
  const root = document.createElement('div')
  const target = document.createElement('div')
  target.id = 'tp-nested-disabled'
  document.body.append(root, target)
  const app = createVaporApp(
    compile(
      `<template>
        <Teleport to="#tp-nested-disabled" :disabled="data.disabled">
          <p>A</p>
          <Teleport to="#tp-nested-disabled">
            <p>B</p>
          </Teleport>
        </Teleport>
      </template>`,
      data,
    ),
  )
  try {
    app.mount(root)
    await nextTick()
    expect(target.textContent).toBe('B')

    data.value.disabled = false
    await nextTick()
    expect(target.textContent).toBe('BA')
  } finally {
    app.unmount()
    target.remove()
    root.remove()
  }
})

describe('teleports to a target rendered by the same template', () => {
  async function withApp(
    App: any,
    assert: (root: Element) => void | Promise<void>,
  ) {
    const root = document.createElement('div')
    document.body.appendChild(root)
    const app = createVaporApp(App)
    try {
      app.mount(root)
      await nextTick()
      await assert(root)
    } finally {
      app.unmount()
      root.remove()
    }
  }

  const text = (root: Element, id = 'tp-same-template') =>
    root.querySelector(`#${id}`)!.textContent

  test('in an element, then at the root', () =>
    withApp(
      compile(
        `<template>
          <div id="tp-same-template" />
          <header>
            <Teleport to="#tp-same-template">
              <p>A</p>
            </Teleport>
          </header>
          <Teleport to="#tp-same-template">
            <p>B</p>
          </Teleport>
        </template>`,
        ref(),
      ),
      root => expect(text(root)).toBe('AB'),
    ))

  test('at the root, then in an element', () =>
    withApp(
      compile(
        `<template>
          <div id="tp-same-template" />
          <Teleport to="#tp-same-template">
            <p>A</p>
          </Teleport>
          <header>
            <Teleport to="#tp-same-template">
              <p>B</p>
            </Teleport>
          </header>
        </template>`,
        ref(),
      ),
      root => expect(text(root)).toBe('AB'),
    ))

  test('initially disabled, in an element, then at the root', () => {
    const data = ref({ disabled: true })
    return withApp(
      compile(
        `<template>
          <div id="tp-same-template" />
          <header>
            <Teleport to="#tp-same-template" :disabled="data.disabled">
              <p>A</p>
            </Teleport>
          </header>
          <Teleport to="#tp-same-template" :disabled="data.disabled">
            <p>B</p>
          </Teleport>
        </template>`,
        data,
      ),
      async root => {
        expect(text(root)).toBe('')
        data.value.disabled = false
        await nextTick()
        expect(text(root)).toBe('AB')
      },
    )
  })

  test('initially disabled, with a nested teleport', () => {
    const data = ref({ disabled: true })
    return withApp(
      compile(
        `<template>
          <div id="tp-same-template" />
          <header>
            <Teleport to="#tp-same-template" :disabled="data.disabled">
              <p>B</p>
              <Teleport to="#tp-same-template">
                <p>A</p>
              </Teleport>
            </Teleport>
          </header>
          <Teleport to="#tp-same-template">
            <p>C</p>
          </Teleport>
        </template>`,
        data,
      ),
      async root => {
        expect(text(root)).toBe('AC')
        data.value.disabled = false
        await nextTick()
        expect(text(root)).toBe('ABC')
      },
    )
  })

  test('deferred and disabled, with a nested teleport', () =>
    withApp(
      compile(
        `<template>
          <div id="tp-same-template" />
          <header>
            <Teleport defer to="#tp-same-template" disabled>
              <p>C</p>
              <Teleport to="#tp-same-template">
                <p>B</p>
              </Teleport>
            </Teleport>
          </header>
          <Teleport to="#tp-same-template">
            <p>A</p>
          </Teleport>
        </template>`,
        ref(),
      ),
      root => expect(text(root)).toBe('AB'),
    ))

  test('in an element with a nested teleport, then at the root', () => {
    const data = ref<boolean[]>([])
    const Child = compile(
      `<script setup vapor>
        import { onMounted, useTemplateRef } from 'vue'
        const data = _data
        const el = useTemplateRef('el')
        onMounted(() => data.value.push(el.value.isConnected))
      </script>
      <template>
        <p ref="el">A</p>
      </template>`,
      data,
    )
    return withApp(
      compile(
        `<template>
          <div id="tp-same-template" />
          <header>
            <Teleport to="#tp-same-template">
              <section>
                <components.Child />
              </section>
              <Teleport to="#tp-same-template">
                <p>B</p>
              </Teleport>
            </Teleport>
          </header>
          <Teleport to="#tp-same-template">
            <p>C</p>
          </Teleport>
        </template>`,
        data,
        { Child },
      ),
      root => {
        expect(text(root)).toBe('ABC')
        expect(data.value).toEqual([true])
      },
    )
  })

  test('with a teleport nested in a teleport to another target', async () => {
    for (const outer of [
      `<Teleport to="#tp-same-template-y">
        <Teleport to="#tp-same-template">
          <p>B</p>
        </Teleport>
      </Teleport>`,
      `<header>
        <Teleport to="#tp-same-template-y">
          <Teleport to="#tp-same-template">
            <p>B</p>
          </Teleport>
        </Teleport>
      </header>
      <Teleport to="#tp-same-template-y">
        <p>C</p>
      </Teleport>`,
    ]) {
      await withApp(
        compile(
          `<template>
            <div id="tp-same-template" />
            <div id="tp-same-template-y" />
            <header>
              <Teleport to="#tp-same-template">
                <p>A</p>
              </Teleport>
            </header>
            ${outer}
          </template>`,
          ref(),
        ),
        root => expect(text(root)).toBe('AB'),
      )
    }
  })

  test('in a teleport mounted into an outside target', async () => {
    const outside = document.createElement('div')
    outside.id = 'tp-same-template-outside'
    document.body.appendChild(outside)
    try {
      await withApp(
        compile(
          `<template>
            <div id="tp-same-template" />
            <section>
              <Teleport to="#tp-same-template-outside">
                <header>
                  <Teleport to="#tp-same-template">
                    <p>A</p>
                  </Teleport>
                </header>
              </Teleport>
            </section>
            <header>
              <Teleport to="#tp-same-template">
                <p>B</p>
              </Teleport>
            </header>
          </template>`,
          ref(),
        ),
        root => expect(text(root)).toBe('AB'),
      )
    } finally {
      outside.remove()
    }
  })

  test('in a teleport at the root of content mounted into an outside target', async () => {
    const outside = document.createElement('div')
    outside.id = 'tp-same-template-outside'
    document.body.appendChild(outside)
    try {
      await withApp(
        compile(
          `<template>
            <div id="tp-same-template" />
            <section>
              <Teleport to="#tp-same-template-outside">
                <Teleport to="#tp-same-template">
                  <p>A</p>
                </Teleport>
              </Teleport>
            </section>
            <header>
              <Teleport to="#tp-same-template">
                <p>B</p>
              </Teleport>
            </header>
          </template>`,
          ref(),
        ),
        root => expect(text(root)).toBe('AB'),
      )
    } finally {
      outside.remove()
    }
  })

  test('in a teleport, to a target rendered with its source', () =>
    withApp(
      compile(
        `<template>
          <div id="tp-same-template" />
          <header>
            <div id="tp-same-template-y" />
            <Teleport to="#tp-same-template">
              <Teleport to="#tp-same-template-y">
                <p>A</p>
              </Teleport>
            </Teleport>
          </header>
        </template>`,
        ref(),
      ),
      root => expect(text(root, 'tp-same-template-y')).toBe('A'),
    ))

  test('with targets rendered in teleported content', () =>
    withApp(
      compile(
        `<template>
          <div id="tp-same-template-carrier" />
          <Teleport to="#tp-same-template-carrier">
            <div id="tp-same-template-x" />
            <Teleport to="#tp-same-template-x">
              <div id="tp-same-template" />
              <header>
                <Teleport to="#tp-same-template">
                  <i />
                </Teleport>
              </header>
            </Teleport>
            <Teleport to="#tp-same-template">
              <p>A</p>
            </Teleport>
            <section>
              <Teleport to="#tp-same-template-carrier">
                <header>
                  <Teleport to="#tp-same-template">
                    <p>B</p>
                  </Teleport>
                </header>
              </Teleport>
            </section>
          </Teleport>
        </template>`,
        ref(),
      ),
      root => expect(text(root)).toBe('AB'),
    ))

  test('in a branch rendered after mount', () => {
    const data = ref({ show: false })
    return withApp(
      compile(
        `<template>
          <template v-if="data.show">
            <div id="tp-same-template" />
            <header>
              <Teleport to="#tp-same-template">
                <p>A</p>
              </Teleport>
            </header>
            <Teleport to="#tp-same-template">
              <p>B</p>
            </Teleport>
          </template>
        </template>`,
        data,
      ),
      async root => {
        data.value.show = true
        await nextTick()
        expect(text(root)).toBe('AB')
      },
    )
  })

  test('mounts the content before the mounted hook of its parent', async () => {
    for (const teleport of [
      `<Teleport to="#tp-same-template">
        <components.Child />
      </Teleport>`,
      `<header>
        <Teleport to="#tp-same-template">
          <components.Child />
        </Teleport>
      </header>`,
    ]) {
      const data = ref<string[]>([])
      const Child = compile(
        `<script setup vapor>
          import { onMounted } from 'vue'
          const data = _data
          onMounted(() => data.value.push('child'))
        </script>
        <template>
          <p>A</p>
        </template>`,
        data,
      )
      await withApp(
        compile(
          `<script setup vapor>
            import { onMounted } from 'vue'
            const data = _data
            const components = _components
            onMounted(() => data.value.push('parent'))
          </script>
          <template>
            <div id="tp-same-template" />
            ${teleport}
          </template>`,
          data,
          { Child },
        ),
        () => expect(data.value).toEqual(['child', 'parent']),
      )
    }
  })

  test('releases a teleport that never enters the document', async () => {
    const container = document.createElement('div')
    const App = compile(
      `<template>
        <div>
          <Teleport to="#tp-same-template" disabled>
            <p>A</p>
          </Teleport>
        </div>
      </template>`,
      ref(),
    )
    let app = createVaporApp(App)
    app.mount(container)
    app.unmount()
    app = createVaporApp(App)
    app.mount(container)
    await nextTick()
    app.unmount()
    expect((container as any).$tp).toBeUndefined()
  })
})

test('moves the target anchors of a disabled teleport to the target resolved when its source enters the document', async () => {
  const data = ref({ disabled: true })
  const outside = document.createElement('div')
  outside.className = 'tp-reresolved'
  const root = document.createElement('div')
  document.body.append(root, outside)
  const app = createVaporApp(
    compile(
      `<template>
        <div class="tp-reresolved" />
        <section>
          <Teleport to=".tp-reresolved" :disabled="data.disabled">
            <p>A</p>
          </Teleport>
          <i />
        </section>
        <Teleport defer to=".tp-reresolved">
          <p>B</p>
        </Teleport>
      </template>`,
      data,
    ),
  )
  try {
    app.mount(root)
    await nextTick()
    data.value.disabled = false
    await nextTick()
    expect(root.querySelector('.tp-reresolved')!.textContent).toBe('AB')
    expect(outside.textContent).toBe('')
  } finally {
    app.unmount()
    root.remove()
    outside.remove()
  }
})

test('does not remount teleported children when a v-for selector updates', async () => {
  const data = ref({
    tabs: ['a', 'b', 'c'],
    active: 'a',
  })
  const mounted = vi.fn()
  const unmounted = vi.fn()
  const Child = defineVaporComponent({
    setup() {
      onMounted(mounted)
      onUnmounted(unmounted)
      return template('<i>child</i>')()
    },
  })
  const root = document.createElement('div')
  const target = document.createElement('div')
  target.id = 'tp-selector-remount'
  document.body.append(root, target)
  const app = createVaporApp(
    compile(
      `<template>
        <Teleport to="#tp-selector-remount">
          <div class="modal">
            <button
              v-for="tab in data.tabs"
              :key="tab"
              :class="{ active: tab === data.active }"
            >{{ tab }}</button>
            <components.Child />
          </div>
        </Teleport>
      </template>`,
      data,
      { Child },
    ),
  )
  try {
    app.mount(root)
    await nextTick()
    const modalBefore = target.querySelector('.modal')!
    expect(modalBefore).not.toBeNull()
    expect(target.querySelector('.active')!.textContent).toBe('a')
    expect(mounted).toHaveBeenCalledTimes(1)
    expect(unmounted).toHaveBeenCalledTimes(0)

    data.value.active = 'b'
    await nextTick()
    expect(target.querySelector('.modal')).toBe(modalBefore)
    expect(target.querySelector('.active')!.textContent).toBe('b')
    expect(mounted).toHaveBeenCalledTimes(1)
    expect(unmounted).toHaveBeenCalledTimes(0)

    data.value.active = 'c'
    await nextTick()
    expect(target.querySelector('.modal')).toBe(modalBefore)
    expect(target.querySelector('.active')!.textContent).toBe('c')
    expect(mounted).toHaveBeenCalledTimes(1)
    expect(unmounted).toHaveBeenCalledTimes(0)
  } finally {
    app.unmount()
    root.remove()
    target.remove()
  }
})

describe('a teleport is slot content whatever it has mounted, as in vdom', () => {
  const sfc = (template: string) =>
    `<script setup>
      const data = _data; const components = _components
    </script>
    <template>${template}</template>`

  describe.each([
    ['vapor', true],
    ['vdom', false],
  ])('%s', (_, vapor) => {
    test.each([
      [
        'deferred',
        `<components.F>
          <Teleport v-if="data.show" defer to="#tp-slot">content</Teleport>
        </components.F>`,
        'content',
      ],
      [
        'empty',
        `<components.F>
          <Teleport v-if="data.show" to="#tp-slot">
            <span v-if="data.none" />
          </Teleport>
        </components.F>`,
        '',
      ],
    ])('%s teleport replaces the slot fallback', async (_, template, text) => {
      const data = ref({ show: false, none: false })
      const F = compile(sfc(`<slot>fallback</slot>`), data, {}, { vapor })
      const App = compile(sfc(template), data, { F }, { vapor })
      const root = document.createElement('div')
      const target = document.createElement('div')
      target.id = 'tp-slot'
      document.body.append(root, target)
      const app = vapor ? createVaporApp(App) : createApp(App)
      try {
        app.mount(root)
        await nextTick()
        expect(root.textContent).toBe('fallback')

        data.value.show = true
        await nextTick()
        expect(root.textContent).toBe('')
        expect(target.textContent).toBe(text)

        data.value.show = false
        await nextTick()
        expect(root.textContent).toBe('fallback')
        expect(target.textContent).toBe('')
      } finally {
        app.unmount()
        root.remove()
        target.remove()
      }
    })
  })
})

describe('state read by v-once content does not re-render the children, as in vdom', () => {
  describe.each([
    ['vapor', true],
    ['vdom', false],
  ])('%s', (_, vapor) => {
    test.each([
      ['binding', `<div v-once>{{ data.msg }}</div>`],
      ['v-if', `<div v-if="data.show" v-once>{{ data.msg }}</div>`],
    ])('%s', async (_, content) => {
      const data = ref({ msg: 'a', show: true, mounts: 0, unmounts: 0 })
      const Child = compile(
        `<script setup>
          import { onMounted, onUnmounted } from 'vue'
          const data = _data
          defineProps(['msg'])
          onMounted(() => data.value.mounts++)
          onUnmounted(() => data.value.unmounts++)
        </script>
        <template><i>{{ msg }}</i></template>`,
        data,
        {},
        { vapor },
      )
      const App = compile(
        `<script setup>
          const data = _data; const components = _components
        </script>
        <template>
          <Teleport to="#tp-once">
            ${content}
            <components.Child :msg="data.msg" />
          </Teleport>
        </template>`,
        data,
        { Child },
        { vapor },
      )
      const root = document.createElement('div')
      const target = document.createElement('div')
      target.id = 'tp-once'
      document.body.append(root, target)
      const app = vapor ? createVaporApp(App) : createApp(App)
      try {
        app.mount(root)
        await nextTick()
        const once = target.firstElementChild
        expect(target.textContent).toBe('aa')

        data.value.msg = 'b'
        data.value.show = false
        await nextTick()
        expect(target.firstElementChild).toBe(once)
        expect(target.textContent).toBe('ab')
        expect(data.value.mounts).toBe(1)
        expect(data.value.unmounts).toBe(0)
      } finally {
        app.unmount()
        root.remove()
        target.remove()
      }
    })
  })
})

test('hands a warning raised while deferred children render to the app warnHandler', async () => {
  const data = ref({
    read: () => (warn('from teleport children'), 'x'),
  })
  const warnHandler = vi.fn()
  const root = document.createElement('div')
  const target = document.createElement('div')
  target.id = 'tp-warn-context'
  document.body.append(root, target)
  const app = createVaporApp(
    compile(
      `<template>
        <Teleport defer to="#tp-warn-context">
          <div v-once>{{ data.read() }}</div>
        </Teleport>
      </template>`,
      data,
    ),
  )
  app.config.warnHandler = warnHandler
  try {
    app.mount(root)
    await nextTick()
    expect(target.textContent).toBe('x')
    expect(warnHandler).toHaveBeenCalledTimes(1)
    expect(warnHandler.mock.calls[0][0]).toBe('from teleport children')
  } finally {
    app.unmount()
    root.remove()
    target.remove()
  }
})

test('does not re-render a vdom owner for state written while deferred children render', async () => {
  const data = ref({ count: 0 })
  const updated = vi.fn()
  const Owner = compile(
    `<script setup>
      import { onUpdated } from 'vue'
      onUpdated(_components.updated)
    </script>
    <template>
      <div><slot /></div>
    </template>`,
    data,
    { updated },
    { vapor: false },
  )
  const Writer = compile(
    `<script setup vapor>
      _data.value.count++
    </script>
    <template>
      <b>writer</b>
    </template>`,
    data,
  )
  const root = document.createElement('div')
  const target = document.createElement('div')
  target.id = 'tp-vdom-owner-write'
  document.body.append(root, target)
  const app = createVaporApp(
    compile(
      `<template>
        <components.Owner>
          <span>{{ data.count }}</span>
          <Teleport defer to="#tp-vdom-owner-write">
            <components.Writer />
          </Teleport>
        </components.Owner>
      </template>`,
      data,
      { Owner, Writer },
    ),
  ).use(vaporInteropPlugin)
  try {
    app.mount(root)
    await nextTick()
    expect(target.innerHTML).toBe('<b>writer</b>')
    expect(root.querySelector('span')!.textContent).toBe('1')
    expect(updated).not.toHaveBeenCalled()
  } finally {
    app.unmount()
    root.remove()
    target.remove()
  }
})

test('follows a prop added later to a reactive v-bind object', async () => {
  const data = ref({ opts: {} as Record<string, any> })
  const root = document.createElement('div')
  const target = document.createElement('div')
  target.id = 'tp-vbind-added'
  document.body.append(root, target)
  const app = createVaporApp(
    compile(
      `<template>
        <Teleport to="#tp-vbind-added" v-bind="data.opts">
          <b>x</b>
        </Teleport>
      </template>`,
      data,
    ),
  )
  try {
    app.mount(root)
    await nextTick()
    expect(target.innerHTML).toBe('<b>x</b>')

    data.value.opts.disabled = true
    await nextTick()
    expect(target.innerHTML).toBe('')
    expect(root.querySelector('b')).not.toBe(null)
  } finally {
    app.unmount()
    root.remove()
    target.remove()
  }
})

test('evaluates a binding the teleport does not use, updating the owner with it', async () => {
  const read = vi.fn((n: number) => n)
  const updated = vi.fn()
  const data = ref({ n: 0, read, updated })
  const root = document.createElement('div')
  const target = document.createElement('div')
  target.id = 'tp-extra-binding'
  document.body.append(root, target)
  const app = createVaporApp(
    compile(
      `<script setup vapor>
        import { onUpdated } from 'vue'
        const data = _data
        onUpdated(() => data.value.updated())
      </script>
      <template>
        <Teleport to="#tp-extra-binding" :data-revision="data.read(data.n)">
          <b>x</b>
        </Teleport>
      </template>`,
      data,
    ),
  )
  try {
    app.mount(root)
    await nextTick()
    expect(read).toHaveBeenCalledTimes(1)

    data.value.n++
    await nextTick()
    expect(read).toHaveBeenCalledTimes(2)
    expect(updated).toHaveBeenCalledTimes(1)
  } finally {
    app.unmount()
    root.remove()
    target.remove()
  }
})

test('removes the children of a disabled teleport whose end anchor left the DOM', async () => {
  const root = document.createElement('div')
  const target = document.createElement('div')
  target.id = 'tp-anchor-dropped'
  document.body.append(root, target)
  const app = createVaporApp(
    compile(
      `<template>
        <Teleport disabled to="#tp-anchor-dropped">
          <b>x</b>
        </Teleport>
      </template>`,
      ref({}),
    ),
  )
  try {
    app.mount(root)
    await nextTick()
    // what `normalize()` does to the empty text anchors of a production build
    root.lastChild!.remove()
    expect(root.innerHTML).toBe('<!--teleport start--><b>x</b>')
  } finally {
    app.unmount()
    expect(root.innerHTML).toBe('')
    root.remove()
    target.remove()
  }
})

test('removes the children of a conditional disabled teleport after its anchors left the DOM', async () => {
  const data = ref({ show: true })
  const root = document.createElement('div')
  const target = document.createElement('div')
  target.id = 'tp-anchors-dropped'
  document.body.append(root, target)
  const app = createVaporApp(
    compile(
      `<template>
        <Teleport v-if="data.show" disabled to="#tp-anchors-dropped">
          <b>x</b>
        </Teleport>
      </template>`,
      data,
    ),
  )
  try {
    app.mount(root)
    await nextTick()
    // what `normalize()` does to the empty text anchors of a production build
    Array.from(root.childNodes).forEach(
      node => node.nodeType === 8 && node.remove(),
    )
    expect(root.innerHTML).toBe('<b>x</b>')

    data.value.show = false
    await nextTick()
    expect(root.innerHTML).toBe('')
  } finally {
    app.unmount()
    root.remove()
    target.remove()
  }
})

test('a vdom owner re-renders for state the children of a teleport in v-once slot content write', async () => {
  const data = ref({ count: 0, show: false })
  const beforeUpdate = vi.fn()
  const Owner = compile(
    `<script setup>
      import { onBeforeUpdate } from 'vue'
      const data = _data
      onBeforeUpdate(_components.beforeUpdate)
    </script>
    <template>
      <div><slot v-if="data.show" /></div>
    </template>`,
    data,
    { beforeUpdate },
    { vapor: false },
  )
  const Writer = compile(
    `<script setup vapor>
      _data.value.count++
    </script>
    <template>
      <b>writer</b>
    </template>`,
    data,
  )
  const Forward = compile(
    `<template>
      <components.Owner>
        <i>{{ data.count }}</i>
        <slot v-once />
      </components.Owner>
    </template>`,
    data,
    { Owner },
  )
  const root = document.createElement('div')
  const target = document.createElement('div')
  target.id = 'tp-once-vdom-owner'
  document.body.append(root, target)
  const app = createVaporApp(
    compile(
      `<template>
        <components.Forward>
          <Teleport to="#tp-once-vdom-owner">
            <components.Writer />
          </Teleport>
        </components.Forward>
      </template>`,
      data,
      { Forward, Writer },
    ),
  ).use(vaporInteropPlugin)
  try {
    app.mount(root)
    await nextTick()
    data.value.show = true
    await nextTick()
    expect(target.innerHTML).toBe('<b>writer</b>')
    expect(root.querySelector('i')!.textContent).toBe('1')
    expect(beforeUpdate).toHaveBeenCalledTimes(2)
  } finally {
    app.unmount()
    root.remove()
    target.remove()
  }
})

test('a host with onServerPrefetch is the useId boundary after a deferred disabled teleport in its slot', async () => {
  const data = ref({})
  const Host = compile(
    `<script setup vapor>
      import { onServerPrefetch, useId } from 'vue'
      onServerPrefetch(() => Promise.resolve())
    </script>
    <template>
      <div>
        <slot />
        <i v-once :id="useId()" />
      </div>
    </template>`,
    data,
  )
  const root = document.createElement('div')
  const target = document.createElement('div')
  target.id = 'tp-prefetch-host'
  document.body.append(root, target)
  const app = createVaporApp(
    compile(
      `<template>
        <components.Host>
          <Teleport disabled defer to="#tp-prefetch-host">
            <b>x</b>
          </Teleport>
        </components.Host>
      </template>`,
      data,
      { Host },
    ),
  )
  try {
    app.mount(root)
    await nextTick()
    expect(root.querySelector('i')!.id).toBe('v-0-0')
  } finally {
    app.unmount()
    root.remove()
    target.remove()
  }
})

test('keeps the useId boundary while Suspense delays a static teleport', async () => {
  const data = ref({})
  const Host = compile(
    `<script setup vapor>
      import { onServerPrefetch, useId } from 'vue'
      onServerPrefetch(() => Promise.resolve())
    </script>
    <template>
      <div>
        <Teleport to="body"><b /></Teleport>
        <i v-once :id="useId()" />
      </div>
    </template>`,
    data,
  )
  const App = compile(
    `<script setup>const Host = _components.Host</script>
    <template><Suspense><Host /></Suspense></template>`,
    data,
    { Host },
    { vapor: false },
  )
  const root = document.createElement('div')
  const app = createApp(App).use(vaporInteropPlugin)
  try {
    app.mount(root)
    await nextTick()
    expect(root.querySelector('i')!.id).toBe('v-0-0')
  } finally {
    app.unmount()
  }
})

describe('VaporStaticTeleport (isolated without full props hooks)', () => {
  async function loadIsolatedRuntime() {
    vi.resetModules()
    const [utils, teleportState, suspenseState, transitionState, interopState] =
      await Promise.all([
        import('../_utils'),
        import('../../src/teleport'),
        import('../../src/suspense'),
        import('../../src/transition'),
        import('../../src/vdomInteropState'),
      ])
    return {
      compile: utils.compile,
      runtimeDom: utils.runtimeDom,
      runtimeVapor: utils.runtimeVapor,
      teleportState,
      suspenseState,
      transitionState,
      interopState,
    }
  }

  test('mounts, updates, and cleans up without full Teleport/Suspense/Transition/interop flags', async () => {
    const {
      compile: compileFresh,
      runtimeDom,
      runtimeVapor,
      teleportState,
      suspenseState,
      transitionState,
      interopState,
    } = await loadIsolatedRuntime()

    const root = document.createElement('div')
    const target = document.createElement('div')
    target.id = 'iso-static-tp-target'
    document.body.append(root, target)

    const data = runtimeDom.ref({ show: true, text: 'hello' })
    const App = compileFresh(
      `<template>
        <div>
          <Teleport v-if="data.show" to="#iso-static-tp-target">
            <span>{{ data.text }}</span>
          </Teleport>
        </div>
      </template>`,
      data,
    )

    const app = runtimeVapor.createVaporApp(App)
    try {
      app.mount(root)
      expect(suspenseState.isSuspenseEnabled).toBe(false)
      expect(transitionState.isTransitionEnabled).toBe(false)
      expect(interopState.isInteropEnabled).toBe(false)
      expect(teleportState.connectTeleports).toBeUndefined()
      expect(target.innerHTML).toBe('<span>hello</span>')

      data.value.text = 'world'
      await runtimeDom.nextTick()
      expect(target.innerHTML).toBe('<span>world</span>')

      data.value.show = false
      await runtimeDom.nextTick()
      expect(target.innerHTML).toBe('')
      expect(target.childNodes.length).toBe(0)

      data.value.show = true
      await runtimeDom.nextTick()
      expect(target.innerHTML).toBe('<span>world</span>')
    } finally {
      app.unmount()
      expect(target.childNodes.length).toBe(0)
      root.remove()
      target.remove()
    }
  })

  test('preserves order for same-template target and clears connectTeleports when done', async () => {
    const {
      compile: compileFresh,
      runtimeDom,
      runtimeVapor,
      teleportState,
    } = await loadIsolatedRuntime()

    const root = document.createElement('div')
    document.body.appendChild(root)

    const App = compileFresh(
      `<template>
        <div id="iso-same-template" />
        <header>
          <Teleport to="#iso-same-template"><p>A</p></Teleport>
        </header>
        <Teleport to="#iso-same-template"><p>B</p></Teleport>
      </template>`,
      runtimeDom.ref(),
    )

    const app = runtimeVapor.createVaporApp(App)
    try {
      app.mount(root)
      await runtimeDom.nextTick()
      expect(root.querySelector('#iso-same-template')!.textContent).toBe('AB')
      expect(teleportState.connectTeleports).toBeUndefined()
    } finally {
      app.unmount()
      root.remove()
    }
  })

  test('coexists with full VaporTeleport (mounted before, after, and nested in defer+disabled)', async () => {
    const {
      compile: compileFresh,
      runtimeDom,
      runtimeVapor,
    } = await loadIsolatedRuntime()

    const root = document.createElement('div')
    const targetA = document.createElement('div')
    targetA.id = 'iso-coexist-a'
    const targetB = document.createElement('div')
    targetB.id = 'iso-coexist-b'
    document.body.append(root, targetA, targetB)

    const data = runtimeDom.ref({
      showFull: false,
      disabled: true,
      to: '#iso-coexist-a',
    })
    const App = compileFresh(
      `<template>
        <div>
          <Teleport to="#iso-coexist-a"><p>static</p></Teleport>
          <Teleport
            v-if="data.showFull"
            :to="data.to"
            :disabled="data.disabled"
            defer
          >
            <p>full</p>
            <Teleport to="#iso-coexist-a"><p>nested-static</p></Teleport>
          </Teleport>
        </div>
      </template>`,
      data,
    )

    const app = runtimeVapor.createVaporApp(App)
    try {
      app.mount(root)
      await runtimeDom.nextTick()
      expect(targetA.textContent).toBe('static')

      // Mount full VaporTeleport (disabled + defer) with nested static Teleport
      data.value.showFull = true
      await runtimeDom.nextTick()
      expect(root.textContent).toBe('full')
      expect(targetA.textContent).toBe('staticnested-static')

      // Enable full VaporTeleport
      data.value.disabled = false
      await runtimeDom.nextTick()
      expect(root.textContent).toBe('')
      expect(targetA.textContent).toBe('staticnested-staticfull')

      // Switch dynamic target of full VaporTeleport; static Teleports stay put
      data.value.to = '#iso-coexist-b'
      await runtimeDom.nextTick()
      expect(targetA.textContent).toBe('staticnested-static')
      expect(targetB.textContent).toBe('full')
    } finally {
      app.unmount()
      expect(targetA.childNodes.length).toBe(0)
      expect(targetB.childNodes.length).toBe(0)
      root.remove()
      targetA.remove()
      targetB.remove()
    }
  })

  test('applies and cleans up CSS vars through VaporStaticTeleport', async () => {
    const {
      compile: compileFresh,
      runtimeDom,
      runtimeVapor,
    } = await loadIsolatedRuntime()

    const root = document.createElement('div')
    const target = document.createElement('div')
    target.id = 'iso-cssvars-target'
    document.body.append(root, target)

    const data = runtimeDom.ref({ color: 'red', show: true })
    const App = compileFresh(
      `<script setup vapor>
        import { useVaporCssVars } from 'vue'
        const data = _data
        useVaporCssVars(() => ({ 'tp-color': data.value.color }))
      </script>
      <template>
        <div>
          <Teleport v-if="data.show" to="#iso-cssvars-target">
            <span class="tp-node">styled</span>
          </Teleport>
        </div>
      </template>`,
      data,
    )

    const app = runtimeVapor.createVaporApp(App)
    try {
      app.mount(root)
      await runtimeDom.nextTick()
      const el = target.querySelector('.tp-node') as HTMLElement
      expect(el.style.getPropertyValue('--tp-color')).toBe('red')

      data.value.color = 'blue'
      await runtimeDom.nextTick()
      expect(el.style.getPropertyValue('--tp-color')).toBe('blue')

      data.value.show = false
      await runtimeDom.nextTick()
      expect(target.innerHTML).toBe('')
      expect((app._instance as any).cssVarOutlets).toEqual([])
    } finally {
      app.unmount()
      root.remove()
      target.remove()
    }
  })
})
