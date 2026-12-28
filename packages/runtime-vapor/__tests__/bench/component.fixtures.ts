import { type BenchFn, type BenchOptions, expect } from 'vite-plus/test'
import { cdp } from 'vite-plus/test/browser'
import type { CDPSession } from 'vite-plus/test/browser-playwright'
import { BindingTypes, compile as compileDOM } from '@vue/compiler-dom'
import { compile as compileVapor } from '@vue/compiler-vapor'
import type { ComponentPropsOptions } from 'vue'
import * as Vue from 'vue'

export const options = {
  time: 0,
  warmupTime: 0,
  warmupIterations: 8,
  iterations: 24,
}
export interface Workload {
  count: number
  mount: () => void | Promise<void>
  unmount: () => void
  updates: Record<string, BenchOptions & { run: BenchFn }>
}
const { isRef, nextTick, ref, shallowRef } = Vue
const tail = ':b="row.b" :c="row.c" :d="row.d"'
const row = `:a="row.title" ${tail}`
const shared = `:a="theme" ${tail}`
const fields = { b: Number, c: Number, d: { type: Number, default: 10 } }
const mixedProps = {
  title: String,
  subtitle: { type: String, default: 'none' },
  user: Object,
  team: { type: Object, default: () => ({ id: -1 }) },
  score: Number,
  limit: { type: Number, default: 100 },
  active: Boolean,
  enabled: { type: Boolean, default: true },
  tags: Array,
  labels: { type: Array, default: () => [0] },
}

interface Fixture {
  bindings: string
  props?: ComponentPropsOptions
  display?: string
  slot?: string
  updateRows?: boolean
  clear?: boolean
}

const fixtures: Record<string, Fixture> = {
  single: { bindings: ':a="row.title"', display: 'a', updateRows: true },
  rowcomp: {
    bindings: ':a="row.title" :b="1" c="hi"',
    display: 'a',
    updateRows: true,
    clear: true,
  },
  keyonly: {
    bindings: ':id="row.id"',
    props: ['id'],
    display: 'id',
    clear: true,
  },
  multi: { bindings: row, updateRows: true },
  'mixed 10': {
    bindings: Object.keys(mixedProps)
      .map(key => `:${key}="row.${key}"`)
      .join(' '),
    props: mixedProps,
    display:
      "title+'-'+subtitle+'-'+user.id+'-'+team.id+'-'+score+'-'+limit+'-'+active+'-'+enabled+'-'+tags[0]+'-'+labels[0]",
    updateRows: true,
  },
  reactive: { bindings: row, updateRows: true },
  spread: {
    bindings: 'v-bind="row"',
    display: "title+'-'+b+'-'+c+'-'+d",
    updateRows: true,
  },
  broadcast: { bindings: shared },
  last: { bindings: `${tail} :a="theme"` },
  attrs: {
    bindings: ':data-n="theme" :data-b="row.b" :data-c="row.c" :data-d="row.d"',
    props: [],
  },
  staticAttrs: {
    bindings: ':a="row.title" class="fixed"',
    props: ['a'],
    display: 'a',
    updateRows: true,
    clear: true,
  },
  defaults: {
    bindings: shared,
    props: { a: Number, ...fields, enabled: Boolean },
  },
  boolean: {
    bindings: `:a="theme ? '' : false" ${tail}`,
    props: { a: Boolean, ...fields },
    display: "(a ? 1 : 0)+'-'+b+'-'+c+'-'+d",
  },
  fallback: {
    bindings: `:a="theme ? undefined : 0" ${tail}`,
    props: {
      a: { type: Number, default: () => 1 },
      b: Number,
      c: Number,
      d: Number,
      enabled: Boolean,
    },
  },
  alias: {
    bindings: `:is-active="theme ? '' : false" ${tail}`,
    props: { isActive: Boolean, ...fields },
    display: "(isActive ? 1 : 0)+'-'+b+'-'+c+'-'+d",
  },
  omitted: {
    bindings: shared,
    props: {
      a: Number,
      b: Number,
      c: Number,
      d: Number,
      hidden: Boolean,
      able: Boolean,
      first: { default: 1 },
      second: { default: 2 },
      third: { default: 3 },
    },
  },
  expensive: {
    bindings:
      ':a="work(theme)" :b="work(row.b)" :c="work(row.c)" :d="work(row.d)"',
  },
  unread: {
    bindings: ':a="theme" :b="work(row.b)" :c="work(row.c)" :d="work(row.d)"',
    display: 'a',
  },
  unchanged: { bindings: `:a="theme >= 0" ${tail}` },
  siblings: {
    bindings: ':a="theme" :b="second" :c="third"',
    display: "a+'-'+b+'-'+c",
  },
  // Keep last so enabling slot flags does not affect non-slot fixtures in the same run.
  slotted: {
    bindings: ':a="row.title"',
    props: ['a'],
    display: 'a',
    slot: '<b>{{ row.b }}</b>',
    updateRows: true,
    clear: true,
  },
}

export const fixtureNames: string[] = Object.keys(fixtures)
export function createComponentFixture(
  name: string,
  mode: 'VDOM' | 'Vapor',
): Workload {
  const fixture = fixtures[name]
  const {
    bindings,
    props = ['id', 'title', 'a', 'b', 'c', 'd'],
    display = "a+'-'+b+'-'+c+'-'+d",
    slot,
    updateRows,
    clear,
  } = fixture
  const flat = name === 'siblings'
  const mixed = name === 'mixed 10'
  const count = flat ? 50 : 2000
  const children = flat
    ? `<Child ${bindings} />`.repeat(count)
    : slot
      ? `<Child v-for="row in rows" :key="row.id" ${bindings}>${slot}</Child>`
      : `<Child v-for="row in rows" :key="row.id" ${bindings} />`
  const child =
    name === 'attrs'
      ? '<i>attrs</i>'
      : slot
        ? `<i>{{ ${display} }}:<slot /></i>`
        : `<i>{{ ${display} }}</i>`
  const original = Array.from({ length: count }, (_, id) => {
    const title = 'task ' + id
    if (!mixed) return { id, title, b: id + 2, c: id + 3, d: id + 4 }
    const useDefaults = id < count / 2
    return {
      id,
      title,
      subtitle: useDefaults ? undefined : 'note ' + id,
      user: { id },
      team: useDefaults ? undefined : { id: id + 1 },
      score: id + 2,
      limit: useDefaults ? undefined : id + 3,
      active: id % 2 === 1,
      enabled: useDefaults ? undefined : false,
      tags: [id + 4],
      labels: useDefaults ? undefined : [id + 5],
    }
  })
  const rows = name === 'reactive' ? ref(original) : shallowRef(original)
  const theme = shallowRef(0)
  const second = shallowRef(2)
  const isVapor = mode === 'Vapor'
  const Child = component(isVapor, child, props)
  const App = component(isVapor, `<main>${children}</main>`, [], {
    Child,
    rows,
    theme,
    second,
    third: shallowRef(3),
    work,
  })
  const createApp = isVapor ? Vue.createVaporApp : Vue.createApp
  // Batch 24 flat trees to stay above the timer resolution.
  const hosts = Array.from({ length: flat ? 24 : 1 }, () =>
    document.createElement('div'),
  )
  const apps: Vue.App[] = []
  function mount() {
    for (const host of hosts) {
      const app = createApp(App)
      app.mount(host)
      apps.push(app)
    }
  }
  function unmount() {
    for (const app of apps) app.unmount()
    apps.length = 0
  }
  function reset() {
    unmount()
    theme.value = 0
    second.value = 2
    if (name === 'reactive') {
      for (const item of original) item.title = 'task ' + item.id
    } else {
      rows.value = original
    }
  }
  function check(node: Element, i: number, value: string) {
    if (name === 'attrs') {
      expect(node.getAttribute('data-n')).toBe(value)
    } else if (mixed) {
      const useDefaults = i < count / 2
      expect(node.textContent).toBe(
        [
          value,
          useDefaults ? 'none' : 'note ' + i,
          i,
          useDefaults ? -1 : i + 1,
          i + 2,
          useDefaults ? 100 : i + 3,
          i % 2 === 1,
          useDefaults,
          i + 4,
          useDefaults ? 0 : i + 5,
        ].join('-'),
      )
    } else if (slot) {
      expect(node.textContent).toBe(`${value}:${i + 2}`)
    } else {
      if (name === 'staticAttrs') expect(node.className).toBe('fixed')
      const text =
        display === 'a' || display === 'id' || flat
          ? value
          : [value, i + 2, i + 3, i + 4].join('-')
      expect(node.textContent).toBe(text)
    }
  }

  const updates: Workload['updates'] = {}
  // Mount outside the timed update so default factories run on every sample.
  function update(
    label: string,
    change: () => void,
    value: string,
    last = value,
  ) {
    let first: Element
    updates[label] = {
      beforeEach() {
        mount()
        first = hosts[0].querySelector('i')!
      },
      async run() {
        change()
        await nextTick()
      },
      afterEach() {
        const items = hosts[0].firstElementChild!.children
        expect(items.length).toBe(count)
        expect(items[0]).toBe(first)
        check(first, 0, value)
        check(items[count - 1], count - 1, last)
        reset()
      },
    }
  }
  if (updateRows) {
    for (const step of [10, 1]) {
      const changed = original.map((item, i) =>
        i % step === 0 ? { ...item, title: 'new ' + i } : item,
      )
      update(
        `update ${100 / step}%`,
        () => {
          if (name === 'reactive') {
            for (let i = 0; i < count; i += step)
              rows.value[i].title = 'new ' + i
          } else {
            rows.value = changed
          }
        },
        'new 0',
        changed[count - 1].title,
      )
    }
  } else if (name === 'keyonly') {
    const refreshed = original.map(item => ({ ...item }))
    update(
      'same-key refresh',
      () => {
        rows.value = refreshed
      },
      '0',
      String(count - 1),
    )
  } else {
    update(
      'broadcast',
      () => {
        theme.value++
      },
      flat ? '1-2-3' : name === 'unchanged' ? 'true' : '1',
    )
    if (flat) {
      update(
        'two props',
        () => {
          theme.value = 2
          second.value = 4
        },
        '2-4-3',
      )
    }
  }
  if (clear) {
    updates.clear = {
      beforeEach() {
        mount()
        expect(hosts[0].firstElementChild!.children.length).toBe(count)
      },
      async run() {
        rows.value = []
        await nextTick()
      },
      afterEach() {
        expect(hosts[0].firstElementChild!.children.length).toBe(0)
        reset()
      },
    }
  }
  return { mount, unmount, updates, count: count * hosts.length }
}

export function operations({
  mount,
  unmount,
  updates,
}: Workload): Workload['updates'] {
  return {
    mount: { run: mount, async: true, afterEach: unmount },
    // Skip tinybench's unmount probe, which runs without the hooks, and
    // include post-flush unmount work (onUnmounted / markUnmounted).
    unmount: {
      async run() {
        unmount()
        await nextTick()
      },
      async: true,
      beforeEach: mount,
    },
    ...updates,
  }
}

export async function measureHeap({
  mount,
  unmount,
  count,
}: Workload): Promise<{ perChild: number; retained: number }> {
  const session: CDPSession = cdp()
  async function used() {
    await session.send('HeapProfiler.collectGarbage')
    return (await session.send('Runtime.getHeapUsage')).usedSize
  }
  function median(samples: number[]) {
    samples.sort((a, b) => a - b)
    return Math.round((samples[3] + samples[4]) / 2)
  }
  const perChild: number[] = []
  const retained: number[] = []
  let before = await used()
  for (let i = -2; i < 8; i++) {
    await mount()
    const mounted = await used()
    unmount()
    const after = await used()
    if (i >= 0) {
      perChild.push((mounted - before) / count)
      retained.push(after - before)
    }
    before = after
  }
  return { perChild: median(perChild), retained: median(retained) }
}
function work(value: number) {
  let x = value | 0
  for (let i = 0; i < 400; i++) x = (Math.imul(x, 1664525) + 1013904223) | 0
  return value + (x === 0 ? 1000 : 0)
}

// Compile once with inline bindings, as in a production <script setup> SFC.
export function component(
  isVapor: boolean,
  template: string,
  props: ComponentPropsOptions,
  scope: Record<string, unknown> = {},
): { __vapor: boolean; props: ComponentPropsOptions; setup: any } {
  const bindingMetadata: Record<string, BindingTypes> = {}
  for (const key of Array.isArray(props) ? props : Object.keys(props)) {
    bindingMetadata[key] = BindingTypes.PROPS
  }
  for (const key in scope) {
    bindingMetadata[key] = isRef(scope[key])
      ? BindingTypes.SETUP_REF
      : BindingTypes.SETUP_CONST
  }
  const compile = isVapor ? compileVapor : compileDOM
  const { preamble, code } = compile(template, {
    mode: 'module',
    prefixIdentifiers: true,
    inline: true,
    hoistStatic: true,
    cacheHandlers: true,
    isProd: true,
    bindingMetadata,
  })
  const imports = preamble
    .replace(/\bimport {/g, 'const {')
    .replace(/ as _/g, ': _')
    .replace(/} from ['"]vue['"];?/g, '} = Vue;')
  // VDOM produces a render function, Vapor produces the setup body.
  const body = isVapor ? code : 'return ' + code
  const setup = new Function(
    'Vue',
    ...Object.keys(scope),
    `${imports}\nreturn function setup(__props) {${body}}`,
  )(Vue, ...Object.values(scope))
  return { __vapor: isVapor, props, setup }
}
