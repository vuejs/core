import { createPlainElement, createVaporSSRApp } from '../../src'
import { nextTick, reactive, ref } from '@vue/runtime-dom'
import {
  compileVaporComponent,
  formatHtml,
  mountWithHydration,
  setupHydrationTest,
  testHydration,
  triggerEvent,
} from './_helpers'
import { compile } from '../_utils'

setupHydrationTest()

describe('Vapor Mode hydration', () => {
  describe('text', () => {
    test('root text', async () => {
      const { data, container } = await testHydration(`
      <template>{{ data }}</template>
    `)
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`"foo"`)

      data.value = 'bar'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`"bar"`)
    })

    test('consecutive text nodes', async () => {
      const { data, container } = await testHydration(`
      <template>{{ data }}{{ data }}</template>
    `)
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`"foofoo"`)

      data.value = 'bar'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`"barbar"`)
    })

    test('consecutive text nodes with insertion anchor', async () => {
      const { data, container } = await testHydration(`
      <template><span/>{{ data }}{{ data }}<span/></template>
    `)
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[$--><span></span>foofoo<span></span><!--]-->
        "
      `,
      )

      data.value = 'bar'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[$--><span></span>barbar<span></span><!--]-->
        "
      `,
      )
    })

    test('mixed text nodes', async () => {
      const { data, container } = await testHydration(`
      <template>{{ data }}A{{ data }}B{{ data }}</template>
    `)
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"fooAfooBfoo"`,
      )

      data.value = 'bar'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"barAbarBbar"`,
      )
    })

    test('mixed text nodes with insertion anchor', async () => {
      const { data, container } = await testHydration(`
      <template><span/>{{ data }}A{{ data }}B{{ data }}<span/></template>
    `)
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[$--><span></span>fooAfooBfoo<span></span><!--]-->
        "
      `,
      )

      data.value = 'bar'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[$--><span></span>barAbarBbar<span></span><!--]-->
        "
      `,
      )
    })

    test('empty text node', async () => {
      const data = reactive({ txt: '' })
      const { container } = await testHydration(
        `<template><div>{{ data.txt }}</div></template>`,
        undefined,
        data,
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<div></div>"`,
      )

      data.txt = 'foo'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<div>foo</div>"`,
      )
    })

    test('empty text node in slot', async () => {
      const data = reactive({ txt: '' })
      const { container } = await testHydration(
        `<template><components.Child>{{data.txt}}</components.Child></template>`,
        {
          Child: `<template><slot/></template>`,
        },
        data,
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><!--]-->
        "
      `,
      )

      data.txt = 'foo'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[-->foo<!--]-->
        "
      `,
      )
    })

    test('empty text node at root followed by an element', async () => {
      const data = reactive({ txt: '' })
      const { container } = await testHydration(
        `<template>{{ data.txt }}<span>s</span></template>`,
        undefined,
        data,
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[$--><span>s</span><!--]-->
        "
      `,
      )
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()

      data.txt = 'foo'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[$-->foo<span>s</span><!--]-->
        "
      `,
      )
    })

    // #9229 the html parser turns \r\n and \r into \n
    test('text with \\r\\n line breaks', async () => {
      const data = reactive({ txt: 'a\r\nb\rc' })
      const { container } = await testHydration(
        `<template><div>{{ data.txt }}</div><pre>{{ data.txt }}</pre>` +
          `<p v-text="data.txt"></p><textarea :value="data.txt"></textarea></template>`,
        undefined,
        data,
      )
      expect(`mismatch`).not.toHaveBeenWarned()

      data.txt = 'foo'
      await nextTick()
      expect(container.querySelector('div')!.textContent).toBe('foo')
    })
  })

  describe('element', () => {
    test('root comment', async () => {
      const { container } = await testHydration(`
      <template><!----></template>
    `)
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`"<!---->"`)
      expect(`mismatch in <div>`).not.toHaveBeenWarned()
    })

    test('root with mixed element and text', async () => {
      const { container, data } = await testHydration(`
      <template> A<span>{{ data }}</span>{{ data }}</template>
    `)
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[$--> A<span>foo</span>foo<!--]-->
        "
      `,
      )

      data.value = 'bar'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[$--> A<span>bar</span>bar<!--]-->
        "
      `,
      )
    })

    test('empty element', async () => {
      const { container } = await testHydration(`
      <template><div/></template>
    `)
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<div></div>"`,
      )
      expect(`mismatch in <div>`).not.toHaveBeenWarned()
    })

    test('plain element fallback hydrates unresolved lowercase tag', async () => {
      const code = `
      <template>
        <center><span>{{ data }}</span></center>
        <span>after</span>
      </template>
    `
      const { container, data, html } = await testHydration(code)
      expect(formatHtml(html)).toMatchInlineSnapshot(
        `
        "
        <!--[$--><center><span>foo</span></center><span>after</span><!--]-->
        "
      `,
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[$--><center><span>foo</span></center><span>after</span><!--]-->
        "
      `,
      )
      data.value = 'bar'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[$--><center><span>bar</span></center><span>after</span><!--]-->
        "
      `,
      )
      expect(`Failed to resolve component: center`).toHaveBeenWarned()
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()
    })

    test('element with binding and text children', async () => {
      const { container, data } = await testHydration(`
      <template><div :class="data">{{ data }}</div></template>
    `)
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<div class="foo">foo</div>"`,
      )

      data.value = 'bar'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<div class="bar">bar</div>"`,
      )
    })

    test('element with elements children', async () => {
      const { container } = await testHydration(`
      <template>
        <div>
          <span>{{ data }}</span>
          <span :class="data" @click="data = 'bar'"/>
        </div>
      </template>
    `)
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<div><span>foo</span><span class="foo"></span></div>"`,
      )

      // event handler
      triggerEvent('click', container.querySelector('.foo')!)

      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<div><span>bar</span><span class="bar"></span></div>"`,
      )
    })

    test('custom element with children', async () => {
      const { container, data } = await testHydration(
        `<template><div><my-el><span>{{ data }}</span></my-el></div></template>`,
        undefined,
        undefined,
        {
          compilerOptions: { isCustomElement: tag => tag.startsWith('my-') },
        },
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<div><my-el><span>foo</span></my-el></div>"`,
      )
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()

      data.value = 'bar'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<div><my-el><span>bar</span></my-el></div>"`,
      )
    })

    test('custom element with multiple children and a following sibling', async () => {
      const { container, data } = await testHydration(
        `<template><div><my-el><span>{{ data }}</span><i>{{ data }}</i></my-el><b>{{ data }}</b></div></template>`,
        undefined,
        undefined,
        {
          compilerOptions: { isCustomElement: tag => tag.startsWith('my-') },
        },
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<div><my-el><span>foo</span><i>foo</i></my-el><b>foo</b></div>"`,
      )
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()

      data.value = 'bar'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<div><my-el><span>bar</span><i>bar</i></my-el><b>bar</b></div>"`,
      )
    })

    test('custom element with an initially empty text child', async () => {
      const data = ref('')
      const { container } = await testHydration(
        `<template><my-el>{{ data }}</my-el></template>`,
        undefined,
        data,
        {
          compilerOptions: { isCustomElement: tag => tag.startsWith('my-') },
        },
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<my-el></my-el>"`,
      )
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()

      data.value = 'foo'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<my-el>foo</my-el>"`,
      )
    })

    test('custom element with an initially empty text child after another child', async () => {
      const data = ref('')
      const { container } = await testHydration(
        `<template><my-el><b>head</b>{{ data }}</my-el></template>`,
        undefined,
        data,
        {
          compilerOptions: { isCustomElement: tag => tag.startsWith('my-') },
        },
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<my-el><b>head</b></my-el>"`,
      )
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()

      data.value = 'foo'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<my-el><b>head</b>foo</my-el>"`,
      )
    })

    test('custom element rendered by v-for', async () => {
      const { container, data } = await testHydration(
        `<template><div><my-el v-for="i in 2"><span>{{ data }}</span></my-el></div></template>`,
        undefined,
        undefined,
        {
          compilerOptions: { isCustomElement: tag => tag.startsWith('my-') },
        },
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`
        "<div>
        <!--[--><my-el><span>foo</span></my-el><my-el><span>foo</span></my-el><!--]-->
        </div>"
      `)
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()

      data.value = 'bar'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`
        "<div>
        <!--[--><my-el><span>bar</span></my-el><my-el><span>bar</span></my-el><!--]-->
        </div>"
      `)
    })

    test('custom element with a block child before a template child', async () => {
      const { container, data } = await testHydration(
        `<template><my-el><components.Child/><span>{{ data }}</span></my-el></template>`,
        { Child: `<template><b>child</b></template>` },
        undefined,
        {
          compilerOptions: { isCustomElement: tag => tag.startsWith('my-') },
        },
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<my-el><b>child</b><span>foo</span></my-el>"`,
      )
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()

      data.value = 'bar'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<my-el><b>child</b><span>bar</span></my-el>"`,
      )
    })

    test('custom element followed by a root sibling', async () => {
      const { container, data } = await testHydration(
        `<template><my-el><span>{{ data }}</span></my-el><div>{{ data }}</div></template>`,
        undefined,
        undefined,
        {
          compilerOptions: { isCustomElement: tag => tag.startsWith('my-') },
        },
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`
        "
        <!--[$--><my-el><span>foo</span></my-el><div>foo</div><!--]-->
        "
      `)
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()

      data.value = 'bar'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`
        "
        <!--[$--><my-el><span>bar</span></my-el><div>bar</div><!--]-->
        "
      `)
    })

    test('custom element with an initially empty text child before another child', async () => {
      const { container, data } = await testHydration(
        `<template><my-el>{{ data }}<b>tail</b></my-el></template>`,
        undefined,
        ref(''),
        {
          compilerOptions: { isCustomElement: tag => tag.startsWith('my-') },
        },
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<my-el><b>tail</b></my-el>"`,
      )
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()

      data.value = 'bar'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `"<my-el>bar<b>tail</b></my-el>"`,
      )
    })

    test('custom element with a v-for child before an initially empty text child', async () => {
      const { container, data } = await testHydration(
        `<template><my-el><span v-for="i in 2">{{ i }}</span>{{ data }}</my-el></template>`,
        undefined,
        ref(''),
        {
          compilerOptions: { isCustomElement: tag => tag.startsWith('my-') },
        },
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`
        "<my-el>
        <!--[--><span>1</span><span>2</span><!--]-->
        </my-el>"
      `)
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()

      data.value = 'bar'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`
        "<my-el>
        <!--[--><span>1</span><span>2</span><!--]-->
        bar</my-el>"
      `)
    })

    test('element with ref', async () => {
      const { data, container } = await testHydration(
        `<template>
          <div ref="data">hi</div>
        </template>
      `,
        {},
        ref(null),
      )

      expect(data.value).toBe(container.firstChild)
    })

    test.each([
      [
        'root',
        `<component
          :is="'input'"
          :ref="data.record"
        />`,
      ],
      [
        'v-if',
        `<component
          v-if="data.show"
          :is="'input'"
          :ref="data.record"
        />`,
      ],
    ])('dynamic component with function ref (%s)', async (_, content) => {
      const calls: (Node | null)[] = []
      const data = ref({
        show: true,
        record: (el: Node | null) => calls.push(el),
      })
      const { container } = await testHydration(
        `<template>
          ${content}
        </template>`,
        {},
        data,
      )
      expect(calls).toEqual([container.querySelector('input')])
    })
  })

  describe('force hydrate prop', async () => {
    test('force hydrate prop with `.prop` modifier', async () => {
      const { container } = await mountWithHydration(
        '<input type="checkbox">',
        `<input type="checkbox" .indeterminate="true"/>`,
      )
      expect((container.firstChild! as any).indeterminate).toBe(true)
    })

    test('force hydrate input v-model with non-string value bindings', async () => {
      const { container } = await mountWithHydration(
        '<input type="checkbox" value="true">',
        `<input type="checkbox" :true-value="true"/>`,
      )
      expect((container.firstChild as any)._trueValue).toBe(true)
    })

    test('force hydrate checkbox with indeterminate', async () => {
      const { container } = await mountWithHydration(
        '<input type="checkbox" indeterminate/>',
        `<input type="checkbox" :indeterminate="true"/>`,
      )
      expect((container.firstChild! as any).indeterminate).toBe(true)
    })

    test('force hydrate select option with non-string value bindings', async () => {
      const { container } = await mountWithHydration(
        '<select><option value="true">ok</option></select>',
        `<select><option :value="true">ok</option></select>`,
      )
      expect((container.firstChild!.firstChild as any)._value).toBe(true)
    })

    test('force hydrate select option with number value bindings', async () => {
      const { container } = await mountWithHydration(
        '<select><option value="1">ok</option></select>',
        `<select><option :value="1">ok</option></select>`,
      )
      expect((container.firstChild!.firstChild as any)._value).toBe(1)
    })

    test('force hydrate input v-model with number value bindings', async () => {
      const { container } = await mountWithHydration(
        '<input type="checkbox">',
        `<input type="checkbox" :true-value="1" :false-value="0"/>`,
      )
      expect((container.firstChild as any)._trueValue).toBe(1)
      expect((container.firstChild as any)._falseValue).toBe(0)
    })

    test('force hydrate input v-model with static value attributes', async () => {
      const { container } = await mountWithHydration(
        '<input type="checkbox">',
        `<input type="checkbox" true-value="yes" false-value="no"/>`,
      )
      const input = container.firstChild as HTMLInputElement
      expect((input as any)._trueValue).toBe('yes')
      expect((input as any)._falseValue).toBe('no')
      // written like vdom's forcePatch of value-like keys on an input
      expect(input.getAttribute('true-value')).toBe('yes')
      expect(input.getAttribute('false-value')).toBe('no')
    })

    test('checkbox v-model with static value attributes toggles after hydration', async () => {
      const { container, data } = await testHydration(
        `<template><div><input type="checkbox" v-model="data" true-value="yes" false-value="no"></div></template>`,
        undefined,
        ref('yes'),
      )
      const input = container.querySelector('input')!
      expect(input.checked).toBe(true)

      input.checked = false
      triggerEvent('change', input)
      await nextTick()
      expect(data.value).toBe('no')
    })

    test('checkbox v-model with number value bindings toggles after hydration', async () => {
      const { container, data } = await testHydration(
        `<template><div><input type="checkbox" v-model="data" :true-value="1" :false-value="0"></div></template>`,
        undefined,
        ref(1),
      )
      const input = container.querySelector('input')!
      expect(input.checked).toBe(true)

      input.checked = false
      triggerEvent('change', input)
      await nextTick()
      expect(data.value).toBe(0)
    })

    test('select v-model with number option values after hydration', async () => {
      const { container, data } = await testHydration(
        `<template><div><select v-model="data"><option :value="1">a</option><option :value="2">b</option></select></div></template>`,
        undefined,
        ref(1),
      )
      const select = container.querySelector('select')!
      expect(select.selectedIndex).toBe(0)

      select.selectedIndex = 1
      triggerEvent('change', select)
      await nextTick()
      expect(data.value).toBe(2)
    })

    test('select multiple v-model with number option values after hydration', async () => {
      const { container, data } = await testHydration(
        `<template><div><select multiple v-model="data"><option :value="1">a</option><option :value="2">b</option></select></div></template>`,
        undefined,
        ref([1]),
      )
      const select = container.querySelector('select')!
      expect(select.options[0].selected).toBe(true)
      expect(select.options[1].selected).toBe(false)

      select.options[1].selected = true
      triggerEvent('change', select)
      await nextTick()
      expect(data.value).toEqual([1, 2])
    })

    test('force hydrate v-bind with .prop modifiers', async () => {
      const { container } = await mountWithHydration(
        '<div .foo="true"/>',
        `<div v-bind="data"/>`,
        ref({ '.foo': true }),
      )
      expect((container.firstChild! as any).foo).toBe(true)
    })

    test('force hydrate custom element with dynamic props', () => {
      class MyElement extends HTMLElement {
        foo = ''
        constructor() {
          super()
        }
      }
      customElements.define('my-element-7203', MyElement)

      const msg = ref('bar')
      const container = document.createElement('div')
      container.innerHTML = '<my-element-7203></my-element-7203>'
      const app = createVaporSSRApp({
        setup() {
          return createPlainElement('my-element-7203', () => ({
            foo: msg.value,
          }))
        },
      })
      app.mount(container)
      expect((container.firstChild as any).foo).toBe(msg.value)
    })
  })

  test('empty interpolation before a multi-root component', async () => {
    const data = reactive({ txt: '' })
    const { container, html } = await testHydration(
      `<template>{{ data.txt }}<components.Child /></template>`,
      { Child: `<template>child<span>suffix</span></template>` },
      data,
    )

    expect(container.innerHTML).toBe(html)
    const text = container.childNodes[1]
    const childText = container.childNodes[3]
    expect(text.nodeType).toBe(3)
    expect(text.nodeValue).toBe('')
    expect(childText.nodeValue).toBe('child')
    expect(`Hydration node mismatch`).not.toHaveBeenWarned()
    expect(`Hydration text mismatch`).not.toHaveBeenWarned()

    data.txt = 'prefix'
    await nextTick()
    expect(container.innerHTML).toBe(
      '<!--[$-->prefix<!--[$-->child<span>suffix</span><!--]--><!--]-->',
    )
    expect(container.childNodes[1]).toBe(text)
    expect(container.childNodes[3]).toBe(childText)

    data.txt = ''
    await nextTick()
    expect(container.innerHTML).toBe(html)
  })

  test.each([
    ['{{ data.txt }}<br>', 0, 'foo<br>', '<br>'],
    ['<br>{{ data.txt }}', 1, '<br>foo', '<br>'],
    ['<br><br>{{ data.txt }}', 2, '<br><br>foo', '<br><br>'],
  ])(
    'empty interpolation among element children: %s',
    async (template, index, updated, initial) => {
      const data = reactive({ txt: '' })
      const { container, html } = await testHydration(
        `<template><p>${template}</p></template>`,
        {},
        data,
      )

      expect(html).toBe(`<p>${initial}</p>`)
      expect(container.innerHTML).toBe(html)
      const p = container.firstChild!
      const text = p.childNodes[index]
      const br = container.querySelector('br')
      expect(text.nodeType).toBe(3)
      expect(text.nodeValue).toBe('')
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()
      expect(`Hydration text mismatch`).not.toHaveBeenWarned()

      data.txt = 'foo'
      await nextTick()
      expect(container.innerHTML).toBe(`<p>${updated}</p>`)
      expect(p.childNodes[index]).toBe(text)
      expect(container.querySelector('br')).toBe(br)

      data.txt = ''
      await nextTick()
      expect(container.innerHTML).toBe(html)
      expect(p.childNodes[index]).toBe(text)
    },
  )

  test('empty text positions preserve nested sibling references', async () => {
    const data = reactive({ before: '', after: '', title: 'one' })
    const { container, html } = await testHydration(
      `<template><div>
        <p><i/>{{ data.before }}<b :title="data.title"/>{{ data.after }}</p>
        <p><i/>{{ data.before }}<b :title="data.title"/>{{ data.after }}</p>
      </div></template>`,
      {},
      data,
    )

    expect(container.innerHTML).toBe(html)
    const parents = Array.from(container.querySelectorAll('p'))
    const children = parents.map(p => Array.from(p.childNodes))
    for (const nodes of children) {
      expect(nodes.map(n => n.nodeType)).toEqual([1, 3, 1, 3])
    }

    data.before = 'before'
    data.after = 'after'
    data.title = 'two'
    await nextTick()
    for (const [index, p] of parents.entries()) {
      expect(p.innerHTML).toBe('<i></i>before<b title="two"></b>after')
      children[index].forEach((child, i) => {
        expect(p.childNodes[i]).toBe(child)
      })
    }

    data.before = data.after = ''
    data.title = 'one'
    await nextTick()
    expect(container.innerHTML).toBe(html)
    expect(`Hydration node mismatch`).not.toHaveBeenWarned()
    expect(`Hydration text mismatch`).not.toHaveBeenWarned()
  })

  // the compiler drops the leading newline of <pre> per the html spec, and so
  // does the parser reading the server output, so the empty text node it
  // leaves behind must not shift the children after it
  test.each([
    ['<pre>\n<b>{{ data.txt }}</b></pre>', '<pre><b>foo</b></pre>'],
    [
      '<pre>\n<code>{{ data.txt }}</code>\n</pre>',
      '<pre><code>foo</code>\n</pre>',
    ],
    ['<pre>\n<b>{{ data.txt }}</b><i/></pre>', '<pre><b>foo</b><i></i></pre>'],
    [
      '<div><pre>\n<b>{{ data.txt }}</b></pre><i>{{ data.txt }}</i></div>',
      '<div><pre><b>foo</b></pre><i>foo</i></div>',
    ],
    [`<div>{{ '' }}<b>{{ data.txt }}</b></div>`, '<div><b>foo</b></div>'],
  ])('empty child among element children: %s', async (template, expected) => {
    const data = reactive({ txt: 'foo' })
    const { container, html } = await testHydration(
      `<template>${template}</template>`,
      {},
      data,
    )

    expect(html).toBe(expected)
    expect(container.innerHTML).toBe(html)

    data.txt = 'bar'
    await nextTick()
    expect(container.innerHTML).toBe(expected.replace(/foo/g, 'bar'))
    expect(`Hydration node mismatch`).not.toHaveBeenWarned()
    expect(`Hydration children mismatch`).not.toHaveBeenWarned()
    expect(`Hydration text mismatch`).not.toHaveBeenWarned()
  })

  test.each([
    [
      '<b v-if="data.show">{{ data.txt }}</b>',
      '<pre><b>foo</b></pre>',
      '<pre><b>foo</b></pre>',
      '<pre><b>bar</b></pre>',
    ],
    [
      '<b v-for="i in data.list" :key="i">{{ data.txt }}</b>',
      '<pre><!--[--><b>foo</b><!--]--></pre>',
      '<pre><!--[--><b>foo</b><!--]--></pre>',
      '<pre><!--[--><b>bar</b><!--]--></pre>',
    ],
  ])(
    'block as the first child after a dropped newline: %s',
    async (block, ssr, hydrated, updated) => {
      const data = reactive({ txt: 'foo', show: true, list: [1] })
      const { container, html } = await testHydration(
        `<template><pre>\n${block}</pre></template>`,
        {},
        data,
      )

      expect(html).toBe(ssr)
      expect(container.innerHTML).toBe(hydrated)

      data.txt = 'bar'
      await nextTick()
      expect(container.innerHTML).toBe(updated)
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()
      expect(`Hydration children mismatch`).not.toHaveBeenWarned()
    },
  )

  // A child that renders nothing takes no logical unit in the server output
  // either, so a block appended after it has to start one unit earlier than
  // the child count suggests - otherwise hydration walks off the end.
  test('block after a child that renders nothing', async () => {
    const data = reactive({ txt: 'foo', list: [1, 2] })
    const { container, html } = await testHydration(
      `<template><div><b>{{ data.txt }}</b>{{ '' }}<i v-for="i in data.list">x</i></div></template>`,
      {},
      data,
    )

    expect(html).toBe('<div><b>foo</b><!--[--><i>x</i><i>x</i><!--]--></div>')
    expect(container.innerHTML).toBe(html)

    data.txt = 'bar'
    await nextTick()
    expect(container.innerHTML).toBe(
      '<div><b>bar</b><!--[--><i>x</i><i>x</i><!--]--></div>',
    )
    expect(`Hydration node mismatch`).not.toHaveBeenWarned()
    expect(`Hydration children mismatch`).not.toHaveBeenWarned()
  })

  // the server markup cannot carry a dom property, so a `.prop` binding has to
  // be written on the client, as vdom does (runtime-core/src/hydration.ts)
  describe('.prop binding', () => {
    test('writes the dom property', async () => {
      const data = reactive({ n: 1 })
      const { container } = await testHydration(
        `<template><div :payload.prop="data.n"></div></template>`,
        {},
        data,
      )

      const el = container.firstChild as any
      expect(el.payload).toBe(1)

      data.n = 2
      await nextTick()
      expect(el.payload).toBe(2)
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()
    })

    test('writes the value property', async () => {
      const data = reactive({ txt: 'foo' })
      const { container } = await testHydration(
        `<template><div :value.prop="data.txt"></div></template>`,
        {},
        data,
      )

      const el = container.firstChild as any
      expect(el.value).toBe('foo')

      data.txt = 'bar'
      await nextTick()
      expect(el.value).toBe('bar')
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()
    })
  })

  // the server can only render `value` as an attribute, which a <select>
  // ignores, so the binding has to select its option on the client
  test('select value binding', async () => {
    const data = reactive({ v: 'b' })
    const { container } = await testHydration(
      `<template><select :value="data.v"><option value="a">a</option><option value="b">b</option></select></template>`,
      {},
      data,
    )

    const el = container.firstChild as HTMLSelectElement
    expect(el.value).toBe('b')

    data.v = 'a'
    await nextTick()
    expect(el.value).toBe('a')
    expect(`Hydration node mismatch`).not.toHaveBeenWarned()
  })

  test('select value binding with only a disabled placeholder', async () => {
    const data = reactive({ v: '' })
    const { container } = await testHydration(
      `<template><select :value="data.v"><option value="" disabled>Choose</option></select></template>`,
      {},
      data,
    )

    const el = container.firstChild as HTMLSelectElement
    expect(el.selectedIndex).toBe(0)
    expect(`Hydration node mismatch`).not.toHaveBeenWarned()
  })

  test.each([
    [
      'v-bind object',
      `<select v-bind="data.field"><option value="a">a</option><option value="b">b</option></select>`,
    ],
    [
      'fallthrough attrs',
      `<components.BaseSelect :value="data.field.value"><option value="a">a</option><option value="b">b</option></components.BaseSelect>`,
    ],
  ])('select value from %s', async (_, template) => {
    const data = reactive({ field: { name: 'lang', value: 'b' } })
    const { container } = await testHydration(
      `<template>${template}</template>`,
      { BaseSelect: `<template><select><slot /></select></template>` },
      data,
    )

    const el = container.querySelector('select')!
    expect(el.value).toBe('b')

    data.field.value = 'a'
    await nextTick()
    expect(el.value).toBe('a')
    expect(`Hydration node mismatch`).not.toHaveBeenWarned()
  })

  // a camelCase aria key compiles to a direct dom property write, which vdom
  // also performs during hydration; the lowercased `arialabel` is what the
  // server renders for it
  test('aria property binding', async () => {
    const data = reactive({ label: 'foo' })
    const { container, html } = await testHydration(
      `<template><div :ariaLabel="data.label"></div></template>`,
      {},
      data,
    )

    expect(html).toBe('<div arialabel="foo"></div>')
    const el = container.firstChild as HTMLElement
    expect(el.getAttribute('aria-label')).toBe('foo')

    data.label = 'bar'
    await nextTick()
    expect(el.getAttribute('aria-label')).toBe('bar')
    expect(`Hydration node mismatch`).not.toHaveBeenWarned()
  })

  // #11372
  test('object style value tracking in prod', async () => {
    __DEV__ = false
    try {
      const data = reactive({ sty: { color: 'red' } })
      // both the template root and a nested element
      const { container } = await testHydration(
        `<template><div :style="data.sty"><span :style="data.sty"></span></div></template>`,
        {},
        data,
      )
      expect(container.innerHTML).toBe(
        '<div style="color:red;"><span style="color:red;"></span></div>',
      )

      data.sty.color = 'green'
      await nextTick()
      expect(container.innerHTML).toBe(
        '<div style="color: green;"><span style="color: green;"></span></div>',
      )
    } finally {
      __DEV__ = true
    }
  })

  // vdom writes every static-key binding during hydration (`dynamicProps`),
  // whether the compiler routes it to a property setter, to `setProp`, or
  // merges it with a spread; keys that only come from a spread stay untouched,
  // except for the value of a select
  describe('static key bindings', () => {
    test('non-reflected property through setProp', async () => {
      const data = reactive({ idx: 1 })
      const { container } = await testHydration(
        `<template><select :selectedIndex="data.idx"><option>a</option><option>b</option></select></template>`,
        {},
        data,
      )

      const el = container.firstChild as HTMLSelectElement
      expect(el.selectedIndex).toBe(1)

      data.idx = 0
      await nextTick()
      expect(el.selectedIndex).toBe(0)
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()
    })

    test('unchanged resource url is not re-assigned', async () => {
      const data = reactive({ src: '/a.png' })
      const setSrc = vi.spyOn(HTMLImageElement.prototype, 'src', 'set')
      const { container } = await testHydration(
        `<template><img :src="data.src"></template>`,
        {},
        data,
      )

      expect(setSrc).not.toHaveBeenCalled()

      data.src = '/b.png'
      await nextTick()
      expect(setSrc).toHaveBeenCalledTimes(1)
      expect((container.firstChild as Element).getAttribute('src')).toBe(
        '/b.png',
      )
      setSrc.mockRestore()
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()
    })

    test('merged with a spread', async () => {
      const data = reactive({ v: 'b', idx: 1, label: 'foo', attrs: {} })
      const { container } = await testHydration(
        `<template><div>` +
          `<select :value="data.v" v-bind="data.attrs"><option value="a">a</option><option value="b">b</option></select>` +
          `<select :selectedIndex="data.idx" v-bind="data.attrs"><option>a</option><option>b</option></select>` +
          `<span :ariaLabel="data.label" v-bind="data.attrs"></span>` +
          `</div></template>`,
        {},
        data,
      )

      const [byValue, byIndex] = Array.from(
        container.querySelectorAll('select'),
      )
      const span = container.querySelector('span')!
      expect(byValue.value).toBe('b')
      expect(byIndex.selectedIndex).toBe(1)
      expect(span.getAttribute('aria-label')).toBe('foo')

      data.v = 'a'
      data.idx = 0
      data.label = 'bar'
      await nextTick()
      expect(byValue.value).toBe('a')
      expect(byIndex.selectedIndex).toBe(0)
      expect(span.getAttribute('aria-label')).toBe('bar')
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()
    })

    test('key that only comes from a spread is left alone', async () => {
      const data = reactive({
        attrs: { selectedIndex: 1, 'data-foo': 'client' },
      })
      const { container } = await testHydration(
        `<template><select v-bind="data.attrs"><option value="a">a</option><option value="b">b</option></select></template>`,
        {},
        data,
        {
          serverData: reactive({
            attrs: { selectedIndex: 1, 'data-foo': 'server' },
          }),
        },
      )

      const el = container.firstChild as HTMLSelectElement
      expect(el.selectedIndex).toBe(0)
      expect(el.getAttribute('data-foo')).toBe('server')
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()
    })

    test('mismatched attribute through setAttr takes the client value', async () => {
      const data = reactive({ v: 'client' })
      const { container } = await testHydration(
        `<template><div :spellcheck="data.v" :data-foo="data.v"></div></template>`,
        {},
        data,
        { serverData: reactive({ v: 'server' }) },
      )

      const el = container.firstChild as HTMLElement
      expect(el.getAttribute('spellcheck')).toBe('client')
      expect(el.getAttribute('data-foo')).toBe('client')
      expect(`Hydration attribute mismatch`).toHaveBeenWarned()
    })

    test('mismatched attribute through setAttr removes server attr on undefined', async () => {
      const data = reactive<{ v?: string; ro?: boolean }>({
        v: undefined,
        ro: undefined,
      })
      const { container } = await testHydration(
        `<template><input :data-foo="data.v" :readonly="data.ro" /></template>`,
        {},
        data,
        { serverData: reactive({ v: 'server', ro: true }) },
      )

      const el = container.firstChild as HTMLInputElement
      expect(el.hasAttribute('data-foo')).toBe(false)
      expect(el.hasAttribute('readonly')).toBe(false)
      expect(`Hydration attribute mismatch`).toHaveBeenWarned()

      data.v = 'updated'
      await nextTick()
      expect(el.getAttribute('data-foo')).toBe('updated')
    })

    test('.attr merged with a spread', async () => {
      const data = reactive({ v: 'client', attrs: {} })
      const { container } = await testHydration(
        `<template><div :spellcheck.attr="data.v" v-bind="data.attrs"></div></template>`,
        {},
        data,
        { serverData: reactive({ v: 'server', attrs: {} }) },
      )

      expect(
        (container.firstChild as HTMLElement).getAttribute('spellcheck'),
      ).toBe('client')
      expect(`Hydration attribute mismatch`).toHaveBeenWarned()
    })

    // vdom does not list a constant in dynamicProps, so it is not re-applied
    test('dynamic element constant attribute is left alone', async () => {
      const { container } = await testHydration(
        `<template><component :is="'select'" selectedIndex="1"><option>a</option><option>b</option></component></template>`,
      )

      expect(container.querySelector('select')!.selectedIndex).toBe(0)
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()
    })

    // a static key group placed after the spread lives inside rawProps.$
    test('dynamic element', async () => {
      const data = reactive({ v: 'b', attrs: {} })
      const { container } = await testHydration(
        `<template><div>` +
          `<component :is="'select'" :value="data.v" v-bind="data.attrs"><option value="a">a</option><option value="b">b</option></component>` +
          `<component :is="'select'" v-bind="data.attrs" :value="data.v"><option value="a">a</option><option value="b">b</option></component>` +
          `</div></template>`,
        {},
        data,
      )

      const [before, after] = Array.from(container.querySelectorAll('select'))
      expect(before.value).toBe('b')
      expect(after.value).toBe('b')

      data.v = 'a'
      await nextTick()
      expect(before.value).toBe('a')
      expect(after.value).toBe('a')
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()
    })

    test('dynamic element key that only comes from a spread is left alone', async () => {
      const data = reactive({
        attrs: { selectedIndex: 1, 'data-foo': 'client' },
        html: { innerHTML: '<span>client</span>' },
      })
      const { container } = await testHydration(
        `<template><div>` +
          `<component :is="'select'" v-bind="data.attrs"><option value="a">a</option><option value="b">b</option></component>` +
          `<component :is="'div'" v-bind="data.html" />` +
          `</div></template>`,
        {},
        data,
        {
          serverData: reactive({
            attrs: { selectedIndex: 1, 'data-foo': 'server' },
            html: { innerHTML: '<span>server</span>' },
          }),
        },
      )

      const sel = container.querySelector('select')!
      expect(sel.selectedIndex).toBe(0)
      expect(sel.getAttribute('data-foo')).toBe('server')
      const innerDiv = container.firstChild!.childNodes[1] as HTMLElement
      expect(innerDiv.innerHTML).toBe('<span>server</span>')
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()
    })

    test('dynamic element constant attribute alongside dynamic binding is left alone', async () => {
      const data = reactive({ x: 'client', cls: 'a' })
      const { container } = await testHydration(
        `<template><div>` +
          `<component :is="'select'" selectedIndex="1" :data-x="data.x"><option value="a">a</option><option value="b">b</option></component>` +
          `<component :is="'select'" selectedIndex="1" :class="data.cls"><option value="a">a</option><option value="b">b</option></component>` +
          `</div></template>`,
        {},
        data,
        { serverData: reactive({ x: 'server', cls: 'a' }) },
      )

      const [withAttr, withClass] = Array.from(
        container.querySelectorAll('select'),
      )
      expect(withAttr.selectedIndex).toBe(0)
      expect(withAttr.getAttribute('data-x')).toBe('client')
      expect(withClass.selectedIndex).toBe(0)
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()
    })
  })

  // vdom force patches innerHTML / textContent like any other static key
  // binding, so the client content replaces the server content
  describe('innerHTML / textContent bindings', () => {
    test.each([
      ['v-html', `<div v-html="data.v"></div>`, '<b>s</b>', '<b>c</b>'],
      ['.prop', `<div :innerHTML.prop="data.v"></div>`, '<b>s</b>', '<b>c</b>'],
      [':textContent', `<div :textContent="data.v"></div>`, 's', 'c'],
      [
        'merged with a spread',
        `<div :innerHTML="data.v" v-bind="data.attrs"></div>`,
        '<b>s</b>',
        '<b>c</b>',
      ],
    ])('%s takes the client content', async (_, el, server, client) => {
      const { container } = await testHydration(
        `<template><div>${el}</div></template>`,
        {},
        reactive({ v: client, attrs: {} }),
        { serverData: reactive({ v: server, attrs: {} }) },
      )

      expect((container.firstChild!.firstChild as HTMLElement).innerHTML).toBe(
        client,
      )
      if (el.includes('textContent')) {
        expect(`Hydration text content mismatch`).toHaveBeenWarned()
      }
    })

    test.each([
      ['v-html', `<div v-html="data"></div>`, '<b>s</b>'],
      ['.prop', `<div :innerHTML.prop="data"></div>`, '<b>s</b>'],
      ['v-text', `<div v-text="data"></div>`, 's'],
    ])('%s keeps matching server content', async (_, el, content) => {
      const container = document.createElement('div')
      container.innerHTML = `<div><div>${content}</div></div>`
      const child = container.firstChild!.firstChild!.firstChild!
      const onClick = vi.fn()
      child.addEventListener('click', onClick)
      const data = ref(content)
      const comp = compile(`<template><div>${el}</div></template>`, data)
      createVaporSSRApp(comp).mount(container)

      expect(container.firstChild!.firstChild!.firstChild).toBe(child)
      child.dispatchEvent(new Event('click'))
      expect(onClick).toHaveBeenCalledOnce()

      data.value = 'c'
      await nextTick()
      expect(container.innerHTML).toBe('<div><div>c</div></div>')
    })

    // vdom force patches every key on a custom element, spread keys included
    test('spread key on a custom element takes the client content', async () => {
      const container = document.createElement('div')
      container.innerHTML =
        '<div><my-box>server</my-box><my-box>server</my-box></div>'
      const comp = compile(
        `<template><div><my-box v-bind="data.a"></my-box><my-box v-bind="data.b"></my-box></div></template>`,
        ref({
          a: { textContent: 'client' },
          b: { innerHTML: '<b>client</b>' },
        }),
        {},
        { compilerOptions: { isCustomElement: tag => tag.startsWith('my-') } },
      )
      createVaporSSRApp(comp).mount(container)

      expect(container.innerHTML).toBe(
        '<div><my-box>client</my-box><my-box><b>client</b></my-box></div>',
      )
      expect(`Hydration text content mismatch`).toHaveBeenWarned()
    })

    test('empty client content clears the server content', async () => {
      const { container } = await testHydration(
        `<template><div><div v-html="data.v"></div></div></template>`,
        {},
        reactive({ v: '' }),
        { serverData: reactive({ v: '<svg></svg>' }) },
      )

      expect(container.innerHTML).toBe('<div><div></div></div>')
    })
  })

  test('update after hydration removes the server checked attribute', async () => {
    const { container, data } = await testHydration(
      `<template><div><input type="checkbox" :checked="data"></div></template>`,
      undefined,
      ref(true),
    )
    expect(container.innerHTML).toBe(
      '<div><input type="checkbox" checked=""></div>',
    )

    data.value = false
    await nextTick()
    expect(container.innerHTML).toBe('<div><input type="checkbox"></div>')
  })

  test.each([true, false])(
    'select v-model re-syncs when options change after hydration (vapor app: %s)',
    async isVaporApp => {
      const { container, data } = await testHydration(
        `<script setup>const data = _data</script>` +
          `<template><div><select v-model="data.v"><option v-for="o in data.opts" :value="o">{{ o }}</option></select></div></template>`,
        undefined,
        reactive({ v: 'c', opts: ['a', 'b'] }),
        { isVaporApp },
      )
      const select = container.querySelector('select')!
      expect(select.selectedIndex).toBe(-1)

      data.opts.push('c')
      await nextTick()
      expect(select.selectedIndex).toBe(2)
    },
  )

  test.each([true, false])(
    'checkbox v-model tracks value changes after hydration (vapor app: %s)',
    async isVaporApp => {
      const { container, data } = await testHydration(
        `<script setup>const data = _data</script>` +
          `<template><div><input v-for="(item, index) in data.items" :key="index" type="checkbox" v-model="data.selected" :value="item"></div></template>`,
        undefined,
        reactive({ items: [1, 2], selected: [1] }),
        { isVaporApp },
      )
      const inputs = Array.from(container.querySelectorAll('input'))
      expect(inputs.map(input => input.checked)).toEqual([true, false])

      data.items = [3, 1]
      await nextTick()
      expect(inputs.map(input => input.checked)).toEqual([false, true])
    },
  )

  test('stops model effects when a hydrated conditional branch is removed', async () => {
    for (const isVaporApp of [false, true]) {
      const { container, data, app } = await testHydration(
        `<script setup>const data = _data</script><template><div><input v-if="data.form" type="checkbox" v-model="data.form.selected" :value="1"></div></template>`,
        undefined,
        reactive({ form: { selected: [1] } }),
        { isVaporApp },
      )
      await nextTick()
      expect(container.querySelector('input')!.checked).toBe(true)
      data.form = null
      await nextTick()
      expect(container.querySelector('input')).toBe(null)
      app.unmount()
    }
  })

  test.each(['null', 'undefined', 'function'])(
    'restores a native %s handler after hydration like vdom',
    async initialType => {
      for (const isVaporApp of [false, true]) {
        const initial =
          initialType === 'function'
            ? vi.fn()
            : initialType === 'null'
              ? null
              : undefined
        const { container, data, app } = await testHydration(
          `<script setup>const data = _data</script><template><button :onclick="data"></button></template>`,
          undefined,
          ref(initial),
          { isVaporApp },
        )
        const button = container.querySelector('button')!
        expect(button.onclick).toBe(initial ?? null)

        data.value = "this.setAttribute('fired', 'yes')"
        await nextTick()
        button.click()
        expect(button.getAttribute('fired')).toBe('yes')
        button.removeAttribute('fired')

        data.value = initial
        await nextTick()
        expect(button.onclick).toBe(initial ?? null)
        button.click()
        expect(button.hasAttribute('fired')).toBe(false)
        if (initial) expect(initial).toHaveBeenCalledTimes(1)
        app.unmount()
      }
    },
  )

  test.each([':value="data.v"', 'v-bind="data.attrs"'])(
    'reapplies select value after hydrated options update (%s)',
    async binding => {
      const { container, data, app } = await testHydration(
        `<template><select ${binding}><option v-for="o in data.opts" :value="o">{{ o }}</option></select></template>`,
        undefined,
        reactive({ v: 'b', attrs: { value: 'b' }, opts: [] as string[] }),
      )
      const select = container.querySelector('select')!
      expect(select.value).toBe('')
      data.opts = ['a', 'b']
      await nextTick()
      expect(select.value).toBe('b')
      data.v = data.attrs.value = 'd'
      data.opts = ['c', 'd']
      await nextTick()
      expect(select.value).toBe('d')
      app.unmount()
    },
  )

  test.each([
    [undefined, 'a'],
    ['a', undefined],
  ])(
    'syncs server-checked radios to the client model (%s -> %s)',
    async (serverValue, clientValue) => {
      for (const isVaporApp of [false, true]) {
        const { container, app } = await testHydration(
          `<script setup>const data = _data</script>` +
            `<template><div><input type="radio" v-model="data" :value="undefined"><input type="radio" v-model="data" value="a"></div></template>`,
          undefined,
          ref(clientValue),
          { isVaporApp, serverData: ref(serverValue) },
        )
        await nextTick()
        const inputs = Array.from(container.querySelectorAll('input'))
        expect(inputs.map(input => input.checked)).toEqual([
          clientValue === undefined,
          clientValue === 'a',
        ])
        app.unmount()
      }
    },
  )

  // a radio recreated on a mismatch inside a hydrated element mounts like on
  // the client: the template's checked wins over the unmatched model
  test('keeps a template-checked radio recreated on a mismatch', async () => {
    const container = document.createElement('div')
    container.innerHTML = '<my-el><span></span></my-el>'
    document.body.appendChild(container)
    const comp = compile(
      `<template><my-el><input type="radio" checked v-model="data" value="a"></my-el></template>`,
      ref(),
      {},
      { compilerOptions: { isCustomElement: tag => tag === 'my-el' } },
    )
    createVaporSSRApp(comp).mount(container)
    await nextTick()
    expect(container.querySelector('input')!.checked).toBe(true)
    expect(`Hydration node mismatch`).toHaveBeenWarned()
  })

  test('syncs an adopted radio to the client model when a later root mismatches', async () => {
    const container = document.createElement('div')
    container.innerHTML =
      '<!--[$--><input type="radio" checked value="a"><div></div><!--]-->'
    document.body.appendChild(container)
    const input = container.querySelector('input')!
    const comp = compile(
      `<template><input type="radio" v-model="data" value="a"><span></span></template>`,
      ref('b'),
    )
    createVaporSSRApp(comp).mount(container)
    await nextTick()
    expect(container.querySelector('input')).toBe(input)
    expect(input.checked).toBe(false)
    expect(`Hydration node mismatch`).toHaveBeenWarned()
  })

  // like vdom, text typed before hydration is assigned to the model instead
  // of being overwritten by the server value
  test.each([
    ['input', '<input value="server">'],
    ['textarea', '<textarea>server</textarea>'],
  ])('keeps %s text edited before hydration', async (tag, html) => {
    const container = document.createElement('div')
    container.innerHTML = html
    document.body.appendChild(container)
    const field = container.firstChild as HTMLInputElement
    field.value = ' edited '
    const data = ref('server')
    createVaporSSRApp(
      compile(`<template><${tag} v-model.trim="data" /></template>`, data),
    ).mount(container)
    expect(field.value).toBe(' edited ')
    expect(data.value).toBe('edited')
    await nextTick()
    expect(field.value).toBe('edited')

    data.value = 'later'
    await nextTick()
    expect(field.value).toBe('later')
  })
})

describe('nodes the html parser moved out of place', () => {
  // The server markup is parsed by the browser, which moves an html element
  // out of `<svg>`: the client finds nothing at its position, recreates it
  // there as a mismatch, and renders its content on the client.
  test('breakout element in foreign content', async () => {
    const { data, container } = await testHydration(
      `<template><div><svg><g><div>{{ data }}</div></g></svg></div></template>`,
    )
    // once for the element; its content is missing by construction
    expect(`Hydration node mismatch`).toHaveBeenWarnedTimes(1)
    const div = container.querySelector('g > div')!
    expect(div.namespaceURI).toBe('http://www.w3.org/2000/svg')
    expect(div.textContent).toBe('foo')

    data.value = 'bar'
    await nextTick()
    expect(div.textContent).toBe('bar')
  })
})

describe('mismatch recovery of elements the parser cannot place', () => {
  // The browser drops a `<td>` the server rendered inside a custom element,
  // so the template string of the cell must not take the static path, which
  // only validates: the cell is recreated instead.
  test('a cell the parser dropped from a custom element', async () => {
    const { container } = await testHydration(
      `<template><my-el><td>foo</td></my-el></template>`,
      {},
      undefined,
      { compilerOptions: { isCustomElement: tag => tag === 'my-el' } },
    )
    expect(`Hydration node mismatch`).toHaveBeenWarned()
    expect(container.innerHTML).toBe('<my-el><td>foo</td></my-el>')
  })

  // a recreated bare element keeps the spelling of its case-sensitive tag
  test('a case-sensitive svg element recreated on a mismatch', async () => {
    const { container } = await mountWithHydration(
      '<svg><rect></rect></svg>',
      `<svg><component :is="'linearGradient'"/></svg>`,
    )
    expect(`Hydration node mismatch`).toHaveBeenWarned()
    const el = container.querySelector('svg')!.firstElementChild!
    expect(el.tagName).toBe('linearGradient')
    expect(el.namespaceURI).toBe('http://www.w3.org/2000/svg')
  })
})

describe('bare element recreated on a mismatch', () => {
  // the wrapper the server rendered differs from the client's tag; a
  // recreated `<svg>`/`<math>` root takes its namespace like a parsed one
  test.each([
    ['svg', 'http://www.w3.org/2000/svg'],
    ['math', 'http://www.w3.org/1998/Math/MathML'],
  ])('a TransitionGroup %s wrapper keeps its namespace', async (tag, ns) => {
    const { container } = await testHydration(
      `<template><TransitionGroup :tag="data" :css="false"/></template>`,
      {},
      ref(tag),
      { serverData: ref('div') },
    )
    expect(`Hydration node mismatch`).toHaveBeenWarned()
    const el = container.firstElementChild!
    expect(el.tagName).toBe(tag)
    expect(el.namespaceURI).toBe(ns)
  })

  test('a TransitionGroup wrapper under <svg> keeps its namespace', async () => {
    const { container } = await testHydration(
      `<template>
        <svg>
          <TransitionGroup :tag="data" :css="false"/>
        </svg>
      </template>`,
      {},
      ref('g'),
      { serverData: ref('text') },
    )
    expect(`Hydration node mismatch`).toHaveBeenWarned()
    const el = container.querySelector('g')!
    expect(el.namespaceURI).toBe('http://www.w3.org/2000/svg')
  })
})

describe('setClassName prod hydration fast path', () => {
  test('clears the last active class on the first update after hydration', async () => {
    __DEV__ = false
    try {
      const data = ref({ a: true, b: false })
      const { container } = await testHydration(
        `<template><div><span :class="{ a: data.a, b: data.b }" /></div></template>`,
        {},
        data,
      )
      const span = container.querySelector('span')!
      expect(span.className).toBe('a')

      data.value.a = false
      await nextTick()
      expect(span.className).toBe('')
    } finally {
      __DEV__ = true
    }
  })

  test('hydrates non-root element class binding and updates in prod', async () => {
    __DEV__ = false
    try {
      const data = ref({ a: true, b: false })
      const { container } = await testHydration(
        `<template><div><span class="base" :class="{ a: data.a, b: data.b }">x</span></div></template>`,
        {},
        data,
      )
      const span = container.querySelector('span')!
      expect(span.className).toBe('a base')

      data.value.a = false
      data.value.b = true
      await nextTick()
      expect(span.className).toBe('base b')

      data.value.b = false
      await nextTick()
      expect(span.className).toBe('base')
    } finally {
      __DEV__ = true
    }
  })

  test('preserves slot root dynamic class under Transition fallthrough in prod', async () => {
    __DEV__ = false
    try {
      const data = ref({ active: true, extra: false, parent: 'p1' })
      const { container } = await testHydration(
        `<template>
          <components.Wrap>
            <div class="base" :class="{ active: data.active, extra: data.extra }">x</div>
          </components.Wrap>
        </template>`,
        {
          Wrap: `<template><Transition :css="false" :class="data.parent"><slot /></Transition></template>`,
        },
        data,
      )
      const div = container.querySelector('div')!
      expect(div.className).toBe('active base')

      data.value.parent = 'p2'
      await nextTick()
      expect(div.className).toBe('active base p2')

      data.value.active = false
      await nextTick()
      expect(div.className).toBe('base p2')
    } finally {
      __DEV__ = true
    }
  })

  test('preserves single-key slot root class under Transition fallthrough in prod', async () => {
    __DEV__ = false
    try {
      const data = ref({ active: true, parent: 'p1' })
      const { container } = await testHydration(
        `<template>
          <components.Wrap>
            <div class="base" :class="{ active: data.active }">x</div>
          </components.Wrap>
        </template>`,
        {
          Wrap: `<template><Transition :css="false" :class="data.parent"><slot /></Transition></template>`,
        },
        data,
      )
      const div = container.querySelector('div')!
      expect(div.className).toBe('active base')

      data.value.parent = 'p2'
      await nextTick()
      expect(div.className).toBe('base active p2')

      data.value.active = false
      await nextTick()
      expect(div.className).toBe('base p2')
    } finally {
      __DEV__ = true
    }
  })
})

test('keeps nullish and empty v-bind classes distinct after hydration', async () => {
  const data = ref<{ class: string | null | undefined }>({ class: null })
  const { container } = await testHydration(
    `<template><div><i v-bind="data" /><svg v-bind="data" /></div></template>`,
    {},
    data,
  )
  const classes = () =>
    Array.from(container.querySelectorAll('i, svg'), el =>
      el.getAttribute('class'),
    )
  // SSR renders a present nullish class as an empty attribute.
  expect(classes()).toEqual(['', ''])
  data.value.class = undefined
  await nextTick()
  expect(classes()).toEqual([null, null])
  data.value.class = ''
  await nextTick()
  expect(classes()).toEqual(['', ''])
})

test('applies a bound select value after hydrating the option values', async () => {
  const { container } = await mountWithHydration(
    '<select value="b"><option value="a">A</option><option value="c">B</option></select>',
    '<select :value="data.choice"><option value="a">A</option><option :value="data.option">B</option></select>',
    ref({ choice: 'b', option: 'b' }),
  )
  expect('Hydration attribute mismatch').toHaveBeenWarned()
  expect(container.querySelector('select')!.value).toBe('b')
})

test('applies a select value from v-bind after hydrating v-for options', async () => {
  const code = `<template><select v-bind="data.field"><option v-for="o in data.options" :key="o" :value="o">{{ o }}</option></select></template>`
  const field = { value: 'b' }
  const { container } = await testHydration(
    code,
    {},
    ref({ field, options: ['a', 'b'] }),
    { serverData: ref({ field, options: ['a'] }) },
  )
  expect('Hydration node mismatch').toHaveBeenWarned()
  expect(container.querySelector('select')!.value).toBe('b')
})

test('hydrates dynamic element props when a v-for alias shadows a setup constant', async () => {
  const state = ref({
    tag: 'select',
    ids: ['1', '2'],
    attrs: {},
  })
  const { container } = await testHydration(
    `<script setup vapor>
      const id = 0
      const state = _data
    </script>
    <template>
      <section>
        <component v-for="id in state.ids" :key="id" :is="state.tag" :value="id">
          <option value="1">One</option>
          <option value="2">Two</option>
        </component>
        <component v-for="id in state.ids" :key="id" :is="state.tag" :value="id" v-bind="state.attrs">
          <option value="1">One</option>
          <option value="2">Two</option>
        </component>
      </section>
    </template>`,
    {},
    state,
  )

  const selectedIndices = () =>
    Array.from(container.querySelectorAll('select'), el => el.selectedIndex)

  expect(selectedIndices()).toEqual([0, 1, 0, 1])

  state.value.ids = ['2', '1']
  await nextTick()
  expect(selectedIndices()).toEqual([1, 0, 1, 0])
})

test('hydrates unchanged reflected DOM props and nullish attrs, and repairs edge-case mismatches', async () => {
  const data = ref<{
    title: string | undefined
    target: string | undefined
    id: string | null
    aria: string | undefined
  }>({
    title: 'hello',
    target: undefined,
    id: '',
    aria: 'label',
  })

  // Matching reflected props & nullish attrs hydrate cleanly and still update reactively.
  const { container } = await testHydration(
    `<template><a :title="data.title" :target="data.target" :aria-label="data.aria">link</a></template>`,
    {},
    data,
  )
  const a = container.querySelector('a')!
  expect(a.title).toBe('hello')
  expect(a.hasAttribute('target')).toBe(false)
  expect(a.getAttribute('aria-label')).toBe('label')

  data.value.title = 'updated'
  data.value.target = '_blank'
  data.value.aria = undefined
  await nextTick()
  expect(a.title).toBe('updated')
  expect(a.getAttribute('target')).toBe('_blank')
  expect(a.hasAttribute('aria-label')).toBe(false)

  // Empty string vs missing id attribute mismatch still repairs the attribute.
  const { container: c1 } = await mountWithHydration(
    `<div></div>`,
    `<div :id="data.id"></div>`,
    ref({ id: '' }),
  )
  expect('Hydration attribute mismatch').toHaveBeenWarned()
  expect(c1.querySelector('div')!.hasAttribute('id')).toBe(true)
  expect(c1.querySelector('div')!.getAttribute('id')).toBe('')

  // Null prop vs empty id attribute mismatch still removes the attribute.
  const { container: c2 } = await mountWithHydration(
    `<div id=""></div>`,
    `<div :id="data.id"></div>`,
    ref({ id: null }),
  )
  expect('Hydration attribute mismatch').toHaveBeenWarned()
  expect(c2.querySelector('div')!.hasAttribute('id')).toBe(false)

  // Non-whitelisted DOM props must still perform their initial write during
  // hydration: default property values can differ from missing attributes,
  // setters can have side effects, and getters like innerText trigger layout.
  const { container: c3 } = await mountWithHydration(
    `<progress></progress>`,
    `<progress :value="data.v"></progress>`,
    ref({ v: 0 }),
  )
  expect('Hydration attribute mismatch').toHaveBeenWarned()
  expect(c3.querySelector('progress')!.getAttribute('value')).toBe('0')

  const { container: c4 } = await mountWithHydration(
    `<div></div>`,
    `<div :tabIndex="data.tabIndex"></div>`,
    ref({ tabIndex: -1 }),
  )
  expect(c4.querySelector('div')!.getAttribute('tabindex')).toBe('-1')

  const { container: c5 } = await mountWithHydration(
    `<select multiple><option selected>A</option><option selected>B</option></select>`,
    `<select multiple :selectedIndex="data.idx"><option>A</option><option>B</option></select>`,
    ref({ idx: 0 }),
  )
  expect(
    Array.from(c5.querySelectorAll('option')).map(o => o.selected),
  ).toEqual([true, false])

  // Reading innerText during hydration would force synchronous layout.
  const innerTextContainer = document.createElement('div')
  innerTextContainer.innerHTML = `<span>hello</span>`
  document.body.appendChild(innerTextContainer)
  const span = innerTextContainer.querySelector('span')!
  let innerTextReads = 0
  let innerTextWrites = 0
  Object.defineProperty(span, 'innerText', {
    configurable: true,
    get() {
      innerTextReads++
      return 'hello'
    },
    set() {
      innerTextWrites++
    },
  })
  const innerTextComp = compileVaporComponent(
    `<span :innerText="data.text"></span>`,
    ref({ text: 'hello' }),
  )
  createVaporSSRApp(innerTextComp).mount(innerTextContainer)
  expect(innerTextReads).toBe(0)
  expect(innerTextWrites).toBe(1)

  // Forced .prop on an element without that native reflected property still writes.
  const { container: c6 } = await mountWithHydration(
    `<div placeholder="x"></div>`,
    `<div :placeholder.prop="data.p"></div>`,
    ref({ p: 'x' }),
  )
  expect((c6.querySelector('div') as any).placeholder).toBe('x')
})

test('recovers from multi-root child mismatch inside a dynamic plain element', async () => {
  const data = ref({ tag: 'section', text: 'client' })
  const { container } = await mountWithHydration(
    `<section><p>server</p></section>`,
    `<component :is="data.tag"><span>{{ data.text }}</span><b>after</b></component>`,
    data,
  )
  expect('Hydration node mismatch').toHaveBeenWarned()
  expect(container.innerHTML).toBe(
    `<section><span>client</span><b>after</b></section>`,
  )

  data.value.text = 'updated'
  await nextTick()
  expect(container.innerHTML).toBe(
    `<section><span>updated</span><b>after</b></section>`,
  )
})
test('hydrates unchanged input/option values and repairs mismatched value attrs', async () => {
  const data = ref<{
    inputVal: string | null
    emptyVal: string | null
    optVal: string
  }>({
    inputVal: 'hello',
    emptyVal: null,
    optVal: 'a',
  })
  const { container } = await testHydration(
    `<template>
      <input :value="data.inputVal">
      <input :value="data.emptyVal">
      <select :value="data.optVal">
        <option :value="data.optVal">A</option>
        <option value="b">B</option>
      </select>
    </template>`,
    {},
    data,
  )
  const [input1, input2] = Array.from(container.querySelectorAll('input'))
  const opt = container.querySelector('option')!
  expect(input1.value).toBe('hello')
  expect(input1.getAttribute('value')).toBe('hello')
  expect(input2.value).toBe('')
  expect(input2.hasAttribute('value')).toBe(false)
  expect(opt.getAttribute('value')).toBe('a')

  data.value.inputVal = null
  data.value.emptyVal = 'filled'
  data.value.optVal = 'b'
  await nextTick()
  expect(input1.value).toBe('')
  expect(input1.hasAttribute('value')).toBe(false)
  expect(input2.value).toBe('filled')
  expect(input2.getAttribute('value')).toBe('filled')
  expect(opt.getAttribute('value')).toBe('b')

  // Null value against stale SSR value attribute removes the attribute.
  const { container: c1 } = await mountWithHydration(
    `<input value="stale">`,
    `<input :value="data.val">`,
    ref({ val: null }),
  )
  expect('Hydration attribute mismatch').toHaveBeenWarned()
  expect(c1.querySelector('input')!.value).toBe('')
  expect(c1.querySelector('input')!.hasAttribute('value')).toBe(false)
})

test('v-html preserves matching plain text and bare & while repairing mismatches', async () => {
  const data = ref({
    plain: 'Fast SSR & Hydration',
    entity: '&copy; 2026',
    empty: '',
  })
  const container = document.createElement('div')
  container.innerHTML = `<div><bdi>Fast SSR &amp; Hydration</bdi><p>wrong</p><span>stale</span></div>`
  document.body.appendChild(container)
  const initialText = container.querySelector('bdi')!.firstChild

  const comp = compileVaporComponent(
    `<div><bdi v-html="data.plain"></bdi><p v-html="data.entity"></p><span v-html="data.empty"></span></div>`,
    data,
  )
  createVaporSSRApp(comp).mount(container)

  // Plain text with bare `&` keeps the existing Text node without re-parsing.
  expect(container.querySelector('bdi')!.firstChild).toBe(initialText)
  expect(container.querySelector('bdi')!.textContent).toBe(
    'Fast SSR & Hydration',
  )
  // Entity mismatch and empty-string mismatch still repair innerHTML.
  expect(container.querySelector('p')!.textContent).toBe('© 2026')
  expect(container.querySelector('span')!.innerHTML).toBe('')

  data.value.plain = '<b>updated</b>'
  await nextTick()
  expect(container.querySelector('bdi')!.innerHTML).toBe('<b>updated</b>')

  // Empty string on <template> clears template.content rather than treating
  // null firstChild as already empty.
  const { container: tplContainer } = await mountWithHydration(
    `<template><b>stale</b></template>`,
    `<template v-html="data.empty"></template>`,
    ref({ empty: '' }),
  )
  expect(
    (tplContainer.querySelector('template') as HTMLTemplateElement).innerHTML,
  ).toBe('')
})

test('hydrates matching and mismatched v-show display state cleanly', async () => {
  const data = ref({ shown: true, hidden: false })
  const { container } = await testHydration(
    `<template>
      <div v-show="data.shown" style="display: flex">shown</div>
      <span v-show="data.hidden">hidden</span>
    </template>`,
    {},
    data,
  )
  const div = container.querySelector('div')!
  const span = container.querySelector('span')!
  expect(div.style.display).toBe('flex')
  expect(span.style.display).toBe('none')

  data.value.shown = false
  data.value.hidden = true
  await nextTick()
  expect(div.style.display).toBe('none')
  expect(span.style.display).toBe('')

  // Mismatched display still repairs during hydration.
  const { container: c1 } = await mountWithHydration(
    `<div style="display: none">mismatch</div>`,
    `<div v-show="data.shown">mismatch</div>`,
    ref({ shown: true }),
  )
  expect('Hydration style mismatch').toHaveBeenWarned()
  expect(c1.querySelector('div')!.style.display).toBe('')
})

test('dynamic component with default slot switches between plain element and component', async () => {
  const data = ref({ useComp: false, text: 'hello' })
  const { container } = await testHydration(
    `<template>
      <component :is="data.useComp ? components.Box : 'a'" :href="data.useComp ? undefined : '/x'">
        <span>{{ data.text }}</span>
      </component>
    </template>`,
    {
      Box: `<template><section class="box"><slot /></section></template>`,
    },
    data,
  )
  expect(container.innerHTML).toBe(`<a href="/x"><span>hello</span></a>`)

  data.value.useComp = true
  data.value.text = 'switched'
  await nextTick()
  expect(container.querySelector('section')!.outerHTML).toBe(
    `<section class="box"><span>switched</span></section>`,
  )

  data.value.useComp = false
  await nextTick()
  expect(container.querySelector('a')!.outerHTML).toBe(
    `<a href="/x"><span>switched</span></a>`,
  )
})

test('hydrates nested v-if ranges followed by sibling elements via lazy locateEndAnchor stack', async () => {
  const data = ref({ outer: true, inner: true, tail: 'ok' })
  const { container } = await testHydration(
    `<template>
      <div>
        <template v-if="data.outer">
          <template v-if="data.inner">
            <p>nested</p>
            <em>inner</em>
          </template>
          <span>mid</span>
        </template>
        <b>{{ data.tail }}</b>
      </div>
    </template>`,
    {},
    data,
  )
  expect(container.querySelector('p')!.textContent).toBe('nested')
  expect(container.querySelector('em')!.textContent).toBe('inner')
  expect(container.querySelector('b')!.textContent).toBe('ok')

  data.value.inner = false
  data.value.tail = 'done'
  await nextTick()
  expect(container.querySelector('p')).toBeNull()
  expect(container.querySelector('em')).toBeNull()
  expect(container.querySelector('b')!.textContent).toBe('done')
})
