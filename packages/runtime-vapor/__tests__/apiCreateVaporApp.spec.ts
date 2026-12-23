import {
  type VaporDirective,
  createComponent,
  createVaporApp,
  createVaporSSRApp,
  defineVaporAsyncComponent,
  defineVaporComponent,
  installVaporComponentTransform,
  template,
  vaporInteropPlugin,
  withVaporDirectives,
} from '../src'
import { createTextNode } from '../src/dom/node'
import {
  type GenericComponentInstance,
  type Plugin,
  createApp,
  currentInstance,
  defineComponent,
  h,
  inject,
  nextTick,
  onMounted,
  onUnmounted,
  provide,
  ref,
  resolveComponent,
  resolveDirective,
  useId,
  warn,
  watch,
} from '@vue/runtime-dom'
import { compile, compileToVaporRender, makeRender } from './_utils'
import type { VaporComponent } from '../src/component'

const define = makeRender()

describe('api: createVaporApp', () => {
  test('mount', () => {
    const Comp = defineVaporComponent({
      props: {
        count: { default: 0 },
      },
      setup(props) {
        return createTextNode(String(props.count))
      },
    })

    const root1 = document.createElement('div')
    createVaporApp(Comp).mount(root1)
    expect(root1.innerHTML).toBe(`0`)

    //#5571 mount multiple apps to the same host element
    createVaporApp(Comp).mount(root1)
    expect(`mount target container is not empty`).toHaveBeenWarned()
    expect(
      `There is already an app instance mounted on the host container`,
    ).toHaveBeenWarned()

    // mount with props
    const root2 = document.createElement('div')
    const app2 = createVaporApp(Comp, { count: 1 })
    app2.mount(root2)
    expect(root2.innerHTML).toBe(`1`)

    // remount warning
    const root3 = document.createElement('div')
    app2.mount(root3)
    expect(root3.innerHTML).toBe(``)
    expect(`already been mounted`).toHaveBeenWarned()
  })

  test.each([false, true])(
    'passes function props and listeners through unchanged (hydrate: %s)',
    hydrate => {
      const App = compile(
        `<script setup vapor>
          defineProps(['getValue'])
          const emit = defineEmits(['save'])
        </script>
        <template><button @click="emit('save', getValue())">save</button></template>`,
        ref(null),
      )
      const getValue = vi.fn(() => 42)
      const onSave = vi.fn()
      const root = document.createElement('div')
      if (hydrate) root.innerHTML = '<button>save</button>'
      const app = (hydrate ? createVaporSSRApp : createVaporApp)(App, {
        getValue,
        onSave,
      })
      app.mount(root)
      try {
        expect(getValue).not.toHaveBeenCalled()
        expect(onSave).not.toHaveBeenCalled()
        root.querySelector('button')!.click()
        expect(getValue).toHaveBeenCalledTimes(1)
        expect(onSave).toHaveBeenCalledExactlyOnceWith(42)
      } finally {
        app.unmount()
      }
    },
  )

  test('preserves root context while evaluating prop defaults', () => {
    const Comp = defineVaporComponent({
      props: { value: { default: () => inject('token') } },
      setup(props) {
        return createTextNode(String(props.value))
      },
    })
    const app = createVaporApp(Comp)
    app.provide('token', 'provided value')
    const root = document.createElement('div')
    try {
      app.mount(root)
      expect(root.textContent).toBe('provided value')
    } finally {
      app.unmount()
    }
  })

  test('mounts a root without a parent after an unhandled setup error', () => {
    const Failed = defineVaporComponent({
      setup() {
        provide('key', 'failed app')
        throw new Error('setup error')
      },
    })
    expect(() =>
      createVaporApp(Failed).mount(document.createElement('div')),
    ).toThrow('setup error')
    expect('Unhandled error during execution of setup').toHaveBeenWarned()

    let instance: GenericComponentInstance
    const Comp = defineVaporComponent({
      setup() {
        instance = currentInstance!
        return createTextNode(String(inject('key')))
      },
    })
    const app = createVaporApp(Comp)
    app.provide('key', 'second app')
    const root = document.createElement('div')
    app.mount(root)
    expect(root.textContent).toBe('second app')
    expect(instance!.parent).toBeNull()
    expect(instance!.appContext).toBe(app._context)
  })

  test('mount should no-op when selector returns null', () => {
    const Comp = defineVaporComponent({
      setup() {
        return createTextNode('hello')
      },
    })
    const app = createVaporApp(Comp)
    let proxy: any

    expect(() => {
      proxy = app.mount('#not-exist-id')
    }).not.toThrow()

    expect(proxy).toBeUndefined()
    expect(
      'Failed to mount app: mount target selector "#not-exist-id" returned null.',
    ).toHaveBeenWarned()
    expect(app._container).toBeNull()
  })

  test('unmount', () => {
    const Comp = defineVaporComponent({
      props: {
        count: { default: 0 },
      },
      setup(props) {
        return createTextNode(String(props.count))
      },
    })

    const root = document.createElement('div')
    const app = createVaporApp(Comp)

    // warning
    app.unmount()
    expect(`that is not mounted`).toHaveBeenWarned()

    app.mount(root)

    app.unmount()
    expect(root.innerHTML).toBe(``)
  })

  test.each([false, true])(
    'mount and unmount leave other apps watchers queued (hydrate: %s)',
    async hydrate => {
      const source = ref(0)
      const order: string[] = []
      const existing = createApp({
        setup() {
          watch(source, () => order.push('existing pre'))
          watch(source, () => order.push('existing post'), { flush: 'post' })
          return () => null
        },
      })
      existing.mount(document.createElement('div'))

      const Comp = defineVaporComponent({
        setup() {
          const count = ref(0)
          watch(count, () => order.push('own pre'))
          onMounted(() => order.push('mounted'))
          onUnmounted(() => order.push('unmounted'))
          count.value++
          source.value++
          return template('<div>nested</div>')()
        },
      })
      const root = document.createElement('div')
      if (hydrate) root.innerHTML = '<div>nested</div>'
      const app = (hydrate ? createVaporSSRApp : createVaporApp)(Comp)
      try {
        source.value++
        app.mount(root)
        expect(root.innerHTML).toBe('<div>nested</div>')
        expect(order).toEqual(['own pre', 'mounted'])
        app.unmount()
        expect(order).toEqual(['own pre', 'mounted', 'unmounted'])
        await nextTick()
        expect(order).toEqual([
          'own pre',
          'mounted',
          'unmounted',
          'existing pre',
          'existing post',
        ])
      } finally {
        if (app._container?.hasChildNodes()) app.unmount()
        existing.unmount()
      }
    },
  )

  test('unmount in non-dev mode', () => {
    __DEV__ = false
    try {
      const Comp = defineVaporComponent({
        setup() {
          return createTextNode('ok')
        },
      })

      const root = document.createElement('div')
      const app = createVaporApp(Comp)

      app.mount(root)
      expect(root.innerHTML).toBe(`ok`)
      expect(app._instance).toBeNull()

      expect(() => app.unmount()).not.toThrow()
      expect(root.innerHTML).toBe(``)
      expect(app._instance).toBeNull()
    } finally {
      __DEV__ = true
    }
  })

  test('ssr mount should fall back to full mount when container is empty', () => {
    const Comp = defineVaporComponent({
      setup() {
        return createTextNode('hello')
      },
    })

    const root = document.createElement('div')
    const app = createVaporSSRApp(Comp)

    expect(() => app.mount(root)).not.toThrow()
    expect(root.innerHTML).toBe(`hello`)
    expect(
      `Attempting to hydrate existing markup but container is empty. Performing full mount instead.`,
    ).toHaveBeenWarned()
  })

  test('provide', () => {
    const Root = define({
      setup() {
        // test override
        provide('foo', 3)
        return createComponent(Child)
      },
    })

    const Child = defineVaporComponent({
      setup() {
        const foo = inject('foo')
        const bar = inject('bar')
        try {
          inject('__proto__')
        } catch (e: any) {}
        return createTextNode(`${foo},${bar}`)
      },
    })

    const { app, mount, create, html } = Root.create()
    app.provide('foo', 1)
    app.provide('bar', 2)
    mount()
    expect(html()).toBe(`3,2`)
    expect('[Vue warn]: injection "__proto__" not found.').toHaveBeenWarned()

    const { app: app2 } = create()
    app2.provide('bar', 1)
    app2.provide('bar', 2)
    expect(`App already provides property with key "bar".`).toHaveBeenWarned()
  })

  test('runWithContext', () => {
    const { app } = define({
      setup() {
        provide('foo', 'should not be seen')
        return document.createElement('div')
      },
    }).create()
    app.provide('foo', 1)

    expect(app.runWithContext(() => inject('foo'))).toBe(1)

    expect(
      app.runWithContext(() => {
        app.runWithContext(() => {})
        return inject('foo')
      }),
    ).toBe(1)

    // ensure the context is restored
    inject('foo')
    expect('inject() can only be used inside setup').toHaveBeenWarned()
  })

  test('component', () => {
    const { app, mount, host } = define({
      setup() {
        const FooBar = resolveComponent('foo-bar') as VaporComponent
        const BarBaz = resolveComponent('bar-baz') as VaporComponent
        return [createComponent(FooBar), createComponent(BarBaz)]
      },
    }).create()

    const FooBar = () => createTextNode('foobar!')
    app.component('FooBar', FooBar)
    expect(app.component('FooBar')).toBe(FooBar)

    app.component('BarBaz', () => createTextNode('barbaz!'))
    app.component('BarBaz', () => createTextNode('barbaz!'))
    expect(
      'Component "BarBaz" has already been registered in target app.',
    ).toHaveBeenWarnedTimes(1)

    mount()
    expect(host.innerHTML).toBe(`foobar!barbaz!`)
  })

  test('directive', () => {
    const spy1 = vi.fn()
    const spy2 = vi.fn()

    const { app, mount } = define({
      setup() {
        const FooBar = resolveDirective('foo-bar') as VaporDirective
        const BarBaz = resolveDirective('bar-baz') as VaporDirective
        const n0 = template('<div></div>')() as Element
        withVaporDirectives(n0, [[FooBar], [BarBaz]])
        return n0
      },
    }).create()

    const FooBar = spy1
    app.directive('FooBar', FooBar)
    expect(app.directive('FooBar')).toBe(FooBar)

    app.directive('BarBaz', spy2)
    app.directive('BarBaz', spy2)
    expect(
      'Directive "BarBaz" has already been registered in target app.',
    ).toHaveBeenWarnedTimes(1)

    mount()
    expect(spy1).toHaveBeenCalled()
    expect(spy2).toHaveBeenCalled()

    app.directive('bind', FooBar)
    expect(
      `Do not use built-in directive ids as custom directive id: bind`,
    ).toHaveBeenWarned()
  })

  test('use', () => {
    const PluginA: Plugin = app => app.provide('foo', 1)
    const PluginB: Plugin = {
      install: (app, arg1, arg2) => app.provide('bar', arg1 + arg2),
    }
    class PluginC {
      someProperty = {}
      static install() {
        app.provide('baz', 2)
      }
    }
    const PluginD: any = undefined

    const { app, host, mount } = define({
      setup() {
        const foo = inject('foo')
        const bar = inject('bar')
        return document.createTextNode(`${foo},${bar}`)
      },
    }).create()

    app.use(PluginA)
    app.use(PluginB, 1, 1)
    app.use(PluginC)

    mount()
    expect(host.innerHTML).toBe(`1,2`)

    app.use(PluginA)
    expect(
      `Plugin has already been applied to target app`,
    ).toHaveBeenWarnedTimes(1)

    app.use(PluginD)
    expect(
      `A plugin must either be a function or an object with an "install" ` +
        `function.`,
    ).toHaveBeenWarnedTimes(1)
  })

  test('config.errorHandler', () => {
    const error = new Error()
    let instance: GenericComponentInstance

    const handler = vi.fn((err, _instance, info) => {
      expect(err).toBe(error)
      expect(_instance).toBe(instance)
      expect(info).toBe(`render function`)
    })

    const { app, mount } = define({
      setup() {
        instance = currentInstance!
        return {}
      },
      render() {
        throw error
      },
    }).create()
    app.config.errorHandler = handler
    mount()
    expect(handler).toHaveBeenCalled()
  })

  test('config.warnHandler', () => {
    let instance: GenericComponentInstance

    const handler = vi.fn((msg, _instance, trace) => {
      expect(msg).toMatch(`warn message`)
      expect(_instance).toBe(instance)
      expect(trace).toMatch(`Hello`)
    })

    const { app, mount } = define({
      name: 'Hello',
      setup() {
        instance = currentInstance!
        warn('warn message')
        return []
      },
    }).create()

    app.config.warnHandler = handler
    mount()
    expect(handler).toHaveBeenCalledTimes(1)
  })

  describe('config.isNativeTag', () => {
    const isNativeTag = vi.fn(tag => tag === 'div')

    // Not relevant for vapor
    // test('Component.name', () => {
    //   const { app, mount } = define({
    //     name: 'div',
    //     render(): any {},
    //   }).create()

    //   Object.defineProperty(app.config, 'isNativeTag', {
    //     value: isNativeTag,
    //     writable: false,
    //   })

    //   mount()
    //   expect(
    //     `Do not use built-in or reserved HTML elements as component id: div`,
    //   ).toHaveBeenWarned()
    // })

    test('register using app.component', () => {
      const { app, mount } = define({
        render(): any {},
      }).create()

      Object.defineProperty(app.config, 'isNativeTag', {
        value: isNativeTag,
        writable: false,
      })

      app.component('div', () => createTextNode('div'))
      mount()
      expect(
        `Do not use built-in or reserved HTML elements as component id: div`,
      ).toHaveBeenWarned()
    })
  })

  test('warns when a template reads app.config.globalProperties', () => {
    const { app, mount, html } = define({
      setup() {
        return {}
      },
      render: compileToVaporRender('<div>{{ $message }}</div>'),
    }).create()
    app.config.globalProperties.$message = undefined
    expect(console.warn).not.toHaveBeenCalled()
    mount()
    expect(html()).toBe('<div></div>')
    expect(
      'Property "$message" is provided via app.config.globalProperties, which is not supported in Vapor components.',
    ).toHaveBeenWarnedTimes(1)
    expect('but is not defined on instance').not.toHaveBeenWarned()
    app.unmount()
  })

  test.each([false, true])(
    'only warns for Vapor template access in mixed apps (vapor root: %s)',
    vapor => {
      const Vdom = compile(
        '<script setup>const unused = 0</script><template><span>{{ $message }}</span></template>',
        ref(null),
        {},
        { vapor: false },
      )
      const Vapor = defineVaporComponent({
        setup() {
          return {}
        },
        render: compileToVaporRender('<span>{{ $message }}</span>'),
      })
      const Root = compile(
        '<script setup>const { Vdom, Vapor } = _components</script><template><div><Vdom /><Vapor /></div></template>',
        ref(null),
        { Vdom, Vapor },
        { vapor },
      )
      const host = document.createElement('div')
      const app = (vapor ? createVaporApp(Root) : createApp(Root)).use(
        vaporInteropPlugin,
      )
      app.config.globalProperties.$message = 'global'
      app.mount(host)
      expect(host.innerHTML).toBe('<div><span>global</span><span></span></div>')
      expect(
        'Property "$message" is provided via app.config.globalProperties, which is not supported in Vapor components.',
      ).toHaveBeenWarnedTimes(1)
      expect('but is not defined on instance').not.toHaveBeenWarned()
      app.unmount()
    },
  )

  test('does not warn for setup bindings shadowing global properties', () => {
    const { app, mount, html } = define({
      setup() {
        return { $message: 'local' }
      },
      render: compileToVaporRender('<div>{{ $message }}</div>'),
    }).create()
    app.config.globalProperties.$message = 'global'
    app.config.globalProperties.$unused = 'unused'
    mount()
    expect(html()).toBe('<div>local</div>')
    expect(console.warn).not.toHaveBeenCalled()
    app.unmount()
  })

  test('transforms a Vapor child in only the app that installed the transform', async () => {
    const show = ref(false)
    const Child = compile('<template><p>real</p></template>', show)
    const Replacement = compile('<template><p>replacement</p></template>', show)
    const Root = compile(
      `<script setup>
const { Child } = _components
const show = _data
</script>
<template>
  <main><Child v-if="show" /></main>
</template>`,
      show,
      { Child },
    )
    const transformedApp = createVaporApp(Root)
    const plainApp = createVaporApp(Root)
    const transformedHost = document.createElement('div')
    const plainHost = document.createElement('div')
    const transform = vi.fn(() => Replacement)
    installVaporComponentTransform(transformedApp, transform)

    transformedApp.mount(transformedHost)
    plainApp.mount(plainHost)
    try {
      expect(transformedHost.querySelector('main')).not.toBeNull()
      expect(transform).not.toHaveBeenCalled()

      show.value = true
      await nextTick()
      expect(transform).toHaveBeenCalledExactlyOnceWith(
        Child,
        expect.anything(),
      )
      expect(transformedHost.textContent).toBe('replacement')
      expect(plainHost.textContent).toBe('real')
    } finally {
      plainApp.unmount()
      transformedApp.unmount()
    }
  })

  test('leaves VDOM-owned Vapor children unchanged', () => {
    const data = ref(null)
    const Child = compile('<template><p>real</p></template>', data)
    const Replacement = compile('<template><p>replacement</p></template>', data)
    const vdomHost = document.createElement('div')
    const vdomApp = createApp({ render: () => h(Child) }).use(
      vaporInteropPlugin,
    )
    const transform = vi.fn(() => Replacement)
    installVaporComponentTransform(vdomApp, transform)

    vdomApp.mount(vdomHost)
    try {
      expect(transform).not.toHaveBeenCalled()
      expect(vdomHost.textContent).toBe('real')
    } finally {
      vdomApp.unmount()
    }
  })

  test('transforms the inner component of an already resolved async component', async () => {
    const data = ref({ a: true, b: false })
    const Inner = compile('<template><p>real</p></template>', data)
    const Replacement = compile('<template><p>replacement</p></template>', data)
    const Async = defineVaporAsyncComponent(() => Promise.resolve(Inner))
    const Root = compile(
      `<script setup>
const { Async } = _components
const data = _data
</script>
<template>
  <div class="a"><Async v-if="data.a" /></div>
  <div class="b"><Async v-if="data.b" /></div>
</template>`,
      data,
      { Async },
    )
    const app = createVaporApp(Root)
    installVaporComponentTransform(app, type =>
      type === Inner ? Replacement : type,
    )
    const host = document.createElement('div')
    app.mount(host)
    try {
      await new Promise(r => setTimeout(r))
      expect(host.querySelector('.a')!.textContent).toBe('replacement')

      data.value.b = true
      await nextTick()
      expect(host.querySelector('.b')!.textContent).toBe('replacement')
    } finally {
      app.unmount()
    }
  })

  test('keeps a transformed inner component of a resolved async component alive', async () => {
    const data = ref({ chosen: false })
    const setup = vi.fn()
    const unmounted = vi.fn()
    const Inner = compile('<template><p>real</p></template>', data)
    const Replacement = compile(
      `<script setup>
const { setup, onUnmounted, unmounted } = _components
setup()
onUnmounted(unmounted)
</script>
<template><p>replacement</p></template>`,
      data,
      { setup, onUnmounted, unmounted },
    )
    const Other = compile('<template><p>other</p></template>', data)
    const Async = defineVaporAsyncComponent(() => Promise.resolve(Inner))
    const Root = compile(
      `<script setup>
const { Async, Other } = _components
const data = _data
</script>
<template>
  <section class="pre"><Async /></section>
  <section class="cached">
    <KeepAlive><component :is="data.chosen ? Async : Other" /></KeepAlive>
  </section>
</template>`,
      data,
      { Async, Other },
    )
    const app = createVaporApp(Root)
    installVaporComponentTransform(app, type =>
      type === Inner ? Replacement : type,
    )
    const host = document.createElement('div')
    app.mount(host)
    try {
      await new Promise(r => setTimeout(r))
      data.value.chosen = true
      await nextTick()
      const cached = host.querySelector('.cached p')
      expect(cached!.textContent).toBe('replacement')

      data.value.chosen = false
      await nextTick()
      data.value.chosen = true
      await nextTick()
      expect(host.querySelector('.cached p')).toBe(cached)
      expect(setup).toHaveBeenCalledTimes(2)
    } finally {
      app.unmount()
    }
    expect(unmounted).toHaveBeenCalledTimes(2)
  })

  test('keeps the async id boundary when a resolved inner component is replaced by a VDOM component', async () => {
    const data = ref({ a: true, b: false })
    const Inner = compile('<template><p>real</p></template>', data)
    const Replacement = defineComponent({
      setup() {
        const id = useId()
        return () => h('p', id)
      },
    })
    const Async = defineVaporAsyncComponent(() => Promise.resolve(Inner))
    const Root = compile(
      `<script setup>
const { Async } = _components
const data = _data
</script>
<template>
  <div class="a"><Async v-if="data.a" /></div>
  <div class="b"><Async v-if="data.b" /></div>
</template>`,
      data,
      { Async },
    )
    const app = createVaporApp(Root).use(vaporInteropPlugin)
    installVaporComponentTransform(app, type =>
      type === Inner ? Replacement : type,
    )
    const host = document.createElement('div')
    app.mount(host)
    try {
      await new Promise(r => setTimeout(r))
      expect(host.querySelector('.a')!.textContent).toBe('v-0-0')

      data.value.b = true
      await nextTick()
      expect(host.querySelector('.b')!.textContent).toBe('v-1-0')
    } finally {
      app.unmount()
    }
  })

  test('transforms the inner component of a resolved async component rendered by a VDOM parent', async () => {
    const data = ref({ b: false })
    const Inner = compile('<template><p>real</p></template>', data)
    const Replacement = compile('<template><p>replacement</p></template>', data)
    const Async = defineVaporAsyncComponent(() => Promise.resolve(Inner))
    const Root = compile(
      `<script setup>
const { Async } = _components
const data = _data
</script>
<template>
  <div class="a"><Async /></div>
  <div class="b"><Async v-if="data.b" /></div>
</template>`,
      data,
      { Async },
      { vapor: false },
    )
    const app = createApp(Root).use(vaporInteropPlugin)
    installVaporComponentTransform(app, type =>
      type === Inner ? Replacement : type,
    )
    const host = document.createElement('div')
    app.mount(host)
    try {
      await new Promise(r => setTimeout(r))
      expect(host.querySelector('.a')!.textContent).toBe('replacement')

      data.value.b = true
      await nextTick()
      expect(host.querySelector('.b')!.textContent).toBe('replacement')
    } finally {
      app.unmount()
    }
  })

  test.each([false, true])(
    'config.warnHandler receives warnings raised during an update (vapor: %s)',
    async vapor => {
      const data = ref({ show: false })
      const components: Record<string, any> = {}
      components.Child = compile(
        `<script setup>defineOptions({ name: 'Child' }); const data = _data</script>` +
          `<template><div v-if="data.show">{{ missing }}</div></template>`,
        data,
        components,
        { vapor, inlineTemplate: false },
      )
      const App = compile(
        `<script setup>defineOptions({ name: 'App' }); const { Child } = _components</script>` +
          `<template><Child /></template>`,
        data,
        components,
        { vapor, inlineTemplate: false },
      )
      const handler = vi.fn()
      const app = vapor ? createVaporApp(App) : createApp(App)
      app.config.warnHandler = handler
      app.mount(document.createElement('div'))

      data.value.show = true
      await nextTick()
      expect(handler).toHaveBeenCalledTimes(1)
      expect(handler.mock.calls[0][0]).toMatch(
        'Property "missing" was accessed during render',
      )
      expect(handler.mock.calls[0][2]).toBe('at <Child>\nat <App>')
      app.unmount()
    },
  )

  test.each([false, true])(
    'config.performance traces branch effects without breaking the render (vapor: %s)',
    async vapor => {
      const data = ref({ show: true, list: [1] })
      const App = compile(
        `<script setup>const data = _data</script>` +
          `<template><div v-if="data.show">{{ data.list.length }}</div>` +
          `<i v-for="n in data.list">{{ n }}</i></template>`,
        data,
        {},
        { vapor },
      )
      const handler = vi.fn()
      const root = document.createElement('div')
      const app = vapor ? createVaporApp(App) : createApp(App)
      app.config.performance = true
      app.config.errorHandler = handler
      app.mount(root)
      expect(root.textContent).toBe('11')

      data.value.list.push(2)
      await nextTick()
      data.value.show = false
      await nextTick()
      data.value.show = true
      await nextTick()
      expect(root.textContent).toBe('212')
      expect(handler).not.toHaveBeenCalled()
      app.unmount()
    },
  )

  test.each([true, false])(
    'stubs a non-inline setup alias in the template that owns it (Vapor outlet: %s)',
    vapor => {
      const data = ref(null)
      const Button = compile('<template><button>real</button></template>', data)
      const Stub = compile('<template><span>stub</span></template>', data)
      const Panel = compile(
        '<template><section><slot /></section></template>',
        data,
        {},
        { vapor },
      )
      const Root = compile(
        `<script setup>
const { Button: SaveButton, Panel } = _components
</script>
<template>
  <SaveButton />
  <Panel>
    <SaveButton />
    <component :is="SaveButton" />
  </Panel>
</template>`,
        data,
        { Button, Panel },
        { inlineTemplate: false },
      )
      const app = createVaporApp(Root)
      if (!vapor) app.use(vaporInteropPlugin)
      // The outlet renders the slot, but only Root has the alias in setup state.
      installVaporComponentTransform(app, (type, owner) =>
        owner?.setupState &&
        Object.getOwnPropertyDescriptor(owner.setupState, 'SaveButton')
          ?.value === type
          ? Stub
          : type,
      )
      const host = document.createElement('div')
      app.mount(host)
      try {
        expect(host.querySelector(':scope > span')?.textContent).toBe('stub')
        expect(host.querySelector('section')?.textContent).toBe('stubstub')
      } finally {
        app.unmount()
      }
    },
  )

  test('reading owner.setupState directly in installVaporComponentTransform does not warn', () => {
    const data = ref(null)
    const Button = compile('<template><button>real</button></template>', data)
    const Inner = compile('<template><i>inner</i></template>', data)
    const Stub = compile('<template><span>stub</span></template>', data)
    const Panel = compile(
      `<script setup>const { Inner } = _components</script>
<template><section><Inner /><slot /></section></template>`,
      data,
      { Inner },
      { inlineTemplate: false },
    )
    const Root = compile(
      `<script setup>
const { Button: SaveButton, Panel } = _components
</script>
<template>
  <Panel>
    <SaveButton />
  </Panel>
</template>`,
      data,
      { Button, Panel },
      { inlineTemplate: false },
    )
    const app = createVaporApp(Root)
    installVaporComponentTransform(app, (type, owner) =>
      owner?.setupState?.SaveButton === type ? Stub : type,
    )
    const host = document.createElement('div')
    app.mount(host)
    try {
      expect(host.querySelector('section')?.textContent).toBe('innerstub')
      expect('was accessed during render').not.toHaveBeenWarned()
    } finally {
      app.unmount()
    }
  })

  test('keeps root props at their mounted values across local updates', async () => {
    const App = compile(
      `<script setup vapor>
        import { ref } from 'vue'
        const props = defineProps(['label'])
        const count = ref(0)
      </script>
      <template><button @click="count++">{{ props.label + ':' + count }}</button></template>`,
      ref(null),
    )
    const props = { label: 'first' }
    const root = document.createElement('div')
    const app = createVaporApp(App, props)
    app.mount(root)
    try {
      expect(root.textContent).toBe('first:0')
      props.label = 'second'
      root.querySelector('button')!.click()
      await nextTick()
      expect(root.textContent).toBe('first:1')
    } finally {
      app.unmount()
    }
  })
})
