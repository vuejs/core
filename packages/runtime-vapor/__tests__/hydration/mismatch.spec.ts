import {
  child,
  createComponent,
  createVaporSSRApp,
  defineVaporAsyncComponent,
  defineVaporComponent,
  renderEffect,
  setStyle,
  setText,
  template,
  useVaporCssVars,
} from '../../src'
import {
  defineAsyncComponent,
  hydrateOnInteraction,
  nextTick,
  ref,
} from '@vue/runtime-dom'
import { Namespaces } from '@vue/shared'
import { VueServerRenderer, compile, ifChain, runtimeDom } from '../_utils'
import {
  hydrateBlock,
  hydrateNode,
  setIsHydratingEnabled,
  warnHydrationNodeMismatch,
} from '../../src/dom/hydration'
import {
  compileVaporComponent,
  mountWithHydration,
  setupHydrationTest,
  testHydration,
  testWithVaporApp,
  triggerEvent,
} from './_helpers'

setupHydrationTest()

describe('mismatch handling', () => {
  test('text node', async () => {
    const foo = ref('bar')
    const { container } = await mountWithHydration(`foo`, `{{data}}`, foo)
    expect(container.textContent).toBe('bar')
    expect(`Hydration text mismatch`).toHaveBeenWarned()
  })

  test('element text content', async () => {
    const data = ref({ textContent: 'bar' })
    const { container } = await mountWithHydration(
      `<div>foo</div>`,
      `<div v-bind="data"></div>`,
      data,
    )
    // a key that only comes from a spread is not written, like vdom
    expect(container.innerHTML).toBe('<div>foo</div>')
    expect(`Hydration text content mismatch`).toHaveBeenWarned()
  })

  // test('not enough children', () => {
  //   const { container } = mountWithHydration(`<div></div>`, () =>
  //     h('div', [h('span', 'foo'), h('span', 'bar')]),
  //   )
  //   expect(container.innerHTML).toBe(
  //     '<div><span>foo</span><span>bar</span></div>',
  //   )
  //   expect(`Hydration children mismatch`).toHaveBeenWarned()
  // })
  // test('too many children', () => {
  //   const { container } = mountWithHydration(
  //     `<div><span>foo</span><span>bar</span></div>`,
  //     () => h('div', [h('span', 'foo')]),
  //   )
  //   expect(container.innerHTML).toBe('<div><span>foo</span></div>')
  //   expect(`Hydration children mismatch`).toHaveBeenWarned()
  // })
  test('complete mismatch', async () => {
    const data = ref('span')
    const { container } = await mountWithHydration(
      `<div>foo</div>`,
      `<component :is="data">foo</component>`,
      data,
    )
    expect(container.innerHTML).toBe('<span>foo</span>')
    expect(`Hydration node mismatch`).toHaveBeenWarned()
  })
  test('element mismatch should use client template static content', () => {
    const container = document.createElement('div')
    container.innerHTML =
      '<span class="server-only">server text</span><i>after</i>'

    setIsHydratingEnabled(true)
    try {
      hydrateNode(container.firstChild!, () => {
        const n0 = template(
          '<div class="client-only">client text</div>',
        )() as HTMLElement

        expect(n0).toBe(container.firstChild)
      })
    } finally {
      setIsHydratingEnabled(false)
    }

    expect(container.innerHTML).toBe(
      '<div class="client-only">client text</div><i>after</i>',
    )
    expect(`Hydration node mismatch`).toHaveBeenWarned()
  })
  test('element mismatch should apply dynamic props on recreated node', async () => {
    const data = ref('client-id')
    const { container } = await mountWithHydration(
      `<span id="server-id">foo</span>`,
      `<div :id="data">foo</div>`,
      data,
    )
    expect(container.innerHTML).toBe('<div id="client-id">foo</div>')
    expect(`Hydration node mismatch`).toHaveBeenWarned()
    // recreated nodes never existed on the server, so no per-prop checks
    expect(`Hydration attribute mismatch`).not.toHaveBeenWarned()

    // cache must reflect the written value so later updates are not skipped
    data.value = 'updated-id'
    await nextTick()
    expect(container.innerHTML).toBe('<div id="updated-id">foo</div>')
  })
  test('element mismatch should apply dynamic class and style on recreated node', async () => {
    const data = ref({ cls: 'foo', style: { color: 'red' } })
    const { container } = await mountWithHydration(
      `<span class="server">foo</span>`,
      `<div :class="data.cls" :style="data.style">foo</div>`,
      data,
    )
    const el = container.firstChild as HTMLElement
    expect(el.className).toBe('foo')
    expect(el.style.color).toBe('red')
    expect(`Hydration node mismatch`).toHaveBeenWarned()
    expect(`Hydration class mismatch`).not.toHaveBeenWarned()
    expect(`Hydration style mismatch`).not.toHaveBeenWarned()
  })
  test('element mismatch should write dynamic text without text mismatch warning', async () => {
    const data = ref('client text')
    const { container } = await mountWithHydration(
      `<p>server text</p>`,
      `<div>{{ data }}</div>`,
      data,
    )
    expect(container.innerHTML).toBe('<div>client text</div>')
    expect(`Hydration node mismatch`).toHaveBeenWarned()
    expect(`Hydration text mismatch`).not.toHaveBeenWarned()
  })
  test('element mismatch should apply dynamic props on recreated descendants', async () => {
    const data = ref('child-id')
    const { container } = await mountWithHydration(
      `<p><b id="server">x</b></p>`,
      `<div><span :id="data">x</span></div>`,
      data,
    )
    expect(container.innerHTML).toBe('<div><span id="child-id">x</span></div>')
    expect(`Hydration node mismatch`).toHaveBeenWarned()
    expect(`Hydration attribute mismatch`).not.toHaveBeenWarned()
  })
  test('element mismatch with shared tag prefix should be detected', async () => {
    const data = ref('foo')
    const { container } = await mountWithHydration(
      `<i>x</i>`,
      `<ins :id="data">x</ins>`,
      data,
    )
    expect(container.innerHTML).toBe('<ins id="foo">x</ins>')
    expect(`Hydration node mismatch`).toHaveBeenWarned()
  })
  test('element mismatch should not break following component hydration', async () => {
    const data = ref('initial')
    const appCode = `<template>
      <div>
        <components.First />
        <components.Second />
      </div>
    </template>`

    const ssrComponents: Record<string, any> = {}
    ssrComponents.First = compile(
      `<template><span>{{ data }}</span></template>`,
      data,
      ssrComponents,
      { vapor: true, ssr: true },
    )
    ssrComponents.Second = compile(
      `<template><i>{{ data }}</i></template>`,
      data,
      ssrComponents,
      { vapor: true, ssr: true },
    )
    const serverComp = compile(appCode, data, ssrComponents, {
      vapor: true,
      ssr: true,
    })
    const html = await VueServerRenderer.renderToString(
      runtimeDom.createSSRApp(serverComp),
    )

    const clientComponents: Record<string, any> = {}
    clientComponents.First = compile(
      `<template><p>{{ data }}</p></template>`,
      data,
      clientComponents,
      { vapor: true },
    )
    clientComponents.Second = compile(
      `<template><i>{{ data }}</i></template>`,
      data,
      clientComponents,
      { vapor: true },
    )
    const clientComp = compile(appCode, data, clientComponents, {
      vapor: true,
    })
    const container = document.createElement('div')
    container.innerHTML = html
    document.body.appendChild(container)

    createVaporSSRApp(clientComp).mount(container)

    expect(container.innerHTML).toBe('<div><p>initial</p><i>initial</i></div>')
    expect(`Hydration node mismatch`).toHaveBeenWarned()

    data.value = 'updated'
    await nextTick()
    expect(container.innerHTML).toBe('<div><p>updated</p><i>updated</i></div>')
  })
  test('static text content mismatch should warn', async () => {
    const { container } = await mountWithHydration(`server text`, `client text`)
    expect(container.textContent).toBe('client text')
    expect(`Hydration text mismatch`).toHaveBeenWarned()
  })
  test('v-if block should replace server empty branch', async () => {
    const data = ref(true)
    const { container } = await mountWithHydration(
      `<div><span>a</span><!----></div>`,
      `<div><span>a</span><p v-if="data">yes</p></div>`,
      data,
    )
    expect(container.innerHTML).toBe('<div><span>a</span><p>yes</p></div>')
    expect(`Hydration node mismatch`).toHaveBeenWarned()
    expect(`Hydration children mismatch`).not.toHaveBeenWarned()
  })
  test('fragment start mismatch warning labels the server node', () => {
    const container = document.createElement('div')
    container.innerHTML = '<!--[--><span>server</span><!--]-->'
    const warn = vi.spyOn(console, 'warn')

    warnHydrationNodeMismatch(container.firstChild!, '<div></div>')

    expect(`Hydration node mismatch`).toHaveBeenWarned()
    expect(
      warn.mock.calls.some(call => call.includes('(start of fragment)')),
    ).toBe(true)
  })
  test('dynamic component element mismatch renders slot children on the client', async () => {
    const data = ref('foo')
    const { container } = await mountWithHydration(
      '<span><b>foo</b></span>',
      `<component :is="'div'"><b>{{ data }}</b></component>`,
      data,
    )

    expect(container.innerHTML).toBe('<div><b>foo</b></div>')
    expect(`Hydration node mismatch`).toHaveBeenWarned()

    data.value = 'bar'
    await nextTick()
    expect(container.innerHTML).toBe('<div><b>bar</b></div>')
  })
  test('dynamic component element mismatch should not adopt named slot children', async () => {
    const data = ref({ name: 'foo', msg: 'client' })
    const { container } = await mountWithHydration(
      '<span><b>stale</b></span>',
      `<component :is="'div'">
        <template v-slot:[data.name]>
          <b>{{ data.msg }}</b>
        </template>
      </component>`,
      data,
    )

    // the recreated element mounts its children on the client
    expect(container.innerHTML).toBe('<div><!--slot--></div>')
    expect(`Hydration node mismatch`).toHaveBeenWarned()

    data.value = { name: 'default', msg: 'updated' }
    await nextTick()
    expect(container.innerHTML).toBe('<div><b>updated</b><!--slot--></div>')
  })

  test('SVG child mismatch preserves namespace', () => {
    setIsHydratingEnabled(true)
    try {
      const container = document.createElement('div')
      container.innerHTML = `<svg><rect></rect></svg>`
      const svg = container.firstChild as SVGElement

      hydrateNode(svg.firstChild!, () => {
        template('<circle></circle>', 1, Namespaces.SVG)()
      })
      expect(`Hydration node mismatch`).toHaveBeenWarned()

      const circle = svg.firstChild as SVGElement
      expect(circle.localName).toBe('circle')
      expect(circle.namespaceURI).toBe('http://www.w3.org/2000/svg')
    } finally {
      setIsHydratingEnabled(false)
    }
  })

  test('MathML child mismatch preserves namespace', () => {
    setIsHydratingEnabled(true)
    try {
      const container = document.createElement('div')
      container.innerHTML = `<math><mn></mn></math>`
      const math = container.firstChild as MathMLElement

      hydrateNode(math.firstChild!, () => {
        template('<mi></mi>', 1, Namespaces.MATH_ML)()
      })
      expect(`Hydration node mismatch`).toHaveBeenWarned()

      const mi = math.firstChild as MathMLElement
      expect(mi.localName).toBe('mi')
      expect(mi.namespaceURI).toBe('http://www.w3.org/1998/Math/MathML')
    } finally {
      setIsHydratingEnabled(false)
    }
  })

  test('v-if empty branch should remove stale branch before trailing sibling', async () => {
    const code = `
      <div>
        <span v-if="data.show">shown</span>
        <i>{{ data.tail }}</i>
      </div>
    `
    const ssrData = ref({ show: true, tail: 'tail' })
    const clientData = ref({ show: false, tail: 'tail' })
    const SSRComp = compileVaporComponent(code, ssrData, undefined, true)
    const html = await VueServerRenderer.renderToString(
      runtimeDom.createSSRApp(SSRComp),
    )

    const { container } = await mountWithHydration(html, code, clientData)

    expect(container.innerHTML).toBe('<div><!--if--><i>tail</i></div>')
    expect(`Hydration node mismatch`).not.toHaveBeenWarned()
    expect(`Hydration children mismatch`).toHaveBeenWarned()

    clientData.value.show = true
    clientData.value.tail = 'tail updated'
    await nextTick()
    expect(container.innerHTML).toBe(
      '<div><span>shown</span><!--if--><i>tail updated</i></div>',
    )
  })
  test('v-if empty branch should not break following component hydration', async () => {
    const code = `
      <div>
        <span v-if="data.show">shown</span>
        <components.Second />
      </div>
    `
    const ssrData = ref({ show: true, tail: 'tail' })
    const ssrComponents = {
      Second: compileVaporComponent(
        `<i>{{ data.tail }}</i>`,
        ssrData,
        undefined,
        true,
      ),
    }
    const SSRComp = compileVaporComponent(code, ssrData, ssrComponents, true)
    const html = await VueServerRenderer.renderToString(
      runtimeDom.createSSRApp(SSRComp),
    )
    expect(html).toBe('<div><span>shown</span><i>tail</i></div>')

    const clientData = ref({ show: false, tail: 'tail' })
    const clientComponents = {
      Second: compileVaporComponent(`<i>{{ data.tail }}</i>`, clientData),
    }
    const { container } = await mountWithHydration(
      html,
      code,
      clientData,
      clientComponents,
    )

    expect(container.innerHTML).toBe('<div><!--if--><i>tail</i></div>')
    expect(`Hydration node mismatch`).not.toHaveBeenWarned()
    expect(`Hydration children mismatch`).toHaveBeenWarned()

    clientData.value.show = true
    clientData.value.tail = 'tail updated'
    await nextTick()
    expect(container.innerHTML).toBe(
      '<div><span>shown</span><!--if--><i>tail updated</i></div>',
    )
  })
  test('fragment mismatch removal', async () => {
    const data = ref({ items: [] as string[] })
    const { container } = await mountWithHydration(
      `<div><!--[--><div>foo</div><div>bar</div><!--]--><div>baz</div></div>`,
      `<div>
        <div v-for="item in data.items" :key="item">foo</div>
        <div>baz</div>
      </div>`,
      data,
    )
    expect(container.innerHTML).toBe(
      '<div><!--[--><!--]--><div>baz</div></div>',
    )
    expect(`Hydration children mismatch`).toHaveBeenWarned()
  })
  test('fragment not enough children', async () => {
    const data = ref({ items: ['a', 'b'] })
    const { container } = await mountWithHydration(
      `<div><!--[--><div>foo</div><!--]--><div>baz</div></div>`,
      `<div>
        <div v-for="item in data.items" :key="item">foo</div>
        <div>baz</div>
      </div>`,
      data,
    )
    expect(container.innerHTML).toBe(
      '<div><!--[--><div>foo</div><div>foo</div><!--]--><div>baz</div></div>',
    )
    expect(`Hydration node mismatch`).toHaveBeenWarned()
  })
  test('fragment too many children', async () => {
    const data = ref({ items: ['a'] })
    const { container } = await mountWithHydration(
      `<div><!--[--><div>foo</div><div>foo</div><!--]--><div>baz</div></div>`,
      `<div>
        <div v-for="item in data.items" :key="item">foo</div>
        <div>baz</div>
      </div>`,
      data,
    )
    expect(container.innerHTML).toBe(
      '<div><!--[--><div>foo</div><!--]--><div>baz</div></div>',
    )
    expect(`Hydration children mismatch`).toHaveBeenWarned()
  })
  test('Teleport target has empty children', async () => {
    const teleportContainer = document.createElement('div')
    teleportContainer.id = 'teleport'
    document.body.appendChild(teleportContainer)
    await mountWithHydration(
      '<!--teleport start--><!--teleport end-->',
      `<teleport to="#teleport"><span>value</span></teleport>`,
    )
    expect(teleportContainer.innerHTML).toBe(`<span>value</span>`)
    expect(`Hydration children mismatch`).toHaveBeenWarned()
  })
  // test('comment mismatch (element)', () => {
  //   const { container } = mountWithHydration(`<div><span></span></div>`, () =>
  //     h('div', [createCommentVNode('hi')]),
  //   )
  //   expect(container.innerHTML).toBe('<div><!--hi--></div>')
  //   expect(`Hydration node mismatch`).toHaveBeenWarned()
  // })
  // test('comment mismatch (text)', () => {
  //   const { container } = mountWithHydration(`<div>foobar</div>`, () =>
  //     h('div', [createCommentVNode('hi')]),
  //   )
  //   expect(container.innerHTML).toBe('<div><!--hi--></div>')
  //   expect(`Hydration node mismatch`).toHaveBeenWarned()
  // })
  test('class mismatch', async () => {
    await mountWithHydration(
      `<div class="foo bar"></div>`,
      `<div :class="data"></div>`,
      ref(['foo', 'bar']),
    )

    await mountWithHydration(
      `<div class="foo bar"></div>`,
      `<div :class="data"></div>`,
      ref({ foo: true, bar: true }),
    )

    await mountWithHydration(
      `<div class="foo bar"></div>`,
      `<div :class="data"></div>`,
      ref('foo bar'),
    )

    // svg classes
    await mountWithHydration(
      `<svg class="foo bar"></svg>`,
      `<svg :class="data"></svg>`,
      ref('foo bar'),
    )

    // class with different order
    await mountWithHydration(
      `<div class="foo bar"></div>`,
      `<div :class="data"></div>`,
      ref('bar foo'),
    )
    expect(`Hydration class mismatch`).not.toHaveBeenWarned()

    // single root mismatch
    const { container: root } = await mountWithHydration(
      `<div class="foo bar"></div>`,
      `<div :class="data"></div>`,
      ref('baz'),
    )
    expect(root.innerHTML).toBe('<div class="foo bar"></div>')
    expect(`Hydration class mismatch`).toHaveBeenWarned()

    // multiple root mismatch
    const { container } = await mountWithHydration(
      `<!--[$--><div class="foo bar"></div><span></span><!--]-->`,
      `<div :class="data"></div><span/>`,
      ref('foo'),
    )
    expect(container.innerHTML).toBe(
      '<!--[$--><div class="foo bar"></div><span></span><!--]-->',
    )
    expect(`Hydration class mismatch`).toHaveBeenWarned()
  })

  test('style mismatch', async () => {
    await mountWithHydration(
      `<div style="color:red;"></div>`,
      `<div :style="data"></div>`,
      ref({ color: 'red' }),
    )

    await mountWithHydration(
      `<div style="color:red;"></div>`,
      `<div :style="data"></div>`,
      ref('color:red;'),
    )

    // style with different order
    await mountWithHydration(
      `<div style="color:red; font-size: 12px;"></div>`,
      `<div :style="data"></div>`,
      ref(`font-size: 12px; color:red;`),
    )

    expect(`Hydration style mismatch`).not.toHaveBeenWarned()

    // single root mismatch
    const { container: root } = await mountWithHydration(
      `<div style="color:red;"></div>`,
      `<div :style="data"></div>`,
      ref({ color: 'green' }),
    )
    expect(root.innerHTML).toBe('<div style="color:red;"></div>')
    expect(`Hydration style mismatch`).toHaveBeenWarned()

    // multiple root mismatch
    const { container } = await mountWithHydration(
      `<!--[$--><div style="color:red;"></div><span></span><!--]-->`,
      `<div :style="data"></div><span/>`,
      ref({ color: 'green' }),
    )
    expect(container.innerHTML).toBe(
      '<!--[$--><div style="color:red;"></div><span></span><!--]-->',
    )
    expect(`Hydration style mismatch`).toHaveBeenWarned()
  })

  test('style mismatch when no style attribute is present', async () => {
    const { container } = await mountWithHydration(
      `<div></div>`,
      `<div :style="data"></div>`,
      ref({ color: 'red' }),
    )
    expect(container.innerHTML).toBe('<div></div>')
    expect(`Hydration style mismatch`).toHaveBeenWarnedTimes(1)
  })

  test('style mismatch w/ v-show', async () => {
    await mountWithHydration(
      `<div style="color:red;display:none"></div>`,
      `<div v-show="data" style="color: red;"></div>`,
      ref(false),
    )
    expect(`Hydration style mismatch`).not.toHaveBeenWarned()

    // mismatch with single root
    const { container: root } = await mountWithHydration(
      `<div style="color:red;"></div>`,
      `<div v-show="data" style="color: red;"></div>`,
      ref(false),
    )
    expect(root.innerHTML).toBe(
      '<div style="color: red; display: none;"></div>',
    )
    expect(`Hydration style mismatch`).toHaveBeenWarned()

    // mismatch with multiple root
    const { container } = await mountWithHydration(
      `<!--[$--><div style="color:red;"></div><span></span><!--]-->`,
      `<div v-show="data.show" :style="data.style"></div><span/>`,
      ref({ show: false, style: 'color: red' }),
    )
    expect(container.innerHTML).toBe(
      '<!--[$--><div style="color: red; display: none;"></div><span></span><!--]-->',
    )
    expect(`Hydration style mismatch`).toHaveBeenWarned()
  })

  test('style mismatch w/ v-show shown on the client', async () => {
    // hidden by the server, shown by the client: the client value wins
    const { container } = await mountWithHydration(
      `<div style="color:red;display:none"></div>`,
      `<div v-show="data" style="color: red;"></div>`,
      ref(true),
    )
    expect(container.innerHTML).toBe('<div style="color: red;"></div>')
    expect(`Hydration style mismatch`).toHaveBeenWarned()
  })

  test('style mismatch w/ v-show keeps the SSR display for later toggles', async () => {
    const data = ref(false)
    const { container } = await mountWithHydration(
      `<div style="display:flex;"></div>`,
      `<div v-show="data" style="display: flex"></div>`,
      data,
    )
    expect(container.innerHTML).toBe('<div style="display: none;"></div>')
    expect(`Hydration style mismatch`).toHaveBeenWarned()

    data.value = true
    await nextTick()
    expect(container.innerHTML).toBe('<div style="display: flex;"></div>')
  })

  test('v-show restores the client :style display after hydration', async () => {
    const data = ref({ show: false, style: { display: 'flex' } })
    const { container } = await mountWithHydration(
      `<div style="display:none;"></div>`,
      `<div v-show="data.show" :style="data.style"></div>`,
      data,
    )
    expect(container.innerHTML).toBe('<div style="display:none;"></div>')

    data.value.show = true
    await nextTick()
    expect(container.innerHTML).toBe('<div style="display: flex;"></div>')
  })

  test('v-show restores the client :style display after a shown mismatch', async () => {
    const data = ref({ show: true, style: { display: 'flex' } })
    const { container } = await mountWithHydration(
      `<div style="display:none;"></div>`,
      `<div v-show="data.show" :style="data.style"></div>`,
      data,
    )
    // the correction only lifts the SSR `display: none`, like vdom's beforeMount
    expect(container.innerHTML).toBe('<div style=""></div>')
    expect(`Hydration style mismatch`).toHaveBeenWarned()

    data.value.show = false
    await nextTick()
    expect(container.innerHTML).toBe('<div style="display: none;"></div>')

    data.value.show = true
    await nextTick()
    expect(container.innerHTML).toBe('<div style="display: flex;"></div>')
  })

  // v-show binds after the element's dynamic children, its :style before them
  test('hidden v-show with a bound style and dynamic children', async () => {
    const data = ref({ show: false, style: { color: 'red', display: 'flex' } })
    const { container } = await testWithVaporApp(
      `<template><section><div v-show="data.show" :style="data.style"><slot /></div></section></template>`,
      undefined,
      data,
    )
    const el = container.querySelector('div')!
    expect(el.style.display).toBe('none')
    expect(`Hydration style mismatch`).not.toHaveBeenWarned()

    data.value.show = true
    await nextTick()
    expect(el.style.display).toBe('flex')
  })

  test('hidden v-show on a component root with a bound style', async () => {
    const data = ref({ show: false, style: { display: 'flex' } })
    const { container } = await testWithVaporApp(
      `<template><section><components.Child v-show="data.show" /></section></template>`,
      { Child: `<template><div :style="data.style">x</div></template>` },
      data,
    )
    const el = container.querySelector('div')!
    expect(el.style.display).toBe('none')
    expect(`Hydration style mismatch`).not.toHaveBeenWarned()

    data.value.show = true
    await nextTick()
    expect(el.style.display).toBe('flex')
  })

  // coverage guard: the deferred check still reports the other properties
  test('hidden v-show with a bound style and dynamic children keeps real style mismatches', async () => {
    const data = ref({ show: false, style: { color: 'red' } })
    await testWithVaporApp(
      `<template><section><div v-show="data.show" :style="data.style"><slot /></div></section></template>`,
      undefined,
      data,
      ref({ show: false, style: { color: 'blue' } }),
    )
    expect(`Hydration style mismatch`).toHaveBeenWarnedTimes(1)
  })

  // coverage guard: deferred with no v-show to claim it, the display is checked
  test('server-hidden element with a bound style and no v-show still checks it', async () => {
    const data = ref({ style: { display: 'block' } })
    await testWithVaporApp(
      `<template><section><div :style="data.style"><slot /></div></section></template>`,
      undefined,
      data,
      ref({ style: { display: 'none' } }),
    )
    expect(`Hydration style mismatch`).toHaveBeenWarnedTimes(1)
  })

  test('hidden v-show in a Transition with a bound style and dynamic children', async () => {
    const data = ref({ show: false, style: { display: 'flex' } })
    const { container } = await testWithVaporApp(
      `<template><section><Transition><div v-show="data.show" :style="data.style"><slot /></div></Transition></section></template>`,
      undefined,
      data,
    )
    const el = container.querySelector('div')!
    expect(el.style.display).toBe('none')
    expect(`Hydration style mismatch`).not.toHaveBeenWarned()

    data.value.show = true
    await nextTick()
    expect(el.style.display).toBe('flex')
  })

  // coverage guard: the bound style itself hides it, so v-show reports its
  // own display and the style matched the server
  test('shown v-show with a bound style that hides it and dynamic children', async () => {
    const data = ref({ show: true, style: { display: 'none', color: 'red' } })
    const { container } = await testWithVaporApp(
      `<template><section><div v-show="data.show" :style="data.style"><slot /></div></section></template>`,
      undefined,
      data,
    )
    expect(`rendered on server: style="display: none"`).toHaveBeenWarned()
    expect(`expected on client: style=`).not.toHaveBeenWarned()

    const el = container.querySelector('div')!
    data.value.show = false
    await nextTick()
    data.value.show = true
    await nextTick()
    // as when mounted on the client: v-show ignores the style's display: none
    expect(el.style.display).toBe('')
  })

  // coverage guard: same, with a string style
  test('shown v-show with a bound string style that hides it and dynamic children', async () => {
    const data = ref({ show: true, style: 'display: none; color: red' })
    const { container } = await testWithVaporApp(
      `<template><section><div v-show="data.show" :style="data.style"><slot /></div></section></template>`,
      undefined,
      data,
    )
    expect(`rendered on server: style="display: none"`).toHaveBeenWarned()
    expect(`expected on client: style=`).not.toHaveBeenWarned()

    const el = container.querySelector('div')!
    data.value.show = false
    await nextTick()
    expect(el.style.display).toBe('none')
    data.value.show = true
    await nextTick()
    expect(el.style.display).toBe('')
  })

  // coverage guard: as on mount, the style's display: none restores nothing
  test('hidden v-show with a bound string style that hides it and dynamic children', async () => {
    const data = ref({ show: false, style: 'display: none; color: red' })
    const { container } = await testWithVaporApp(
      `<template><section><div v-show="data.show" :style="data.style"><slot /></div></section></template>`,
      undefined,
      data,
    )
    const el = container.querySelector('div')!
    expect(el.style.display).toBe('none')
    expect(`Hydration style mismatch`).not.toHaveBeenWarned()

    data.value.show = true
    await nextTick()
    expect(el.style.display).toBe('')
  })

  test('hidden v-show with a bound string style and dynamic children', async () => {
    const data = ref({ show: false, style: 'display: flex; color: red' })
    const { container } = await testWithVaporApp(
      `<template><section><div v-show="data.show" :style="data.style"><slot /></div></section></template>`,
      undefined,
      data,
    )
    const el = container.querySelector('div')!
    expect(el.style.display).toBe('none')
    expect(`Hydration style mismatch`).not.toHaveBeenWarned()

    data.value.show = true
    await nextTick()
    expect(el.style.display).toBe('flex')
  })

  test('hidden v-show with a bound array style and dynamic children', async () => {
    const data = ref({
      show: false,
      style: [{ color: 'red' }, { display: 'flex' }],
    })
    const { container } = await testWithVaporApp(
      `<template><section><div v-show="data.show" :style="data.style"><slot /></div></section></template>`,
      undefined,
      data,
    )
    const el = container.querySelector('div')!
    expect(el.style.display).toBe('none')
    expect(`Hydration style mismatch`).not.toHaveBeenWarned()

    data.value.show = true
    await nextTick()
    expect(el.style.display).toBe('flex')
  })

  // the client value wins: shown with the bound style's display
  test('shown v-show on a server-hidden element with a bound style and dynamic children', async () => {
    const data = ref({ show: true, style: { display: 'flex' } })
    const { container } = await testWithVaporApp(
      `<template>
        <section>
          <div v-show="data.show" :style="data.style"><slot /></div>
        </section>
      </template>`,
      undefined,
      data,
      ref({ show: false, style: { display: 'flex' } }),
    )
    expect(`Hydration style mismatch`).toHaveBeenWarnedTimes(2)
    expect(`expected on client: style="display: flex"`).toHaveBeenWarned()
    expect(container.querySelector('div')!.style.display).toBe('flex')
  })

  test('shown v-show on a server-hidden component root with a bound style', async () => {
    const data = ref({ show: true, style: { display: 'flex' } })
    const { container } = await testWithVaporApp(
      `<template>
        <section>
          <components.Child v-show="data.show" />
        </section>
      </template>`,
      {
        Child: `<template>
          <div :style="data.style">x</div>
        </template>`,
      },
      data,
      ref({ show: false, style: { display: 'flex' } }),
    )
    expect(`Hydration style mismatch`).toHaveBeenWarnedTimes(2)
    expect(`expected on client: style="display: flex"`).toHaveBeenWarned()
    expect(container.querySelector('div')!.style.display).toBe('flex')
  })

  test('shown v-show with a bound style of an upper-case priority and dynamic children', async () => {
    const data = ref({
      show: true,
      style: 'display: flex !IMPORTANT; color: red',
    })
    const { container } = await testWithVaporApp(
      `<template>
        <section>
          <div v-show="data.show" :style="data.style"><slot /></div>
        </section>
      </template>`,
      undefined,
      data,
    )
    const el = container.querySelector('div')!
    data.value.show = false
    await nextTick()
    expect(el.style.display).toBe('none')
    data.value.show = true
    await nextTick()
    expect(el.style.display).toBe('flex')
  })

  test('hidden v-show with a bound style of an upper-case priority and dynamic children', async () => {
    const data = ref({
      show: false,
      style: 'display: flex !IMPORTANT; color: red',
    })
    const { container } = await testWithVaporApp(
      `<template>
        <section>
          <div v-show="data.show" :style="data.style"><slot /></div>
        </section>
      </template>`,
      undefined,
      data,
    )
    const el = container.querySelector('div')!
    data.value.show = true
    await nextTick()
    expect(el.style.display).toBe('flex')
  })

  test('shown v-show with a bound style of an upper-case priority', async () => {
    const data = ref({
      show: true,
      style: 'display: flex !IMPORTANT; color: red',
    })
    const { container } = await testWithVaporApp(
      `<template>
        <section>
          <div v-show="data.show" :style="data.style">x</div>
        </section>
      </template>`,
      undefined,
      data,
    )
    const el = container.querySelector('div')!
    data.value.show = false
    await nextTick()
    data.value.show = true
    await nextTick()
    expect(el.style.display).toBe('flex')
  })

  // shown on the server, v-show keeps the display it read off the element
  test('shown v-show with a bound display the browser drops and dynamic children', async () => {
    const data = ref({
      show: true,
      style: { display: ['flex', '-ms-flexbox'] },
    })
    const { container } = await testWithVaporApp(
      `<template>
        <section>
          <div v-show="data.show" :style="data.style"><slot /></div>
        </section>
      </template>`,
      undefined,
      data,
    )
    const el = container.querySelector('div')!
    data.value.show = false
    await nextTick()
    expect(el.style.display).toBe('none')
    data.value.show = true
    await nextTick()
    expect(el.style.display).toBe('')
  })

  test('server-hidden element reports a style mismatch to its component', async () => {
    const appCode = `<components.Panel />`
    const panelCode = `<script vapor>
        const data = _data
        defineOptions({ name: 'Panel' })
      </script>
      <template>
        <div :style="data.style">x</div>
      </template>`
    const serverData = ref({ style: { display: 'none', color: 'red' } })
    const html = await VueServerRenderer.renderToString(
      runtimeDom.createSSRApp(
        compileVaporComponent(
          appCode,
          serverData,
          {
            Panel: compileVaporComponent(
              panelCode,
              serverData,
              undefined,
              true,
            ),
          },
          true,
        ),
      ),
    )
    const container = document.createElement('div')
    document.body.appendChild(container)
    container.innerHTML = html

    const data = ref({ style: { display: 'none', color: 'blue' } })
    const app = createVaporSSRApp(
      compileVaporComponent(appCode, data, {
        Panel: compileVaporComponent(panelCode, data),
      }),
    )
    const warnHandler = vi.fn()
    app.config.warnHandler = warnHandler
    app.mount(container)

    expect(warnHandler).toHaveBeenCalledTimes(1)
    const [msg, , trace] = warnHandler.mock.calls[0]
    expect(msg).toContain('Hydration style mismatch')
    expect(trace).toContain('<Panel>')
  })

  // coverage guard: the interaction that hydrates it is replayed in the same
  // tick and opens it
  test('lazily hydrated element whose bound style the replayed event changes', async () => {
    const data = ref({ open: false })
    const el = await hydrateOnMouseenter(
      `<div @mouseenter="data.open = true" :style="{ display: data.open ? 'block' : 'none' }">menu</div>`,
      data,
    )
    expect(data.value.open).toBe(true)
    expect(el.style.display).toBe('block')
    expect(`Hydration style mismatch`).not.toHaveBeenWarned()
  })

  test('lazily hydrated hidden v-show whose bound style the replayed event changes', async () => {
    const data = ref({ open: false })
    const el = await hydrateOnMouseenter(
      `<div @mouseenter="data.open = true"><div v-show="data.open" :style="{ display: 'flex', color: data.open ? 'red' : 'blue' }"><slot /></div></div>`,
      data,
    )
    const panel = el.firstElementChild as HTMLElement
    expect(data.value.open).toBe(true)
    expect(panel.style.display).toBe('flex')
    expect(panel.style.color).toBe('red')
    expect(`Hydration style mismatch`).not.toHaveBeenWarned()
  })

  test('attr mismatch', async () => {
    await mountWithHydration(
      `<div id="foo"></div>`,
      `<div :id="data"></div>`,
      ref('foo'),
    )

    await mountWithHydration(
      `<div spellcheck></div>`,
      `<div :spellcheck="data"></div>`,
      ref(''),
    )

    await mountWithHydration(
      `<div></div>`,
      `<div :id="data"></div>`,
      ref(undefined),
    )

    // boolean
    await mountWithHydration(
      `<select multiple></div>`,
      `<select :multiple="data"></select>`,
      ref(true),
    )

    await mountWithHydration(
      `<select multiple></div>`,
      `<select :multiple="data"></select>`,
      ref('multiple'),
    )

    expect(`Hydration attribute mismatch`).not.toHaveBeenWarned()
    const { container: missingAttr } = await mountWithHydration(
      `<div></div>`,
      `<div :id="data"></div>`,
      ref('foo'),
    )
    // a static key binding is written during hydration like vdom's
    // dynamicProps, so the client value wins
    expect(missingAttr.innerHTML).toBe('<div id="foo"></div>')
    expect(`Hydration attribute mismatch`).toHaveBeenWarnedTimes(1)

    const { container: changedAttr } = await mountWithHydration(
      `<div id="bar"></div>`,
      `<div :id="data"></div>`,
      ref('foo'),
    )
    expect(changedAttr.innerHTML).toBe('<div id="foo"></div>')
    expect(`Hydration attribute mismatch`).toHaveBeenWarnedTimes(2)
  })

  test('attr special case: textarea value', async () => {
    await mountWithHydration(
      `<textarea>foo</textarea>`,
      `<textarea :value="data"></textarea>`,
      ref('foo'),
    )

    await mountWithHydration(
      `<textarea></textarea>`,
      `<textarea :value="data"></textarea>`,
      ref(''),
    )
    expect(`Hydration attribute mismatch`).not.toHaveBeenWarned()

    await mountWithHydration(
      `<textarea>foo</textarea>`,
      `<textarea :value="data"></textarea>`,
      ref('bar'),
    )
    expect(`Hydration attribute mismatch`).toHaveBeenWarned()
  })

  test('<textarea> with newlines at the beginning', async () => {
    await mountWithHydration(
      `<textarea>\nhello</textarea>`,
      `<textarea :value="data"></textarea>`,
      ref('\nhello'),
    )

    await mountWithHydration(
      `<textarea>\nhello</textarea>`,
      `<textarea v-text="data"></textarea>`,
      ref('\nhello'),
    )

    await mountWithHydration(
      `<textarea>\nhello</textarea>`,
      `<textarea v-bind="data"></textarea>`,
      ref({ textContent: '\nhello' }),
    )
    expect(`Hydration text content mismatch`).not.toHaveBeenWarned()
  })

  test('<pre> with newlines at the beginning', async () => {
    await mountWithHydration(`<pre>\n</pre>`, `<pre>{{data}}</pre>`, ref('\n'))

    await mountWithHydration(
      `<pre>\n</pre>`,
      `<pre v-text="data"></pre>`,
      ref('\n'),
    )

    await mountWithHydration(
      `<pre>\n</pre>`,
      `<pre v-bind="data"></pre>`,
      ref({ textContent: '\n' }),
    )
    expect(`Hydration text content mismatch`).not.toHaveBeenWarned()
  })

  test('boolean attr handling', async () => {
    await mountWithHydration(
      `<input />`,
      `<input :readonly="data" />`,
      ref(false),
    )

    await mountWithHydration(
      `<input readonly />`,
      `<input :readonly="data" />`,
      ref(true),
    )

    await mountWithHydration(
      `<input readonly="readonly" />`,
      `<input :readonly="data" />`,
      ref(true),
    )
    expect(`Hydration attribute mismatch`).not.toHaveBeenWarned()
  })

  test('client value is null or undefined', async () => {
    await mountWithHydration(
      `<div></div>`,
      `<div :draggable="data"></div>`,
      ref(undefined),
    )
    expect(`Hydration attribute mismatch`).not.toHaveBeenWarned()
    await mountWithHydration(`<input />`, `<input :type="data" />`, ref(null))
    expect(`Hydration attribute mismatch`).not.toHaveBeenWarned()
  })

  test('value binding is null or undefined', async () => {
    const { container: option } = await mountWithHydration(
      `<select><option>hello</option></select>`,
      `<select><option :value="data">hello</option></select>`,
      ref(null),
    )
    expect(option.innerHTML).toBe(`<select><option>hello</option></select>`)

    const { container: input } = await mountWithHydration(
      `<input />`,
      `<input :value="data" />`,
      ref(undefined),
    )
    expect(input.innerHTML).toBe(`<input>`)

    const { container: textarea } = await mountWithHydration(
      `<textarea></textarea>`,
      `<textarea :value="data"></textarea>`,
      ref(null),
    )
    expect(textarea.innerHTML).toBe(`<textarea></textarea>`)
    expect(`Hydration attribute mismatch`).not.toHaveBeenWarned()
  })

  test('should not warn against object values', async () => {
    await mountWithHydration(`<input />`, `<input :from="data" />`, ref({}))
    expect(`Hydration attribute mismatch`).not.toHaveBeenWarned()
  })

  test('should not warn on falsy bindings of non-property keys', async () => {
    await mountWithHydration(
      `<button></button>`,
      `<button :href="data"></button>`,
      ref(undefined),
    )
    expect(`Hydration attribute mismatch`).not.toHaveBeenWarned()
  })

  test('should not warn on non-renderable option values', async () => {
    await mountWithHydration(
      `<select><option>hello</option></select>`,
      `<select><option :value="data">hello</option></select>`,
      ref(['foo']),
    )
    expect(`Hydration attribute mismatch`).not.toHaveBeenWarned()
  })

  test('should not warn css v-bind', async () => {
    const container = document.createElement('div')
    container.innerHTML = `<div style="--foo:red;color:var(--foo);" />`
    const app = createVaporSSRApp({
      setup() {
        useVaporCssVars(() => ({ foo: 'red' }))
        const n0 = template('<div></div>', 1)() as any
        renderEffect(() => setStyle(n0, { color: 'var(--foo)' }))
        return n0
      },
    })
    app.mount(container)
    expect(`Hydration style mismatch`).not.toHaveBeenWarned()
  })

  test('css vars should only be added to expected on component root dom', () => {
    const container = document.createElement('div')
    container.innerHTML = `<div style="--foo:red;"><div style="color:var(--foo);" /></div>`
    const app = createVaporSSRApp({
      setup() {
        useVaporCssVars(() => ({ foo: 'red' }))
        const n0 = template('<div><div></div></div>', 1)() as any
        const n1 = child(n0) as any
        renderEffect(() => setStyle(n1, { color: 'var(--foo)' }))
        return n0
      },
    })
    app.mount(container)
    expect(`Hydration style mismatch`).not.toHaveBeenWarned()
  })

  test('css vars support fallthrough', () => {
    const container = document.createElement('div')
    container.innerHTML = `<div style="padding: 4px;--foo:red;"></div>`
    const app = createVaporSSRApp({
      setup() {
        useVaporCssVars(() => ({ foo: 'red' }))
        return createComponent(Child)
      },
    })
    const Child = defineVaporComponent({
      setup() {
        const n0 = template('<div></div>', 1)() as any
        renderEffect(() => setStyle(n0, { padding: '4px' }))
        return n0
      },
    })
    app.mount(container)
    expect(`Hydration style mismatch`).not.toHaveBeenWarned()
  })

  test('css vars fallthrough mismatch when variable is missing', () => {
    const container = document.createElement('div')
    container.innerHTML = `<div style="padding: 4px;"></div>`
    const app = createVaporSSRApp({
      setup() {
        useVaporCssVars(() => ({ foo: 'red' }))
        return createComponent(Child)
      },
    })
    const Child = defineVaporComponent({
      setup() {
        const n0 = template('<div></div>', 1)() as any
        renderEffect(() => setStyle(n0, { padding: '4px' }))
        return n0
      },
    })
    app.mount(container)
    expect(`Hydration style mismatch`).toHaveBeenWarned()
  })

  // vapor directive does not have a created hook
  test('should not warn for directives that mutate DOM in created', () => {
    // const container = document.createElement('div')
    // container.innerHTML = `<div class="test red"></div>`
    // const vColor: ObjectDirective = {
    //   created(el, binding) {
    //     el.classList.add(binding.value)
    //   },
    // }
    // const app = createSSRApp({
    //   setup() {
    //     return () =>
    //       withDirectives(h('div', { class: 'test' }), [[vColor, 'red']])
    //   },
    // })
    // app.mount(container)
    // expect(`Hydration style mismatch`).not.toHaveBeenWarned()
  })

  test('escape css var name', () => {
    const container = document.createElement('div')
    container.innerHTML = `<div style="padding: 4px;--foo\\.bar:red;"></div>`
    const app = createVaporSSRApp({
      setup() {
        useVaporCssVars(() => ({ 'foo.bar': 'red' }))
        return createComponent(Child)
      },
    })
    const Child = defineVaporComponent({
      setup() {
        const n0 = template('<div></div>', 1)() as any
        renderEffect(() => setStyle(n0, { padding: '4px' }))
        return n0
      },
    })
    app.mount(container)
    expect(`Hydration style mismatch`).not.toHaveBeenWarned()
  })

  test('css vars deferred style mismatch is reported to its component', async () => {
    const appCode = `<components.Panel />`
    const panelCode = `<script vapor>
        const data = _data
        defineOptions({ name: 'Panel' })
      </script>
      <template>
        <div :style="data.style">x</div>
      </template>
      <style>div { background: v-bind('data.bg') }</style>`
    const serverData = ref({ bg: 'red', style: { color: 'red' } })
    const html = await VueServerRenderer.renderToString(
      runtimeDom.createSSRApp(
        compileVaporComponent(
          appCode,
          serverData,
          {
            Panel: compileVaporComponent(
              panelCode,
              serverData,
              undefined,
              true,
            ),
          },
          true,
        ),
      ),
    )
    const container = document.createElement('div')
    document.body.appendChild(container)
    container.innerHTML = html

    const data = ref({ bg: 'red', style: { color: 'blue' } })
    const app = createVaporSSRApp(
      compileVaporComponent(appCode, data, {
        Panel: compileVaporComponent(panelCode, data),
      }),
    )
    const warnHandler = vi.fn()
    app.config.warnHandler = warnHandler
    app.mount(container)
    await nextTick()

    expect(warnHandler).toHaveBeenCalledTimes(1)
    const [msg, , trace] = warnHandler.mock.calls[0]
    expect(msg).toContain('Hydration style mismatch')
    expect(trace).toContain('<Panel>')
  })

  describe('static template', () => {
    beforeEach(() => {
      setIsHydratingEnabled(true)
    })

    afterEach(() => {
      setIsHydratingEnabled(false)
    })

    test('static element', async () => {
      const container = document.createElement('div')
      container.innerHTML = `<div><span>foo</span></div><span>after</span>`
      const msg = ref('after')

      hydrateNode(container.firstChild!, () => {
        const n0 = template('<div><span>foo', 2)() as HTMLElement
        const n1 = template('<span> </span>')() as HTMLElement
        const x1 = child(n1) as Text

        expect(n0).toBe(container.firstChild)
        expect(n1).toBe(container.lastChild)
        renderEffect(() => setText(x1, msg.value))
      })

      expect(container.innerHTML).toBe(
        `<div><span>foo</span></div><span>after</span>`,
      )
      msg.value = 'updated'
      await nextTick()
      expect(container.innerHTML).toBe(
        `<div><span>foo</span></div><span>updated</span>`,
      )
    })

    test('static text', async () => {
      const container = document.createElement('div')
      container.innerHTML = `hello<span>after</span>`
      const msg = ref('after')

      hydrateNode(container.firstChild!, () => {
        const n0 = template('hello', 2)() as Text
        const n1 = template('<span> </span>')() as HTMLElement
        const x1 = child(n1) as Text

        expect(n0).toBe(container.firstChild)
        expect(n0.data).toBe('hello')
        expect(n1).toBe(container.lastChild)
        renderEffect(() => setText(x1, msg.value))
      })

      expect(container.innerHTML).toBe(`hello<span>after</span>`)
      msg.value = 'updated'
      await nextTick()
      expect(container.innerHTML).toBe(`hello<span>updated</span>`)
    })

    test('static comment', async () => {
      const container = document.createElement('div')
      container.innerHTML = `<!--foo--><span>after</span>`
      const msg = ref('after')

      hydrateNode(container.firstChild!, () => {
        const n0 = template('<!--foo-->', 2)() as Comment
        const n1 = template('<span> </span>')() as HTMLElement
        const x1 = child(n1) as Text

        expect(n0).toBe(container.firstChild)
        expect(n0.data).toBe('foo')
        expect(n1).toBe(container.lastChild)
        renderEffect(() => setText(x1, msg.value))
      })

      expect(container.innerHTML).toBe(`<!--foo--><span>after</span>`)
      msg.value = 'updated'
      await nextTick()
      expect(container.innerHTML).toBe(`<!--foo--><span>updated</span>`)
    })

    test('repeated adoptions do not clone; CSR clones come from the html', async () => {
      const container = document.createElement('div')
      container.innerHTML = `<span>s</span><span>s</span><span>after</span>`
      // factory created outside so it can be invoked again after hydration
      const t0 = template('<span>s</span>', 2)
      const msg = ref('after')

      const cloneSpy = vi.spyOn(Node.prototype, 'cloneNode')
      hydrateNode(container.firstChild!, () => {
        const n0 = t0() as HTMLElement
        // second adoption of the same factory, as in a static template
        // repeated by v-for
        const n1 = t0() as HTMLElement
        const n2 = template('<span> </span>')() as HTMLElement
        const x2 = child(n2) as Text

        expect(n0).toBe(container.childNodes[0])
        expect(n1).toBe(container.childNodes[1])
        renderEffect(() => setText(x2, msg.value))
      })
      // the hydrated nodes carry instance state and are not the prototype
      expect(cloneSpy).toHaveBeenCalledTimes(0)
      cloneSpy.mockRestore()

      // post-hydration CSR mount is parsed from the html and is detached
      const csr = t0() as HTMLElement
      expect(csr.outerHTML).toBe('<span>s</span>')
      expect(csr).not.toBe(container.childNodes[0])
      expect(csr.parentNode).toBe(null)

      msg.value = 'updated'
      await nextTick()
      expect(container.innerHTML).toBe(
        `<span>s</span><span>s</span><span>updated</span>`,
      )
    })

    // each template() call here models a separately owned block: a mismatch
    // turns the rest of that block into a client render, the next block
    // adopts again
    test('recreates a static element on tag mismatch', () => {
      const container = document.createElement('div')
      container.innerHTML = `<span>foo</span><span>after</span>`

      hydrateNode(container.firstChild!, () => {
        const n0 = hydrateBlock(() => template('<div>foo', 2)()) as HTMLElement
        const n1 = hydrateBlock(() =>
          template('<span>after', 2)(),
        ) as HTMLElement

        expect(n0).toBe(container.firstChild)
        expect(n1).toBe(container.lastChild)
      })

      expect(container.innerHTML).toBe(`<div>foo</div><span>after</span>`)
      expect(`Hydration node mismatch`).toHaveBeenWarned()
    })

    test('recreates a static first node on type mismatch', () => {
      const cases = [
        {
          server: `foo<span>after</span>`,
          client: '<div>foo',
          expected: `<div>foo</div><span>after</span>`,
        },
        {
          server: `<!--foo--><span>after</span>`,
          client: '<div>foo',
          expected: `<div>foo</div><span>after</span>`,
        },
        {
          server: `<div>foo</div><span>after</span>`,
          client: 'foo',
          expected: `foo<span>after</span>`,
        },
      ]

      for (const { server, client, expected } of cases) {
        const container = document.createElement('div')
        container.innerHTML = server

        hydrateNode(container.firstChild!, () => {
          hydrateBlock(() => template(client, 2)())
          hydrateBlock(() => template('<span>after', 2)())
        })

        expect(container.innerHTML).toBe(expected)
      }

      expect(`Hydration node mismatch`).toHaveBeenWarnedTimes(3)
    })

    test('does not warn static first-node mismatch when parent allows children mismatch', () => {
      const container = document.createElement('div')
      container.innerHTML = `<div data-allow-mismatch="children"><span>foo</span><span>after</span></div>`
      const parent = container.firstChild as HTMLElement

      hydrateNode(parent.firstChild!, () => {
        const n0 = hydrateBlock(() => template('<div>foo', 2)()) as HTMLElement
        const n1 = hydrateBlock(() =>
          template('<span>after', 2)(),
        ) as HTMLElement

        expect(n0).toBe(parent.firstChild)
        expect(n1).toBe(parent.lastChild)
      })

      expect(`Hydration node mismatch`).not.toHaveBeenWarned()
    })

    test('multi-root static nodes', async () => {
      const data = ref('after')
      const { container } = await testHydration(
        `<script setup>const data = _data; const components = _components</script>
        <template><components.Child /><span>{{ data }}</span></template>`,
        { Child: `<template><div>one</div><p>two</p></template>` },
        data,
      )
      expect(container.innerHTML).toBe(
        `<!--[$--><!--[$--><div>one</div><p>two</p><!--]--><span>after</span><!--]-->`,
      )
      expect('Hydration').not.toHaveBeenWarned()
      data.value = 'updated'
      await nextTick()
      expect(container.innerHTML).toBe(
        `<!--[$--><!--[$--><div>one</div><p>two</p><!--]--><span>updated</span><!--]-->`,
      )
    })

    test('stripped static template', async () => {
      const container = document.createElement('div')
      container.innerHTML = `<div>claimed</div><span>after</span>`
      const msg = ref('after')

      hydrateNode(container.firstChild!, () => {
        const n0 = template('', 2)() as HTMLElement
        const n1 = template('<span> </span>')() as HTMLElement
        const x1 = child(n1) as Text

        expect(n0).toBe(container.firstChild)
        expect(n1).toBe(container.lastChild)
        renderEffect(() => setText(x1, msg.value))
      })

      expect(container.innerHTML).toBe(`<div>claimed</div><span>after</span>`)
      msg.value = 'updated'
      await nextTick()
      expect(container.innerHTML).toBe(`<div>claimed</div><span>updated</span>`)
    })

    test('stripped static template can be cloned after hydration', () => {
      const container = document.createElement('div')
      container.innerHTML = `<div>claimed</div>`
      const t1 = template('', 3)
      let hydrated: HTMLElement

      hydrateNode(container.firstChild!, () => {
        hydrated = t1() as HTMLElement
        expect(hydrated).toBe(container.firstChild)
        expect((hydrated as any).$root).toBeTruthy()
      })

      hydrated!.textContent = 'mutated'

      const cloned = t1() as HTMLElement
      expect(cloned).not.toBe(hydrated!)
      expect((cloned as any).$root).toBeTruthy()
      expect(cloned.outerHTML).toBe(`<div>claimed</div>`)
    })
  })

  test('nested insertion hydration preserves outer sibling cursor', async () => {
    const { container, data } = await testWithVaporApp(
      `
      <template>
        <section><div><components.Child /></div><span>static</span></section>
        <section>{{ data }}</section>
      </template>
      `,
      {
        Child: '<template><a>child</a></template>',
      },
    )

    expect(container.innerHTML).toBe(
      `<!--[$--><section><div><a>child</a></div><span>static</span></section><section>foo</section><!--]-->`,
    )

    data.value = 'bar'
    await nextTick()
    expect(container.innerHTML).toBe(
      `<!--[$--><section><div><a>child</a></div><span>static</span></section><section>bar</section><!--]-->`,
    )
  })

  test('nested v-if hydration preserves outer sibling cursor', async () => {
    const { container, data } = await testWithVaporApp(`
      <template>
        <section><div><span v-if="true">child</span></div><span>static</span></section>
        <section>{{ data }}</section>
      </template>
    `)

    expect(container.innerHTML).toBe(
      `<!--[$--><section><div><span>child</span></div><span>static</span></section><section>foo</section><!--]-->`,
    )

    data.value = 'bar'
    await nextTick()
    expect(container.innerHTML).toBe(
      `<!--[$--><section><div><span>child</span></div><span>static</span></section><section>bar</section><!--]-->`,
    )
  })

  test('nested v-if hydration preserves same-root dynamic sibling and outer cursor', async () => {
    const { container, data } = await testWithVaporApp(`
      <template>
        <section><div><span v-if="true">child</span></div><span>{{ data }}</span></section>
        <section>{{ data }}</section>
      </template>
    `)

    expect(container.innerHTML).toBe(
      `<!--[$--><section><div><span>child</span></div><span>foo</span></section><section>foo</section><!--]-->`,
    )

    data.value = 'bar'
    await nextTick()
    expect(container.innerHTML).toBe(
      `<!--[$--><section><div><span>child</span></div><span>bar</span></section><section>bar</section><!--]-->`,
    )
  })

  test('nthChild hydration uses logical index after inserted sibling', async () => {
    const { container, data } = await testWithVaporApp(
      `
      <template>
        <div>
          <components.Child />
          <span>static</span>
          <p>static</p>
          <section>{{ data }}</section>
        </div>
      </template>
    `,
      {
        Child: '<template><a>child</a></template>',
      },
    )

    expect(container.innerHTML).toBe(
      `<div><a>child</a><span>static</span><p>static</p><section>foo</section></div>`,
    )

    data.value = 'bar'
    await nextTick()
    expect(container.innerHTML).toBe(
      `<div><a>child</a><span>static</span><p>static</p><section>bar</section></div>`,
    )
  })

  test('single-root nested v-if hydration keeps static siblings', async () => {
    const { container, data } = await testWithVaporApp(`
      <template>
        <main>
          <section><div><span v-if="true">child</span></div><span>static</span></section>
          <section>{{ data }}</section>
        </main>
      </template>
    `)

    expect(container.innerHTML).toBe(
      `<main><section><div><span>child</span></div><span>static</span></section><section>foo</section></main>`,
    )

    data.value = 'bar'
    await nextTick()
    expect(container.innerHTML).toBe(
      `<main><section><div><span>child</span></div><span>static</span></section><section>bar</section></main>`,
    )
  })

  test('nested v-for hydration preserves outer sibling cursor', async () => {
    const { container, data } = await testWithVaporApp(`
      <template>
        <section><div><span v-for="item in ['child']">{{ item }}</span></div><span>static</span></section>
        <section>{{ data }}</section>
      </template>
    `)

    expect(container.innerHTML).toBe(
      `<!--[$--><section><div><!--[--><span>child</span><!--]--></div><span>static</span></section><section>foo</section><!--]-->`,
    )

    data.value = 'bar'
    await nextTick()
    expect(container.innerHTML).toBe(
      `<!--[$--><section><div><!--[--><span>child</span><!--]--></div><span>static</span></section><section>bar</section><!--]-->`,
    )
  })

  test('nested slot hydration preserves outer sibling cursor', async () => {
    const { container, data } = await testWithVaporApp(
      `
      <template>
        <components.Wrapper><a>child</a></components.Wrapper>
      </template>
      `,
      {
        Wrapper: `
          <template>
            <section><div><slot /></div><span>static</span></section>
            <section>{{ data }}</section>
          </template>
        `,
      },
    )

    expect(container.innerHTML).toBe(
      `<!--[$--><section><div><!--[--><a>child</a><!--]--></div><span>static</span></section><section>foo</section><!--]-->`,
    )

    data.value = 'bar'
    await nextTick()
    expect(container.innerHTML).toBe(
      `<!--[$--><section><div><!--[--><a>child</a><!--]--></div><span>static</span></section><section>bar</section><!--]-->`,
    )
  })

  test('static input value set after a dynamic max', async () => {
    const { container } = await mountWithHydration(
      `<input type="range" max="1000" value="500">`,
      `<input type="range" :max="data" value="500">`,
      ref(1000),
    )
    expect(container.querySelector('input')!.value).toBe('500')

    await mountWithHydration(
      `<input type="range" max="1000" value="400">`,
      `<input type="range" :max="data" value="500">`,
      ref(1000),
    )
    expect(`Hydration attribute mismatch`).toHaveBeenWarnedTimes(1)
  })
})

describe('data-allow-mismatch', () => {
  test('element text content', async () => {
    const data = ref({ textContent: 'bar' })
    const { container } = await mountWithHydration(
      `<div data-allow-mismatch="text">foo</div>`,
      `<div v-bind="data"></div>`,
      data,
    )
    // a key that only comes from a spread is not written, like vdom
    expect(container.innerHTML).toBe(
      '<div data-allow-mismatch="text">foo</div>',
    )
    expect(`Hydration text content mismatch`).not.toHaveBeenWarned()
  })
  // test('not enough children', () => {
  //   const { container } = mountWithHydration(
  //     `<div data-allow-mismatch="children"></div>`,
  //     () => h('div', [h('span', 'foo'), h('span', 'bar')]),
  //   )
  //   expect(container.innerHTML).toBe(
  //     '<div data-allow-mismatch="children"><span>foo</span><span>bar</span></div>',
  //   )
  //   expect(`Hydration children mismatch`).not.toHaveBeenWarned()
  // })
  // test('too many children', () => {
  //   const { container } = mountWithHydration(
  //     `<div data-allow-mismatch="children"><span>foo</span><span>bar</span></div>`,
  //     () => h('div', [h('span', 'foo')]),
  //   )
  //   expect(container.innerHTML).toBe(
  //     '<div data-allow-mismatch="children"><span>foo</span></div>',
  //   )
  //   expect(`Hydration children mismatch`).not.toHaveBeenWarned()
  // })
  test('complete mismatch', async () => {
    const { container } = await mountWithHydration(
      `<div data-allow-mismatch="children"><div>foo</div></div>`,
      `<div><component :is="data">foo</component></div>`,
      ref('span'),
    )
    expect(container.innerHTML).toBe(
      '<div data-allow-mismatch="children"><span>foo</span></div>',
    )
    expect(`Hydration node mismatch`).not.toHaveBeenWarned()
  })
  test('fragment mismatch removal', async () => {
    const data = ref({ items: [] as string[] })
    const { container } = await mountWithHydration(
      `<div data-allow-mismatch="children"><!--[--><div>foo</div><div>bar</div><!--]--><div>baz</div></div>`,
      `<div data-allow-mismatch="children">
        <div v-for="item in data.items" :key="item">foo</div>
        <div>baz</div>
      </div>`,
      data,
    )
    expect(container.innerHTML).toBe(
      '<div data-allow-mismatch="children"><!--[--><!--]--><div>baz</div></div>',
    )
    expect(`Hydration children mismatch`).not.toHaveBeenWarned()
  })
  test('fragment not enough children', async () => {
    const data = ref({ items: ['a', 'b'] })
    const { container } = await mountWithHydration(
      `<div data-allow-mismatch="children"><!--[--><div>foo</div><!--]--><div>baz</div></div>`,
      `<div data-allow-mismatch="children">
        <div v-for="item in data.items" :key="item">foo</div>
        <div>baz</div>
      </div>`,
      data,
    )
    expect(container.innerHTML).toBe(
      '<div data-allow-mismatch="children"><!--[--><div>foo</div><div>foo</div><!--]--><div>baz</div></div>',
    )
    expect(`Hydration node mismatch`).not.toHaveBeenWarned()
  })
  test('fragment too many children', async () => {
    const data = ref({ items: ['a'] })
    const { container } = await mountWithHydration(
      `<div data-allow-mismatch="children"><!--[--><div>foo</div><div>foo</div><!--]--><div>baz</div></div>`,
      `<div data-allow-mismatch="children">
        <div v-for="item in data.items" :key="item">foo</div>
        <div>baz</div>
      </div>`,
      data,
    )
    expect(container.innerHTML).toBe(
      '<div data-allow-mismatch="children"><!--[--><div>foo</div><!--]--><div>baz</div></div>',
    )
    expect(`Hydration children mismatch`).not.toHaveBeenWarned()
  })
  // test('comment mismatch (element)', () => {
  //   const { container } = mountWithHydration(
  //     `<div data-allow-mismatch="children"><span></span></div>`,
  //     () => h('div', [createCommentVNode('hi')]),
  //   )
  //   expect(container.innerHTML).toBe(
  //     '<div data-allow-mismatch="children"><!--hi--></div>',
  //   )
  //   expect(`Hydration node mismatch`).not.toHaveBeenWarned()
  // })
  // test('comment mismatch (text)', () => {
  //   const { container } = mountWithHydration(
  //     `<div data-allow-mismatch="children">foobar</div>`,
  //     () => h('div', [createCommentVNode('hi')]),
  //   )
  //   expect(container.innerHTML).toBe(
  //     '<div data-allow-mismatch="children"><!--hi--></div>',
  //   )
  //   expect(`Hydration node mismatch`).not.toHaveBeenWarned()
  // })
  test('class mismatch', async () => {
    const data = ref('foo')
    const { container } = await mountWithHydration(
      `<section><div class="bar" data-allow-mismatch="class"></div></section>`,
      `<section><div :class="data"></div></section>`,
      data,
    )
    expect(container.innerHTML).toBe(
      '<section><div class="bar" data-allow-mismatch="class"></div></section>',
    )

    data.value = 'baz'
    await nextTick()
    expect(container.innerHTML).toBe(
      '<section><div class="baz" data-allow-mismatch="class"></div></section>',
    )
    expect(`Hydration class mismatch`).not.toHaveBeenWarned()
  })

  test('style mismatch', async () => {
    const data = ref({ color: 'green' })
    const { container } = await mountWithHydration(
      `<section><div style="color:red;" data-allow-mismatch="style"></div></section>`,
      `<section><div :style="data"></div></section>`,
      data,
    )
    expect(container.innerHTML).toBe(
      '<section><div style="color:red;" data-allow-mismatch="style"></div></section>',
    )

    data.value = { color: 'blue' }
    await nextTick()
    expect(container.innerHTML).toBe(
      '<section><div style="color: blue;" data-allow-mismatch="style"></div></section>',
    )
    expect(`Hydration style mismatch`).not.toHaveBeenWarned()
  })

  test('style mismatch w/ v-show', async () => {
    // the client value wins right away; only the report is silenced
    const data = ref(false)
    const { container } = await mountWithHydration(
      `<section><div style="color:red;" data-allow-mismatch="style"></div></section>`,
      `<section><div v-show="data" style="color: red;"></div></section>`,
      data,
    )
    expect(container.innerHTML).toBe(
      '<section><div style="color: red; display: none;" data-allow-mismatch="style"></div></section>',
    )

    data.value = true
    await nextTick()
    expect(container.innerHTML).toBe(
      '<section><div style="color: red;" data-allow-mismatch="style"></div></section>',
    )

    data.value = false
    await nextTick()
    expect(container.innerHTML).toBe(
      '<section><div style="color: red; display: none;" data-allow-mismatch="style"></div></section>',
    )
    expect(`Hydration style mismatch`).not.toHaveBeenWarned()
  })

  test('style mismatch w/ v-show shown on the client', async () => {
    const { container } = await mountWithHydration(
      `<section><div style="color:red;display:none" data-allow-mismatch="style"></div></section>`,
      `<section><div v-show="data" style="color: red;"></div></section>`,
      ref(true),
    )
    expect(container.innerHTML).toBe(
      '<section><div style="color: red;" data-allow-mismatch="style"></div></section>',
    )
    expect(`Hydration style mismatch`).not.toHaveBeenWarned()
  })

  test('attr mismatch', async () => {
    const missing = ref('foo')
    const { container: missingContainer } = await mountWithHydration(
      `<section><div data-allow-mismatch="attribute"></div></section>`,
      `<section><div :id="data"></div></section>`,
      missing,
    )
    expect(missingContainer.innerHTML).toBe(
      '<section><div data-allow-mismatch="attribute" id="foo"></div></section>',
    )

    missing.value = 'baz'
    await nextTick()
    expect(missingContainer.innerHTML).toBe(
      '<section><div data-allow-mismatch="attribute" id="baz"></div></section>',
    )

    const mismatched = ref('foo')
    const { container: mismatchedContainer } = await mountWithHydration(
      `<section><div id="bar" data-allow-mismatch="attribute"></div></section>`,
      `<section><div :id="data"></div></section>`,
      mismatched,
    )
    expect(mismatchedContainer.innerHTML).toBe(
      '<section><div id="foo" data-allow-mismatch="attribute"></div></section>',
    )

    mismatched.value = 'baz'
    await nextTick()
    expect(mismatchedContainer.innerHTML).toBe(
      '<section><div id="baz" data-allow-mismatch="attribute"></div></section>',
    )

    expect(`Hydration attribute mismatch`).not.toHaveBeenWarned()
  })

  test.each([true, false])(
    'slot content removes the server node (allow mismatch: %s)',
    async allowMismatch => {
      const attr = allowMismatch ? ' data-allow-mismatch=""' : ''
      const { container } = await testWithVaporApp(
        `<template><components.Forward /></template>`,
        {
          Outlet: `<template><slot><i>fallback</i></slot></template>`,
          Plain: `<template><b>plain</b></template>`,
          Forward: `<template>
            <div${attr}>
              <component :is="data.client ? components.Outlet : components.Plain">
                <template #default><span v-if="data.show">x</span></template>
              </component>
            </div>
          </template>`,
        },
        { client: true, show: false },
        { client: false, show: false },
      )

      expect(container.innerHTML).toBe(
        `<div${attr}><!--if--><i>fallback</i><!--slot--></div>`,
      )
      if (allowMismatch) {
        expect(`Hydration node mismatch`).not.toHaveBeenWarned()
      } else {
        expect(`Hydration children mismatch`).toHaveBeenWarned()
        expect(`Hydration node mismatch`).toHaveBeenWarned()
      }
    },
  )
})

// An empty client branch replacing server content never takes the close
// marker of the range around it as its anchor: that marker stays with the
// list, row or slot that owns it, and the branch gets a runtime anchor
// in front of it.
describe('range close ownership', () => {
  const state = (show: boolean) =>
    ref({
      show,
      groups: [
        { id: 'A', items: [1, 2] },
        { id: 'B', items: [1, 2] },
      ],
      items: [1, 2],
    })

  test('single-root v-if as a whole v-for row', async () => {
    const data = state(false)
    const { container } = await testHydration(
      `<template>
        <div>
          <template v-for="g in data.groups" :key="g.id">
            <i>{{ g.id }}</i>
            <template v-for="item in g.items" :key="item">
              <span v-if="data.show">{{ g.id }}:{{ item }}</span>
            </template>
          </template>
        </div>
      </template>`,
      {},
      data,
      { serverData: state(true) },
    )
    const group = (id: string) =>
      `<!--[--><i>${id}</i><!--[--><!--[--><!--if--><!--]--><!--[--><!--if--><!--]--><!--]--><!--]-->`
    expect(container.innerHTML).toBe(
      `<div><!--[-->${group('A')}${group('B')}<!--]--></div>`,
    )
    expect(`Hydration children mismatch`).toHaveBeenWarned()

    data.value.show = true
    data.value.groups[0].items.push(3)
    await nextTick()
    expect(container.innerHTML).toBe(
      `<div><!--[--><!--[--><i>A</i><!--[-->` +
        `<!--[--><span>A:1</span><!--if--><!--]-->` +
        `<!--[--><span>A:2</span><!--if--><!--]-->` +
        `<span>A:3</span>` +
        `<!--]--><!--]-->` +
        `<!--[--><i>B</i><!--[-->` +
        `<!--[--><span>B:1</span><!--if--><!--]-->` +
        `<!--[--><span>B:2</span><!--if--><!--]-->` +
        `<!--]--><!--]--><!--]--></div>`,
    )

    data.value.groups[0].items.splice(0, 2)
    await nextTick()
    expect(container.querySelector('div')!.textContent).toBe('AA:3BB:1B:2')
  })

  test('single-root v-if closing a wrapped v-for row', async () => {
    const data = state(false)
    const { container } = await testHydration(
      `<template>
        <div>
          <template v-for="g in data.groups" :key="g.id">
            <template v-for="item in g.items" :key="item">
              <i>{{ g.id }}:{{ item }}</i>
              <span v-if="data.show">x</span>
            </template>
            <b>tail</b>
          </template>
        </div>
      </template>`,
      {},
      data,
      { serverData: state(true) },
    )
    const group = (id: string) =>
      `<!--[--><!--[-->` +
      `<!--[--><i>${id}:1</i><!--if--><!--]-->` +
      `<!--[--><i>${id}:2</i><!--if--><!--]-->` +
      `<!--]--><b>tail</b><!--]-->`
    expect(container.innerHTML).toBe(
      `<div><!--[-->${group('A')}${group('B')}<!--]--></div>`,
    )
    expect(`Hydration children mismatch`).toHaveBeenWarned()

    data.value.show = true
    data.value.groups[0].items.push(3)
    await nextTick()
    expect(container.innerHTML).toBe(
      `<div><!--[--><!--[--><!--[-->` +
        `<!--[--><i>A:1</i><span>x</span><!--if--><!--]-->` +
        `<!--[--><i>A:2</i><span>x</span><!--if--><!--]-->` +
        `<i>A:3</i><span>x</span>` +
        `<!--]--><b>tail</b><!--]-->` +
        `<!--[--><!--[-->` +
        `<!--[--><i>B:1</i><span>x</span><!--if--><!--]-->` +
        `<!--[--><i>B:2</i><span>x</span><!--if--><!--]-->` +
        `<!--]--><b>tail</b><!--]--><!--]--></div>`,
    )

    data.value.groups[0].items.splice(0, 2)
    await nextTick()
    expect(container.querySelector('div')!.textContent).toBe(
      'A:3xtailB:1xB:2xtail',
    )
  })

  test('single-root v-if as the whole slot content', async () => {
    const data = state(false)
    const { container } = await testHydration(
      `<template>
        <div>
          <components.Child v-for="item in data.items" :key="item">
            <li v-if="data.show">{{ item }}</li>
          </components.Child>
        </div>
      </template>`,
      { Child: `<template><ul><slot /></ul></template>` },
      data,
      { serverData: state(true) },
    )
    expect(container.innerHTML).toBe(
      `<div><!--[-->` +
        `<ul><!--[--><!--if--><!--]--></ul>` +
        `<ul><!--[--><!--if--><!--]--></ul>` +
        `<!--]--></div>`,
    )
    expect(`Hydration children mismatch`).toHaveBeenWarned()

    data.value.show = true
    data.value.items.push(3)
    await nextTick()
    expect(container.innerHTML).toBe(
      `<div><!--[-->` +
        `<ul><!--[--><li>1</li><!--if--><!--]--></ul>` +
        `<ul><!--[--><li>2</li><!--if--><!--]--></ul>` +
        `<ul><li>3</li></ul>` +
        `<!--]--></div>`,
    )

    data.value.items.splice(0, 2)
    await nextTick()
    expect(container.querySelector('div')!.textContent).toBe('3')
  })
})

// A wrapped v-for row whose content does not end on the row's own close
// marker drops the extra server node, as a children mismatch, and still
// resumes after that marker.
describe('v-for row close', () => {
  test('row with an extra server node drops it and resumes after its close', async () => {
    const data = ref({ items: ['a', 'b'] })
    const row = (item: string, extra = '') =>
      `<!--[--><li>${item}</li><i>-</i>${extra}<!--]-->`
    const { container } = await mountWithHydration(
      `<ul><!--[-->${row('a', '<b>extra</b>')}${row('b')}<!--]--></ul>`,
      `<ul>
        <template v-for="item in data.items" :key="item">
          <li>{{ item }}</li>
          <i>-</i>
        </template>
      </ul>`,
      data,
    )
    expect(container.innerHTML).toBe(
      `<ul><!--[-->${row('a')}${row('b')}<!--]--></ul>`,
    )
    expect('Hydration children mismatch').toHaveBeenWarned()

    data.value.items.push('c')
    await nextTick()
    expect(container.innerHTML).toBe(
      `<ul><!--[-->${row('a')}${row('b')}<li>c</li><i>-</i><!--]--></ul>`,
    )
  })
})

// After a root mismatch the rest of the owning block renders on the client,
// as vdom's patch(null) does; hydration resumes behind the recreated root.
// The nested-components, empty-branch and fallthrough cells already pass on
// the previous recovery model and guard it against regressions.
describe('mismatch recovery renders the rest of the block on the client', () => {
  const Child = `<template><b>child</b></template>`

  test('branch root with a nested v-for', async () => {
    const data = ref({ a: false, list: [1, 2] })
    const { container } = await testHydration(
      `<template>
        <div v-if="data.a">A</div>
        <ul v-else><li v-for="i in data.list" :key="i">{{ i }}</li></ul>
      </template>`,
      undefined,
      data,
      { serverData: ref({ a: true, list: [1, 2] }) },
    )
    expect(container.querySelector('div')).toBeNull()
    expect(container.querySelector('ul')!.textContent).toBe('12')
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)

    data.value.list.push(3)
    await nextTick()
    expect(container.querySelector('ul')!.textContent).toBe('123')
  })

  test('branch root with nested components', async () => {
    const { container } = await testHydration(
      `<template>
        <div v-if="data">A</div>
        <section v-else><components.Child/><components.Child/></section>
      </template>`,
      { Child },
      ref(false),
      { serverData: ref(true) },
    )
    expect(container.innerHTML).toBe(
      '<section><b>child</b><b>child</b></section>',
    )
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
  })

  test('branch root with text, component and trailing node', async () => {
    const data = ref({ a: false, x: 'x' })
    const { container } = await testHydration(
      `<template>
        <div v-if="data.a">A</div>
        <section v-else><p>{{ data.x }}</p><components.Child/><p>tail</p></section>
      </template>`,
      { Child },
      data,
      { serverData: ref({ a: true, x: 'x' }) },
    )
    // a client render: the component keeps its `<!>` placeholder anchor
    expect(container.innerHTML).toBe(
      '<section><p>x</p><b>child</b><!----><p>tail</p></section>',
    )
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)

    data.value.x = 'y'
    await nextTick()
    expect(container.querySelector('p')!.textContent).toBe('y')
  })

  test('server empty branch, client branch with nested blocks', async () => {
    const data = ref({ a: true, b: true, x: 'x' })
    const { container } = await testHydration(
      `<template>
        <div>
          <section v-if="data.a"><p v-if="data.b">{{ data.x }}</p><components.Child/></section>
        </div>
      </template>`,
      { Child },
      data,
      { serverData: ref({ a: false, b: true, x: 'x' }) },
    )
    expect(container.innerHTML).toBe(
      '<div><section><p>x</p><b>child</b></section></div>',
    )
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)

    data.value.b = false
    await nextTick()
    expect(container.querySelector('section')!.innerHTML).toBe(
      '<!--if--><b>child</b>',
    )
  })

  test('dynamic native element: children render on the client, the sibling hydrates', async () => {
    const data = ref({ tag: 'span', x: 'x' })
    const { container } = await testHydration(
      `<template>
        <component :is="data.tag"><components.Child/>{{ data.x }}</component>
        <i>after</i>
      </template>`,
      { Child },
      data,
      { serverData: ref({ tag: 'div', x: 'x' }) },
    )
    expect(container.querySelector('div')).toBeNull()
    expect(container.querySelector('span')!.innerHTML).toBe('<b>child</b>x')
    expect(container.querySelectorAll('i')).toHaveLength(1)
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)

    data.value.x = 'y'
    await nextTick()
    expect(container.querySelector('span')!.innerHTML).toBe('<b>child</b>y')
  })

  test('dynamic native element inside a v-if branch with mismatching content', async () => {
    const data = ref({ a: true, x: 'x' })
    const { container } = await testHydration(
      `<template>
        <component :is="'div'" v-if="data.a"><span>{{ data.x }}</span></component>
        <p v-else>B</p>
        <i>after</i>
      </template>`,
      undefined,
      data,
      { serverData: ref({ a: false, x: 'x' }) },
    )
    expect(container.querySelector('p')).toBeNull()
    expect(container.querySelector('div')!.innerHTML).toBe('<span>x</span>')
    expect(container.querySelectorAll('i')).toHaveLength(1)
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)

    data.value.x = 'y'
    await nextTick()
    expect(container.querySelector('div')!.innerHTML).toBe('<span>y</span>')
  })

  // a static `is` keeps the element nested in its block (insertion state is
  // not consumed by a fragment): the recreated element is the unit, and its
  // children mount on the client
  test('static is element with mismatching children inside a matching branch root', async () => {
    const data = ref({ a: true, list: [1, 2] })
    const { container } = await testHydration(
      `<template>
        <section v-if="data.a">
          <component is="div"><b v-for="i in data.list" :key="i">{{ i }}</b></component>
          <u>after</u>
        </section>
        <section v-else>
          <aside><b v-for="i in data.list" :key="i">{{ i }}</b></aside>
          <u>after</u>
        </section>
        <strong>end</strong>
      </template>`,
      {},
      data,
      { serverData: ref({ a: false, list: [1, 2] }) },
    )
    expect(container.querySelector('aside')).toBeNull()
    expect(container.querySelector('div')!.textContent).toBe('12')
    expect(container.querySelectorAll('u')).toHaveLength(1)
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)

    data.value.list.push(3)
    await nextTick()
    expect(container.querySelector('div')!.textContent).toBe('123')
  })

  // the custom element is created by createPlainElement and its children are
  // templates inserted into it by the same block: the element is a block
  // root, so the whole block, trailing roots included, renders on the client
  test('custom element as a multi-root branch root keeps the sibling behind the branch', async () => {
    const { container } = await testHydration(
      `<template>
        <template v-if="data"><my-el><p>in</p></my-el><p>tail</p></template>
        <div v-else>B</div>
        <i>after</i>
      </template>`,
      undefined,
      ref(true),
      {
        serverData: ref(false),
        compilerOptions: { isCustomElement: tag => tag === 'my-el' },
      },
    )
    expect(container.innerHTML).toBe(
      '<!--[$--><!--[1--><my-el><p>in</p></my-el><p>tail</p><!--]--><i>after</i><!--]-->',
    )
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
  })

  // a root rendered behind the recreated one is content: hiding it later
  // still exposes the slot fallback
  test('extra roots stay valid slot content', async () => {
    const data = ref({ a: true, show: true, x: 'x' })
    const { container } = await testHydration(
      `<template>
        <template v-if="data.a">
          <article :title="data.x">head</article>
          <components.Child><b v-if="data.show">content</b></components.Child>
        </template>
        <template v-else>
          <p>old</p>
          <components.Child><b v-if="data.show">content</b></components.Child>
        </template>
      </template>`,
      { Child: `<template><slot><em>fallback</em></slot></template>` },
      data,
      { serverData: ref({ a: false, show: true, x: 'x' }) },
    )
    expect(container.querySelector('b')!.textContent).toBe('content')
    expect('Hydration node mismatch').toHaveBeenWarned()
    // the chain replaces the server branch as a whole
    expect('Hydration children mismatch').not.toHaveBeenWarned()

    data.value.show = false
    await nextTick()
    expect(container.querySelector('b')).toBeNull()
    expect(container.querySelector('em')!.textContent).toBe('fallback')
  })

  test('component root switching tag keeps fallthrough attrs', async () => {
    const { container } = await testHydration(
      `<template>
        <components.Child class="red" :a="data"/>
      </template>`,
      {
        Child: `<script setup>const props = defineProps(['a'])</script>
          <template>
            <div v-if="a">A</div>
            <span v-else :data-a="a">B</span>
          </template>`,
      },
      ref(false),
      { serverData: ref(true) },
    )
    expect(container.innerHTML).toBe(
      '<span data-a="false" class="red">B</span>',
    )
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
  })

  // the wrapper is the root of the block the group's render returns: the
  // render's owner handles the mismatch, the children render on the client
  test('TransitionGroup wrapper mismatch with a dynamic slot', async () => {
    const { container } = await testHydration(
      `<template>
        <TransitionGroup :tag="data.tag">
          <template #default v-if="data.show"><p key="p">{{ data.x }}</p></template>
        </TransitionGroup>
      </template>`,
      {},
      ref({ tag: 'ul', show: false, x: 'x' }),
      { serverData: ref({ tag: 'div', show: false, x: 'x' }) },
    )
    expect(container.querySelector('div')).toBeNull()
    expect(container.querySelector('ul')).not.toBeNull()
    expect('Hydration node mismatch').toHaveBeenWarned()
  })
})

// The block behind a recreated root renders on the client, so the owner has
// to drop the server nodes that block would otherwise have adopted.
describe('mismatch recovery drops the server tail of the block', () => {
  const client = `<span :title="data.x">A</span><b :title="data.x">B</b>`
  const server = `<p>P</p><i>I</i>`

  test.each([
    [
      'adopted slot fallback',
      `<component :is="data.a ? components.A : components.B">
        <em v-if="data.show">content</em>
      </component>
      <u>after</u>`,
      {
        A: `<template><div><slot>${client}</slot></div></template>`,
        B: `<template><div><slot>${server}</slot></div></template>`,
      },
    ],
  ])('%s', async (_, code, components) => {
    const { container } = await testHydration(
      `<template>${code}</template>`,
      components,
      ref({ a: true, show: false, x: 'x' }),
      { serverData: ref({ a: false, show: false, x: 'x' }) },
    )
    expect(container.querySelector('p')).toBeNull()
    expect(container.querySelector('i')).toBeNull()
    expect(container.querySelector('span')!.textContent).toBe('A')
    expect(container.querySelector('b')!.textContent).toBe('B')
    expect(container.querySelectorAll('u')).toHaveLength(1)
    expect('Hydration node mismatch').toHaveBeenWarned()
    // the server tail is dropped as a children mismatch, as vdom reports it
    expect('Hydration children mismatch').toHaveBeenWarned()
  })

  // an enclosing branch can select another list: the row template differs
  test('wrapped v-for rows', async () => {
    const data = ref({ a: true, list: [1, 2], x: 'x' })
    const { container } = await testHydration(
      `<template>
        <div>
          <template v-if="data.a">
            <template v-for="i in data.list" :key="i">
              <span :title="data.x">A{{ i }}</span><b :title="data.x">B{{ i }}</b>
            </template>
          </template>
          <template v-else>
            <template v-for="i in data.list" :key="i"><p>P{{ i }}</p><i>I{{ i }}</i></template>
          </template>
          <u>after</u>
        </div>
      </template>`,
      {},
      data,
      { serverData: ref({ a: false, list: [1, 2], x: 'x' }) },
    )
    expect(container.querySelectorAll('p, i')).toHaveLength(0)
    expect(container.textContent).toBe('A1B1A2B2after')
    expect('Hydration node mismatch').toHaveBeenWarned()
    expect('Hydration children mismatch').not.toHaveBeenWarned()

    data.value.list = []
    await nextTick()
    expect(container.textContent).toBe('after')
  })

  test('Teleport children in the target', async () => {
    const target = document.createElement('div')
    target.id = 'tail-target'
    target.innerHTML = `<!--teleport start anchor--><p>P</p><i>I</i><!--teleport anchor-->`
    document.body.appendChild(target)
    const { container } = await mountWithHydration(
      '<!--[$--><!--teleport start--><!--teleport end--><u>after</u><!--]-->',
      `<teleport to="#tail-target">${client}</teleport><u>after</u>`,
      ref({ x: 'x' }),
    )
    expect(target.innerHTML).toBe(
      '<!--teleport start anchor--><span title="x">A</span><b title="x">B</b><!--teleport anchor-->',
    )
    expect(container.innerHTML).toBe(
      '<!--[$--><!--teleport start--><!--teleport end--><u>after</u><!--]-->',
    )
    expect('Hydration node mismatch').toHaveBeenWarned()
    expect('Hydration children mismatch').toHaveBeenWarned()
    target.remove()
  })
})

// A static branch template is picked by data, so its root can disagree with
// what the server rendered for the other branch.
describe('static branch root mismatch', () => {
  test('element branch replaces a server element of another tag', async () => {
    const { html, container } = await testHydration(
      `<template>
        <div v-if="data">A</div>
        <span v-else>B</span>
      </template>`,
      undefined,
      ref(false),
      { serverData: ref(true) },
    )
    expect(html).toBe('<div>A</div>')
    expect(container.innerHTML).toBe('<span>B</span>')
    expect('Hydration node mismatch').toHaveBeenWarned()
  })

  test('text branch replaces a server element branch', async () => {
    const { html, container } = await testHydration(
      `<template>
        <template v-if="data">A</template>
        <div v-else>B</div>
      </template>`,
      undefined,
      ref(true),
      { serverData: ref(false) },
    )
    expect(html).toBe('<!--[1--><div>B</div><!--]-->')
    expect(container.innerHTML).toBe('<!--[1-->A<!--]-->')
    expect('Hydration node mismatch').toHaveBeenWarned()
  })

  // static whitespace was rendered by the server: it is adopted like any text,
  // not seeded like the placeholder of an omitted dynamic text
  test('static whitespace branch replaces a server element branch', async () => {
    const data = ref({ a: true, tail: true, x: 'x' })
    const { container } = await testHydration(
      `<template>
        <div>
          <template v-if="data.a">&nbsp;</template>
          <p v-else>P</p>
          <i v-if="data.tail">{{ data.x }}</i>
        </div>
      </template>`,
      undefined,
      data,
      { serverData: ref({ a: false, tail: true, x: 'x' }) },
    )
    expect(container.innerHTML).toBe(
      '<div><!--[1-->&nbsp;<!--]--><i>x</i></div>',
    )
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)

    data.value.tail = false
    await nextTick()
    expect(container.innerHTML).toBe(
      '<div><!--[1-->&nbsp;<!--]--><!--if--></div>',
    )
  })

  // a claimed anchor is a boundary, never content: a static comment does not
  // take the native-children anchor of the element it renders into
  test.each([
    [
      'dynamic slot',
      `<component is="div">
        <template #[data.name]><!--C--><b>B</b></template>
      </component>
      <i>after</i>`,
      ref({ name: 'default' }),
      ref({ name: 'other' }),
    ],
    [
      'static slot',
      `<component is="div" v-if="data.a"><!--C--><b>B</b></component>
      <div v-else></div>
      <i>after</i>`,
      ref({ a: true }),
      ref({ a: false }),
    ],
  ])(
    'static comment in a %s keeps the element boundary',
    async (_, code, data, serverData) => {
      const { container } = await testHydration(
        `<template>${code}</template>`,
        undefined,
        data,
        { serverData },
      )
      expect(container.querySelector('div')!.innerHTML).toContain(
        '<!--C--><b>B</b>',
      )
      expect(container.querySelectorAll('i')).toHaveLength(1)
      expect('Hydration node mismatch').toHaveBeenWarned()
    },
  )

  // SSR wraps a comment-only `<template v-if>` branch in its branch range like
  // any other branch of the chain, so the client branch owns that range
  test.each([
    ['matching data', true, 0],
    ['a branch switch', false, 1],
  ])(
    'comment-only branch owns its server range, %s',
    async (_, serverA, open) => {
      const { container } = await testHydration(
        `<template>
          <template v-if="data.a"><!--C--></template>
          <template v-else><!--B--></template>
          <i>{{ data.x }}</i>
        </template>`,
        undefined,
        ref({ a: true, x: 'after' }),
        { serverData: ref({ a: serverA, x: 'after' }) },
      )
      expect(container.innerHTML).toBe(
        `<!--[$--><!--[${open}--><!--C--><!--]--><i>after</i><!--]-->`,
      )
      if (serverA) {
        expect('Hydration').not.toHaveBeenWarned()
      } else {
        expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
      }
    },
  )

  // the extra roots take no server position: the sibling behind the branch
  // is still located at its own logical index
  test('sibling behind a one-to-many branch switch is adopted', async () => {
    const data = ref({ a: true, tail: true, x: 'x' })
    const { container } = await testHydration(
      `<template>
        <div>
          <template v-if="data.a"><p>1</p><p>2</p></template>
          <div v-else>x</div>
          <i v-if="data.tail">{{ data.x }}</i>
        </div>
      </template>`,
      undefined,
      data,
      { serverData: ref({ a: false, tail: true, x: 'x' }) },
    )
    expect(container.innerHTML).toBe(
      '<div><!--[1--><p>1</p><p>2</p><!--]--><i>x</i></div>',
    )
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)

    data.value.x = 'y'
    await nextTick()
    expect(container.querySelector('i')!.textContent).toBe('y')
  })

  // a chain in a v-for row reads the branch the server rendered like any other
  test('literal text in a v-for row is repaired', async () => {
    const { container } = await testHydration(
      `<template>
        <ul>
          <li v-for="n in data.list" :key="n.id">
            <template v-if="n.a">hello</template>
            <template v-else>bye</template>
          </li>
        </ul>
      </template>`,
      undefined,
      ref({
        list: [
          { id: 1, a: true },
          { id: 2, a: false },
        ],
      }),
      {
        serverData: ref({
          list: [
            { id: 1, a: false },
            { id: 2, a: false },
          ],
        }),
      },
    )
    expect(container.querySelector('ul')!.textContent).toBe('hellobye')
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
  })

  test('whitespace constant in a v-for row replaces a server element', async () => {
    const { container } = await testHydration(
      `<template>
        <ul>
          <li v-for="n in data.list" :key="n.id">
            <template v-if="n.a">&nbsp;</template>
            <p v-else>P</p>
            <i>{{ n.id }}</i>
          </li>
        </ul>
      </template>`,
      undefined,
      ref({
        list: [
          { id: 1, a: true },
          { id: 2, a: false },
        ],
      }),
      {
        serverData: ref({
          list: [
            { id: 1, a: false },
            { id: 2, a: false },
          ],
        }),
      },
    )
    expect(container.querySelectorAll('li')[0].innerHTML).toBe(
      '<!--[1-->&nbsp;<!--]--><i>1</i>',
    )
    expect(container.querySelectorAll('li')[1].innerHTML).toBe(
      '<!--[1--><p>P</p><!--]--><i>2</i>',
    )
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
  })

  // a literal space survives parsing inside <pre>: the static template is
  // rendered content, not the placeholder of a dynamic text
  test('static space branch inside pre is repaired', async () => {
    const { container } = await testHydration(
      `<template>
        <pre><template v-if="data.a"> </template><template v-else>B</template><i>{{ data.x }}</i></pre>
      </template>`,
      undefined,
      ref({ a: true, x: 'tail' }),
      { serverData: ref({ a: false, x: 'tail' }) },
    )
    expect(container.textContent).toBe(' tail')
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
  })

  // vuejs/core#15958: hydration resumes after the recreated node, so the
  // sibling behind it is adopted rather than mounted a second time (passes
  // before this change too: a coverage guard)
  test('static branch replaces a server empty branch ahead of a static sibling', async () => {
    const { container } = await mountWithHydration(
      `<div><!----><span>bar</span></div>`,
      `<div><p v-if="data">foo</p><span>bar</span></div>`,
      ref(true),
    )
    expect(container.innerHTML).toBe('<div><p>foo</p><span>bar</span></div>')
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
    expect('Hydration children mismatch').not.toHaveBeenWarned()
  })
})

// A server range under the cursor is one unit: an unclaimed `[`/`(`/teleport
// start is the whole mismatched server unit and goes as a whole; the close of
// the range the block owns is where its server content stopped, so the rest
// of the block renders ahead of it. Neither is stepped over.
describe('a server range is one unit', () => {
  const units = {
    One: `<template><div>x</div></template>`,
    Two: `<template><p>1</p><p>2</p></template>`,
  }
  const unit = `<component :is="data.a ? components.One : components.Two" />`

  // the server rendered a multi-root component, the client picks a single
  // root. The client component claims the server range as its own, renders
  // its root over the first server root and trims the rest; vdom, which
  // knows the client's shape up front, replaces the whole fragment instead.
  test('recovers in a server multi-root component range at the component root', async () => {
    const { container } = await testHydration(
      `<template>${unit}</template>`,
      units,
      ref({ a: true }),
      { serverData: ref({ a: false }) },
    )
    expect(container.innerHTML).toBe('<!--[$--><div>x</div><!--]-->')
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
    expect('Hydration children mismatch').toHaveBeenWarnedTimes(1)
  })

  test('recovers in a server multi-root component range between siblings', async () => {
    const data = ref({ a: true, x: 'x' })
    const { container } = await testHydration(
      `<template>
        <div>
          <i>before</i>
          ${unit}
          <i>{{ data.x }}</i>
        </div>
      </template>`,
      units,
      data,
      { serverData: ref({ a: false, x: 'x' }) },
    )
    expect(container.innerHTML).toBe(
      '<div><i>before</i><!--[$--><div>x</div><!--]--><i>x</i></div>',
    )
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
    expect('Hydration children mismatch').toHaveBeenWarnedTimes(1)

    const tail = container.querySelectorAll('i')[1]
    data.value.x = 'y'
    await nextTick()
    expect(container.querySelectorAll('i')[1]).toBe(tail)
    expect(tail.textContent).toBe('y')
  })

  // the mismatched unit of a row root is a nested list the row never
  // claimed: its close must not be mistaken for the row's own
  test('replaces a nested server list under a row root', async () => {
    const data = ref({ a: true, list: [1, 2], inner: [1], x: 'x' })
    const { container } = await testHydration(
      `<template>
        <div>
          <component :is="data.a ? components.A : components.B" />
          <u>after</u>
        </div>
      </template>`,
      {
        A: `<template>
          <template v-for="i in data.list" :key="i">
            <span :title="data.x">A{{ i }}</span>
            <b :title="data.x">B{{ i }}</b>
          </template>
        </template>`,
        B: `<template>
          <template v-for="i in data.list" :key="i">
            <template v-for="j in data.inner"><p>P{{ i }}{{ j }}</p></template>
            <i>I{{ i }}</i>
          </template>
        </template>`,
      },
      data,
      { serverData: ref({ a: false, list: [1, 2], inner: [1], x: 'x' }) },
    )
    expect(container.textContent).toBe('A1B1A2B2after')
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(2)
    // each row drops the server tail behind the replaced unit
    expect('Hydration children mismatch').toHaveBeenWarnedTimes(2)

    data.value.list = []
    await nextTick()
    expect(container.textContent).toBe('after')
  })

  // the server picked an empty branch: the client branch content goes ahead
  // of the range close, the sibling behind the range is adopted
  test.each([
    ['a comment', '<!--C-->'],
    ['an element', '<p>P</p>'],
  ])(
    'renders %s ahead of the close of an emptied row range',
    async (_, content) => {
      const { container } = await testHydration(
        `<template>
          <template v-for="n in data.list" :key="n.id">
            <template v-if="n.a">${content}</template>
            <template v-else></template>
            <b>{{ n.id }}</b>
          </template>
          <i>after</i>
        </template>`,
        undefined,
        ref({
          list: [
            { id: 1, a: true },
            { id: 2, a: false },
          ],
        }),
        {
          serverData: ref({
            list: [
              { id: 1, a: false },
              { id: 2, a: false },
            ],
          }),
          compilerOptions: { comments: true },
        },
      )
      expect(container.innerHTML).toContain(content)
      expect(
        [...container.querySelectorAll('b')].map(n => n.textContent),
      ).toEqual(['1', '2'])
      expect(container.querySelectorAll('i')).toHaveLength(1)
      expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
      expect('Hydration children mismatch').not.toHaveBeenWarned()
    },
  )

  // the client branch owns a range the server left empty or short: its
  // content goes ahead of the close, the sibling behind the range is adopted
  // (the shorter-range row already passes before this change: a coverage
  // guard). A single-root client branch owns no range, so the whole server
  // range is the mismatched unit instead. The server output is written by
  // hand: a server marks the branch of a chain (`<!--[1-->`), and only an
  // older one leaves the bare range the client branch claims here.
  test.each([
    [
      'an emptied range',
      '',
      '<p>P</p><em>E</em>',
      '<!--[--><p>P</p><em>E</em><!--]-->',
    ],
    [
      'a shorter range',
      'S',
      '<p>P</p><em>E</em>',
      '<!--[--><p>P</p><em>E</em><!--]-->',
    ],
    ['a server empty range, single-root branch', '', '<p>P</p>', '<p>P</p>'],
  ])(
    'renders the rest of the branch behind %s',
    async (_, server, client, expected) => {
      const data = ref({ a: true, x: 'x' })
      const { container } = await mountWithHydration(
        `<div><!--[-->${server}<!--]--><b>x</b></div>`,
        `<div>
          <template v-if="data.a">${client}</template>
          <template v-else>${server}</template>
          <b>{{ data.x }}</b>
        </div>`,
        data,
      )
      expect(container.innerHTML).toBe(`<div>${expected}<b>x</b></div>`)
      expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
      expect('Hydration children mismatch').not.toHaveBeenWarned()

      const b = container.querySelector('b')!
      data.value.x = 'y'
      await nextTick()
      expect(container.querySelector('b')).toBe(b)
      expect(b.textContent).toBe('y')
    },
  )

  test('replaces a server teleport as one unit', async () => {
    const data = ref({ a: false, x: 'x' })
    const { container } = await testHydration(
      `<template>
        <div>
          <component :is="data.a ? components.T : components.One" />
          <i>{{ data.x }}</i>
        </div>
      </template>`,
      {
        T: `<template><Teleport to="#unit-target"><p>P</p></Teleport></template>`,
        One: units.One,
      },
      data,
      { serverData: ref({ a: true, x: 'x' }) },
    )
    expect(container.innerHTML).toBe('<div><div>x</div><i>x</i></div>')
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
    expect('Hydration children mismatch').not.toHaveBeenWarned()

    const tail = container.querySelector('i')!
    data.value.x = 'y'
    await nextTick()
    expect(container.querySelector('i')).toBe(tail)
    expect(tail.textContent).toBe('y')
  })
})

// The server marks each branch of a v-if chain with its position in the
// chain, `<!--[i-->`…`<!--]-->`: the chain reads which branch the server
// rendered and renders its own on the client when they differ, whatever the
// branches render.
describe('v-if chain branch the server rendered', () => {
  test.each([
    ['a static subtree', '<p>yes</p>', '<span>no</span>'],
    ['static text', 'A', 'B'],
    ['an element where the client has text', '<b>x</b>', 'x'],
  ])('same-tag branches with %s', async (_, yes, no) => {
    const { container } = await testHydration(
      `<template>
        <div v-if="data.a">${yes}</div>
        <div v-else>${no}</div>
      </template>`,
      undefined,
      ref({ a: false }),
      { serverData: ref({ a: true }) },
    )
    expect(container.innerHTML).toBe(`<!--[0--><div>${no}</div><!--]-->`)
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
  })

  test('same-tag branches with a static attribute alone', async () => {
    const { container } = await testHydration(
      `<template>
        <input v-if="data.a" type="text">
        <input v-else type="checkbox">
      </template>`,
      undefined,
      ref({ a: false }),
      { serverData: ref({ a: true }) },
    )
    expect(container.innerHTML).toBe(`<!--[0--><input type="checkbox"><!--]-->`)
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
  })

  test('a dynamic child under a same-tag root the server left empty', async () => {
    const data = ref({ a: true, x: 'x' })
    const { container } = await testHydration(
      `<template>
        <div v-if="data.a"><span>{{ data.x }}</span></div>
        <div v-else></div>
      </template>`,
      undefined,
      data,
      { serverData: ref({ a: false, x: 'x' }) },
    )
    expect(container.innerHTML).toBe(
      '<!--[1--><div><span>x</span></div><!--]-->',
    )
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)

    data.value.x = 'y'
    await nextTick()
    expect(container.querySelector('span')!.textContent).toBe('y')
  })

  test('two components with the same root tag', async () => {
    const { container } = await testHydration(
      `<template>
        <components.A v-if="data.a" />
        <components.B v-else />
      </template>`,
      {
        A: `<template><div><p>a</p></div></template>`,
        B: `<template><div><span>b</span></div></template>`,
      },
      ref({ a: false }),
      { serverData: ref({ a: true }) },
    )
    expect(container.innerHTML).toBe(
      '<!--[0--><div><span>b</span></div><!--]-->',
    )
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
  })

  test.each([
    [true, false, '<!--[0--><div><span>el</span></div><!--]-->'],
    [false, true, '<!--[1--><div><p>a</p></div><!--]-->'],
  ])(
    'a component branch and an element branch, server %s client %s',
    async (server, client, expected) => {
      const { container } = await testHydration(
        `<template>
          <components.A v-if="data.a" />
          <div v-else><span>el</span></div>
        </template>`,
        { A: `<template><div><p>a</p></div></template>` },
        ref({ a: client }),
        { serverData: ref({ a: server }) },
      )
      expect(container.innerHTML).toBe(expected)
      expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
    },
  )

  test('a multi-root branch the server rendered for a single root', async () => {
    const { container } = await testHydration(
      `<template>
        <div v-if="data.a">x</div>
        <template v-else><p>1</p><p>2</p></template>
      </template>`,
      undefined,
      ref({ a: true }),
      { serverData: ref({ a: false }) },
    )
    expect(container.innerHTML).toBe('<!--[1--><div>x</div><!--]-->')
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
    expect('Hydration children mismatch').not.toHaveBeenWarned()
  })

  test('two multi-root branches starting with the same tag', async () => {
    const { container } = await testHydration(
      `<template>
        <template v-if="data.a"><p>1</p><p>2</p></template>
        <template v-else><p>3</p><i>4</i></template>
      </template>`,
      undefined,
      ref({ a: false }),
      { serverData: ref({ a: true }) },
    )
    expect(container.innerHTML).toBe('<!--[0--><p>3</p><i>4</i><!--]-->')
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
  })

  // the outer chain's branch is a component whose root is a chain of its own:
  // each chain reads the marker in front of its own branch
  test.each(['', ' :title="data.x"'])(
    'a component branch whose root is a chain%s',
    async attr => {
      const { container } = await testHydration(
        `<template>
          <section>
            <components.C v-if="data.a" />
            <div v-else><p>server</p></div>
            <u>tail</u>
          </section>
        </template>`,
        {
          C: `<template>
            <div v-if="data.b"><b>other</b></div>
            <div v-else><span${attr}>client</span></div>
          </template>`,
        },
        ref({ a: true, b: false, x: 'x' }),
        { serverData: ref({ a: false, b: false, x: 'x' }) },
      )
      expect(container.querySelector('p')).toBeNull()
      expect(container.querySelector('span')!.textContent).toBe('client')
      expect(container.querySelector('u')!.textContent).toBe('tail')
      expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
    },
  )

  test('a v-else-if continuation', async () => {
    const { container } = await testHydration(
      `<template>
        <div v-if="data.k === 0"><p>0</p></div>
        <div v-else-if="data.k === 1"><span>1</span></div>
        <div v-else><i>2</i></div>
      </template>`,
      undefined,
      ref({ k: 2 }),
      { serverData: ref({ k: 1 }) },
    )
    expect(container.querySelector('span')).toBeNull()
    expect(container.querySelector('i')!.textContent).toBe('2')
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
  })

  test('same-tag branches of a long chain', async () => {
    const { container } = await testHydration(
      `<template>
        <div>
          ${ifChain((i, dir) =>
            i === 0
              ? `<div ${dir}><p>0</p></div>`
              : i === 1
                ? `<div ${dir}><span>1</span></div>`
                : `<p ${dir}>other</p>`,
          )}
        </div>
      </template>`,
      undefined,
      ref({ k: 1 }),
      { serverData: ref({ k: 0 }) },
    )
    expect(container.innerHTML).toBe(
      '<div><!--[0--><div><span>1</span></div><!--]--></div>',
    )
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
  })

  test('same-tag branches under v-once', async () => {
    const { container } = await testHydration(
      `<template>
        <div v-if="data.a" v-once><p>yes</p></div>
        <div v-else><span>no</span></div>
      </template>`,
      undefined,
      ref({ a: false }),
      { serverData: ref({ a: true }) },
    )
    expect(container.innerHTML).toBe(
      '<!--[0--><div><span>no</span></div><!--]-->',
    )
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
  })

  test('keyed same-tag branches', async () => {
    const { container } = await testHydration(
      `<template>
        <div v-if="data.a" :key="data.k"><p>yes</p></div>
        <div v-else :key="data.k + 1"><span>no</span></div>
      </template>`,
      undefined,
      ref({ a: false, k: 1 }),
      { serverData: ref({ a: true, k: 1 }) },
    )
    expect(container.querySelector('p')).toBeNull()
    expect(container.querySelector('span')!.textContent).toBe('no')
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
  })

  test('same-tag branches in the rows of a template v-for', async () => {
    const { container } = await testHydration(
      `<template>
        <ul>
          <template v-for="r in data.rows" :key="r.id">
            <li v-if="r.ok"><b>yes</b></li>
            <li v-else><i>no</i></li>
          </template>
        </ul>
      </template>`,
      undefined,
      ref({
        rows: [
          { id: 1, ok: false },
          { id: 2, ok: true },
        ],
      }),
      {
        serverData: ref({
          rows: [
            { id: 1, ok: true },
            { id: 2, ok: false },
          ],
        }),
      },
    )
    expect(
      Array.from(container.querySelectorAll('li'), li => li.innerHTML),
    ).toEqual(['<i>no</i>', '<b>yes</b>'])
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(2)
  })

  test('same-tag branches under a transition', async () => {
    const { container } = await testHydration(
      `<template>
        <Transition>
          <div v-if="data.a"><p>a</p></div>
          <div v-else><span>b</span></div>
        </Transition>
      </template>`,
      undefined,
      ref({ a: false }),
      { serverData: ref({ a: true }) },
    )
    expect(container.querySelector('p')).toBeNull()
    const div = container.querySelector('div')!
    expect(div.innerHTML).toBe('<span>b</span>')
    expect(div.className).toBe('')
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
  })

  test.each([
    [true, false],
    [false, true],
  ])(
    'a vdom component branch and an element branch, server %s client %s',
    async (server, client) => {
      const { container } = await testWithVaporApp(
        `<template>
          <components.V v-if="data.a" />
          <div v-else><span>el</span></div>
        </template>`,
        {
          V: {
            code: `<script setup>const data = _data</script>
              <template><div><p>v</p></div></template>`,
            vapor: false,
          },
        },
        ref({ a: client }),
        ref({ a: server }),
      )
      expect(container.querySelector(client ? 'span' : 'p')).toBeNull()
      expect(container.querySelector(client ? 'p' : 'span')).not.toBeNull()
      expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
    },
  )

  // one side renders no branch: the server's `<!---->`, or a range the client
  // branch is empty for (these pass before this change too: coverage guards)
  test.each([
    ['', 2, 0],
    ['', 0, 2],
    ['v-once', 2, 1],
    ['v-once', 1, 2],
  ])(
    'a chain %s where one side renders no branch, client %s server %s',
    async (once, client, server) => {
      const { container } = await testHydration(
        `<template>
          <section>
            <div v-if="data.k === 0" ${once}><p>0</p></div>
            <div v-else-if="data.k === 1"><span>1</span></div>
            <u>tail</u>
          </section>
        </template>`,
        undefined,
        ref({ k: client }),
        { serverData: ref({ k: server }) },
      )
      const section = container.querySelector('section')!
      expect(section.textContent).toBe(client === 2 ? 'tail' : `${client}tail`)
      expect(container.querySelectorAll('u')).toHaveLength(1)
      expect('Hydration').toHaveBeenWarned()
    },
  )

  // a client that renders no branch drops the server's branch too, also in a
  // `<template v-for>` row, where a missing branch has a range shape
  test.each([
    ['', false],
    ['v-once', false],
    ['', true],
    ['v-once', true],
  ])(
    'a chain %s in a row where the client renders no branch, long %s',
    async (once, long) => {
      const chain = long
        ? ifChain((i, dir) => `<p ${dir} ${i === 0 ? once : ''}>${i}</p>`, {
            withElse: false,
            cond: i => `n.k === ${i}`,
          })
        : `<p v-if="n.k === 0" ${once}>0</p>
          <p v-else-if="n.k === 1">1</p>`
      const data = ref({ list: [{ id: 1, k: 99, x: 'x' }] })
      const { container } = await testHydration(
        `<template>
          <section>
            <template v-for="n in data.list" :key="n.id">
              ${chain}
              <b>{{ n.x }}</b>
            </template>
            <u>tail</u>
          </section>
        </template>`,
        undefined,
        data,
        { serverData: ref({ list: [{ id: 1, k: 1, x: 'x' }] }) },
      )
      // the server range stays as the branch's anchor; an outer `createIf`
      // leaves its anchor lazy during hydration
      expect(container.innerHTML).toBe(
        `<section><!--[--><!--[--><!--[1--><!--]--><b>x</b><!--]--><!--]--><u>tail</u></section>`,
      )
      expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
      expect('Hydration children mismatch').not.toHaveBeenWarned()

      const b = container.querySelector('b')!
      data.value.list[0].x = 'y'
      await nextTick()
      expect(container.querySelector('b')).toBe(b)
      expect(b.textContent).toBe('y')
      expect(container.querySelectorAll('u')).toHaveLength(1)
    },
  )

  // matching data: each chain adopts its range and keeps updating
  test('a matching chain hydrates in its range', async () => {
    const data = ref({ a: true, x: 'x' })
    const { container } = await testHydration(
      `<template>
        <div v-if="data.a"><p>{{ data.x }}</p></div>
        <div v-else><span>no</span></div>
      </template>`,
      undefined,
      data,
    )
    expect(container.innerHTML).toBe('<!--[0--><div><p>x</p></div><!--]-->')
    expect('Hydration').not.toHaveBeenWarned()

    data.value.x = 'y'
    await nextTick()
    expect(container.querySelector('p')!.textContent).toBe('y')
    data.value.a = false
    await nextTick()
    expect(container.innerHTML).toBe(
      '<!--[0--><div><span>no</span></div><!--]-->',
    )
  })

  // a lone v-if owns no branch range: where the server gave it no range of
  // its own, the `<!--[0-->` under it opens the branch of the chain inside
  test.each([
    [
      'a component in a `<template v-for>` row',
      `<template v-for="r in data.rows" :key="r.id">
        <components.C v-if="r.show" />
      </template>`,
    ],
    [
      'a `<template v-if>` under Transition',
      `<Transition>
        <template v-if="data.show">
          <p v-if="data.a"><b>A</b></p>
          <p v-else><i>B</i></p>
        </template>
      </Transition>`,
    ],
  ])('a lone v-if around %s leaves the chain its range', async (_, code) => {
    const data = ref({
      rows: [{ id: 1, show: true }],
      show: true,
      a: false,
      tail: 'T',
    })
    const { container } = await testHydration(
      `<template>
        <div>
          ${code}
          <u>{{ data.tail }}</u>
        </div>
      </template>`,
      {
        C: `<template>
          <p v-if="data.a"><b>A</b></p>
          <p v-else><i>B</i></p>
        </template>`,
      },
      data,
      {
        serverData: ref({
          rows: [{ id: 1, show: true }],
          show: true,
          a: true,
          tail: 'T',
        }),
      },
    )
    expect(container.querySelector('p')!.innerHTML).toBe('<i>B</i>')
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)

    const u = container.querySelector('u')!
    data.value.tail = 'U'
    await nextTick()
    expect(container.querySelector('u')).toBe(u)
    expect(u.textContent).toBe('U')
  })
})

describe('a server render with fewer roots', () => {
  const card = (inner = '') =>
    `<template><div class="card"><component :is="data.client ? components.Client : components.Server" />${inner}</div><p>sibling</p></template>`

  async function hydrateRoots(
    code: string,
    client: string,
    data: Record<string, any> = {},
    components: Record<string, string> = {},
    server = '<i>x</i>',
  ) {
    const state = ref<Record<string, any>>({ client: true, ...data })
    const { container } = await testHydration(
      code,
      {
        Server: `<template>${server}</template>`,
        Client: `<template>${client}</template>`,
        ...components,
      },
      state,
      { serverData: ref({ ...state.value, client: false }) },
    )
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
    return { container, data: state }
  }

  test.each([
    [
      'a sibling of the parent element',
      card(),
      '<!--[$--><div class="card"><!--[$--><i>x</i><span>y</span><!--]--></div><p>sibling</p><!--]-->',
    ],
    [
      'no node after the parent element',
      `<template><div class="card"><component :is="data.client ? components.Client : components.Server" /></div></template>`,
      '<div class="card"><!--[$--><i>x</i><span>y</span><!--]--></div>',
    ],
    [
      'a sibling in the parent element',
      card('<b>after</b>'),
      '<!--[$--><div class="card"><!--[$--><i>x</i><span>y</span><!--]--><b>after</b></div><p>sibling</p><!--]-->',
    ],
    [
      'a nested parent element',
      `<template><section><div class="card"><component :is="data.client ? components.Client : components.Server" /></div></section><p>sibling</p></template>`,
      '<!--[$--><section><div class="card"><!--[$--><i>x</i><span>y</span><!--]--></div></section><p>sibling</p><!--]-->',
    ],
  ])('extra roots stay in the parent with %s', async (_, code, html) => {
    const { container } = await hydrateRoots(code, '<i>x</i><span>y</span>')
    expect(container.innerHTML).toBe(html)
  })

  test.each([
    [
      'three roots',
      '<i>x</i><span>y</span><em>z</em>',
      '<i>x</i><span>y</span><em>z</em>',
    ],
    [
      'a slot outlet',
      '<i>x</i><slot><span>y</span></slot>',
      '<i>x</i><span>y</span>',
    ],
    [
      'a nested first root',
      '<components.Inner /><span>y</span>',
      '<i>x</i><span>y</span>',
    ],
    [
      'a nested extra root',
      '<i>x</i><components.Extra />',
      '<i>x</i><span>y</span>',
    ],
    [
      'a nested first root with more roots',
      '<components.More /><span>y</span>',
      '<!--[$--><i>x</i><em>z</em><!--]--><span>y</span>',
    ],
    [
      'a kept-alive first root with more roots',
      '<KeepAlive><components.More /></KeepAlive><span>y</span>',
      '<!--[$--><i>x</i><em>z</em><!--]--><span>y</span>',
    ],
    [
      'a kept-alive first root of another tag',
      '<KeepAlive><components.Other /></KeepAlive><span>y</span>',
      '<b>x</b><span>y</span>',
    ],
  ])('an extra root with %s', async (_, client, html) => {
    const { container } = await hydrateRoots(
      card(),
      client,
      {},
      {
        Inner: '<template><i>x</i></template>',
        Extra: '<template><span>y</span></template>',
        More: '<template><i>x</i><em>z</em></template>',
        Other: '<template><b>x</b></template>',
      },
    )
    expect(container.innerHTML).toBe(
      `<!--[$--><div class="card"><!--[$-->${html}<!--]--></div><p>sibling</p><!--]-->`,
    )
  })

  test.each([false, true])('an extra v-if root, shown: %s', async show => {
    const { container, data } = await hydrateRoots(
      card(),
      '<i>x</i><span v-if="data.show">y</span>',
      { show },
    )
    const html = (shown: boolean, anchor: boolean) =>
      `<!--[$--><div class="card"><!--[$--><i>x</i>${shown ? '<span>y</span>' : ''}${anchor ? '<!--if-->' : ''}<!--]--></div><p>sibling</p><!--]-->`
    expect(container.innerHTML).toBe(html(show, !show))
    data.value.show = !show
    await nextTick()
    expect(container.innerHTML).toBe(html(!show, true))
  })

  test('an extra v-for root', async () => {
    const { container, data } = await hydrateRoots(
      card(),
      '<i>x</i><span v-for="i in data.list">{{ i }}</span>',
      { list: [1] },
    )
    expect(container.innerHTML).toBe(
      '<!--[$--><div class="card"><!--[$--><i>x</i><span>1</span><!--for--><!--]--></div><p>sibling</p><!--]-->',
    )
    data.value.list = [2, 3]
    await nextTick()
    expect(container.innerHTML).toBe(
      '<!--[$--><div class="card"><!--[$--><i>x</i><span>2</span><span>3</span><!--for--><!--]--></div><p>sibling</p><!--]-->',
    )
  })

  test('an extra disabled teleport root', async () => {
    const { container } = await hydrateRoots(
      card(),
      '<i>x</i><Teleport to="body" disabled><span>t</span></Teleport>',
    )
    expect(container.innerHTML).toBe(
      '<!--[$--><div class="card"><!--[$--><i>x</i><!--teleport start--><span>t</span><!--teleport end--><!--]--></div><p>sibling</p><!--]-->',
    )
  })

  test.each([
    [
      'a v-for',
      '<span v-for="i in data.list">{{ i }}</span>',
      (list: number[]) =>
        `${list.map(i => `<span>${i}</span>`).join('')}<!--for-->`,
    ],
    [
      'a teleport',
      '<Teleport to="body" disabled><span>{{ data.list.join() }}</span></Teleport>',
      (list: number[]) =>
        `<!--teleport start--><span>${list.join()}</span><!--teleport end-->`,
    ],
  ])(
    'an empty first root over the server unit, then %s',
    async (_, root, html) => {
      const data = ref({ client: true, list: [1] })
      const { container } = await testHydration(
        `<template><div><component :is="data.client ? components.Client : components.Server" /></div></template>`,
        {
          Server: '<template><b>x</b></template>',
          Client: `<template><component :is="null" />${root}</template>`,
        },
        data,
        { serverData: ref({ client: false, list: [1] }) },
      )
      const expected = (list: number[]) =>
        `<div><!--[$--><!--dynamic-component-->${html(list)}<!--]--></div>`
      expect(container.innerHTML).toBe(expected([1]))
      expect('Hydration children mismatch').toHaveBeenWarnedTimes(1)
      expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
      data.value.list = [1, 2]
      await nextTick()
      expect(container.innerHTML).toBe(expected([1, 2]))
    },
  )

  test('a later dynamic sibling in the parent element', async () => {
    const { container, data } = await hydrateRoots(
      card('<b v-if="data.show">{{ data.text }}</b>'),
      '<i>x</i><span>y</span>',
      { show: true, text: 'after' },
    )
    expect(container.innerHTML).toBe(
      '<!--[$--><div class="card"><!--[$--><i>x</i><span>y</span><!--]--><b>after</b></div><p>sibling</p><!--]-->',
    )
    const b = container.querySelector('b')!
    data.value.text = 'updated'
    await nextTick()
    expect(container.querySelector('b')).toBe(b)
    expect(b.textContent).toBe('updated')
    data.value.show = false
    await nextTick()
    expect(container.innerHTML).toBe(
      '<!--[$--><div class="card"><!--[$--><i>x</i><span>y</span><!--]--><!--if--></div><p>sibling</p><!--]-->',
    )
  })
})

describe('a v-for root the server rendered no list for', () => {
  const list = '<span v-for="i in data.list">{{ i }}</span>'
  const rows = (items: number[]) => items.map(i => `<span>${i}</span>`).join('')

  async function hydrateList(
    items: number[],
    after = '',
    server = '<b>plain</b>',
  ) {
    const data = ref({ client: true, list: items })
    const { container } = await testHydration(
      `<template><div><component :is="data.client ? components.List : components.Server" />${after}</div><button>add</button></template>`,
      {
        Server: `<template>${server}</template>`,
        List: `<template>${list}</template>`,
      },
      data,
      { serverData: ref({ client: false, list: items }) },
    )
    return { container, data }
  }

  test.each([[[]], [[1]], [[1, 2]]])('rows: %j', async items => {
    const { container, data } = await hydrateList(items)
    expect(container.innerHTML).toBe(
      `<!--[$--><div>${rows(items)}<!--for--></div><button>add</button><!--]-->`,
    )
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
    data.value.list = [...items, 3]
    await nextTick()
    expect(container.innerHTML).toBe(
      `<!--[$--><div>${rows([...items, 3])}<!--for--></div><button>add</button><!--]-->`,
    )
  })

  test.each([
    ['a sibling after it', '<p>sibling</p>', '<b>plain</b>'],
    ['a server component that renders no node', '', ''],
  ])('with %s', async (_, after, server) => {
    const { container, data } = await hydrateList([1], after, server)
    expect(container.innerHTML).toBe(
      `<!--[$--><div><span>1</span><!--for-->${after}</div><button>add</button><!--]-->`,
    )
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
    data.value.list = [1, 2]
    await nextTick()
    expect(container.innerHTML).toBe(
      `<!--[$--><div><span>1</span><span>2</span><!--for-->${after}</div><button>add</button><!--]-->`,
    )
  })

  test('in prod', async () => {
    __DEV__ = false
    try {
      const { container, data } = await hydrateList([])
      expect(container.innerHTML).toBe(
        '<!--[$--><div></div><button>add</button><!--]-->',
      )
      data.value.list = [1, 2]
      await nextTick()
      expect(container.innerHTML).toBe(
        '<!--[$--><div><span>1</span><span>2</span></div><button>add</button><!--]-->',
      )
    } finally {
      __DEV__ = true
    }
  })
})

describe('a multi-root v-if the server rendered no branch for', () => {
  const Kid = '<template><u>kid</u></template>'

  async function hydrateIf(
    branch: string,
    { directive = 'v-if="data.show"', after = '<i>after</i>', list = [1] } = {},
  ) {
    const data = ref({ show: true, list })
    const { container } = await testHydration(
      `<template><main><template ${directive}>${branch}</template>${after}</main></template>`,
      { Kid },
      data,
      { serverData: ref({ show: false, list }) },
    )
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
    return { container, data }
  }

  test.each([
    ['a component', '<components.Kid /><b>b</b>', '<u>kid</u><b>b</b>'],
    [
      'an empty v-if',
      '<u v-if="!data.show">no</u><b>b</b>',
      '<!--if--><b>b</b>',
    ],
    [
      'a v-for',
      '<u v-for="i in data.list">{{ i }}</u><b>b</b>',
      '<u>1</u><!--for--><b>b</b>',
    ],
    [
      'a multi-root v-if',
      '<template v-if="data.show"><u>1</u><u>2</u></template><b>b</b>',
      '<u>1</u><u>2</u><b>b</b>',
    ],
  ])('keeps the sibling when it starts with %s', async (_, branch, html) => {
    const { container, data } = await hydrateIf(branch)
    expect(container.innerHTML).toBe(
      `<main><!--[-->${html}<!--]--><i>after</i></main>`,
    )
    data.value.show = false
    await nextTick()
    expect(container.innerHTML).toBe(
      '<main><!--[--><!--]--><i>after</i></main>',
    )
    data.value.show = true
    await nextTick()
    expect(container.innerHTML).toBe(
      `<main><!--[-->${html}<!--]--><i>after</i></main>`,
    )
  })

  test('with v-once', async () => {
    const { container } = await hydrateIf('<components.Kid /><b>b</b>', {
      directive: 'v-if="data.show" v-once',
    })
    expect(container.innerHTML).toBe(
      '<main><!--[--><u>kid</u><b>b</b><!--]--><i>after</i></main>',
    )
  })

  test('is one unit for the blocks located after it', async () => {
    const { container, data } = await hydrateIf('<components.Kid /><b>b</b>', {
      after: '<components.Kid /><i v-for="i in data.list">{{ i }}</i>',
    })
    const html = (rows: string) =>
      `<main><!--[--><u>kid</u><b>b</b><!--]--><u>kid</u><!--[-->${rows}<!--]--></main>`
    expect(container.innerHTML).toBe(html('<i>1</i>'))
    data.value.list = [2, 3]
    await nextTick()
    expect(container.innerHTML).toBe(html('<i>2</i><i>3</i>'))
  })

  test('leaves the branch range of a component alone in a v-if', async () => {
    const { container } = await testHydration(
      `<template><main><components.Chain v-if="data" /></main></template>`,
      {
        Chain: `<script setup>const data = _data</script><template><p v-if="data">a</p><p v-else>b</p></template>`,
      },
      ref(true),
    )
    expect(container.innerHTML).toBe(`<main><!--[0--><p>a</p><!--]--></main>`)
  })
})

describe('a teleport the server rendered no teleport for', () => {
  test('as the root on another server node', async () => {
    const target = document.createElement('div')
    target.id = 'mismatch-target'
    document.body.appendChild(target)
    const data = ref({ client: true, text: 't' })
    const { container } = await testHydration(
      `<template><div><component :is="data.client ? components.Client : components.Server" /></div><p>sibling</p></template>`,
      {
        Server: '<template><b>plain</b></template>',
        Client:
          '<template><Teleport to="#mismatch-target"><span>{{ data.text }}</span></Teleport></template>',
      },
      data,
      { serverData: ref({ client: false, text: 't' }) },
    )
    expect(container.innerHTML).toBe(
      '<!--[$--><div><!--teleport start--><!--teleport end--></div><p>sibling</p><!--]-->',
    )
    expect(target.textContent).toBe('t')
    expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
    data.value.text = 'u'
    await nextTick()
    expect(target.textContent).toBe('u')
    target.remove()
  })
})

describe('a list in a row the server rendered no row for', () => {
  const row = `<span v-for="j in data.inner">{{ j }}</span><em>end</em>`

  describe.each([
    [
      'a template row',
      `<template v-for="i in data.items" :key="i">${row}</template>`,
    ],
    ['a component row', `<components.Row v-for="i in data.items" :key="i" />`],
  ])('%s', (_, list) => {
    test.each([[[]], [[1]]])('inner rows: %j', async inner => {
      const data = ref({ items: [1], inner })
      const { container } = await testHydration(
        `<template>
          <div>
            ${list}
            <u>tail</u>
          </div>
          <p>outer</p>
        </template>`,
        { Row: `<template>${row}</template>` },
        data,
        { serverData: ref({ items: [], inner }) },
      )
      const div = container.querySelector('div')!
      const tail = div.querySelector('u')!
      expect(div.innerHTML).toBe(
        `<!--[-->${inner.map(i => `<span>${i}</span>`).join('')}<!--for--><em>end</em><!--]--><u>tail</u>`,
      )
      expect(container.textContent).toBe(`${inner.join('')}endtailouter`)
      expect('Hydration node mismatch').toHaveBeenWarned()

      data.value.inner = [2, 3]
      await nextTick()
      expect(div.innerHTML).toBe(
        `<!--[--><span>2</span><span>3</span><!--for--><em>end</em><!--]--><u>tail</u>`,
      )

      data.value.items = []
      await nextTick()
      expect(div.textContent).toBe('tail')

      data.value.items = [1, 2]
      await nextTick()
      expect(div.textContent).toBe('23end23endtail')
      expect(div.querySelector('u')).toBe(tail)
    })
  })
})

describe('text child mismatch (txt)', () => {
  test.each([
    ['element', '<div><span>stale</span></div>'],
    [
      'element w/ empty text',
      '<div><span>stale</span></div>',
      undefined,
      '',
      '<div></div>',
    ],
    ['comment', '<div><!--c--></div>'],
    ['multiple elements', '<div><span>a</span><b>b</b></div>'],
    [
      'fragment range',
      '<div><!--[--><span>a</span><span>b</span><!--]--></div>',
    ],
    ['v-text', '<div><span>stale</span></div>', '<div v-text="data"></div>'],
    [
      'static + dynamic',
      '<div><span>stale</span></div>',
      '<div>prefix {{ data }}</div>',
      'hello',
      '<div>prefix hello</div>',
      '<div>prefix updated</div>',
    ],
    [
      'v-once',
      '<div><span>stale</span></div>',
      '<div v-once>{{ data }}</div>',
      'hello',
      '<div>hello</div>',
      '<div>hello</div>',
    ],
  ])(
    'replaces non-text server child (%s)',
    async (
      _,
      html,
      tpl = '<div>{{ data }}</div>',
      initial = 'hello',
      expected = '<div>hello</div>',
      updated = '<div>updated</div>',
    ) => {
      const data = ref(initial)
      const { container } = await mountWithHydration(html, tpl, data)
      expect(container.innerHTML).toBe(expected)
      expect('Hydration node mismatch').toHaveBeenWarnedTimes(1)
      expect('Hydration text mismatch').not.toHaveBeenWarned()
      expect('Hydration children mismatch').not.toHaveBeenWarned()

      data.value = 'updated'
      await nextTick()
      expect(container.innerHTML).toBe(updated)
    },
  )

  test.each([
    ['matching text', 'foo', false],
    ['mismatched text', 'bar', true],
  ])('trims trailing siblings (%s)', async (_, initial, warnsText) => {
    const data = ref(initial)
    const { container } = await mountWithHydration(
      '<div>foo<span>extra</span></div>',
      '<div>{{ data }}</div>',
      data,
    )
    expect(container.innerHTML).toBe(`<div>${initial}</div>`)
    expect('Hydration children mismatch').toHaveBeenWarnedTimes(1)
    expect('Hydration node mismatch').not.toHaveBeenWarned()
    if (warnsText) expect('Hydration text mismatch').toHaveBeenWarnedTimes(1)
    else expect('Hydration text mismatch').not.toHaveBeenWarned()

    data.value = 'baz'
    await nextTick()
    expect(container.innerHTML).toBe('<div>baz</div>')
  })

  test('empty server element', async () => {
    const empty = ref('')
    const { container: c1 } = await mountWithHydration(
      '<div></div>',
      '<div>{{ data }}</div>',
      empty,
    )
    expect(c1.innerHTML).toBe('<div></div>')
    expect('Hydration node mismatch').not.toHaveBeenWarned()
    expect('Hydration text mismatch').not.toHaveBeenWarned()
    empty.value = 'updated'
    await nextTick()
    expect(c1.innerHTML).toBe('<div>updated</div>')

    const { container: c2 } = await mountWithHydration(
      '<div></div>',
      '<div>{{ data }}</div>',
      ref('hi'),
    )
    expect(c2.innerHTML).toBe('<div>hi</div>')
    expect('Hydration text mismatch').toHaveBeenWarnedTimes(1)
    expect('Hydration node mismatch').not.toHaveBeenWarned()
  })
})

// the server renders a hidden v-show as `display: none` over the display the
// style authored: shown again, the element gets the authored display back
describe('hidden v-show restores the display of a literal style', () => {
  const styles = [
    ['string', `style="display: block"`, 'block'],
    ['object', `:style="{ display: 'inline-flex' }"`, 'inline-flex'],
    ['string priority', `style="display: block !IMPORTANT"`, 'block'],
    ['object priority', `:style="{ display: 'flex !important' }"`, 'flex'],
  ]

  async function assertToggles(el: HTMLElement, data: any, display: string) {
    expect(el.style.display).toBe('none')

    data.value.show = true
    await nextTick()
    expect(el.style.display).toBe(display)

    data.value.show = false
    await nextTick()
    expect(el.style.display).toBe('none')
    expect(`Hydration style mismatch`).not.toHaveBeenWarned()
  }

  test.each(styles)('on a root element: %s', async (_, attr, display) => {
    const data = ref({ show: false })
    const { container } = await testHydration(
      `<template>
        <span ${attr} v-show="data.show">hi</span>
      </template>`,
      {},
      data,
    )
    await assertToggles(container.querySelector('span')!, data, display)
  })

  test.each(styles)('on a nested element: %s', async (_, attr, display) => {
    const data = ref({ show: false })
    const { container } = await testHydration(
      `<template>
        <div>
          <span ${attr} v-show="data.show">hi</span>
        </div>
      </template>`,
      {},
      data,
    )
    await assertToggles(container.querySelector('span')!, data, display)
  })

  test('on a component whose root has a literal style', async () => {
    const data = ref({ show: false })
    const { container } = await testHydration(
      `<template>
        <components.Child v-show="data.show" />
      </template>`,
      {
        Child: `<template>
          <div style="display: flex">x</div>
        </template>`,
      },
      data,
    )
    await assertToggles(container.querySelector('div')!, data, 'flex')
  })
})

// hydrates `innerCode` lazily on a mouseenter on its root, then triggers it
async function hydrateOnMouseenter(
  innerCode: string,
  data: any,
): Promise<HTMLElement> {
  const appCode = `<components.AsyncComp />`
  const SSRAsync = defineAsyncComponent(() =>
    Promise.resolve(compileVaporComponent(innerCode, data, undefined, true)),
  )
  const html = await VueServerRenderer.renderToString(
    runtimeDom.createSSRApp(
      compileVaporComponent(appCode, data, { AsyncComp: SSRAsync }, true),
    ),
  )
  const AsyncComp = defineVaporAsyncComponent({
    loader: () => Promise.resolve(compileVaporComponent(innerCode, data)),
    hydrate: hydrateOnInteraction(['mouseenter']),
  })
  await (AsyncComp as any).__asyncLoader()
  const { container } = await mountWithHydration(html, appCode, data, {
    AsyncComp,
  })
  await new Promise(r => setTimeout(r))
  const el = container.firstElementChild as HTMLElement
  triggerEvent('mouseenter', el)
  await nextTick()
  return el
}

describe('hydration error recovery keeps cursor stack balanced', () => {
  test.each([
    [
      'v-once in nested component',
      `<section><components.Broken /><b>{{ data.a }}</b></section><footer>{{ data.b }}</footer>`,
      `<div v-once><span v-if="true">{{ data.boom() }}</span></div>`,
    ],
    [
      'v-once in root sibling component',
      `<components.Broken /><b>{{ data.a }}</b><footer>{{ data.b }}</footer>`,
      `<div v-once><span v-if="true">{{ data.boom() }}</span></div>`,
    ],
    [
      'dynamic plain element child in nested component',
      `<section><components.Broken /><b>{{ data.a }}</b></section><footer>{{ data.b }}</footer>`,
      `<component :is="'div'"><span v-once>{{ data.boom() }}</span></component>`,
    ],
  ])('uncaught error in hydrating %s', async (_, appCode, brokenCode) => {
    const errors: unknown[] = []
    const ssrData = ref({ a: 'A', b: 'B', boom: () => 'ok' })
    const ssrBroken = compileVaporComponent(
      brokenCode,
      ssrData,
      undefined,
      true,
    )
    const html = await VueServerRenderer.renderToString(
      runtimeDom.createSSRApp(
        compileVaporComponent(appCode, ssrData, { Broken: ssrBroken }, true),
      ),
    )

    const data = ref({
      a: 'A',
      b: 'B',
      boom: () => {
        throw new Error('client boom')
      },
    })
    const Broken = compileVaporComponent(brokenCode, data)
    const App = compileVaporComponent(appCode, data, { Broken })
    const container = document.createElement('div')
    container.innerHTML = html
    document.body.appendChild(container)
    const app = createVaporSSRApp(App)
    app.config.errorHandler = err => errors.push(err)
    app.mount(container)

    expect(errors).toHaveLength(1)
    expect(`returned non-block value`).toHaveBeenWarned()
    expect(container.querySelectorAll('footer')).toHaveLength(1)
    expect(container.querySelector('section footer')).toBeNull()

    data.value.a = 'A2'
    data.value.b = 'B2'
    await nextTick()
    expect(container.querySelector('b')!.textContent).toBe('A2')
    expect(container.querySelector('footer')!.textContent).toBe('B2')
    expect(`hydration cursor`).not.toHaveBeenWarned()
    app.unmount()
  })

  test('uncaught error in hydrating static slot content', async () => {
    const errors: unknown[] = []
    const wrapCode = `<div><slot /></div>`
    const appCode = `<section><components.Wrap><span v-once>{{ data.boom() }}</span></components.Wrap><b>{{ data.a }}</b></section><footer>{{ data.b }}</footer>`
    const ssrData = ref({ a: 'A', b: 'B', boom: () => 'ok' })
    const ssrWrap = compileVaporComponent(wrapCode, ssrData, undefined, true)
    const html = await VueServerRenderer.renderToString(
      runtimeDom.createSSRApp(
        compileVaporComponent(appCode, ssrData, { Wrap: ssrWrap }, true),
      ),
    )

    const data = ref({
      a: 'A',
      b: 'B',
      boom: () => {
        throw new Error('slot boom')
      },
    })
    const Wrap = compileVaporComponent(wrapCode, data)
    const App = compileVaporComponent(appCode, data, { Wrap })
    const container = document.createElement('div')
    container.innerHTML = html
    document.body.appendChild(container)
    const app = createVaporSSRApp(App)
    app.config.errorHandler = err => errors.push(err)
    app.mount(container)

    expect(errors).toHaveLength(1)
    expect(`returned non-block value`).toHaveBeenWarned()
    expect(container.querySelectorAll('footer')).toHaveLength(1)
    expect(container.querySelector('section footer')).toBeNull()

    data.value.a = 'A2'
    data.value.b = 'B2'
    await nextTick()
    expect(container.querySelector('b')!.textContent).toBe('A2')
    expect(container.querySelector('footer')!.textContent).toBe('B2')
    expect(`hydration cursor`).not.toHaveBeenWarned()
    app.unmount()
  })
})
