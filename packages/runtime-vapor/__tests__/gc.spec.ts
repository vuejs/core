// @vitest-environment jsdom

import {
  type OnCleanup,
  type Ref,
  Teleport,
  createApp,
  currentInstance,
  effectScope,
  h,
  nextTick,
  ref,
  shallowRef,
  watch,
  watchEffect,
  watchSyncEffect,
} from '@vue/runtime-dom'
import {
  createVaporApp,
  defineVaporAsyncComponent,
  vaporInteropPlugin,
} from '../src'
import { currentRenderContext } from '../src/renderContext'
import { compile, compileScoped } from './_utils'
import { setupHydrationTest, testHydration } from './hydration/_helpers'

describe.skipIf(!global.gc)('component props gc', () => {
  const gc = () => {
    return new Promise<void>(resolve => {
      setTimeout(() => {
        global.gc!()
        resolve()
      })
    })
  }

  test('releases the initial cached prop value after an update', async () => {
    const data = shallowRef({ y: { value: 0 } })
    // @ts-expect-error ES2021 API
    const initialValue = new WeakRef(data.value.y)
    const components = {
      Child: compile(
        `<script setup>
          import { watch } from 'vue'
          const props = defineProps({ y: Object })
          void props.y
          watch(() => props.y, () => {}, { flush: 'sync' })
        </script><template><p>{{ props.y.value }}</p></template>`,
        data,
      ),
    }
    const App = compile(
      `<template><components.Child :y="data.y" /></template>`,
      data,
      components,
    )
    const root = document.createElement('div')
    const app = createVaporApp(App)
    app.mount(root)
    try {
      expect(root.textContent).toBe('0')
      data.value = { y: { value: 1 } }
      await nextTick()
      expect(root.textContent).toBe('1')
      await gc()
      expect(initialValue.deref()).toBeUndefined()
    } finally {
      app.unmount()
    }
  })

  test('releases the initial prop value delivered by a vdom parent', async () => {
    const data = shallowRef({ y: { value: 0 } })
    // @ts-expect-error ES2021 API
    const initialValue = new WeakRef(data.value.y)
    const components = {
      Child: compile(
        `<script setup>
          const props = defineProps({ y: Object })
        </script><template><p>{{ props.y.value }}</p></template>`,
        data,
      ),
    }
    const App = compile(
      `<script setup>const data = _data; const components = _components;</script>
      <template><components.Child :y="data.y" /></template>`,
      data,
      components,
      { vapor: false },
    )
    const root = document.createElement('div')
    const app = createApp(App).use(vaporInteropPlugin)
    app.mount(root)
    try {
      expect(root.textContent).toBe('0')
      data.value = { y: { value: 1 } }
      await nextTick()
      expect(root.textContent).toBe('1')
      await gc()
      expect(initialValue.deref()).toBeUndefined()
    } finally {
      app.unmount()
    }
  })

  test('releases children in a removed branch containing v-model', async () => {
    let child: { deref(): unknown }
    const data = shallowRef({
      show: true,
      value: 'hello',
      capture: () => {
        // @ts-expect-error ES2021 API
        child = new WeakRef(currentInstance!)
      },
    })
    const components = {
      Child: compile(
        `<script setup>
          _data.value.capture()
        </script><template><p>child</p></template>`,
        data,
      ),
    }
    const App = compile(
      `<template><div>
        <template v-if="data.show">
          <input v-model="data.value" />
          <components.Child />
        </template>
      </div></template>`,
      data,
      components,
    )
    const root = document.createElement('div')
    const app = createVaporApp(App)
    app.mount(root)
    try {
      await nextTick()
      expect(root.textContent).toBe('child')
      data.value = { ...data.value, show: false }
      await nextTick()
      expect(root.querySelector('input, p')).toBeNull()
      await gc()
      expect(child!.deref()).toBeUndefined()
    } finally {
      app.unmount()
    }
  })
})

describe.skipIf(!global.gc)('hydration gc', () => {
  setupHydrationTest()

  const gc = () => {
    return new Promise<void>(resolve => {
      setTimeout(() => {
        global.gc!()
        resolve()
      })
    })
  }

  // WeakRef the node without querySelector: a selector match would be
  // retained by jsdom's selector cache.
  function refOf(root: ParentNode, id: string) {
    const walk = (n: ParentNode): Element | undefined => {
      for (let el = n.firstElementChild; el; el = el.nextElementSibling) {
        if (el.id === id) return el
        const found = walk(el)
        if (found) return found
      }
    }
    // @ts-expect-error ES2021 API
    return new WeakRef(walk(root)!) as { deref(): Element | undefined }
  }

  function refOfFirstChild(parent: Node) {
    // @ts-expect-error ES2021 API
    return new WeakRef(parent.firstChild!) as { deref(): Node | undefined }
  }

  test('releases a client-rendered v-if root that left', async () => {
    const data = ref({ show: true })
    const App = compile(
      `<template><div><div v-if="data.show" id="a">a</div></div></template>`,
      data,
    )
    const container = document.createElement('div')
    document.body.appendChild(container)
    const app = createVaporApp(App)
    app.mount(container)
    const removed = refOf(container, 'a')
    try {
      data.value.show = false
      await nextTick()
      await gc()
      await gc()
      expect(removed.deref()).toBeUndefined()
    } finally {
      app.unmount()
      container.remove()
    }
  })

  test('releases a hydrated v-if root that left', async () => {
    const data = ref({ show: true })
    const { container, app } = await testHydration(
      `<template><div><div v-if="data.show" id="a">a</div></div></template>`,
      {},
      data,
    )
    const removed = refOf(container, 'a')
    try {
      data.value.show = false
      await nextTick()
      await gc()
      await gc()
      expect(removed.deref()).toBeUndefined()
    } finally {
      app.unmount()
      container.remove()
    }
  })

  test('releases the open marker of a hydrated v-for that emptied', async () => {
    const data = ref({ list: [1, 2] })
    const { container, app } = await testHydration(
      `<template><div><span v-for="i in data.list">{{ i }}</span></div></template>`,
      {},
      data,
    )
    const removed = refOfFirstChild(container.firstChild!)
    try {
      data.value.list = []
      await nextTick()
      expect(container.innerHTML).toBe('<div><!--]--></div>')
      await gc()
      await gc()
      expect(removed.deref()).toBeUndefined()
    } finally {
      app.unmount()
      container.remove()
    }
  })

  test('releases a hydrated v-if root under <Transition appear> that left', async () => {
    const data = ref({ show: true })
    const { container, app } = await testHydration(
      `<template><div>
        <Transition appear :css="false">
          <div v-if="data.show" id="a">a</div>
        </Transition>
      </div></template>`,
      {},
      data,
    )
    const removed = refOf(container, 'a')
    try {
      data.value.show = false
      await nextTick()
      await gc()
      await gc()
      expect(removed.deref()).toBeUndefined()
    } finally {
      app.unmount()
      container.remove()
    }
  })
})

describe.skipIf(!global.gc)('directive gc', () => {
  const gc = () =>
    new Promise<void>(resolve => {
      setTimeout(() => {
        global.gc!()
        resolve()
      })
    })

  test('releases the root a disposed binding last resolved on a kept-alive chain', async () => {
    const data = ref({ root: true, view: 'inner', inner: true })
    const Inner = compile(
      `<template>
        <div v-if="data.inner">a</div>
        <p v-else>b</p>
      </template>`,
      data,
    )
    const Child = compile(
      `<script setup vapor>
        const data = _data
        const Inner = _components.Inner
      </script>
      <template>
        <KeepAlive>
          <Inner v-if="data.view === 'inner'" />
          <b v-else-if="data.view === 'b'">b</b>
          <i v-else>other</i>
        </KeepAlive>
      </template>`,
      data,
      { Inner },
    )
    const App = compile(
      `<script setup vapor>
        const data = _data
        const Child = _components.Child
        const vCustom = () => {}
      </script>
      <template>
        <KeepAlive>
          <Child v-if="data.root" v-custom />
          <span v-else>plain</span>
        </KeepAlive>
      </template>`,
      data,
      { Child },
    )
    const root = document.createElement('div')
    const app = createVaporApp(App)
    app.mount(root)
    try {
      // Inner leaves the root chain with the binding's hooks still on it
      data.value.view = 'i'
      await nextTick()
      expect(root.firstElementChild!.tagName).toBe('I')
      // @ts-expect-error ES2021 API
      const discarded = new WeakRef(root.firstElementChild!)
      // re-entering the outer branch disposes that binding
      data.value.root = false
      await nextTick()
      data.value.root = true
      await nextTick()
      // the root goes while Inner still holds those hooks in the cache
      data.value.view = 'b'
      await nextTick()
      expect(root.firstElementChild!.tagName).toBe('B')
      await gc()
      expect(discarded.deref()).toBeUndefined()
    } finally {
      app.unmount()
    }
  })

  // re-enters the outer branch after its v-show value was replaced and
  // returns the previous value if anything still holds it
  const disposedVShowValue = async (offChain: boolean) => {
    const data = ref<any>({
      root: true,
      cached: true,
      inner: true,
      shown: { label: 'previous' },
    })
    // @ts-expect-error ES2021 API
    const previous = new WeakRef(data.value.shown)
    const Inner = compile(
      `<template>
        <div v-if="data.inner">a</div>
        <p v-else>b</p>
      </template>`,
      data,
    )
    const Child = compile(
      `<script setup vapor>
        const data = _data
        const Inner = _components.Inner
      </script>
      <template>
        <KeepAlive>
          <Inner v-if="data.cached" />
          <i v-else>other</i>
        </KeepAlive>
      </template>`,
      data,
      { Inner },
    )
    const App = compile(
      `<script setup vapor>
        const data = _data
        const Child = _components.Child
      </script>
      <template>
        <KeepAlive>
          <Child v-if="data.root" v-show="data.shown" />
          <span v-else>plain</span>
        </KeepAlive>
      </template>`,
      data,
      { Child },
    )
    const root = document.createElement('div')
    const app = createVaporApp(App)
    app.mount(root)
    try {
      if (offChain) {
        // Inner leaves the root chain with the binding's hook still on it
        data.value.cached = false
        await nextTick()
      }
      data.value.root = false
      await nextTick()
      data.value.shown = null
      await nextTick()
      data.value.root = true
      await nextTick()
      await gc()
      return previous.deref()
    } finally {
      app.unmount()
    }
  }

  test('releases the value of a v-show binding disposed on a kept-alive chain', async () => {
    expect(await disposedVShowValue(false)).toBeUndefined()
  })

  test('releases the value of a v-show binding disposed while a nested KeepAlive holds its hook', async () => {
    expect(await disposedVShowValue(true)).toBeUndefined()
  })
})

describe.skipIf(!global.gc)('async component gc', () => {
  const gc = () =>
    new Promise<void>(resolve => {
      setTimeout(() => {
        global.gc!()
        resolve()
      })
    })

  const firstElementRef = (root: Element) =>
    // @ts-expect-error ES2021 API
    new WeakRef(root.firstElementChild!)

  // the root element of a child a v-if removed
  async function removedChildRoot(wrap: (comp: any) => any) {
    const data = ref({ show: true })
    const Inner = compile(
      `<template>
        <div>inner</div>
      </template>`,
      data,
    )
    const App = compile(
      `<template>
        <components.Child v-if="data.show" />
      </template>`,
      data,
      { Child: wrap(Inner) },
    )
    const root = document.createElement('div')
    const app = createVaporApp(App)
    app.mount(root)
    try {
      await new Promise(r => setTimeout(r))
      await nextTick()
      expect(root.textContent).toBe('inner')
      const el = firstElementRef(root)
      data.value.show = false
      await nextTick()
      expect(root.textContent).toBe('')
      await gc()
      return el.deref()
    } finally {
      app.unmount()
    }
  }

  // guard: passes before and after the fix below
  test('releases a removed component', async () => {
    expect(await removedChildRoot(comp => comp)).toBeUndefined()
  })

  // An owner of raw slots is registered once: this has to stay the first
  // async component without slots that this file mounts.
  test('releases the first removed async component that was given no slots', async () => {
    expect(
      await removedChildRoot(comp =>
        defineVaporAsyncComponent(() => Promise.resolve(comp)),
      ),
    ).toBeUndefined()
  })
})

describe.skipIf(!global.gc)('watcher owner gc', () => {
  const gc = () => {
    return new Promise<void>(resolve => {
      setTimeout(() => {
        global.gc!()
        resolve()
      })
    })
  }

  type CreateWatcher = (source: Ref<number>, cb: () => void) => void

  // removes the child whose setup created a watcher, then changes the source
  async function removedOwner(
    vapor: boolean,
    createWatcher: CreateWatcher,
    inOwnScope = false,
  ) {
    let child: { deref(): unknown }
    let calls = 0
    const source = ref(0)
    const scope = effectScope(true)
    const data = shallowRef({
      show: true,
      setup: () => {
        // @ts-expect-error ES2021 API
        child = new WeakRef(currentInstance!)
        const create = () => createWatcher(source, () => calls++)
        if (inOwnScope) create()
        else scope.run(create)
      },
    })
    const mode = vapor ? ' vapor' : ''
    const components = {
      Child: compile(
        `<script setup${mode}>
          _data.value.setup()
        </script>
        <template><p>child</p></template>`,
        data,
        {},
        { vapor },
      ),
    }
    const App = compile(
      `<script setup${mode}>
        const data = _data; const components = _components
      </script>
      <template><components.Child v-if="data.show" /></template>`,
      data,
      components,
      { vapor },
    )
    const root = document.createElement('div')
    const app = (vapor ? createVaporApp : createApp)(App)
    app.mount(root)
    try {
      await nextTick()
      expect(root.textContent).toBe('child')
      data.value = { ...data.value, show: false }
      await nextTick()
      expect(root.textContent).toBe('')
      await gc()
      const released = child!.deref() === undefined
      const before = calls
      source.value++
      await nextTick()
      return { released, fired: calls > before }
    } finally {
      app.unmount()
      scope.stop()
    }
  }

  describe.each([
    ['vdom', false],
    ['vapor', true],
  ] as const)('%s', (_, vapor) => {
    const flushes = ['pre', 'post', 'sync'] as const

    test.each(flushes)(
      'releases the removed owner of a watch in a longer-lived scope (flush: %s)',
      async flush => {
        expect(
          await removedOwner(vapor, (source, cb) => {
            watch(source, cb, { flush })
          }),
        ).toEqual({ released: true, fired: true })
      },
    )

    test.each(flushes)(
      'releases the removed owner of a watchEffect in a longer-lived scope (flush: %s)',
      async flush => {
        expect(
          await removedOwner(vapor, (source, cb) => {
            watchEffect(
              () => {
                void source.value
                cb()
              },
              { flush },
            )
          }),
        ).toEqual({ released: true, fired: true })
      },
    )

    // guard: passes before and after the fix
    test('releases the removed owner of a watch in its own scope', async () => {
      expect(
        await removedOwner(vapor, (source, cb) => void watch(source, cb), true),
      ).toEqual({ released: true, fired: false })
    })

    test('releases the owner when a watcher created in a stopped scope still has a handle', async () => {
      let stop!: () => void
      const result = await removedOwner(vapor, (source, cb) => {
        const scope = effectScope()
        scope.run(() => {
          scope.stop()
          stop = watch(source, cb)
        })
      })
      stop()
      expect(result).toEqual({ released: true, fired: false })
    })

    test('releases the owner when sync cleanup throws in a stopped scope', async () => {
      let register!: OnCleanup
      const result = await removedOwner(vapor, () => {
        const scope = effectScope()
        scope.run(() => {
          scope.stop()
          expect(() =>
            watchSyncEffect(onCleanup => {
              register = onCleanup
              onCleanup(() => {
                throw new Error('cleanup')
              })
            }),
          ).toThrow('cleanup')
        })
      })

      expect(
        'Unhandled error during execution of watcher cleanup function',
      ).toHaveBeenWarned()
      expect(register).toBeTypeOf('function')
      expect(result.released).toBe(true)
    })

    // guard: passes before the fix, which must not make the owner hold on to
    // the watchers it is released from
    test.each(['scope', 'handle'] as const)(
      'releases a watcher stopped by its %s while the owner stays mounted',
      async by => {
        let captured: { deref(): unknown }
        let stop: (() => void) | undefined
        const source = ref(0)
        const longLived = effectScope(true)
        const data = shallowRef({
          setup: () => {
            const scope = by === 'scope' ? effectScope(true) : longLived
            scope.run(() => {
              const value = {}
              // @ts-expect-error ES2021 API
              captured = new WeakRef(value)
              const handle = watch(source, () => void value)
              stop = by === 'scope' ? () => scope.stop() : handle
            })
          },
        })
        const App = compile(
          `<script setup${vapor ? ' vapor' : ''}>
            _data.value.setup()
          </script>
          <template><p>app</p></template>`,
          data,
          {},
          { vapor },
        )
        const root = document.createElement('div')
        const app = (vapor ? createVaporApp : createApp)(App)
        app.mount(root)
        try {
          await nextTick()
          stop!()
          stop = undefined
          await gc()
          expect(captured!.deref()).toBeUndefined()
          expect(root.textContent).toBe('app')
        } finally {
          app.unmount()
          longLived.stop()
        }
      },
    )
  })

  test('releases an owner that unmounted before its async setup resumed', async () => {
    let child: { deref(): unknown }
    let resolve!: () => void
    let calls = 0
    const source = ref(0)
    const scope = effectScope(true)
    const data = shallowRef({
      show: true,
      capture: () => {
        // @ts-expect-error ES2021 API
        child = new WeakRef(currentInstance!)
      },
      wait: () => new Promise<void>(r => (resolve = r)),
      create: () => scope.run(() => watch(source, () => calls++)),
    })
    const components = {
      Child: compile(
        `<script setup>
          _data.value.capture()
          await _data.value.wait()
          _data.value.create()
        </script>
        <template><p>child</p></template>`,
        data,
        {},
        { vapor: false },
      ),
    }
    const App = compile(
      `<script setup>
        const data = _data; const components = _components
      </script>
      <template>
        <Suspense>
          <components.Child v-if="data.show" />
        </Suspense>
      </template>`,
      data,
      components,
      { vapor: false },
    )
    const root = document.createElement('div')
    const app = createApp(App)
    app.mount(root)
    try {
      await nextTick()
      data.value = { ...data.value, show: false }
      await nextTick()
      resolve()
      await new Promise(r => setTimeout(r))
      await gc()
      const released = child!.deref() === undefined
      source.value++
      await nextTick()
      expect({ released, calls }).toEqual({ released: true, calls: 1 })
    } finally {
      app.unmount()
      scope.stop()
    }
  })
})

describe.skipIf(!global.gc)('slot gc', () => {
  const gc = () => {
    return new Promise<void>(resolve => {
      setTimeout(() => {
        global.gc!()
        resolve()
      })
    })
  }

  test('releases the scope id cell of a forwarded scoped slot', async () => {
    let cell: { deref(): unknown }
    const data = shallowRef({
      show: true,
      capture: () => {
        // @ts-expect-error ES2021 API
        cell = new WeakRef(currentRenderContext.slotScopeIds!)
        return ''
      },
    })
    const App = compileScoped(
      {
        B: `<slot />`,
        A: `<components.B><slot /></components.B>`,
        App: `
          <components.A v-if="data.show">
            <span>{{ data.capture() }}</span>
          </components.A>
        `,
      },
      data,
    )
    const root = document.createElement('div')
    const app = createVaporApp(App)
    app.mount(root)
    try {
      const content = slottedContent(root)
      data.value = { ...data.value, show: false }
      await nextTick()
      await gc()
      expect({
        content: content.deref() === undefined,
        cell: cell!.deref() === undefined,
      }).toEqual({ content: true, cell: true })
    } finally {
      app.unmount()
    }
  })

  test('releases the scope id cell of a component in a forwarded scoped slot', async () => {
    let cell: { deref(): unknown }
    const data = shallowRef({
      show: false,
      capture: () => {
        // @ts-expect-error ES2021 API
        cell = new WeakRef(currentRenderContext.slotScopeIds!)
        return ''
      },
    })
    const A = compileScoped(
      {
        B: `<slot />`,
        A: `<components.B><slot /></components.B>`,
      },
      data,
    )
    const Leaf = compile(`<template><i /></template>`, data)
    // unscoped: the cell alone makes up the ids of the component's root
    const App = compile(
      `<template>
        <components.A>
          <span v-if="data.show">
            {{ data.capture() }}<components.Leaf />
          </span>
        </components.A>
      </template>`,
      data,
      { A, Leaf },
    )
    const root = document.createElement('div')
    const app = createVaporApp(App)
    app.mount(root)
    data.value = { ...data.value, show: true }
    await nextTick()
    expect(cell!.deref()).toEqual(['data-v-b-s', 'data-v-a-s'])
    app.unmount()
    await gc()
    expect(cell!.deref()).toBe(undefined)
  })

  test('releases cached $slots wrappers for replaced dynamic slot names', async () => {
    const refs: { deref(): unknown }[] = []
    const makeItems = (i: number) => {
      const payload = { id: i }
      // @ts-expect-error ES2021 API
      refs.push(new WeakRef(payload))
      return [{ name: `slot-${i}`, payload }]
    }
    const data = shallowRef({ active: 'slot-0', items: makeItems(0) })
    const Child = compile(
      `<template><slot :name="data.active" /></template>`,
      data,
    )
    const Wrapper = compile(
      `<template>
        <components.Child>
          <template v-for="(_, name) in $slots" #[name]="props">
            <slot :name="name" v-bind="props" />
          </template>
        </components.Child>
      </template>`,
      data,
      { Child },
    )
    const App = compile(
      `<template>
        <components.Wrapper>
          <template v-for="item in data.items" #[item.name]>
            <span>{{ item.payload.id }}</span>
          </template>
        </components.Wrapper>
      </template>`,
      data,
      { Wrapper },
    )
    const root = document.createElement('div')
    const app = createVaporApp(App)
    app.mount(root)
    try {
      for (let i = 1; i <= 80; i++) {
        data.value = { active: `slot-${i}`, items: makeItems(i) }
        await nextTick()
      }
      expect(root.textContent).toBe('80')
      await gc()
      const retainedOld = refs.slice(0, -1).filter(r => r.deref() !== undefined)
      expect(retainedOld.length).toBe(0)
    } finally {
      app.unmount()
    }
  })
})

describe.skipIf(!global.gc)('vdom interop gc', () => {
  const gc = () => {
    return new Promise<void>(resolve => {
      setTimeout(() => {
        global.gc!()
        resolve()
      })
    })
  }

  test('releases vapor parents of a vdom Teleport after unmount', async () => {
    const parents: { deref(): unknown }[] = []
    const data = shallowRef({
      capture: () => {
        // @ts-expect-error ES2021 API
        parents.push(new WeakRef(currentInstance!))
      },
    })
    const App = compile(
      `<script vapor>
        const data = _data
        const components = _components
        data.value.capture()
      </script>
      <template>
        <components.Teleport to="body" disabled><p>x</p></components.Teleport>
      </template>`,
      data,
      { Teleport },
    )
    for (let i = 0; i < 2; i++) {
      const root = document.createElement('div')
      const app = createVaporApp(App).use(vaporInteropPlugin)
      app.mount(root)
      expect(root.textContent).toBe('x')
      app.unmount()
    }
    await gc()
    expect(parents.map(parent => parent.deref() === undefined)).toEqual([
      true,
      true,
    ])
  })

  test('releases the initial vnode of a mounted vapor child with vnode hooks', async () => {
    let initial: { deref(): unknown }
    const data = shallowRef({
      n: 0,
      capture: (vnode: object) => {
        // @ts-expect-error ES2021 API
        initial = new WeakRef(vnode)
      },
    })
    const components = {
      Child: compile(
        `<script setup>
          const props = defineProps({ n: Number })
        </script><template><p>{{ props.n }}</p></template>`,
        data,
      ),
    }
    const App = compile(
      `<script setup>const data = _data; const components = _components;</script>
      <template>
        <components.Child :n="data.n" @vue:before-mount="data.capture" />
      </template>`,
      data,
      components,
      { vapor: false },
    )
    const root = document.createElement('div')
    const app = createApp(App).use(vaporInteropPlugin)
    app.mount(root)
    try {
      for (const n of [1, 2]) {
        data.value = { ...data.value, n }
        await nextTick()
      }
      expect(root.textContent).toBe('2')
      await gc()
      expect(initial!.deref() === undefined).toBe(true)
    } finally {
      app.unmount()
    }
  })

  test('releases the raw children of a retained vapor default slot', async () => {
    let saved: any
    const data = shallowRef({
      save: (slot: any) => (saved = slot),
    })
    const Child = compile(
      `<script setup>
        import { useSlots } from 'vue'
        _data.value.save(useSlots().default)
      </script><template><slot /></template>`,
      data,
    )
    // array children only come from render functions
    const children = shallowRef([h('i', 'first')])
    // @ts-expect-error ES2021 API
    const rawChildren = new WeakRef(children.value)
    const root = document.createElement('div')
    const app = createApp({
      render: () => h(Child, null, children.value),
    }).use(vaporInteropPlugin)
    app.mount(root)
    expect(root.textContent).toBe('first')
    children.value = [h('i', 'second')]
    await nextTick()
    expect(root.textContent).toBe('second')
    app.unmount()
    await gc()
    expect(saved()[0].children).toBe('first')
    expect(rawChildren.deref() === undefined).toBe(true)
  })

  test('releases a VDOM fallback when Vapor slot content takes over', async () => {
    const data = ref({ show: false, label: 'fallback' })
    const Child = compile(
      `<script setup>const data = _data</script>
       <template><div><slot><i>{{ data.label }}</i></slot></div></template>`,
      data,
      {},
      { vapor: false },
    )
    const App = compile(
      `<template>
        <components.Child><b v-if="data.show">content</b></components.Child>
      </template>`,
      data,
      { Child },
    )
    const root = document.createElement('div')
    const app = createVaporApp(App).use(vaporInteropPlugin)
    app.mount(root)
    try {
      expect(root.textContent).toBe('fallback')
      // @ts-expect-error ES2021 API
      const fallback = new WeakRef(root.firstElementChild!.firstElementChild!)
      data.value.show = true
      await nextTick()
      expect(root.textContent).toBe('content')
      await gc()
      expect(fallback.deref()).toBeUndefined()
    } finally {
      app.unmount()
    }
  })

  // #16691
  test('releases a Vapor component removed by v-if from a Vapor slot', async () => {
    const instances: { deref(): unknown }[] = []
    const elements: { deref(): unknown }[] = []
    const data = ref({
      open: true,
      capture: () => {
        // @ts-expect-error ES2021 API
        instances.push(new WeakRef(currentInstance!))
      },
    })
    const Box = compile(
      `<script setup vapor>
        defineSlots()
        _data.value.capture()
      </script>
      <template><section><slot /></section></template>`,
      data,
    )
    const App = compile(
      `<script setup>
        const data = _data
        const { Box } = _components
      </script>
      <template>
        <Box><Box v-if="data.open" role="option" /></Box>
      </template>`,
      data,
      { Box },
      { vapor: false },
    )
    const root = document.createElement('div')
    const app = createApp(App).use(vaporInteropPlugin)
    app.mount(root)
    try {
      const outerSection = root.firstElementChild!
      for (let i = 0; i < 3; i++) {
        // @ts-expect-error ES2021 API
        elements.push(new WeakRef(outerSection.firstElementChild!))
        data.value.open = false
        await nextTick()
        expect(outerSection.firstElementChild).toBeNull()
        if (i < 2) {
          data.value.open = true
          await nextTick()
          expect(outerSection.firstElementChild).not.toBeNull()
        }
      }
      await gc()
      // instances[0] is the still-mounted outer Box; the rest are removed inner Boxes
      expect(instances.slice(1).map(r => r.deref() === undefined)).toEqual([
        true,
        true,
        true,
      ])
      expect(elements.map(r => r.deref() === undefined)).toEqual([
        true,
        true,
        true,
      ])
    } finally {
      app.unmount()
    }
  })

  test('releases keyed slot-root layouts that left a vdom in-out Transition', async () => {
    const left: { deref(): unknown }[] = []
    const data = ref({
      id: 0,
      onLeave: (el: Element, done: () => void) => {
        // @ts-expect-error ES2021 API
        left.push(new WeakRef(el))
        done()
      },
    })
    const Layout = compile(
      `<template>
        <slot />
      </template>`,
      data,
    )
    const App = compile(
      `<script setup>
        const data = _data
        const { Layout } = _components
      </script>
      <template>
        <Transition mode="in-out" :css="false" @leave="data.onLeave">
          <Layout :key="data.id">
            <div>{{ data.id }}</div>
          </Layout>
        </Transition>
      </template>`,
      data,
      { Layout },
      { vapor: false },
    )
    const root = document.createElement('div')
    const app = createApp(App).use(vaporInteropPlugin)
    app.mount(root)
    try {
      for (let id = 1; id <= 10; id++) {
        data.value.id = id
        await nextTick()
        expect(root.textContent).toBe(String(id))
      }
      expect(left).toHaveLength(10)
      await gc()
      await gc()
      expect(left.filter(el => el.deref())).toHaveLength(0)
    } finally {
      app.unmount()
    }
  })

  test('releases a dynamic vnode when its component switches to null', async () => {
    const view = shallowRef<ReturnType<typeof h> | null>(h('p', 'child'))
    // @ts-expect-error ES2021 API
    const previous = new WeakRef(view.value!)
    const App = compile(`<template><component :is="data" /></template>`, view)
    const root = document.createElement('div')
    const app = createVaporApp(App).use(vaporInteropPlugin)
    app.mount(root)
    try {
      expect(root.textContent).toBe('child')
      view.value = null
      await nextTick()
      expect(root.firstElementChild).toBeNull()
      await gc()
      expect(previous.deref()).toBeUndefined()
    } finally {
      app.unmount()
    }
  })
})

describe.skipIf(!global.gc)('function ref gc', () => {
  const gc = () => {
    return new Promise<void>(resolve => {
      setTimeout(() => {
        global.gc!()
        resolve()
      })
    })
  }

  async function expectReleased(source: string): Promise<void> {
    let owned: { deref(): unknown }
    const data = shallowRef({
      show: true,
      id: 1,
      track: (value: object) => {
        // @ts-expect-error ES2021 API
        owned = new WeakRef(value)
      },
    })
    const List = compile(`<template><slot :id="data.id" /></template>`, data)
    const Board = compile(source, data, { List })
    const App = compile(
      `<template><components.Board v-if="data.show" /></template>`,
      data,
      { Board },
    )
    const root = document.createElement('div')
    const app = createVaporApp(App)
    app.mount(root)
    try {
      expect(root.firstElementChild).not.toBeNull()
      data.value = { ...data.value, show: false }
      await nextTick()
      expect(root.firstElementChild).toBeNull()
      await gc()
      expect(owned!.deref()).toBeUndefined()
    } finally {
      app.unmount()
    }
  }

  // #16590
  test('releases a removed component whose function ref reads a slot prop', async () => {
    await expectReleased(
      `<script setup vapor>
        const List = _components.List
        const owned = {}
        _data.value.track(owned)
        const setRef = () => owned
      </script>
      <template>
        <List v-slot="{ id }">
          <span v-if="id" :ref="el => setRef(id, el)" />
        </List>
      </template>`,
    )
  })

  test('releases a removed component whose function ref reads a computed', async () => {
    await expectReleased(
      `<script setup vapor>
        import { computed } from 'vue'
        const owned = {}
        _data.value.track(owned)
        const id = computed(() => owned && _data.value.id)
        const setRef = () => {}
      </script>
      <template>
        <span v-if="id" :ref="el => setRef(id, el)" />
      </template>`,
    )
  })

  test('releases a removed child of a vdom parent whose function ref reads a computed', async () => {
    let owned: { deref(): unknown }
    const data = shallowRef({
      show: true,
      id: 1,
      track: (value: object) => {
        // @ts-expect-error ES2021 API
        owned = new WeakRef(value)
      },
    })
    const Child = compile(
      `<script setup vapor>
        import { computed } from 'vue'
        const owned = {}
        _data.value.track(owned)
        const id = computed(() => owned && _data.value.id)
        const setRef = () => {}
      </script>
      <template>
        <span :ref="el => setRef(id, el)" />
      </template>`,
      data,
    )
    const App = compile(
      `<script setup>
        const data = _data
        const { Child } = _components
      </script>
      <template>
        <Child v-if="data.show" />
      </template>`,
      data,
      { Child },
      { vapor: false },
    )
    const root = document.createElement('div')
    const app = createApp(App).use(vaporInteropPlugin)
    app.mount(root)
    try {
      expect(root.firstElementChild).not.toBeNull()
      data.value = { ...data.value, show: false }
      await nextTick()
      expect(root.firstElementChild).toBeNull()
      await gc()
      expect(owned!.deref()).toBeUndefined()
    } finally {
      app.unmount()
    }
  })

  test.each([
    [
      'by a vapor parent',
      `<script setup vapor>
        const { Child } = _components
        const data = _data
      </script>
      <template>
        <section><Child v-if="data.show" :id="data.id" /></section>
      </template>`,
    ],
    [
      'from a vapor slot',
      `<script setup>
        const { Child, Box } = _components
        const data = _data
      </script>
      <template>
        <Box><Child v-if="data.show" :id="data.id" /></Box>
      </template>`,
    ],
  ])(
    'releases a vdom component removed %s whose function ref reads a computed',
    async (_, source) => {
      let owned: { deref(): unknown }
      const data = shallowRef({
        show: true,
        id: 1,
        track: (value: object) => {
          // @ts-expect-error ES2021 API
          owned = new WeakRef(value)
        },
      })
      const Child = compile(
        `<script setup>
          import { computed } from 'vue'
          const props = defineProps(['id'])
          const owned = {}
          _data.value.track(owned)
          const id = computed(() => owned && props.id)
          const setRef = () => {}
        </script>
        <template><p :ref="el => setRef(id, el)" /></template>`,
        data,
        {},
        { vapor: false },
      )
      const Box = compile(
        `<template><section><slot /></section></template>`,
        data,
      )
      const vapor = source.includes('setup vapor')
      const App = compile(source, data, { Child, Box }, { vapor })
      const root = document.createElement('div')
      const app = (vapor ? createVaporApp : createApp)(App)
      app.use(vaporInteropPlugin).mount(root)
      try {
        expect(root.querySelector('p')).not.toBeNull()
        data.value = { ...data.value, show: false }
        await nextTick()
        expect(root.querySelector('p')).toBeNull()
        await gc()
        expect(owned!.deref()).toBeUndefined()
      } finally {
        app.unmount()
      }
    },
  )
})

function slottedContent(root: Element) {
  const span = root.firstElementChild!
  expect([
    span.hasAttribute('data-v-b-s'),
    span.hasAttribute('data-v-a-s'),
  ]).toEqual([true, true])
  // @ts-expect-error ES2021 API
  return new WeakRef(span) as { deref(): unknown }
}
