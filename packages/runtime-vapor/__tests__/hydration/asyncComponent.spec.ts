import { createVaporSSRApp, defineVaporAsyncComponent } from '../../src'
import {
  type HydrationStrategy,
  defineAsyncComponent,
  defineComponent,
  h,
  hydrateOnIdle,
  hydrateOnInteraction,
  nextTick,
  ref,
} from '@vue/runtime-dom'
import { VueServerRenderer, compile, runtimeDom, runtimeVapor } from '../_utils'
import { getAsyncWrapperInner } from '../../src/asyncComponentState'
import {
  compileVaporComponent,
  formatHtml,
  mountWithHydration,
  setupHydrationTest,
  triggerEvent,
} from './_helpers'

setupHydrationTest()

describe('Vapor Mode hydration', () => {
  describe('async component', async () => {
    test('async component', async () => {
      const data = ref({
        spy: vi.fn(),
      })

      const compCode = `<button @click="data.spy">hello!</button>`
      const SSRComp = compileVaporComponent(compCode, data, undefined, true)
      let serverResolve: any
      // use defineAsyncComponent in SSR
      let AsyncComp = defineAsyncComponent(
        () =>
          new Promise(r => {
            serverResolve = r
          }),
      )
      const appCode = `hello<components.AsyncComp/>world`
      const SSRApp = compileVaporComponent(appCode, data, { AsyncComp }, true)

      // server render
      const htmlPromise = VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRApp),
      )
      serverResolve(SSRComp)
      const html = await htmlPromise
      expect(html).toMatchInlineSnapshot(
        `"<!--[$-->hello<button>hello!</button>world<!--]-->"`,
      )

      // hydration
      let clientResolve: any
      AsyncComp = defineVaporAsyncComponent(
        () =>
          new Promise(r => {
            clientResolve = r
          }),
      ) as any

      const Comp = compileVaporComponent(compCode, data)
      const App = compileVaporComponent(appCode, data, { AsyncComp })

      const container = document.createElement('div')
      container.innerHTML = html
      document.body.appendChild(container)
      createVaporSSRApp(App).mount(container)

      // hydration not complete yet
      triggerEvent('click', container.querySelector('button')!)
      expect(data.value.spy).not.toHaveBeenCalled()

      // resolve
      clientResolve(Comp)
      await new Promise(r => setTimeout(r))

      // should be hydrated now
      triggerEvent('click', container.querySelector('button')!)
      expect(data.value.spy).toHaveBeenCalled()
    })

    // the parent's range and the inner component's open back to back: each
    // takes its own, the deferred render the inner one whole
    describe('as the first root of its parent, with multiple roots', () => {
      const innerCode = `
        <span>one</span>
        <b>{{ data.msg }}</b>
      `

      async function render(
        hostCode: string,
        appCode: string,
        makeAsyncComp: (Comp: any) => any,
        inner = innerCode,
      ) {
        const data = ref({ msg: 'hello', show: true, list: ['a', 'b'] })
        const SSRAsync = defineAsyncComponent(() =>
          Promise.resolve(compileVaporComponent(inner, data, undefined, true)),
        )
        const SSRHost = compileVaporComponent(
          hostCode,
          data,
          { AsyncComp: SSRAsync },
          true,
        )
        const html = await VueServerRenderer.renderToString(
          runtimeDom.createSSRApp(
            compileVaporComponent(appCode, data, { Host: SSRHost }, true),
          ),
        )
        const AsyncComp = await makeAsyncComp(
          compileVaporComponent(inner, data),
        )
        const Host = compileVaporComponent(hostCode, data, { AsyncComp })
        const { container } = await mountWithHydration(html, appCode, data, {
          Host,
        })
        return { data, container, html }
      }

      test('hydrates in place when created resolved', async () => {
        const { data, container, html } = await render(
          `<components.AsyncComp /><i>tail</i>`,
          `<components.Host />`,
          async Comp => {
            const AsyncComp = defineVaporAsyncComponent(() =>
              Promise.resolve(Comp),
            )
            await (AsyncComp as any).__asyncLoader()
            return AsyncComp
          },
        )
        const i = container.querySelector('i')
        expect(container.innerHTML).toBe(html)
        expect(`Hydration node mismatch`).not.toHaveBeenWarned()
        expect(`Hydration children mismatch`).not.toHaveBeenWarned()

        data.value.msg = 'world'
        await nextTick()
        expect(container.querySelector('i')).toBe(i)
        expect(container.querySelector('b')!.textContent).toBe('world')
      })

      test('keeps the sibling of its parent while unresolved', async () => {
        const { data, container, html } = await render(
          `<components.AsyncComp /><i>tail</i>`,
          `<components.Host />`,
          Comp => defineVaporAsyncComponent(() => Promise.resolve(Comp)),
        )
        const i = container.querySelector('i')
        expect(container.innerHTML).toBe(html)
        await new Promise(r => setTimeout(r))
        await nextTick()
        expect(`Hydration node mismatch`).not.toHaveBeenWarned()
        expect(`Hydration children mismatch`).not.toHaveBeenWarned()
        expect(container.querySelector('i')).toBe(i)

        data.value.msg = 'world'
        await nextTick()
        expect(container.querySelector('b')!.textContent).toBe('world')
      })

      test('toggles under a v-if that is the sole root', async () => {
        const { data, container } = await render(
          `<components.AsyncComp v-if="data.show" />`,
          `<components.Host />`,
          Comp => defineVaporAsyncComponent(() => Promise.resolve(Comp)),
        )
        // the deferred wrapper takes the range it shared whole; the v-if
        // anchor stays lazy until the first branch toggle
        expect(container.innerHTML).toBe(
          '<!--[$--><span>one</span><b>hello</b><!--]-->',
        )
        const span = container.querySelector('span')
        await new Promise(r => setTimeout(r))
        await nextTick()
        expect(`Hydration node mismatch`).not.toHaveBeenWarned()
        expect(`Hydration children mismatch`).not.toHaveBeenWarned()
        expect(container.querySelector('span')).toBe(span)

        data.value.show = false
        await nextTick()
        expect(container.querySelector('span')).toBeNull()
        expect(container.querySelector('b')).toBeNull()

        data.value.show = true
        await nextTick()
        expect(container.querySelector('span')!.textContent).toBe('one')
        expect(container.querySelector('b')!.textContent).toBe('hello')
      })

      test('toggles under a v-if that is the sole root, with a v-for root', async () => {
        const { data, container } = await render(
          `<components.AsyncComp v-if="data.show" />`,
          `<components.Host />`,
          Comp => defineVaporAsyncComponent(() => Promise.resolve(Comp)),
          `<p v-for="item in data.list" :key="item">{{ item }}</p>`,
        )
        await new Promise(r => setTimeout(r))
        await nextTick()
        expect(`Hydration node mismatch`).not.toHaveBeenWarned()
        expect(`Hydration children mismatch`).not.toHaveBeenWarned()

        data.value.show = false
        await nextTick()
        expect(container.querySelector('p')).toBeNull()

        // the v-if anchor must not be removed with the content
        data.value.show = true
        await nextTick()
        expect(
          Array.from(container.querySelectorAll('p'), p => p.textContent),
        ).toEqual(['a', 'b'])
      })

      test('reactivates an async v-for root under KeepAlive', async () => {
        const { data, container } = await render(
          `<KeepAlive><components.AsyncComp v-if="data.show" /></KeepAlive>`,
          `<components.Host />`,
          Comp => defineVaporAsyncComponent(() => Promise.resolve(Comp)),
          `<p v-for="item in data.list" :key="item">{{ item }}</p>`,
        )
        const [a, b] = container.querySelectorAll('p')
        await new Promise(r => setTimeout(r))

        data.value.show = false
        await nextTick()
        expect(container.querySelector('p')).toBeNull()

        data.value.show = true
        await nextTick()
        const items = container.querySelectorAll('p')
        expect(items).toHaveLength(2)
        expect(items[0]).toBe(a)
        expect(items[1]).toBe(b)
      })
    })

    // a single-root parent shares the range of the inner component: the
    // deferred render takes it whole
    describe('as the lone root of its parent, with multiple roots', () => {
      const innerCode = `
        <span>one</span>
        <button @click="data.spy">{{ data.msg }}</button>
        <span>two</span>
      `
      const appCode = `<components.AsyncComp />`

      async function render(
        makeAsyncComp: (Comp: any) => any,
        inner = innerCode,
        innerComponents: Record<string, string> = {},
      ) {
        const data = ref({ msg: 'hello', list: ['a', 'b'], spy: vi.fn() })
        const compileInner = (ssr: boolean) => {
          const components: Record<string, any> = {}
          for (const name in innerComponents) {
            components[name] = compileVaporComponent(
              innerComponents[name],
              data,
              undefined,
              ssr,
            )
          }
          return compileVaporComponent(inner, data, components, ssr)
        }
        const SSRAsync = defineAsyncComponent(() =>
          Promise.resolve(compileInner(true)),
        )
        const html = await VueServerRenderer.renderToString(
          runtimeDom.createSSRApp(
            compileVaporComponent(appCode, data, { AsyncComp: SSRAsync }, true),
          ),
        )
        const AsyncComp = await makeAsyncComp(compileInner(false))
        const { container } = await mountWithHydration(html, appCode, data, {
          AsyncComp,
        })
        return { data, container, html }
      }

      test('hydrates on interaction with any of its roots', async () => {
        const { data, container, html } = await render(Comp =>
          defineVaporAsyncComponent({
            loader: () => Promise.resolve(Comp),
            hydrate: hydrateOnInteraction(['click']),
          }),
        )
        expect(container.innerHTML).toBe(html)
        const button = container.querySelector('button')!
        await new Promise(r => setTimeout(r))

        // the click hydrates the component in place
        triggerEvent('click', button)
        await new Promise(r => setTimeout(r))
        // the close of the range is the anchor
        expect(container.innerHTML).toBe(html)
        expect(container.querySelector('button')).toBe(button)
        expect(`Hydration node mismatch`).not.toHaveBeenWarned()
        expect(`Hydration children mismatch`).not.toHaveBeenWarned()
        triggerEvent('click', button)
        expect(data.value.spy).toHaveBeenCalledTimes(1)

        data.value.msg = 'world'
        await nextTick()
        expect(button.textContent).toBe('world')
      })

      // a strategy hydrating right away runs a pass of its own while the
      // async component is created: the sibling after it still locates under
      // its element
      test('a sibling located under an element hydrates after a synchronous strategy', async () => {
        const data = ref({ msg: 'hello', spy: vi.fn() })
        const innerCode = `<button @click="data.spy">{{ data.msg }}</button>`
        const siblingCode = `<i>{{ data.msg }}</i>`
        const appCode = `
          <components.AsyncComp />
          <div><components.Sibling /></div>
        `
        const SSRAsync = defineAsyncComponent(() =>
          Promise.resolve(
            compileVaporComponent(innerCode, data, undefined, true),
          ),
        )
        const SSRSibling = compileVaporComponent(
          siblingCode,
          data,
          undefined,
          true,
        )
        const html = await VueServerRenderer.renderToString(
          runtimeDom.createSSRApp(
            compileVaporComponent(
              appCode,
              data,
              { AsyncComp: SSRAsync, Sibling: SSRSibling },
              true,
            ),
          ),
        )

        const AsyncComp = defineVaporAsyncComponent({
          loader: () => Promise.resolve(compileVaporComponent(innerCode, data)),
          hydrate: hydrate => hydrate(),
        })
        await (AsyncComp as any).__asyncLoader()
        const Sibling = compileVaporComponent(siblingCode, data)
        const { container } = await mountWithHydration(html, appCode, data, {
          AsyncComp,
          Sibling,
        })

        const i = container.querySelector('i')!
        expect(container.innerHTML).toBe(html)
        expect(`Hydration node mismatch`).not.toHaveBeenWarned()
        expect(`Hydration children mismatch`).not.toHaveBeenWarned()

        data.value.msg = 'world'
        await nextTick()
        expect(container.querySelector('i')).toBe(i)
        expect(i.textContent).toBe('world')
        expect(container.querySelector('button')!.textContent).toBe('world')
      })

      // the inner component's first root opens a range of its own: the
      // placeholder still holds the inner component's whole range
      test.each([
        [
          'a v-for',
          `
            <i v-for="x in data.list" :key="x">{{ x }}</i>
            <button @click="data.spy">{{ data.msg }}</button>
          `,
          {},
        ],
        [
          'a multi-root component',
          `
            <components.D />
            <button @click="data.spy">{{ data.msg }}</button>
          `,
          { D: `<p>d1</p><p>d2</p>` },
        ],
      ])(
        'keeps the roots after %s while unresolved',
        async (_, inner, components) => {
          const { data, container, html } = await render(
            Comp => defineVaporAsyncComponent(() => Promise.resolve(Comp)),
            inner,
            components,
          )
          const button = container.querySelector('button')
          expect(container.innerHTML).toBe(html)
          await new Promise(r => setTimeout(r))
          await nextTick()
          expect(`Hydration node mismatch`).not.toHaveBeenWarned()
          expect(`Hydration children mismatch`).not.toHaveBeenWarned()
          expect(container.querySelector('button')).toBe(button)

          data.value.msg = 'world'
          await nextTick()
          expect(button!.textContent).toBe('world')
        },
      )

      test('hydrates on interaction with a root after a v-for', async () => {
        const { data, container, html } = await render(
          Comp =>
            defineVaporAsyncComponent({
              loader: () => Promise.resolve(Comp),
              hydrate: hydrateOnInteraction(['click']),
            }),
          `
            <i v-for="x in data.list" :key="x">{{ x }}</i>
            <button @click="data.spy">{{ data.msg }}</button>
          `,
        )
        const button = container.querySelector('button')!
        expect(container.innerHTML).toBe(html)
        await new Promise(r => setTimeout(r))

        triggerEvent('click', button)
        await new Promise(r => setTimeout(r))
        expect(container.querySelector('button')).toBe(button)
        expect(`Hydration node mismatch`).not.toHaveBeenWarned()
        expect(`Hydration children mismatch`).not.toHaveBeenWarned()
        triggerEvent('click', button)
        expect(data.value.spy).toHaveBeenCalledTimes(1)
      })

      test('hydrates in place when created resolved', async () => {
        const { data, container, html } = await render(async Comp => {
          const AsyncComp = defineVaporAsyncComponent(() =>
            Promise.resolve(Comp),
          )
          await (AsyncComp as any).__asyncLoader()
          return AsyncComp
        })
        const button = container.querySelector('button')!
        expect(container.innerHTML).toBe(html)
        expect(`Hydration node mismatch`).not.toHaveBeenWarned()
        expect(`Hydration children mismatch`).not.toHaveBeenWarned()

        triggerEvent('click', button)
        expect(data.value.spy).toHaveBeenCalledTimes(1)
        data.value.msg = 'world'
        await nextTick()
        expect(container.querySelector('button')).toBe(button)
        expect(button.textContent).toBe('world')
      })
    })

    test('updates an earlier branch from sibling beforeMount during async component hydration', async () => {
      const data = ref({ show: true })
      const innerCode = `
        <div v-if="data.show">A</div>
        <components.Mutator />
      `
      const mutatorCode = `
        <script vapor>
          import { onBeforeMount } from 'vue'
          const data = _data
          onBeforeMount(() => {
            data.value.show = false
          })
        </script>
        <template><span>tail</span></template>
      `
      const appCode = `<components.AsyncComp />`

      const SSRMutator = compileVaporComponent(
        mutatorCode,
        data,
        undefined,
        true,
      )
      const SSRInner = compileVaporComponent(
        innerCode,
        data,
        { Mutator: SSRMutator },
        true,
      )
      const SSRAsyncComp = defineAsyncComponent(() => Promise.resolve(SSRInner))
      const SSRApp = compileVaporComponent(
        appCode,
        data,
        { AsyncComp: SSRAsyncComp },
        true,
      )
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRApp),
      )

      const Mutator = compileVaporComponent(mutatorCode, data)
      const Inner = compileVaporComponent(innerCode, data, { Mutator })
      let clientResolve: (comp: any) => void
      const AsyncComp = defineVaporAsyncComponent(
        () =>
          new Promise(resolve => {
            clientResolve = resolve
          }),
      )
      const App = compileVaporComponent(appCode, data, { AsyncComp })
      const container = document.createElement('div')
      container.innerHTML = html
      document.body.appendChild(container)
      const errorHandler = vi.fn()
      const app = createVaporSSRApp(App)
      app.config.errorHandler = errorHandler
      app.mount(container)

      clientResolve!(Inner)
      await new Promise(resolve => setTimeout(resolve))
      await nextTick()

      expect(errorHandler).not.toHaveBeenCalled()
      expect(container.textContent).toBe('tail')

      data.value.show = true
      await nextTick()
      expect(errorHandler).not.toHaveBeenCalled()
      expect(container.textContent).toBe('Atail')
    })

    // No longer needed, parent component updates in vapor mode no longer
    // cause child components to re-render
    // test.todo('update async wrapper before resolve', async () => {})

    test('update async component after parent mount before async component resolve', async () => {
      const data = ref({
        toggle: true,
      })
      const compCode = `
          <script vapor>
            defineProps(['toggle'])
          </script>
          <template>
            <h1>{{ toggle ? 'Async component' : 'Updated async component' }}</h1>
          </template>
        `
      const SSRComp = compileVaporComponent(
        compCode,
        undefined,
        undefined,
        true,
      )
      let serverResolve: any
      // use defineAsyncComponent in SSR
      let AsyncComp = defineAsyncComponent(
        () =>
          new Promise(r => {
            serverResolve = r
          }),
      )
      const appCode = `<components.AsyncComp :toggle="data.toggle"/>`
      const SSRApp = compileVaporComponent(appCode, data, { AsyncComp }, true)

      // server render
      const htmlPromise = VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRApp),
      )
      serverResolve(SSRComp)
      const html = await htmlPromise
      expect(html).toMatchInlineSnapshot(`"<h1>Async component</h1>"`)

      // hydration
      let clientResolve: any
      AsyncComp = defineVaporAsyncComponent(
        () =>
          new Promise(r => {
            clientResolve = r
          }),
      ) as any

      const Comp = compileVaporComponent(compCode)
      const App = compileVaporComponent(appCode, data, { AsyncComp })

      const container = document.createElement('div')
      container.innerHTML = html
      document.body.appendChild(container)
      createVaporSSRApp(App).mount(container)

      // update before resolve
      data.value.toggle = false
      await nextTick()

      // resolve
      clientResolve(Comp)
      await new Promise(r => setTimeout(r))

      // vapor lazy hydration always proceeds; drift is corrected by the
      // mismatch handling path.
      expect(`Hydration text mismatch`).toHaveBeenWarned()
      expect(container.innerHTML).toMatchInlineSnapshot(
        `"<h1>Updated async component</h1>"`,
      )

      data.value.toggle = true
      await nextTick()
      expect(container.innerHTML).toMatchInlineSnapshot(
        `"<h1>Async component</h1>"`,
      )
    })

    test('update async component (fragment root) after parent mount before async component resolve', async () => {
      const data = ref({
        toggle: true,
      })
      const compCode = `
          <script vapor>
            defineProps(['toggle'])
          </script>
          <template>
            <h1>{{ toggle ? 'Async component' : 'Updated async component' }}</h1>
            <h2>fragment root</h2>
          </template>
        `
      const SSRComp = compileVaporComponent(
        compCode,
        undefined,
        undefined,
        true,
      )
      let serverResolve: any
      // use defineAsyncComponent in SSR
      let AsyncComp = defineAsyncComponent(
        () =>
          new Promise(r => {
            serverResolve = r
          }),
      )
      const appCode = `<components.AsyncComp :toggle="data.toggle"/>`
      const SSRApp = compileVaporComponent(appCode, data, { AsyncComp }, true)

      // server render
      const htmlPromise = VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRApp),
      )
      serverResolve(SSRComp)
      const html = await htmlPromise
      expect(html).toMatchInlineSnapshot(
        `"<!--[$--><h1>Async component</h1><h2>fragment root</h2><!--]-->"`,
      )

      // hydration
      let clientResolve: any
      AsyncComp = defineVaporAsyncComponent(
        () =>
          new Promise(r => {
            clientResolve = r
          }),
      ) as any

      const Comp = compileVaporComponent(compCode)
      const App = compileVaporComponent(appCode, data, { AsyncComp })

      const container = document.createElement('div')
      container.innerHTML = html
      document.body.appendChild(container)
      createVaporSSRApp(App).mount(container)

      // update before resolve
      data.value.toggle = false
      await nextTick()

      // resolve
      clientResolve(Comp)
      await new Promise(r => setTimeout(r))

      // vapor lazy hydration always proceeds; drift is corrected by the
      // mismatch handling path.
      expect(`Hydration text mismatch`).toHaveBeenWarned()
      expect(container.innerHTML).toMatchInlineSnapshot(
        `"<!--[$--><h1>Updated async component</h1><h2>fragment root</h2><!--]-->"`,
      )
    })

    test('update async component fallthrough attrs after parent mount before async component resolve', async () => {
      const data = ref({
        cls: 'foo',
      })
      const compCode = `<div>Async component</div>`
      const SSRComp = compileVaporComponent(
        compCode,
        undefined,
        undefined,
        true,
      )
      let serverResolve: any
      let AsyncComp = defineAsyncComponent(
        () =>
          new Promise(r => {
            serverResolve = r
          }),
      )
      const appCode = `<components.AsyncComp :class="data.cls"/>`
      const SSRApp = compileVaporComponent(appCode, data, { AsyncComp }, true)

      const htmlPromise = VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRApp),
      )
      serverResolve(SSRComp)
      const html = await htmlPromise
      expect(html).toMatchInlineSnapshot(
        `"<div class="foo">Async component</div>"`,
      )

      let clientResolve: any
      AsyncComp = defineVaporAsyncComponent(
        () =>
          new Promise(r => {
            clientResolve = r
          }),
      ) as any

      const Comp = compileVaporComponent(compCode)
      const App = compileVaporComponent(appCode, data, { AsyncComp })

      const container = document.createElement('div')
      container.innerHTML = html
      document.body.appendChild(container)
      createVaporSSRApp(App).mount(container)

      data.value.cls = 'bar'
      await nextTick()

      clientResolve(Comp)
      await new Promise(r => setTimeout(r))

      expect(`Hydration class mismatch`).toHaveBeenWarned()
      expect(container.innerHTML).toMatchInlineSnapshot(
        `"<div class="foo">Async component</div>"`,
      )
    })

    test('update async component slot content after parent mount before async component resolve', async () => {
      const data = ref({
        msg: 'foo',
      })
      const compCode = `<div><slot/></div>`
      const SSRComp = compileVaporComponent(
        compCode,
        undefined,
        undefined,
        true,
      )
      let serverResolve: any
      let AsyncComp = defineAsyncComponent(
        () =>
          new Promise(r => {
            serverResolve = r
          }),
      )
      const appCode = `<components.AsyncComp><span>{{data.msg}}</span></components.AsyncComp>`
      const SSRApp = compileVaporComponent(appCode, data, { AsyncComp }, true)

      const htmlPromise = VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRApp),
      )
      serverResolve(SSRComp)
      const html = await htmlPromise
      expect(formatHtml(html)).toMatchInlineSnapshot(`
        "<div>
        <!--[--><span>foo</span><!--]-->
        </div>"
      `)

      let clientResolve: any
      AsyncComp = defineVaporAsyncComponent(
        () =>
          new Promise(r => {
            clientResolve = r
          }),
      ) as any

      const Comp = compileVaporComponent(compCode)
      const App = compileVaporComponent(appCode, data, { AsyncComp })

      const container = document.createElement('div')
      container.innerHTML = html
      document.body.appendChild(container)
      createVaporSSRApp(App).mount(container)

      data.value.msg = 'bar'
      await nextTick()

      clientResolve(Comp)
      await new Promise(r => setTimeout(r))

      expect(`Hydration text mismatch`).toHaveBeenWarned()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`
        "<div>
        <!--[--><span>bar</span><!--]-->
        </div>"
      `)
    })

    test('update async component slot structure after parent mount before async component resolve', async () => {
      const data = ref({
        show: false,
        msg: 'bar',
      })
      const compCode = `<div><slot/></div>`
      const SSRComp = compileVaporComponent(
        compCode,
        undefined,
        undefined,
        true,
      )
      let serverResolve: any
      let AsyncComp = defineAsyncComponent(
        () =>
          new Promise(r => {
            serverResolve = r
          }),
      )
      const appCode = `<components.AsyncComp><span v-if="data.show">{{data.msg}}</span></components.AsyncComp>`
      const SSRApp = compileVaporComponent(appCode, data, { AsyncComp }, true)

      const htmlPromise = VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRApp),
      )
      serverResolve(SSRComp)
      const html = await htmlPromise
      expect(formatHtml(html)).toMatchInlineSnapshot(`
        "<div>
        <!--[--><!--]-->
        </div>"
      `)

      let clientResolve: any
      AsyncComp = defineVaporAsyncComponent(
        () =>
          new Promise(r => {
            clientResolve = r
          }),
      ) as any

      const Comp = compileVaporComponent(compCode)
      const App = compileVaporComponent(appCode, data, { AsyncComp })

      const container = document.createElement('div')
      container.innerHTML = html
      document.body.appendChild(container)
      createVaporSSRApp(App).mount(container)

      data.value.show = true
      await nextTick()

      clientResolve(Comp)
      await new Promise(r => setTimeout(r))

      expect(`Hydration node mismatch`).toHaveBeenWarned()
      expect(`Hydration text mismatch`).not.toHaveBeenWarned()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`
        "<div>
        <!--[--><span>bar</span><!--]-->
        </div>"
      `)
    })

    test('update async component slot single-root if with trailing sibling after parent mount before async component resolve', async () => {
      const data = ref({
        show: false,
        msg: 'bar',
        tail: 'tail',
      })
      const compCode = `<div><slot/></div>`
      const SSRComp = compileVaporComponent(
        compCode,
        undefined,
        undefined,
        true,
      )
      let serverResolve: any
      let AsyncComp = defineAsyncComponent(
        () =>
          new Promise(r => {
            serverResolve = r
          }),
      )
      const appCode = `<components.AsyncComp><span v-if="data.show">{{data.msg}}</span><i>{{data.tail}}</i></components.AsyncComp>`
      const SSRApp = compileVaporComponent(appCode, data, { AsyncComp }, true)

      const htmlPromise = VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRApp),
      )
      serverResolve(SSRComp)
      const html = await htmlPromise
      expect(formatHtml(html)).toMatchInlineSnapshot(`
        "<div>
        <!--[--><!----><i>tail</i><!--]-->
        </div>"
      `)

      let clientResolve: any
      AsyncComp = defineVaporAsyncComponent(
        () =>
          new Promise(r => {
            clientResolve = r
          }),
      ) as any

      const Comp = compileVaporComponent(compCode)
      const App = compileVaporComponent(appCode, data, { AsyncComp })

      const container = document.createElement('div')
      container.innerHTML = html
      document.body.appendChild(container)
      createVaporSSRApp(App).mount(container)

      data.value.show = true
      await nextTick()

      clientResolve(Comp)
      await new Promise(r => setTimeout(r))

      expect(`Hydration node mismatch`).toHaveBeenWarned()
      expect(`Hydration text mismatch`).not.toHaveBeenWarned()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`
        "<div>
        <!--[--><span>bar</span><i>tail</i><!--]-->
        </div>"
      `)
    })

    test('update async component slot content from empty v-for branch with trailing sibling after parent mount before async component resolve', async () => {
      const data = ref({
        items: [] as string[],
        tail: 'tail',
      })
      const compCode = `<div><slot/></div>`
      const SSRComp = compileVaporComponent(
        compCode,
        undefined,
        undefined,
        true,
      )
      let serverResolve: any
      let AsyncComp = defineAsyncComponent(
        () =>
          new Promise(r => {
            serverResolve = r
          }),
      )
      const appCode = `<components.AsyncComp><span v-for="item in data.items" :key="item">{{item}}</span><i>{{data.tail}}</i></components.AsyncComp>`
      const SSRApp = compileVaporComponent(appCode, data, { AsyncComp }, true)

      const htmlPromise = VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRApp),
      )
      serverResolve(SSRComp)
      const html = await htmlPromise

      let clientResolve: any
      AsyncComp = defineVaporAsyncComponent(
        () =>
          new Promise(r => {
            clientResolve = r
          }),
      ) as any

      const Comp = compileVaporComponent(compCode)
      const App = compileVaporComponent(appCode, data, { AsyncComp })

      const container = document.createElement('div')
      container.innerHTML = html
      document.body.appendChild(container)
      createVaporSSRApp(App).mount(container)

      data.value.items = ['foo', 'bar']
      await nextTick()

      clientResolve(Comp)
      await new Promise(r => setTimeout(r))

      expect(`Hydration node mismatch`).toHaveBeenWarned()
      expect(`Hydration text mismatch`).not.toHaveBeenWarned()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`
        "<div>
        <!--[-->
        <!--[--><span>foo</span><span>bar</span><!--]-->
        <i>tail</i><!--]-->
        </div>"
      `)
    })

    test('trigger @vue:mounted for VDOM async component mounted after hydration', async () => {
      const data = ref({
        started: false,
        loaded: false,
      })
      const ResolvedComp = defineComponent({
        setup() {
          return () =>
            h('div', { id: 'docsearch' }, [
              h('button', { type: 'button' }, 'loaded'),
            ])
        },
      })
      const appCode = `
        <components.AsyncComp v-if="data.started" @vue:mounted="data.loaded = true" />
        <div v-if="!data.loaded" id="docsearch">placeholder</div>
      `
      const SSRApp = compileVaporComponent(
        appCode,
        data,
        { AsyncComp: ResolvedComp },
        true,
      )
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRApp),
      )

      let clientResolve: any
      const AsyncComp = defineAsyncComponent(
        () =>
          new Promise(r => {
            clientResolve = r
          }),
      )

      const App = compileVaporComponent(appCode, data, { AsyncComp })

      const container = document.createElement('div')
      container.innerHTML = html
      document.body.appendChild(container)
      const app = createVaporSSRApp(App)
      app.use(runtimeVapor.vaporInteropPlugin)
      app.mount(container)

      expect(container.querySelectorAll('#docsearch')).toHaveLength(1)

      data.value.started = true
      await nextTick()
      clientResolve(ResolvedComp)
      await new Promise(r => setTimeout(r))
      await nextTick()

      expect(data.value.loaded).toBe(true)
      expect(container.querySelectorAll('#docsearch')).toHaveLength(1)
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`
        "
        <!--[$--><div id="docsearch"><button type="button">loaded</button></div><!----><!--if--><!--]-->
        "
      `)
    })

    test('hydrate vapor component inside VDOM async component resolved after hydration (interop)', async () => {
      const data = ref({
        spy: vi.fn(),
      })

      const compCode = `<button @click="data.spy">hello!</button>`
      const SSRComp = compileVaporComponent(compCode, data, undefined, true)
      const SSRAsyncComp = defineAsyncComponent(() => Promise.resolve(SSRComp))
      const SSRApp = defineComponent({
        render: () => h('div', [h(SSRAsyncComp)]),
      })
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRApp),
      )
      expect(html).toMatchInlineSnapshot(`"<div><button>hello!</button></div>"`)

      let clientResolve: any
      const AsyncComp = defineAsyncComponent(
        () =>
          new Promise(r => {
            clientResolve = r
          }),
      )
      const App = defineComponent({
        render: () => h('div', [h(AsyncComp)]),
      })

      const Comp = compileVaporComponent(compCode, data)

      const container = document.createElement('div')
      container.innerHTML = html
      document.body.appendChild(container)
      const app = runtimeDom.createSSRApp(App)
      app.use(runtimeVapor.vaporInteropPlugin)
      app.mount(container)

      triggerEvent('click', container.querySelector('button')!)
      expect(data.value.spy).not.toHaveBeenCalled()

      clientResolve(Comp)
      await new Promise(r => setTimeout(r))

      triggerEvent('click', container.querySelector('button')!)
      expect(data.value.spy).toHaveBeenCalledTimes(1)
    })

    test('hydrate vapor component inside VDOM async component with lazy hydration strategy (interop)', async () => {
      const data = ref({
        spy: vi.fn(),
      })

      const compCode = `<button @click="data.spy">hello!</button>`
      const SSRComp = compileVaporComponent(compCode, data, undefined, true)
      const SSRAsyncComp = defineAsyncComponent(() => Promise.resolve(SSRComp))
      const SSRApp = defineComponent({
        render: () => h('div', [h(SSRAsyncComp)]),
      })
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRApp),
      )

      const Comp = compileVaporComponent(compCode, data)
      let doHydrate: (() => void) | undefined
      const AsyncComp = defineAsyncComponent({
        loader: () => Promise.resolve(Comp) as any,
        hydrate(hydrate) {
          doHydrate = hydrate
          return () => {}
        },
      })
      const App = defineComponent({
        render: () => h('div', [h(AsyncComp)]),
      })

      const container = document.createElement('div')
      container.innerHTML = html
      document.body.appendChild(container)
      const app = runtimeDom.createSSRApp(App)
      app.use(runtimeVapor.vaporInteropPlugin)
      app.mount(container)
      await new Promise(r => setTimeout(r))

      triggerEvent('click', container.querySelector('button')!)
      expect(data.value.spy).not.toHaveBeenCalled()

      expect(doHydrate).toBeDefined()
      doHydrate!()
      await new Promise(r => setTimeout(r))

      triggerEvent('click', container.querySelector('button')!)
      expect(data.value.spy).toHaveBeenCalledTimes(1)
    })

    test('hydrate strategy applies to an async component created after its loader resolved', async () => {
      const data = ref({ spy: vi.fn() })
      const innerCode = `<button @click="data.spy">inner</button>`
      const outerCode = `<div><components.Inner/></div>`
      const appCode = `<components.Inner/><components.Outer/>`

      // server render
      const SSRInner = defineAsyncComponent(() =>
        Promise.resolve(
          compileVaporComponent(innerCode, data, undefined, true),
        ),
      )
      const SSROuter = defineAsyncComponent(() =>
        Promise.resolve(
          compileVaporComponent(outerCode, data, { Inner: SSRInner }, true),
        ),
      )
      const SSRApp = compileVaporComponent(
        appCode,
        data,
        { Inner: SSRInner, Outer: SSROuter },
        true,
      )
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRApp),
      )
      expect(html).toMatchInlineSnapshot(
        `"<!--[$--><button>inner</button><div><button>inner</button></div><!--]-->"`,
      )

      // hydration
      let resolveInner: any
      let resolveOuter: any
      const innerHydrates: (() => void)[] = []
      const Inner = defineVaporAsyncComponent({
        loader: () =>
          new Promise(r => {
            resolveInner = r
          }),
        hydrate(hydrate) {
          innerHydrates.push(hydrate)
        },
      })
      const Outer = defineVaporAsyncComponent({
        loader: () =>
          new Promise(r => {
            resolveOuter = r
          }),
        hydrate(hydrate) {
          hydrate()
        },
      })
      const App = compileVaporComponent(appCode, data, { Inner, Outer })

      const container = document.createElement('div')
      container.innerHTML = html
      document.body.appendChild(container)
      createVaporSSRApp(App).mount(container)
      const buttons = () => container.querySelectorAll('button')

      resolveInner(compileVaporComponent(innerCode, data))
      await new Promise(r => setTimeout(r))
      expect(innerHydrates.length).toBe(1)

      resolveOuter(compileVaporComponent(outerCode, data, { Inner }))
      await new Promise(r => setTimeout(r))
      // the nested Inner is created while its loader is already resolved;
      // it must still defer to its hydration strategy
      expect(innerHydrates.length).toBe(2)
      triggerEvent('click', buttons()[1])
      expect(data.value.spy).not.toHaveBeenCalled()

      innerHydrates[1]()
      await new Promise(r => setTimeout(r))
      triggerEvent('click', buttons()[1])
      expect(data.value.spy).toHaveBeenCalledTimes(1)

      innerHydrates[0]()
      await new Promise(r => setTimeout(r))
      triggerEvent('click', buttons()[0])
      expect(data.value.spy).toHaveBeenCalledTimes(2)
    })

    // a synchronous strategy on an already-resolved wrapper re-enters
    // hydration inside the enclosing pass
    test('synchronous hydrate strategy on an already-resolved async component', async () => {
      const data = ref({ spy: vi.fn() })
      const compCode = `<button @click="data.spy">hello</button>`
      const appCode = `<div><components.AsyncComp/></div><span>after</span>`

      const SSRAsync = defineAsyncComponent(() =>
        Promise.resolve(compileVaporComponent(compCode, data, undefined, true)),
      )
      const SSRApp = compileVaporComponent(
        appCode,
        data,
        { AsyncComp: SSRAsync },
        true,
      )
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRApp),
      )
      expect(html).toMatchInlineSnapshot(
        `"<!--[$--><div><button>hello</button></div><span>after</span><!--]-->"`,
      )

      const strategy = vi.fn((hydrate: () => void) => hydrate())
      const AsyncComp = defineVaporAsyncComponent({
        loader: () => Promise.resolve(compileVaporComponent(compCode, data)),
        hydrate: strategy,
      })
      // resolve before hydration starts
      await (AsyncComp as any).__asyncLoader()
      const App = compileVaporComponent(appCode, data, { AsyncComp })

      const container = document.createElement('div')
      container.innerHTML = html
      document.body.appendChild(container)
      createVaporSSRApp(App).mount(container)

      expect(strategy).toHaveBeenCalledTimes(1)
      // the wrapper leaves its anchor lazy during hydration and the
      // enclosing pass resumes at the trailing sibling
      expect(container.innerHTML).toBe(
        `<!--[$--><div><button>hello</button></div><span>after</span><!--]-->`,
      )
      triggerEvent('click', container.querySelector('button')!)
      expect(data.value.spy).toHaveBeenCalledTimes(1)
    })

    test('template ref on a lazily hydrated async component', async () => {
      const data = ref({})
      const compCode = `<span>inner</span>`
      const appCode = `<components.AsyncComp ref="comp"/>`

      const SSRAsync = defineAsyncComponent(() =>
        Promise.resolve(compileVaporComponent(compCode, data, undefined, true)),
      )
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(
          compileVaporComponent(appCode, data, { AsyncComp: SSRAsync }, true),
        ),
      )

      let resolve: any
      let doHydrate: (() => void) | undefined
      const Comp = compileVaporComponent(compCode, data)
      const AsyncComp = defineVaporAsyncComponent({
        loader: () =>
          new Promise(r => {
            resolve = r
          }),
        hydrate(hydrate) {
          doHydrate = hydrate
        },
      })
      const App = compileVaporComponent(appCode, data, { AsyncComp })
      const container = document.createElement('div')
      container.innerHTML = html
      document.body.appendChild(container)
      const app = createVaporSSRApp(App)
      app.mount(container)
      const refs = (app._instance as any).refs

      expect(refs.comp).toBeFalsy()
      resolve(Comp)
      await new Promise(r => setTimeout(r))
      // resolved, but hydration is still deferred by the strategy
      expect(refs.comp).toBeFalsy()

      doHydrate!()
      await new Promise(r => setTimeout(r))
      const inner = getAsyncWrapperInner((app._instance as any).block) as any
      expect(inner.type).toBe(Comp)
      expect(refs.comp).toBeTruthy()
      expect(refs.comp).toBe(inner.exposeProxy)
      // vapor props flow reactively, so the wrapper never needs the vdom-only
      // "patched before lazy hydration" update hook
      expect((app._instance as any).block.bu).toBeUndefined()
    })

    test('deferred async component stays unresolved for its consumers after a sibling resolved the loader', async () => {
      const data = ref({})
      const compCode = `<span>inner</span>`
      const appCode = `<components.AsyncComp ref="a"/><components.AsyncComp ref="b"/>`

      const SSRAsync = defineAsyncComponent(() =>
        Promise.resolve(compileVaporComponent(compCode, data, undefined, true)),
      )
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(
          compileVaporComponent(appCode, data, { AsyncComp: SSRAsync }, true),
        ),
      )

      let resolve: any
      const hydrates: (() => void)[] = []
      const Comp = compileVaporComponent(compCode, data)
      const AsyncComp = defineVaporAsyncComponent({
        loader: () =>
          new Promise(r => {
            resolve = r
          }),
        hydrate(hydrate) {
          hydrates.push(hydrate)
        },
      })
      const App = compileVaporComponent(appCode, data, { AsyncComp })
      const container = document.createElement('div')
      container.innerHTML = html
      document.body.appendChild(container)
      const app = createVaporSSRApp(App)
      app.mount(container)
      const refs = (app._instance as any).refs
      const inner = (i: number) =>
        getAsyncWrapperInner((app._instance as any).block[i]) as any

      resolve(Comp)
      await new Promise(r => setTimeout(r))
      expect(hydrates.length).toBe(2)

      hydrates[0]()
      await new Promise(r => setTimeout(r))
      expect(inner(0).type).toBe(Comp)
      expect(refs.a).toBeTruthy()
      expect(refs.a).toBe(inner(0).exposeProxy)
      // b's loader is resolved but its own hydration has not run: no ref yet,
      // and never the raw SSR node
      expect(refs.b == null).toBe(true)

      hydrates[1]()
      await new Promise(r => setTimeout(r))
      expect(inner(1).type).toBe(Comp)
      expect(refs.b).toBeTruthy()
      expect(refs.b).toBe(inner(1).exposeProxy)
      expect(container.innerHTML).toBe(
        '<!--[$--><span>inner</span><span>inner</span><!--]-->',
      )
    })

    test('async component without a strategy hydrates in place when created resolved', async () => {
      const data = ref({ spy: vi.fn() })
      const innerCode = `<button @click="data.spy">inner</button>`
      const outerCode = `<div><components.Inner/></div>`
      const appCode = `<components.Outer/><span>after</span>`

      const SSRInner = defineAsyncComponent(() =>
        Promise.resolve(
          compileVaporComponent(innerCode, data, undefined, true),
        ),
      )
      const SSROuter = defineAsyncComponent(() =>
        Promise.resolve(
          compileVaporComponent(outerCode, data, { Inner: SSRInner }, true),
        ),
      )
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(
          compileVaporComponent(appCode, data, { Outer: SSROuter }, true),
        ),
      )

      const InnerComp = compileVaporComponent(innerCode, data)
      // no strategy: resolved before the deferred Outer creates it
      const Inner = defineVaporAsyncComponent(() => Promise.resolve(InnerComp))
      await (Inner as any).__asyncLoader()
      let doHydrate: (() => void) | undefined
      const Outer = defineVaporAsyncComponent({
        loader: () =>
          Promise.resolve(compileVaporComponent(outerCode, data, { Inner })),
        hydrate(hydrate) {
          doHydrate = hydrate
        },
      })
      const App = compileVaporComponent(appCode, data, { Outer })
      const container = document.createElement('div')
      container.innerHTML = html
      document.body.appendChild(container)
      createVaporSSRApp(App).mount(container)
      await new Promise(r => setTimeout(r))

      triggerEvent('click', container.querySelector('button')!)
      expect(data.value.spy).not.toHaveBeenCalled()

      doHydrate!()
      await new Promise(r => setTimeout(r))
      triggerEvent('click', container.querySelector('button')!)
      expect(data.value.spy).toHaveBeenCalledTimes(1)
      expect(container.innerHTML).toBe(
        '<!--[$--><div><button>inner</button></div><span>after</span><!--]-->',
      )
    })

    test('deferred async component with multiple roots keeps the next sibling', async () => {
      const data = ref({ msg: 'hello' })
      const compCode = `<b>{{ data.msg }}</b><i>{{ data.msg }}</i>`
      const appCode = `<components.AsyncComp/><components.AsyncComp/>`

      const SSRAsync = defineAsyncComponent(() =>
        Promise.resolve(compileVaporComponent(compCode, data, undefined, true)),
      )
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(
          compileVaporComponent(appCode, data, { AsyncComp: SSRAsync }, true),
        ),
      )

      const hydrates: (() => void)[] = []
      const AsyncComp = defineVaporAsyncComponent({
        loader: () => Promise.resolve(compileVaporComponent(compCode, data)),
        hydrate(hydrate) {
          hydrates.push(hydrate)
        },
      })
      const App = compileVaporComponent(appCode, data, { AsyncComp })
      const container = document.createElement('div')
      container.innerHTML = html
      document.body.appendChild(container)
      createVaporSSRApp(App).mount(container)
      await new Promise(r => setTimeout(r))
      expect(hydrates.length).toBe(2)

      const serverNodes = [...container.querySelectorAll('b, i')]
      hydrates.forEach(hydrate => hydrate())
      await new Promise(r => setTimeout(r))
      // the second component must adopt the server nodes instead of
      // re-creating them
      expect([...container.querySelectorAll('b, i')]).toEqual(serverNodes)
      expect('Hydration children mismatch').not.toHaveBeenWarned()

      data.value.msg = 'world'
      await nextTick()
      expect(container.textContent).toBe('worldworldworldworld')
    })

    test('update props of a deferred VDOM async component after hydration (interop)', async () => {
      const data = ref({ msg: 'foo' })
      const compCode = `<script setup>defineProps(['msg'])</script><template><b>{{ msg }}</b></template>`
      const appCode = `<div><components.AsyncComp :msg="data.msg"/><components.LazyComp :msg="data.msg"/></div>`

      const SSRComp = compile(compCode, data, {}, { vapor: false, ssr: true })
      const SSRAsync = defineAsyncComponent(() => Promise.resolve(SSRComp))
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(
          compileVaporComponent(
            appCode,
            data,
            { AsyncComp: SSRAsync, LazyComp: SSRAsync },
            true,
          ),
        ),
      )

      const Comp = compile(compCode, data, {}, { vapor: false })
      // no strategy: hydrates once the loader resolves
      const AsyncComp = defineAsyncComponent(() => Promise.resolve(Comp))
      let doHydrate: (() => void) | undefined
      const LazyComp = defineAsyncComponent({
        loader: () => Promise.resolve(Comp),
        hydrate(hydrate) {
          doHydrate = hydrate
        },
      })
      const App = compileVaporComponent(appCode, data, { AsyncComp, LazyComp })
      const container = document.createElement('div')
      container.innerHTML = html
      document.body.appendChild(container)
      const app = createVaporSSRApp(App)
      app.use(runtimeVapor.vaporInteropPlugin)
      app.mount(container)
      await new Promise(r => setTimeout(r))
      doHydrate!()
      await new Promise(r => setTimeout(r))
      expect(container.innerHTML).toBe(`<div><b>foo</b><b>foo</b></div>`)

      data.value.msg = 'bar'
      await nextTick()
      expect(container.innerHTML).toBe(`<div><b>bar</b><b>bar</b></div>`)

      data.value.msg = 'baz'
      await nextTick()
      expect(container.innerHTML).toBe(`<div><b>baz</b><b>baz</b></div>`)
    })

    test('unchanged props preserve deferred VDOM async component hydration (interop)', async () => {
      const data = ref({ count: 1, mounted: vi.fn() })
      const compCode = `
        <script setup>
          import { onMounted } from 'vue'
          defineProps(['msg'])
          onMounted(_data.value.mounted)
        </script>
        <template><b>{{ msg }}<slot /></b></template>
      `
      const appCode = `<components.AsyncComp :msg="data.count > 0"><i>static</i></components.AsyncComp>`
      const SSRComp = compile(compCode, data, {}, { vapor: false, ssr: true })
      const SSRAsync = defineAsyncComponent(() => Promise.resolve(SSRComp))
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(
          compileVaporComponent(appCode, data, { AsyncComp: SSRAsync }, true),
        ),
      )

      const Comp = compile(compCode, data, {}, { vapor: false })
      let doHydrate: (() => void) | undefined
      const AsyncComp = defineAsyncComponent({
        loader: () => Promise.resolve(Comp),
        hydrate(hydrate) {
          doHydrate = hydrate
        },
      })
      const App = compileVaporComponent(appCode, data, { AsyncComp })
      const container = document.createElement('div')
      container.innerHTML = html
      document.body.appendChild(container)
      const b = container.querySelector('b')
      const i = container.querySelector('i')
      const app = createVaporSSRApp(App)
      app.use(runtimeVapor.vaporInteropPlugin)
      app.mount(container)
      await new Promise(r => setTimeout(r))
      expect(doHydrate).toBeDefined()
      expect(data.value.mounted).not.toHaveBeenCalled()

      data.value.count = 2
      await nextTick()
      expect(data.value.mounted).not.toHaveBeenCalled()
      expect(container.querySelector('b')).toBe(b)
      expect(container.querySelector('i')).toBe(i)

      doHydrate!()
      await nextTick()
      expect(data.value.mounted).toHaveBeenCalledTimes(1)
      expect(container.querySelector('b')).toBe(b)
      expect(container.querySelector('i')).toBe(i)
      expect(container.textContent).toBe('truestatic')

      data.value.count = 0
      await nextTick()
      expect(container.textContent).toBe('falsestatic')
    })

    // createVaporSSRApp hydrates these after its root pass. The server renders
    // in another process, so no VDOM SSR app exists on the client.
    describe('VDOM async component resolved after vapor app hydration (interop)', () => {
      afterEach(() => {
        runtimeDom.setIsHydratingEnabled(true)
      })

      async function hydrateLate(
        compCode: string,
        appCode: string,
        data: runtimeDom.Ref<any>,
        [serverComponents, clientComponents] = [{}, {}],
      ) {
        const SSRComp = compile(compCode, data, serverComponents, {
          vapor: false,
          ssr: true,
        })
        const SSRAsyncComp = defineAsyncComponent(() =>
          Promise.resolve(SSRComp),
        )
        const html = await VueServerRenderer.renderToString(
          runtimeDom.createSSRApp(
            compileVaporComponent(
              appCode,
              data,
              { AsyncComp: SSRAsyncComp },
              true,
            ),
          ),
        )
        const container = document.createElement('div')
        container.innerHTML = html
        document.body.appendChild(container)
        let resolve: (comp: any) => void
        const AsyncComp = defineAsyncComponent(
          () => new Promise(r => (resolve = r)),
        )
        const app = createVaporSSRApp(
          compileVaporComponent(appCode, data, { AsyncComp }),
        )
        app.use(runtimeVapor.vaporInteropPlugin)
        runtimeDom.setIsHydratingEnabled(false)
        app.mount(container)
        const load = async () => {
          resolve(compile(compCode, data, clientComponents, { vapor: false }))
          await new Promise(r => setTimeout(r))
        }
        return { container, load }
      }

      test.each([false, true])(
        'hydrate vapor slot content, in Suspense: %s',
        async inSuspense => {
          const data = ref({ expanded: false })
          const compCode = `<script setup>defineProps(['expanded'])</script><template><button :aria-expanded="String(expanded)"><slot /></button></template>`
          const content = `<components.AsyncComp :expanded="data.expanded">Trigger</components.AsyncComp>`
          const { container, load } = await hydrateLate(
            compCode,
            inSuspense ? `<Suspense>${content}</Suspense>` : content,
            data,
          )
          const button = container.querySelector('button')!
          await load()
          expect(container.querySelector('button')).toBe(button)
          expect(button.outerHTML).toBe(
            `<button aria-expanded="false"><!--[-->Trigger<!--]--></button>`,
          )

          data.value.expanded = true
          await nextTick()
          expect(button.getAttribute('aria-expanded')).toBe('true')
        },
      )

      test('hydrate vapor child component', async () => {
        const data = ref({ n: 1 })
        const childCode = `<i>{{ data.n }}</i>`
        const { container, load } = await hydrateLate(
          `<script setup>const components = _components</script><template><b><components.Child /></b></template>`,
          `<components.AsyncComp />`,
          data,
          [
            { Child: compileVaporComponent(childCode, data, undefined, true) },
            { Child: compileVaporComponent(childCode, data) },
          ],
        )
        const i = container.querySelector('i')!
        await load()
        expect(container.querySelector('i')).toBe(i)

        data.value.n = 2
        await nextTick()
        expect(i.textContent).toBe('2')
      })

      test('hydrate the fallback of a vapor slot outlet', async () => {
        const data = ref({ show: false })
        const { container, load } = await hydrateLate(
          `<template><div><slot><p>fallback</p></slot></div></template>`,
          `<components.AsyncComp><b v-if="data.show">b</b></components.AsyncComp>`,
          data,
        )
        const p = container.querySelector('p')!
        await load()
        expect(container.querySelector('p')).toBe(p)

        data.value.show = true
        await nextTick()
        expect(container.querySelector('div')!.innerHTML).toBe(
          `<!--[!--><b>b</b><!--if--><!--]-->`,
        )
      })
    })

    // KeepAlive parks a hidden branch in its storage container: the
    // server-rendered DOM is disconnected but kept for reactivation
    describe('under KeepAlive', () => {
      const setup = async (
        exclude?: string,
        hydrate?: HydrationStrategy,
        nested = false,
      ) => {
        const data = ref({
          show: true,
          exclude,
          spy: vi.fn(),
          deactivated: vi.fn(),
          unmounted: vi.fn(),
        })
        const compCode = `
          <script setup vapor>
            import { onDeactivated, onUnmounted } from 'vue'
            defineOptions({ name: 'Inner' })
            const data = _data
            onDeactivated(() => data.value.deactivated())
            onUnmounted(() => data.value.unmounted())
          </script>
          <template>
            <button @click="data.spy">hello!</button>
          </template>`
        const appCode = `
          <KeepAlive :exclude="data.exclude">
            <components.Child v-if="data.show" />
          </KeepAlive>`
        // the async component is the cached component, or sits inside it
        const child = (AsyncComp: any, ssr: boolean) =>
          nested
            ? compileVaporComponent(
                `<div><components.AsyncComp /></div>`,
                data,
                { AsyncComp },
                ssr,
              )
            : AsyncComp

        const SSRAsync = defineAsyncComponent(() =>
          Promise.resolve(
            compileVaporComponent(compCode, data, undefined, true),
          ),
        )
        const html = await VueServerRenderer.renderToString(
          runtimeDom.createSSRApp(
            compileVaporComponent(
              appCode,
              data,
              { Child: child(SSRAsync, true) },
              true,
            ),
          ),
        )

        let resolve!: () => void
        const Comp = compileVaporComponent(compCode, data)
        const AsyncComp = defineVaporAsyncComponent({
          loader: () =>
            new Promise(r => {
              resolve = () => r(Comp)
            }),
          hydrate,
        })
        const { container } = await mountWithHydration(html, appCode, data, {
          Child: child(AsyncComp, false),
        })
        const button = container.querySelector('button')!
        return { data, container, button, resolve }
      }

      test.each([
        ['no strategy', undefined, false],
        ['hydrateOnIdle', hydrateOnIdle(), false],
        ['inside the cached component', undefined, true],
      ])(
        'hydrates after being hidden before the loader resolved (%s)',
        async (_, hydrate, nested) => {
          const { data, container, button, resolve } = await setup(
            undefined,
            hydrate,
            nested,
          )

          data.value.show = false
          await nextTick()
          expect(container.querySelector('button')).toBeNull()

          // the loader resolves (and an idle strategy fires) while parked
          resolve()
          await new Promise(r => setTimeout(r, 10))

          data.value.show = true
          await nextTick()
          expect(container.querySelector('button')).toBe(button)
          triggerEvent('click', button)
          expect(data.value.spy).toHaveBeenCalledTimes(1)
        },
      )

      // the wrapper enters the cache unresolved; the resolved name decides
      // whether it stays, and re-entering mounts the resolved component itself
      test('prunes the entry hidden before the loader resolved to an excluded name', async () => {
        const { data, container, button, resolve } = await setup('Inner')

        data.value.show = false
        await nextTick()
        resolve()
        await new Promise(r => setTimeout(r))

        data.value.show = true
        await nextTick()
        const fresh = container.querySelector('button')!
        expect(fresh).not.toBe(button)
        expect(container.innerHTML).toBe('<button>hello!</button><!--if-->')
        triggerEvent('click', fresh)
        expect(data.value.spy).toHaveBeenCalledTimes(1)
      })

      test('unmounts the component hydrated under an excluded name when hidden', async () => {
        const { data, container, button, resolve } = await setup('Inner')

        resolve()
        await new Promise(r => setTimeout(r))
        triggerEvent('click', button)
        expect(data.value.spy).toHaveBeenCalledTimes(1)

        data.value.show = false
        await nextTick()
        expect(data.value.deactivated).not.toHaveBeenCalled()
        expect(data.value.unmounted).toHaveBeenCalledTimes(1)

        data.value.show = true
        await nextTick()
        const fresh = container.querySelector('button')!
        expect(fresh).not.toBe(button)
        expect(container.innerHTML).toBe('<button>hello!</button><!--if-->')
        triggerEvent('click', fresh)
        expect(data.value.spy).toHaveBeenCalledTimes(2)
      })
    })

    // the server marks the boundary of each wrapper in tree order, whatever
    // order the loaders resolve in
    test('useId in async components resolved out of order', async () => {
      const data = ref({})
      const childCode = `
        <script setup>
        import { useId } from 'vue'
        const id = useId()
        </script>
        <template>
          <p :id="id">{{ id }}</p>
        </template>
      `
      const appCode = `
        <components.A />
        <components.B />
      `
      const SSRChild = compileVaporComponent(childCode, data, undefined, true)
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(
          compileVaporComponent(
            appCode,
            data,
            {
              A: defineAsyncComponent(() => Promise.resolve(SSRChild)),
              B: defineAsyncComponent(() => Promise.resolve(SSRChild)),
            },
            true,
          ),
        ),
      )
      expect(html).toContain('<p id="v-0-0">v-0-0</p>')
      expect(html).toContain('<p id="v-1-0">v-1-0</p>')

      const Child = compileVaporComponent(childCode, data)
      let resolveA!: () => void
      let resolveB!: () => void
      const A = defineVaporAsyncComponent(
        () => new Promise<any>(r => (resolveA = () => r(Child))),
      )
      const B = defineVaporAsyncComponent(
        () => new Promise<any>(r => (resolveB = () => r(Child))),
      )
      const { container } = await mountWithHydration(html, appCode, data, {
        A,
        B,
      })

      resolveB()
      await new Promise(r => setTimeout(r))
      resolveA()
      await new Promise(r => setTimeout(r))

      const ps = [...container.querySelectorAll('p')]
      expect(ps.map(p => p.id)).toEqual(['v-0-0', 'v-1-0'])
      expect(ps.map(p => p.textContent)).toEqual(['v-0-0', 'v-1-0'])
    })
  })

  // deferred, the wrapper takes the range it shared with the component
  // around it whole: a keyed move takes its markers along
  describe('deferred as the single root of a keyed component', () => {
    const host = `<components.AsyncPage />`
    const list = `<section>
      <components.Host v-for="i in data" :key="i" />
    </section>`
    const vaporPage = (data: any, ssr: boolean) =>
      compileVaporComponent(`<i>one</i><b>two</b>`, data, {}, ssr)

    async function setup(
      makePage: (data: any, ssr: boolean) => any,
      hydrate?: HydrationStrategy,
    ) {
      const data = ref([1, 2])
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(
          compileVaporComponent(
            list,
            data,
            {
              Host: compileVaporComponent(
                host,
                data,
                { AsyncPage: makePage(data, true) },
                true,
              ),
            },
            true,
          ),
        ),
      )
      let resolve!: () => void
      const AsyncPage = defineVaporAsyncComponent({
        loader: () =>
          new Promise<any>(r => {
            resolve = () => r(makePage(data, false))
          }),
        hydrate,
      })
      const container = document.createElement('div')
      document.body.appendChild(container)
      container.innerHTML = html
      const nodes = [...container.querySelectorAll('i, b')]
      const app = createVaporSSRApp(
        compileVaporComponent(list, data, {
          Host: compileVaporComponent(host, data, { AsyncPage }),
        }),
      )
      app.use(runtimeVapor.vaporInteropPlugin)
      app.mount(container)

      data.value.reverse()
      await nextTick()
      resolve()
      await new Promise(r => setTimeout(r))
      return { container, nodes }
    }

    test('adopts its roots where they moved, through a vdom component', async () => {
      const { container, nodes } = await setup((data, ssr) =>
        compileVaporComponent(
          `<components.Wrapper />`,
          data,
          {
            Wrapper: compile(
              `<script setup>const components = _components</script>
              <template><components.Inner /></template>`,
              data,
              { Inner: vaporPage(data, ssr) },
              { vapor: false, ssr },
            ),
          },
          ssr,
        ),
      )
      expect([...container.querySelectorAll('i, b')]).toEqual([
        nodes[2],
        nodes[3],
        nodes[0],
        nodes[1],
      ])
    })

    test('a hydration strategy walks its own roots', async () => {
      const roots: string[][] = []
      await setup(vaporPage, (_, forEach) => {
        const tags: string[] = []
        forEach(el => tags.push(el.tagName))
        roots.push(tags)
      })
      expect(roots).toEqual([
        ['I', 'B'],
        ['I', 'B'],
      ])
    })
  })

  // a disabled Teleport renders in place, between markers of its own
  test('hydrates on interaction with a disabled Teleport as its root', async () => {
    const data = ref({ click: vi.fn() })
    const makePage = (ssr: boolean) =>
      compileVaporComponent(
        `<components.Portal />`,
        data,
        {
          Portal: compileVaporComponent(
            `<Teleport disabled to="body">
              <button @click="data.click">open</button>
            </Teleport>`,
            data,
            {},
            ssr,
          ),
        },
        ssr,
      )
    const app = `<components.AsyncPage />`
    const html = await VueServerRenderer.renderToString(
      runtimeDom.createSSRApp(
        compileVaporComponent(app, data, { AsyncPage: makePage(true) }, true),
      ),
    )
    const { container } = await mountWithHydration(html, app, data, {
      AsyncPage: defineVaporAsyncComponent({
        loader: () => Promise.resolve(makePage(false)),
        hydrate: hydrateOnInteraction('click'),
      }),
    })
    const button = container.querySelector('button')!
    await new Promise(r => setTimeout(r))
    triggerEvent('click', button)
    await nextTick()
    triggerEvent('click', button)
    expect(data.value.click).toHaveBeenCalled()
  })

  test('hydrates an async component whose only root is initially empty text', async () => {
    const data = ref({ text: '' })
    const code = '<section><components.AsyncText /></section>'
    const text = '{{ data.text }}'
    const html = await VueServerRenderer.renderToString(
      runtimeDom.createSSRApp(
        compileVaporComponent(
          code,
          data,
          {
            AsyncText: defineAsyncComponent(() =>
              Promise.resolve(compileVaporComponent(text, data, {}, true)),
            ),
          },
          true,
        ),
      ),
    )
    expect(html).toBe('<section></section>')
    const { container } = await mountWithHydration(html, code, data, {
      AsyncText: defineVaporAsyncComponent(() =>
        Promise.resolve(compileVaporComponent(text, data)),
      ),
    })
    await new Promise(r => setTimeout(r))
    data.value.text = 'ready'
    await nextTick()
    expect(container.textContent).toBe('ready')
  })

  // #6638
  test.each([
    'eager',
    'lazy',
    'reject',
    'remove',
    'loaded',
    'unsuspensible',
  ] as const)(
    'Suspense waits for the loader of a hydrating async component (%s)',
    async mode => {
      const events: string[] = []
      const data = ref({ events, show: true })
      const code = `<script setup>
        const data = _data
        data.value.events.push('setup')
      </script><template><button @click="data.events.push('click')">ready</button></template>`
      const host = `<script setup>
        const components = _components
        const data = _data
      </script><template>
        <Suspense @resolve="data.events.push('resolve')"><div><components.Child v-if="data.show"/></div></Suspense>
      </template>`
      const container = document.createElement('div')
      container.innerHTML = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(
          compile(
            host,
            data,
            { Child: compile(code, data, {}, { ssr: true }) },
            { vapor: false, ssr: true },
          ),
        ),
      )
      document.body.appendChild(container)
      const button = container.querySelector('button')!
      events.length = 0

      const child = compile(code, data)
      let release!: () => void
      let trigger!: () => void
      const loader = vi.fn(
        () =>
          new Promise<typeof child>((resolve, reject) => {
            release = () =>
              mode === 'reject' ? reject(new Error('loader')) : resolve(child)
          }),
      )
      const Child = defineVaporAsyncComponent({
        loader,
        errorComponent: child,
        suspensible: mode !== 'unsuspensible',
        hydrate:
          mode === 'lazy'
            ? go => {
                trigger = go
              }
            : undefined,
      })
      const app = runtimeDom.createSSRApp(
        compile(host, data, { Child }, { vapor: false }),
      )
      app.use(runtimeVapor.vaporInteropPlugin)
      app.config.errorHandler = (err, _, info) =>
        events.push(`${(err as Error).message}: ${info}`)
      if (mode === 'loaded') {
        const loaded = (Child as any).__asyncLoader()
        release()
        await loaded
      }
      app.mount(container)
      expect(events).toEqual(
        mode === 'loaded'
          ? ['setup', 'resolve']
          : mode === 'unsuspensible'
            ? ['resolve']
            : [],
      )
      if (mode === 'remove') {
        data.value.show = false
        await nextTick()
        expect(events).toEqual([])
      }

      release()
      await new Promise(r => setTimeout(r))
      expect(loader).toHaveBeenCalledTimes(1)
      if (mode === 'remove' || mode === 'reject') {
        expect(events).toEqual(
          mode === 'reject'
            ? ['loader: async component loader', 'resolve']
            : ['resolve'],
        )
        if (mode === 'reject') {
          // a failed loader is retried on the next mount
          data.value.show = false
          await nextTick()
          data.value.show = true
          await nextTick()
          expect(loader).toHaveBeenCalledTimes(2)
        }
      } else {
        if (mode === 'lazy') {
          expect(events).toEqual(['resolve'])
          trigger()
        }
        expect(container.querySelector('button')).toBe(button)
        button.click()
        expect(events).toEqual(
          mode === 'lazy' || mode === 'unsuspensible'
            ? ['resolve', 'setup', 'click']
            : ['setup', 'resolve', 'click'],
        )
      }
      app.unmount()
    },
  )

  // a server bundle takes `vue` from its bundler build, so the server gets the
  // same wrapper as the client
  describe('defineVaporAsyncComponent on the server', () => {
    const chart = `<script setup vapor>
      import { ref } from 'vue'
      defineProps(['n'])
      const count = ref(0)
    </script>
    <template><button @click="count++">{{ n }}: {{ count }}</button></template>`
    const page = `<script setup vapor>
      import { defineVaporAsyncComponent } from 'vue'
      const Chart = defineVaporAsyncComponent(_data.value)
    </script>
    <template><main><Chart :n="1" class="chart" /></main></template>`

    test('renders the component and hydrates it in place', async () => {
      const load = (ssr: boolean) =>
        ref(() => Promise.resolve(compileVaporComponent(chart, ref(), {}, ssr)))
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(
          compileVaporComponent(page, load(true), {}, true),
        ),
      )
      expect(html).toBe(`<main><button class="chart">1: 0</button></main>`)

      const { container } = await mountWithHydration(html, page, load(false))
      const button = container.querySelector('button')!
      await new Promise(r => setTimeout(r))
      triggerEvent('click', button)
      await nextTick()
      expect(container.innerHTML).toBe(
        `<main><button class="chart">1: 1</button></main>`,
      )
      expect(container.querySelector('button')).toBe(button)
    })

    test('renders the error component, and loads again for the next request', async () => {
      const compileSSR = (code: string) =>
        compileVaporComponent(code, ref(), {}, true)
      const loader = vi
        .fn()
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValue(compileSSR(`<p>loaded</p>`))
      const Chart: any = defineVaporAsyncComponent({
        loader,
        errorComponent: compileSSR(
          `<script setup vapor>defineProps(['error'])</script>
          <template><p>{{ error.message }}</p></template>`,
        ),
      })
      const request = () => {
        const app = runtimeDom.createSSRApp(Chart)
        app.config.errorHandler = () => {}
        return VueServerRenderer.renderToString(app)
      }
      expect(await request()).toBe('<p>offline</p>')
      expect(await request()).toBe('<p>loaded</p>')
      expect(await request()).toBe('<p>loaded</p>')
      expect(loader).toHaveBeenCalledTimes(2)
    })

    test('does not share a component between wrappers of one loader', async () => {
      let loads = 0
      const loader = () =>
        Promise.resolve(
          compileVaporComponent(`<p>${++loads}</p>`, ref(), {}, true),
        )
      const request = () =>
        VueServerRenderer.renderToString(
          runtimeDom.createSSRApp(
            compileVaporComponent(page, ref(loader), {}, true),
          ),
        )
      expect(await request()).toBe('<main><p n="1" class="chart">1</p></main>')
      expect(await request()).toBe('<main><p n="1" class="chart">2</p></main>')
    })
  })
})
