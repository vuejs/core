import { effect, effectScope, ref } from '@vue/reactivity'
import { compile, makeRender, renderParity } from './_utils'
import {
  createComponent,
  createFor,
  createIf,
  createSelector,
  createVaporApp,
  defineVaporComponent,
  insert,
  withOnce,
} from '../src'
import { nextTick } from '@vue/runtime-dom'

const define = makeRender()

describe('api: createSelector', () => {
  test('basic', async () => {
    let calledTimes = 0
    let expectedCalledTimes = 0

    const list = ref([{ id: 0 }, { id: 1 }, { id: 2 }])
    const index = ref(0)

    const { host } = define(() => {
      const selector = createSelector(() => index.value)
      return createFor(
        () => list.value,
        item => {
          const span = document.createElement('li')
          selector(item.value.id, () => {
            calledTimes += 1
            const { id } = item.value
            span.textContent = `${id}.${id === index.value ? 't' : 'f'}`
          })
          return span
        },
        item => item.id,
      )
    }).render()

    expect(host.innerHTML).toBe(
      '<li>0.t</li><li>1.f</li><li>2.f</li><!--for-->',
    )
    expect(calledTimes).toBe((expectedCalledTimes += 3))

    index.value = 1
    await nextTick()
    expect(host.innerHTML).toBe(
      '<li>0.f</li><li>1.t</li><li>2.f</li><!--for-->',
    )
    expect(calledTimes).toBe((expectedCalledTimes += 2))

    index.value = 2
    await nextTick()
    expect(host.innerHTML).toBe(
      '<li>0.f</li><li>1.f</li><li>2.t</li><!--for-->',
    )
    expect(calledTimes).toBe((expectedCalledTimes += 2))
  })

  test('selector runs after list updates when value changes first', async () => {
    const items = ref<number[]>([])
    const index = ref(-1)

    const { host } = define(() => {
      const selector = createSelector(() => index.value)
      return createFor(
        () => items.value,
        item => {
          const div = document.createElement('div')
          selector(item.value, () => {
            div.className = index.value === item.value ? 'active' : ''
          })
          const btn = document.createElement('button')
          btn.textContent = String(item.value)
          div.appendChild(btn)
          return div
        },
        item => item,
      )
    }).render()

    expect(host.innerHTML).toBe('<!--for-->')

    index.value = 0
    items.value.push(0)
    await nextTick()
    expect(host.innerHTML).toBe(
      '<div class="active"><button>0</button></div><!--for-->',
    )

    index.value = -1
    await nextTick()
    expect(host.innerHTML).toBe(
      '<div class=""><button>0</button></div><!--for-->',
    )
  })

  test('multiple selectors on one v-for, each tracking its own source', async () => {
    const list = ref([{ id: 0 }, { id: 1 }, { id: 2 }])
    const selA = ref(0)
    const selB = ref(2)

    const { host } = define(() => {
      const sA = createSelector(() => selA.value)
      const sB = createSelector(() => selB.value)
      return createFor(
        () => list.value,
        item => {
          const span = document.createElement('span')
          let a = ''
          let b = ''
          const update = () => (span.textContent = `${item.value.id}:${a},${b}`)
          sA(item.value.id, () => {
            a = item.value.id === selA.value ? 'A' : ''
            update()
          })
          sB(item.value.id, () => {
            b = item.value.id === selB.value ? 'B' : ''
            update()
          })
          return span
        },
        item => item.id,
      )
    }).render()

    expect(host.innerHTML).toBe(
      '<span>0:A,</span><span>1:,</span><span>2:,B</span><!--for-->',
    )

    selA.value = 1
    selB.value = 0
    await nextTick()
    expect(host.innerHTML).toBe(
      '<span>0:,B</span><span>1:A,</span><span>2:,</span><!--for-->',
    )
  })

  test('coalesces selector source changes before post-flush', async () => {
    let calledTimes = 0
    let expectedCalledTimes = 0

    const list = ref([{ id: 0 }, { id: 1 }, { id: 2 }])
    const index = ref(0)

    const { host } = define(() => {
      const selector = createSelector(() => index.value)
      return createFor(
        () => list.value,
        item => {
          const span = document.createElement('span')
          selector(item.value.id, () => {
            calledTimes++
            span.textContent =
              item.value.id === index.value
                ? `${item.value.id}*`
                : `${item.value.id}`
          })
          return span
        },
        item => item.id,
      )
    }).render()

    expect(host.innerHTML).toBe(
      '<span>0*</span><span>1</span><span>2</span><!--for-->',
    )
    expect(calledTimes).toBe((expectedCalledTimes += 3))

    index.value = 1
    index.value = 2
    await nextTick()

    expect(host.innerHTML).toBe(
      '<span>0</span><span>1</span><span>2*</span><!--for-->',
    )
    expect(calledTimes).toBe((expectedCalledTimes += 2))
  })

  test('fast-reset path: clearing list bulk-resets selector state', async () => {
    const list = ref([{ id: 0 }, { id: 1 }, { id: 2 }])
    const sel = ref(0)
    let resetCalls = 0

    const { host } = define(() => {
      const s = createSelector(() => sel.value)
      // wrap reset to count invocations
      const realReset = s.reset
      s.reset = () => {
        resetCalls++
        realReset()
      }
      const frag = createFor(
        () => list.value,
        item => {
          const span = document.createElement('span')
          s(item.value.id, () => {
            span.textContent =
              item.value.id === sel.value
                ? `${item.value.id}*`
                : `${item.value.id}`
          })
          return span
        },
        item => item.id,
      )
      frag.onReset(s.reset)
      return frag
    }).render()

    expect(host.innerHTML).toBe(
      '<span>0*</span><span>1</span><span>2</span><!--for-->',
    )
    expect(resetCalls).toBe(0)

    list.value = []
    await nextTick()
    expect(host.innerHTML).toBe('<!--for-->')
    expect(resetCalls).toBe(1)

    // After bulk reset, refilling and changing source should still work
    list.value = [{ id: 5 }, { id: 6 }]
    sel.value = 6
    await nextTick()
    expect(host.innerHTML).toBe('<span>5</span><span>6*</span><!--for-->')
  })

  test('a re-added row registers under the active key again', async () => {
    const data = ref({ rows: [{ id: 1 }, { id: 2 }, { id: 3 }], selected: 2 })
    const App = compile(
      `<template>
        <ul>
          <li
            v-for="row in data.rows"
            :key="row.id"
            :class="{ on: data.selected === row.id }"
          >{{ data.selected === row.id ? 'on' : 'off' }}</li>
        </ul>
      </template>`,
      data,
    )
    const app = createVaporApp(App)
    const root = document.createElement('div')
    app.mount(root)
    const state = () =>
      Array.from(
        root.querySelectorAll('li'),
        li => `${li.className}:${li.textContent}`,
      )
    try {
      expect(state()).toEqual([':off', 'on:on', ':off'])

      data.value.selected = 3
      await nextTick()
      expect(state()).toEqual([':off', ':off', 'on:on'])

      data.value.rows.pop()
      await nextTick()
      expect(state()).toEqual([':off', ':off'])

      data.value.rows.push({ id: 3 })
      await nextTick()
      expect(state()).toEqual([':off', ':off', 'on:on'])

      data.value.selected = 1
      await nextTick()
      expect(state()).toEqual(['on:on', ':off', ':off'])
    } finally {
      app.unmount()
    }
  })

  // compiled output registers one oper per key (the row key); hand-written,
  // since only then can a second one share the entry
  test('multiple opers under one key', async () => {
    const list = ref([
      { id: 0, group: 'a' },
      { id: 1, group: 'a' },
      { id: 2, group: 'b' },
    ])
    const selected = ref('a')

    const { host } = define(() => {
      const selector = createSelector(() => selected.value)
      return createFor(
        () => list.value,
        item => {
          const span = document.createElement('span')
          selector(item.value.group, () => {
            const { id, group } = item.value
            span.textContent = group === selected.value ? `${id}*` : `${id}`
          })
          return span
        },
        item => item.id,
      )
    }).render()

    expect(host.innerHTML).toBe(
      '<span>0*</span><span>1*</span><span>2</span><!--for-->',
    )

    selected.value = 'b'
    await nextTick()
    expect(host.innerHTML).toBe(
      '<span>0</span><span>1</span><span>2*</span><!--for-->',
    )

    list.value = list.value.slice(1)
    selected.value = 'a'
    await nextTick()
    expect(host.innerHTML).toBe('<span>1*</span><span>2</span><!--for-->')

    list.value = [{ id: 3, group: 'a' }, ...list.value.slice(1)]
    await nextTick()
    expect(host.innerHTML).toBe('<span>3*</span><span>2</span><!--for-->')

    selected.value = 'b'
    await nextTick()
    expect(host.innerHTML).toBe('<span>3</span><span>2*</span><!--for-->')
  })

  test('does not leak initial source read to an outer reactive effect', async () => {
    const selected = ref(0)
    const list = ref([{ id: 0 }, { id: 1 }])
    let outerRuns = 0

    const { host } = define(() => {
      let block: any
      effect(() => {
        outerRuns++
        const selector = createSelector(() => selected.value)
        block = createFor(
          () => list.value,
          item => {
            const span = document.createElement('span')
            selector(item.value.id, () => {
              span.className = item.value.id === selected.value ? 'active' : ''
              span.textContent = String(item.value.id)
            })
            return span
          },
          item => item.id,
        )
      })
      return block
    }).render()

    expect(outerRuns).toBe(1)
    expect(host.innerHTML).toBe(
      '<span class="active">0</span><span class="">1</span><!--for-->',
    )

    selected.value = 1
    await nextTick()
    expect(outerRuns).toBe(1)
    expect(host.innerHTML).toBe(
      '<span class="">0</span><span class="active">1</span><!--for-->',
    )
  })

  test('flushes in render phase before post watchers and onUpdated (parity)', async () => {
    const logs: Record<string, string[]> = {}
    const snapRoot = (root: ParentNode) =>
      Array.from(
        root.querySelectorAll('li'),
        li => `${li.textContent}:${li.className}`,
      ).join(',')

    await renderParity(
      {
        App: `<script setup>
          import { onBeforeUpdate, onUpdated, ref, watch, watchPostEffect } from 'vue'
          const data = _data
          const ulRef = ref(null)
          const snap = () =>
            ulRef.value
              ? Array.from(
                  ulRef.value.querySelectorAll('li'),
                  li => li.textContent + ':' + li.className,
                ).join(',')
              : ''
          watch(
            () => data.value.selected,
            () => data.value.log.push('watch-pre:' + snap()),
          )
          onBeforeUpdate(() => {
            data.value.log.push('beforeUpdate:' + snap())
          })
          watch(
            () => data.value.selected,
            () => data.value.log.push('watch-post:' + snap()),
            { flush: 'post' },
          )
          watchPostEffect(() => {
            void data.value.selected
            data.value.log.push('watchPostEffect:' + snap())
          })
          onUpdated(() => {
            data.value.log.push('updated:' + snap())
          })
        </script>
        <template>
          <ul ref="ulRef">
            <li
              v-for="item in data.items"
              :key="item.id"
              :class="{ active: item.id === data.selected }"
            >{{ item.id }}</li>
          </ul>
        </template>`,
      },
      () =>
        ref({
          items: [{ id: 1 }, { id: 2 }, { id: 3 }],
          selected: 1,
          log: [] as string[],
        }),
      async (data, root, mode) => {
        data.value.log.length = 0
        data.value.selected = 2
        data.value.log.push('sync:' + snapRoot(root))
        await nextTick()
        logs[mode] = [...data.value.log]
      },
    )

    expect(logs.vdom).toEqual([
      'sync:1:active,2:,3:',
      'watch-pre:1:active,2:,3:',
      'beforeUpdate:1:active,2:,3:',
      'watch-post:1:,2:active,3:',
      'watchPostEffect:1:,2:active,3:',
      'updated:1:,2:active,3:',
    ])
    expect(logs.vapor).toEqual(logs.vdom)
  })

  test('same-tick list and selector mutations observe consistent DOM in post hooks (parity)', async () => {
    const logs: Record<string, string[][]> = {}

    await renderParity(
      {
        App: `<script setup>
          import { onBeforeUpdate, onUpdated, ref, watch, watchPostEffect } from 'vue'
          const data = _data
          const ulRef = ref(null)
          const snap = () =>
            ulRef.value
              ? Array.from(
                  ulRef.value.querySelectorAll('li'),
                  li => li.textContent + ':' + li.className,
                ).join(',')
              : ''
          onBeforeUpdate(() => {
            data.value.log.push('beforeUpdate:' + snap())
          })
          watch(
            () => [data.value.items.length, data.value.selected],
            () => data.value.log.push('watch-post:' + snap()),
            { flush: 'post' },
          )
          watchPostEffect(() => {
            void data.value.items.length
            void data.value.selected
            data.value.log.push('watchPostEffect:' + snap())
          })
          onUpdated(() => {
            data.value.log.push('updated:' + snap())
          })
        </script>
        <template>
          <ul ref="ulRef">
            <li
              v-for="item in data.items"
              :key="item.id"
              :class="{ active: item.id === data.selected }"
            >{{ item.id }}</li>
          </ul>
        </template>`,
      },
      () =>
        ref({
          items: [{ id: 1 }, { id: 2 }, { id: 3 }],
          selected: 1,
          log: [] as string[],
        }),
      async (data, _root, mode) => {
        const steps: string[][] = []
        const runStep = async (mutate: () => void) => {
          data.value.log.length = 0
          mutate()
          await nextTick()
          steps.push([...data.value.log])
        }

        // push + select
        await runStep(() => {
          data.value.items.push({ id: 4 })
          data.value.selected = 4
        })
        // select + push
        await runStep(() => {
          data.value.selected = 5
          data.value.items.push({ id: 5 })
        })
        // remove selected + select another
        await runStep(() => {
          data.value.items = data.value.items.filter(
            (i: { id: number }) => i.id !== 5,
          )
          data.value.selected = 2
        })
        // reorder + select
        await runStep(() => {
          data.value.items = [...data.value.items].reverse()
          data.value.selected = 1
        })
        // full replace (fast-reset path) + select
        await runStep(() => {
          data.value.items = [{ id: 10 }, { id: 11 }]
          data.value.selected = 11
        })

        logs[mode] = steps
      },
    )

    expect(logs.vdom).toEqual([
      [
        'beforeUpdate:1:active,2:,3:',
        'watch-post:1:,2:,3:,4:active',
        'watchPostEffect:1:,2:,3:,4:active',
        'updated:1:,2:,3:,4:active',
      ],
      [
        'beforeUpdate:1:,2:,3:,4:active',
        'watch-post:1:,2:,3:,4:,5:active',
        'watchPostEffect:1:,2:,3:,4:,5:active',
        'updated:1:,2:,3:,4:,5:active',
      ],
      [
        'beforeUpdate:1:,2:,3:,4:,5:active',
        'watch-post:1:,2:active,3:,4:',
        'watchPostEffect:1:,2:active,3:,4:',
        'updated:1:,2:active,3:,4:',
      ],
      [
        'beforeUpdate:1:,2:active,3:,4:',
        'watch-post:4:,3:,2:,1:active',
        'watchPostEffect:4:,3:,2:,1:active',
        'updated:4:,3:,2:,1:active',
      ],
      [
        'beforeUpdate:4:,3:,2:,1:active',
        'watch-post:10:,11:active',
        'watchPostEffect:10:,11:active',
        'updated:10:,11:active',
      ],
    ])
    expect(logs.vapor).toEqual(logs.vdom)
  })

  test('coalesces round-trip source mutation in the same tick without running opers', async () => {
    let calledTimes = 0
    const list = ref([{ id: 0 }, { id: 1 }, { id: 2 }])
    const index = ref<number>(0)

    const { host } = define(() => {
      const selector = createSelector(() => index.value)
      return createFor(
        () => list.value,
        item => {
          const span = document.createElement('span')
          selector(item.value.id, () => {
            calledTimes++
            span.textContent =
              item.value.id === index.value
                ? `${item.value.id}*`
                : `${item.value.id}`
          })
          return span
        },
        item => item.id,
      )
    }).render()

    expect(host.innerHTML).toBe(
      '<span>0*</span><span>1</span><span>2</span><!--for-->',
    )
    expect(calledTimes).toBe(3)

    // 0 -> 1 -> 0 within the same tick should produce 0 oper calls
    index.value = 1
    index.value = 0
    await nextTick()
    expect(host.innerHTML).toBe(
      '<span>0*</span><span>1</span><span>2</span><!--for-->',
    )
    expect(calledTimes).toBe(3)

    // NaN -> NaN should also be treated as unchanged
    index.value = Number.NaN
    await nextTick()
    expect(calledTimes).toBe(4)
    index.value = Number.NaN
    await nextTick()
    expect(calledTimes).toBe(4)
  })

  test('multiple selectors mutating in the same tick batch into one update cycle (parity)', async () => {
    const logs: Record<string, string[]> = {}

    await renderParity(
      {
        App: `<script setup>
          import { onBeforeUpdate, onUpdated, ref, watchPostEffect } from 'vue'
          const data = _data
          const ulRef = ref(null)
          const snap = () =>
            ulRef.value
              ? Array.from(
                  ulRef.value.querySelectorAll('li'),
                  li =>
                    li.textContent +
                    ':' +
                    li.className +
                    ':' +
                    (li.dataset.b || ''),
                ).join(',')
              : ''
          onBeforeUpdate(() => {
            data.value.log.push('beforeUpdate:' + snap())
          })
          watchPostEffect(() => {
            void data.value.selA
            void data.value.selB
            data.value.log.push('watchPostEffect:' + snap())
          })
          onUpdated(() => {
            data.value.log.push('updated:' + snap())
          })
        </script>
        <template>
          <ul ref="ulRef">
            <li
              v-for="item in data.items"
              :key="item.id"
              :class="{ a: item.id === data.selA }"
              :data-b="item.id === data.selB ? 'b' : ''"
            >{{ item.id }}</li>
          </ul>
        </template>`,
      },
      () =>
        ref({
          items: [{ id: 1 }, { id: 2 }, { id: 3 }],
          selA: 1,
          selB: 3,
          log: [] as string[],
        }),
      async (data, _root, mode) => {
        data.value.log.length = 0
        data.value.selA = 2
        data.value.selB = 1
        await nextTick()
        logs[mode] = [...data.value.log]
      },
    )

    expect(logs.vdom).toEqual([
      'beforeUpdate:1:a:,2::,3::b',
      'watchPostEffect:1::b,2:a:,3::',
      'updated:1::b,2:a:,3::',
    ])
    expect(logs.vapor).toEqual(logs.vdom)
  })

  test('nested v-for with selector mutating outer, inner, and selected in same tick (parity)', async () => {
    const logs: Record<string, string[]> = {}

    await renderParity(
      {
        App: `<script setup>
          import { onBeforeUpdate, onUpdated, ref, watch, watchPostEffect } from 'vue'
          const data = _data
          const boxRef = ref(null)
          const snap = () =>
            boxRef.value
              ? Array.from(
                  boxRef.value.querySelectorAll('span'),
                  s => s.textContent + ':' + s.className,
                ).join(',')
              : ''
          onBeforeUpdate(() => {
            data.value.log.push('beforeUpdate:' + snap())
          })
          watch(
            () => data.value.selected,
            () => data.value.log.push('watch-post:' + snap()),
            { flush: 'post' },
          )
          watchPostEffect(() => {
            void data.value.selected
            data.value.log.push('watchPostEffect:' + snap())
          })
          onUpdated(() => {
            data.value.log.push('updated:' + snap())
          })
        </script>
        <template>
          <div ref="boxRef">
            <div v-for="group in data.groups" :key="group.id">
              <span
                v-for="item in group.items"
                :key="item.id"
                :class="{ active: item.id === data.selected }"
              >{{ item.id }}</span>
            </div>
          </div>
        </template>`,
      },
      () =>
        ref({
          groups: [{ id: 'g1', items: [{ id: 11 }, { id: 12 }] }],
          selected: 11,
          log: [] as string[],
        }),
      async (data, _root, mode) => {
        data.value.log.length = 0
        data.value.groups[0].items.push({ id: 13 })
        data.value.groups.push({ id: 'g2', items: [{ id: 21 }, { id: 22 }] })
        data.value.selected = 22
        await nextTick()
        logs[mode] = [...data.value.log]
      },
    )

    expect(logs.vdom).toEqual([
      'beforeUpdate:11:active,12:',
      'watch-post:11:,12:,13:,21:,22:active',
      'watchPostEffect:11:,12:,13:,21:,22:active',
      'updated:11:,12:,13:,21:,22:active',
    ])
    expect(logs.vapor).toEqual(logs.vdom)
  })

  test('chained selector mutations in pre-watcher, onBeforeUpdate, and post-watcher (parity)', async () => {
    const logs: Record<string, string[][]> = {}

    await renderParity(
      {
        App: `<script setup>
          import { onBeforeUpdate, onUpdated, ref, watch, watchPostEffect } from 'vue'
          const data = _data
          const ulRef = ref(null)
          const snap = () =>
            ulRef.value
              ? Array.from(
                  ulRef.value.querySelectorAll('li'),
                  li => li.textContent + ':' + li.className,
                ).join(',')
              : ''
          watch(
            () => data.value.triggerPre,
            val => {
              if (val) data.value.selected = val
            },
          )
          onBeforeUpdate(() => {
            if (data.value.triggerBeforeUpdate) {
              const next = data.value.triggerBeforeUpdate
              data.value.triggerBeforeUpdate = 0
              data.value.selected = next
            }
          })
          watch(
            () => data.value.triggerPost,
            val => {
              if (val) data.value.selected = val
            },
            { flush: 'post' },
          )
          watchPostEffect(() => {
            void data.value.selected
            data.value.log.push('watchPostEffect:' + snap())
          })
          onUpdated(() => {
            data.value.log.push('updated:' + snap())
          })
        </script>
        <template>
          <ul ref="ulRef">
            <li
              v-for="item in data.items"
              :key="item.id"
              :class="{ active: item.id === data.selected }"
            >{{ item.id }}</li>
          </ul>
        </template>`,
      },
      () =>
        ref({
          items: [{ id: 1 }, { id: 2 }, { id: 3 }],
          selected: 1,
          triggerPre: 0,
          triggerBeforeUpdate: 0,
          triggerPost: 0,
          log: [] as string[],
        }),
      async (data, _root, mode) => {
        const steps: string[][] = []

        // (a) mutate selected inside flush: 'pre' watcher
        data.value.log.length = 0
        data.value.triggerPre = 2
        await nextTick()
        steps.push([...data.value.log])

        // (b) mutate selected inside onBeforeUpdate triggered by items update
        data.value.log.length = 0
        data.value.triggerBeforeUpdate = 4
        data.value.items.push({ id: 4 })
        await nextTick()
        steps.push([...data.value.log])

        // (c) mutate selected inside flush: 'post' watcher
        data.value.log.length = 0
        data.value.triggerPost = 3
        await nextTick()
        await nextTick()
        steps.push([...data.value.log])

        logs[mode] = steps
      },
    )

    expect(logs.vdom).toEqual([
      ['watchPostEffect:1:,2:active,3:', 'updated:1:,2:active,3:'],
      ['watchPostEffect:1:,2:,3:,4:active', 'updated:1:,2:,3:,4:active'],
      ['watchPostEffect:1:,2:,3:active,4:', 'updated:1:,2:,3:active,4:'],
    ])
    expect(logs.vapor).toEqual(logs.vdom)
  })

  test('does not run selector opers when child component unmounts in the same tick', async () => {
    const show = ref(true)
    const selected = ref(0)
    const list = ref([{ id: 0 }, { id: 1 }])
    let childOperCalls = 0

    const Child = defineVaporComponent(() => {
      const selector = createSelector(() => selected.value)
      return createFor(
        () => list.value,
        item => {
          const span = document.createElement('span')
          selector(item.value.id, () => {
            childOperCalls++
            span.textContent =
              item.value.id === selected.value
                ? `${item.value.id}*`
                : `${item.value.id}`
          })
          return span
        },
        item => item.id,
      )
    })

    const { host } = define(() =>
      createIf(
        () => show.value,
        () => createComponent(Child),
      ),
    ).render()

    expect(host.innerHTML).toBe('<span>0*</span><span>1</span><!--for-->')
    expect(childOperCalls).toBe(2)

    // Mutate selected before toggling show off in the same tick
    childOperCalls = 0
    selected.value = 1
    show.value = false
    await nextTick()
    expect(host.innerHTML).toBe('<!--if-->')
    expect(childOperCalls).toBe(0)

    // Remount, then toggle show off before mutating selected in the same tick
    show.value = true
    await nextTick()
    expect(host.innerHTML).toBe(
      '<span>0</span><span>1*</span><!--for--><!--if-->',
    )
    childOperCalls = 0
    show.value = false
    selected.value = 0
    await nextTick()
    expect(host.innerHTML).toBe('<!--if-->')
    expect(childOperCalls).toBe(0)
  })

  test('createSelector inside Teleport preserves DOM identity and flushes before post hooks (parity)', async () => {
    const logs: Record<string, string[]> = {}
    const preserved: Record<string, boolean> = {}

    await renderParity(
      {
        App: `<script setup>
          import { onUpdated, watch } from 'vue'
          const data = _data
          const snap = () =>
            Array.from(
              data.value.target.querySelectorAll('li'),
              li => li.textContent + ':' + li.className,
            ).join(',')
          watch(
            () => data.value.selected,
            () => data.value.log.push('watch-post:' + snap()),
            { flush: 'post' },
          )
          onUpdated(() => {
            data.value.log.push('updated:' + snap())
          })
        </script>
        <template>
          <Teleport :to="data.target">
            <ul>
              <li
                v-for="item in data.items"
                :key="item.id"
                :class="{ active: item.id === data.selected }"
              >{{ item.id }}</li>
            </ul>
          </Teleport>
        </template>`,
      },
      () =>
        ref({
          target: document.createElement('div'),
          items: [{ id: 1 }, { id: 2 }, { id: 3 }],
          selected: 1,
          log: [] as string[],
        }),
      async (data, _root, mode) => {
        const ulBefore = data.value.target.querySelector('ul')
        data.value.log.length = 0
        data.value.selected = 2
        await nextTick()
        preserved[mode] = data.value.target.querySelector('ul') === ulBefore
        logs[mode] = [...data.value.log]
      },
    )

    expect(preserved.vdom).toBe(true)
    expect(preserved.vapor).toBe(true)
    expect(logs.vdom).toEqual([
      'watch-post:1:,2:active,3:',
      'updated:1:,2:active,3:',
    ])
    expect(logs.vapor).toEqual(logs.vdom)
  })

  test('createSelector inside KeepAlive skips updates while deactivated and updates on reactivation (parity)', async () => {
    const logs: Record<string, string[]> = {}
    const deactivatedDom: Record<string, string> = {}

    await renderParity(
      {
        Child: `<script setup>
          import { onActivated, onMounted, ref, watchPostEffect } from 'vue'
          const props = defineProps(['items', 'selected'])
          const data = _data
          const ulRef = ref(null)
          const snap = () =>
            ulRef.value
              ? Array.from(
                  ulRef.value.querySelectorAll('li'),
                  li => li.textContent + ':' + li.className,
                ).join(',')
              : ''
          onMounted(() => {
            data.value.snapUl = snap
          })
          watchPostEffect(() => {
            void props.selected
            data.value.log.push('watchPostEffect:' + snap())
          })
          onActivated(() => {
            data.value.log.push('activated:' + snap())
          })
        </script>
        <template>
          <ul ref="ulRef">
            <li
              v-for="item in props.items"
              :key="item.id"
              :class="{ active: item.id === props.selected }"
            >{{ item.id }}</li>
          </ul>
        </template>`,
        App: `<template>
          <KeepAlive>
            <components.Child
              v-if="data.show"
              :items="data.items"
              :selected="data.selected"
            />
          </KeepAlive>
        </template>`,
      },
      () =>
        ref({
          show: true,
          items: [{ id: 1 }, { id: 2 }, { id: 3 }],
          selected: 1,
          log: [] as string[],
          snapUl: () => '',
        }),
      async (data, _root, mode) => {
        // Deactivate Child
        data.value.show = false
        await nextTick()
        data.value.log.length = 0

        // Mutate selected while deactivated: Child prop & selector must not update
        data.value.selected = 2
        await nextTick()
        deactivatedDom[mode] = data.value.snapUl()

        // Reactivate Child: selector updates before activated/watchPostEffect
        data.value.show = true
        await nextTick()
        logs[mode] = [...data.value.log]
      },
    )

    expect(deactivatedDom.vdom).toBe('1:active,2:,3:')
    expect(deactivatedDom.vapor).toBe('1:active,2:,3:')
    expect(logs.vdom).toEqual([
      'watchPostEffect:1:,2:active,3:',
      'activated:1:,2:active,3:',
    ])
    expect(logs.vapor).toHaveLength(2)
    expect(logs.vapor).toContain('activated:1:,2:active,3:')
    expect(logs.vapor).toContain('watchPostEffect:1:,2:active,3:')
  })

  test('withOnce applies initial selector state once and does not react to later changes', async () => {
    let calledTimes = 0
    const list = ref([{ id: 0 }, { id: 1 }, { id: 2 }])
    const index = ref(0)
    let capturedReset: (() => void) | undefined

    const { host } = define(() => {
      let block: any
      withOnce(() => {
        const selector = createSelector(() => index.value)
        capturedReset = selector.reset
        block = createFor(
          () => list.value,
          item => {
            const span = document.createElement('span')
            selector(item.value.id, () => {
              calledTimes++
              span.textContent =
                item.value.id === index.value
                  ? `${item.value.id}*`
                  : `${item.value.id}`
            })
            return span
          },
          item => item.id,
        )
        block.onReset(selector.reset)
      })
      return block
    }).render()

    expect(host.innerHTML).toBe(
      '<span>0*</span><span>1</span><span>2</span><!--for-->',
    )
    expect(calledTimes).toBe(3)

    index.value = 1
    await nextTick()
    expect(host.innerHTML).toBe(
      '<span>0*</span><span>1</span><span>2</span><!--for-->',
    )
    expect(calledTimes).toBe(3)
    expect(() => capturedReset?.()).not.toThrow()
  })

  test('standalone createSelector + createFor outside a component flushes list before selector', async () => {
    const items = ref([{ id: 1 }, { id: 2 }])
    const selected = ref(1)
    const host = document.createElement('div')
    const scope = effectScope()

    try {
      const frag = scope.run(() => {
        const selector = createSelector(() => selected.value)
        return createFor(
          () => items.value,
          item => {
            const li = document.createElement('li')
            selector(item.value.id, () => {
              li.className = item.value.id === selected.value ? 'active' : ''
              li.textContent = String(item.value.id)
            })
            return li
          },
          item => item.id,
        )
      })!
      insert(frag, host)
      expect('createFor() can only be used inside setup()').toHaveBeenWarned()

      expect(host.innerHTML).toBe(
        '<li class="active">1</li><li class="">2</li><!--for-->',
      )

      // Mutate selected before items so selector queues at (Infinity, Infinity)
      // before createFor queues at (Infinity, 0); scheduler must still flush
      // createFor before selector so the newly mounted row registers in time.
      selected.value = 3
      items.value.push({ id: 3 })
      await nextTick()
      expect(host.innerHTML).toBe(
        '<li class="">1</li><li class="">2</li><li class="active">3</li><!--for-->',
      )

      // Switching away must deactivate row 3, proving selector captured it
      selected.value = 2
      await nextTick()
      expect(host.innerHTML).toBe(
        '<li class="">1</li><li class="active">2</li><li class="">3</li><!--for-->',
      )
    } finally {
      scope.stop()
    }
  })

  test('compiled <slot v-once> freezes createSelector without creating a live effect (parity)', async () => {
    const snapshots: Record<string, string[]> = {}
    const computedRuns: Record<string, number[]> = {}
    const snap = (root: ParentNode) =>
      Array.from(
        root.querySelectorAll('li'),
        li => `${li.textContent}:${li.className}`,
      ).join(',')

    await renderParity(
      {
        Child: `<template><div><slot v-once/></div></template>`,
        App: `<script setup>
          import { computed } from 'vue'
          const data = _data
          const components = _components
          const selected = computed(() => {
            data.value.selectedReads++
            return data.value.selected
          })
        </script>
        <template>
          <components.Child>
            <ul>
              <li
                v-for="item in data.items"
                :key="item.id"
                :class="{ active: item.id === selected }"
              >{{ item.id }}</li>
            </ul>
          </components.Child>
        </template>`,
      },
      () =>
        ref({
          items: [{ id: 1 }, { id: 2 }, { id: 3 }],
          selected: 1,
          selectedReads: 0,
        }),
      async (data, root, mode) => {
        const before = snap(root)
        const readsBefore = data.value.selectedReads
        data.value.selected = 2
        data.value.items.push({ id: 4 })
        await nextTick()
        const after = snap(root)
        snapshots[mode] = [before, after]
        computedRuns[mode] = [readsBefore, data.value.selectedReads]
      },
    )

    expect(snapshots.vdom).toEqual(['1:active,2:,3:', '1:active,2:,3:'])
    expect(snapshots.vapor).toEqual(snapshots.vdom)
    // Initial mount reads `selected` once per item with no active subscriber;
    // post-mount mutations must not re-evaluate it (no live RenderEffect
    // created for createSelector).
    expect(computedRuns.vdom).toEqual([3, 3])
    expect(computedRuns.vapor).toEqual([3, 3])
  })

  test('flushes createFor before createSelector inside a component', async () => {
    const items = ref([{ id: 1 }, { id: 2 }])
    const selected = ref(1)
    const order: string[] = []

    const { host } = define(() => {
      const selector = createSelector(() => {
        order.push(`selector:${selected.value}`)
        return selected.value
      })
      return createFor(
        () => {
          order.push(`for:${items.value.length}`)
          return items.value
        },
        item => {
          const li = document.createElement('li')
          selector(item.value.id, () => {
            li.className = item.value.id === selected.value ? 'active' : ''
            li.textContent = String(item.value.id)
          })
          return li
        },
        item => item.id,
      )
    }).render()

    order.length = 0
    selected.value = 3
    items.value.push({ id: 3 })
    await nextTick()

    expect(order).toEqual(['for:3', 'selector:3'])
    expect(host.innerHTML).toBe(
      '<li class="">1</li><li class="">2</li><li class="active">3</li><!--for-->',
    )
  })
})
