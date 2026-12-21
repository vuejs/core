describe('TransitionGroup in isolation', () => {
  // Load a fresh runtime so an earlier Transition or dynamic group cannot
  // enable features the group under test did not register.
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

  test.each([
    '<li v-for="i in data.items" :key="i">{{ i }}</li>',
    '<li v-if="data.items.length" key="row">{{ data.items[0] }}</li>',
  ])('enters slot content once when replacing a fallback: %s', async row => {
    const { compile, createVaporApp, nextTick, ref } = await load()
    const events: string[] = []
    const data = ref({
      items: [1],
      before: (el: Element) => events.push(`before:${el.textContent}`),
      enter: (el: Element) => events.push(`enter:${el.textContent}`),
      leave: (el: Element) => events.push(`leave:${el.textContent}`),
    })
    const List = compile(
      `<template>
        <section>
          <TransitionGroup
            tag="ul"
            :css="false"
            @before-enter="data.before"
            @enter="data.enter"
            @leave="data.leave"
          >
            <slot><li key="empty">empty</li></slot>
          </TransitionGroup>
        </section>
      </template>`,
      data,
    )
    const App = compile(
      `<template><components.List>${row}</components.List></template>`,
      data,
      { List },
    )
    const root = document.createElement('div')
    const app = createVaporApp(App)
    app.mount(root)
    try {
      const list = root.querySelector('ul')!
      expect(list.textContent).toBe('1')
      data.value.items = []
      await nextTick()
      expect(list.textContent).toBe('empty')

      events.length = 0
      const insert = vi.spyOn(list, 'insertBefore')
      data.value.items = [2]
      await nextTick()
      expect(list.textContent).toBe('2')
      expect(events).toEqual(['leave:empty', 'before:2', 'enter:2'])
      expect(
        insert.mock.calls.filter(([node]) => node === list.firstElementChild),
      ).toHaveLength(1)
    } finally {
      app.unmount()
    }
  })

  test('a group in a Transition slot fallback reacts to a fallthrough tag after hydration', async () => {
    const { nextTick, ref } = await load()
    const { testHydration } = await import('../hydration/_helpers')
    const data = ref({ tag: 'ul' })
    const { container, app } = await testHydration(
      `<template><components.List :tag="data.tag" /></template>`,
      {
        List: `<template>
          <Transition :css="false">
            <slot>
              <TransitionGroup tag="ul" :css="false">
                <li key="a">row</li>
              </TransitionGroup>
            </slot>
          </Transition>
        </template>`,
      },
      data,
    )
    try {
      expect(container.querySelector('ul li')!.textContent).toBe('row')
      data.value.tag = 'ol'
      await nextTick()
      expect(container.querySelector('ul')).toBeNull()
      expect(container.querySelector('ol li')!.textContent).toBe('row')
    } finally {
      app.unmount()
      container.remove()
    }
  })

  test('dynamic tag switch preserves fallthrough attrs, scope id, v-show, events, and directives', async () => {
    const { compile, createVaporApp, nextTick, ref } = await load()
    const clicks: string[] = []
    const dirLog: string[] = []
    const data = ref<any>({
      tag: 'ul',
      show: false,
      items: ['a', 'b'],
      onClick: (e: Event) =>
        clicks.push((e.currentTarget as Element).tagName.toLowerCase()),
      vDir: (el: Element) => {
        const tag = el.tagName.toLowerCase()
        dirLog.push(`m:${tag}`)
        return () => dirLog.push(`u:${tag}`)
      },
    })
    const App = compile(
      `<script setup vapor>
        const data = _data
        const vDir = data.value.vDir
      </script>
      <template>
        <TransitionGroup
          :tag="data.tag"
          class="list"
          v-show="data.show"
          v-dir
          :css="false"
          @click="data.onClick"
        >
          <li v-for="i in data.items" :key="i">{{ i }}</li>
        </TransitionGroup>
      </template>
      <style scoped>.list { color: red }</style>`,
      data,
      {},
      { id: 'tg' },
    )
    App.__scopeId = 'data-v-tg'
    const root = document.createElement('div')
    const app = createVaporApp(App)
    app.mount(root)
    try {
      const ul = root.firstElementChild as HTMLElement
      expect(ul.tagName).toBe('UL')
      expect(ul.className).toBe('list')
      expect(ul.hasAttribute('data-v-tg')).toBe(true)
      expect(ul.style.display).toBe('none')
      ul.click()
      expect(clicks).toEqual(['ul'])
      expect(dirLog).toEqual(['m:ul'])

      data.value.tag = 'ol'
      await nextTick()
      const ol = root.firstElementChild as HTMLElement
      expect(ol.tagName).toBe('OL')
      expect(ol.className).toBe('list')
      expect(ol.hasAttribute('data-v-tg')).toBe(true)
      expect(ol.style.display).toBe('none')
      ol.click()
      expect(clicks).toEqual(['ul', 'ol'])
      expect(dirLog).toEqual(['m:ul', 'u:ul', 'm:ol'])

      data.value.show = true
      data.value.tag = 'section'
      await nextTick()
      const section = root.firstElementChild as HTMLElement
      expect(section.tagName).toBe('SECTION')
      expect(section.className).toBe('list')
      expect(section.hasAttribute('data-v-tg')).toBe(true)
      expect(section.style.display).toBe('')
      section.click()
      expect(clicks).toEqual(['ul', 'ol', 'section'])
      expect(dirLog).toEqual(['m:ul', 'u:ul', 'm:ol', 'u:ol', 'm:section'])
    } finally {
      app.unmount()
    }
  })

  test('vdom parent keeps anchor synced when a TransitionGroup root switches tag', async () => {
    const { compile, createApp, nextTick, ref, vaporInteropPlugin } =
      await load()
    const data = ref({
      ids: [1],
      tag: 'ul',
      rows: ['a', 'b'],
    })
    const List = compile(
      `<script setup vapor>
        defineProps(['id'])
        const data = _data
      </script>
      <template>
        <TransitionGroup :tag="data.tag" :css="false">
          <li v-for="row in data.rows" :key="row">{{ id }}:{{ row }}</li>
        </TransitionGroup>
      </template>`,
      data,
    )
    const App = compile(
      `<script setup>
        const data = _data
        const components = _components
      </script>
      <template>
        <components.List v-for="id in data.ids" :key="id" :id="id" />
      </template>`,
      data,
      { List },
      { vapor: false },
    )
    const root = document.createElement('div')
    const app = createApp(App)
    app.use(vaporInteropPlugin).mount(root)
    try {
      expect(root.innerHTML).toBe('<ul><li>1:a</li><li>1:b</li><!--for--></ul>')

      data.value.tag = 'ol'
      await nextTick()
      expect(root.innerHTML).toBe(
        '<ol><li>1:a</li><li>1:b</li><!--for--></ol><!--transition-group-->',
      )

      data.value.ids.unshift(0)
      await nextTick()
      expect(root.innerHTML).toBe(
        '<ol><li>0:a</li><li>0:b</li><!--for--></ol><ol><li>1:a</li><li>1:b</li><!--for--></ol><!--transition-group-->',
      )
    } finally {
      app.unmount()
    }
  })
})
