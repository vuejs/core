import {
  type DebuggerEvent,
  type InjectionKey,
  type Ref,
  TrackOpTypes,
  TriggerOpTypes,
  currentInstance,
  inject,
  nextTick,
  onBeforeMount,
  onBeforeUnmount,
  onBeforeUpdate,
  onMounted,
  onRenderTracked,
  onRenderTriggered,
  onUnmounted,
  onUpdated,
  provide,
  reactive,
  ref,
  watch,
} from '@vue/runtime-dom'
import {
  createComponent,
  createFor,
  createIf,
  createTextNode,
  createVaporApp,
  insert,
  renderEffect,
  template,
  vaporInteropPlugin,
} from '../src'
import { compile, makeRender, renderParity } from './_utils'
import { ITERATE_KEY, onScopeDispose } from '@vue/reactivity'
import { setElementText } from '../src/dom/prop'

const define = makeRender<any>()

describe('api: lifecycle hooks', () => {
  it('onBeforeMount', () => {
    const fn = vi.fn(() => {
      expect(host.innerHTML).toBe(``)
    })
    const { render, host } = define({
      setup() {
        onBeforeMount(fn)
        return []
      },
    })
    render()
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('onMounted', () => {
    const fn = vi.fn(() => {
      expect(host.innerHTML).toBe(``)
    })
    const { render, host } = define({
      setup() {
        onMounted(fn)
        return []
      },
    })
    render()
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('onBeforeUpdate', async () => {
    const count = ref(0)
    const fn = vi.fn(() => {
      expect(host.innerHTML).toBe('0')
    })
    const { render, host } = define({
      setup() {
        onBeforeUpdate(fn)
        const n0 = createTextNode()
        renderEffect(() => {
          setElementText(n0, count.value)
        })
        return n0
      },
    })
    render()
    count.value++
    await nextTick()
    expect(fn).toHaveBeenCalledTimes(1)
    expect(host.innerHTML).toBe('1')
  })

  it('state mutation in onBeforeUpdate', async () => {
    const count = ref(0)
    const fn = vi.fn(() => {
      expect(host.innerHTML).toBe('0')
      count.value++
    })
    const renderSpy = vi.fn()

    const { render, host } = define({
      setup() {
        onBeforeUpdate(fn)
        const n0 = createTextNode()
        renderEffect(() => {
          renderSpy()
          setElementText(n0, count.value)
        })
        return n0
      },
    })
    render()
    expect(renderSpy).toHaveBeenCalledTimes(1)
  })

  it('onUpdated', async () => {
    const count = ref(0)
    const fn = vi.fn(() => {
      expect(host.innerHTML).toBe('1')
    })

    const { render, host } = define({
      setup() {
        onUpdated(fn)

        const n0 = createTextNode()
        renderEffect(() => {
          setElementText(n0, count.value)
        })
        return n0
      },
    })
    render()

    count.value++
    await nextTick()
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('onBeforeUnmount', async () => {
    const toggle = ref(true)
    const fn = vi.fn(() => {
      expect(host.innerHTML).toBe('<div></div><!--if-->')
    })
    const { render, host } = define({
      setup() {
        const n0 = createIf(
          () => toggle.value,
          () => createComponent(Child),
        )
        return n0
      },
    })

    const Child = {
      setup() {
        onBeforeUnmount(fn)

        const t0 = template('<div></div>')
        const n0 = t0()
        return n0
      },
    }

    render()

    toggle.value = false
    await nextTick()
    expect(fn).toHaveBeenCalledTimes(1)
    expect(host.innerHTML).toBe('<!--if-->')
  })

  it('onUnmounted', async () => {
    const toggle = ref(true)
    const fn = vi.fn(() => {
      expect(host.innerHTML).toBe('<!--if-->')
    })
    const { render, host } = define({
      setup() {
        const n0 = createIf(
          () => toggle.value,
          () => createComponent(Child),
        )
        return n0
      },
    })

    const Child = {
      setup() {
        onUnmounted(fn)

        const t0 = template('<div></div>')
        const n0 = t0()
        return n0
      },
    }

    render()

    toggle.value = false
    await nextTick()
    expect(fn).toHaveBeenCalledTimes(1)
    expect(host.innerHTML).toBe('<!--if-->')
  })

  it('onBeforeUnmount in onMounted', async () => {
    const toggle = ref(true)
    const fn = vi.fn(() => {
      expect(host.innerHTML).toBe('<div></div><!--if-->')
    })
    const { render, host } = define({
      setup() {
        const n0 = createIf(
          () => toggle.value,
          () => createComponent(Child),
        )
        return n0
      },
    })

    const Child = {
      setup() {
        onMounted(() => {
          onBeforeUnmount(fn)
        })

        const t0 = template('<div></div>')
        const n0 = t0()
        return n0
      },
    }

    render()

    toggle.value = false
    await nextTick()
    expect(fn).toHaveBeenCalledTimes(1)
    expect(host.innerHTML).toBe('<!--if-->')
  })

  it('lifecycle call order', async () => {
    const count = ref(0)
    const toggle = ref(true)
    const calls: string[] = []

    const { render } = define({
      setup() {
        onBeforeMount(() => calls.push('root onBeforeMount'))
        onMounted(() => calls.push('root onMounted'))
        onBeforeUpdate(() => calls.push('root onBeforeUpdate'))
        onUpdated(() => calls.push('root onUpdated'))
        onBeforeUnmount(() => calls.push('root onBeforeUnmount'))
        onUnmounted(() => calls.push('root onUnmounted'))
        onScopeDispose(() => calls.push('root onScopeDispose'))

        const n0 = createIf(
          () => toggle.value,
          () => createComponent(Mid, { count: () => count.value }),
        )
        return n0
      },
    })

    const Mid = {
      props: ['count'],
      setup(props: any) {
        onBeforeMount(() => calls.push('mid onBeforeMount'))
        onMounted(() => calls.push('mid onMounted'))
        onBeforeUpdate(() => calls.push('mid onBeforeUpdate'))
        onUpdated(() => calls.push('mid onUpdated'))
        onBeforeUnmount(() => calls.push('mid onBeforeUnmount'))
        onUnmounted(() => calls.push('mid onUnmounted'))
        onScopeDispose(() => calls.push('mid onScopeDispose'))

        const n0 = createComponent(Child, { count: () => props.count })
        return n0
      },
    }

    const Child = {
      props: ['count'],
      setup(props: any) {
        onBeforeMount(() => calls.push('child onBeforeMount'))
        onMounted(() => calls.push('child onMounted'))
        onBeforeUpdate(() => calls.push('child onBeforeUpdate'))
        onUpdated(() => calls.push('child onUpdated'))
        onBeforeUnmount(() => calls.push('child onBeforeUnmount'))
        onUnmounted(() => calls.push('child onUnmounted'))
        onScopeDispose(() => calls.push('child onScopeDispose'))

        const t0 = template('<div></div>')
        const n0 = t0()
        renderEffect(() => setElementText(n0, props.count))
        return n0
      },
    }

    // mount
    const ctx = render()
    expect(calls).toEqual([
      'root onBeforeMount',
      'mid onBeforeMount',
      'child onBeforeMount',
      'child onMounted',
      'mid onMounted',
      'root onMounted',
    ])

    calls.length = 0

    // update
    count.value++
    await nextTick()
    // only child updated
    expect(calls).toEqual(['child onBeforeUpdate', 'child onUpdated'])

    calls.length = 0

    // unmount
    ctx.app.unmount()
    expect(calls).toEqual([
      'root onBeforeUnmount',
      'mid onBeforeUnmount',
      'mid onScopeDispose',
      'child onBeforeUnmount',
      'child onScopeDispose',
      'root onScopeDispose',
      'child onUnmounted',
      'mid onUnmounted',
      'root onUnmounted',
    ])
  })

  it('does not flush pre watchers from another app on unmount', async () => {
    const source = ref(0)
    const cb = vi.fn()
    const app = define({ setup: () => [] }).render().app
    const otherApp = define({
      setup() {
        watch(source, cb)
        return []
      },
    }).render(undefined, document.createElement('div')).app

    source.value++
    app.unmount()
    expect(cb).not.toHaveBeenCalled()

    await nextTick()
    expect(cb).toHaveBeenCalledOnce()
    otherApp.unmount()
  })

  it('onRenderTracked', async () => {
    const events: DebuggerEvent[] = []
    const onTrack = vi.fn((e: DebuggerEvent) => {
      events.push(e)
    })
    const obj = reactive({ foo: 1, bar: 2 })

    const { render } = define({
      setup() {
        onRenderTracked(onTrack)

        const n0 = createTextNode()
        renderEffect(() => {
          setElementText(n0, [obj.foo, 'bar' in obj, Object.keys(obj).join('')])
        })
        return n0
      },
    })

    render()
    expect(onTrack).toHaveBeenCalledTimes(3)
    expect(events).toMatchObject([
      {
        target: obj,
        type: TrackOpTypes.GET,
        key: 'foo',
      },
      {
        target: obj,
        type: TrackOpTypes.HAS,
        key: 'bar',
      },
      {
        target: obj,
        type: TrackOpTypes.ITERATE,
        key: ITERATE_KEY,
      },
    ])
  })

  it('onRenderTrigger', async () => {
    const events: DebuggerEvent[] = []
    const onTrigger = vi.fn((e: DebuggerEvent) => {
      events.push(e)
    })
    const obj = reactive<{
      foo: number
      bar?: number
    }>({ foo: 1, bar: 2 })

    const { render } = define({
      setup() {
        onRenderTriggered(onTrigger)

        const n0 = createTextNode()
        renderEffect(() => {
          setElementText(n0, [obj.foo, 'bar' in obj, Object.keys(obj).join('')])
        })
        return n0
      },
    })

    render()

    obj.foo++
    await nextTick()
    expect(onTrigger).toHaveBeenCalledTimes(1)
    expect(events[0]).toMatchObject({
      type: TriggerOpTypes.SET,
      key: 'foo',
      oldValue: 1,
      newValue: 2,
    })

    delete obj.bar
    await nextTick()
    expect(onTrigger).toHaveBeenCalledTimes(2)
    expect(events[1]).toMatchObject({
      type: TriggerOpTypes.DELETE,
      key: 'bar',
      oldValue: 2,
    })
    ;(obj as any).baz = 3
    await nextTick()
    expect(onTrigger).toHaveBeenCalledTimes(3)
    expect(events[2]).toMatchObject({
      type: TriggerOpTypes.ADD,
      key: 'baz',
      newValue: 3,
    })
  })

  it('runs shared hook fn for each instance', async () => {
    const fn = vi.fn()
    const toggle = ref(true)
    const { render } = define({
      setup() {
        return createIf(
          () => toggle.value,
          () => [createComponent(Child), createComponent(Child)],
        )
      },
    })
    const Child = {
      setup() {
        onBeforeMount(fn)
        onBeforeUnmount(fn)
        return template('<div></div>')()
      },
    }

    render()
    expect(fn).toHaveBeenCalledTimes(2)
    toggle.value = false
    await nextTick()
    expect(fn).toHaveBeenCalledTimes(4)
  })

  // #136
  it('should trigger updated hooks across components. (parent -> child)', async () => {
    const handleUpdated = vi.fn()
    const handleUpdatedChild = vi.fn()

    const count = ref(0)

    const { render, host } = define({
      setup() {
        onUpdated(() => handleUpdated())

        const n0 = createTextNode()
        renderEffect(() => setElementText(n0, count.value))
        const n1 = createComponent(Child, { count: () => count.value })
        return [n0, n1]
      },
    })

    const Child = {
      props: { count: Number },
      setup() {
        onUpdated(() => handleUpdatedChild())

        const props = currentInstance!.props
        const n2 = createTextNode()
        renderEffect(() => setElementText(n2, props.count))
        return n2
      },
    }

    render()

    expect(host.innerHTML).toBe('00')
    expect(handleUpdated).toHaveBeenCalledTimes(0)
    expect(handleUpdatedChild).toHaveBeenCalledTimes(0)

    count.value++
    await nextTick()
    expect(host.innerHTML).toBe('11')
    expect(handleUpdated).toHaveBeenCalledTimes(1)
    expect(handleUpdatedChild).toHaveBeenCalledTimes(1)
  })

  // #136
  it('should trigger updated hooks across components. (child -> parent)', async () => {
    const handleUpdated = vi.fn()
    const handleUpdatedChild = vi.fn()

    const key: InjectionKey<Ref<number>> = Symbol()

    const { render, host } = define({
      setup() {
        const count = ref(0)
        provide(key, count)
        onUpdated(() => handleUpdated())

        const n0 = createTextNode()
        renderEffect(() => setElementText(n0, count.value))
        const n1 = createComponent(Child, { count: () => count.value })
        return [n0, n1]
      },
    })

    let update: any
    const Child = {
      props: { count: Number },
      setup() {
        onUpdated(() => handleUpdatedChild())
        const count = inject(key)!
        update = () => count.value++

        const n2 = createTextNode()
        renderEffect(() => setElementText(n2, count.value))
        return n2
      },
    }

    render()

    expect(host.innerHTML).toBe('00')
    expect(handleUpdated).toHaveBeenCalledTimes(0)
    expect(handleUpdatedChild).toHaveBeenCalledTimes(0)

    update()
    await nextTick()
    expect(host.innerHTML).toBe('11')
    expect(handleUpdated).toHaveBeenCalledTimes(1)
    expect(handleUpdatedChild).toHaveBeenCalledTimes(1)
  })

  test('unmount hooks when nested in if block', async () => {
    const toggle = ref(true)
    const fn = vi.fn(() => {
      expect(host.innerHTML).toBe('<div><span></span></div><!--if-->')
    })
    const fn2 = vi.fn(() => {
      expect(host.innerHTML).toBe('<!--if-->')
    })
    const { render, host } = define({
      setup() {
        const n0 = createIf(
          () => toggle.value,
          () => {
            const n1 = document.createElement('div')
            const n2 = createComponent(Child)
            insert(n2, n1)
            return n1
          },
        )
        return n0
      },
    })

    const Child = {
      setup() {
        onBeforeUnmount(fn)
        onUnmounted(fn2)

        const t0 = template('<span></span>')
        const n0 = t0()
        return n0
      },
    }

    render()

    toggle.value = false
    await nextTick()
    expect(fn).toHaveBeenCalledTimes(1)
    expect(fn2).toHaveBeenCalledTimes(1)
    expect(host.innerHTML).toBe('<!--if-->')
  })

  test('unmount hooks when nested in for blocks', async () => {
    const list = ref([1])
    const fn = vi.fn(() => {
      expect(host.innerHTML).toBe('<div><span></span></div><!--for-->')
    })
    const fn2 = vi.fn(() => {
      expect(host.innerHTML).toBe('<!--for-->')
    })
    const { render, host } = define({
      setup() {
        const n0 = createFor(
          () => list.value,
          () => {
            const n1 = document.createElement('div')
            const n2 = createComponent(Child)
            insert(n2, n1)
            return n1
          },
        )
        return n0
      },
    })

    const Child = {
      setup() {
        onBeforeUnmount(fn)
        onUnmounted(fn2)

        const t0 = template('<span></span>')
        const n0 = t0()
        return n0
      },
    }

    render()

    list.value.pop()
    await nextTick()
    expect(fn).toHaveBeenCalledTimes(1)
    expect(fn2).toHaveBeenCalledTimes(1)
    expect(host.innerHTML).toBe('<!--for-->')
  })
})

test('delivers an emit from the unmounted hook and drops later emits', async () => {
  await renderParity(
    {
      Child: `<script setup>
        import { onUnmounted } from 'vue'
        const emit = defineEmits(['closed'])
        const close = () => emit('closed')
        _data.value.close = close
        onUnmounted(close)
      </script><template><div/></template>`,
      App: '<template><components.Child v-if="data.shown" @closed="data.closed"/></template>',
    },
    () => ref({ shown: true, closed: vi.fn(), close: () => {} }),
    async data => {
      data.value.shown = false
      await nextTick()
      expect(data.value.closed).toHaveBeenCalledTimes(1)
      data.value.close()
      expect(data.value.closed).toHaveBeenCalledTimes(1)
    },
  )
})

test('captures an unmounted hook error in a parent unmounted with it', async () => {
  await renderParity(
    {
      Child: `<script setup>
        import { onUnmounted } from 'vue'
        onUnmounted(() => { throw _data.value.error })
      </script><template><div/></template>`,
      Parent: `<script setup>
        import { onErrorCaptured } from 'vue'
        const components = _components
        onErrorCaptured(error => { _data.value.capture(error); return false })
      </script><template><components.Child/></template>`,
      App: '<template><components.Parent v-if="data.shown"/></template>',
    },
    () => ref({ shown: true, error: Error('unmounted'), capture: vi.fn() }),
    async data => {
      data.value.shown = false
      await nextTick()
      expect(data.value.capture).toHaveBeenCalledExactlyOnceWith(
        data.value.error,
      )
    },
  )
})

test('calls updated hooks of children before their parent', async () => {
  const hooks = (name: string) => `<script setup>
    import { onBeforeUpdate, onUpdated } from 'vue'
    const props = defineProps(['n'])
    const calls = _data.value.calls
    const components = _components
    onBeforeUpdate(() => calls.push('${name} beforeUpdate'))
    onUpdated(() => calls.push('${name} updated'))
  </script>`
  await renderParity(
    {
      Grandchild: `${hooks('Grandchild')}<template><i>{{ n }}</i></template>`,
      A: `${hooks('A')}<template><u>{{ n }}</u><components.Grandchild :n="n"/></template>`,
      B: `${hooks('B')}<template><b>{{ n }}</b></template>`,
      App: `<script setup>
        import { onUpdated } from 'vue'
        const data = _data
        const components = _components
        onUpdated(() => data.value.calls.push('App updated'))
      </script><template><p>{{ data.n }}</p><components.A :n="data.n"/><components.B :n="data.n"/></template>`,
    },
    () => ref({ n: 0, calls: [] as string[] }),
    async data => {
      data.value.n++
      await nextTick()
      expect(data.value.calls).toEqual([
        'A beforeUpdate',
        'Grandchild beforeUpdate',
        'B beforeUpdate',
        'Grandchild updated',
        'A updated',
        'B updated',
        'App updated',
      ])
    },
  )
})

test('calls updated hooks of vdom children before their vapor parent', async () => {
  const data = ref({ n: 0, calls: [] as string[] })
  const hooks = (name: string) => `<script setup>
    import { onUpdated } from 'vue'
    const props = defineProps(['n'])
    const calls = _data.value.calls
    const components = _components
    onUpdated(() => calls.push('${name} updated'))
  </script>`
  const components: Record<string, any> = {}
  components.Child = compile(
    `${hooks('Child')}<template><i>{{ n }}</i></template>`,
    data,
    components,
    { vapor: false },
  )
  components.Parent = compile(
    `${hooks('Parent')}<template><b>{{ n }}</b><components.Child :n="n"/></template>`,
    data,
    components,
  )
  const App = compile(
    `${hooks('App')}<template><p>{{ data.n }}</p><components.Parent :n="data.n"/></template>`.replace(
      "const props = defineProps(['n'])",
      'const data = _data',
    ),
    data,
    components,
  )
  const root = document.createElement('div')
  const app = createVaporApp(App).use(vaporInteropPlugin)
  app.mount(root)
  try {
    data.value.n++
    await nextTick()
    expect(data.value.calls).toEqual([
      'Child updated',
      'Parent updated',
      'App updated',
    ])
  } finally {
    app.unmount()
  }
})
