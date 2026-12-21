import {
  Suspense,
  defineComponent,
  h,
  nextTick,
  nodeOps,
  onMounted,
  render,
  shallowRef,
} from '@vue/runtime-test'

test('a function ref points to the revealed component after a Suspense switch', async () => {
  const makeComponent = (name: string) =>
    defineComponent({
      setup(_, { expose }) {
        expose({ name })
        return () => h('div', name)
      },
    })
  const current = shallowRef(makeComponent('home'))
  const calls: (string | null)[] = []
  const setRef = (value: unknown) => {
    calls.push(value ? (value as { name: string }).name : null)
  }
  const App = {
    setup: () => () =>
      h(Suspense, null, {
        default: () => h(current.value, { ref: setRef }),
      }),
  }
  render(h(App), nodeOps.createElement('div'))
  await nextTick()
  expect(calls).toEqual(['home'])
  calls.length = 0

  current.value = makeComponent('about')
  await nextTick()
  expect(calls).toEqual([null, 'about'])
})

test('a pending Suspense branch does not publish function refs before reveal', async () => {
  let resolve!: () => void
  const ready = new Promise<void>(r => (resolve = r))
  const events: string[] = []
  const Child = {
    setup() {
      onMounted(() => events.push('mounted'))
      return () => h('div')
    },
  }
  const Async = {
    async setup() {
      await ready
      return () => h('div')
    },
  }
  const App = {
    setup: () => () =>
      h(Suspense, null, {
        default: () =>
          h('div', [
            h(Child, { ref: (value: unknown) => value && events.push('ref') }),
            h(Async),
          ]),
      }),
  }
  render(h(App), nodeOps.createElement('div'))
  await nextTick()
  expect(events).toEqual([])
  resolve()
  await ready
  await new Promise(r => setTimeout(r))
  await nextTick()
  expect(events).toEqual(['ref', 'mounted'])
})

test('discarding a pending branch cancels its function ref assignment', async () => {
  const show = shallowRef(false)
  const calls: unknown[] = []
  const Async = {
    async setup() {
      await new Promise<void>(() => {})
      return () => h('div')
    },
  }
  const App = {
    setup: () => () =>
      h(Suspense, null, {
        default: () =>
          show.value
            ? h('section', [
                h('div', { ref: (value: unknown) => calls.push(value) }),
                h(Async),
              ])
            : h('p'),
      }),
  }
  render(h(App), nodeOps.createElement('div'))
  show.value = true
  await nextTick()
  show.value = false
  await nextTick()
  expect(calls).toEqual([null])
})
