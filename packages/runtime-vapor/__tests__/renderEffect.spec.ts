import {
  EffectScope,
  type GenericComponentInstance,
  computed,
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
import { RenderEffect, createRawRenderEffect } from '../src/renderEffect'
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
  test('initializes raw effect with raw effect function', () => {
    let calls = 0
    const fn = () => {
      calls++
    }
    const effect = createRawRenderEffect(fn)

    expect(effect.fn).toBe(fn)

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

  test('preserves input when a pre watcher catches a computed error', async () => {
    const seen = ref<number | string>()
    const App = compile(
      `<script setup vapor>
        import { computed, ref, watch } from 'vue'
        const text = ref('1')
        const parsed = computed(() => JSON.parse(text.value))
        watch(text, () => {
          try {
            _data.value = parsed.value
          } catch {
            _data.value = 'invalid'
          }
        })
      </script>
      <template><input :value="parsed" @input="text = $event.target.value" /></template>`,
      seen,
    )
    const { host, app } = define(App).render()
    try {
      const input = host.querySelector('input')!
      expect(input.value).toBe('1')

      input.value = '-'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await nextTick()
      expect(seen.value).toBe('invalid')
      expect(input.value).toBe('-')

      input.value = '-2.0'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await nextTick()
      expect(seen.value).toBe(-2)
      expect(input.value).toBe('-2')
    } finally {
      app.unmount()
    }
  })

  test('throws a computed error only once when checking and running a queued render effect', async () => {
    const fail = ref(false)
    const value = computed(() => {
      if (fail.value) throw new Error('boom')
      return 1
    })
    const effect = createRawRenderEffect(() => value.value)
    effect.run()
    fail.value = true

    expect(() => effect.dirty).toThrow('boom')
    expect(() => effect.run()).not.toThrow()
    await nextTick()
    effect.stop()
  })
})
