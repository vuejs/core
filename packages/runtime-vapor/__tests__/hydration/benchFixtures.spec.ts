import { createVaporSSRApp } from '../../src'
import {
  VueServerRenderer,
  compile,
  runtimeDom,
  runtimeVapor,
  stripAnchors,
} from '../_utils'
import { createHydrationFixtures } from '../bench/hydration.fixtures'
import { setupHydrationTest } from './_helpers'

setupHydrationTest()

const { fixtures, sources } = createHydrationFixtures({
  ...runtimeDom,
  ...runtimeVapor,
})

// The server-side twin of a fixture component: the same template and setup
// state compiled for SSR, with the components in the state swapped for their
// own twins.
function ssrTwin(comp: any, vapor: boolean): any {
  const { template, setupState, props, scopeId } = sources.get(comp)!
  const state: Record<string, any> = {}
  for (const key in setupState) {
    const value = setupState[key]
    state[key] = sources.has(value) ? ssrTwin(value, vapor) : value
  }
  const keys = Object.keys(state)
  const lines: string[] = []
  if (props) lines.push(`defineProps(${JSON.stringify(props)})`)
  if (keys.length) lines.push(`const { ${keys.join(', ')} } = _data`)
  if (!lines.length) lines.push('void 0')
  const scriptTag = vapor ? '<script setup vapor>' : '<script setup>'
  const styleTag = scopeId ? '<style scoped>.x{}</style>' : ''
  const ssrComp = compile(
    `${scriptTag}${lines.join('\n')}</script><template>${template}</template>${styleTag}`,
    state as any,
    {},
    {
      vapor,
      ssr: true,
      id: scopeId ? scopeId.replace(/^data-v-/, '') : 'x',
    },
  )
  if (scopeId) ssrComp.__scopeId = scopeId
  return ssrComp
}

function assertCleanHydration(
  html: string,
  createApp: (comp: any) => any,
  comp: any,
) {
  const container = document.createElement('div')
  container.innerHTML = html
  document.body.appendChild(container)
  const parsedHtml = container.innerHTML

  const app = createApp(comp)
  app.mount(container)

  // adoption reproduces the server markup, with only client-inserted
  // anchors added
  expect(stripAnchors(container.innerHTML)).toBe(stripAnchors(parsedHtml))
  expect(`Hydration node mismatch`).not.toHaveBeenWarned()
  expect(`Hydration children mismatch`).not.toHaveBeenWarned()
  expect(`Hydration text mismatch`).not.toHaveBeenWarned()
  expect(`Hydration attribute mismatch`).not.toHaveBeenWarned()
  expect(`Hydration style mismatch`).not.toHaveBeenWarned()
  app.unmount()
}

// The bench fixtures write their SSR markup by hand so the bench can run in a
// browser without @vue/compiler-sfc. A wrong shape would not fail the bench —
// it would quietly measure mismatch recovery instead of adoption. These guards
// keep both Vapor and VDOM shapes honest.
describe('bench fixtures hydrate cleanly', () => {
  for (const fixture of fixtures) {
    test(fixture.name, async () => {
      expect(fixture.html).toBe(
        await VueServerRenderer.renderToString(
          runtimeDom.createSSRApp(ssrTwin(fixture.comp, true)),
        ),
      )
      assertCleanHydration(fixture.html, createVaporSSRApp, fixture.comp)

      expect(fixture.html).toBe(
        await VueServerRenderer.renderToString(
          runtimeDom.createSSRApp(ssrTwin(fixture.comp, false)),
        ),
      )
      assertCleanHydration(
        fixture.html,
        runtimeDom.createSSRApp,
        fixture.vdomComp,
      )
    })
  }
})
