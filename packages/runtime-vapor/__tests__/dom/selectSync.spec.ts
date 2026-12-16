describe('select sync on-demand registration', () => {
  // Load a fresh runtime per case so an earlier select cannot pre-register
  // dynamic select or effect hooks for the case under test.
  const load = async () => {
    vi.resetModules()
    return {
      ...(await import('@vue/runtime-dom')),
      ...(await import('../../src')),
      ...(await import('../_utils')),
    }
  }

  afterAll(() => {
    vi.resetModules()
  })

  test('syncs a v-bind select on cold start and clears bound state when value is removed', async () => {
    const { compile, createVaporApp, nextTick, ref } = await load()
    const data = ref({
      attrs: { value: 'b' } as Record<string, any>,
      options: [] as string[],
    })
    const App = compile(
      `<template><div><select v-bind="data.attrs"><option v-for="o in data.options" :value="o">{{ o }}</option></select></div></template>`,
      data,
    )
    const root = document.createElement('div')
    const app = createVaporApp(App)
    app.mount(root)
    try {
      const select = root.querySelector('select')!
      expect(select.value).toBe('')
      data.value.options = ['a', 'b']
      await nextTick()
      expect(select.value).toBe('b')

      data.value.attrs = {}
      await nextTick()
      select.value = 'a'
      data.value.options = ['a', 'b', 'c']
      await nextTick()
      expect(select.value).toBe('a')
    } finally {
      app.unmount()
    }
  })

  test('syncs fallthrough value on a root select without own value binding on cold start', async () => {
    const { compile, createVaporApp, nextTick, ref } = await load()
    const data = ref({ value: 'b', options: [] as string[] })
    const MySelect = compile(
      `<script setup>defineProps(['options'])</script>
       <template><select><option v-for="o in options" :value="o">{{ o }}</option></select></template>`,
      data,
    )
    const App = compile(
      `<template><components.MySelect :value="data.value" :options="data.options" /></template>`,
      data,
      { MySelect },
    )
    const root = document.createElement('div')
    const app = createVaporApp(App)
    app.mount(root)
    try {
      const select = root.querySelector('select')!
      expect(select.value).toBe('')
      data.value.options = ['a', 'b']
      await nextTick()
      expect(select.value).toBe('b')
    } finally {
      app.unmount()
    }
  })

  test('syncs fallthrough value overriding a root select own :value binding on cold start', async () => {
    const { compile, createVaporApp, nextTick, ref } = await load()
    const data = ref({ own: 'a', value: 'b', options: [] as string[] })
    const MySelect = compile(
      `<template><select :value="data.own"><option v-for="o in data.options" :value="o">{{ o }}</option></select></template>`,
      data,
    )
    const App = compile(
      `<template><components.MySelect :value="data.value" /></template>`,
      data,
      { MySelect },
    )
    const root = document.createElement('div')
    const app = createVaporApp(App)
    app.mount(root)
    try {
      const select = root.querySelector('select')!
      expect(select.value).toBe('')
      data.value.options = ['a', 'b']
      await nextTick()
      expect(select.value).toBe('b')
    } finally {
      app.unmount()
    }
  })

  test.each(['select', 'SELECT'])('syncs dynamic %s', async tag => {
    const { compile, createVaporApp, nextTick, ref } = await load()
    const data = ref({
      tag,
      value: 'b',
      options: [] as string[],
    })
    const App = compile(
      `<template><div><component :is="data.tag" :value="data.value"><option v-for="o in data.options" :value="o">{{ o }}</option></component></div></template>`,
      data,
    )
    const root = document.createElement('div')
    const app = createVaporApp(App)
    app.mount(root)
    try {
      const select = root.querySelector('select')!
      expect(select.value).toBe('')
      data.value.options = ['a', 'b']
      await nextTick()
      expect(select.value).toBe('b')
    } finally {
      app.unmount()
    }
  })

  test.each([false, true])(
    'keeps a fallthrough value when a static select becomes disabled (previous select: %s)',
    async warm => {
      const { compile, createVaporApp, nextTick, ref, renderParity } =
        await load()
      if (warm) {
        const first = createVaporApp(
          compile('<template><select v-bind="data" /></template>', ref({})),
        )
        first.mount(document.createElement('div'))
        first.unmount()
      }
      await renderParity(
        {
          Child: `<script setup>defineProps(['busy'])</script>
            <template><select :disabled="busy"><option>a</option><option>b</option></select></template>`,
          App: `<template><components.Child :value="data.value" :busy="data.busy" @change="data.busy = true" /></template>`,
        },
        () => ref({ value: 'b', busy: false }),
        async (_, root) => {
          const select = root.querySelector('select')!
          expect(select.value).toBe('b')
          select.value = 'a'
          select.dispatchEvent(new Event('change', { bubbles: true }))
          await nextTick()
          expect(select.disabled).toBe(true)
          expect(select.value).toBe('b')
        },
      )
    },
  )

  test('syncs fallthrough value on a Transition slot fallback select on cold start', async () => {
    const { compile, createVaporApp, nextTick, ref } = await load()
    const data = ref({ saved: 'b', options: [] as string[] })
    const Picker = compile(
      `<script setup>defineProps(['options'])</script>
       <template>
         <Transition>
           <slot>
             <select name="choice">
               <option v-for="o in options" :value="o">{{ o }}</option>
             </select>
           </slot>
         </Transition>
       </template>`,
      data,
    )
    const App = compile(
      `<template><form><components.Picker :value="data.saved" :options="data.options" /></form></template>`,
      data,
      { Picker },
    )
    const root = document.createElement('div')
    const app = createVaporApp(App)
    app.mount(root)
    try {
      const form = root.querySelector('form')!
      const select = root.querySelector('select')!
      expect(select.value).toBe('')

      data.value.options = ['a', 'b']
      await nextTick()
      expect(select.value).toBe('b')
      expect(new FormData(form).get('choice')).toBe('b')

      data.value.options = []
      await nextTick()
      data.value.options = ['c', 'b']
      await nextTick()
      expect(select.value).toBe('b')
      expect(new FormData(form).get('choice')).toBe('b')
    } finally {
      app.unmount()
    }
  })

  test('keeps own :value on a Transition slot fallback select when selectedIndex falls through', async () => {
    const { compile, createVaporApp, nextTick, ref } = await load()
    const data = ref({ value: 'b', index: 1 })
    const Picker = compile(
      `<template>
         <Transition>
           <slot>
             <select :value="data.value"><option>a</option><option>b</option></select>
           </slot>
         </Transition>
       </template>`,
      data,
    )
    const App = compile(
      `<template><components.Picker :selectedIndex="data.index" /></template>`,
      data,
      { Picker },
    )
    const root = document.createElement('div')
    const app = createVaporApp(App)
    app.mount(root)
    try {
      const select = root.querySelector('select')!
      expect(select.value).toBe('b')
      data.value.index = 0
      await nextTick()
      expect(select.value).toBe('b')
    } finally {
      app.unmount()
    }
  })
})
