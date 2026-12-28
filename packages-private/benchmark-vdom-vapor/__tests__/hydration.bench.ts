import { describe, test } from 'vite-plus/test'
import * as Vue from 'vue'
import {
  type Workload,
  measureHeap,
  options,
} from '@vue/runtime-vapor/__tests__/bench/component.fixtures'
import {
  type HydrationFixture,
  createHydrationFixtures,
} from '@vue/runtime-vapor/__tests__/bench/hydration.fixtures'

function createHydrationWorkload(
  fixture: HydrationFixture,
  mode: 'VDOM' | 'Vapor',
): {
  prepare: () => void
  hydrate: () => void
  cleanup: () => void
  heapWorkload: Workload
} {
  const isVapor = mode === 'Vapor'
  const comp = isVapor ? fixture.comp : fixture.vdomComp
  const createSSRApp = isVapor ? Vue.createVaporSSRApp : Vue.createSSRApp

  const proto = document.createElement('div')
  proto.innerHTML = fixture.html

  let host: HTMLElement | undefined
  let app: Vue.App | undefined

  function prepare() {
    host = proto.cloneNode(true) as HTMLElement
    document.body.appendChild(host)
  }

  function hydrate() {
    app = createSSRApp(comp)
    app.mount(host!)
  }

  function cleanup() {
    app!.unmount()
    app = undefined
    host!.remove()
    host = undefined
  }

  const heapWorkload: Workload = {
    count: fixture.count,
    mount() {
      prepare()
      hydrate()
    },
    unmount: cleanup,
    updates: {},
  }

  return { prepare, hydrate, cleanup, heapWorkload }
}

const { fixtures } = createHydrationFixtures()

for (const fixture of fixtures) {
  describe(`hydration: ${fixture.name}`, () => {
    const vdom = createHydrationWorkload(fixture, 'VDOM')
    const vapor = createHydrationWorkload(fixture, 'Vapor')

    test('hydrate', async ({ bench }) => {
      await bench.compare(
        bench(
          'VDOM',
          { beforeEach: vdom.prepare, afterEach: vdom.cleanup },
          vdom.hydrate,
        ),
        bench(
          'Vapor',
          { beforeEach: vapor.prepare, afterEach: vapor.cleanup },
          vapor.hydrate,
        ),
        options,
      )
    })

    test('heap (bytes)', async ({ task }) => {
      task.meta.heap = {
        VDOM: await measureHeap(vdom.heapWorkload),
        Vapor: await measureHeap(vapor.heapWorkload),
      }
      console.info(task.meta.heap)
    })
  })
}
