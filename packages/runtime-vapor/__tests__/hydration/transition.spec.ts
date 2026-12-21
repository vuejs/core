import { defineAsyncComponent, nextTick, reactive, ref } from '@vue/runtime-dom'
import {
  VueServerRenderer,
  compile,
  runtimeDom,
  runtimeVapor,
  stripAnchors,
} from '../_utils'
import {
  compileVaporComponent,
  formatHtml,
  mountWithHydration,
  setupHydrationTest,
  testHydration,
  testWithVDOMApp,
  triggerEvent,
} from './_helpers'
import { defineVaporAsyncComponent } from '../../src'
import { setIsHydratingEnabled } from '../../src/dom/hydration'

setupHydrationTest()

describe('Vapor Mode hydration', () => {
  describe('transition', async () => {
    // A Transition turns its feature on in its own setup, after its entry
    // into hydration: the first one of a runtime must pass the range at the
    // cursor on to its child all the same. Keep this the first Transition
    // this file mounts.
    test('the first Transition passes its child range on', async () => {
      const data = ref('a')
      const { container, html } = await testHydration(
        `<template>
          <Transition :css="false"><components.Host /></Transition>
          <p>{{ data }}</p>
        </template>`,
        {
          Host: `<template><components.Middle /><!--preserved--></template>`,
          Middle: `<template><components.Leaf /></template>`,
          Leaf: `<template><div>leaf</div></template>`,
        },
        data,
      )
      expect(container.innerHTML).toBe(html)
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()
      expect(`Hydration children mismatch`).not.toHaveBeenWarned()

      const p = container.querySelector('p')
      data.value = 'b'
      await nextTick()
      expect(container.querySelector('p')).toBe(p)
      expect(p!.textContent).toBe('b')
    })

    test('hydrates a slot fallback', async () => {
      const data = reactive({ show: false })
      const { container } = await testHydration(
        `<template>
          <components.Child>
            <template v-if="data.show">
              <span>content</span>
            </template>
          </components.Child>
        </template>`,
        {
          Child: `<template>
            <Transition :css="false">
              <slot><div>fallback</div></slot>
            </Transition>
          </template>`,
        },
        data,
      )

      expect(`Hydration node mismatch`).not.toHaveBeenWarned()
      expect(container.innerHTML).toBe(
        `<!--[!--><!--if--><div>fallback</div><!--]-->`,
      )

      data.show = true
      await nextTick()
      expect(container.textContent).toBe('content')

      data.show = false
      await nextTick()
      expect(container.textContent).toBe('fallback')
    })

    // the slot comes from a vdom parent: a vdom slot outlet hosts the fallback
    test('an adopted slot fallback leaves with a transition under a vdom parent', async () => {
      const data = reactive({ fb: true })
      const { container } = await testWithVDOMApp(
        `<script setup>const components = _components</script>
        <template><section><components.Child /></section></template>`,
        {
          Child: {
            code: `<script setup>const data = _data</script>
            <template>
              <Transition><slot><p v-if="data.fb">fb</p></slot></Transition>
            </template>`,
            vapor: true,
          },
        },
        data,
      )
      const p = container.querySelector('p')!
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()

      data.fb = false
      await nextTick()
      expect(p.isConnected).toBe(true)
      expect(p.className).toBe('v-leave-from v-leave-active')
    })

    test('transition appear', async () => {
      const { container } = await testHydration(
        `<template>
          <transition appear>
            <div>foo</div>
          </transition>
        </template>`,
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<div style="" class="v-enter-from v-enter-active">foo</div>"`,
      )
      expect(`mismatch`).not.toHaveBeenWarned()
    })

    test('transition appear work with pre-existing class', async () => {
      const { container } = await testHydration(
        `<template>
          <transition appear>
            <div class="foo">foo</div>
          </transition>
        </template>`,
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<div class="foo v-enter-from v-enter-active" style="">foo</div>"`,
      )
      expect(`mismatch`).not.toHaveBeenWarned()
    })

    test('transition appear work with empty content', async () => {
      const data = ref(true)
      const { container } = await testHydration(
        `<template>
          <transition appear>
            <slot v-if="data"></slot>
            <span v-else>foo</span>
          </transition>
        </template>`,
        undefined,
        data,
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[0-->
        <!--[--><!--]-->
        <!--]-->
        "
      `,
      )
      expect(`mismatch`).not.toHaveBeenWarned()

      data.value = false
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[0-->
        <!--[--><span class="v-enter-from v-enter-active">foo</span><!--]-->
        "
      `,
      )
    })

    test('transition appear with v-if', async () => {
      const data = ref(false)
      const { container } = await testHydration(
        `<template>
          <transition appear>
            <div v-if="data">foo</div>
          </transition>
        </template>`,
        undefined,
        data,
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`"<!---->"`)
      expect(`mismatch`).not.toHaveBeenWarned()
    })

    test('transition appear with v-show', async () => {
      const data = ref(false)
      const { container } = await testHydration(
        `<template>
          <transition appear>
            <div v-show="data">foo</div>
          </transition>
        </template>`,
        undefined,
        data,
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<div style="display:none;">foo</div>"`,
      )
      expect(`mismatch`).not.toHaveBeenWarned()
    })

    // the v-show state outlives what the hook does to the display; a v-if
    // root appears hidden too
    test('transition appear with v-show and a before-enter hook setting display', async () => {
      const data = ref({
        ok: true,
        show: false,
        onBeforeEnter: (el: HTMLElement) => (el.style.display = 'block'),
      })
      const { container } = await testHydration(
        `<template>
          <Transition appear :css="false" @before-enter="data.onBeforeEnter">
            <div v-if="data.ok" v-show="data.show">foo</div>
          </Transition>
        </template>`,
        undefined,
        data,
      )
      expect(container.innerHTML).toBe(`<div style="display: none;">foo</div>`)
      expect(`mismatch`).not.toHaveBeenWarned()
    })

    test('transition appear with slotted v-show', async () => {
      const data = ref(false)
      const { container } = await testHydration(
        `<template>
          <transition appear>
            <components.Child>
              <div v-show="data">foo</div>
            </components.Child>
          </transition>
        </template>`,
        {
          Child: `<template><slot /></template>`,
        },
        data,
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><div style="display:none;">foo</div><!--]-->
        "
      `,
      )
      expect(`mismatch`).not.toHaveBeenWarned()
    })

    test('transition appear with forwarded slotted v-show', async () => {
      const data = ref(false)
      const { container } = await testHydration(
        `<template>
          <transition appear>
            <components.Parent>
              <div v-show="data">foo</div>
            </components.Parent>
          </transition>
        </template>`,
        {
          Parent: `<template><components.Child><slot /></components.Child></template>`,
          Child: `<template><slot /></template>`,
        },
        data,
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[-->
        <!--[--><div style="display:none;">foo</div><!--]-->
        <!--]-->
        "
      `,
      )
      expect(`mismatch`).not.toHaveBeenWarned()
    })

    test('transition appear w/ event listener', async () => {
      const { container } = await testHydration(
        `<script setup>
          import { ref } from 'vue'
          const count = ref(0)
        </script>
        <template>
          <transition appear>
            <button @click="count++">{{ count }}</button>
          </transition>
        </template>`,
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<button style="" class="v-enter-from v-enter-active">0</button>"`,
      )

      triggerEvent('click', container.querySelector('button')!)
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<button style="" class="v-enter-from v-enter-active">1</button>"`,
      )
    })

    test('transition should hydrate empty v-if placeholder without fragment markers', async () => {
      const data = ref(false)
      const { container } = await testHydration(
        `<template>
          <Transition :css="false">
            <div v-if="data">foo</div>
          </Transition>
        </template>`,
        undefined,
        data,
      )

      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`"<!---->"`)
      expect(`mismatch`).not.toHaveBeenWarned()

      data.value = true
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<div>foo</div><!---->"`,
      )

      data.value = false
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`"<!---->"`)
    })

    test('transition appear should not break following component hydration', async () => {
      const data = ref('initial')
      const { container, html } = await testHydration(
        `<template>
          <div>
            <Transition :css="false" appear>
              <p>{{ data }}</p>
            </Transition>
            <components.Second />
          </div>
        </template>`,
        {
          Second: `<template><i>{{ data }}</i></template>`,
        },
        data,
      )

      expect(html).toBe(
        '<div><template><p>initial</p></template><i>initial</i></div>',
      )
      expect(container.innerHTML).toBe(
        '<div><p style="">initial</p><i>initial</i></div>',
      )

      data.value = 'updated'
      await nextTick()
      expect(container.innerHTML).toBe(
        '<div><p style="">updated</p><i>updated</i></div>',
      )
    })

    test.each([
      [
        'inside a dynamic native element',
        `<script setup vapor>const tag = 'button'</script>
        <template>
          <Transition :css="false">
            <div v-if="true"><component :is="tag"><slot /></component></div>
          </Transition>
        </template>`,
        'default',
        'button',
      ],
      [
        'forwarded through a component',
        `<template>
          <components.Dialog>
            <template #footer><slot name="footer" /></template>
          </components.Dialog>
        </template>`,
        'footer',
        'footer',
      ],
    ])(
      'hydrates every VDOM slot child below the transition root %s',
      async (_, child, slot, selector) => {
        const data = reactive({ first: 'first', last: 'last', hits: 0 })
        const { container } = await testWithVDOMApp(
          `<script setup>
            const data = _data
            const components = _components
          </script>
          <template>
            <components.Child>
              <template #${slot}>
                <i>{{ data.first }}</i>
                <b @click="data.hits++">{{ data.last }}</b>
              </template>
            </components.Child>
          </template>`,
          {
            Dialog: `<template>
              <Transition :css="false">
                <div v-if="true"><footer><slot name="footer" /></footer></div>
              </Transition>
            </template>`,
            Child: child,
          },
          data,
        )
        const outlet = container.querySelector(selector)!
        const last = outlet.querySelector('b')!
        expect(outlet.textContent).toBe('firstlast')

        triggerEvent('click', last)
        data.first = 'updated-first'
        data.last = 'updated-last'
        await nextTick()

        expect({ text: outlet.textContent, hits: data.hits }).toEqual({
          text: 'updated-firstupdated-last',
          hits: 1,
        })
        expect(outlet.querySelector('b')).toBe(last)
        expect(`Hydration node mismatch`).not.toHaveBeenWarned()
        expect(`Hydration children mismatch`).not.toHaveBeenWarned()
        expect(
          '<transition> can only be used on a single element or component',
        ).not.toHaveBeenWarned()
      },
    )

    // A child whose root renders after the Transition hydrated: an async
    // setup (direct, or as a sync component's root) under a vdom Suspense,
    // or an async wrapper still loading. vdom appear-hydrates element
    // children only; its Suspense-hydrated async setup child is the control.
    describe('appear with a child rendering its root later', () => {
      beforeEach(() => {
        setIsHydratingEnabled(false)
      })

      const children: Record<string, string> = {
        'an async setup component': `<components.AsyncItem v-if="data.show" />`,
        'a component rooted in one': `<components.Wrapper v-if="data.show" />`,
        'an async wrapper loading': `<components.Lazy v-if="data.show" />`,
      }

      async function run(vapor: boolean, mode: string, content: string) {
        const log: string[] = []
        const data = ref<any>({
          show: true,
          dones: [] as (() => void)[],
          onBeforeEnter: (el: Element) => log.push('enter:' + el.className),
          onLeave: (el: Element, done: () => void) => {
            log.push('leave:' + el.className)
            data.value.dones.push(done)
          },
        })
        const srcs: Record<string, string> = {
          Item: `<template><div class="item">item</div></template>`,
          AsyncItem: `
            <script setup>
            await Promise.resolve()
            </script>
            <template><div class="item">item</div></template>`,
          Wrapper: `<template><components.AsyncItem /></template>`,
          Host: `
            <template>
              <Transition
                appear
                ${mode === 'default' ? '' : `mode="${mode}"`}
                :css="false"
                @before-enter="data.onBeforeEnter"
                @leave="data.onLeave"
              >
                ${content}
                <div v-else class="fallback">fb</div>
              </Transition>
            </template>`,
          App: `
            <template>
              <Suspense><components.Host /></Suspense>
            </template>`,
        }
        const build = (ssr: boolean) => {
          const components: Record<string, any> = {}
          for (const name in srcs) {
            if (name === 'Host') {
              const load = () => Promise.resolve(components.Item)
              components.Lazy =
                vapor && !ssr
                  ? defineVaporAsyncComponent(load)
                  : defineAsyncComponent(load)
            }
            const src = srcs[name].includes('<script')
              ? srcs[name]
              : `<script setup>const data = _data; const components = _components;</script>` +
                srcs[name]
            components[name] = compile(src, data, components, {
              vapor: vapor && name !== 'App',
              ssr,
            })
          }
          return components
        }
        const html = await VueServerRenderer.renderToString(
          runtimeDom.createSSRApp(build(true).App),
        )
        const container = document.createElement('div')
        document.body.appendChild(container)
        container.innerHTML = html
        const app = runtimeDom
          .createSSRApp(build(false).App)
          .use(runtimeVapor.vaporInteropPlugin)
        app.mount(container)

        const dom = () =>
          Array.from(container.querySelectorAll('div'))
            .map(
              el =>
                el.className +
                ((el as HTMLElement).style.display ? '[hidden]' : ''),
            )
            .join(',')
        const flush = async () => {
          await nextTick()
          await new Promise(r => setTimeout(r))
          await nextTick()
        }
        await flush()
        log.push('hydrated ' + dom())
        for (const step of ['off', 'done', 'on', 'done']) {
          if (step === 'done') {
            data.value.dones.shift()()
          } else {
            data.value.show = step === 'on'
          }
          await flush()
          log.push(step + ' ' + dom())
        }
        app.unmount()
        return log
      }

      describe.each(['out-in', 'in-out', 'default'])('%s', mode => {
        test.each(Object.entries(children))(
          '%s hydrates on screen and transitions afterwards',
          async (_, content) => {
            const control = await run(
              false,
              mode,
              children['an async setup component'],
            )
            expect(await run(true, mode, content)).toEqual(control)
            expect('mismatch').not.toHaveBeenWarned()
          },
        )
      })
    })

    // the client renders the branch the server did not anew: that element
    // appears, not the server one it replaces
    test('transition appear on a v-if branch the server did not render', async () => {
      const { container } = await testHydration(
        `<template>
          <transition appear>
            <div v-if="data">a</div>
            <div v-else>b</div>
          </transition>
          <i>tail</i>
        </template>`,
        undefined,
        ref(false),
        { serverData: ref(true) },
      )
      const div = container.querySelector('div')!
      expect(div.textContent).toBe('b')
      expect(div.className).toBe('v-enter-from v-enter-active')
      expect(container.querySelectorAll('i')).toHaveLength(1)
      expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
    })

    test('hydrates a transition attribute without taking it as hooks', async () => {
      const data = ref({ show: true, name: 'all duration-200' })
      const { container } = await testHydration(
        // the <Transition> turns on the transition hooks that read `$transition`
        `<template>
          <Transition :css="false"><p v-if="data.show">a</p></Transition>
          <components.Child v-if="data.show" :transition="data.name" />
        </template>`,
        { Child: `<template><div>b</div></template>` },
        data,
      )
      expect(stripAnchors(container.innerHTML)).toBe(
        '<p>a</p><div transition="all duration-200">b</div>',
      )

      data.value.show = false
      await nextTick()
      expect(stripAnchors(container.innerHTML)).toBe('')
    })

    test('transition with a falsy appear leaves the element displayed', async () => {
      const data = ref({ appear: false })
      const { container } = await testHydration(
        `<template>
          <Transition :appear="data.appear" :css="false">
            <div>foo</div>
          </Transition>
        </template>`,
        undefined,
        data,
      )
      expect(container.innerHTML).toBe(`<div>foo</div>`)
      expect(`mismatch`).not.toHaveBeenWarned()
    })

    test('transition appear with a shown v-show', async () => {
      const data = ref(true)
      const { container } = await testHydration(
        `<template>
          <Transition appear :css="false">
            <div v-show="data" style="display: flex">foo</div>
          </Transition>
        </template>`,
        undefined,
        data,
      )
      expect(`mismatch`).not.toHaveBeenWarned()

      // the display v-show restores is the element's own
      const div = container.querySelector('div')!
      data.value = false
      await nextTick()
      expect(div.style.display).toBe('none')
      data.value = true
      await nextTick()
      expect(div.style.display).toBe('flex')
    })

    test('transition appear with slot content binding its own style', async () => {
      const data = ref({ color: 'red' })
      const { container } = await testHydration(
        `<template>
          <components.Child>
            <div :style="{ color: data.color }">foo</div>
          </components.Child>
        </template>`,
        {
          Child: `<template>
            <Transition appear :css="false">
              <slot />
            </Transition>
          </template>`,
        },
        data,
      )
      expect(`mismatch`).not.toHaveBeenWarned()
      expect(container.querySelector('div')!.style.cssText).toBe('color: red;')
    })

    test('attrs falling through a slot leave out what an appear hook wrote', async () => {
      const data = ref<any>({
        style: undefined,
        onBeforeEnter: (el: HTMLElement) => (el.style.height = '0px'),
        onAfterEnter: (el: HTMLElement) => (el.style.height = ''),
      })
      const { container } = await testHydration(
        `<template>
          <components.Child :style="data.style">
            <div style="width: 1px">foo</div>
          </components.Child>
        </template>`,
        {
          Child: `<template>
            <Transition
              appear
              :css="false"
              @before-enter="data.onBeforeEnter"
              @after-enter="data.onAfterEnter"
            >
              <slot />
            </Transition>
          </template>`,
        },
        data,
      )
      const div = container.querySelector('div')!
      await nextTick()
      expect(div.style.cssText).toBe('width: 1px;')

      data.value.style = { color: 'red' }
      await nextTick()
      expect(div.style.cssText).toBe('width: 1px; color: red;')
      expect(`mismatch`).not.toHaveBeenWarned()
    })

    // what the server rendered for the content's own bindings is not its
    // template style
    test('attrs falling through a slot leave the content its own v-show and style after an appear', async () => {
      const data = ref<any>({
        show: false,
        own: { width: '1px' },
        style: undefined,
        onBeforeEnter: (el: HTMLElement) => (el.style.height = '0px'),
        onAfterEnter: (el: HTMLElement) => (el.style.height = ''),
      })
      const { container } = await testHydration(
        `<template>
          <components.Child :style="data.style">
            <div v-show="data.show" :style="data.own">foo</div>
          </components.Child>
        </template>`,
        {
          Child: `<template>
            <Transition
              appear
              :css="false"
              @before-enter="data.onBeforeEnter"
              @after-enter="data.onAfterEnter"
            >
              <slot />
            </Transition>
          </template>`,
        },
        data,
      )
      const div = container.querySelector('div')!
      await nextTick()
      expect(div.style.cssText).toBe('width: 1px; display: none;')

      data.value.show = true
      data.value.own = null
      await nextTick()
      expect(div.style.cssText).toBe('')

      data.value.style = { color: 'red' }
      await nextTick()
      expect(div.style.cssText).toBe('color: red;')
      expect(`mismatch`).not.toHaveBeenWarned()
    })

    // the Transition replaces the <template> that is the one unit of the
    // component around it, before that component renders a root past it
    test('transition appear as the first root of a component rendering more roots than the server', async () => {
      const { container } = await testHydration(
        `<template>
          <component :is="data ? components.Multi : components.Single" />
        </template>`,
        {
          Single: `<template>
            <Transition appear><div>a</div></Transition>
          </template>`,
          Multi: `<template>
            <Transition appear><div>a</div></Transition>
            <p>b</p>
          </template>`,
        },
        ref(true),
        { serverData: ref(false) },
      )
      expect(container.querySelector('div')!.className).toBe(
        'v-enter-from v-enter-active',
      )
      expect(container.querySelector('p')!.textContent).toBe('b')
      expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
    })

    test.each([
      ['v-show="false"', 'v-show="false"', 'none'],
      ['style="display: flex"', 'style="display: flex"', 'flex'],
    ])(
      'hides and restores client display during appear hook on branch mismatch (%s)',
      async (_, branchAttr, expectedDisplay) => {
        const observed: string[] = []
        const data = ref({
          a: false,
          onBeforeEnter: (el: HTMLElement) => {
            observed.push(el.style.display)
            el.style.display = 'block'
          },
        })
        const { container } = await testHydration(
          `<template>
            <Transition appear :css="false" @before-enter="data.onBeforeEnter">
              <div v-if="data.a">a</div>
              <div v-else ${branchAttr}>b</div>
            </Transition>
          </template>`,
          undefined,
          data,
          { serverData: ref({ a: true }) },
        )
        expect(observed).toEqual(['none'])
        expect(container.querySelector('div')!.style.display).toBe(
          expectedDisplay,
        )
        expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
      },
    )

    test('runs appear hooks when server rendered comment inside template', async () => {
      const observed: string[] = []
      const onEnter = vi.fn()
      const data = ref({
        show: true,
        onBeforeEnter: (el: HTMLElement) => observed.push(el.style.display),
        onEnter,
      })
      const { container } = await testHydration(
        `<template>
          <Transition appear @before-enter="data.onBeforeEnter" @enter="data.onEnter">
            <div v-if="data.show">a</div>
          </Transition>
        </template>`,
        undefined,
        data,
        { serverData: ref({ show: false }) },
      )
      const div = container.querySelector('div')!
      expect(observed).toEqual(['none'])
      expect(onEnter).toHaveBeenCalledWith(div, expect.any(Function))
      expect(div.className).toBe('v-enter-from v-enter-active')
      expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
    })

    // v-show enters the root it owns on mount only when it shows it; the vdom
    // rows are the control
    describe('appear with a v-show root the server rendered hidden', () => {
      const sfc = (vapor: boolean, template: string) =>
        `<script setup${vapor ? ' vapor' : ''}>
          const data = _data
          const components = _components
        </script>
        <template>
          ${template}
        </template>`

      test.each(
        [
          ['on the child', `<div v-show="data.show">foo</div>`],
          ['on the root of a component child', `<components.Child />`],
          ['on a component child', `<components.Plain v-show="data.show" />`],
        ].flatMap(([name, child]) => [
          [name, 'vapor', child],
          [name, 'vdom', child],
        ]),
      )('v-show %s (%s)', async (_, mode, child) => {
        const vapor = mode === 'vapor'
        const data = reactive({ show: false, calls: [] as string[] })
        const component = (template: string) =>
          vapor ? sfc(true, template) : { code: sfc(false, template), vapor }
        await (vapor ? testHydration : testWithVDOMApp)(
          sfc(
            vapor,
            `<Transition
              appear
              :css="false"
              @before-appear="data.calls.push('beforeAppear')"
              @appear="(el, done) => { data.calls.push('appear'); done() }"
              @before-enter="data.calls.push('beforeEnter')"
              @enter="(el, done) => { data.calls.push('enter'); done() }"
            >
              ${child}
            </Transition>`,
          ),
          {
            Child: component(`<div v-show="data.show">foo</div>`),
            Plain: component(`<div>foo</div>`),
          },
          data,
        )
        await nextTick()
        expect(data.calls).toEqual([])

        data.show = true
        await nextTick()
        expect(data.calls).toEqual(['beforeEnter', 'enter'])
      })
    })

    test('reusable transition slot with hidden v-show skips appear on hydration', async () => {
      const onBeforeEnter = vi.fn()
      const onEnter = vi.fn()
      const data = ref({ show: false, onBeforeEnter, onEnter })
      const { container } = await testHydration(
        `<template>
          <components.MyTransition>
            <div v-show="data.show">foo</div>
          </components.MyTransition>
        </template>`,
        {
          MyTransition: `<template>
            <Transition
              appear
              @before-enter="data.onBeforeEnter"
              @enter="data.onEnter"
            >
              <slot />
            </Transition>
          </template>`,
        },
        data,
      )
      const div = container.querySelector('div')!
      await nextTick()
      expect(div.style.display).toBe('none')
      expect(div.className).toBe('')
      expect(onBeforeEnter).not.toHaveBeenCalled()
      expect(onEnter).not.toHaveBeenCalled()
      expect(`mismatch`).not.toHaveBeenWarned()

      data.value.show = true
      await nextTick()
      expect(div.style.display).toBe('')
      expect(onBeforeEnter).toHaveBeenCalledTimes(1)
      expect(onEnter).toHaveBeenCalledTimes(1)
    })
  })

  describe('transition-group', () => {
    test('with tag should hydrate existing container for v-for children', async () => {
      const data = ref({
        items: [1],
      })
      const code = `
        <TransitionGroup name="list" tag="ul" style="margin-top:20px;">
          <li v-for="item in data.items" :key="item">
            {{ item }}
          </li>
        </TransitionGroup>
      `
      const SSRComp = compileVaporComponent(code, data, undefined, true)
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRComp),
      )

      const { container } = await mountWithHydration(html, code, data)
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "<ul name="list" style="margin-top:20px;">
        <!--[--><li>1</li><!--]-->
        </ul>"
      `,
      )
      data.value.items.push(2)
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "<ul name="list" style="margin-top:20px;">
        <!--[--><li>1</li><li class="list-enter-from list-enter-active">2</li><!--]-->
        </ul>"
      `,
      )

      data.value.items.shift()
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "<ul name="list" style="margin-top:20px;">
        <!--[--><li class="list-leave-from list-leave-active">1</li><li class="list-enter-from list-enter-active">2</li><!--]-->
        </ul>"
      `,
      )
      expect(
        `Hydration completed but contains mismatches.`,
      ).not.toHaveBeenWarned()
    })

    test('with tag should keep nested v-for anchor inside container', async () => {
      const data = reactive({
        items: [1, 2, 3, 4, 5],
      })
      const { container } = await testWithVDOMApp(
        `<template><components.Child /></template>`,
        {
          Child: {
            code: `
              <template>
                <div class="demo">
                  <TransitionGroup name="list" tag="ul" style="margin-top:20px;">
                    <li v-for="item in data.items" :key="item">{{ item }}</li>
                  </TransitionGroup>
                </div>
              </template>
            `,
            vapor: true,
          },
        },
        data,
      )
      const ul = container.querySelector('ul')!

      data.items.splice(2, 0, 6)
      await nextTick()
      expect(formatHtml(ul.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><li>1</li><li>2</li><li class="list-enter-from list-enter-active">6</li><li>3</li><li>4</li><li>5</li><!--]-->
        "
      `,
      )
      expect(
        `Hydration completed but contains mismatches.`,
      ).not.toHaveBeenWarned()
    })

    test('with tag should remove stale SSR v-for children when client list is shorter', async () => {
      const ssrData = ref({
        items: [1, 2, 3],
      })
      const data = ref({
        items: [1],
      })
      const code = `
        <TransitionGroup :css="false" tag="ul">
          <li v-for="item in data.items" :key="item">{{ item }}</li>
        </TransitionGroup>
      `
      const SSRComp = compileVaporComponent(code, ssrData, undefined, true)
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRComp),
      )
      const { container } = await mountWithHydration(html, code, data)
      const ul = container.querySelector('ul')!

      expect(formatHtml(ul.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><li>1</li><!--]-->
        "
      `,
      )
      expect(`Hydration children mismatch`).toHaveBeenWarned()

      data.value.items.push(4)
      await nextTick()
      expect(formatHtml(ul.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><li>1</li><li>4</li><!--]-->
        "
      `,
      )
    })

    test('with tag should preserve trailing sibling when removing stale SSR v-for children', async () => {
      const ssrData = ref({
        items: [1, 2, 3],
        tail: 'tail',
      })
      const data = ref({
        items: [1],
        tail: 'tail',
      })
      const code = `
        <TransitionGroup :css="false" tag="ul">
          <li v-for="item in data.items" :key="item" class="item">{{ item }}</li>
          <li key="tail" class="tail">{{ data.tail }}</li>
        </TransitionGroup>
      `
      const SSRComp = compileVaporComponent(code, ssrData, undefined, true)
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRComp),
      )
      const { container } = await mountWithHydration(html, code, data)
      const ul = container.querySelector('ul')!

      expect(formatHtml(ul.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><li class="item">1</li><!--]-->
        <li class="tail">tail</li>"
      `,
      )
      // the list trims its own range: the sibling after it hydrates its own node
      expect(`Hydration text mismatch`).not.toHaveBeenWarned()
      expect(`Hydration children mismatch`).toHaveBeenWarned()

      data.value.items.push(4)
      data.value.tail = 'tail updated'
      await nextTick()
      expect(formatHtml(ul.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><li class="item">1</li><li class="item">4</li><!--]-->
        <li class="tail">tail updated</li>"
      `,
      )
    })

    test('with tag should keep v-for anchor before replaced trailing sibling', async () => {
      const ssrData = ref({
        items: [1, 2, 3],
        tail: 'tail',
      })
      const data = ref({
        items: [1],
        tail: 'tail',
      })
      const code = `
        <TransitionGroup :css="false" tag="div">
          <span v-for="item in data.items" :key="item">{{ item }}</span>
          <p key="tail">{{ data.tail }}</p>
        </TransitionGroup>
      `
      const SSRComp = compileVaporComponent(code, ssrData, undefined, true)
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRComp),
      )
      const { container } = await mountWithHydration(html, code, data)
      const div = container.querySelector('div')!

      expect(formatHtml(div.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><span>1</span><!--]-->
        <p>tail</p>"
      `,
      )
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()
      expect(`Hydration text mismatch`).not.toHaveBeenWarned()
      expect(`Hydration children mismatch`).toHaveBeenWarned()

      data.value.items.push(4)
      data.value.tail = 'tail updated'
      await nextTick()
      expect(formatHtml(div.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><span>1</span><span>4</span><!--]-->
        <p>tail updated</p>"
      `,
      )
    })

    test('with tag should place v-for anchor before trailing sibling without SSR close marker', async () => {
      const data = ref({
        items: [1, 2],
        tail: 'tail',
      })
      const code = `
        <TransitionGroup :css="false" tag="ul">
          <li v-for="item in data.items" :key="item">{{ item }}</li>
          <li key="tail">{{ data.tail }}</li>
        </TransitionGroup>
      `
      const SSRComp = compileVaporComponent(code, data, undefined, true)
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRComp),
      )
      const { container } = await mountWithHydration(html, code, data)
      const ul = container.querySelector('ul')!
      data.value.items.push(3)
      data.value.tail = 'tail updated'
      await nextTick()
      expect(formatHtml(ul.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><li>1</li><li>2</li><li>3</li><!--]-->
        <li>tail updated</li>"
      `,
      )

      data.value.items.shift()
      await nextTick()
      expect(formatHtml(ul.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><li>2</li><li>3</li><!--]-->
        <li>tail updated</li>"
      `,
      )
      expect(
        `Hydration completed but contains mismatches.`,
      ).not.toHaveBeenWarned()
    })

    test('with tag should reuse the close marker kept by slot content', async () => {
      // SSR only strips the slot fragment markers when the slot renders a
      // single fragment; with a trailing sibling the v-for keeps its own
      const data = ref({
        items: [1, 2],
        tail: 'tail',
      })
      const { container } = await testHydration(
        `<template>
          <components.Child>
            <li v-for="item in data.items" :key="item">{{ item }}</li>
            <li key="tail">{{ data.tail }}</li>
          </components.Child>
        </template>`,
        {
          Child: `<template>
            <TransitionGroup :css="false" tag="ul"><slot /></TransitionGroup>
          </template>`,
        },
        data,
      )
      const ul = container.querySelector('ul')!
      // the SSR close marker is the list anchor (no extra `<!--for-->`), and
      // the slot anchor follows all of the slot content
      expect(ul.innerHTML).toBe(
        `<!--[--><!--[--><li>1</li><li>2</li><!--]--><li>tail</li><!--]-->`,
      )
      data.value.items.push(3)
      data.value.tail = 'tail updated'
      await nextTick()
      expect(ul.innerHTML).toBe(
        `<!--[--><!--[--><li>1</li><li>2</li><li>3</li><!--]--><li>tail updated</li><!--]-->`,
      )
      expect(
        `Hydration completed but contains mismatches.`,
      ).not.toHaveBeenWarned()
    })

    test('with tag should keep the forwarded slot anchors after mixed slot content', async () => {
      const data = ref({
        items: [1, 2],
        tail: 'tail',
      })
      const { container } = await testHydration(
        `<template>
          <components.Outer>
            <li v-for="item in data.items" :key="item">{{ item }}</li>
            <li key="tail">{{ data.tail }}</li>
          </components.Outer>
        </template>`,
        {
          Outer: `<template><components.Inner><slot /></components.Inner></template>`,
          Inner: `<template>
            <TransitionGroup :css="false" tag="ul"><slot /></TransitionGroup>
          </template>`,
        },
        data,
      )
      const ul = container.querySelector('ul')!
      expect(ul.innerHTML).toBe(
        `<!--[--><!--[--><!--[--><li>1</li><li>2</li><!--]--><li>tail</li><!--]--><!--]-->`,
      )
      data.value.items.push(3)
      data.value.tail = 'tail updated'
      await nextTick()
      expect(ul.innerHTML).toBe(
        `<!--[--><!--[--><!--[--><li>1</li><li>2</li><li>3</li><!--]--><li>tail updated</li><!--]--><!--]-->`,
      )
      expect(
        `Hydration completed but contains mismatches.`,
      ).not.toHaveBeenWarned()
    })

    test('with tag should keep the forwarded slot anchors after mixed slot content behind an enclosing fallback', async () => {
      const data = ref({
        items: [1, 2],
        tail: 'tail',
      })
      const { container } = await testHydration(
        `<template>
          <components.Outer>
            <li v-for="item in data.items" :key="item">{{ item }}</li>
            <li key="tail">{{ data.tail }}</li>
          </components.Outer>
        </template>`,
        {
          Outer: `<template><components.Inner><slot /></components.Inner></template>`,
          Inner: `<template>
            <TransitionGroup :css="false" tag="ul">
              <slot><li>empty</li></slot>
            </TransitionGroup>
          </template>`,
        },
        data,
      )
      const ul = container.querySelector('ul')!
      expect(ul.innerHTML).toBe(
        `<!--[--><!--[--><!--[--><li>1</li><li>2</li><!--]--><li>tail</li><!--]--><!--]-->`,
      )
      data.value.items.push(3)
      data.value.tail = 'tail updated'
      await nextTick()
      expect(ul.innerHTML).toBe(
        `<!--[--><!--[--><!--[--><li>1</li><li>2</li><li>3</li><!--]--><li>tail updated</li><!--]--><!--]-->`,
      )
      expect(
        `Hydration completed but contains mismatches.`,
      ).not.toHaveBeenWarned()
    })

    test('with tag should reuse the markers a forwarded slot kept', async () => {
      const data = ref({
        items: [1, 2],
        tail: 'tail',
      })
      const { container } = await testHydration(
        `<template>
          <components.Outer>
            <li v-for="item in data.items" :key="item">{{ item }}</li>
            <li key="tail">{{ data.tail }}</li>
          </components.Outer>
        </template>`,
        {
          // the sibling after the outlet keeps the outlet's own SSR markers
          Outer: `<template>
            <components.Inner><slot /><li key="last">last</li></components.Inner>
          </template>`,
          Inner: `<template>
            <TransitionGroup :css="false" tag="ul"><slot /></TransitionGroup>
          </template>`,
        },
        data,
      )
      const ul = container.querySelector('ul')!
      expect(ul.innerHTML).toBe(
        `<!--[--><!--[--><!--[--><li>1</li><li>2</li><!--]--><li>tail</li><!--]--><li>last</li><!--]-->`,
      )
      data.value.items.push(3)
      data.value.tail = 'tail updated'
      await nextTick()
      expect(ul.innerHTML).toBe(
        `<!--[--><!--[--><!--[--><li>1</li><li>2</li><li>3</li><!--]--><li>tail updated</li><!--]--><li>last</li><!--]-->`,
      )
      expect(
        `Hydration completed but contains mismatches.`,
      ).not.toHaveBeenWarned()
    })

    test('with tag should hydrate a multi-root v-if branch without markers', async () => {
      const data = ref({ show: true, tail: 'tail' })
      const { container } = await testHydration(
        `<template>
          <TransitionGroup :css="false" tag="ul">
            <template v-if="data.show">
              <li key="a">a</li>
              <li key="b">b</li>
            </template>
            <li key="tail">{{ data.tail }}</li>
          </TransitionGroup>
        </template>`,
        {},
        data,
      )
      const ul = container.querySelector('ul')!
      expect(ul.innerHTML).toBe(
        `<!--[--><li>a</li><li>b</li><!--]--><li>tail</li>`,
      )
      data.value.show = false
      data.value.tail = 'tail updated'
      await nextTick()
      expect(ul.innerHTML).toBe(`<!--[--><!--]--><li>tail updated</li>`)
      expect(
        `Hydration completed but contains mismatches.`,
      ).not.toHaveBeenWarned()
    })

    test('with tag should hydrate a multi-root v-if branch that starts with a list', async () => {
      const data = ref({ show: true, items: [1, 2], tail: 'tail' })
      const { container } = await testHydration(
        `<template>
          <TransitionGroup :css="false" tag="ul">
            <template v-if="data.show">
              <li v-for="item in data.items" :key="item">{{ item }}</li>
              <li key="tail">{{ data.tail }}</li>
            </template>
          </TransitionGroup>
        </template>`,
        {},
        data,
      )
      const ul = container.querySelector('ul')!
      expect(ul.innerHTML).toBe(
        `<!--[--><!--[--><li>1</li><li>2</li><!--]--><li>tail</li><!--]-->`,
      )
      data.value.items.push(3)
      data.value.tail = 'tail updated'
      await nextTick()
      expect(ul.innerHTML).toBe(
        `<!--[--><!--[--><li>1</li><li>2</li><li>3</li><!--]--><li>tail updated</li><!--]-->`,
      )
      expect(
        `Hydration completed but contains mismatches.`,
      ).not.toHaveBeenWarned()
    })

    test('with tag should hydrate rows that are lists', async () => {
      const data = ref({ groups: [[1, 2], [3]], tail: 'tail' })
      const { container } = await testHydration(
        `<template>
          <TransitionGroup :css="false" tag="ul">
            <template v-for="group in data.groups" :key="group[0]">
              <li v-for="item in group" :key="item">{{ item }}</li>
            </template>
            <li key="tail">{{ data.tail }}</li>
          </TransitionGroup>
        </template>`,
        {},
        data,
      )
      const ul = container.querySelector('ul')!
      expect(ul.innerHTML).toBe(
        `<!--[--><!--[--><!--[--><li>1</li><li>2</li><!--]--><!--]--><!--[--><!--[--><li>3</li><!--]--><!--]--><!--]--><li>tail</li>`,
      )
      data.value.groups[0].push(9)
      data.value.groups.push([4])
      data.value.tail = 'tail updated'
      await nextTick()
      expect(ul.innerHTML).toBe(
        `<!--[--><!--[--><!--[--><li>1</li><li>2</li><li>9</li><!--]--><!--]--><!--[--><!--[--><li>3</li><!--]--><!--]--><li>4</li><!--for--><!--]--><li>tail updated</li>`,
      )
      expect(
        `Hydration completed but contains mismatches.`,
      ).not.toHaveBeenWarned()
    })

    test('with tag should hydrate slot rows the server wrapped', async () => {
      const data = ref({ items: [1, 2], show: true, tail: 'tail' })
      const { container } = await testHydration(
        `<template>
          <components.Child>
            <template v-for="item in data.items" :key="item">
              <template v-if="data.show"><li>{{ item }}</li></template>
            </template>
            <li key="tail">{{ data.tail }}</li>
          </components.Child>
        </template>`,
        {
          Child: `<template>
            <TransitionGroup :css="false" tag="ul"><slot /></TransitionGroup>
          </template>`,
        },
        data,
      )
      const ul = container.querySelector('ul')!
      expect(ul.innerHTML).toBe(
        `<!--[--><!--[--><!--[--><li>1</li><!--]--><!--[--><li>2</li><!--]--><!--]--><li>tail</li><!--]-->`,
      )
      data.value.items.push(3)
      data.value.tail = 'tail updated'
      await nextTick()
      expect(ul.innerHTML).toBe(
        `<!--[--><!--[--><!--[--><li>1</li><!--]--><!--[--><li>2</li><!--]--><li>3</li><!--]--><li>tail updated</li><!--]-->`,
      )
      expect(
        `Hydration completed but contains mismatches.`,
      ).not.toHaveBeenWarned()
    })

    test('with tag should anchor the slot inside the container under an outer slot', async () => {
      const data = ref({ items: [1, 2] })
      const { container } = await testHydration(
        `<template>
          <components.Wrapper>
            <components.Child>
              <li v-for="item in data.items" :key="item">{{ item }}</li>
            </components.Child>
          </components.Wrapper>
        </template>`,
        {
          Wrapper: `<template><div><slot /></div></template>`,
          Child: `<template>
            <TransitionGroup :css="false" tag="ul"><slot /></TransitionGroup>
          </template>`,
        },
        data,
      )
      const div = container.querySelector('div')!
      expect(div.innerHTML).toBe(
        `<!--[--><ul css="false"><!--[--><!--[--><li>1</li><li>2</li><!--]--><!--]--></ul><!--]-->`,
      )
      data.value.items.push(3)
      await nextTick()
      expect(div.innerHTML).toBe(
        `<!--[--><ul css="false"><!--[--><!--[--><li>1</li><li>2</li><li>3</li><!--]--><!--]--></ul><!--]-->`,
      )
      expect(
        `Hydration completed but contains mismatches.`,
      ).not.toHaveBeenWarned()
    })

    test('with tag should reuse the placeholder of an empty slot list', async () => {
      const data = ref({ items: [] as number[] })
      const { container } = await testHydration(
        `<template>
          <components.Child>
            <li v-for="item in data.items" :key="item">{{ item }}</li>
          </components.Child>
        </template>`,
        {
          Child: `<template>
            <TransitionGroup :css="false" tag="ul"><slot /></TransitionGroup>
          </template>`,
        },
        data,
      )
      const ul = container.querySelector('ul')!
      expect(ul.innerHTML).toBe(`<!--[--><!--for--><!--]-->`)
      data.value.items.push(3)
      await nextTick()
      expect(ul.innerHTML).toBe(`<!--[--><li>3</li><!--for--><!--]-->`)
      expect(`Hydration children mismatch`).not.toHaveBeenWarned()
      expect(
        `Hydration completed but contains mismatches.`,
      ).not.toHaveBeenWarned()
    })

    // #15372
    test('should drop comment children to stay in sync with SSR output', async () => {
      const data = ref({
        items: ['a', 'b', 'c'],
      })
      const code = `
        <TransitionGroup :css="false" tag="ul">
          <!-- comment -->
          <li v-for="item in data.items" :key="item">{{ item }}</li>
        </TransitionGroup>
      `
      const SSRComp = compileVaporComponent(code, data, undefined, true)
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRComp),
      )
      // SSR deliberately omits comment children of TransitionGroup (#11961)
      expect(html).not.toContain('comment')

      const { container } = await mountWithHydration(html, code, data)
      const ul = container.querySelector('ul')!

      expect(formatHtml(ul.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><li>a</li><li>b</li><li>c</li><!--]-->
        "
      `,
      )
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()
      expect(`Hydration children mismatch`).not.toHaveBeenWarned()
      expect(
        `Hydration completed but contains mismatches.`,
      ).not.toHaveBeenWarned()

      data.value.items.push('d')
      await nextTick()
      expect(formatHtml(ul.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><li>a</li><li>b</li><li>c</li><li>d</li><!--]-->
        "
      `,
      )
    })

    test('with tag should hydrate empty claimed container for v-for children', async () => {
      const data = ref({
        items: [] as number[],
      })
      const code = `
        <TransitionGroup :css="false" tag="ul">
          <li v-for="item in data.items" :key="item">{{ item }}</li>
        </TransitionGroup>
      `
      const SSRComp = compileVaporComponent(code, data, undefined, true)
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRComp),
      )
      const { container } = await mountWithHydration(html, code, data)
      const ul = container.querySelector('ul')!

      expect(formatHtml(ul.innerHTML)).toMatchInlineSnapshot(`
        "
        <!--[--><!--]-->
        "
      `)

      data.value.items.push(1, 2)
      await nextTick()
      expect(formatHtml(ul.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><li>1</li><li>2</li><!--]-->
        "
      `,
      )

      data.value.items.shift()
      await nextTick()
      expect(formatHtml(ul.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><li>2</li><!--]-->
        "
      `,
      )
      expect(
        `Hydration completed but contains mismatches.`,
      ).not.toHaveBeenWarned()
    })

    test('with tag should place empty v-for anchor before trailing sibling', async () => {
      const data = ref({
        items: [] as number[],
        tail: 'tail',
      })
      const code = `
        <TransitionGroup :css="false" tag="ul">
          <li v-for="item in data.items" :key="item">{{ item }}</li>
          <li key="tail">{{ data.tail }}</li>
        </TransitionGroup>
      `
      const SSRComp = compileVaporComponent(code, data, undefined, true)
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRComp),
      )
      const { container } = await mountWithHydration(html, code, data)
      const ul = container.querySelector('ul')!

      expect(formatHtml(ul.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><!--]-->
        <li>tail</li>"
      `,
      )

      data.value.items.push(1)
      data.value.tail = 'tail updated'
      await nextTick()
      expect(formatHtml(ul.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><li>1</li><!--]-->
        <li>tail updated</li>"
      `,
      )

      data.value.items.shift()
      await nextTick()
      expect(formatHtml(ul.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><!--]-->
        <li>tail updated</li>"
      `,
      )
      expect(
        `Hydration completed but contains mismatches.`,
      ).not.toHaveBeenWarned()
    })

    test('with tag should keep empty v-for anchor inside container when wrapped by parent fragment boundary', async () => {
      const data = ref({
        items: [] as number[],
        after: 'after',
      })
      const code = `
        <div>
          <template v-if="true">
            <TransitionGroup :css="false" tag="ul">
              <li v-for="item in data.items" :key="item">{{ item }}</li>
            </TransitionGroup>
            <span>{{ data.after }}</span>
          </template>
        </div>
      `
      const SSRComp = compileVaporComponent(code, data, undefined, true)
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRComp),
      )
      const { container } = await mountWithHydration(html, code, data)
      const ul = container.querySelector('ul')!

      expect(formatHtml(ul.innerHTML)).toMatchInlineSnapshot(`
        "
        <!--[--><!--]-->
        "
      `)
      expect(formatHtml(container.innerHTML)).toContain('<span>after</span>')

      data.value.items.push(1)
      data.value.after = 'after updated'
      await nextTick()
      expect(formatHtml(ul.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><li>1</li><!--]-->
        "
      `,
      )
      expect(formatHtml(container.innerHTML)).toContain(
        '<span>after updated</span>',
      )
      expect(
        `Hydration completed but contains mismatches.`,
      ).not.toHaveBeenWarned()
    })

    test('with tag should prefer local anchor over slot fallback boundary', async () => {
      const data = reactive({
        items: [] as number[],
        tail: 'tail',
        after: 'after',
      })
      const { container } = await testHydration(
        `<template><components.Child /></template>`,
        {
          Child: `<template>
            <slot>
              <TransitionGroup :css="false" tag="ul">
                <li v-for="item in data.items" :key="item">{{ item }}</li>
                <li key="tail">{{ data.tail }}</li>
              </TransitionGroup>
              <i>{{ data.after }}</i>
            </slot>
          </template>`,
        },
        data,
      )
      const ul = container.querySelector('ul')!

      expect(formatHtml(ul.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><!--]-->
        <li>tail</li>"
      `,
      )
      expect(formatHtml(container.innerHTML)).toContain('<i>after</i>')

      data.items.push(1)
      data.after = 'after updated'
      await nextTick()
      expect(formatHtml(ul.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><li>1</li><!--]-->
        <li>tail</li>"
      `,
      )
      expect(formatHtml(container.innerHTML)).toContain('<i>after updated</i>')
      expect(
        `Hydration completed but contains mismatches.`,
      ).not.toHaveBeenWarned()
    })
    test('with tag should hydrate slot content made of two lists', async () => {
      const data = ref({ a: [1, 2], b: [3] })
      const { container } = await testHydration(
        `<template>
          <components.Child>
            <li v-for="item in data.a" :key="item">{{ item }}</li>
            <li v-for="item in data.b" :key="item">{{ item }}</li>
          </components.Child>
        </template>`,
        {
          Child: `<template>
            <TransitionGroup :css="false" tag="ul"><slot /></TransitionGroup>
          </template>`,
        },
        data,
      )
      const ul = container.querySelector('ul')!
      const items = [...ul.querySelectorAll('li')]
      expect(ul.innerHTML).toBe(
        `<!--[--><!--[--><li>1</li><li>2</li><!--]--><!--[--><li>3</li><!--]--><!--]-->`,
      )
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()
      expect(`Hydration children mismatch`).not.toHaveBeenWarned()

      data.value.a.push(4)
      data.value.b.unshift(5)
      await nextTick()
      expect([...ul.querySelectorAll('li')].map(li => li.textContent)).toEqual([
        '1',
        '2',
        '4',
        '5',
        '3',
      ])
      // the rows the server rendered are the ones still there
      expect(items.every(li => li.isConnected)).toBe(true)
    })

    // the server leaves the comments of a group out, but not the place of a
    // `v-if` that renders nothing: the client creates its block regardless
    test.each([
      [
        'with tag',
        `<TransitionGroup tag="ul" :css="false">`,
        `</TransitionGroup>`,
      ],
      ['without tag', `<TransitionGroup :css="false">`, `</TransitionGroup>`],
    ])(
      '%s should hydrate a v-if that renders nothing ahead of a sibling',
      async (_, open, close) => {
        const data = reactive({ show: false })
        const { container, html } = await testHydration(
          `<template>
            ${open}<li v-if="data.show" key="a">A</li><li key="b">B</li>${close}
          </template>`,
          {},
          data,
        )
        expect(html).toContain(`<!----><li>B</li>`)
        expect(container.innerHTML).toBe(html)
        expect(`Hydration node mismatch`).not.toHaveBeenWarned()
        expect(`Hydration children mismatch`).not.toHaveBeenWarned()
        const b = container.querySelector('li')
        const visible = () => stripAnchors(container.innerHTML)

        data.show = true
        await nextTick()
        expect(visible()).toContain(`<li>A</li><li>B</li>`)
        expect(container.querySelectorAll('li')[1]).toBe(b)
        data.show = false
        await nextTick()
        expect(visible()).not.toContain(`<li>A</li>`)
        expect(container.querySelector('li')).toBe(b)
      },
    )

    test('without tag should hydrate the v-for children', async () => {
      const data = ref({
        items: [1],
      })
      const code = `
        <TransitionGroup name="list">
          <li v-for="item in data.items" :key="item">
            {{ item }}
          </li>
        </TransitionGroup>
      `
      const SSRComp = compileVaporComponent(code, data, undefined, true)
      const html = await VueServerRenderer.renderToString(
        runtimeDom.createSSRApp(SSRComp),
      )

      const { container } = await mountWithHydration(html, code, data)
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`
        "
        <!--[-->
        <!--[--><li>1</li><!--]-->
        <!--]-->
        "
      `)
      data.value.items.push(2)
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`
        "
        <!--[-->
        <!--[--><li>1</li><li class="list-enter-from list-enter-active">2</li><!--]-->
        <!--]-->
        "
      `)
      expect(
        `Hydration completed but contains mismatches.`,
      ).not.toHaveBeenWarned()
    })

    // the server wraps a group without a tag in a range of its own, outside
    // the slot's
    test('without tag should hydrate the slot content inside its own range', async () => {
      const data = reactive({ items: [1, 2] })
      const { container, html } = await testHydration(
        `<template>
          <components.Child>
            <li v-for="i in data.items" :key="i">{{ i }}</li>
          </components.Child>
        </template>`,
        {
          Child: `<template>
            <TransitionGroup :css="false"><slot /></TransitionGroup>
          </template>`,
        },
        data,
      )
      expect(html).toBe(
        `<!--[--><!--[--><!--[--><li>1</li><li>2</li><!--]--><!--]--><!--]-->`,
      )
      expect(container.innerHTML).toBe(html)
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()
      expect(`Hydration children mismatch`).not.toHaveBeenWarned()
      const li = container.querySelector('li')

      data.items.push(3)
      await nextTick()
      expect(container.querySelector('li')).toBe(li)
      expect(container.innerHTML).toBe(
        `<!--[--><!--[--><!--[--><li>1</li><li>2</li><li>3</li><!--]--><!--]--><!--]-->`,
      )
    })

    test.each([
      [
        'with tag',
        `<TransitionGroup tag="ul"><slot /></TransitionGroup>`,
        (s: string) => `<ul>${s}</ul>`,
      ],
      [
        'without tag',
        `<TransitionGroup><slot /></TransitionGroup>`,
        (s: string) => `<!--[-->${s}<!--]-->`,
      ],
    ])(
      '%s should hydrate vdom slot content under a vdom parent',
      async (_, child, wrap) => {
        const data = reactive({ label: 'a' })
        // `compile()` turns a script-less SFC into a vapor one: keep the script
        const { container, html } = await testWithVDOMApp(
          `<script setup>const data = _data; const components = _components</script>
        <template>
          <components.Child>
            <li key="one"><input />{{ data.label }}</li>
          </components.Child>
        </template>`,
          { Child: `<template>${child}</template>` },
          data,
        )
        expect(html).toBe(wrap(`<!--[--><li><input>a</li><!--]-->`))
        expect(container.innerHTML).toBe(html)
        expect(`Hydration node mismatch`).not.toHaveBeenWarned()
        expect(`Hydration children mismatch`).not.toHaveBeenWarned()

        data.label = 'b'
        await nextTick()
        expect(container.innerHTML).toBe(
          wrap(`<!--[--><li><input>b</li><!--]-->`),
        )
      },
    )

    test('mounts rows inside a mismatched wrapper during hydration', async () => {
      const data = ref({ items: ['a'] })
      const { container } = await mountWithHydration(
        `<main><ol><li>a</li></ol><i>tail</i></main>`,
        `<main>
          <TransitionGroup tag="ul" :css="false">
            <li v-for="item in data.items" :key="item">{{ item }}</li>
          </TransitionGroup>
          <i>tail</i>
        </main>`,
        data,
      )
      expect('Hydration node mismatch').toHaveBeenWarned()
      expect(container.querySelector('ul')!.textContent).toBe('a')
      data.value.items.push('b')
      await nextTick()
      expect(container.textContent).toBe('abtail')
    })

    test('without tag should keep switching a conditional default slot after a mismatch', async () => {
      const data = ref({ show: true })
      const { container } = await mountWithHydration(
        `<main><section>server</section><i>tail</i></main>`,
        `<main>
          <TransitionGroup :css="false">
            <template v-if="data.show" #default>
              <b key="row">row</b>
            </template>
          </TransitionGroup>
          <i>tail</i>
        </main>`,
        data,
      )
      expect(`Hydration node mismatch`).toHaveBeenWarned()
      expect(container.textContent).toBe('rowtail')

      data.value.show = false
      await nextTick()
      expect(container.textContent).toBe('tail')
      data.value.show = true
      await nextTick()
      expect(container.textContent).toBe('rowtail')
    })
  })

  // a kept comment makes the branch of a Transition more than one node: the
  // server renders it in the range a branch has anywhere else
  describe('branch with a comment', () => {
    const branch = `<template v-if="data"><!--note--><b>before</b></template>`

    test.each([
      ['in a Transition', `<Transition :css="false">${branch}</Transition>`],
      [
        'in a Transition under v-if',
        `<Transition v-if="data" :css="false">${branch}</Transition>`,
      ],
      [
        'in an appearing Transition',
        `<Transition appear :css="false">${branch}</Transition>`,
      ],
      [
        'next to a component with a comment at its root',
        `<Transition :css="false">
          <template v-if="data"><!--note--><components.Inner /></template>
        </Transition>`,
      ],
    ])('%s', async (_, host) => {
      const data = ref(true)
      const { container } = await testHydration(
        `<template>
          <main>
            <components.Host />
            <components.After />
          </main>
        </template>`,
        {
          Host: `<template>${host}</template>`,
          Inner: `<template><!--x--><b>before</b></template>`,
          After: `<template><i>after</i></template>`,
        },
        data,
      )
      const b = container.querySelector('b')
      expect(container.textContent).toBe('beforeafter')

      data.value = false
      await nextTick()
      expect(container.textContent).toBe('after')
      data.value = true
      await nextTick()
      expect(container.textContent).toBe('beforeafter')
      expect(container.querySelector('b')).not.toBe(b)
    })
  })

  // the server renders slotted content without the attrs of the Transition
  test('keeps the class and style slotted content shares with the attrs', async () => {
    const data = ref({ cls: 'shared', sty: { color: 'blue' } as any })
    const { container } = await testHydration(
      `<template>
        <components.Host>
          <div class="shared" style="color: blue">x</div>
        </components.Host>
      </template>`,
      {
        Host: `<template>
          <Transition :css="false" :class="data.cls" :style="data.sty">
            <slot />
          </Transition>
        </template>`,
      },
      data,
    )
    const el = container.querySelector('div')!

    data.value = { cls: 'next', sty: { margin: '1px' } }
    await nextTick()
    expect(el.className).toBe('shared next')
    expect(el.getAttribute('style')).toBe('color: blue; margin: 1px;')
  })

  test('replaces the attrs the server rendered on a TransitionGroup', async () => {
    const data = ref({ cls: 'old', sty: { color: 'red' } as any })
    const { container } = await testHydration(
      `<template>
        <TransitionGroup tag="ul" :class="data.cls" :style="data.sty">
          <li key="a">a</li>
        </TransitionGroup>
      </template>`,
      {},
      data,
    )
    const el = container.querySelector('ul')!
    expect(el.className).toBe('old')

    data.value = { cls: 'new', sty: { margin: '1px' } }
    await nextTick()
    expect(el.className).toBe('new')
    expect(el.getAttribute('style')).toBe('margin: 1px;')
  })

  // A group that renders nothing at first, against server markup that is not
  // its range: it still needs a place to render its rows later.
  describe('an initially empty TransitionGroup after a mismatch', () => {
    test.each([
      ['without tag', ''],
      ['with a dynamic tag', ':tag="data.tag"'],
    ])('%s', async (_, tagAttr) => {
      const data = ref<any>({ show: false, tag: undefined })
      const { container } = await mountWithHydration(
        `<main><section>server</section><i>tail</i></main>`,
        `<main>
          <TransitionGroup ${tagAttr} :css="false">
            <template v-if="data.show" #default>
              <b key="row">row</b>
            </template>
          </TransitionGroup>
          <i>tail</i>
        </main>`,
        data,
      )
      const states = [container.textContent]
      data.value.show = true
      await nextTick()
      states.push(container.textContent)
      data.value.show = false
      await nextTick()
      states.push(container.textContent)
      expect(states).toEqual(['tail', 'rowtail', 'tail'])
      expect('Hydration children mismatch').toHaveBeenWarned()
    })
  })
})
