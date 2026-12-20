import {
  type InjectionKey,
  type Ref,
  getCurrentApp,
  h,
  hasInjectionContext,
  inject,
  nextTick,
  provide,
  reactive,
  readonly,
  ref,
  renderSlot,
  toDisplayString,
} from '@vue/runtime-dom'
import { VaporIfFlags } from '@vue/shared'
import {
  VaporTransition,
  createComponent,
  createIf,
  createSlot,
  createVaporApp,
  defineVaporComponent,
  renderEffect,
  template,
  vaporInteropPlugin,
} from '../src'
import { createTextNode } from '../src/dom/node'
import { makeRender } from './_utils'
import { setElementText, setText } from '../src/dom/prop'

const define = makeRender<any>()

// reference: https://vue-composition-api-rfc.netlify.com/api.html#provide-inject
describe('api: provide/inject', () => {
  it('string keys', () => {
    const Provider = define({
      setup() {
        provide('foo', 1)
        return createComponent(Middle)
      },
    })

    const Middle = {
      render() {
        return createComponent(Consumer)
      },
    }

    const Consumer = {
      setup() {
        const foo = inject('foo')
        return (() => {
          const n0 = createTextNode()
          setElementText(n0, foo)
          return n0
        })()
      },
    }

    Provider.render()
    expect(Provider.host.innerHTML).toBe('1')
  })

  it('symbol keys', () => {
    // also verifies InjectionKey type sync
    const key: InjectionKey<number> = Symbol()

    const Provider = define({
      setup() {
        provide(key, 1)
        return createComponent(Middle)
      },
    })

    const Middle = {
      render: () => createComponent(Consumer),
    }

    const Consumer = {
      setup() {
        const foo = inject(key)
        return (() => {
          const n0 = createTextNode()
          setElementText(n0, foo)
          return n0
        })()
      },
    }

    Provider.render()
    expect(Provider.host.innerHTML).toBe('1')
  })

  it('default values', () => {
    const Provider = define({
      setup() {
        provide('foo', 'foo')
        return createComponent(Middle)
      },
    })

    const Middle = {
      render: () => createComponent(Consumer),
    }

    const Consumer = {
      setup() {
        // default value should be ignored if value is provided
        const foo = inject('foo', 'fooDefault')
        // default value should be used if value is not provided
        const bar = inject('bar', 'bar')
        return (() => {
          const n0 = createTextNode()
          setElementText(n0, foo + bar)
          return n0
        })()
      },
    }

    Provider.render()
    expect(Provider.host.innerHTML).toBe('foobar')
  })

  // NOTE: Options API is not supported
  // it('bound to instance', () => {})

  it('nested providers', () => {
    const ProviderOne = define({
      setup() {
        provide('foo', 'foo')
        provide('bar', 'bar')
        return createComponent(ProviderTwo)
      },
    })

    const ProviderTwo = {
      setup() {
        // override parent value
        provide('foo', 'fooOverride')
        provide('baz', 'baz')
        return createComponent(Consumer)
      },
    }

    const Consumer = {
      setup() {
        const foo = inject('foo')
        const bar = inject('bar')
        const baz = inject('baz')
        return (() => {
          const n0 = createTextNode()
          setElementText(n0, [foo, bar, baz].join(','))
          return n0
        })()
      },
    }

    ProviderOne.render()
    expect(ProviderOne.host.innerHTML).toBe('fooOverride,bar,baz')
  })

  it('reactivity with refs', async () => {
    const count = ref(1)

    const Provider = define({
      setup() {
        provide('count', count)
        return createComponent(Middle)
      },
    })

    const Middle = {
      render: () => createComponent(Consumer),
    }

    const Consumer = {
      setup() {
        const count = inject<Ref<number>>('count')!
        return (() => {
          const n0 = createTextNode()
          renderEffect(() => {
            setElementText(n0, count.value)
          })
          return n0
        })()
      },
    }

    Provider.render()
    expect(Provider.host.innerHTML).toBe('1')

    count.value++
    await nextTick()
    expect(Provider.host.innerHTML).toBe('2')
  })

  it('reactivity with readonly refs', async () => {
    const count = ref(1)

    const Provider = define({
      setup() {
        provide('count', readonly(count))
        return createComponent(Middle)
      },
    })

    const Middle = {
      render: () => createComponent(Consumer),
    }

    const Consumer = {
      setup() {
        const count = inject<Ref<number>>('count')!
        // should not work
        count.value++
        return (() => {
          const n0 = createTextNode()
          renderEffect(() => {
            setElementText(n0, count.value)
          })
          return n0
        })()
      },
    }

    Provider.render()
    expect(Provider.host.innerHTML).toBe('1')

    expect(
      `Set operation on key "value" failed: target is readonly`,
    ).toHaveBeenWarned()

    count.value++
    await nextTick()
    expect(Provider.host.innerHTML).toBe('2')
  })

  it('reactivity with objects', async () => {
    const rootState = reactive({ count: 1 })

    const Provider = define({
      setup() {
        provide('state', rootState)
        return createComponent(Middle)
      },
    })

    const Middle = {
      render: () => createComponent(Consumer),
    }

    const Consumer = {
      setup() {
        const state = inject<typeof rootState>('state')!
        return (() => {
          const n0 = createTextNode()
          renderEffect(() => {
            setElementText(n0, state.count)
          })
          return n0
        })()
      },
    }

    Provider.render()
    expect(Provider.host.innerHTML).toBe('1')

    rootState.count++
    await nextTick()
    expect(Provider.host.innerHTML).toBe('2')
  })

  it('reactivity with readonly objects', async () => {
    const rootState = reactive({ count: 1 })

    const Provider = define({
      setup() {
        provide('state', readonly(rootState))
        return createComponent(Middle)
      },
    })

    const Middle = {
      render: () => createComponent(Consumer),
    }

    const Consumer = {
      setup() {
        const state = inject<typeof rootState>('state')!
        // should not work
        state.count++
        return (() => {
          const n0 = createTextNode()
          renderEffect(() => {
            setElementText(n0, state.count)
          })
          return n0
        })()
      },
    }

    Provider.render()
    expect(Provider.host.innerHTML).toBe('1')

    expect(
      `Set operation on key "count" failed: target is readonly`,
    ).toHaveBeenWarned()

    rootState.count++
    await nextTick()
    expect(Provider.host.innerHTML).toBe('2')
  })

  it('should warn unfound', () => {
    const Provider = define({
      setup() {
        return createComponent(Middle)
      },
    })

    const Middle = {
      render: () => createComponent(Consumer),
    }

    const Consumer = {
      setup() {
        const foo = inject('foo')
        expect(foo).toBeUndefined()
        return (() => {
          const n0 = createTextNode()
          setElementText(n0, foo)
          return n0
        })()
      },
    }

    Provider.render()
    expect(Provider.host.innerHTML).toBe('')
    expect(`injection "foo" not found.`).toHaveBeenWarned()
  })

  it('should not warn when default value is undefined', () => {
    const Provider = define({
      setup() {
        return createComponent(Middle)
      },
    })

    const Middle = {
      render: () => createComponent(Consumer),
    }

    const Consumer = {
      setup() {
        const foo = inject('foo', undefined)
        return (() => {
          const n0 = createTextNode()
          setElementText(n0, foo)
          return n0
        })()
      },
    }

    Provider.render()
    expect(`injection "foo" not found.`).not.toHaveBeenWarned()
  })

  // #2400
  it('should not self-inject', () => {
    const { host } = define({
      setup() {
        provide('foo', 'foo')
        const injection = inject('foo', null)
        return createTextNode(toDisplayString(injection))
      },
    }).render()
    expect(host.innerHTML).toBe('')
  })

  it('should work with slots', () => {
    const Parent = defineVaporComponent({
      setup() {
        provide('test', 'hello')
        return createSlot('default', null)
      },
    })

    const Child = defineVaporComponent({
      setup() {
        const test = inject('test')
        return createTextNode(toDisplayString(test))
      },
    })

    const { host } = define({
      setup() {
        return createComponent(Parent, null, {
          default: () => createComponent(Child),
        })
      },
    }).render()

    expect(host.innerHTML).toBe('hello')
  })

  it('transition out-in deferred branch should keep parent inject context', async () => {
    const toggle = ref(true)

    const ChildA = defineVaporComponent({
      setup() {
        const foo = inject('foo', 'missing')
        const n0 = template('<div></div>')()
        setElementText(n0, `A:${foo}`)
        return n0
      },
    })

    const ChildB = defineVaporComponent({
      setup() {
        const foo = inject('foo', 'missing')
        const n0 = template('<div></div>')()
        setElementText(n0, `B:${foo}`)
        return n0
      },
    })

    const Parent = defineVaporComponent({
      setup() {
        provide('foo', 'from-parent')
        const onLeave = (_: any, done: Function) => setTimeout(done, 0)
        return createComponent(
          VaporTransition,
          {
            mode: () => 'out-in',
            onLeave: () => onLeave,
          },
          {
            default: () =>
              createIf(
                () => (toggle.value ? 0 : 1),
                i =>
                  i === 0 ? createComponent(ChildA) : createComponent(ChildB),
                VaporIfFlags.CHAIN,
              ),
          },
        )
      },
    })

    const { host } = define(Parent).render()
    expect(host.textContent).toContain('A:from-parent')

    toggle.value = false
    await nextTick()
    await new Promise(r => setTimeout(r, 0))

    expect(host.textContent).toContain('B:from-parent')
  })

  describe('hasInjectionContext', () => {
    it('should be false outside of setup', () => {
      expect(hasInjectionContext()).toBe(false)
    })

    it('should be true within setup', () => {
      expect.assertions(1)
      const Comp = define({
        setup() {
          expect(hasInjectionContext()).toBe(true)
          return []
        },
      })

      Comp.render()
    })

    it('should be true within app.runWithContext()', () => {
      expect.assertions(1)
      createVaporApp({}).runWithContext(() => {
        expect(hasInjectionContext()).toBe(true)
      })
    })
  })
})

describe('vdom interop', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  test('should inject value from vapor parent', async () => {
    const VdomChild = {
      setup() {
        const foo = inject('foo')
        return () => h('div', null, [toDisplayString(foo)])
      },
    }

    const value = ref('foo')
    const App = defineVaporComponent({
      setup() {
        provide('foo', value)
        return createComponent(VdomChild as any)
      },
    })

    const root = document.createElement('div')
    document.body.appendChild(root)
    const app = createVaporApp(App)
    app.use(vaporInteropPlugin)
    app.mount(root)

    expect(root.innerHTML).toBe('<div>foo</div>')

    value.value = 'bar'
    await nextTick()
    expect(root.innerHTML).toBe('<div>bar</div>')

    app.unmount()
  })

  test('slotted vapor child should inject value from vdom parent', async () => {
    const value = ref('foo')
    const VdomParent = {
      setup(_: any, { slots }: any) {
        provide('foo', value)
        return () => renderSlot(slots, 'default')
      },
    }

    const VaporChild = defineVaporComponent({
      setup() {
        const foo = inject('foo')
        const n0 = template(' ')() as any
        renderEffect(() => setText(n0, toDisplayString(foo)))
        return n0
      },
    })

    const App = defineVaporComponent({
      setup() {
        return createComponent(VdomParent, null, {
          default: () => createComponent(VaporChild),
        })
      },
    })

    const root = document.createElement('div')
    document.body.appendChild(root)
    const app = createVaporApp(App)
    app.use(vaporInteropPlugin)
    app.mount(root)

    expect(root.innerHTML).toBe('foo')

    value.value = 'bar'
    await nextTick()
    expect(root.innerHTML).toBe('bar')
    app.unmount()
  })
})

describe('getCurrentApp', () => {
  it('returns the app within a nested vapor component setup', () => {
    let current: unknown
    const Child = defineVaporComponent({
      setup() {
        current = getCurrentApp()
        return template('<span></span>')()
      },
    })
    const Comp = defineVaporComponent({
      setup() {
        return createComponent(Child)
      },
    })

    const app = createVaporApp(Comp)
    app.mount(document.createElement('div'))
    expect(current).toBe(app)
    app.unmount()
  })
})
