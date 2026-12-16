import {
  EffectScope,
  type GenericComponentInstance,
  currentInstance,
  getCurrentScope,
  nextTick,
  onBeforeUpdate,
  onUpdated,
  ref,
  watchEffect,
  watchPostEffect,
  watchSyncEffect,
} from '@vue/runtime-dom'
import { renderEffect, template } from '../src'
import { RenderEffect } from '../src/renderEffect'
import { VaporInstanceFlags } from '../src/component'
import { onEffectCleanup } from '@vue/reactivity'
import { compile, makeRender } from './_utils'

const define = makeRender<any>()
const createDemo = (setupFn: () => any, renderFn: (ctx: any) => any) =>
  define({
    setup: () => {
      const returned = setupFn()
      Object.defineProperty(returned, '__isScriptSetup', {
        enumerable: false,
        value: true,
      })
      return returned
    },
    render: (ctx: any) => {
      const t0 = template('<div></div>')
      renderFn(ctx)
      return t0()
    },
  })

describe('renderEffect', () => {
  test('initializes noLifecycle effect with raw effect function', () => {
    let calls = 0
    const fn = () => {
      calls++
    }
    const effect = new RenderEffect(fn, true)

    expect(effect.fn).toBe(fn)
    expect(effect.updateJob).toBe(undefined)

    effect.run()
    expect(calls).toBe(1)
  })

  test('creates update lifecycle job lazily', async () => {
    const effect = new RenderEffect(() => {})
    expect(effect.updateJob).toBe(undefined)

    const effects: RenderEffect[] = []
    const calls: string[] = []
    const { instance } = createDemo(
      () => {
        const source = ref(0)
        const update = () => source.value++
        onUpdated(() => calls.push(`updated ${source.value}`))
        return { source, update }
      },
      ctx => {
        const effect = new RenderEffect(() => {
          calls.push(`render ${ctx.source}`)
        })
        effects.push(effect)
        effect.run()
      },
    ).render()

    expect(effects[0].updateJob).toBe(undefined)
    expect(calls).toEqual(['render 0'])

    const { update } = instance?.setupState as any
    update()
    await nextTick()

    expect(effects[0].updateJob).toEqual(expect.any(Function))
    expect(calls).toEqual(['render 0', 'render 1', 'updated 1'])
  })

  test('creates update lifecycle job after hooks are registered late', async () => {
    const effects: RenderEffect[] = []
    const calls: string[] = []
    const { instance } = createDemo(
      () => {
        const source = ref(0)
        const update = () => source.value++
        const effect = new RenderEffect(() => {
          calls.push(`render ${source.value}`)
        })
        effects.push(effect)
        effect.run()
        onUpdated(() => calls.push(`updated ${source.value}`))
        return { update }
      },
      () => {},
    ).render()

    expect(effects[0].updateJob).toBe(undefined)
    expect(calls).toEqual(['render 0'])

    const { update } = instance?.setupState as any
    update()
    await nextTick()

    expect(effects[0].updateJob).toEqual(expect.any(Function))
    expect(calls).toEqual(['render 0', 'render 1', 'updated 1'])
  })

  test('basic', async () => {
    let dummy: any
    const source = ref(0)
    renderEffect(() => {
      dummy = source.value
    })
    expect(dummy).toBe(0)
    await nextTick()
    expect(dummy).toBe(0)

    source.value++
    expect(dummy).toBe(0)
    await nextTick()
    expect(dummy).toBe(1)

    source.value++
    expect(dummy).toBe(1)
    await nextTick()
    expect(dummy).toBe(2)

    source.value++
    expect(dummy).toBe(2)
    await nextTick()
    expect(dummy).toBe(3)
  })

  test('should run with the scheduling order', async () => {
    const calls: string[] = []

    const { instance } = createDemo(
      () => {
        // setup
        const source = ref(0)
        const renderSource = ref(0)
        const change = () => source.value++
        const changeRender = () => renderSource.value++

        // Life Cycle Hooks
        onUpdated(() => {
          calls.push(`updated ${source.value}`)
        })
        onBeforeUpdate(() => {
          calls.push(`beforeUpdate ${source.value}`)
        })

        // Watch API
        watchPostEffect(() => {
          const current = source.value
          calls.push(`post ${current}`)
          onEffectCleanup(() => calls.push(`post cleanup ${current}`))
        })
        watchEffect(() => {
          const current = source.value
          calls.push(`pre ${current}`)
          onEffectCleanup(() => calls.push(`pre cleanup ${current}`))
        })
        watchSyncEffect(() => {
          const current = source.value
          calls.push(`sync ${current}`)
          onEffectCleanup(() => calls.push(`sync cleanup ${current}`))
        })
        return { source, change, renderSource, changeRender }
      },
      // render
      _ctx => {
        // Render Watch API
        renderEffect(() => {
          const current = _ctx.renderSource
          calls.push(`renderEffect ${current}`)
          onEffectCleanup(() => calls.push(`renderEffect cleanup ${current}`))
        })
      },
    ).render()

    const { change, changeRender } = instance?.setupState as any

    await nextTick()
    expect(calls).toEqual(['pre 0', 'sync 0', 'renderEffect 0', 'post 0'])
    calls.length = 0

    // Update
    changeRender()
    change()

    expect(calls).toEqual(['sync cleanup 0', 'sync 1'])
    calls.length = 0

    await nextTick()
    expect(calls).toEqual([
      'pre cleanup 0',
      'pre 1',
      'renderEffect cleanup 0',
      'beforeUpdate 1',
      'renderEffect 1',
      'post cleanup 0',
      'post 1',
      'updated 1',
    ])
    calls.length = 0

    // Update
    changeRender()
    change()

    expect(calls).toEqual(['sync cleanup 1', 'sync 2'])
    calls.length = 0

    await nextTick()
    expect(calls).toEqual([
      'pre cleanup 1',
      'pre 2',
      'renderEffect cleanup 1',
      'beforeUpdate 2',
      'renderEffect 2',
      'post cleanup 1',
      'post 2',
      'updated 2',
    ])
  })

  test('errors should include the execution location with beforeUpdate hook', async () => {
    const { instance } = createDemo(
      // setup
      () => {
        const source = ref()
        const update = () => source.value++
        onBeforeUpdate(() => {
          throw 'error in beforeUpdate'
        })
        return { source, update }
      },
      // render
      ctx => {
        renderEffect(() => {
          ctx.source
        })
      },
    ).render()
    const { update } = instance?.setupState as any

    await expect(async () => {
      update()
      await nextTick()
    }).rejects.toThrow('error in beforeUpdate')

    expect(
      '[Vue warn]: Unhandled error during execution of beforeUpdate hook',
    ).toHaveBeenWarned()
    expect(
      '[Vue warn]: Unhandled error during execution of component update',
    ).toHaveBeenWarned()
  })

  test('should restore update state when render throws during update', async () => {
    const calls: string[] = []
    const { instance } = createDemo(
      // setup
      () => {
        const source = ref(0)
        const update = () => source.value++
        onBeforeUpdate(() => calls.push(`beforeUpdate ${source.value}`))
        onUpdated(() => calls.push(`updated ${source.value}`))
        return { source, update }
      },
      // render
      ctx => {
        renderEffect(() => {
          calls.push(`render ${ctx.source}`)
          if (ctx.source === 1) {
            throw new Error('error in render')
          }
        })
      },
    ).render()

    const { update } = instance?.setupState as any
    expect(calls).toEqual(['render 0'])
    calls.length = 0

    update()
    await expect(nextTick()).rejects.toThrow('error in render')
    expect(
      '[Vue warn]: Unhandled error during execution of component update',
    ).toHaveBeenWarned()
    expect(currentInstance).toBe(null)
    expect(getCurrentScope()).toBeUndefined()
    expect(!!(instance!.vf & VaporInstanceFlags.IS_UPDATING)).toBe(false)

    calls.length = 0
    update()
    await nextTick()
    expect(calls).toEqual(['beforeUpdate 2', 'render 2', 'updated 2'])
    expect(!!(instance!.vf & VaporInstanceFlags.IS_UPDATING)).toBe(false)
  })

  test('errors should include the execution location with updated hook', async () => {
    const { instance } = createDemo(
      // setup
      () => {
        const source = ref(0)
        const update = () => source.value++
        onUpdated(() => {
          throw 'error in updated'
        })
        return { source, update }
      },
      // render
      ctx => {
        renderEffect(() => {
          ctx.source
        })
      },
    ).render()

    const { update } = instance?.setupState as any

    await expect(async () => {
      update()
      await nextTick()
    }).rejects.toThrow('error in updated')

    expect(
      '[Vue warn]: Unhandled error during execution of updated',
    ).toHaveBeenWarned()
  })

  test('should be called with the current instance and current scope', async () => {
    const source = ref(0)
    const scope = new EffectScope()
    let instanceSnap: GenericComponentInstance | null = null
    let scopeSnap: EffectScope | undefined = undefined
    const { instance } = define(() => {
      scope.run(() => {
        renderEffect(() => {
          source.value
          instanceSnap = currentInstance
          scopeSnap = getCurrentScope()
        })
      })
      return []
    }).render()

    expect(instanceSnap).toBe(instance)
    expect(scopeSnap).toBe(scope)

    source.value++
    await nextTick()
    expect(instanceSnap).toBe(instance)
    expect(scopeSnap).toBe(scope)
    expect(currentInstance).toBe(null)
    expect(getCurrentScope()).toBeUndefined()
  })

  test('skips unrelated select syncs when row effects update', async () => {
    const count = 100
    const stringifies = Array.from({ length: count }, () => vi.fn(() => 'b'))
    const data = ref({
      rows: Array.from({ length: count }, (_, id) => ({
        id,
        value: { toString: stringifies[id] },
        options: ['a', 'b'],
        count: 0,
      })),
    })
    const App = compile(
      `<template><div v-for="row in data.rows" :key="row.id"><span>{{ row.count }}</span><select :value="row.value"><option v-for="o in row.options" :value="o">{{ o }}</option></select></div></template>`,
      data,
    )
    const { host, app } = define(App).render()
    try {
      for (const fn of stringifies) fn.mockClear()
      for (const row of data.value.rows) row.count++
      await nextTick()
      for (const fn of stringifies) expect(fn).not.toHaveBeenCalled()

      // Updating one row's options only syncs that row's select, and
      // removed rows stop syncing.
      data.value.rows = data.value.rows.slice(0, count / 2)
      data.value.rows[0].options = ['c', 'b']
      await nextTick()
      expect(stringifies[0]).toHaveBeenCalledTimes(1)
      for (let i = 1; i < count; i++) {
        expect(stringifies[i]).not.toHaveBeenCalled()
      }
      expect(
        Array.from(host.querySelectorAll('select'), select => select.value),
      ).toEqual(Array(count / 2).fill('b'))
    } finally {
      app.unmount()
    }
  })

  test('does not double-sync a select mounted during an update', async () => {
    const stringify = vi.fn(() => 'b')
    const data = ref({
      show: false,
      value: { toString: stringify },
      other: 'a',
    })
    const App = compile(
      `<template><select :value="data.other"><option value="a">A</option></select><select v-if="data.show" :value="data.value"><option value="a">A</option><option value="b">B</option></select></template>`,
      data,
    )
    const { host, app } = define(App).render()
    try {
      await nextTick()
      data.value.show = true
      await nextTick()
      expect(host.querySelectorAll('select')[1].value).toBe('b')
      // only the initial write, no redundant deferred sync
      expect(stringify).toHaveBeenCalledTimes(1)
      stringify.mockClear()
      data.value.show = false
      await nextTick()
      expect(stringify).not.toHaveBeenCalled()
    } finally {
      app.unmount()
    }
  })

  test('restores the owning scope of a reused row after a sibling is removed', async () => {
    const scopes: EffectScope[] = []
    const owners: (GenericComponentInstance | null)[] = []
    const data = ref({
      rows: [
        { id: 1, text: 'a' },
        { id: 2, text: 'b' },
      ],
      read(text: string) {
        scopes.push(getCurrentScope()!)
        owners.push(currentInstance)
        return text
      },
    })
    const App = compile(
      `<template><div v-for="row in data.rows" :key="row.id">{{ data.read(row.text) }}</div></template>`,
      data,
    )
    const { instance, host, app } = define(App).render()
    try {
      expect(scopes[0]).not.toBe(scopes[1])
      data.value.rows = [{ id: 2, text: 'updated' }]
      await nextTick()
      expect(host.textContent).toBe('updated')
      expect(scopes[0].active).toBe(false)
      expect(scopes[2]).toBe(scopes[1])
      expect(scopes[2].active).toBe(true)
      expect(owners).toHaveLength(3)
      expect(owners.every(owner => owner === instance)).toBe(true)
      expect(currentInstance).toBeNull()
      expect(getCurrentScope()).toBeUndefined()
    } finally {
      app.unmount()
    }
  })

  test('static options need no owner update for value or v-model', async () => {
    const read = vi.fn()
    const data = ref({
      count: 0,
      value: 'b',
      get model() {
        read()
        return this.value
      },
    })
    const App = compile(
      `<template><div><p v-if="true">{{ data.count }}</p>
        <select :value="data.value"><option>a</option><option>b</option></select>
        <select v-model="data.model"><option>a</option><option>b</option></select>
      </div></template>`,
      data,
    )
    const { host, app } = define(App).render()
    try {
      const values = () =>
        Array.from(host.querySelectorAll('select'), el => el.value)
      expect(values()).toEqual(['b', 'b'])
      read.mockClear()
      data.value.count++
      await nextTick()
      expect(read).not.toHaveBeenCalled()
      data.value.value = 'a'
      await nextTick()
      expect(values()).toEqual(['a', 'a'])
      expect(read).toHaveBeenCalledTimes(1)
    } finally {
      app.unmount()
    }
  })

  test('coalesces list, row and model updates for the same select', async () => {
    const read = vi.fn()
    const data = ref({
      value: 'b',
      get model() {
        read()
        return this.value
      },
      options: [
        { id: 1, value: 'a' },
        { id: 2, value: 'b' },
      ],
    })
    const App = compile(
      `<template><div><select v-model="data.model"><option v-for="o in data.options" :key="o.id" :value="o.value">{{ o.value }}</option></select></div></template>`,
      data,
    )
    const { host, app } = define(App).render()
    try {
      const select = host.querySelector('select')!
      expect(select.selectedIndex).toBe(1)
      read.mockClear()
      data.value.options[0].value = 'c'
      data.value.options.push({ id: 3, value: 'd' })
      data.value.value = 'c'
      await nextTick()
      expect(select.selectedIndex).toBe(0)
      expect(read).toHaveBeenCalledTimes(1)

      read.mockClear()
      data.value.options[0].value = 'a'
      data.value.options[1].value = 'c'
      await nextTick()
      expect(select.selectedIndex).toBe(1)
      expect(read).toHaveBeenCalledTimes(1)
    } finally {
      app.unmount()
    }
  })

  test('skips unrelated updates with select listeners, placeholders and numeric options', async () => {
    const stringify = vi.fn(() => 'b')
    const read = vi.fn()
    const data = ref({
      n: 0,
      selected: { toString: stringify },
      options: ['a', 'b'],
      number: 2,
      get model() {
        read()
        return this.number
      },
      change: vi.fn(),
    })
    const App = compile(
      `<template><div><p v-if="true">{{ data.n }}</p>
        <select :value="data.selected" @change="data.change" :disabled="false">
          <option value="">Choose</option>
          <option v-for="o in data.options" :value="o">{{ o }}</option>
        </select>
        <select v-model="data.model" @change="data.change"><option :value="1">A</option><option :value="2">B</option></select>
      </div></template>`,
      data,
    )
    const { host, app } = define(App).render()
    try {
      const [list, numeric] = host.querySelectorAll('select')
      expect(list.selectedIndex).toBe(2)
      expect(numeric.value).toBe('2')
      stringify.mockClear()
      read.mockClear()
      data.value.n++
      await nextTick()
      expect(stringify).not.toHaveBeenCalled()
      expect(read).not.toHaveBeenCalled()
      data.value.options.reverse()
      data.value.number = 1
      await nextTick()
      expect(list.selectedIndex).toBe(1)
      expect(numeric.value).toBe('1')
      expect(stringify).toHaveBeenCalledTimes(1)
      expect(read).toHaveBeenCalledTimes(1)
    } finally {
      app.unmount()
    }
  })
})
