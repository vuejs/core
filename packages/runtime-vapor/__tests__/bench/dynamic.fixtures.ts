import { expect } from 'vite-plus/test'
import * as Vue from 'vue'
import { type Workload, component } from './component.fixtures'

const { nextTick, shallowRef } = Vue

interface DynamicFixture {
  template: string
  branches: number
  isElWrapper?: boolean
  expectTag: (branch: number) => string | null
  expectText?: (branch: number, title: string) => string
}

const fixtures: Record<string, DynamicFixture> = {
  ifElseElStatic: {
    template:
      '<div v-for="row in rows" :key="row.id"><span v-if="row.branch === 0">yes</span><b v-else>no</b></div>',
    branches: 2,
    isElWrapper: true,
    expectTag: b => (b === 0 ? 'SPAN' : 'B'),
    expectText: b => (b === 0 ? 'yes' : 'no'),
  },
  ifElseEl: {
    template:
      '<div v-for="row in rows" :key="row.id"><span v-if="row.branch === 0">{{ row.title }}</span><b v-else>{{ row.title }}</b></div>',
    branches: 2,
    isElWrapper: true,
    expectTag: b => (b === 0 ? 'SPAN' : 'B'),
  },
  ifToggleEl: {
    template:
      '<div v-for="row in rows" :key="row.id"><span v-if="row.branch === 0">{{ row.title }}</span></div>',
    branches: 2,
    isElWrapper: true,
    expectTag: b => (b === 0 ? 'SPAN' : null),
  },
  ifChainEl: {
    template:
      '<div v-for="row in rows" :key="row.id"><span v-if="row.branch === 0">{{ row.title }}</span><em v-else-if="row.branch === 1">{{ row.title }}</em><b v-else>{{ row.title }}</b></div>',
    branches: 3,
    isElWrapper: true,
    expectTag: b => (b === 0 ? 'SPAN' : b === 1 ? 'EM' : 'B'),
  },
  ifChainComp: {
    template:
      '<template v-for="row in rows" :key="row.id"><CompA v-if="row.branch === 0" :a="row.title" /><CompB v-else-if="row.branch === 1" :a="row.title" /><CompC v-else :a="row.title" /></template>',
    branches: 3,
    expectTag: b => (b === 0 ? 'I' : b === 1 ? 'B' : 'EM'),
  },
  // Keep last so enabling fragmentRefState does not affect earlier fixtures.
  dynamicComp: {
    template:
      '<component v-for="row in rows" :key="row.id" :is="row.branch === 0 ? CompA : CompB" :a="row.title" />',
    branches: 2,
    expectTag: b => (b === 0 ? 'I' : 'B'),
  },
}

export const dynamicFixtureNames: string[] = Object.keys(fixtures)

export function createDynamicFixture(
  name: string,
  mode: 'VDOM' | 'Vapor',
): Workload {
  const fixture = fixtures[name]
  const count = 2000
  const original = Array.from({ length: count }, (_, id) => ({
    id,
    title: 'task ' + id,
    branch: id % fixture.branches,
  }))
  const switched = original.map(item => ({
    ...item,
    branch: (item.branch + 1) % fixture.branches,
  }))
  const rows = shallowRef(original)
  const isVapor = mode === 'Vapor'
  const CompA = component(isVapor, '<i>{{ a }}</i>', ['a'])
  const CompB = component(isVapor, '<b>{{ a }}</b>', ['a'])
  const CompC = component(isVapor, '<em>{{ a }}</em>', ['a'])
  const App = component(isVapor, `<main>${fixture.template}</main>`, [], {
    CompA,
    CompB,
    CompC,
    rows,
  })
  const createApp = isVapor ? Vue.createVaporApp : Vue.createApp
  const host = document.createElement('div')
  let app: Vue.App | undefined

  function mount() {
    app = createApp(App)
    app.mount(host)
  }
  function unmount() {
    app!.unmount()
    app = undefined
  }
  function reset() {
    unmount()
    rows.value = original
  }
  function checkRow(
    container: Element,
    index: number,
    branch: number,
    title: string,
  ) {
    const tag = fixture.expectTag(branch)
    const el = fixture.isElWrapper
      ? container.children[index].firstElementChild
      : container.children[index]
    if (tag === null) {
      expect(el).toBeNull()
    } else {
      expect(el!.tagName).toBe(tag)
      expect(el!.textContent).toBe(
        fixture.expectText ? fixture.expectText(branch, title) : title,
      )
    }
  }

  const updates: Workload['updates'] = {
    switch: {
      beforeEach() {
        mount()
      },
      async run() {
        rows.value = switched
        await nextTick()
      },
      afterEach() {
        const main = host.firstElementChild!
        expect(main.children.length).toBe(count)
        checkRow(main, 0, switched[0].branch, switched[0].title)
        checkRow(
          main,
          count - 1,
          switched[count - 1].branch,
          switched[count - 1].title,
        )
        reset()
      },
    },
  }

  return { mount, unmount, updates, count }
}
