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
const rowBindings = `:a="row.title" ${tail}`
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

const fourFieldRow =
  '<article class="row"><strong class="title">{{ a }}</strong><span class="meta">Score: {{ b }}</span><span class="meta">Rank: {{ c }}</span><em class="badge">{{ d }}</em></article>'

interface Fixture {
  bindings: string
  props?: ComponentPropsOptions
  childTemplate?: string
  plainListTemplate?: string
  slot?: string
  updateRows?: boolean
  clear?: boolean
}

const fixtures: Record<string, Fixture> = {
  // Plain-element v-for data table (no child component per row).
  elTable: {
    bindings: '',
    plainListTemplate:
      '<table class="data-table"><tbody><tr v-for="row in rows" :key="row.id" :class="{ active: row.active }"><td class="id">#{{ row.id }}</td><td class="title"><strong class="name">{{ row.title }}</strong><small class="sub">Item {{ row.b }}</small></td><td class="score">{{ row.c }}</td><td class="badge"><span>{{ row.d }}</span></td><td class="actions"><a :href="row.url">View</a></td></tr></tbody></table>',
    updateRows: true,
    clear: true,
  },
  single: {
    bindings: ':a="row.title"',
    props: ['a'],
    childTemplate:
      '<article class="card"><strong class="title">{{ a }}</strong><span class="meta">Open</span><a class="action" href="#view">Details</a></article>',
    updateRows: true,
  },
  rowcomp: {
    bindings: ':a="row.title" :b="1" c="ops"',
    props: ['a', 'b', 'c'],
    childTemplate:
      '<article class="row"><strong class="title">{{ a }}</strong><span class="priority">P{{ b }}</span><span class="cat">{{ c }}</span></article>',
    updateRows: true,
    clear: true,
  },
  keyonly: {
    bindings: ':id="row.id"',
    props: ['id'],
    childTemplate:
      '<article class="item"><span class="id">#{{ id }}</span><span class="label">Static entry</span><a href="#item">Open</a></article>',
    clear: true,
  },
  multi: { bindings: rowBindings, updateRows: true },
  'mixed 10': {
    bindings: Object.keys(mixedProps)
      .map(key => `:${key}="row.${key}"`)
      .join(' '),
    props: mixedProps,
    childTemplate:
      '<article class="card" :class="{ active, disabled: !enabled }"><header class="head"><h4 class="title">{{ title }}</h4><p class="sub">{{ subtitle }}</p></header><div class="owners"><span class="user">U{{ user.id }}</span><span class="team">T{{ team.id }}</span></div><div class="metrics"><span class="score">{{ score }}</span><span class="limit">/{{ limit }}</span></div><footer class="tags"><span class="tag">{{ tags[0] }}</span><span class="label">{{ labels[0] }}</span></footer></article>',
    updateRows: true,
  },
  reactive: { bindings: rowBindings, updateRows: true },
  spread: {
    bindings: 'v-bind="row"',
    childTemplate:
      '<article class="row"><strong class="title">{{ title }}</strong><span class="meta">Score: {{ b }}</span><span class="meta">Rank: {{ c }}</span><em class="badge">{{ d }}</em></article>',
    updateRows: true,
  },
  broadcast: { bindings: shared },
  last: { bindings: `${tail} :a="theme"` },
  attrs: {
    bindings: ':data-n="theme" :data-b="row.b" :data-c="row.c" :data-d="row.d"',
    props: [],
    childTemplate:
      '<article class="card"><h4 class="title">Item</h4><p class="desc">Fallthrough attrs host</p><span class="meta">Active</span></article>',
  },
  staticAttrs: {
    bindings: ':a="row.title" class="fixed" data-role="row"',
    props: ['a'],
    childTemplate:
      '<article class="row"><strong class="title">{{ a }}</strong><span class="meta">Active</span><a href="#open">Open</a></article>',
    updateRows: true,
    clear: true,
  },
  defaults: {
    bindings: ':a="theme" :b="row.b" :c="row.c" :d="row.optD"',
    props: { a: Number, ...fields, enabled: Boolean },
    childTemplate:
      '<article class="row" :class="{ enabled }"><strong class="title">{{ a }}</strong><span class="meta">{{ b }}</span><span class="meta">{{ c }}</span><em class="badge">{{ d }}</em></article>',
  },
  boolean: {
    bindings: `:a="theme ? '' : false" ${tail}`,
    props: { a: Boolean, ...fields },
    childTemplate:
      '<article class="row" :class="{ active: a }"><strong class="title">{{ a ? 1 : 0 }}</strong><span class="meta">{{ b }}</span><span class="meta">{{ c }}</span><em class="badge">{{ d }}</em></article>',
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
    childTemplate:
      '<article class="row" :class="{ active: isActive }"><strong class="title">{{ isActive ? 1 : 0 }}</strong><span class="meta">{{ b }}</span><span class="meta">{{ c }}</span><em class="badge">{{ d }}</em></article>',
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
    childTemplate:
      '<article class="row" :class="{ hidden, able }"><strong class="title">{{ a }}</strong><span class="meta">{{ b }}-{{ first }}</span><span class="meta">{{ c }}-{{ second }}</span><em class="badge">{{ d }}-{{ third }}</em></article>',
  },
  expensive: {
    bindings:
      ':a="work(theme)" :b="work(row.b)" :c="work(row.c)" :d="work(row.d)"',
  },
  unread: {
    bindings: ':a="theme" :b="work(row.b)" :c="work(row.c)" :d="work(row.d)"',
    childTemplate:
      '<article class="compact-row"><strong class="title">{{ a }}</strong><span class="meta">Compact</span><a href="#open">Open</a></article>',
  },
  unchanged: { bindings: `:a="theme >= 0" ${tail}` },
  siblings: {
    bindings: ':a="theme" :b="second" :c="third"',
    props: ['a', 'b', 'c'],
    childTemplate:
      '<section class="widget"><h4 class="title">{{ a }}</h4><span class="val">{{ b }}</span><small class="unit">{{ c }}</small></section>',
  },
  // Keep last so enabling slot flags does not affect non-slot fixtures in the same run.
  slotted: {
    bindings: ':a="row.title"',
    props: ['a'],
    childTemplate:
      '<section class="panel"><header class="head"><strong class="title">{{ a }}</strong></header><div class="body"><slot /></div><footer class="foot"><small>Ready</small></footer></section>',
    slot: '<span class="metric">Score: {{ row.b }}</span><a class="link" :href="row.url">Details</a>',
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
    childTemplate = fourFieldRow,
    plainListTemplate,
    slot,
    updateRows,
    clear,
  } = fixture
  const flat = name === 'siblings'
  const mixed = name === 'mixed 10'
  const count = flat ? 50 : 500
  const bodyTemplate = plainListTemplate
    ? plainListTemplate
    : flat
      ? `<Child ${bindings} />`.repeat(count)
      : slot
        ? `<Child v-for="row in rows" :key="row.id" ${bindings}>${slot}</Child>`
        : `<Child v-for="row in rows" :key="row.id" ${bindings} />`
  const original = Array.from({ length: count }, (_, id) => {
    const title = 'task ' + id
    const base = {
      id,
      title,
      b: id + 2,
      c: id + 3,
      d: id + 4,
      optD: id < count / 2 ? undefined : id + 4,
      active: id % 2 === 1,
      url: '/items/' + id,
    }
    if (!mixed) return base
    const useDefaults = id < count / 2
    return {
      ...base,
      subtitle: useDefaults ? undefined : 'note ' + id,
      user: { id },
      team: useDefaults ? undefined : { id: id + 1 },
      score: id + 2,
      limit: useDefaults ? undefined : id + 3,
      enabled: useDefaults ? undefined : false,
      tags: [id + 4],
      labels: useDefaults ? undefined : [id + 5],
    }
  })
  const rows = name === 'reactive' ? ref(original) : shallowRef(original)
  const theme = shallowRef(0)
  const second = shallowRef(2)
  const isVapor = mode === 'Vapor'
  const scope: Record<string, unknown> = {
    rows,
    theme,
    second,
    third: shallowRef(3),
    work,
  }
  if (!plainListTemplate) {
    scope.Child = component(isVapor, childTemplate, props)
  }
  const App = component(isVapor, `<main>${bodyTemplate}</main>`, [], scope)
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
  function getListContainer(host: HTMLElement): Element {
    const main = host.firstElementChild!
    return plainListTemplate ? main.querySelector('tbody')! : main
  }
  function check(node: Element, i: number, value: string) {
    if (name === 'attrs') {
      expect(node.getAttribute('data-n')).toBe(value)
      expect(node.getAttribute('data-b')).toBe(String(i + 2))
    } else if (mixed) {
      const useDefaults = i < count / 2
      expect(node.querySelector('.title')!.textContent).toBe(value)
      expect(node.querySelector('.sub')!.textContent).toBe(
        useDefaults ? 'none' : 'note ' + i,
      )
      expect(node.querySelector('.team')!.textContent).toBe(
        'T' + (useDefaults ? -1 : i + 1),
      )
      expect(node.querySelector('.limit')!.textContent).toBe(
        '/' + (useDefaults ? 100 : i + 3),
      )
      expect(node.classList.contains('active')).toBe(i % 2 === 1)
      expect(node.classList.contains('disabled')).toBe(!useDefaults)
      expect(node.querySelector('.label')!.textContent).toBe(
        String(useDefaults ? 0 : i + 5),
      )
    } else if (plainListTemplate) {
      expect(node.querySelector('.name')!.textContent).toBe(value)
      expect(node.querySelector('.id')!.textContent).toBe('#' + i)
      expect(node.classList.contains('active')).toBe(i % 2 === 1)
    } else if (slot) {
      expect(node.querySelector('.title')!.textContent).toBe(value)
      expect(node.querySelector('.metric')!.textContent).toBe(`Score: ${i + 2}`)
    } else if (name === 'keyonly') {
      expect(node.querySelector('.id')!.textContent).toBe('#' + value)
    } else if (name === 'rowcomp') {
      expect(node.querySelector('.title')!.textContent).toBe(value)
      expect(node.querySelector('.priority')!.textContent).toBe('P1')
      expect(node.querySelector('.cat')!.textContent).toBe('ops')
    } else if (name === 'staticAttrs') {
      expect(node.classList.contains('fixed')).toBe(true)
      expect(node.getAttribute('data-role')).toBe('row')
      expect(node.querySelector('.title')!.textContent).toBe(value)
    } else if (name === 'defaults') {
      expect(node.querySelector('.title')!.textContent).toBe(value)
      expect(node.querySelector('.badge')!.textContent).toBe(
        String(i < count / 2 ? 10 : i + 4),
      )
      expect(node.classList.contains('enabled')).toBe(false)
    } else if (name === 'omitted') {
      expect(node.querySelector('.title')!.textContent).toBe(value)
      expect(node.querySelector('.badge')!.textContent).toBe(`${i + 4}-3`)
    } else if (name === 'boolean' || name === 'alias') {
      expect(node.classList.contains('active')).toBe(true)
      expect(node.querySelector('.title')!.textContent).toBe(value)
      expect(node.querySelector('.badge')!.textContent).toBe(String(i + 4))
    } else if (flat) {
      const [a, b, c] = value.split('-')
      expect(node.querySelector('.title')!.textContent).toBe(a)
      expect(node.querySelector('.val')!.textContent).toBe(b)
      expect(node.querySelector('.unit')!.textContent).toBe(c)
    } else {
      expect(node.querySelector('.title')!.textContent).toBe(value)
      const badge = node.querySelector('.badge')
      if (badge) expect(badge.textContent).toBe(String(i + 4))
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
        first = getListContainer(hosts[0]).firstElementChild!
      },
      async run() {
        change()
        await nextTick()
      },
      afterEach() {
        const items = getListContainer(hosts[0]).children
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
        expect(getListContainer(hosts[0]).children.length).toBe(count)
      },
      async run() {
        rows.value = []
        await nextTick()
      },
      afterEach() {
        expect(getListContainer(hosts[0]).children.length).toBe(0)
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
