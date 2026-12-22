import {
  BaseTransition,
  Suspense,
  cloneVNode,
  defineComponent,
  h,
  nextTick,
  nodeOps,
  onMounted,
  onUnmounted,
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

test('clearing a ref after a pending branch rerenders cancels its assignment', async () => {
  let resolve!: () => void
  const ready = new Promise<void>(r => (resolve = r))
  const visible = shallowRef(true)
  const count = shallowRef(0)
  const calls: unknown[] = []
  const setRef = (value: unknown) => calls.push(value)
  const Child = {
    setup: () => () =>
      h(
        'div',
        { ref: visible.value ? setRef : undefined },
        String(count.value),
      ),
  }
  const Async = {
    async setup() {
      await ready
      return () => h('div')
    },
  }
  const App = {
    setup: () => () =>
      h(Suspense, null, { default: () => h('section', [h(Child), h(Async)]) }),
  }
  render(h(App), nodeOps.createElement('div'))
  count.value++
  await nextTick()
  visible.value = false
  await nextTick()
  resolve()
  await ready
  await new Promise(r => setTimeout(r))
  await nextTick()
  expect(calls).toEqual([null])
})

test('refs in retained content update while a replacement is pending', async () => {
  const showRef = shallowRef(false)
  const replace = shallowRef(false)
  const calls: unknown[] = []
  const setRef = (value: unknown) => calls.push(value)
  const Active = {
    setup: () => () => h('div', { ref: showRef.value ? setRef : undefined }),
  }
  const Pending = {
    async setup() {
      await new Promise<void>(() => {})
      return () => h('p')
    },
  }
  render(
    h({
      render: () =>
        h(Suspense, null, () => h(replace.value ? Pending : Active)),
    }),
    nodeOps.createElement('div'),
  )
  replace.value = true
  await nextTick()
  showRef.value = true
  await nextTick()
  expect(calls.length).toBe(1)
  expect(calls[0]).toBeTruthy()
  replace.value = false
  await nextTick()
  expect(calls.length).toBe(1)
})

test('nested out-in publishes a ref once after the inner leave', async () => {
  const root = nodeOps.createElement('div')
  const leaves: (() => void)[] = []
  const calls: unknown[] = []
  let settle!: () => void
  let settleSlow!: () => void
  const setRef = (value: unknown) => calls.push(value)
  const Page = {
    async setup() {
      await new Promise<void>(r => (settle = r))
      return () => h('p', { ref: setRef }, 'page')
    },
  }
  const Slow = {
    async setup() {
      await new Promise<void>(r => (settleSlow = r))
      return () => h('s')
    },
  }
  const Layout = {
    render: () =>
      h('div', [
        h(
          BaseTransition,
          {
            mode: 'out-in',
            onLeave: (_: unknown, done: () => void) => leaves.push(done),
          },
          () =>
            h(Suspense, null, {
              default: () => h(Page),
              fallback: () => h('i', 'loading'),
            }),
        ),
        h(Slow),
      ]),
  }
  const view = shallowRef<{ render: () => ReturnType<typeof h> }>({
    render: () => h('div', 'home'),
  })
  render(h({ render: () => h(Suspense, null, () => h(view.value)) }), root)
  view.value = Layout
  await nextTick()
  settle()
  await new Promise(r => setTimeout(r))
  expect(leaves.length).toBe(1)
  settleSlow()
  await new Promise(r => setTimeout(r))
  expect(calls.length).toBe(0)
  leaves[0]()
  await nextTick()
  expect(calls.length).toBe(1)
  expect(calls[0]).toBeTruthy()
})

test('dynamic component lifecycle and ref order matches with and without Suspense', async () => {
  async function run(suspense: boolean) {
    const events: string[] = []
    const makePage = (name: string) =>
      defineComponent({
        setup(_, { expose }) {
          expose({ name })
          onMounted(() => events.push('mounted ' + name))
          onUnmounted(() => events.push('unmounted ' + name))
          return () => h('div', name)
        },
      })
    const page = shallowRef(makePage('home'))
    const setRef = (value: unknown) =>
      events.push(
        value ? 'ref ' + (value as { name: string }).name : 'ref null',
      )
    const App = {
      setup: () => () => {
        const child = h(page.value, { ref: setRef })
        return suspense ? h(Suspense, null, () => child) : child
      },
    }
    render(h(App), nodeOps.createElement('div'))
    await nextTick()
    events.length = 0
    page.value = makePage('about')
    await nextTick()
    return events
  }
  expect(await run(true)).toEqual(await run(false))
})

test('a child mounted in retained content receives its ref after switching back', async () => {
  const show = shallowRef(false)
  const replace = shallowRef(false)
  const calls: unknown[] = []
  const setRef = (value: unknown) => {
    calls.push(value)
  }
  const Child = { render: () => h('input', { ref: setRef }) }
  const Active = { setup: () => () => h('div', show.value ? [h(Child)] : []) }
  const Pending = {
    async setup() {
      await new Promise<void>(() => {})
      return () => h('p')
    },
  }
  render(
    h({
      render: () =>
        h(Suspense, null, () => h(replace.value ? Pending : Active)),
    }),
    nodeOps.createElement('div'),
  )
  replace.value = true
  await nextTick()
  show.value = true
  await nextTick()
  expect(calls.length).toBe(1)
  expect(calls[0]).toBeTruthy()
  replace.value = false
  await nextTick()
  expect(calls.length).toBe(1)
})

test.each([false, true])(
  'async replacement preserves lifecycle scheduling (out-in: %s)',
  async outIn => {
    const events: string[] = []
    const leaves: (() => void)[] = []
    const show = shallowRef(false)
    let settle!: () => void
    const Old = {
      setup() {
        onUnmounted(() => events.push('old unmounted'))
        return () => h('div', 'old')
      },
    }
    const New = {
      async setup() {
        onMounted(() => events.push('new mounted'))
        await new Promise<void>(r => (settle = r))
        return () => h('div', 'new')
      },
    }
    const setRef = (value: unknown) => {
      if (value) events.push('ref')
    }
    const App = {
      render() {
        const boundary = h(Suspense, null, {
          default: () => h(show.value ? New : Old, { ref: setRef }),
        })
        return outIn
          ? h(
              BaseTransition,
              {
                mode: 'out-in',
                onLeave: (_: unknown, done: () => void) => {
                  leaves.push(done)
                },
              },
              () => boundary,
            )
          : boundary
      },
    }
    render(h(App), nodeOps.createElement('div'))
    await nextTick()
    events.length = 0
    show.value = true
    await nextTick()
    settle()
    await new Promise(r => setTimeout(r))
    if (outIn) {
      expect(events).toEqual([])
      expect(leaves.length).toBe(1)
      leaves[0]()
      await nextTick()
    }
    expect(events).toEqual(['ref', 'new mounted', 'old unmounted'])
  },
)

test('nested entry effects wait for the outer leave', async () => {
  const innerLeaves: (() => void)[] = []
  const outerLeaves: (() => void)[] = []
  const events: string[] = []
  let settle!: () => void
  let settleSlow!: () => void
  const Page = {
    async setup() {
      onMounted(() => events.push('mounted'))
      await new Promise<void>(r => (settle = r))
      return () =>
        h(
          'p',
          {
            ref: (v: unknown) => {
              if (v) events.push('ref')
            },
          },
          'page',
        )
    },
  }
  const Slow = {
    async setup() {
      await new Promise<void>(r => (settleSlow = r))
      return () => h('s')
    },
  }
  const Layout = {
    render: () =>
      h('div', [
        h(
          BaseTransition,
          {
            mode: 'out-in',
            onLeave: (_: unknown, done: () => void) => {
              innerLeaves.push(done)
            },
          },
          () =>
            h(Suspense, null, {
              default: () => h(Page),
              fallback: () => h('i', 'loading'),
            }),
        ),
        h(Slow),
      ]),
  }
  const view = shallowRef<{ render: () => ReturnType<typeof h> }>({
    render: () => h('div', 'home'),
  })
  render(
    h({
      render: () =>
        h(
          BaseTransition,
          {
            mode: 'out-in',
            onLeave: (_: unknown, done: () => void) => {
              outerLeaves.push(done)
            },
          },
          () => h(Suspense, null, () => h(view.value)),
        ),
    }),
    nodeOps.createElement('div'),
  )
  view.value = Layout
  await nextTick()
  settle()
  await new Promise(r => setTimeout(r))
  settleSlow()
  await new Promise(r => setTimeout(r))
  expect(innerLeaves.length).toBe(1)
  expect(outerLeaves.length).toBe(1)
  innerLeaves[0]()
  await nextTick()
  expect(events).toEqual([])
  outerLeaves[0]()
  await nextTick()
  expect(events).toEqual(['ref', 'mounted'])
})

test.each([false, true])(
  'removed merged refs cannot publish after a pending branch is discarded (array: %s)',
  async array => {
    const mode = shallowRef(0)
    const show = shallowRef(false)
    const calls: unknown[] = []
    let settle!: () => void
    const first = (v: unknown) => calls.push(v)
    const second = () => {}
    const third = () => {}
    const Child = {
      setup: () => () =>
        mode.value === 2
          ? h('i')
          : mode.value === 1
            ? array
              ? cloneVNode(h('div', { ref: second }), { ref: third }, true)
              : h('div', { ref: second })
            : cloneVNode(
                cloneVNode(h('div', { ref: first }), { ref: second }, true),
                { ref: third },
                true,
              ),
    }
    const Async = {
      async setup() {
        await new Promise<void>(r => (settle = r))
        return () => h('b')
      },
    }
    render(
      h({
        setup: () => () =>
          h(Suspense, null, {
            default: () =>
              show.value ? h('section', [h(Child), h(Async)]) : h('p'),
          }),
      }),
      nodeOps.createElement('div'),
    )
    show.value = true
    await nextTick()
    mode.value = 1
    await nextTick()
    mode.value = 2
    await nextTick()
    settle()
    await new Promise(r => setTimeout(r))
    await nextTick()
    expect(calls.every(v => v === null)).toBe(true)
  },
)

test('retained slot refs use the mounting component context', async () => {
  const pending = shallowRef(false)
  const showInput = shallowRef(false)
  const calls: unknown[] = []
  const setRef = (v: unknown) => calls.push(v)
  const Active = {
    setup:
      (_: unknown, { slots }: any) =>
      () =>
        h('div', slots.default?.()),
  }
  const Async = {
    async setup() {
      await new Promise<void>(() => {})
      return () => h('b')
    },
  }
  render(
    h({
      setup: () => () =>
        h(
          Suspense,
          { timeout: -1 },
          {
            default: () =>
              pending.value
                ? h(Async)
                : h(Active, null, {
                    default: () =>
                      showInput.value ? h('input', { ref: setRef }) : null,
                  }),
          },
        ),
    }),
    nodeOps.createElement('div'),
  )
  await nextTick()
  pending.value = true
  await nextTick()
  showInput.value = true
  await nextTick()
  expect(calls.length).toBe(1)
  expect(calls[0]).toBeTruthy()
})

test('synchronous nested leave forwards unmount hooks to the pending ancestor', async () => {
  const events: string[] = []
  let settle!: () => void
  let settleSlow!: () => void
  const Fallback = {
    setup() {
      onUnmounted(() => events.push('fallback unmounted'))
      return () => h('i')
    },
  }
  const Page = {
    async setup() {
      await new Promise<void>(r => (settle = r))
      return () => h('p')
    },
  }
  const Slow = {
    async setup() {
      await new Promise<void>(r => (settleSlow = r))
      return () => h('s')
    },
  }
  render(
    h(Suspense, null, {
      default: () =>
        h('div', [
          h(
            BaseTransition,
            {
              mode: 'out-in',
              onLeave: (_: unknown, done: () => void) => done(),
            },
            () =>
              h(Suspense, null, {
                default: () => h(Page),
                fallback: () => h(Fallback),
              }),
          ),
          h(Slow),
        ]),
    }),
    nodeOps.createElement('div'),
  )
  await nextTick()
  settle()
  await new Promise(r => setTimeout(r))
  expect(events).toEqual([])
  settleSlow()
  await new Promise(r => setTimeout(r))
  await nextTick()
  expect(events).toEqual(['fallback unmounted'])
})

test('a nested resolve waits while the outer branch is entering', async () => {
  const leaves: (() => void)[] = []
  const events: string[] = []
  let settle!: () => void
  let settleSlow!: () => void
  const Page = {
    async setup() {
      onMounted(() => events.push('mounted'))
      await new Promise<void>(r => (settle = r))
      return () => h('p', { ref: (v: unknown) => v && events.push('ref') })
    },
  }
  const Slow = {
    async setup() {
      await new Promise<void>(r => (settleSlow = r))
      return () => h('s')
    },
  }
  const Layout = {
    render: () =>
      h('div', [
        h(Suspense, null, { default: () => h(Page), fallback: () => h('i') }),
        h(Slow),
      ]),
  }
  const view = shallowRef<{ render: () => ReturnType<typeof h> }>({
    render: () => h('div', 'home'),
  })
  render(
    h({
      render: () =>
        h(
          BaseTransition,
          {
            mode: 'out-in',
            onLeave: (_: unknown, done: () => void) => leaves.push(done),
          },
          () => h(Suspense, null, () => h(view.value)),
        ),
    }),
    nodeOps.createElement('div'),
  )
  view.value = Layout
  await nextTick()
  settleSlow()
  await new Promise(r => setTimeout(r))
  expect(leaves.length).toBe(1)
  settle()
  await new Promise(r => setTimeout(r))
  expect(events).toEqual([])
  leaves[0]()
  await nextTick()
  expect(events).toEqual(['ref', 'mounted'])
})
