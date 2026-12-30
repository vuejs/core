import {
  BaseTransition,
  type ComponentOptions,
  KeepAlive,
  Suspense,
  type VNode,
  cloneVNode,
  customRef,
  defineComponent,
  h,
  nextTick,
  nodeOps,
  onMounted,
  ref,
  render,
  shallowRef,
} from '@vue/runtime-test'
import { defineAsyncComponent as defineAsyncComp } from 'vue'
import { setRef } from '../src/rendererTemplateRef'
import type { VNodeNormalizedRefAtom } from '../src/vnode'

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

test('assigns refs in retained nested suspense when a replacement is cancelled', async () => {
  const root = nodeOps.createElement('div')
  const show = ref(false)
  const calls: any[] = []
  const callback = (el: any) => calls.push(el)
  let resolve: () => void
  const Visible = {
    render: () => (show.value ? h('input', { ref: callback }) : h('span')),
  }
  const Initial = {
    render: () => h(Suspense, null, { default: () => h(Visible) }),
  }
  const Slow = {
    async setup() {
      await new Promise<void>(r => (resolve = r))
      return () => h('i')
    },
  }
  const view = shallowRef<ComponentOptions>(Initial)
  render(
    h({ render: () => h(Suspense, null, { default: () => h(view.value) }) }),
    root,
  )
  view.value = Slow
  await nextTick()
  show.value = true
  await nextTick()
  expect(calls.filter(Boolean)).toHaveLength(1)
  view.value = Initial
  await nextTick()
  resolve!()
  await new Promise(r => setTimeout(r))
  expect(calls.filter(Boolean)).toHaveLength(1)
})

test('coalesces repeated ordinary ref assignments in a merged pass', async () => {
  const root = nodeOps.createElement('div')
  const writes: any[] = []
  const target = customRef<any>(() => ({
    get: () => null,
    set: value => writes.push(value),
  }))
  let resolve: () => void
  const Slow = {
    async setup() {
      await new Promise<void>(r => (resolve = r))
      return () => h('i')
    },
  }
  const app = h({
    render: () =>
      h(Suspense, null, {
        default: () => h('div', [h('b', { ref: target }), h(Slow)]),
      }),
  })
  render(app, root)
  const boundary = app.component!.subTree.suspense!
  const vnode = (boundary.pendingBranch!.children as VNode[])[0]
  const atom = vnode.ref as VNodeNormalizedRefAtom
  setRef([atom, atom], atom, boundary, vnode)
  resolve!()
  await new Promise(r => setTimeout(r))
  expect(writes).toHaveLength(1)
})

test('defers updated function refs inside a resolved nested suspense', async () => {
  const root = nodeOps.createElement('div')
  const calls: any[] = []
  const update = ref(0)
  let resolveOuter: () => void
  let resolveInner: () => void
  const Slow = {
    async setup() {
      await new Promise<void>(r => (resolveOuter = r))
      return () => h('i')
    },
  }
  const Child = {
    async setup() {
      await new Promise<void>(r => (resolveInner = r))
      return () => {
        update.value
        return h('b', { ref: (el: any) => calls.push(el) })
      }
    },
  }
  render(
    h(Suspense, null, {
      default: () =>
        h('div', [h(Suspense, null, { default: () => h(Child) }), h(Slow)]),
    }),
    root,
  )
  resolveInner!()
  await new Promise(r => setTimeout(r))
  update.value++
  await nextTick()
  expect(calls.filter(Boolean)).toHaveLength(0)
  resolveOuter!()
  await new Promise(r => setTimeout(r))
  expect(calls.filter(Boolean)).toHaveLength(1)
})

test('preserves duplicate function refs queued in the same pass', async () => {
  const root = nodeOps.createElement('div')
  const calls: any[] = []
  let resolve: () => void
  const Slow = {
    async setup() {
      await new Promise<void>(r => (resolve = r))
      return () => h('i')
    },
  }
  const callback = (el: any) => calls.push(el)
  const app = h({
    render: () =>
      h(Suspense, null, {
        default: () => h('div', [h('b', { ref: callback }), h(Slow)]),
      }),
  })
  render(app, root)
  const boundary = app.component!.subTree.suspense!
  const vnode = (boundary.pendingBranch!.children as VNode[])[0]
  const atom = vnode.ref as VNodeNormalizedRefAtom
  setRef([atom, atom], atom, boundary, vnode)
  resolve!()
  await new Promise(r => setTimeout(r))
  expect(calls.filter(Boolean)).toHaveLength(2)
})

test('restores forwarded ref metadata when an async wrapper reactivates', async () => {
  const root = nodeOps.createElement('div')
  const show = ref(true)
  const target = ref<any>(null)
  const Async = defineAsyncComp(() => Promise.resolve({ render: () => h('b') }))
  const app = h({
    render: () =>
      h(KeepAlive, null, {
        default: () => (show.value ? h(Async, { ref: target }) : h('i')),
      }),
  })
  render(app, root)
  await new Promise(r => setTimeout(r))
  show.value = false
  await nextTick()
  expect(target.value).toBe(null)
  show.value = true
  await nextTick()
  const wrapper = app.component!.subTree.component!.subTree
  expect(wrapper.component!.subTree.ref).toBe(wrapper.ref)
  expect(target.value).toBeTruthy()
  show.value = false
  await nextTick()
  expect(target.value).toBe(null)
})

test('does not publish a detached nested Suspense fallback as a function ref', async () => {
  const calls: any[] = []
  let resolveInner!: () => void
  let resolveOuter!: () => void
  const Inner = {
    async setup() {
      await new Promise<void>(r => (resolveInner = r))
      return () => h('b')
    },
  }
  const Slow = {
    async setup() {
      await new Promise<void>(r => (resolveOuter = r))
      return () => h('i')
    },
  }
  render(
    h({
      render: () =>
        h(Suspense, null, {
          default: () =>
            h('div', [
              h(
                Suspense,
                { ref: (el: unknown) => calls.push(el) },
                {
                  default: () => h(Inner),
                  fallback: () => h('span'),
                },
              ),
              h(Slow),
            ]),
        }),
    }),
    nodeOps.createElement('div'),
  )
  resolveInner()
  await new Promise(r => setTimeout(r))
  resolveOuter()
  await new Promise(r => setTimeout(r))
  expect(calls.filter(Boolean).map(el => el.tag)).toEqual(['b'])
})

test('publishes refs in a newly mounted boundary in retained content', async () => {
  const show = ref(false)
  const calls: unknown[] = []
  const Active = {
    render: () =>
      show.value
        ? h(Suspense, null, {
            default: () => h('input', { ref: (el: unknown) => calls.push(el) }),
          })
        : h('span'),
  }
  const Slow = {
    async setup() {
      await new Promise<void>(() => {})
      return () => h('i')
    },
  }
  const current = shallowRef<ComponentOptions>(Active)
  render(
    h({
      render: () => h(Suspense, null, { default: () => h(current.value) }),
    }),
    nodeOps.createElement('div'),
  )
  current.value = Slow
  await nextTick()
  show.value = true
  await nextTick()
  expect(calls.filter(Boolean)).toHaveLength(1)
  current.value = Active
  await nextTick()
  expect(calls.filter(Boolean)).toHaveLength(1)
})

test('publishes a revealed function ref before the resolve listener', async () => {
  let release!: () => void
  const calls: string[] = []
  const Async = {
    async setup() {
      await new Promise<void>(r => (release = r))
      return () => h('b', { ref: (el: unknown) => el && calls.push('ref') })
    },
  }
  render(
    h({
      render: () =>
        h(
          Suspense,
          { onResolve: () => calls.push('resolve') },
          {
            default: () => h(Async),
          },
        ),
    }),
    nodeOps.createElement('div'),
  )
  release()
  await new Promise(r => setTimeout(r))
  expect(calls).toEqual(['ref', 'resolve'])
})

test('publishes retained inner refs before the resolve listener', async () => {
  const show = ref(false)
  const calls: string[] = []
  const Active = {
    render: () =>
      show.value
        ? h(
            Suspense,
            { onResolve: () => calls.push('resolve') },
            {
              default: () =>
                h('input', {
                  ref: (el: unknown) => el && calls.push('ref'),
                }),
            },
          )
        : h('span'),
  }
  const Slow = {
    async setup() {
      await new Promise<void>(() => {})
      return () => h('i')
    },
  }
  const current = shallowRef<ComponentOptions>(Active)
  const root = nodeOps.createElement('div')
  render(
    h({ render: () => h(Suspense, null, { default: () => h(current.value) }) }),
    root,
  )
  current.value = Slow
  await nextTick()
  show.value = true
  await nextTick()
  expect(calls).toEqual(['ref', 'resolve'])
  render(null, root)
})

test('does not resolve an unmounted boundary after a ref replaces it', async () => {
  const root = nodeOps.createElement('div')
  let release!: () => void
  const calls: string[] = []
  const Async = {
    async setup() {
      await new Promise<void>(r => (release = r))
      return () =>
        h('b', {
          ref: (el: unknown) => {
            if (el) {
              calls.push('ref')
              render(h('div', 'replacement'), root)
            }
          },
        })
    },
  }
  render(
    h(
      Suspense,
      { onResolve: () => calls.push('resolve') },
      {
        default: () => h(Async),
      },
    ),
    root,
  )
  release()
  await new Promise(r => setTimeout(r))
  expect(calls).toEqual(['ref'])
  render(null, root)
})

test('keeps a new pending cycle separate when a ref renders synchronously', async () => {
  const root = nodeOps.createElement('div')
  let first!: () => void
  let second!: () => void
  const calls: string[] = []
  const A = {
    async setup() {
      await new Promise<void>(r => (first = r))
      return () =>
        h('b', {
          ref: (el: unknown) => {
            if (el) {
              calls.push('a')
              render(BApp, root)
            }
          },
        })
    },
  }
  const B = {
    async setup() {
      await new Promise<void>(r => (second = r))
      return () => h('i')
    },
  }
  const BContent = {
    render: () =>
      h('div', [
        h('input', { ref: (el: unknown) => el && calls.push('b') }),
        h(B),
      ]),
  }
  const BApp = h(
    Suspense,
    { onResolve: () => calls.push('resolve b') },
    {
      default: () => h(BContent),
    },
  )
  render(
    h(
      Suspense,
      { onResolve: () => calls.push('resolve a') },
      {
        default: () => h(A),
      },
    ),
    root,
  )
  first()
  await new Promise(r => setTimeout(r))
  expect(calls).toEqual(['a'])
  second()
  await new Promise(r => setTimeout(r))
  expect(calls).toEqual(['a', 'b', 'resolve b'])
  render(null, root)
})

test('waits for a retained inner suspense to finish leaving', async () => {
  const root = nodeOps.createElement('div')
  let inner!: () => void
  let leave!: () => void
  const calls: unknown[] = []
  const Inner = {
    async setup() {
      await new Promise<void>(r => (inner = r))
      return () => h('b', { ref: (el: unknown) => el && calls.push(el) })
    },
  }
  const Slow = {
    async setup() {
      await new Promise<void>(() => {})
      return () => h('i')
    },
  }
  const Active = {
    render: () =>
      h(
        BaseTransition,
        {
          mode: 'out-in',
          onLeave: (_: unknown, done: () => void) => (leave = done),
        },
        {
          default: () =>
            h(Suspense, null, {
              default: () => h(Inner),
              fallback: () => h('span'),
            }),
        },
      ),
  }
  const current = shallowRef<ComponentOptions>(Active)
  render(
    h({ render: () => h(Suspense, null, { default: () => h(current.value) }) }),
    root,
  )
  current.value = Slow
  await nextTick()
  inner()
  await new Promise(r => setTimeout(r))
  expect(calls).toEqual([])
  leave()
  await nextTick()
  expect(calls).toHaveLength(1)
  render(null, root)
})
