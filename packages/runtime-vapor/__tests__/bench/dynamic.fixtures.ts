import { expect } from 'vite-plus/test'
import * as Vue from 'vue'
import { type Workload, component } from './component.fixtures'

const { nextTick, shallowRef } = Vue

interface DynamicRow {
  id: number
  title: string
  owner: string
  desc: string
  tag: string
  statusText: string
  url: string
  branch: number
}

interface DynamicFixture {
  template: string
  branches: number
  checkRow: (rowEl: Element, row: DynamicRow) => void
}

const fixtures: Record<string, DynamicFixture> = {
  ifElseStatic: {
    template:
      '<div v-for="row in rows" :key="row.id" class="order-row"><span class="id">#{{ row.id }}</span><strong class="title">{{ row.title }}</strong><span class="owner">{{ row.owner }}</span><span v-if="row.branch === 0" class="badge ok"><i class="dot"></i>Active</span><span v-else class="badge off"><i class="dot"></i>Archived</span><a class="action" :href="row.url">View</a></div>',
    branches: 2,
    checkRow(el, row) {
      expect(el.querySelector('.title')!.textContent).toBe(row.title)
      const badge = el.querySelector('.badge')!
      expect(badge.classList.contains(row.branch === 0 ? 'ok' : 'off')).toBe(
        true,
      )
      expect(badge.textContent).toBe(row.branch === 0 ? 'Active' : 'Archived')
    },
  },
  ifElseDynamic: {
    template:
      '<div v-for="row in rows" :key="row.id" class="task-row"><span class="id">#{{ row.id }}</span><div v-if="row.branch === 0" class="view"><strong class="title">{{ row.title }}</strong><span class="meta">{{ row.owner }}</span></div><div v-else class="editing"><em class="flag">Editing</em><span class="draft">{{ row.title }}</span><small class="hint">{{ row.owner }}</small></div><a class="action" :href="row.url">Details</a></div>',
    branches: 2,
    checkRow(el, row) {
      if (row.branch === 0) {
        expect(el.querySelector('.view .title')!.textContent).toBe(row.title)
        expect(el.querySelector('.editing')).toBeNull()
      } else {
        expect(el.querySelector('.editing .draft')!.textContent).toBe(row.title)
        expect(el.querySelector('.view')).toBeNull()
      }
    },
  },
  ifToggleDetail: {
    template:
      '<article v-for="row in rows" :key="row.id" class="issue-row"><header class="head"><span class="id">#{{ row.id }}</span><strong class="title">{{ row.title }}</strong><span class="owner">{{ row.owner }}</span></header><div v-if="row.branch === 0" class="detail"><p class="desc">{{ row.desc }}</p><div class="meta"><span>Assignee: {{ row.owner }}</span><a :href="row.url">Open</a></div></div><footer class="foot"><small class="tag">{{ row.tag }}</small></footer></article>',
    branches: 2,
    checkRow(el, row) {
      expect(el.querySelector('.head .title')!.textContent).toBe(row.title)
      const detail = el.querySelector('.detail')
      if (row.branch === 0) {
        expect(detail).not.toBeNull()
        expect(detail!.querySelector('.desc')!.textContent).toBe(row.desc)
      } else {
        expect(detail).toBeNull()
      }
    },
  },
  ifChainStatus: {
    template:
      '<div v-for="row in rows" :key="row.id" class="order-row"><span class="id">#{{ row.id }}</span><strong class="title">{{ row.title }}</strong><span class="owner">{{ row.owner }}</span><span v-if="row.branch === 0" class="status ok"><b>✓</b> {{ row.statusText }}</span><span v-else-if="row.branch === 1" class="status warn"><b>!</b> {{ row.statusText }}</span><span v-else class="status err"><b>×</b> {{ row.statusText }}</span><a class="action" :href="row.url">Details</a></div>',
    branches: 3,
    checkRow(el, row) {
      expect(el.querySelector('.title')!.textContent).toBe(row.title)
      const status = el.querySelector('.status')!
      const cls = row.branch === 0 ? 'ok' : row.branch === 1 ? 'warn' : 'err'
      expect(status.classList.contains(cls)).toBe(true)
      expect(status.textContent).toContain(row.statusText)
    },
  },
  ifChainComp: {
    template:
      '<template v-for="row in rows" :key="row.id"><PostCard v-if="row.branch === 0" :title="row.title" :owner="row.owner" :desc="row.desc" :tag="row.tag" /><QuoteCard v-else-if="row.branch === 1" :title="row.title" :owner="row.owner" :desc="row.desc" :tag="row.tag" /><AlertCard v-else :title="row.title" :owner="row.owner" :desc="row.desc" :tag="row.tag" /></template>',
    branches: 3,
    checkRow(el, row) {
      const expectedTag =
        row.branch === 0 ? 'ARTICLE' : row.branch === 1 ? 'BLOCKQUOTE' : 'ASIDE'
      expect(el.tagName).toBe(expectedTag)
      expect(el.querySelector('.title')!.textContent).toBe(row.title)
      expect(el.querySelector('.body')!.textContent).toBe(row.desc)
    },
  },
  // Keep last so enabling fragmentRefState does not affect earlier fixtures.
  dynamicComp: {
    template:
      '<component v-for="row in rows" :key="row.id" :is="row.branch === 0 ? PostCard : QuoteCard" :title="row.title" :owner="row.owner" :desc="row.desc" :tag="row.tag" />',
    branches: 2,
    checkRow(el, row) {
      expect(el.tagName).toBe(row.branch === 0 ? 'ARTICLE' : 'BLOCKQUOTE')
      expect(el.querySelector('.title')!.textContent).toBe(row.title)
      expect(el.querySelector('.body')!.textContent).toBe(row.desc)
    },
  },
}

export const dynamicFixtureNames: string[] = Object.keys(fixtures)

const cardProps = ['title', 'owner', 'desc', 'tag']

export function createDynamicFixture(
  name: string,
  mode: 'VDOM' | 'Vapor',
): Workload {
  const fixture = fixtures[name]
  const count = 500
  const original: DynamicRow[] = Array.from({ length: count }, (_, id) => ({
    id,
    title: 'Task #' + id,
    owner: 'Owner ' + (id % 20),
    desc: 'Detailed description and notes for item #' + id,
    tag: 'v' + ((id % 3) + 1),
    statusText: 'State ' + id,
    url: '/items/' + id,
    branch: id % fixture.branches,
  }))
  const switch10 = original.map((item, i) =>
    i % 10 === 0
      ? { ...item, branch: (item.branch + 1) % fixture.branches }
      : item,
  )
  const switch100 = original.map(item => ({
    ...item,
    branch: (item.branch + 1) % fixture.branches,
  }))
  const data10 = original.map((item, i) =>
    i % 10 === 0
      ? {
          ...item,
          title: 'Updated #' + i,
          desc: 'Updated details for item #' + i,
          statusText: 'Updated ' + i,
        }
      : item,
  )

  const rows = shallowRef(original)
  const isVapor = mode === 'Vapor'
  const PostCard = component(
    isVapor,
    '<article class="post"><h3 class="title">{{ title }}</h3><p class="meta"><span>{{ owner }}</span><small>{{ tag }}</small></p><p class="body">{{ desc }}</p></article>',
    cardProps,
  )
  const QuoteCard = component(
    isVapor,
    '<blockquote class="quote"><p class="body">{{ desc }}</p><footer><strong class="title">{{ title }}</strong><span>{{ owner }}</span><small>{{ tag }}</small></footer></blockquote>',
    cardProps,
  )
  const AlertCard = component(
    isVapor,
    '<aside class="alert"><header><b class="tag">{{ tag }}</b><strong class="title">{{ title }}</strong></header><p class="body">{{ desc }}</p><small>{{ owner }}</small></aside>',
    cardProps,
  )
  const App = component(isVapor, `<main>${fixture.template}</main>`, [], {
    PostCard,
    QuoteCard,
    AlertCard,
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

  function makeUpdate(next: DynamicRow[]) {
    return {
      beforeEach() {
        mount()
      },
      async run() {
        rows.value = next
        await nextTick()
      },
      afterEach() {
        const main = host.firstElementChild!
        expect(main.children.length).toBe(count)
        fixture.checkRow(main.children[0], next[0])
        fixture.checkRow(main.children[count - 1], next[count - 1])
        reset()
      },
    }
  }

  const updates: Workload['updates'] = {
    'switch 10%': makeUpdate(switch10),
    'switch 100%': makeUpdate(switch100),
    'update 10%': makeUpdate(data10),
  }

  return { mount, unmount, updates, count }
}
