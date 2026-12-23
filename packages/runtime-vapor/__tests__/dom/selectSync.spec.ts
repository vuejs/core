import { nextTick, ref } from '@vue/runtime-dom'
import { createVaporApp } from '../../src'
import { compile, renderParity } from '../_utils'

// A select re-applies its bound value whenever its options change. The
// options are observed on the element itself, so it does not matter which
// component or effect renders them.
describe('select value sync', () => {
  const mount = (App: any) => {
    const root = document.createElement('div')
    const app = createVaporApp(App)
    app.mount(root)
    return { root, app }
  }

  test('a fallthrough value on a root select follows its options', async () => {
    const data = ref({ value: 'b', options: [] as string[] })
    const MySelect = compile(
      `<script setup>defineProps(['options'])</script>
       <template>
         <select><option v-for="o in options" :value="o">{{ o }}</option></select>
       </template>`,
      data,
    )
    const App = compile(
      `<template>
        <components.MySelect :value="data.value" :options="data.options" />
      </template>`,
      data,
      { MySelect },
    )
    const { root, app } = mount(App)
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

  test('a fallthrough value wins over the own :value of a root select', async () => {
    const data = ref({ own: 'a', value: 'b', options: [] as string[] })
    const MySelect = compile(
      `<template>
        <select :value="data.own">
          <option v-for="o in data.options" :value="o">{{ o }}</option>
        </select>
      </template>`,
      data,
    )
    const App = compile(
      `<template><components.MySelect :value="data.value" /></template>`,
      data,
      { MySelect },
    )
    const { root, app } = mount(App)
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

  test.each(['select', 'SELECT'])(
    'a dynamic %s follows its options',
    async tag => {
      const data = ref({ tag, value: 'b', options: [] as string[] })
      const App = compile(
        `<template>
        <div>
          <component :is="data.tag" :value="data.value">
            <option v-for="o in data.options" :value="o">{{ o }}</option>
          </component>
        </div>
      </template>`,
        data,
      )
      const { root, app } = mount(App)
      try {
        const select = root.querySelector('select')!
        expect(select.value).toBe('')
        data.value.options = ['a', 'b']
        await nextTick()
        expect(select.value).toBe('b')
      } finally {
        app.unmount()
      }
    },
  )

  test('follows object option values replaced in place (parity)', async () => {
    const seen: Record<string, number[]> = { vdom: [], vapor: [] }
    await renderParity(
      {
        App: `<template>
          <select v-model="data.picked">
            <option v-for="(o, i) in data.options" :key="i" :value="o">{{ i }}</option>
          </select>
        </template>`,
      },
      () => ref({ picked: { id: 2 }, options: [{ id: 1 }, { id: 2 }] }),
      async (data, root, mode) => {
        const select = root.querySelector('select')!
        seen[mode].push(select.selectedIndex)
        // same keys, same text: only the raw values change
        data.value.options = [{ id: 2 }, { id: 3 }]
        await nextTick()
        seen[mode].push(select.selectedIndex)
      },
    )
    expect(seen.vdom).toEqual([1, 0])
    expect(seen.vapor).toEqual(seen.vdom)
  })

  test('an update that leaves the options alone does not read the model', async () => {
    const get = vi.fn(() => 'b')
    const data = ref({
      count: 0,
      options: ['a', 'b'],
      get model() {
        return get()
      },
    })
    const App = compile(
      `<template>
        <p>{{ data.count }}</p>
        <select v-model="data.model">
          <option v-for="o in data.options" :value="o">{{ o }}</option>
        </select>
      </template>`,
      data,
    )
    const { root, app } = mount(App)
    try {
      await nextTick()
      get.mockClear()
      data.value.count++
      await nextTick()
      expect(get).not.toHaveBeenCalled()

      data.value.options = ['b', 'c']
      await nextTick()
      expect(get).toHaveBeenCalledTimes(1)
      expect(root.querySelector('select')!.value).toBe('b')
    } finally {
      app.unmount()
    }
  })

  test('preserves user selection when only an option label changes', async () => {
    await renderParity(
      {
        App: `<template><select value="a">
          <option value="a">{{ data.label }}</option><option value="b">B</option>
        </select></template>`,
      },
      () => ref({ label: 'A' }),
      async (data, root) => {
        const select = root.querySelector('select')!
        select.value = 'b'
        data.value.label = 'AA'
        await nextTick()
        expect(select.value).toBe('b')
      },
    )
  })

  test('initializes the selection after a keyed row sets its option value', async () => {
    await renderParity(
      {
        App: `<template><div v-for="row in data.rows" :key="row.id">
          <select value="x"><option :value="row.id">A</option></select>
        </div></template>`,
      },
      () => ref({ rows: [{ id: 'x' }] }),
      (_, root) => {
        expect(root.querySelector('select')!.value).toBe('x')
      },
    )
  })

  // Chrome and Firefox don't fall back to a disabled option: nothing is
  // selected and `value` already reads '', while the placeholder still has to
  // be selected.
  test.each(['select', 'components.MySelect', `component :is="'select'"`])(
    'selects a disabled placeholder without other options: <%s>',
    async tag => {
      await renderParity(
        {
          App: `<template><div>
            <${tag} :value="data.value">
              <option value="" disabled>Choose</option>
              <option v-for="o in data.options" :value="o">{{ o }}</option>
            </${tag.split(' ')[0]}>
          </div></template>`,
          MySelect: `<template><select><slot /></select></template>`,
        },
        () => ref({ value: '', options: [] as string[] }),
        async (data, root) => {
          await nextTick()
          const select = root.querySelector('select')!
          expect(select.selectedIndex).toBe(0)
          data.value.options = ['a']
          await nextTick()
          expect(select.selectedIndex).toBe(0)
        },
      )
    },
  )

  test('returns to a disabled placeholder when nothing else is selected', async () => {
    const data = ref({ value: '', options: ['a'] })
    const App = compile(
      `<template>
        <select :value="data.value">
          <option value="" disabled>Choose</option>
          <option v-for="o in data.options" :value="o">{{ o }}</option>
        </select>
      </template>`,
      data,
    )
    const { root, app } = mount(App)
    try {
      const select = root.querySelector('select')!
      // the picked option leaves the list, the bound value stays ''
      select.value = 'a'
      data.value.options = []
      await nextTick()
      expect(select.selectedIndex).toBe(0)

      // no option matches, then the value is reset
      data.value.value = 'a'
      await nextTick()
      expect(select.selectedIndex).toBe(-1)
      data.value.value = ''
      await nextTick()
      expect(select.selectedIndex).toBe(0)
    } finally {
      app.unmount()
    }
  })

  test('keeps a multiple select cleared when its options change', async () => {
    await renderParity(
      {
        App: `<template>
          <select multiple :value="data.value">
            <option value="">All</option>
            <option v-for="o in data.options" :value="o">{{ o }}</option>
          </select>
        </template>`,
      },
      () => ref({ value: [] as string[], options: ['a'] }),
      async (data, root) => {
        const select = root.querySelector('select')!
        select.selectedIndex = -1
        data.value.options = ['b']
        await nextTick()
        expect(select.selectedOptions.length).toBe(0)
      },
    )
  })
})
