import {
  createComponent,
  createVaporApp,
  defineVaporComponent,
  vaporInteropPlugin,
} from '../../src'
import { createTextNode } from '../../src/dom/node'
import {
  createApp,
  nextTick,
  onServerPrefetch,
  ref,
  useId,
} from '@vue/runtime-dom'
import { compile } from '../_utils'

function renderToHtml(component: any, configure?: (app: any) => void): string {
  const root = document.createElement('div')
  const app = createVaporApp(component)
  configure?.(app)
  app.mount(root)
  const html = root.innerHTML
  app.unmount()
  return html
}

const BasicComponentWithUseId = defineVaporComponent({
  setup() {
    const id1 = useId()
    const id2 = useId()
    return createTextNode(`${id1} ${id2}`)
  },
})

describe('useId', () => {
  test('basic', () => {
    expect(renderToHtml(BasicComponentWithUseId)).toBe('v-0 v-1')
  })

  test('with config.idPrefix', () => {
    expect(
      renderToHtml(BasicComponentWithUseId, app => {
        app.config.idPrefix = 'foo'
      }),
    ).toBe('foo-0 foo-1')
  })

  test('nested sync components share app id sequence', () => {
    const Child = defineVaporComponent({
      setup() {
        const id1 = useId()
        const id2 = useId()
        return createTextNode(`${id1} ${id2}`)
      },
    })

    const Parent = defineVaporComponent({
      setup() {
        const id1 = useId()
        const id2 = useId()
        return [
          createTextNode(`${id1} ${id2} `),
          createComponent(Child),
          createTextNode(' '),
          createComponent(Child),
        ]
      },
    })

    expect(renderToHtml(Parent)).toBe('v-0 v-1 v-2 v-3 v-4 v-5')
  })

  test('a component with serverPrefetch is the boundary of its children', () => {
    const SPOne = defineVaporComponent({
      setup() {
        onServerPrefetch(() => {})
        return createComponent(BasicComponentWithUseId)
      },
    })
    const SPTwo = defineVaporComponent({
      setup() {
        return createComponent(BasicComponentWithUseId)
      },
    })
    const Parent = defineVaporComponent({
      setup() {
        const id1 = useId()
        const id2 = useId()
        return [
          createTextNode(`${id1} ${id2} `),
          createComponent(SPOne),
          createTextNode(' '),
          createComponent(SPTwo),
        ]
      },
    })

    expect(renderToHtml(Parent)).toBe(
      'v-0 v-1 ' + // root
        'v-0-0 v-0-1 ' + // below the serverPrefetch boundary
        'v-2 v-3',
    )
  })
})

// TODO: Enable these after VaporSuspense and related async SSR paths are ready.
// The remaining runtime-core useId cases rely on async boundaries, serverPrefetch,
// or Suspense-driven ordering, so keep them as references for the later Vapor port.
//
// type FactoryRes = [App, Promise<any>[]]
// type TestCaseFactory = () => FactoryRes | Promise<FactoryRes>
//
// async function runOnClient(factory: TestCaseFactory) {
//   const [app, deps] = await factory()
//   const root = document.createElement('div')
//   app.mount(root)
//   await Promise.all(deps)
//   await promiseWithDelay(null, 0)
//   return root.innerHTML
// }
//
// async function runOnServer(factory: TestCaseFactory) {
//   const [app, _] = await factory()
//   return (await renderToString(app))
//     .replace(/<!--[\[\]]-->/g, '') // remove fragment wrappers
//     .trim()
// }
//
// async function getOutput(factory: TestCaseFactory) {
//   const clientResult = await runOnClient(factory)
//   const serverResult = await runOnServer(factory)
//   expect(serverResult).toBe(clientResult)
//   return clientResult
// }
//
// function promiseWithDelay(res: any, delay: number) {
//   return new Promise<any>(r => {
//     setTimeout(() => r(res), delay)
//   })
// }
//
// test('async component', async () => {
//   const factory = (
//     delay1: number,
//     delay2: number,
//   ): ReturnType<TestCaseFactory> => {
//     const p1 = promiseWithDelay(BasicComponentWithUseId, delay1)
//     const p2 = promiseWithDelay(BasicComponentWithUseId, delay2)
//     const AsyncOne = defineAsyncComponent(() => p1)
//     const AsyncTwo = defineAsyncComponent(() => p2)
//     const app = createApp({
//       setup() {
//         const id1 = useId()
//         const id2 = useId()
//         return () => [id1, ' ', id2, ' ', h(AsyncOne), ' ', h(AsyncTwo)]
//       },
//     })
//     return [app, [p1, p2]]
//   }
//
//   const expected =
//     'v-0 v-1 ' + // root
//     'v-0-0 v-0-1 ' + // inside first async subtree
//     'v-1-0 v-1-1' // inside second async subtree
//   // assert different async resolution order does not affect id stable-ness
//   expect(await getOutput(() => factory(0, 16))).toBe(expected)
//   expect(await getOutput(() => factory(16, 0))).toBe(expected)
// })
//
// test('serverPrefetch', async () => {
//   const factory = (
//     delay1: number,
//     delay2: number,
//   ): ReturnType<TestCaseFactory> => {
//     const p1 = promiseWithDelay(null, delay1)
//     const p2 = promiseWithDelay(null, delay2)
//
//     const SPOne = defineComponent({
//       async serverPrefetch() {
//         await p1
//       },
//       render() {
//         return h(BasicComponentWithUseId)
//       },
//     })
//
//     const SPTwo = defineComponent({
//       async serverPrefetch() {
//         await p2
//       },
//       render() {
//         return h(BasicComponentWithUseId)
//       },
//     })
//
//     const app = createApp({
//       setup() {
//         const id1 = useId()
//         const id2 = useId()
//         return () => [id1, ' ', id2, ' ', h(SPOne), ' ', h(SPTwo)]
//       },
//     })
//     return [app, [p1, p2]]
//   }
//
//   const expected =
//     'v-0 v-1 ' + // root
//     'v-0-0 v-0-1 ' + // inside first async subtree
//     'v-1-0 v-1-1' // inside second async subtree
//   // assert different async resolution order does not affect id stable-ness
//   expect(await getOutput(() => factory(0, 16))).toBe(expected)
//   expect(await getOutput(() => factory(16, 0))).toBe(expected)
// })
//
// test('async setup()', async () => {
//   const factory = (
//     delay1: number,
//     delay2: number,
//   ): ReturnType<TestCaseFactory> => {
//     const p1 = promiseWithDelay(null, delay1)
//     const p2 = promiseWithDelay(null, delay2)
//
//     const ASOne = defineComponent({
//       async setup() {
//         await p1
//         return {}
//       },
//       render() {
//         return h(BasicComponentWithUseId)
//       },
//     })
//
//     const ASTwo = defineComponent({
//       async setup() {
//         await p2
//         return {}
//       },
//       render() {
//         return h(BasicComponentWithUseId)
//       },
//     })
//
//     const app = createApp({
//       setup() {
//         const id1 = useId()
//         const id2 = useId()
//         return () =>
//           h(Suspense, null, {
//             default: h('div', [id1, ' ', id2, ' ', h(ASOne), ' ', h(ASTwo)]),
//           })
//       },
//     })
//     return [app, [p1, p2]]
//   }
//
//   const expected =
//     '<div>' +
//     'v-0 v-1 ' + // root
//     'v-0-0 v-0-1 ' + // inside first async subtree
//     'v-1-0 v-1-1' + // inside second async subtree
//     '</div>'
//   // assert different async resolution order does not affect id stable-ness
//   expect(await getOutput(() => factory(0, 16))).toBe(expected)
//   expect(await getOutput(() => factory(16, 0))).toBe(expected)
// })
//
// test('deep nested', async () => {
//   const factory = (): ReturnType<TestCaseFactory> => {
//     const p = Promise.resolve()
//     const One = {
//       async setup() {
//         const id = useId()
//         await p
//         return () => [id, ' ', h(Two), ' ', h(Three)]
//       },
//     }
//     const Two = {
//       async setup() {
//         const id = useId()
//         await p
//         return () => [id, ' ', h(Three), ' ', h(Three)]
//       },
//     }
//     const Three = {
//       async setup() {
//         const id = useId()
//         return () => id
//       },
//     }
//     const app = createApp({
//       setup() {
//         return () =>
//           h(Suspense, null, {
//             default: h(One),
//           })
//       },
//     })
//     return [app, [p]]
//   }
//
//   const expected =
//     'v-0 ' + // One
//     'v-0-0 ' + // Two
//     'v-0-0-0 v-0-0-1 ' + // Three + Three nested in Two
//     'v-0-1' // Three after Two
//   // assert different async resolution order does not affect id stable-ness
//   expect(await getOutput(() => factory())).toBe(expected)
//   expect(await getOutput(() => factory())).toBe(expected)
// })
//
// test('async component inside async setup, already resolved', async () => {
//   const factory = async (
//     delay1: number,
//     delay2: number,
//   ): Promise<FactoryRes> => {
//     const p1 = promiseWithDelay(null, delay1)
//     const p2 = promiseWithDelay(BasicComponentWithUseId, delay2)
//     const AsyncInner = defineAsyncComponent(() => p2)
//
//     const AsyncSetup = defineComponent({
//       async setup() {
//         await p1
//         return {}
//       },
//       render() {
//         return h(AsyncInner)
//       },
//     })
//
//     const app = createApp({
//       setup() {
//         const id1 = useId()
//         const id2 = useId()
//         return () =>
//           h(Suspense, null, {
//             default: h('div', [id1, ' ', id2, ' ', h(AsyncSetup)]),
//           })
//       },
//     })
//
//     // the async component may have already been resolved
//     await AsyncInner.__asyncLoader()
//     return [app, [p1, p2]]
//   }
//
//   const expected =
//     '<div>' +
//     'v-0 v-1 ' + // root
//     'v-0-0-0 v-0-0-1' + // async component inside async setup
//     '</div>'
//   // assert different async resolution order does not affect id stable-ness
//   expect(await getOutput(async () => factory(0, 16))).toBe(expected)
//   expect(await getOutput(() => factory(16, 0))).toBe(expected)
// })

// As in vdom, a call counts with the component whose template it is written
// in, whenever it runs: slot content with the slot's author, a fallback with
// the component rendering the outlet. `Outlet` is a `useId` boundary of its
// own, so a call counted with the wrong one shows in the id.
describe('useId owner parity with vdom', () => {
  const sfc = (template: string, boundary = false) => `<script setup>
    import { onServerPrefetch, useId } from 'vue'
    const data = _data
    const components = _components
    ${boundary ? 'onServerPrefetch(() => {})' : ''}
  </script>
  <template>
    ${template}
  </template>`
  const Outlet = sfc(
    `<div>
      <slot />
    </div>`,
    true,
  )
  const Prop = `<script setup>
    defineProps(['id'])
  </script>
  <template>
    <b :id="id" />
  </template>`
  const Forward = sfc(
    `<components.Outlet>
      <slot />
    </components.Outlet>`,
    true,
  )
  const FallbackOutlet = sfc(
    `<div>
      <slot>
        <b :id="useId()" />
      </slot>
    </div>`,
    true,
  )

  type Cell = {
    // compiled in order, the last one is the root
    srcs: Record<string, string>
    // the id of `<b>` after mount and after `act`
    ids: string[]
    data?: Record<string, unknown>
    act?: (data: any) => void
  }
  const cells: Record<string, Cell> = {
    'slot content': {
      srcs: {
        Outlet,
        App: sfc(
          `<components.Outlet>
            <b :id="useId()" />
          </components.Outlet>`,
        ),
      },
      ids: ['v-0'],
    },
    'a slot branch rendered after mount': {
      srcs: {
        Outlet,
        App: sfc(
          `<components.Outlet>
            <b v-if="data.show" :id="useId()" />
          </components.Outlet>`,
        ),
      },
      data: { show: false },
      act: data => (data.show = true),
      ids: ['', 'v-0'],
    },
    'a slot list item added after mount': {
      srcs: {
        Outlet,
        App: sfc(
          `<components.Outlet>
            <b v-for="n in data.list" :key="n" :id="useId()" />
          </components.Outlet>`,
        ),
      },
      data: { list: [] },
      act: data => data.list.push(1),
      ids: ['', 'v-0'],
    },
    'a slot binding evaluated again': {
      srcs: {
        Outlet,
        App: sfc(
          `<components.Outlet>
            <b :id="data.prefix + useId()" />
          </components.Outlet>`,
        ),
      },
      data: { prefix: '' },
      act: data => (data.prefix = 'x'),
      ids: ['v-0', 'xv-1'],
    },
    'a prop of a component in a slot': {
      srcs: {
        Prop,
        Outlet,
        App: sfc(
          `<components.Outlet>
            <components.Prop :id="data.prefix + useId()" />
          </components.Outlet>`,
        ),
      },
      data: { prefix: '' },
      act: data => (data.prefix = 'x'),
      ids: ['v-0', 'xv-1'],
    },
    'a prop of a component in a slot branch rendered after mount': {
      srcs: {
        Prop,
        Outlet,
        App: sfc(
          `<components.Outlet>
            <components.Prop v-if="data.show" :id="useId()" />
          </components.Outlet>`,
        ),
      },
      data: { show: false },
      act: data => (data.show = true),
      ids: ['', 'v-0'],
    },
    'the setup of a component in a slot': {
      srcs: {
        Item: `<script setup>
          import { useId } from 'vue'
          const id = useId()
        </script>
        <template>
          <b :id="id" />
        </template>`,
        Outlet,
        App: sfc(
          `<components.Outlet>
            <components.Item v-if="data.show" />
          </components.Outlet>`,
        ),
      },
      data: { show: false },
      act: data => (data.show = true),
      ids: ['', 'v-0-0'],
    },
    'a dynamic slot': {
      srcs: {
        Outlet,
        App: sfc(
          `<components.Outlet>
            <template #[data.name]>
              <b :id="useId()" />
            </template>
          </components.Outlet>`,
        ),
      },
      data: { name: 'default' },
      ids: ['v-0'],
    },
    'a scoped slot branch rendered after mount': {
      srcs: {
        Outlet: sfc(
          `<div>
            <slot :n="1" />
          </div>`,
          true,
        ),
        App: sfc(
          `<components.Outlet v-slot="props">
            <b v-if="data.show" :id="useId()" />
          </components.Outlet>`,
        ),
      },
      data: { show: false },
      act: data => (data.show = true),
      ids: ['', 'v-0'],
    },
    'a forwarded slot': {
      srcs: {
        Outlet,
        Forward,
        App: sfc(
          `<components.Forward>
            <b :id="useId()" />
          </components.Forward>`,
        ),
      },
      ids: ['v-0'],
    },
    'a forwarded slot branch rendered after mount': {
      srcs: {
        Outlet,
        Forward,
        App: sfc(
          `<components.Forward>
            <b v-if="data.show" :id="useId()" />
          </components.Forward>`,
        ),
      },
      data: { show: false },
      act: data => (data.show = true),
      ids: ['', 'v-0'],
    },
    'deferred teleport children in a slot': {
      srcs: {
        Outlet,
        App: sfc(
          `<components.Outlet>
            <Teleport to="body" defer>
              <b :id="useId()" />
            </Teleport>
          </components.Outlet>`,
        ),
      },
      ids: ['v-0'],
    },
    'a slot fallback': {
      srcs: {
        Outlet: FallbackOutlet,
        App: sfc(
          `<components.Outlet>
            <i v-if="data.show" />
          </components.Outlet>`,
        ),
      },
      data: { show: false },
      ids: ['v-0-0'],
    },
    'a slot fallback rendered after mount': {
      srcs: {
        Outlet: FallbackOutlet,
        App: sfc(
          `<components.Outlet>
            <i v-if="data.show" />
          </components.Outlet>`,
        ),
      },
      data: { show: true },
      act: data => (data.show = false),
      ids: ['', 'v-0-0'],
    },
    'the own template of a boundary': {
      srcs: {
        Outlet: sfc(`<b :id="data.prefix + useId()" />`, true),
        App: sfc(`<components.Outlet />`),
      },
      data: { prefix: '' },
      act: data => (data.prefix = 'x'),
      ids: ['v-0-0', 'xv-0-1'],
    },
    // its setup counts with the parent, as on the server, wherever the
    // boundary is registered
    'the template of a boundary whose setup rendered its slot': {
      srcs: {
        Outlet: `<script setup>
          import { onServerPrefetch, useId, useSlots } from 'vue'
          onServerPrefetch(() => {})
          useSlots().default()
          const id = useId()
        </script>
        <template>
          <b :id="id + ' ' + useId()" />
        </template>`,
        App: sfc(
          `<components.Outlet>
            <i :class="data.name" />
          </components.Outlet>`,
        ),
      },
      ids: ['v-0 v-0-0'],
    },
    'the template of a boundary registered after its setup rendered its slot': {
      srcs: {
        Outlet: `<script setup>
          import { onServerPrefetch, useId, useSlots } from 'vue'
          useSlots().default()
          onServerPrefetch(() => {})
          const id = useId()
        </script>
        <template>
          <b :id="id + ' ' + useId()" />
        </template>`,
        App: sfc(
          `<components.Outlet>
            <i :class="data.name" />
          </components.Outlet>`,
        ),
      },
      ids: ['v-0 v-0-0'],
    },
    'a prop in the own template of a boundary': {
      srcs: {
        Prop,
        Outlet: sfc(`<components.Prop :id="data.prefix + useId()" />`, true),
        App: sfc(`<components.Outlet />`),
      },
      data: { prefix: '' },
      act: data => (data.prefix = 'x'),
      ids: ['v-0-0', 'xv-0-1'],
    },
  }

  // which components are vapor
  const modes: Record<string, (name: string) => boolean> = {
    vdom: () => false,
    vapor: () => true,
    'vapor in a vdom outlet': name => name !== 'Outlet',
    'vdom in a vapor outlet': name => name === 'Outlet',
    'vdom components in vapor': name => name !== 'Prop' && name !== 'Item',
  }

  for (const mode in modes) {
    describe(mode, () => {
      for (const name in cells) {
        const cell = cells[name]
        // the same components as in the vapor mode
        if (mode !== 'vapor' && Object.keys(cell.srcs).every(modes[mode])) {
          continue
        }
        test(name, async () => {
          const data = ref<any>(structuredClone(cell.data || {}))
          const components: Record<string, any> = {}
          for (const component in cell.srcs) {
            components[component] = compile(
              cell.srcs[component],
              data,
              components,
              { vapor: modes[mode](component) },
            )
          }
          const root = document.createElement('div')
          document.body.appendChild(root)
          const app = (modes[mode]('App') ? createVaporApp : createApp)(
            components.App,
          )
          app.use(vaporInteropPlugin).mount(root)
          const read = () => {
            const el = document.body.querySelector('b')
            return el ? el.id : ''
          }
          const ids = [read()]
          if (cell.act) {
            cell.act(data.value)
            await nextTick()
            ids.push(read())
          }
          app.unmount()
          root.remove()
          expect(ids).toEqual(cell.ids)
        })
      }
    })
  }
})
