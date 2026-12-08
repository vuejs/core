describe('TransitionGroup without any Transition', () => {
  // What a group registered is module state: each test loads a fresh runtime,
  // with no vdom Transition in the bundle and no VaporTransition set up, so a
  // group is the only one to turn the transition runtime on.
  const load = async () => {
    vi.resetModules()
    vi.doMock('@vue/runtime-dom', async importOriginal => {
      const runtimeDom =
        await importOriginal<typeof import('@vue/runtime-dom')>()
      return new Proxy(runtimeDom, {
        get: (target, key, receiver) =>
          key === 'isTransitionEnabled'
            ? false
            : Reflect.get(target, key, receiver),
      })
    })
    return {
      ...(await import('@vue/runtime-dom')),
      ...(await import('../../src')),
      ...(await import('../_utils')),
    }
  }
  afterAll(() => {
    vi.doUnmock('@vue/runtime-dom')
    vi.resetModules()
  })

  test('a branch rendered later takes the hooks of the group', async () => {
    const { compile, createVaporApp, nextTick, ref } = await load()
    const entered: string[] = []
    const data = ref<any>({
      first: true,
      items: ['a'],
      onEnter: (el: Element) => entered.push(el.textContent!),
    })
    const Leaf = compile(
      `<template>
        <b v-if="data.first">first</b>
        <i v-else>second</i>
      </template>`,
      data,
    )
    const App = compile(
      `<template>
        <TransitionGroup tag="div" :css="false" @before-enter="data.onEnter">
          <components.Leaf key="leaf" />
          <u v-for="item in data.items" :key="item">{{ item }}</u>
        </TransitionGroup>
      </template>`,
      data,
      { Leaf },
    )
    const root = document.createElement('div')
    const app = createVaporApp(App)
    app.mount(root)
    expect(root.textContent).toBe('firsta')

    data.value.first = false
    data.value.items.push('b')
    await nextTick()
    expect(root.textContent).toBe('secondab')
    expect(entered.sort()).toEqual(['b', 'second'])
    app.unmount()
  })

  describe('a vdom row re-applies its hooks on the roots of a vapor component', () => {
    const relayThroughVdomRow = async (groupFirst: boolean) => {
      const { compile, createVaporApp, nextTick, ref, vaporInteropPlugin } =
        await load()
      const entered: string[] = []
      const data = ref<any>({
        first: true,
        appear: false,
        onEnter: (el: Element) => entered.push(el.textContent!),
      })
      const Leaf = compile(
        `<template>
          <b v-if="data.first">first</b>
          <i v-else>second</i>
        </template>`,
        data,
      )
      const Row = compile(
        `<script setup>
          const components = _components
        </script>
        <template>
          <components.Leaf />
        </template>`,
        data,
        { Leaf },
        { vapor: false },
      )
      const App = compile(
        `<template>
          <TransitionGroup
            tag="div"
            :css="false"
            :appear="data.appear"
            @before-enter="data.onEnter"
          >
            <components.Row key="row" />
          </TransitionGroup>
        </template>`,
        data,
        { Row },
      )
      const first =
        groupFirst &&
        createVaporApp(
          compile(
            `<template>
              <TransitionGroup tag="div" :css="false">
                <u key="row">row</u>
              </TransitionGroup>
            </template>`,
            data,
          ),
        )
      if (first) first.mount(document.createElement('div'))

      const errors: unknown[] = []
      const root = document.createElement('div')
      const app = createVaporApp(App)
      app.config.errorHandler = e => errors.push(e)
      app.use(vaporInteropPlugin).mount(root)
      expect(root.textContent).toBe('first')

      // the group re-resolves its rows' hooks, which the vdom row relays
      data.value.appear = true
      await nextTick()
      data.value.first = false
      await nextTick()
      expect(errors).toEqual([])
      expect(root.textContent).toBe('second')
      expect(entered).toEqual(['second'])
      app.unmount()
      if (first) first.unmount()
    }

    test('with the interop plugin installed before the first group', () =>
      relayThroughVdomRow(false))

    test('with the interop plugin installed after a group registered', () =>
      relayThroughVdomRow(true))
  })
})
