import { reactive, ref, shallowRef } from '@vue/reactivity'
import {
  createApp,
  currentInstance,
  mergeProps,
  nextTick,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  onScopeDispose,
  onUnmounted,
  resolveDynamicComponent,
} from '@vue/runtime-dom'
import { VaporComponentFlags } from '@vue/shared'
import {
  type VaporComponentInstance,
  VaporKeepAlive,
  VaporTransition,
  createComponent,
  createComponentWithFallback,
  createDynamicBlock,
  createDynamicComponent,
  createDynamicSlots,
  createSlot,
  createVaporApp,
  createVaporSSRApp,
  defineVaporComponent,
  insert,
  isDynamicBlock,
  renderEffect,
  setBlockKey,
  setHtml,
  setInsertionState,
  template,
  vaporInteropPlugin,
} from '../src'
import { compile, makeRender } from './_utils'
import type { DynamicFragment } from '../src/fragment'
import { isClaimedAnchor } from '../src/dom/hydration'

const define = makeRender()

describe('api: createDynamicComponent', () => {
  const A = () => document.createTextNode('AAA')
  const B = () => document.createTextNode('BBB')

  test('direct value', async () => {
    const val = shallowRef<any>(A)

    const { html } = define({
      setup() {
        return createDynamicComponent(() => val.value)
      },
    }).render()

    expect(html()).toBe('AAA')

    val.value = B
    await nextTick()
    expect(html()).toBe('BBB<!--dynamic-component-->')

    // fallback
    val.value = 'foo'
    await nextTick()
    expect(html()).toBe('<foo></foo><!--dynamic-component-->')
  })

  test('null renders as an empty branch', async () => {
    const val = shallowRef<any>(null)

    const { html } = define({
      setup() {
        return createDynamicComponent(() => val.value)
      },
    }).render()

    // no placeholder node — the fragment anchor is the only structural node
    expect(html()).toBe('<!--dynamic-component-->')

    val.value = A
    await nextTick()
    expect(html()).toBe('AAA<!--dynamic-component-->')

    val.value = null
    await nextTick()
    expect(html()).toBe('<!--dynamic-component-->')
  })

  // Coverage guard: dev was already correct here (the old placeholder was a
  // Comment, which isValidSlot treats as invalid). The bug this protects
  // against was prod-only — an empty-Text placeholder counted as valid slot
  // content and suppressed the fallback — and is now impossible because a
  // null branch keeps nodes as EMPTY_BLOCK in both builds.
  test('null as slot root shows fallback', async () => {
    const data = ref({ view: null as any })
    const comps: any = {}
    comps.Child = compile(
      `<template><slot>FALLBACK</slot></template>`,
      data,
      comps,
    )
    const App = compile(
      `<template><components.Child><component :is="data.view" /></components.Child></template>`,
      data,
      comps,
    )
    const host = document.createElement('div')
    document.body.appendChild(host)
    createVaporApp(App).mount(host)

    expect(host.textContent).toBe('FALLBACK')

    data.value.view = 'b'
    await nextTick()
    expect(host.querySelector('b')).toBeTruthy()

    data.value.view = null
    await nextTick()
    expect(host.textContent).toBe('FALLBACK')
    host.remove()
  })

  test('keeps the branch when a name resolves to the current component', async () => {
    let setups = 0
    const Foo = defineVaporComponent({
      setup() {
        setups++
        return template('<span>foo</span>')()
      },
    })
    const data = shallowRef<any>('Foo')
    const App = compile(`<template><component :is="data" /></template>`, data)
    const host = document.createElement('div')
    const app = createVaporApp(App)
    app.component('Foo', Foo)
    app.mount(host)
    expect(host.innerHTML).toBe('<span>foo</span>')

    data.value = Foo
    await nextTick()
    data.value = 'foo'
    await nextTick()
    expect(host.innerHTML).toBe('<span>foo</span>')
    expect(setups).toBe(1)
  })

  test('element fallback inherits the template namespace', async () => {
    const data = ref({ tag: 'circle' })
    const App = compile(
      `<template>
        <svg><component :is="data.tag" class="shape" /></svg>
        <math><component :is="'mi'" /></math>
      </template>`,
      data,
    )
    const { host } = define(App).render()
    const svgNS = 'http://www.w3.org/2000/svg'
    const circle = host.querySelector('circle')!
    expect(circle.namespaceURI).toBe(svgNS)
    expect(circle.getAttribute('class')).toBe('shape')
    expect(host.querySelector('mi')!.namespaceURI).toBe(
      'http://www.w3.org/1998/Math/MathML',
    )

    data.value.tag = 'rect'
    await nextTick()
    expect(host.querySelector('rect')!.namespaceURI).toBe(svgNS)
  })

  test('compiled :key switches the branch without a wrapping fragment', async () => {
    let setups = 0
    const Foo = defineVaporComponent({
      setup() {
        setups++
        return template('<span>foo</span>')()
      },
    })
    const Bar = defineVaporComponent({
      setup() {
        return template('<b>bar</b>')()
      },
    })
    const data = ref({ view: 'Foo', k: 1 })
    const App = compile(
      `<template><component :is="data.view" :key="data.k" /></template>`,
      data,
    )
    const { app, html, mount } = define(App).create()
    app.component('Foo', Foo)
    app.component('Bar', Bar)
    mount()
    expect(html()).toBe('<span>foo</span>')

    // same key, same component: no remount
    data.value = { view: 'Foo', k: 1 }
    await nextTick()
    expect(setups).toBe(1)

    // key change remounts
    data.value = { view: 'Foo', k: 2 }
    await nextTick()
    expect(setups).toBe(2)

    // same key, different component: remount
    data.value = { view: 'Bar', k: 2 }
    await nextTick()
    expect(html()).toBe('<b>bar</b><!--dynamic-component-->')
    data.value = { view: 'Foo', k: 2 }
    await nextTick()
    expect(setups).toBe(3)
    expect(html()).toBe('<span>foo</span><!--dynamic-component-->')
  })

  test('compiled :key is the KeepAlive cache key', async () => {
    const calls: string[] = []
    const Foo = defineVaporComponent({
      name: 'Foo',
      props: ['id'],
      setup(props: any) {
        calls.push(`setup:${props.id}`)
        onActivated(() => calls.push(`activated:${props.id}`))
        onDeactivated(() => calls.push(`deactivated:${props.id}`))
        return template('<span>foo</span>')()
      },
    })
    const data = ref({ k: 1 })
    const App = compile(
      `<template>
        <KeepAlive>
          <component :is="components.Foo" :key="data.k" :id="data.k" />
        </KeepAlive>
      </template>`,
      data,
      { Foo },
    )
    define(App).render()
    expect(calls).toEqual(['setup:1', 'activated:1'])

    // the incoming branch is set up before the outgoing one deactivates
    data.value = { k: 2 }
    await nextTick()
    expect(calls).toEqual([
      'setup:1',
      'activated:1',
      'setup:2',
      'deactivated:1',
      'activated:2',
    ])

    // re-entering key 1 reactivates its cached instance instead of setting up
    data.value = { k: 1 }
    await nextTick()
    expect(calls).toEqual([
      'setup:1',
      'activated:1',
      'setup:2',
      'deactivated:1',
      'activated:2',
      'deactivated:2',
      'activated:1',
    ])
  })

  // Coverage guard: the wrapping keyed fragment used to drive this; the
  // dynamic component's own branch key must keep Transition sequencing.
  test('compiled :key change runs leave and enter under Transition', async () => {
    const leaves: string[] = []
    const enters: string[] = []
    const data = ref({
      k: 1,
      onLeave: (el: Element, done: () => void) => {
        leaves.push(el.textContent!)
        done()
      },
      onEnter: (el: Element, done: () => void) => {
        enters.push(el.textContent!)
        done()
      },
    })
    const App = compile(
      `<template>
        <Transition :css="false" @leave="data.onLeave" @enter="data.onEnter">
          <component :is="'div'" :key="data.k">{{ data.k }}</component>
        </Transition>
      </template>`,
      data,
    )
    const { html } = define(App).render()
    expect(html()).toBe('<div>1</div>')
    expect(enters).toEqual([])

    data.value = { ...data.value, k: 2 }
    await nextTick()
    expect(html()).toBe('<div>2</div><!--dynamic-component-->')
    expect(leaves).toEqual(['1'])
    expect(enters).toEqual(['2'])
  })

  test('warns on an invalid is value and renders an empty branch', async () => {
    const data = shallowRef<any>(true)
    const App = compile(`<template><component :is="data" /></template>`, data)
    const { html } = define(App).render()
    expect(html()).toBe('<!--dynamic-component-->')
    expect('Invalid dynamic component type: true (boolean)').toHaveBeenWarned()

    data.value = 123
    await nextTick()
    expect(html()).toBe('<!--dynamic-component-->')
    expect('Invalid dynamic component type: 123 (number)').toHaveBeenWarned()
  })

  test('renders an empty branch for an empty string is value', async () => {
    const data = shallowRef('')
    const App = compile(
      `<template><p>a</p><component :is="data">x</component><p>b</p></template>`,
      data,
    )
    const { html } = define(App).render()
    expect(html()).toBe('<p>a</p><!--dynamic-component--><p>b</p>')
    expect('Invalid dynamic component type:  (string)').toHaveBeenWarned()

    data.value = 'i'
    await nextTick()
    expect(html()).toBe('<p>a</p><i>x</i><!--dynamic-component--><p>b</p>')

    data.value = ''
    await nextTick()
    expect(html()).toBe('<p>a</p><!--dynamic-component--><p>b</p>')

    data.value = 'i'
    await nextTick()
    expect(html()).toBe('<p>a</p><i>x</i><!--dynamic-component--><p>b</p>')
  })

  test('v-once with an empty string is value', () => {
    const data = shallowRef('')
    const App = compile(
      `<template><p>a</p><component v-once :is="data">x</component><p>b</p></template>`,
      data,
    )
    const { html } = define(App).render()
    expect(html()).toBe('<p>a</p><!--ndc--><p>b</p>')
    expect('Invalid dynamic component type:  (string)').toHaveBeenWarned()
  })

  test('global registration', async () => {
    const val = shallowRef('foo')

    const { app, html, mount } = define({
      setup() {
        return createDynamicComponent(() => val.value)
      },
    }).create()

    app.component('foo', A)
    app.component('bar', B)

    mount()
    expect(html()).toBe('AAA')

    val.value = 'bar'
    await nextTick()
    expect(html()).toBe('BBB<!--dynamic-component-->')

    // fallback
    val.value = 'baz'
    await nextTick()
    expect(html()).toBe('<baz></baz><!--dynamic-component-->')
  })

  test('with v-once', async () => {
    const val = shallowRef<any>(A)

    const { html } = define({
      setup() {
        return createDynamicComponent(
          () => val.value,
          null,
          null,
          VaporComponentFlags.SINGLE_ROOT | VaporComponentFlags.ONCE,
        )
      },
    }).render()

    // resolved once: no fragment, no anchor
    expect(html()).toBe('AAA')

    val.value = B
    await nextTick()
    expect(html()).toBe('AAA') // still AAA
  })

  test('null with v-once', async () => {
    const val = shallowRef<any>(null)
    const { html } = define({
      setup() {
        return createDynamicComponent(
          () => val.value,
          null,
          null,
          VaporComponentFlags.ONCE,
        )
      },
    }).render()

    expect(html()).toBe('<!--ndc-->')

    val.value = A
    await nextTick()
    expect(html()).toBe('<!--ndc-->')
  })

  test('fallback with v-once', async () => {
    const val = shallowRef<any>('button')
    const id = ref(0)
    const { html } = define({
      setup() {
        return createDynamicComponent(
          () => val.value,
          () => ({ id: id.value }),
          null,
          VaporComponentFlags.SINGLE_ROOT | VaporComponentFlags.ONCE,
        )
      },
    }).render()

    expect(html()).toBe('<button id="0"></button>')

    id.value++
    await nextTick()
    expect(html()).toBe('<button id="0"></button>')
  })

  test('render fallback with insertionState', async () => {
    const { html, mount } = define({
      setup() {
        const html = ref('hi')
        const n1 = template('<div></div>', 1)() as any
        setInsertionState(n1)
        const n0 = createComponentWithFallback(
          resolveDynamicComponent('button') as any,
        ) as any
        renderEffect(() => setHtml(n0, html.value))
        return n1
      },
    }).create()

    mount()
    expect(html()).toBe('<div><button>hi</button></div>')
  })

  test('switch dynamic component children', async () => {
    const CompA = defineVaporComponent({
      setup() {
        return template('<div>A</div>')()
      },
    })
    const CompB = defineVaporComponent({
      setup() {
        return template('<div>B</div>')()
      },
    })

    const current = shallowRef(CompA)
    const { html } = define({
      setup() {
        const t1 = template('<div></div>')
        const n2 = t1() as any
        setInsertionState(n2)
        createDynamicComponent(() => current.value)
        return n2
      },
    }).render()

    expect(html()).toBe('<div><div>A</div></div>')

    current.value = CompB
    await nextTick()
    expect(html()).toBe('<div><div>B</div><!--dynamic-component--></div>')
  })

  test('fallback with dynamic slots', async () => {
    const slotName = ref('default')
    const { html } = define({
      setup() {
        return createDynamicComponent(() => 'div', null, {
          $: createDynamicSlots([
            () => ({
              name: slotName.value,
              fn: () => template('<span>hi</span>')(),
            }),
          ] as any),
        })
      },
    }).render()

    expect(html()).toBe('<div><span>hi</span></div>')

    // update slot name
    slotName.value = 'custom'
    await nextTick()
    expect(html()).toBe('<div><!--slot--></div>')

    slotName.value = 'default'
    await nextTick()
    expect(html()).toBe('<div><span>hi</span><!--slot--></div>')
  })

  test('fallback with function rawSlots as default slot', () => {
    const { html } = define({
      setup() {
        return createDynamicComponent(
          () => 'div',
          null,
          () => template('<span>hi</span>')(),
        )
      },
    }).render()

    expect(html()).toBe('<div><span>hi</span></div>')
  })

  test('reuses normalized function rawSlots on dynamic component updates', async () => {
    const rawSlots: unknown[] = []
    const CompA = defineVaporComponent({
      setup() {
        rawSlots.push((currentInstance as VaporComponentInstance).rawSlots)
        return template('<div>A</div>')()
      },
    })
    const CompB = defineVaporComponent({
      setup() {
        rawSlots.push((currentInstance as VaporComponentInstance).rawSlots)
        return template('<div>B</div>')()
      },
    })

    const current = shallowRef(CompA)
    const { html } = define({
      setup() {
        return createDynamicComponent(
          () => current.value,
          null,
          () => template('<span>slot</span>')(),
        )
      },
    }).render()

    expect(html()).toBe('<div>A</div>')

    current.value = CompB
    await nextTick()

    expect(html()).toBe('<div>B</div><!--dynamic-component-->')
    expect(rawSlots).toHaveLength(2)
    expect(rawSlots[1]).toBe(rawSlots[0])
  })

  test('compiled static key on dynamic component fallback', () => {
    const Comp = defineVaporComponent({
      setup() {
        const n0 = createDynamicComponent(
          () => 'div',
          null,
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
        setBlockKey(n0 as any, 'foo')
        return n0
      },
    })

    const { html, instance } = define(Comp).render()
    expect(html()).toBe('<div></div>')

    const block = instance!.block as any
    expect(block.$key).toBe('foo')
    expect(block.nodes.$key).toBeUndefined()
  })

  test('resolves slot owner local components after dynamic updates', async () => {
    const current = shallowRef('Foo')
    const Foo = defineVaporComponent({
      setup() {
        return template('<span>foo</span>')()
      },
    })
    const Child = defineVaporComponent({
      setup() {
        const n0 = template('<section></section>')()
        insert(createSlot('default'), n0 as ParentNode)
        return n0
      },
    })

    const { html } = define({
      components: { Foo },
      setup() {
        return createComponent(Child, null, {
          default: () => createDynamicComponent(() => current.value),
        })
      },
    }).render()

    expect(html()).toBe('<section><span>foo</span></section>')

    current.value = 'div'
    await nextTick()
    expect(html()).toBe(
      '<section><div></div><!--dynamic-component--></section>',
    )

    current.value = 'Foo'
    await nextTick()
    expect(html()).toBe(
      '<section><span>foo</span><!--dynamic-component--></section>',
    )
  })

  test('a constant key keys the branch, as TransitionGroup requires', () => {
    const App = compile(
      `<template><TransitionGroup>
        <component :is="'A'" key="a" /><component :is="'B'" key="b" />
      </TransitionGroup></template>`,
      ref(null),
    )
    const { app, html, mount } = define(App).create()
    app.component(
      'A',
      defineVaporComponent(() => template('<i>a</i>')()),
    )
    app.component(
      'B',
      defineVaporComponent(() => template('<b>b</b>')()),
    )
    mount()
    expect(html()).toBe('<i>a</i><b>b</b>')
  })

  test('element fallback creates svg and math roots in their own namespace', () => {
    const data = ref({ tag: 'svg' })
    const App = compile(
      `<template>
        <div><component :is="data.tag" viewBox="0 0 1 1" /></div>
        <component is="math" />
      </template>`,
      data,
    )
    const { host } = define(App).render()
    const svg = host.querySelector('svg')!
    expect(svg.namespaceURI).toBe('http://www.w3.org/2000/svg')
    expect(svg.getAttribute('viewBox')).toBe('0 0 1 1')
    expect(host.querySelector('math')!.namespaceURI).toBe(
      'http://www.w3.org/1998/Math/MathML',
    )
  })

  test('passes object props to a dynamic external Vue custom element', async () => {
    class ExternalElement extends HTMLElement {
      _isVueCE = true
      _def = { props: ['fooBar'] }
      _beginPatch = vi.fn()
      _endPatch = vi.fn()
      fooBar?: object
    }
    customElements.define('dynamic-external-element', ExternalElement)
    const data = ref({ tag: 'dynamic-external-element', obj: { id: 1 } })
    const App = compile(
      `<template><component :is="data.tag" :foo-bar="data.obj" /></template>`,
      data,
    )
    const { host } = define(App).render()
    const el = host.firstElementChild as ExternalElement
    expect(el.fooBar).toBe(data.value.obj)
    expect(el._beginPatch).toHaveBeenCalledTimes(1)
    expect(el._endPatch).toHaveBeenCalledTimes(1)

    data.value.obj = { id: 2 }
    await nextTick()
    expect(el.fooBar).toBe(data.value.obj)
    expect(el._beginPatch).toHaveBeenCalledTimes(2)
    expect(el._endPatch).toHaveBeenCalledTimes(2)
  })

  describe('a static name resolves in the component that wrote it', () => {
    const mount = (template: string, vapor = true, vdomOutlet = !vapor) => {
      const data = ref({ show: false, list: [] as number[] })
      const components: any = {}
      const script = (vapor: boolean) => `<script setup${vapor ? ' vapor' : ''}>
        const data = _data; const components = _components
      </script>`
      const setup = script(vapor)
      const options = { vapor }
      components.Local = compile(
        `${setup}
        <template><span>foo</span></template>`,
        data,
        components,
        options,
      )
      components.Other = compile(
        `${setup}
        <template><i>other</i></template>`,
        data,
        components,
        options,
      )
      components.Outlet = compile(
        `${script(!vdomOutlet)}
        <template>
          <section><slot /><slot name="named" /></section>
        </template>`,
        data,
        components,
        { vapor: !vdomOutlet },
      )
      components.Forward = compile(
        `${setup}
        <template>
          <components.Outlet><slot /></components.Outlet>
        </template>`,
        data,
        components,
        options,
      )
      components.Inner = compile(
        `<script>
          export default { components: { Foo: _components.Other } }
        </script>
        ${setup}
        <template><component is="Foo" /></template>`,
        data,
        components,
        options,
      )
      const App = compile(
        `<script>
          export default { components: { Foo: _components.Local } }
        </script>
        ${setup}
        <template>${template}</template>`,
        data,
        components,
        options,
      )
      const root = document.createElement('div')
      const app = vapor ? createVaporApp(App) : createApp(App)
      if (vapor && vdomOutlet) app.use(vaporInteropPlugin)
      app.mount(root)
      return async () => {
        data.value = { show: true, list: [1, 2] }
        await nextTick()
        return root.innerHTML
          .replace(/<!--[^>]*-->/g, '')
          .replace(/>\s+</g, '><')
      }
    }

    test.each([
      [
        'slot content',
        `<components.Outlet>
          <component is="Foo" />
        </components.Outlet>`,
        '<section><span>foo</span></section>',
      ],
      [
        'v-if in slot content',
        `<components.Outlet>
          <component is="Foo" v-if="data.show" />
        </components.Outlet>`,
        '<section><span>foo</span></section>',
      ],
      [
        'v-for in slot content',
        `<components.Outlet>
          <component is="Foo" v-for="i in data.list" :key="i" />
        </components.Outlet>`,
        '<section><span>foo</span><span>foo</span></section>',
      ],
      [
        'named slot content',
        `<components.Outlet>
          <template #named>
            <component is="Foo" />
          </template>
        </components.Outlet>`,
        '<section><span>foo</span></section>',
      ],
      [
        'forwarded slot content',
        `<components.Forward>
          <component is="Foo" />
        </components.Forward>`,
        '<section><span>foo</span></section>',
      ],
      [
        'nested slot content',
        `<components.Outlet>
          <components.Outlet>
            <component is="Foo" />
          </components.Outlet>
        </components.Outlet>`,
        '<section><section><span>foo</span></section></section>',
      ],
      [
        'fallback of a forwarded slot',
        `<components.Outlet>
          <slot>
            <component is="Foo" />
          </slot>
        </components.Outlet>`,
        '<section><span>foo</span></section>',
      ],
      // coverage guards: these resolved in the right component already
      [
        'outside a slot',
        `<section>
          <component is="Foo" />
        </section>`,
        '<section><span>foo</span></section>',
      ],
      [
        'the root of a component in slot content',
        `<components.Outlet>
          <components.Inner />
        </components.Outlet>`,
        '<section><i>other</i></section>',
      ],
    ])('%s', async (_, template, expected) => {
      expect(await mount(template, false)()).toBe(expected)
      expect(await mount(template)()).toBe(expected)
    })

    test('slot content of a vdom component', async () => {
      expect(
        await mount(
          `<components.Outlet>
            <component is="Foo" />
          </components.Outlet>`,
          true,
          true,
        )(),
      ).toBe('<section><span>foo</span></section>')
    })
  })

  test('fast Vapor component defers anchor until switch and disposes cleanly', async () => {
    const log: string[] = []
    const CompA = defineVaporComponent({
      setup() {
        onBeforeUnmount(() => log.push('beforeUnmount:A'))
        onUnmounted(() => log.push('unmounted:A'))
        return template('<span>A</span>')()
      },
    })
    const CompB = defineVaporComponent({
      setup() {
        onBeforeUnmount(() => log.push('beforeUnmount:B'))
        onUnmounted(() => log.push('unmounted:B'))
        return template('<b>B</b>')()
      },
    })

    const current = shallowRef<any>(CompA)
    let frag!: DynamicFragment
    const { host, app } = define({
      setup() {
        const root = template('<div><i>head</i><i>tail</i></div>')() as Element
        setInsertionState(root, root.lastChild)
        frag = createDynamicComponent(() => current.value) as DynamicFragment
        return root
      },
    }).render()

    expect(host.innerHTML).toBe(
      '<div><i>head</i><span>A</span><i>tail</i></div>',
    )
    expect(frag.scope).toBeUndefined()
    expect(frag.anchor).toBeUndefined()

    current.value = CompB
    await nextTick()
    expect(host.innerHTML).toBe(
      '<div><i>head</i><b>B</b><!--dynamic-component--><i>tail</i></div>',
    )
    expect(frag.scope).toBeUndefined()
    expect(log).toEqual(['beforeUnmount:A', 'unmounted:A'])

    app.unmount()
    expect(log).toEqual([
      'beforeUnmount:A',
      'unmounted:A',
      'beforeUnmount:B',
      'unmounted:B',
    ])
  })

  test('a null dynamic component keeps the fallback of a v-once slot', async () => {
    const data = ref<string | null>(null)
    const Child = compile(
      `<template><div><slot v-once>fallback</slot></div></template>`,
      data,
    )
    const App = compile(
      `<template><components.Child><component :is="data" /></components.Child></template>`,
      data,
      { Child },
    )
    const { host, app } = define(App).render()
    expect(host.textContent).toBe('fallback')

    data.value = 'span'
    await nextTick()
    expect(host.textContent).toBe('fallback')
    app.unmount()

    // In prod the placeholder is a TextNode; marking it as a claimed anchor
    // keeps `isValidBlock` false so v-once slots still render their fallback.
    const placeholder = createDynamicComponent(
      () => null,
      null,
      null,
      VaporComponentFlags.ONCE,
    )
    expect(isClaimedAnchor(placeholder as Node)).toBe(true)
  })

  test('v-for row with dynamic component root renders inside a v-once slot', async () => {
    const Item = defineVaporComponent({
      setup() {
        return template('<li>comp</li>')()
      },
    })
    const data = shallowRef<Array<{ id: number; tag: any; name: string }>>([
      { id: 1, tag: 'li', name: 'one' },
      { id: 2, tag: Item, name: '' },
      { id: 3, tag: null, name: '' },
    ])
    const Wrap = compile(
      `<template><section><slot v-once /></section></template>`,
      data,
    )
    const App = compile(
      `<template>
        <components.Wrap>
          <ul>
            <template v-for="row in data" :key="row.id">
              <component :is="row.tag">{{ row.name }}</component>
            </template>
          </ul>
        </components.Wrap>
      </template>`,
      data,
      { Wrap },
    )
    const { host, app } = define(App).render()
    expect(host.querySelectorAll('li').length).toBe(2)
    expect(host.textContent).toBe('onecomp')

    data.value = [{ id: 1, tag: 'li', name: 'changed' }]
    await nextTick()
    expect(host.textContent).toBe('onecomp')
    app.unmount()
  })

  describe('createDynamicBlock', () => {
    test('renders lazily inside branch scope, forwards props/slots/flags, and disposes cleanly', async () => {
      const log: string[] = []
      const PageA = defineVaporComponent({
        props: { base: String, extra: String },
        setup(props, { expose }) {
          log.push('setup:A')
          expose({ id: 'A' })
          onUnmounted(() => log.push('unmounted:A'))
          const p = template('<p></p>')() as HTMLParagraphElement
          const head = document.createTextNode('')
          p.appendChild(head)
          setInsertionState(p)
          createSlot('default')
          renderEffect(() => {
            head.textContent = `${props.base}:${props.extra}:`
          })
          return p
        },
      })
      const PageB = defineVaporComponent({
        setup(_, { expose }) {
          log.push('setup:B')
          expose({ id: 'B' })
          onUnmounted(() => log.push('unmounted:B'))
          return template('<p>B</p>')()
        },
      })

      let renderCalls = 0
      const makeBlock = (comp: any, base: string) =>
        createDynamicBlock((rawProps, rawSlots, flags, once) => {
          renderCalls++
          onScopeDispose(() => log.push(`scopeDispose:${base}`))
          const mergedProps = rawProps
            ? () =>
                mergeProps(
                  { base },
                  typeof rawProps === 'function' ? rawProps() : rawProps,
                )
            : { base }
          return createComponent(comp, mergedProps, rawSlots, flags, once)
        })

      const blockA = makeBlock(PageA, 'from-factory')
      const blockB = makeBlock(PageB, 'B')
      expect(isDynamicBlock(blockA)).toBe(true)
      expect(isDynamicBlock(PageA)).toBe(false)
      // Marked non-reactive so ref()/reactive() never proxy-wrap it.
      expect(ref(blockA).value).toBe(blockA)
      expect(reactive({ b: blockA }).b).toBe(blockA)

      const data = ref({
        current: blockA as any,
        extra: 'init',
        viewRef: null as any,
        show: false,
      })
      const App = compile(
        `<template>
          <component v-if="data.current && data.show" :is="data.current" :ref="el => (data.viewRef = el)" :extra="data.extra">slot-text</component>
          <span v-else>hidden</span>
        </template>`,
        data,
      )
      const { host, app } = define(App).render()

      // Reading `current` in `v-if` does not invoke the factory.
      expect(host.textContent).toBe('hidden')
      expect(renderCalls).toBe(0)
      expect(log).toEqual([])

      data.value.show = true
      await nextTick()
      expect(host.textContent).toBe('from-factory:init:slot-text')
      expect(renderCalls).toBe(1)
      expect(data.value.viewRef).toEqual({ id: 'A' })

      data.value.extra = 'updated'
      await nextTick()
      expect(host.textContent).toBe('from-factory:updated:slot-text')
      expect(renderCalls).toBe(1)

      data.value.current = blockB
      await nextTick()
      expect(host.textContent).toBe('B')
      expect(data.value.viewRef).toEqual({ id: 'B' })
      expect(log).toEqual([
        'setup:A',
        'scopeDispose:from-factory',
        'setup:B',
        'unmounted:A',
      ])

      app.unmount()
      expect(log).toEqual([
        'setup:A',
        'scopeDispose:from-factory',
        'setup:B',
        'unmounted:A',
        'scopeDispose:B',
        'unmounted:B',
      ])
    })

    test('works with KeepAlive and dynamic :key', async () => {
      let setups = 0
      let activations = 0
      const User = defineVaporComponent({
        name: 'User',
        setup() {
          setups++
          const count = ref(0)
          onActivated(() => activations++)
          const btn = template('<button></button>')() as HTMLButtonElement
          btn.addEventListener('click', () => count.value++)
          renderEffect(() => {
            btn.textContent = String(count.value)
          })
          return btn
        },
      })

      const userBlock = createDynamicBlock((rawProps, rawSlots, flags, once) =>
        createComponent(User, rawProps, rawSlots, flags, once),
      )

      const data = ref({
        routeKey: '/u/1',
        current: userBlock as any,
      })
      const App = compile(
        `<template>
          <components.KeepAlive>
            <component :is="data.current" :key="data.routeKey" />
          </components.KeepAlive>
        </template>`,
        data,
        { KeepAlive: VaporKeepAlive },
      )
      const { host, app } = define(App).render()
      expect(host.textContent).toBe('0')
      host.querySelector('button')!.click()
      await nextTick()
      expect(host.textContent).toBe('1')

      data.value.routeKey = '/u/2'
      await nextTick()
      expect(host.textContent).toBe('0')
      expect(setups).toBe(2)

      data.value.routeKey = '/u/1'
      await nextTick()
      // Cache hit by `:key`: preserves state without creating a 3rd instance.
      expect(host.textContent).toBe('1')
      expect(setups).toBe(2)
      expect(activations).toBe(3)
      app.unmount()
    })

    test('defers setup until outgoing leaves in Transition mode="out-in"', async () => {
      const order: string[] = []
      let finishLeave: (() => void) | undefined

      const CompA = defineVaporComponent({
        setup() {
          order.push('setup:A')
          onUnmounted(() => order.push('unmounted:A'))
          return template('<p>A</p>')()
        },
      })
      const CompB = defineVaporComponent({
        setup() {
          order.push('setup:B')
          onMounted(() => order.push('mounted:B'))
          return template('<p>B</p>')()
        },
      })

      const blockA = createDynamicBlock((p, s, f, o) =>
        createComponent(CompA, p, s, f, o),
      )
      const blockB = createDynamicBlock((p, s, f, o) =>
        createComponent(CompB, p, s, f, o),
      )

      const data = ref({
        current: blockA as any,
        onLeave(_el: Element, done: () => void) {
          order.push('leaveStart:A')
          finishLeave = done
        },
      })
      const App = compile(
        `<template>
          <components.Transition mode="out-in" :css="false" @leave="data.onLeave">
            <component :is="data.current" />
          </components.Transition>
        </template>`,
        data,
        { Transition: VaporTransition },
      )
      const { host, app } = define(App).render()
      expect(host.textContent).toBe('A')

      data.value.current = blockB
      await nextTick()
      expect(order).toEqual(['setup:A', 'leaveStart:A', 'unmounted:A'])

      finishLeave!()
      await nextTick()
      expect(host.textContent).toBe('B')
      expect(order).toEqual([
        'setup:A',
        'leaveStart:A',
        'unmounted:A',
        'setup:B',
        'mounted:B',
      ])
      app.unmount()
    })

    test('supports v-once dynamic component', async () => {
      let calls = 0
      let receivedOnce: boolean | undefined
      const Comp = defineVaporComponent({
        props: { msg: String },
        setup(props) {
          const el = template('<p></p>')()
          renderEffect(() => {
            el.textContent = props.msg || ''
          })
          return el
        },
      })
      const block = createDynamicBlock((rawProps, rawSlots, flags, once) => {
        calls++
        receivedOnce = once
        return createComponent(Comp, rawProps, rawSlots, flags, once)
      })

      const data = ref({
        msg: 'first',
        current: block as any,
      })
      const App = compile(
        `<template><component v-once :is="data.current" :msg="data.msg" /></template>`,
        data,
      )
      const { host, app } = define(App).render()
      expect(host.textContent).toBe('first')
      expect(calls).toBe(1)
      expect(receivedOnce).toBe(true)

      data.value.msg = 'second'
      data.value.current = null
      await nextTick()
      expect(host.textContent).toBe('first')
      expect(calls).toBe(1)
      app.unmount()
    })

    test('hydrates v-if + v-else chain without mismatch', async () => {
      const Page = defineVaporComponent({
        setup() {
          const h1 = template('<h1>t</h1>')()
          const p = template('<p>page</p>')()
          return [h1, p]
        },
      })
      const block = createDynamicBlock((rawProps, rawSlots, flags, once) =>
        createComponent(Page, rawProps, rawSlots, flags, once),
      )

      const host = document.createElement('div')
      host.innerHTML =
        '<main><!--[0--><!--[$--><h1>t</h1><p>page</p><!--]--><!--]--></main>'
      const before = [...host.querySelectorAll('*')]

      const data = ref({ current: block as any })
      const App = compile(
        `<template>
          <main>
            <component v-if="data.current" :is="data.current" />
            <p v-else>empty</p>
          </main>
        </template>`,
        data,
      )
      const app = createVaporSSRApp(App)
      app.mount(host)
      await nextTick()

      const after = [...host.querySelectorAll('*')]
      expect(after).toHaveLength(before.length)
      after.forEach((el, i) => expect(el).toBe(before[i]))

      data.value.current = null
      await nextTick()
      expect(host.textContent).toBe('empty')
      app.unmount()
    })

    test('passes the inherited v-once state to a dynamic block in a slot', () => {
      const data = ref({
        current: createDynamicBlock((_props, _slots, _flags, once) =>
          document.createTextNode(once ? 'once' : 'live'),
        ),
      })
      const Child = compile(`<template><slot v-once /></template>`, data)
      const App = compile(
        `<template><components.Child><component :is="data.current" /></components.Child></template>`,
        data,
        { Child },
      )
      const { host, app } = define(App).render()
      const result = host.textContent
      app.unmount()
      expect(result).toBe('once')
    })
  })
})
