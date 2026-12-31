import {
  computed,
  createSSRApp,
  defineComponent,
  effectScope,
  h,
  onServerPrefetch,
  reactive,
  ref,
  toRaw,
} from 'vue'
import { renderToString } from '../src/renderToString'
import { getDepFromReactive } from '../../reactivity/src/dep'

// #5208 reported memory leak of keeping computed alive during SSR
// so we made computed properties created during SSR non-reactive in
// https://github.com/vuejs/core/commit/f4f0966b33863ac0fca6a20cf9e8ddfbb311ae87
// However, the default caching leads to #5300 which is tested below.
// In Vue 2, computed properties are simple getters during SSR - this can be
// inefficient if an expensive computed is accessed multiple times during render,
// but because of potential mutations, we cannot cache it until we enter the
// render phase (where no mutations can happen anymore)
test('computed reactivity during SSR', async () => {
  const store = {
    // initial state could be hydrated
    state: reactive({ items: null }) as any,

    // pretend to fetch some data from an api
    async fetchData() {
      this.state.items = ['hello', 'world']
    },
  }

  const getterSpy = vi.fn()

  const App = defineComponent(async () => {
    const msg = computed(() => {
      getterSpy()
      return store.state.items?.join(' ')
    })

    // If msg value is falsy then we are either in ssr context or on the client
    // and the initial state was not modified/hydrated.
    // In both cases we need to fetch data.
    if (!msg.value) await store.fetchData()

    return () => h('div', null, msg.value + msg.value + msg.value)
  })

  const app = createSSRApp(App)

  const html = await renderToString(app)
  expect(html).toMatch('hello world')

  // should only be called twice since access should be cached
  // during the render phase
  expect(getterSpy).toHaveBeenCalledTimes(2)
})

// although we technically shouldn't allow state mutation during render,
// it does sometimes happen
test('computed mutation during render', async () => {
  const App = defineComponent(async () => {
    const n = ref(0)
    const m = computed(() => n.value + 1)

    m.value // force non-dirty

    return () => {
      n.value++
      return h('div', null, `value: ${m.value}`)
    }
  })

  const app = createSSRApp(App)
  const html = await renderToString(app)
  expect(html).toMatch('value: 2')
})

test('computed created in setup is released after render', async () => {
  const store = reactive({ count: 1 })
  const App = defineComponent(() => {
    const double = computed(() => store.count * 2)
    return () => h('div', null, double.value)
  })

  const html = await renderToString(createSSRApp(App))
  expect(html).toBe('<div>2</div>')
  expect(getDepFromReactive(toRaw(store), 'count')?.subs).toBeUndefined()
})

// #16930
test('computed created before setup is released after render', async () => {
  const store = reactive({ count: 1 })
  const double = computed(() => store.count * 2)
  const App = defineComponent(() => {
    return () => h('div', null, double.value)
  })

  const html = await renderToString(createSSRApp(App))
  expect(html).toBe('<div>2</div>')
  expect(getDepFromReactive(toRaw(store), 'count')?.subs).toBeUndefined()
})

// #16857
test.each([
  ['a template', { template: `<p>{{ total }}</p>` }],
  ['a render function', { render: (ctx: any) => h('p', ctx.total) }],
  [
    'a slot',
    {
      components: { Child: { template: `<slot />` } },
      template: `<Child><p>{{ total }}</p></Child>`,
    },
  ],
])(
  'store getter read in %s (including before render) is released after render',
  async (_, App) => {
    const plan = { price: 1 }
    const total = effectScope(true).run(() => {
      const state = reactive({ plan })
      return computed(() => state.plan.price * 2)
    })!

    // e.g. read in route middleware or plugin before rendering
    expect(total.value).toBe(2)

    const html = await renderToString(
      createSSRApp({ ...App, setup: () => ({ total }) }),
    )
    expect(html).toContain('<p>2</p>')
    expect(getDepFromReactive(plan, 'price')?.subs).toBeUndefined()
  },
)

test('unscoped computed read after await in onServerPrefetch is released', async () => {
  const store = reactive({ count: 1 })
  const double = computed(() => store.count * 2)
  const App = defineComponent(() => {
    let val = 0
    onServerPrefetch(async () => {
      await Promise.resolve()
      val = double.value
    })
    return () => h('div', null, val)
  })

  const html = await renderToString(createSSRApp(App))
  expect(html).toBe('<div>2</div>')
  expect(getDepFromReactive(toRaw(store), 'count')?.subs).toBeUndefined()
})

test('shared module-level computed stays cached across SSR renders', async () => {
  const store = reactive({ count: 1 })
  const spy = vi.fn(() => store.count * 2)
  const shared = computed(spy)

  const App = defineComponent(() => () => h('div', null, shared.value))
  expect(await renderToString(createSSRApp(App))).toBe('<div>2</div>')
  expect(await renderToString(createSSRApp(App))).toBe('<div>2</div>')
  expect(spy).toHaveBeenCalledTimes(1)

  store.count = 2
  expect(await renderToString(createSSRApp(App))).toBe('<div>4</div>')
  expect(spy).toHaveBeenCalledTimes(2)
  expect(getDepFromReactive(toRaw(store), 'count')?.subs).toBeUndefined()
})
