import {
  createComponent,
  createPlainElement,
  createVaporSSRApp,
  defineVaporComponent,
} from '../../src'
import {
  Suspense,
  createSSRApp,
  defineComponent,
  h,
  nextTick,
  ref,
  renderSlot,
} from '@vue/runtime-dom'
import { BindingTypes } from '@vue/compiler-dom'
import {
  VueServerRenderer,
  compile,
  compileScoped,
  compileToVaporRender,
  runtimeDom,
  runtimeVapor,
} from '../_utils'
import {
  compileVaporComponent,
  setupHydrationTest,
  testHydration,
} from './_helpers'

setupHydrationTest()

describe('scopeId hydration writes', () => {
  test('writes inherited scopeId to a recreated hydration root', () => {
    const msg = ref('base')
    const Child = defineVaporComponent({
      __scopeId: 'child',
      render: compileToVaporRender(`<div>{{ msg }}</div>`, {
        bindingMetadata: {
          msg: BindingTypes.SETUP_REF,
        },
        scopeId: 'child',
      }),
      setup() {
        return { msg }
      },
    })
    const Parent = defineVaporComponent({
      __scopeId: 'parent',
      setup() {
        return createComponent(Child)
      },
    })
    const container = document.createElement('div')
    container.innerHTML = `<span child="" parent="">base</span>`
    document.body.appendChild(container)

    const app = createVaporSSRApp(Parent)
    app.mount(container)

    expect(container.innerHTML).toBe(`<div child="" parent="">base</div>`)
    expect(`Hydration node mismatch`).toHaveBeenWarned()
    app.unmount()
    container.remove()
  })

  test('writes recreated plain element scopeId', () => {
    runtimeVapor.enableScopeId()
    const App = defineVaporComponent({
      __scopeId: 'parent',
      setup() {
        return createPlainElement('div')
      },
    })
    const container = document.createElement('div')
    container.innerHTML = `<span parent=""></span>`
    document.body.appendChild(container)

    const app = createVaporSSRApp(App)
    app.mount(container)

    expect(container.innerHTML).toBe(`<div parent=""></div>`)
    expect(`Hydration node mismatch`).toHaveBeenWarned()
    app.unmount()
    container.remove()
  })

  // renders App with interop on the "server", then rebuilds the markup in a
  // fresh container ready for client hydration
  function renderToHydrationContainer(App: any): HTMLElement {
    const serverContainer = document.createElement('div')
    const serverApp = runtimeDom
      .createApp(App)
      .use(runtimeVapor.vaporInteropPlugin)
    serverApp.mount(serverContainer)
    const html = serverContainer.innerHTML
    serverApp.unmount()
    const container = document.createElement('div')
    container.innerHTML = html
    document.body.appendChild(container)
    return container
  }

  test('applies slotted scopeId before hydrating recreated VDOM content', () => {
    const useDiv = ref(false)
    const Receiver = compileVaporComponent(`<slot />`, useDiv)
    Receiver.__scopeId = 'receiver'
    const App = compile(
      `<script setup>
        const data = _data
        const components = _components
      </script>
      <template>
        <components.Receiver>
          <div v-if="data">content</div>
          <span v-else>content</span>
        </components.Receiver>
      </template>`,
      useDiv,
      { Receiver },
      { vapor: false },
    )
    App.__scopeId = 'owner'

    const container = renderToHydrationContainer(App)

    useDiv.value = true
    const clientApp = createSSRApp(App).use(runtimeVapor.vaporInteropPlugin)
    clientApp.mount(container)

    expect(container.querySelector('div')!.hasAttribute('owner')).toBe(true)
    expect(container.querySelector('div')!.hasAttribute('receiver-s')).toBe(
      true,
    )
    expect(container.querySelector('div')!.hasAttribute('receiver')).toBe(false)
    expect(`Hydration node mismatch`).toHaveBeenWarned()
    clientApp.unmount()
    container.remove()
  })

  test('does not hydrate root-only component scopeId through a slot outlet', async () => {
    const hasContent = ref(true)
    const useDiv = ref(false)
    const VDOMChild = defineComponent({
      setup(_: unknown, { slots }) {
        return () =>
          renderSlot(slots, 'default', {}, () => [h('em', 'fallback')])
      },
    })
    const VaporChild = compileVaporComponent(`<slot><em>fallback</em></slot>`)
    const createParent = (Child: any) =>
      defineComponent({
        setup() {
          return () => {
            const child = h(Child, null, {
              default: () =>
                hasContent.value
                  ? h(useDiv.value ? 'div' : 'span', 'content')
                  : [],
            })
            child.scopeId = 'external'
            return child
          }
        },
      })

    const VDOMApp = createParent(VDOMChild)
    const VaporApp = createParent(VaporChild)
    const vdomContainer = renderToHydrationContainer(VDOMApp)
    const vaporContainer = renderToHydrationContainer(VaporApp)

    useDiv.value = true
    const vdomApp = createSSRApp(VDOMApp)
    const vaporApp = createSSRApp(VaporApp).use(runtimeVapor.vaporInteropPlugin)
    vdomApp.mount(vdomContainer)
    vaporApp.mount(vaporContainer)
    await nextTick()

    expect(vdomContainer.innerHTML).toBe(`<div>content</div>`)
    expect(vaporContainer.innerHTML).toBe(vdomContainer.innerHTML)
    expect(vaporContainer.firstElementChild!.hasAttribute('external')).toBe(
      false,
    )

    hasContent.value = false
    await nextTick()
    expect(vdomContainer.innerHTML).toBe(`<em>fallback</em>`)
    expect(vaporContainer.innerHTML).toBe(vdomContainer.innerHTML)
    expect(vaporContainer.firstElementChild!.hasAttribute('external')).toBe(
      false,
    )
    expect(`Hydration node mismatch`).toHaveBeenWarned()
    vdomApp.unmount()
    vaporApp.unmount()
    vdomContainer.remove()
    vaporContainer.remove()
  })

  test('recreated mismatch nodes in a VDOM outlet fallback carry the providing outlet slotted id only', async () => {
    const data = ref(false)

    const makeComponents = (ssr: boolean, fallbackTag: string) => {
      const components: any = {}
      const Outlet = compile(
        `<script setup>const data = _data; const components = _components;</script>` +
          `<template><slot><${fallbackTag}>fallback</${fallbackTag}></slot></template>`,
        data,
        components,
        { vapor: false, ssr },
      )
      Outlet.__scopeId = 'outlet'
      const Child = compile(
        `<template><components.Outlet><slot/></components.Outlet></template>`,
        data,
        { Outlet },
        { vapor: true, ssr },
      )
      ;(Child as any).__scopeId = 'child'
      return { Child }
    }

    const appCode =
      `<script setup>const data = _data; const components = _components;</script>` +
      `<template><components.Child><b v-if="data">content</b></components.Child></template>`

    // server renders the fallback as <b>, client expects <span> → mismatch
    const ServerApp = compile(appCode, data, makeComponents(true, 'b'), {
      vapor: false,
      ssr: true,
    })
    const html = await VueServerRenderer.renderToString(
      runtimeDom.createSSRApp(ServerApp).use(runtimeVapor.vaporInteropPlugin),
    )

    const container = document.createElement('div')
    document.body.appendChild(container)
    container.innerHTML = html

    const ClientApp = compile(appCode, data, makeComponents(false, 'span'), {
      vapor: false,
      ssr: false,
    })
    const app = runtimeDom
      .createSSRApp(ClientApp)
      .use(runtimeVapor.vaporInteropPlugin)
    app.mount(container)

    // the recreated node gets the providing outlet's slotted id as part of
    // its creation context, not the forwarding outlet's: in vdom the fallback
    // replaces the forwarded content (vdom CSR control: <span outlet-s>)
    const span = container.querySelector('span')!
    expect(span).toBeTruthy()
    expect(span.hasAttribute('child-s')).toBe(false)
    expect(span.hasAttribute('outlet-s')).toBe(true)
    expect(`Hydration node mismatch`).toHaveBeenWarned()
    app.unmount()
    container.remove()
  })

  test('does not propagate slotted ids through an adopted VDOM fallback component', async () => {
    const data = ref(false)

    const makeApp = (ssr: boolean) => {
      const Fallback = compile(
        `<template><span><i>inside</i></span></template>`,
        data,
        {},
        { vapor: false, ssr },
      )
      Fallback.__scopeId = 'fallback'
      const Outlet = compile(
        `<script setup>const components = _components;</script>` +
          `<template><slot><components.Fallback /></slot></template>`,
        data,
        { Fallback },
        { vapor: false, ssr },
      )
      Outlet.__scopeId = 'outlet'
      const Child = compile(
        `<template><components.Outlet><slot/></components.Outlet></template>`,
        data,
        { Outlet },
        { vapor: true, ssr },
      )
      ;(Child as any).__scopeId = 'child'
      return compile(
        `<script setup>const components = _components;</script>` +
          `<template><components.Child /></template>`,
        data,
        { Child },
        { vapor: false, ssr },
      )
    }

    const html = await VueServerRenderer.renderToString(
      runtimeDom
        .createSSRApp(makeApp(true))
        .use(runtimeVapor.vaporInteropPlugin),
    )
    const container = document.createElement('div')
    document.body.appendChild(container)
    container.innerHTML = html
    const serverRoot = container.querySelector('span')!
    // __scopeId is assigned after compilation in this test helper, so stamp
    // the attributes that a real scoped SSR build would emit.
    serverRoot.setAttribute('child-s', '')
    serverRoot.setAttribute('outlet-s', '')

    const setAttribute = vi.spyOn(Element.prototype, 'setAttribute')
    const app = runtimeDom
      .createSSRApp(makeApp(false))
      .use(runtimeVapor.vaporInteropPlugin)
    try {
      app.mount(container)

      const span = container.querySelector('span')!
      expect(span).toBe(serverRoot)
      expect(setAttribute).not.toHaveBeenCalledWith('child-s', '')
      expect(setAttribute).not.toHaveBeenCalledWith('outlet-s', '')
      expect(span.hasAttribute('child-s')).toBe(true)
      expect(span.hasAttribute('outlet-s')).toBe(true)
      expect(span.querySelector('i')!.hasAttribute('child-s')).toBe(false)
      expect(span.querySelector('i')!.hasAttribute('outlet-s')).toBe(false)
      app.unmount()
    } finally {
      setAttribute.mockRestore()
      container.remove()
    }
  })

  test('applies slotted id to recovered teleport children when the target has no markers', async () => {
    const data = ref(0)

    const Child = compile(
      `<template><slot/></template><style scoped>:slotted(*) {}</style>`,
      data,
    )
    ;(Child as any).__scopeId = 'c'
    const App = compile(
      `<template><components.Child><Teleport to="#hydration-scope-modal"><div>x</div></Teleport></components.Child></template>`,
      data,
      { Child },
    )

    // client-side teleport target exists but carries no SSR markers, so the
    // teleport takes the hydration recovery path and creates its children
    const target = document.createElement('div')
    target.id = 'hydration-scope-modal'
    document.body.appendChild(target)

    const container = document.createElement('div')
    document.body.appendChild(container)
    container.innerHTML =
      '<!--[--><!--teleport start--><!--teleport end--><!--]-->'

    const app = createVaporSSRApp(App)
    app.mount(container)

    try {
      const div = target.querySelector('div')!
      expect(div).toBeTruthy()
      expect(div.hasAttribute('c-s')).toBe(true)
      expect(`Hydration children mismatch`).toHaveBeenWarned()
    } finally {
      app.unmount()
      target.remove()
      container.remove()
    }
  })

  test('hydrated vdom component in vapor slot content keeps the slot context', async () => {
    const show = ref(false)
    const makeApp = (ssr: boolean) => {
      const VdomInner = compile(
        `<script setup>const data = _data</script>` +
          `<template><b v-if="data">out</b><i v-else>in</i></template>`,
        show,
        {},
        { vapor: false, ssr },
      )
      const Receiver = compile(
        `<template><slot/></template>`,
        show,
        {},
        {
          vapor: true,
          ssr,
        },
      )
      ;(Receiver as any).__scopeId = 'child'
      const Parent = compile(
        `<template><components.Receiver><components.VdomInner/></components.Receiver></template>`,
        show,
        { Receiver, VdomInner },
        { vapor: true, ssr },
      )
      return compile(
        `<script setup>const components = _components</script>` +
          `<template><components.Parent/></template>`,
        show,
        { Parent },
        { vapor: false, ssr },
      )
    }
    const html = await VueServerRenderer.renderToString(
      runtimeDom
        .createSSRApp(makeApp(true))
        .use(runtimeVapor.vaporInteropPlugin),
    )
    const container = document.createElement('div')
    document.body.appendChild(container)
    container.innerHTML = html
    const app = runtimeDom
      .createSSRApp(makeApp(false))
      .use(runtimeVapor.vaporInteropPlugin)
    app.mount(container)

    // a branch mounted after hydration must observe the creation-time slot
    // context — core hydration overwrites vnode.slotScopeIds, so the interop
    // fragment has to hand its captured cell back in
    show.value = true
    await nextTick()
    const b = container.querySelector('b')!
    expect(b).toBeTruthy()
    expect(b.hasAttribute('child-s')).toBe(true)
    app.unmount()
    container.remove()
  })

  test('hydrated forwarded vapor slot keeps the outer vdom slot context', async () => {
    const show = ref(false)
    const makeApp = (ssr: boolean) => {
      const Outer = compile(
        `<template><div><slot/></div></template>`,
        show,
        {},
        { vapor: false, ssr },
      )
      ;(Outer as any).__scopeId = 'outer'
      const Middle = compile(
        `<template><components.Outer><slot/></components.Outer></template>`,
        show,
        { Outer },
        { vapor: false, ssr },
      )
      const Sender = compile(
        `<template><components.Middle><b v-if="data">on</b><i v-else>off</i></components.Middle></template>`,
        show,
        { Middle },
        { vapor: true, ssr },
      )
      return compile(
        `<script setup>const components = _components</script>` +
          `<template><components.Sender/></template>`,
        show,
        { Sender },
        { vapor: false, ssr },
      )
    }
    const html = await VueServerRenderer.renderToString(
      runtimeDom
        .createSSRApp(makeApp(true))
        .use(runtimeVapor.vaporInteropPlugin),
    )
    const container = document.createElement('div')
    document.body.appendChild(container)
    container.innerHTML = html
    const app = runtimeDom
      .createSSRApp(makeApp(false))
      .use(runtimeVapor.vaporInteropPlugin)
    app.mount(container)

    // the outer vdom outlet's ambient context must survive the VaporSlot
    // hydration dispatch so client-mounted branches inside the forwarded
    // vapor content still carry it
    show.value = true
    await nextTick()
    const b = container.querySelector('b')!
    expect(b).toBeTruthy()
    expect(b.hasAttribute('outer-s')).toBe(true)
    app.unmount()
    container.remove()
  })

  test('a static template hydrated in a scoped slot does not carry the slotted id into later clones', async () => {
    const data = ref({ scoped: true })
    const { container } = await testHydration(
      `<template><component :is="data.scoped ? components.Scoped : components.Plain"><span>s</span></component></template>`,
      {
        Scoped: `<script vapor>const data = _data</script>
          <template><div><slot /></div></template>
          <style scoped>span { color: red }</style>`,
        Plain: `<template><p><slot /></p></template>`,
      },
      data,
    )
    expect(container.querySelector('span')!.hasAttribute('data-v-x-s')).toBe(
      true,
    )

    // the slot content is re-created under an owner without scoped styles
    data.value.scoped = false
    await nextTick()
    const span = container.querySelector('span')!
    expect(span.textContent).toBe('s')
    expect(span.hasAttribute('data-v-x-s')).toBe(false)
  })

  // a `vdomParent` keeps Child, Mid and App vdom
  test.each([
    [
      'slot content',
      {
        Fade: `
          <Transition :css="false">
            <slot />
          </Transition>`,
        Mid: `
          <components.Fade>
            <div v-if="!data.alt">a</div>
            <p v-else>b</p>
          </components.Fade>`,
        App: `<components.Mid />`,
      },
      false,
      `<p data-v-mid="" data-v-fade="" data-v-app="">b</p>`,
    ],
    [
      'the fallback under a vdom parent',
      {
        Fade: `
          <Transition :css="false">
            <slot>
              <div v-if="!data.alt">a</div>
              <p v-else>b</p>
            </slot>
          </Transition>`,
        Mid: `<components.Fade />`,
        App: `<components.Mid />`,
      },
      true,
      `<p data-v-fade="" data-v-mid="" data-v-app="">b</p>`,
    ],
    [
      // only Child reads `data.alt`: the slot is not patched again
      "a vdom child's own root",
      {
        Child: `
          <div v-if="!data.alt">a</div>
          <p v-else>b</p>`,
        Fade: `
          <Transition :css="false">
            <slot />
          </Transition>`,
        Mid: `
          <components.Fade>
            <components.Child />
          </components.Fade>`,
        App: `<components.Mid />`,
      },
      true,
      `<p data-v-child="" data-v-mid="" data-v-fade="" data-v-app="">b</p>`,
    ],
    [
      // the forwarded slot's slotted id is dropped with its fragment
      "a vdom child's own root in a forwarded slot",
      {
        Child: `
          <div v-if="!data.alt">a</div>
          <p v-else>b</p>`,
        Fade: `
          <Transition :css="false">
            <slot />
          </Transition>`,
        Mid: `
          <components.Fade>
            <slot />
          </components.Fade>`,
        App: `
          <components.Mid>
            <components.Child />
          </components.Mid>`,
      },
      true,
      `<p data-v-child="" data-v-app="" data-v-fade="" data-v-mid="">b</p>`,
    ],
  ])(
    'a root switched after hydration inherits the root ids through a Transition wrapping a slot, %s',
    async (_, srcs: Record<string, string>, vdomParent, expected) => {
      const data = ref<any>({})
      const build = (ssr: boolean) =>
        compileScoped(srcs, data, {
          ssr,
          vdomOnly: vdomParent ? ['Child', 'Mid', 'App'] : [],
        })
      const container = document.createElement('div')
      container.innerHTML = await VueServerRenderer.renderToString(
        createSSRApp(build(true)),
      )
      document.body.appendChild(container)
      const app = vdomParent
        ? createSSRApp(build(false)).use(runtimeVapor.vaporInteropPlugin)
        : createVaporSSRApp(build(false))
      app.mount(container)

      data.value = { alt: true }
      await nextTick()
      expect(container.querySelector('p')!.outerHTML).toBe(expected)
      app.unmount()
    },
  )

  test.each([
    ['an element', `<p v-if="data.ok">new</p><p v-else>old</p>`],
    ['a component', `<components.Leaf v-if="data.ok" /><p v-else>old</p>`],
    ['under v-once', `<p v-once v-if="data.ok">new</p><p v-else>old</p>`],
    ['hydrated lazily', `<p v-if="data.ok">new</p><p v-else>old</p>`],
  ])(
    'the root of a v-if branch the server did not render inherits the root ids, %s',
    async (name, template) => {
      const data = ref({ ok: false })
      const build = (ssr: boolean) => {
        let Child = compileScoped(
          { Leaf: `<p>new</p>`, Child: template },
          data,
          { ssr },
        )
        if (!ssr && name === 'hydrated lazily') {
          const inner = Child
          Child = runtimeVapor.defineVaporAsyncComponent({
            loader: () => Promise.resolve(inner),
            hydrate: runtimeDom.hydrateOnInteraction('click'),
          })
        }
        const App = compile(
          `<template>
            <components.Child />
          </template>`,
          data,
          { Child },
          { ssr },
        )
        App.__scopeId = 'data-v-app'
        return App
      }
      const container = document.createElement('div')
      container.innerHTML = await VueServerRenderer.renderToString(
        createSSRApp(build(true)),
      )
      document.body.appendChild(container)
      const App = build(false)
      data.value = { ok: true }
      const app = createVaporSSRApp(App)
      app.mount(container)
      await new Promise(resolve => setTimeout(resolve))
      container.querySelector('p')!.click()
      await new Promise(resolve => setTimeout(resolve))

      const root = container.querySelector('p')!
      expect(root.textContent).toBe('new')
      expect(root.hasAttribute('data-v-app')).toBe(true)
      expect(`Hydration node mismatch`).toHaveBeenWarned()
      app.unmount()
    },
  )

  // a dev build keeps the ids of every component on the chain, for HMR
  test('an async setup root pending in place inherits the root ids in prod', async () => {
    const data = ref({ ok: false })
    const build = (ssr: boolean) => {
      const Child = compile(
        `<script setup vapor>
          await Promise.resolve()
        </script>
        <template>
          <p>new</p>
        </template>`,
        data,
        {},
        { ssr },
      )
      const Middle = compile(
        `<template>
          <components.Child v-if="data.ok" />
          <i v-else>old</i>
        </template>`,
        data,
        { Child },
        { ssr },
      )
      return {
        __scopeId: 'data-v-app',
        render: () => h(Suspense, null, { default: () => h(Middle) }),
      }
    }
    const container = document.createElement('div')
    container.innerHTML = await VueServerRenderer.renderToString(
      createSSRApp(build(true)),
    )
    document.body.appendChild(container)
    const App = build(false)
    data.value = { ok: true }
    __DEV__ = false
    try {
      const app = createSSRApp(App).use(runtimeVapor.vaporInteropPlugin)
      app.mount(container)
      await new Promise(resolve => setTimeout(resolve))
      expect(container.querySelector('p')!.hasAttribute('data-v-app')).toBe(
        true,
      )
      app.unmount()
    } finally {
      __DEV__ = true
    }
  })
})
