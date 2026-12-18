import { NOOP, hasOwn } from '@vue/shared'
import {
  setDynamicProp as _setDynamicProp,
  optimizePropertyLookup,
  setAttr,
  setClass,
  setClassName,
  setDynamicProps,
  setElementText,
  setHtml,
  setProp,
  setText,
  setValue,
} from '../../src/dom/prop'
import { setStyle } from '../../src/dom/prop'
import {
  VaporComponentInstance,
  applyFallthroughProps,
  isApplyingFallthroughProps,
} from '../../src/component'
import {
  effectScope,
  nextTick,
  ref,
  restoreCurrentInstance,
  setCurrentInstance,
  svgNS,
  xlinkNS,
} from '@vue/runtime-dom'
import { createVaporApp, renderEffect } from '../../src'
import { compile, renderParity } from '../_utils'

let removeComponentInstance = NOOP
beforeEach(() => {
  const instance = new VaporComponentInstance({}, {}, null)
  const prev = setCurrentInstance(instance)
  removeComponentInstance = () => restoreCurrentInstance(prev)
})
afterEach(() => {
  removeComponentInstance()
})

describe('patchProp', () => {
  describe('setClass', () => {
    test('should set class', () => {
      const el = document.createElement('div')
      setClass(el, 'foo')
      expect(el.className).toBe('foo')
      setClass(el, ['bar', 'baz'])
      expect(el.className).toBe('bar baz')
      setClass(el, { a: true, b: false })
      expect(el.className).toBe('a')
    })

    test('should set class with flags', () => {
      const el = document.createElement('div')

      setClassName(el, 0, 'danger')
      expect(el.getAttribute('class')).toBe('')

      setClassName(el, 1, 'danger')
      expect(el.className).toBe('danger')

      setClassName(el, 0, 'danger')
      expect(el.className).toBe('')

      setClassName(el, 1, ' danger', 'base')
      expect(el.className).toBe('base danger')

      const multi = document.createElement('div')
      setClassName(multi, 3, [' danger', ' active'])
      expect(multi.className).toBe('danger active')

      setClassName(el, 3, [' danger', ' active'], 'base')
      expect(el.className).toBe('base danger active')

      setClassName(el, 1, ['danger'], '', 'tail')
      expect(el.className).toBe('danger tail')

      setClassName(el, 0, ['danger'], '', 'tail')
      expect(el.className).toBe('tail')
    })

    test('skips DOM writes for repeated normalized string classes', () => {
      const el = document.createElement('div')
      let writes = 0
      const desc = Object.getOwnPropertyDescriptor(
        Element.prototype,
        'className',
      )!
      Object.defineProperty(el, 'className', {
        get() {
          return desc.get!.call(this)
        },
        set(v) {
          writes++
          desc.set!.call(this, v)
        },
      })

      setClass(el, 'base active')
      expect(el.className).toBe('base active')
      expect(writes).toBe(1)

      setClass(el, 'base active')
      expect(writes).toBe(1)

      setClass(el, '  base active  ')
      expect(writes).toBe(1)

      setClass(el, 'base')
      expect(el.className).toBe('base')
      expect(writes).toBe(2)

      setClass(el, 'base')
      expect(writes).toBe(2)
    })

    test('renders an empty class attribute for initially inactive bindings', async () => {
      const { vdom, vapor } = await renderParity(
        {
          App: `<template><div>
            <i :class="{ active: data.active }" />
            <b :class="{ active: data.active, extra: data.extra }" />
            <span :class="data.active ? 'active' : ''" />
            <svg><path :class="{ active: data.active }" /></svg>
            <em v-bind="data.attrs" />
            <u :class="data.empty" />
            <s :class="[{ active: data.active }]" />
            <strong :class="{ [data.key]: data.active }" />
          </div></template>`,
        },
        () =>
          ref({
            active: false,
            extra: false,
            attrs: { class: null },
            empty: '',
            key: 'active',
          }),
        () => {},
      )
      expect(vdom.after).toBe(
        '<div><i class=""></i><b class=""></b><span class=""></span><svg><path class=""></path></svg><em></em><u class=""></u><s class=""></s><strong class=""></strong></div>',
      )
      expect(vapor.after).toBe(vdom.after)
    })

    test('skips the initial class write for inactive rows with a cloned class', () => {
      const data = ref([{ active: false }, { active: true }])
      const App = compile(
        `<template><ul><li v-for="row in data" :class="{ active: row.active }" /></ul></template>`,
        data,
      )
      const host = document.createElement('div')
      const app = createVaporApp(App)
      const setter = vi.spyOn(Element.prototype, 'className', 'set')
      try {
        app.mount(host)
        const [inactive, active] = host.querySelectorAll('li')
        expect(inactive.getAttribute('class')).toBe('')
        expect(hasOwn(inactive, '$cls')).toBe(false)
        expect(hasOwn(active, '$cls')).toBe(true)
        expect(setter).toHaveBeenCalledExactlyOnceWith('active')
      } finally {
        setter.mockRestore()
        app.unmount()
      }
    })

    test('should support the max className flag bit', () => {
      const el = document.createElement('div')
      const classes = Array.from({ length: 31 }, (_, i) => ` c${i}`)

      setClassName(el, 0x7fffffff, classes, 'base')
      expect(el.className).toBe(
        `base ${Array.from({ length: 31 }, (_, i) => `c${i}`).join(' ')}`,
      )
    })

    test('should set root class with flags ahead of the fallthrough class', () => {
      const el = document.createElement('div')
      ;(el as any).$root = () => ({})

      setClassName(el, 1, [' danger'], 'base')
      applyFallthroughProps(el, { class: 'fallthrough' })
      expect(el.className).toBe('base danger fallthrough')

      setClassName(el, 0, [' danger'], 'base')
      expect(el.className).toBe('base fallthrough')

      setClassName(el, 1, ['danger'], '', 'tail')
      expect(el.className).toBe('danger tail fallthrough')

      setClassName(el, 0, ['danger'], '', 'tail')
      expect(el.className).toBe('tail fallthrough')
    })
  })

  describe('setStyle', () => {
    test('should set style', () => {
      const el = document.createElement('div')
      setStyle(el, 'color: red')
      expect(el.style.cssText).toBe('color: red;')
    })

    test('should work with camelCase', () => {
      const el = document.createElement('div')
      setStyle(el, { fontSize: '12px' })
      expect(el.style.cssText).toBe('font-size: 12px;')
    })

    test('shoud set style with object and array property', () => {
      const el = document.createElement('div')
      setStyle(el, { color: 'red' })
      expect(el.style.cssText).toBe('color: red;')
      setStyle(el, [{ color: 'blue' }, { fontSize: '12px' }])
      expect(el.style.cssText).toBe('color: blue; font-size: 12px;')
    })

    test('should remove if falsy value', () => {
      const el = document.createElement('div')
      setStyle(el, { color: undefined, borderRadius: null })
      expect(el.style.cssText).toBe('')
      setStyle(el, { color: 'red' })
      expect(el.style.cssText).toBe('color: red;')
      setStyle(el, { color: undefined, borderRadius: null })
      expect(el.style.cssText).toBe('')
    })

    test('should work with !important', () => {
      const el = document.createElement('div')
      setStyle(el, { color: 'red !important' })
      expect(el.style.cssText).toBe('color: red !important;')
    })

    test('should work with camelCase and !important', () => {
      const el = document.createElement('div')
      setStyle(el, { fontSize: '12px !important' })
      expect(el.style.cssText).toBe('font-size: 12px !important;')
    })

    test('should work with multiple entries', () => {
      const el = document.createElement('div')
      setStyle(el, { color: 'red', marginRight: '10px' })
      expect(el.style.getPropertyValue('color')).toBe('red')
      expect(el.style.getPropertyValue('margin-right')).toBe('10px')
    })

    test('should patch with falsy style value', () => {
      const el = document.createElement('div')
      setStyle(el, { width: '100px' })
      expect(el.style.cssText).toBe('width: 100px;')
      setStyle(el, { width: 0 })
      expect(el.style.cssText).toBe('width: 0px;')
    })

    test('should remove style attribute on falsy value', () => {
      const el = document.createElement('div')
      setStyle(el, { width: '100px' })
      expect(el.style.cssText).toBe('width: 100px;')
      setStyle(el, { width: undefined })
      expect(el.style.cssText).toBe('')

      setStyle(el, { width: '100px' })
      expect(el.style.cssText).toBe('width: 100px;')
      setStyle(el, null)
      expect(el.hasAttribute('style')).toBe(false)
      expect(el.style.cssText).toBe('')
    })

    test('should warn for trailing semicolons', () => {
      const el = document.createElement('div')
      setStyle(el, { color: 'red;' })
      expect(
        `Unexpected semicolon at the end of 'color' style value: 'red;'`,
      ).toHaveBeenWarned()

      setStyle(el, { '--custom': '100; ' })
      expect(
        `Unexpected semicolon at the end of '--custom' style value: '100; '`,
      ).toHaveBeenWarned()
    })

    test('should not warn for trailing semicolons', () => {
      const el = document.createElement('div')
      setStyle(el, { '--custom': '100\\;' })
      expect(el.style.getPropertyValue('--custom')).toBe('100\\;')
    })

    test('should work with shorthand properties', () => {
      const el = document.createElement('div')
      setStyle(el, {
        borderBottom: '1px solid red',
        border: '1px solid green',
      })
      expect(el.style.border).toBe('1px solid green')
      expect(el.style.borderBottom).toBe('1px solid green')
    })

    // JSDOM doesn't support custom properties on style object so we have to
    // mock it here.
    function mockElementWithStyle() {
      const store: any = {}
      return {
        style: {
          display: '',
          WebkitTransition: '',
          setProperty(key: string, val: string) {
            store[key] = val
          },
          getPropertyValue(key: string) {
            return store[key]
          },
        },
      }
    }

    test('should work with css custom properties', () => {
      const el = mockElementWithStyle()
      setStyle(el as any, { '--theme': 'red' })
      expect(el.style.getPropertyValue('--theme')).toBe('red')
    })

    test('should auto vendor prefixing', () => {
      const el = mockElementWithStyle()
      setStyle(el as any, { transition: 'all 1s' })
      expect(el.style.WebkitTransition).toBe('all 1s')
    })

    test('should work with multiple values', () => {
      const el = mockElementWithStyle()
      setStyle(el as any, {
        display: ['-webkit-box', '-ms-flexbox', 'flex'],
      })
      expect(el.style.display).toBe('flex')
    })
  })

  describe('setClass on a root', () => {
    test('should set class', () => {
      const el = document.createElement('div')
      // mark as root
      ;(el as any).$root = () => ({})
      setClass(el, 'foo')
      expect(el.className).toBe('foo')

      // Should replace previous class set by setClass
      setClass(el, 'bar')
      expect(el.className).toBe('bar')
    })

    test('should coexist with the template class', () => {
      const el = document.createElement('div')
      el.className = 'existing'
      ;(el as any).$root = () => ({ cls: 'existing' })

      applyFallthroughProps(el, { class: 'foo' })
      expect(el.className).toBe('existing foo')

      applyFallthroughProps(el, { class: 'bar' })
      expect(el.className).toBe('existing bar')

      applyFallthroughProps(el, { class: '' })
      expect(el.className).toBe('existing')
    })

    test('should replace other classes on the element like vdom', async () => {
      const { vdom, vapor } = await renderParity(
        {
          Child: `<template><div :class="data.own">x</div></template>`,
          App: `<template><components.Child class="attr" /></template>`,
        },
        () => ref({ own: 'a' }),
        (data, root) => {
          root.firstElementChild!.classList.add('foreign')
          data.value.own = 'b'
        },
      )
      expect(vdom.after).toBe('<div class="b attr">x</div>')
      expect(vapor.after).toBe(vdom.after)
    })

    test('should handle multiple classes', () => {
      const el = document.createElement('div')
      ;(el as any).$root = () => ({})

      setClass(el, 'foo bar')
      expect(el.className).toBe('foo bar')

      setClass(el, 'baz')
      expect(el.className).toBe('baz')
    })
  })

  describe('setStyle on a root', () => {
    test('should set style', () => {
      const el = document.createElement('div')
      ;(el as any).$root = () => ({})
      setStyle(el, 'color: red')
      expect(el.style.cssText).toBe('color: red;')

      setStyle(el, 'font-size: 12px')
      expect(el.style.cssText).toBe('font-size: 12px;')
    })

    test('should coexist with existing styles', () => {
      const el = document.createElement('div')
      el.style.display = 'block'
      ;(el as any).$root = () => ({})

      setStyle(el, 'color: red')
      expect(el.style.display).toBe('block')
      expect(el.style.color).toBe('red')

      setStyle(el, 'font-size: 12px')
      expect(el.style.display).toBe('block')
      expect(el.style.fontSize).toBe('12px')
      expect(el.style.color).toBe('')
    })

    test('should set style with object', () => {
      const el = document.createElement('div')
      ;(el as any).$root = () => ({})
      setStyle(el, { color: 'red' })
      expect(el.style.cssText).toBe('color: red;')

      setStyle(el, { fontSize: '12px' })
      expect(el.style.cssText).toBe('font-size: 12px;')
    })

    test('should remove style', () => {
      const el = document.createElement('div')
      ;(el as any).$root = () => ({})
      setStyle(el, 'color: red')
      expect(el.style.cssText).toBe('color: red;')

      setStyle(el, '')
      expect(el.style.cssText).toBe('')
    })
  })

  describe('setAttr', () => {
    test('should set attribute', () => {
      const el = document.createElement('div')
      setAttr(el, 'id', 'foo')
      expect(el.getAttribute('id')).toBe('foo')
      setAttr(el, 'name', 'bar')
      expect(el.getAttribute('name')).toBe('bar')
    })

    test('should remove attribute', () => {
      const el = document.createElement('div')
      setAttr(el, 'id', 'foo')
      setAttr(el, 'data', 'bar')
      expect(el.getAttribute('id')).toBe('foo')
      expect(el.getAttribute('data')).toBe('bar')
      setAttr(el, 'id', null)
      expect(el.getAttribute('id')).toBeNull()
      setAttr(el, 'data', undefined)
      expect(el.getAttribute('data')).toBeNull()
    })

    test('should set boolean attribute to string', () => {
      const el = document.createElement('div')
      setAttr(el, 'disabled', true)
      expect(el.getAttribute('disabled')).toBe('true')
      setAttr(el, 'disabled', false)
      expect(el.getAttribute('disabled')).toBe('false')
    })

    test('should set special boolean attribute', () => {
      const el = document.createElement('input')
      setAttr(el, 'readonly', true)
      expect(el.getAttribute('readonly')).toBe('')
      setAttr(el, 'readonly', false)
      expect(el.getAttribute('readonly')).toBe(null)
      setAttr(el, 'readonly', '')
      expect(el.getAttribute('readonly')).toBe('')
      setAttr(el, 'readonly', 0)
      expect(el.getAttribute('readonly')).toBe(null)
      setAttr(el, 'readonly', '0')
      expect(el.getAttribute('readonly')).toBe('')
      setAttr(el, 'readonly', undefined)
      expect(el.getAttribute('readonly')).toBe(null)
    })

    test('should set symbol attribute values', () => {
      const el = document.createElement('div')
      const symbol = Symbol('foo')
      setAttr(el, 'data-foo', symbol)
      expect(el.getAttribute('data-foo')).toBe(symbol.toString())
    })

    test('should remove existing attribute on first undefined value', () => {
      const el = document.createElement('div')
      el.setAttribute('data-foo', 'bar')
      setAttr(el, 'data-foo', undefined)
      expect(el.hasAttribute('data-foo')).toBe(false)

      const removeSpy = vi.spyOn(el, 'removeAttribute')
      setAttr(el, 'data-foo', undefined)
      expect(removeSpy).not.toHaveBeenCalled()
      setAttr(el, 'data-foo', 'baz')
      expect(el.getAttribute('data-foo')).toBe('baz')

      const input = document.createElement('input')
      input.setAttribute('readonly', '')
      setAttr(input, 'readonly', undefined)
      expect(input.hasAttribute('readonly')).toBe(false)

      const use = document.createElementNS(svgNS, 'use')
      use.setAttributeNS(xlinkNS, 'xlink:href', '#a')
      setAttr(use, 'xlink:href', undefined, true)
      expect(use.getAttributeNS(xlinkNS, 'href')).toBeNull()
    })

    test('fallthrough undefined removes static child attribute', async () => {
      const { vdom, vapor } = await renderParity(
        {
          App: `<template><components.Child :data-foo="data.foo" :readonly="data.ro" /></template>`,
          Child: `<template><input data-foo="child" readonly /></template>`,
        },
        () =>
          ref({
            foo: undefined as string | undefined,
            ro: undefined as boolean | undefined,
          }),
        async (data, root) => {
          const input = root.querySelector('input')!
          expect(input.hasAttribute('data-foo')).toBe(false)
          expect(input.hasAttribute('readonly')).toBe(false)

          data.value.foo = 'parent'
          data.value.ro = true
          await nextTick()
          expect(input.getAttribute('data-foo')).toBe('parent')
          expect(input.hasAttribute('readonly')).toBe(true)

          data.value.foo = undefined
          data.value.ro = undefined
          await nextTick()
          expect(input.hasAttribute('data-foo')).toBe(false)
          expect(input.hasAttribute('readonly')).toBe(false)
        },
      )
      expect(vapor.after).toBe(vdom.after)
    })
  })

  describe('setValue', () => {
    test('should set value prop', () => {
      const el = document.createElement('input')
      setValue(el, 'foo')
      expect(el.value).toBe('foo')
      setValue(el, null)
      expect(el.value).toBe('')
      expect(el.getAttribute('value')).toBe(null)
      const obj = {}
      setValue(el, obj)
      expect(el.value).toBe(obj.toString())
      expect((el as any)._value).toBe(obj)

      const div = document.createElement('div')
      const symbol = Symbol('foo')
      setValue(div, symbol)
      expect((div as any).value).toBe(symbol.toString())
      expect(div.getAttribute('value')).toBe(symbol.toString())

      const option = document.createElement('option')
      setElementText(option, 'foo')
      expect(option.value).toBe('foo')
      expect(option.getAttribute('value')).toBe(null)

      setValue(option, 'bar')
      expect(option.textContent).toBe('foo')
      expect(option.value).toBe('bar')
      expect(option.getAttribute('value')).toBe('bar')
    })

    test('should set value as attribute so form reset works', () => {
      const form = document.createElement('form')
      const el = document.createElement('input')
      el.type = 'range'
      el.min = '0'
      el.max = '100'
      form.appendChild(el)

      setValue(el, 30)
      expect(el.getAttribute('value')).toBe('30')

      el.value = '80'
      form.reset()
      expect(el.value).toBe('30')
    })
  })

  describe('setDOMProp', () => {
    test('should be boolean prop', () => {
      const el = document.createElement('select')
      // In vapor static attrs are part of the template and this never happens
      // setDOMProp(el, 'multiple', '')
      // expect(el.multiple).toBe(true)
      setProp(el, 'multiple', null)
      expect(el.multiple).toBe(false)
      setProp(el, 'multiple', true)
      expect(el.multiple).toBe(true)
      setProp(el, 'multiple', 0)
      expect(el.multiple).toBe(false)
      setProp(el, 'multiple', '0')
      expect(el.multiple).toBe(true)
      setProp(el, 'multiple', false)
      expect(el.multiple).toBe(false)
      setProp(el, 'multiple', 1)
      expect(el.multiple).toBe(true)
      setProp(el, 'multiple', undefined)
      expect(el.multiple).toBe(false)
    })

    test('should remove attribute when value is falsy', () => {
      const el = document.createElement('div')
      el.setAttribute('id', '')
      setProp(el, 'id', null)
      expect(el.hasAttribute('id')).toBe(false)

      el.setAttribute('id', '')
      setProp(el, 'id', undefined)
      expect(el.hasAttribute('id')).toBe(false)

      setProp(el, 'id', '')
      expect(el.hasAttribute('id')).toBe(true)

      const img = document.createElement('img')
      setProp(img, 'width', 0)
      expect(img.getAttribute('width')).toBe('0')

      setProp(img, 'width', null)
      expect(img.hasAttribute('width')).toBe(false)
      setProp(img, 'width', 0)
      expect(img.getAttribute('width')).toBe('0')
      setProp(img, 'width', 1)
      expect(img.hasAttribute('width')).toBe(true)

      setProp(img, 'width', undefined)
      expect(img.hasAttribute('width')).toBe(false)
      setProp(img, 'width', 0)
      expect(img.getAttribute('width')).toBe('0')
    })

    // #15339
    test('should set prop whose value matches the element default', () => {
      const input = document.createElement('input')
      setProp(input, 'type', 'text')
      expect(input.getAttribute('type')).toBe('text')

      const button = document.createElement('button')
      setProp(button, 'type', 'submit')
      expect(button.getAttribute('type')).toBe('submit')

      const form = document.createElement('form')
      setProp(form, 'method', 'get')
      expect(form.getAttribute('method')).toBe('get')
    })

    test('should warn when set prop error', () => {
      const el = document.createElement('div')
      Object.defineProperty(el, 'someProp', {
        set() {
          throw new TypeError('Invalid type')
        },
      })
      setProp(el, 'someProp', 'foo')

      expect(
        `Failed setting prop "someProp" on <div>: value foo is invalid.`,
      ).toHaveBeenWarnedLast()
    })

    test('checkbox with indeterminate', () => {
      const el = document.createElement('input')
      el.type = 'checkbox'
      setProp(el, 'indeterminate', true)
      expect(el.indeterminate).toBe(true)
      setProp(el, 'indeterminate', false)
      expect(el.indeterminate).toBe(false)
      setProp(el, 'indeterminate', '')
      expect(el.indeterminate).toBe(true)
    })
  })

  describe('setDynamicProp', () => {
    const element = document.createElement('div')
    function setDynamicProp(
      key: string,
      value: any,
      el = element.cloneNode(true) as HTMLElement,
      isSVG: boolean = false,
    ) {
      _setDynamicProp(el, key, value, isSVG)
      return el
    }

    test('should be able to set id', () => {
      let res = setDynamicProp('id', 'bar')
      expect(res.id).toBe('bar')
    })

    test('should be able to set class', () => {
      let res = setDynamicProp('class', 'foo')
      expect(res.className).toBe('foo')
    })

    test('should be able to set style', () => {
      let res = setDynamicProp('style', 'color: red')
      expect(res.style.cssText).toBe('color: red;')
    })

    test('should be able to set .prop', () => {
      let res = setDynamicProp('.foo', 'bar')
      expect((res as any)['foo']).toBe('bar')
      expect(res.getAttribute('foo')).toBeNull()
    })

    test('should be able to set ^attr', () => {
      let res = setDynamicProp('^foo', 'bar')
      expect(res.getAttribute('foo')).toBe('bar')
      expect((res as any)['foo']).toBeUndefined()
    })

    test('should be able to set ^attr to symbol values', () => {
      const symbol = Symbol('foo')
      const res = setDynamicProp('^foo', symbol)
      expect(res.getAttribute('foo')).toBe(symbol.toString())
    })

    test('should be able to set boolean prop', () => {
      let res = setDynamicProp(
        'disabled',
        true,
        document.createElement('button'),
      )
      expect(res.getAttribute('disabled')).toBe('')
      setDynamicProp('disabled', false, res)
      expect(res.getAttribute('disabled')).toBeNull()
    })

    // The function shouldSetAsProp has complete tests elsewhere,
    // so here we only do a simple test.
    test('should be able to set innerHTML and textContent', () => {
      let res = setDynamicProp('innerHTML', '<p>bar</p>')
      expect(res.innerHTML).toBe('<p>bar</p>')
      res = setDynamicProp('textContent', 'foo')
      expect(res.textContent).toBe('foo')
    })

    test('set class w/ SVG', () => {
      const el = document.createElementNS(svgNS, 'svg') as any
      setDynamicProp('class', 'foo', el, true)
      expect(el.getAttribute('class')).toBe('foo')
    })

    test('set class on a root w/ SVG', () => {
      const el = document.createElementNS(svgNS, 'svg') as any
      el.$root = () => ({})
      setDynamicProp('class', 'foo', el, true)
      applyFallthroughProps(el, { class: 'bar' }, true)
      expect(el.getAttribute('class')).toBe('foo bar')
    })

    test('set xlink attributes w/ SVG', () => {
      const el = document.createElementNS(
        'http://www.w3.org/2000/svg',
        'use',
      ) as any
      setDynamicProp('xlink:href', 'a', el, true)
      expect(el.getAttributeNS(xlinkNS, 'href')).toBe('a')
      setDynamicProp('xlink:href', null, el, true)
      expect(el.getAttributeNS(xlinkNS, 'href')).toBe(null)
    })

    test('set textContent attributes w/ SVG', () => {
      const el = document.createElementNS(
        'http://www.w3.org/2000/svg',
        'use',
      ) as any
      setDynamicProp('textContent', 'foo', el, true)
      expect(el.attributes.length).toBe(0)
      expect(el.innerHTML).toBe('foo')
    })
  })

  describe('setDynamicProps', () => {
    test('basic set dynamic props', () => {
      const el = document.createElement('div')
      setDynamicProps(el, [{ foo: 'val' }, { bar: 'val' }])
      expect(el.getAttribute('foo')).toBe('val')
      expect(el.getAttribute('bar')).toBe('val')
    })

    test('should merge props', () => {
      const el = document.createElement('div')
      setDynamicProps(el, [{ foo: 'val' }, { foo: 'newVal' }])
      expect(el.getAttribute('foo')).toBe('newVal')
    })

    test('should skip reserved props', () => {
      const el = document.createElement('div')
      setDynamicProps(el, [
        {
          '': 'empty',
          key: 'k',
          ref: 'r',
          ref_for: true,
          ref_key: 'rk',
          onVnodeMounted: () => {},
          foo: 'val',
        },
      ])
      expect(el.attributes.length).toBe(1)
      expect(el.getAttribute('foo')).toBe('val')
    })

    test('should reset old props', () => {
      const el = document.createElement('div')
      setDynamicProps(el, [{ foo: 'val' }])
      expect(el.attributes.length).toBe(1)
      expect(el.getAttribute('foo')).toBe('val')

      setDynamicProps(el, [{ bar: 'val' }])
      expect(el.attributes.length).toBe(1)
      expect(el.getAttribute('bar')).toBe('val')
      expect(el.getAttribute('foo')).toBeNull()
    })

    test('should treat nullish dynamic props as empty props', () => {
      const el = document.createElement('div')

      setDynamicProps(el, [null])
      setDynamicProps(el, [undefined])

      setDynamicProps(el, [{ foo: 'val' }])
      expect(el.getAttribute('foo')).toBe('val')

      setDynamicProps(el, [null])
      expect(el.getAttribute('foo')).toBeNull()

      setDynamicProps(el, [{ bar: 'val' }])
      expect(el.getAttribute('bar')).toBe('val')

      setDynamicProps(el, [undefined])
      expect(el.getAttribute('bar')).toBeNull()
    })

    test('should reset old modifier props', () => {
      const el = document.createElement('div')

      setDynamicProps(el, [{ ['.foo']: 'val' }])
      expect((el as any).foo).toBe('val')

      setDynamicProps(el, [{ ['.bar']: 'val' }])
      expect((el as any).bar).toBe('val')
      expect((el as any).foo).toBe('')

      setDynamicProps(el, [{ ['^foo']: 'val' }])
      expect(el.attributes.length).toBe(1)
      expect(el.getAttribute('foo')).toBe('val')

      setDynamicProps(el, [{ ['^bar']: 'val' }])
      expect(el.attributes.length).toBe(1)
      expect(el.getAttribute('bar')).toBe('val')
      expect(el.getAttribute('foo')).toBeNull()
    })

    test('should skip unchanged primitive dynamic props', () => {
      const el = document.createElement('div')
      let directSetCount = 0
      let fallthroughSetCount = 0

      Object.defineProperty(el, 'foo', {
        set() {
          directSetCount++
        },
      })
      Object.defineProperty(el, 'bar', {
        set() {
          fallthroughSetCount++
        },
      })

      setDynamicProps(el, [{ ['.foo']: 'val' }])
      setDynamicProps(el, [{ ['.foo']: 'val' }])
      expect(directSetCount).toBe(1)

      setDynamicProps(el, [{ ['.foo']: 'next' }])
      expect(directSetCount).toBe(2)

      applyFallthroughProps(el, { ['.bar']: 'fallthrough' })
      applyFallthroughProps(el, { ['.bar']: 'fallthrough' })
      expect(fallthroughSetCount).toBe(1)

      applyFallthroughProps(el, { ['.bar']: 'next' })
      expect(fallthroughSetCount).toBe(2)
    })

    test('should clean dynamic event props on effect update', async () => {
      const el = document.createElement('button')
      const active = ref(true)
      const handler = vi.fn()
      const scope = effectScope()
      scope.run(() => {
        renderEffect(() => {
          setDynamicProps(el, [active.value ? { onClick: handler } : {}])
        })
      })

      el.click()
      expect(handler).toHaveBeenCalledTimes(1)

      active.value = false
      await nextTick()
      el.click()
      expect(handler).toHaveBeenCalledTimes(1)

      active.value = true
      await nextTick()
      el.click()
      expect(handler).toHaveBeenCalledTimes(2)
    })

    test('should parse dynamic event option modifiers like vdom', () => {
      const el = document.createElement('button')
      const handler = vi.fn()
      const scope = effectScope()
      scope.run(() => {
        renderEffect(() => {
          setDynamicProps(el, [{ onClickOnceCapture: handler }])
        })
      })

      el.dispatchEvent(new Event('click'))
      el.dispatchEvent(new Event('click'))

      expect(handler).toHaveBeenCalledTimes(1)
      scope.stop()
    })

    test('should parse dynamic event names like vdom', () => {
      const el = document.createElement('button')
      const handler = vi.fn()
      const scope = effectScope()
      scope.run(() => {
        renderEffect(() => {
          setDynamicProps(el, [{ onMyEventOnce: handler }])
        })
      })

      el.dispatchEvent(new Event('my-event'))
      el.dispatchEvent(new Event('my-event'))

      expect(handler).toHaveBeenCalledTimes(1)
      scope.stop()
    })

    test('should restore fallthrough state when dynamic props throw', () => {
      const el = document.createElement('div')
      const attrs: Record<string, any> = {}

      Object.defineProperty(attrs, 'foo', {
        enumerable: true,
        get() {
          throw new Error('fallthrough boom')
        },
      })

      expect(() => applyFallthroughProps(el, attrs)).toThrow('fallthrough boom')
      expect(isApplyingFallthroughProps).toBe(false)
    })
  })

  describe('setText', () => {
    test('should set nodeValue', () => {
      const el = document.createTextNode('foo')
      setText(el, '')
      expect(el.textContent).toBe('')
      setText(el, 'foo')
      expect(el.textContent).toBe('foo')
      setText(el, 'bar')
      expect(el.textContent).toBe('bar')
    })
  })

  describe('setElementText', () => {
    test('compiled textContent binding', async () => {
      for (const App of [
        `<template><p :textContent="data.msg"></p></template>`,
        `<template><p .textContent="data.msg"></p></template>`,
      ]) {
        const initial: string[] = []
        const { vdom, vapor } = await renderParity(
          { App },
          () => ref({ msg: 'foo' }),
          async (data, root) => {
            initial.push(root.innerHTML)
            data.value.msg = 'bar'
          },
        )
        expect(initial).toEqual(['<p>foo</p>', '<p>foo</p>'])
        expect(vdom.after).toBe('<p>bar</p>')
        expect(vapor.after).toBe(vdom.after)
      }
    })

    // like vdom, the value is assigned as it is: the dom property turns it
    // into a string, and a nullish one into an empty text
    test('textContent binding of a value that is not a string', async () => {
      const values = [
        { a: 1 },
        [1, 2],
        new Map([[1, 2]]),
        1,
        false,
        'foo',
        null,
        'bar',
        undefined,
      ]
      const shapes: Record<string, string>[] = [
        {
          App: `<template>
            <p :textContent="data.msg"></p>
          </template>`,
        },
        {
          App: `<template>
            <p v-bind="{ textContent: data.msg }"></p>
          </template>`,
        },
        {
          App: `<template>
            <components.Child :textContent="data.msg" />
          </template>`,
          Child: `<template>
            <p></p>
          </template>`,
        },
      ]
      for (const srcs of shapes) {
        const seen: Record<string, string[]> = { vdom: [], vapor: [] }
        await renderParity(
          srcs,
          () => ref({ msg: values[0] }),
          async (data, root, mode) => {
            seen[mode].push(root.innerHTML)
            for (const value of values.slice(1)) {
              data.value.msg = value
              await nextTick()
              seen[mode].push(root.innerHTML)
            }
          },
        )
        expect(seen.vdom).toEqual([
          '<p>[object Object]</p>',
          '<p>1,2</p>',
          '<p>[object Map]</p>',
          '<p>1</p>',
          '<p>false</p>',
          '<p>foo</p>',
          '<p></p>',
          '<p>bar</p>',
          '<p></p>',
        ])
        expect(seen.vapor).toEqual(seen.vdom)
      }
    })
  })

  describe('setHtml', () => {
    test('should set innerHTML', () => {
      const el = document.createElement('div')
      setHtml(el, null)
      expect(el.innerHTML).toBe('')
      setHtml(el, '<p>foo</p>')
      expect(el.innerHTML).toBe('<p>foo</p>')
      setHtml(el, '<p>bar</p>')
      expect(el.innerHTML).toBe('<p>bar</p>')
    })

    test('should set an empty innerHTML on a primed element', () => {
      // `$html` has to start out undefined - an empty string makes the
      // first write a no-op and leaves the original children in place
      optimizePropertyLookup()
      const el = document.createElement('div')
      el.textContent = 'kid'
      setHtml(el, '')
      expect(el.innerHTML).toBe('')
    })
  })

  describe('v-bind modifiers on a props object', () => {
    // a `.prop` / `.attr` modifier is applied by the runtime from the `.` / `^`
    // prefix of the key, so the prefix has to survive into the generated props
    // object - component props and props merged with `v-bind="obj"` are only
    // resolved at runtime.
    async function parity(
      srcs: Record<string, string>,
      probe: (el: any) => Record<string, unknown>,
    ) {
      const seen: Record<string, unknown> = {}
      const { vdom, vapor } = await renderParity(
        srcs,
        () => ref({ payload: { a: 1 }, text: 'foo', extra: { id: 'x' } }),
        (_data, root, mode) => {
          seen[mode] = probe(root.querySelector('.target'))
        },
      )
      expect(vapor.after).toBe(vdom.after)
      expect(seen.vapor).toEqual(seen.vdom)
      return seen.vdom
    }

    test('.prop on a component is passed through as a dom prop', async () => {
      expect(
        await parity(
          {
            App: `<template><components.Child :payload.prop="data.payload" /></template>`,
            Child: `<template><div class="target"></div></template>`,
          },
          el => ({ payload: el.payload }),
        ),
      ).toEqual({ payload: { a: 1 } })
    })

    test('.prop on a component does not resolve a declared prop', async () => {
      expect(
        await parity(
          {
            App: `<template><components.Child :text.prop="data.text" /></template>`,
            Child: `<script setup>defineProps(['text'])</script><template><div class="target">{{ text }}</div></template>`,
          },
          el => ({ text: el.text, content: el.textContent }),
        ),
      ).toEqual({ text: 'foo', content: '' })
    })

    test('.prop merged with v-bind="obj" is set as a dom prop', async () => {
      expect(
        await parity(
          {
            App: `<template><div class="target" :payload.prop="data.payload" v-bind="data.extra"></div></template>`,
          },
          el => ({ payload: el.payload }),
        ),
      ).toEqual({ payload: { a: 1 } })
    })

    test('.attr merged with v-bind="obj" is set as an attribute', async () => {
      expect(
        await parity(
          {
            App: `<template><div class="target" :textContent.attr="data.text" v-bind="data.extra"></div></template>`,
          },
          el => ({
            attr: el.getAttribute('textContent'),
            content: el.textContent,
          }),
        ),
      ).toEqual({ attr: 'foo', content: '' })
    })

    // a kebab-case key must reach the runtime verbatim - camelizing it while
    // prefixing would silently rename the attribute.
    test('.attr merged with v-bind="obj" keeps a kebab-case key', async () => {
      expect(
        await parity(
          {
            App: `<template><div class="target" :data-x.attr="data.text" v-bind="data.extra"></div></template>`,
          },
          el => ({ attr: el.getAttribute('data-x') }),
        ),
      ).toEqual({ attr: 'foo' })
    })
  })

  // #6007 checked / selected are mirrored to attributes like vdom, so
  // <input type="reset">, [checked] selectors and outerHTML see them
  describe('checked / selected attributes', () => {
    // records the attribute across true -> false -> true, then the state
    // form.reset() restores from it
    async function parity(src: string, attr: string) {
      const seen: Record<string, boolean[]> = { vdom: [], vapor: [] }
      await renderParity(
        { App: `<template><form>${src}</form></template>` },
        () => ref(true),
        async (data, root, mode) => {
          const el = root.querySelector('.target') as any
          seen[mode].push(el.hasAttribute(attr))
          data.value = false
          await nextTick()
          seen[mode].push(el.hasAttribute(attr))
          data.value = true
          await nextTick()
          seen[mode].push(el.hasAttribute(attr))
          root.querySelector('form')!.reset()
          seen[mode].push(el[attr])
        },
      )
      expect(seen.vapor).toEqual(seen.vdom)
      return seen.vdom
    }

    test.each([
      `:checked="data"`,
      `:checked.prop="data"`,
      `v-bind="{ checked: data }"`,
    ])('checked via %s', async binding => {
      expect(
        await parity(
          `<input class="target" type="checkbox" ${binding}>`,
          'checked',
        ),
      ).toEqual([true, false, true, true])
    })

    test('selected on option', async () => {
      expect(
        await parity(
          `<select><option value="a">a</option><option class="target" value="b" :selected="data">b</option></select>`,
          'selected',
        ),
      ).toEqual([true, false, true, true])
    })
  })

  describe('select value with rendered options', () => {
    // the value can only be selected once the options are rendered
    test.each([
      `<select :value="data.value"><option v-for="o in data.options" :value="o">{{ o }}</option></select>`,
      `<select :value="data.value"><option :value="data.options[1]">B</option><option :value="data.options[2]">C</option></select>`,
      `<components.Select :value="data.value"><option v-for="o in data.options" :value="o">{{ o }}</option></components.Select>`,
    ])('%s', async App => {
      const seen: Record<string, string[]> = { vdom: [], vapor: [] }
      await renderParity(
        {
          App: `<template>${App}</template>`,
          Select: `<script setup>defineProps(['value'])</script><template><select :value="value"><slot /></select></template>`,
        },
        () => ref({ value: 'b', options: ['a', 'b', 'c'] }),
        async (data, root, mode) => {
          const select = root.querySelector('select')!
          seen[mode].push(select.value)
          data.value.value = 'c'
          await nextTick()
          seen[mode].push(select.value)
        },
      )
      expect(seen.vdom).toEqual(['b', 'c'])
      expect(seen.vapor).toEqual(seen.vdom)
    })
    test.each(['', ':key="o"', ':key="i"'])(
      'reapplies an unchanged value after options update (%s)',
      async key => {
        const seen: Record<string, string[]> = { vdom: [], vapor: [] }
        await renderParity(
          {
            App: `<template><select :value="data.value"><option v-for="(o, i) in data.options" ${key} :value="o">{{ o }}</option></select></template>`,
          },
          () => ref({ value: 'b', options: [] as string[] }),
          async (data, root, mode) => {
            const select = root.querySelector('select')!
            seen[mode].push(select.value)
            for (const options of [['a', 'b'], [], ['b', 'c']]) {
              data.value.options = options
              await nextTick()
              seen[mode].push(select.value)
            }
          },
        )
        expect(seen.vdom).toEqual(['', 'b', '', 'b'])
        expect(seen.vapor).toEqual(seen.vdom)
      },
    )

    test.each(['', ':key="o"', ':key="i"'])(
      'sets value after reused options on successive updates (%s)',
      async key => {
        const seen: Record<string, string[]> = { vdom: [], vapor: [] }
        await renderParity(
          {
            App: `<template><select :value="data.value"><option v-for="(o, i) in data.options" ${key} :value="o">{{ o }}</option></select></template>`,
          },
          () => ref({ value: '', options: [] as string[] }),
          async (data, root, mode) => {
            const select = root.querySelector('select')!
            for (const options of [
              ['a', 'b'],
              ['c', 'd'],
            ]) {
              data.value.options = options
              data.value.value = options[1]
              await nextTick()
              seen[mode].push(select.value)
            }
          },
        )
        expect(seen.vdom).toEqual(['b', 'd'])
        expect(seen.vapor).toEqual(seen.vdom)
      },
    )

    test.each([
      'v-bind="data.attrs" :value="data.value"',
      'v-bind="data.props"',
      ':value.prop="data.value"',
      'value="b"',
    ])('initializes select value after option bindings (%s)', async binding => {
      const seen: Record<string, string[]> = { vdom: [], vapor: [] }
      await renderParity(
        {
          App: `<template><select ${binding}><option :value="data.options[0]">A</option><option :value="data.options[1]">B</option></select></template>`,
        },
        () =>
          ref({
            attrs: { title: 'example' },
            props: { value: 'b' },
            value: 'b',
            options: ['a', 'b'],
          }),
        (_data, root, mode) => {
          seen[mode].push(root.querySelector('select')!.value)
        },
      )
      expect(seen.vdom).toEqual(['b'])
      expect(seen.vapor).toEqual(seen.vdom)
    })

    test.each(['value', '.value'])(
      'adds, removes and restores a dynamic %s binding',
      async key => {
        const seen: Record<string, string[]> = { vdom: [], vapor: [] }
        await renderParity(
          {
            App: `<template><select v-bind="data.attrs"><option v-for="o in data.options" :key="o" :value="o">{{ o }}</option></select></template>`,
          },
          () => ref({ attrs: {}, options: [] as string[] }),
          async (data, root, mode) => {
            const select = root.querySelector('select')!
            data.value.options = ['a', 'b']
            await nextTick()
            data.value.attrs = { [key]: 'd' }
            data.value.options = ['c', 'd']
            await nextTick()
            seen[mode].push(select.value)
            data.value.attrs = {}
            await nextTick()
            seen[mode].push(select.value)
            data.value.options = ['e', 'f']
            await nextTick()
            seen[mode].push(select.value)
            if (key === 'value') {
              data.value.attrs = { [key]: null }
              await nextTick()
              data.value.options = ['g', 'h']
              await nextTick()
              seen[mode].push(select.value)
            }
            data.value.attrs = { [key]: 'j' }
            data.value.options = ['i', 'j']
            await nextTick()
            seen[mode].push(select.value)
          },
        )
        expect(seen.vdom).toEqual(
          key === 'value' ? ['d', '', 'f', '', 'j'] : ['d', '', 'f', 'j'],
        )
        expect(seen.vapor).toEqual(seen.vdom)
      },
    )

    test.each(['value="b"', ':value="\'b\'"'])(
      'only initializes a constant select value (%s)',
      async binding => {
        const seen: Record<string, string[]> = { vdom: [], vapor: [] }
        await renderParity(
          {
            App: `<template><select ${binding}><option :value="data.a">A</option><option :value="data.b">B</option></select><p>{{ data.n }}</p></template>`,
          },
          () => ref({ a: 'a', b: 'b', n: 0 }),
          async (data, root, mode) => {
            const select = root.querySelector('select')!
            seen[mode].push(select.value)
            data.value.b = 'c'
            await nextTick()
            seen[mode].push(select.value)
            data.value.n++
            await nextTick()
            seen[mode].push(select.value)
          },
        )
        expect(seen.vdom).toEqual(['b', 'c', 'c'])
        expect(seen.vapor).toEqual(seen.vdom)
      },
    )

    test('disposes the value update with its conditional select', async () => {
      await renderParity(
        {
          App: `<template><select v-if="data.show" :value="data.value"><option v-for="o in data.options" :value="o">{{ o }}</option></select><p>{{ data.n }}</p></template>`,
        },
        () => ref({ show: false, value: 'b', options: ['a', 'b'], n: 0 }),
        async (data, root) => {
          data.value.show = true
          await nextTick()
          const select = root.querySelector('select')!
          expect(select.value).toBe('b')
          data.value.show = false
          await nextTick()
          select.value = 'a'
          data.value.n++
          await nextTick()
          expect(select.value).toBe('a')
          data.value.show = true
          await nextTick()
          expect(root.querySelector('select')!.value).toBe('b')
        },
      )
    })

    test('defers a value binding first added during an update', async () => {
      await renderParity(
        {
          App: `<template><select v-bind="data.attrs"><option v-for="o in data.options" :value="o">{{ o }}</option></select></template>`,
        },
        () => ref({ attrs: {}, options: [] as string[] }),
        async (data, root) => {
          data.value.options = ['a', 'b']
          await nextTick()
          data.value.attrs = { value: 'd' }
          data.value.options = ['c', 'd']
          await nextTick()
          expect(root.querySelector('select')!.value).toBe('d')
        },
      )
    })

    test.each([
      [':value="data.get()"', 'b'],
      [':value.prop="data.get()"', 'b'],
      ['v-bind="data.get()"', { value: 'b', multiple: true }],
      ['v-bind="data.get()"', { '.value': 'b', multiple: true }],
    ])(
      'reapplies %s = %j after options update without evaluating it again',
      async (binding, result) => {
        const get = vi.fn(() => result)
        const data = ref({ options: [] as string[], get })
        const App = compile(
          `<template><select ${binding}><option v-for="o in data.options" :value="o">{{ o }}</option></select></template>`,
          data,
        )
        const app = createVaporApp(App)
        const root = document.createElement('div')
        app.mount(root)
        try {
          expect(get).toHaveBeenCalledTimes(1)
          data.value.options = ['a', 'b']
          await nextTick()
          expect(root.querySelector('select')!.value).toBe('b')
          expect(get).toHaveBeenCalledTimes(1)
        } finally {
          app.unmount()
        }
      },
    )

    test.each([
      `v-bind="{ value: 'b' }"`,
      `v-bind="{ ['value']: 'b' }"`,
      `v-bind="{ title: 'example' }" :value="'b'"`,
      `:['value']="'b'"`,
      `v-on="{}" :value="'b'"`,
      `@[data.event]="data.handler" value="b"`,
    ])('reapplies a constant value from dynamic props (%s)', async binding => {
      await renderParity(
        {
          App: `<template><select ${binding}><option v-for="o in data.options" :value="o">{{ o }}</option></select></template>`,
        },
        () => ref({ options: [] as string[], event: 'change', handler: NOOP }),
        async (data, root) => {
          expect(root.querySelector('select')!.value).toBe('')
          data.value.options = ['a', 'b']
          await nextTick()
          expect(root.querySelector('select')!.value).toBe('b')
        },
      )
    })

    test.each([
      'v-bind="data.attrs"',
      ':[data.key]="true"',
      'multiple',
      ':multiple="true"',
    ])('initializes multiple before selected options (%s)', async binding => {
      const seen: Record<string, boolean[]> = { vdom: [], vapor: [] }
      await renderParity(
        {
          App: `<template><select ${binding}><option value="a" :selected="data.a">A</option><option value="b" :selected="data.b">B</option></select></template>`,
        },
        () =>
          ref({ attrs: { multiple: true }, key: 'multiple', a: true, b: true }),
        (_data, root, mode) => {
          const select = root.querySelector('select')!
          expect(select.multiple).toBe(true)
          seen[mode] = Array.from(select.options, option => option.selected)
        },
      )
      expect(seen.vdom).toEqual([true, true])
      expect(seen.vapor).toEqual(seen.vdom)
    })

    test.each([
      { type: 'number', value: 1 },
      { type: 'string', value: '1' },
      { type: 'object', value: { toString: () => '1' } },
    ])(
      'preserves a multiple selection on unrelated updates with a $type value',
      async ({ value }) => {
        const seen: Record<string, boolean[]> = { vdom: [], vapor: [] }
        await renderParity(
          {
            App: `<template><select multiple :value="data.value"><option value="1">One</option><option value="2">Two</option></select><p v-if="data.show">{{ data.count }}</p></template>`,
          },
          () => ref({ value, show: true, count: 0 }),
          async (data, root, mode) => {
            const select = root.querySelector('select')!
            expect(select.value).toBe('1')
            select.options[1].selected = true
            data.value.count++
            await nextTick()
            seen[mode] = Array.from(select.options, option => option.selected)
          },
        )
        expect(seen.vdom).toEqual([true, true])
        expect(seen.vapor).toEqual(seen.vdom)
      },
    )

    test.each([
      'v-bind="data.attrs"',
      'v-bind="data.forced"',
      ':[data.key]="data.value"',
      ':value="data.value"',
    ])('initializes value before function directives (%s)', async binding => {
      const seen: Record<string, string[]> = { vdom: [], vapor: [] }
      let values: string[] = []
      await renderParity(
        {
          App: `<script setup>const data = _data; const vCheck = _components.check</script><template><select ${binding} v-check><option :value="data.options[0]">A</option><option :value="data.options[1]">B</option></select></template>`,
        },
        () => {
          values = []
          return ref({
            attrs: { value: 'b' },
            forced: { '.value': 'b' },
            key: 'value',
            value: 'b',
            options: ['a', 'b'],
          })
        },
        (_data, _root, mode) => {
          seen[mode] = values
        },
        {
          check: (el: HTMLSelectElement) => {
            values.push(el.value)
          },
        },
      )
      expect(seen.vdom).toEqual(['b'])
      expect(seen.vapor).toEqual(seen.vdom)
    })

    test.each([':value="data.value"', 'v-bind="data.attrs"'])(
      'reapplies an unchanged value after child component options update (%s)',
      async binding => {
        const seen: Record<string, string[]> = { vdom: [], vapor: [] }
        await renderParity(
          {
            App: `<template><select ${binding}><components.Options :options="data.options" /></select></template>`,
            Options: `<script setup>defineProps(['options'])</script><template><option v-for="option in options" :value="option">{{ option }}</option></template>`,
          },
          () =>
            ref({ value: 'b', attrs: { value: 'b' }, options: [] as string[] }),
          async (data, root, mode) => {
            await nextTick()
            const select = root.querySelector('select')!
            seen[mode].push(select.value)
            for (const options of [
              ['a', 'b'],
              ['c', 'b'],
            ]) {
              data.value.options = options
              await nextTick()
              seen[mode].push(select.value)
            }
          },
        )
        expect(seen.vdom).toEqual(['', 'b', 'b'])
        expect(seen.vapor).toEqual(seen.vdom)
      },
    )

    test('preserves selection behavior for options changed only by children', async () => {
      const seen: Record<string, string[][]> = { vdom: [], vapor: [] }
      await renderParity(
        {
          App: `<template><select :value="data.value"><components.Options :options="data.options" /></select><select :value="data.value"><components.LocalOptions /></select></template>`,
          Options: `<script setup>defineProps(['options'])</script><template><option v-for="option in options" :value="option">{{ option }}</option></template>`,
          LocalOptions: `<template><option v-for="option in data.localOptions" :value="option">{{ option }}</option></template>`,
        },
        () =>
          ref({
            value: 'b',
            options: [] as string[],
            localOptions: [] as string[],
          }),
        async (data, root, mode) => {
          await nextTick()
          const record = () =>
            seen[mode].push(
              Array.from(
                root.querySelectorAll('select'),
                select => select.value,
              ),
            )
          record()
          data.value.options.push('a', 'b')
          data.value.localOptions = ['a', 'b']
          await nextTick()
          record()
          data.value.options[0] = 'c'
          data.value.localOptions[0] = 'c'
          await nextTick()
          record()
        },
      )
      expect(seen.vdom).toEqual([
        ['', ''],
        ['a', 'a'],
        ['c', 'c'],
      ])
      expect(seen.vapor).toEqual(seen.vdom)
    })

    test.each(['value="b"', `:value="'b'"`, 'v-bind="data.attrs"'])(
      'sets a select value before a function ref reads it (%s)',
      async binding => {
        const seen: Record<string, string[]> = { vdom: [], vapor: [] }
        await renderParity(
          {
            App: `<template><select ${binding} :ref="el => { if (el) data.captured.push(el.value) }"><option :value="data.a">A</option><option :value="data.b">B</option></select></template>`,
          },
          () =>
            ref({
              attrs: { value: 'b' },
              a: 'a',
              b: 'b',
              captured: [] as string[],
            }),
          (data, root, mode) => {
            seen[mode] = [
              ...data.value.captured,
              root.querySelector('select')!.value,
            ]
          },
        )
        expect(seen.vdom).toEqual(['b', 'b'])
        expect(seen.vapor).toEqual(seen.vdom)
      },
    )

    // the key-only option value is lifted to the end of the row
    test.each(['', `:ref="el => { if (el) data.captured.push(el.value) }"`])(
      'sets a select value in a keyed row after its key-only options (%s)',
      async refBinding => {
        const seen: Record<string, string[]> = { vdom: [], vapor: [] }
        await renderParity(
          {
            App: `<template><div v-for="row in data.rows" :key="row.id"><select value="x" ${refBinding}><option :value="row.id">A</option></select></div></template>`,
          },
          () => ref({ rows: [{ id: 'x' }], captured: [] as string[] }),
          (data, root, mode) => {
            seen[mode] = [
              ...data.value.captured,
              root.querySelector('select')!.value,
            ]
          },
        )
        expect(seen.vdom).toEqual(refBinding ? ['x', 'x'] : ['x'])
        expect(seen.vapor).toEqual(seen.vdom)
      },
    )

    test.each([':value="data.value"', 'v-bind="data.attrs"'])(
      'syncs select value before template ref updates on flush (%s)',
      async binding => {
        const seen: Record<string, string[]> = { vdom: [], vapor: [] }
        await renderParity(
          {
            App: `<script setup>
              import { useTemplateRef, watch } from 'vue'
              const data = _data
              const r2 = useTemplateRef('r2')
              watch(r2, el => { if (el) data.value.captured.push(el.value) }, { flush: 'sync' })
            </script><template><select ${binding} :ref="data.flag ? 'r1' : 'r2'"><option v-for="o in data.options" :value="o">{{ o }}</option></select></template>`,
          },
          () =>
            ref({
              value: 'b',
              attrs: { value: 'b' },
              options: [] as string[],
              flag: true,
              captured: [] as string[],
            }),
          async (data, _root, mode) => {
            data.value.captured.length = 0
            data.value.options = ['a', 'b']
            data.value.flag = false
            await nextTick()
            seen[mode] = [...data.value.captured]
          },
        )
        expect(seen.vdom).toEqual(['b'])
        expect(seen.vapor).toEqual(seen.vdom)
      },
    )

    test('syncs select value on update when v-bind and direct option update together', async () => {
      const seen: Record<string, string[]> = { vdom: [], vapor: [] }
      await renderParity(
        {
          App: `<template><select v-bind="data.attrs"><option :value="data.a">A</option><option :value="data.b">B</option></select></template>`,
        },
        () =>
          ref({
            attrs: { value: 'a' } as Record<string, any>,
            a: 'a',
            b: 'b',
          }),
        async (data, root, mode) => {
          const select = root.querySelector('select')!
          seen[mode].push(select.value)
          data.value.attrs = { value: 'd' }
          data.value.b = 'd'
          await nextTick()
          seen[mode].push(select.value)
          data.value.b = 'e'
          data.value.attrs = { value: 'e' }
          await nextTick()
          seen[mode].push(select.value)
        },
      )
      expect(seen.vdom).toEqual(['a', 'd', 'e'])
      expect(seen.vapor).toEqual(seen.vdom)
    })

    test('only syncs the select whose options updated', async () => {
      const stringify1 = vi.fn(() => 'b')
      const stringify2 = vi.fn(() => 'd')
      const data = ref({
        count: 0,
        v1: { toString: stringify1 },
        v2: { toString: stringify2 },
        opts1: [] as string[],
        opts2: ['c', 'd'],
      })
      const App = compile(
        `<template><p>{{ data.count }}</p><select :value="data.v1"><option v-for="o in data.opts1" :value="o">{{ o }}</option></select><select :value="data.v2"><option v-for="o in data.opts2" :value="o">{{ o }}</option></select></template>`,
        data,
      )
      const app = createVaporApp(App)
      const root = document.createElement('div')
      app.mount(root)
      try {
        stringify1.mockClear()
        stringify2.mockClear()
        data.value.count++
        await nextTick()
        expect(stringify1).not.toHaveBeenCalled()
        expect(stringify2).not.toHaveBeenCalled()

        data.value.opts1 = ['a', 'b']
        await nextTick()
        expect(root.querySelectorAll('select')[0].value).toBe('b')
        expect(stringify1).toHaveBeenCalledTimes(1)
        expect(stringify2).not.toHaveBeenCalled()
      } finally {
        app.unmount()
      }
    })

    test('syncs select value when options inside optgroup or v-if update', async () => {
      const seen: Record<string, string[][]> = { vdom: [], vapor: [] }
      await renderParity(
        {
          App: `<template><select :value="data.v1"><optgroup label="G"><option v-for="o in data.opts" :value="o">{{ o }}</option></optgroup></select><select :value="data.v2"><option value="a">A</option><option v-if="data.show" value="b">B</option></select></template>`,
        },
        () => ref({ v1: 'b', v2: 'b', opts: [] as string[], show: false }),
        async (data, root, mode) => {
          const record = () =>
            seen[mode].push(
              Array.from(root.querySelectorAll('select'), s => s.value),
            )
          record()
          data.value.opts = ['a', 'b']
          data.value.show = true
          await nextTick()
          record()
        },
      )
      expect(seen.vdom).toEqual([
        ['', ''],
        ['b', 'b'],
      ])
      expect(seen.vapor).toEqual(seen.vdom)
    })

    test('syncs fallthrough select value when child options update', async () => {
      const seen: Record<string, string[]> = { vdom: [], vapor: [] }
      await renderParity(
        {
          App: `<template><components.MySelect :value="data.value" :options="data.options" /></template>`,
          MySelect: `<script setup>defineProps(['options'])</script><template><select><option v-for="o in options" :value="o">{{ o }}</option></select></template>`,
        },
        () => ref({ value: 'b', options: [] as string[] }),
        async (data, root, mode) => {
          const select = root.querySelector('select')!
          seen[mode].push(select.value)
          for (const options of [
            ['a', 'b'],
            ['c', 'b'],
          ]) {
            data.value.options = options
            await nextTick()
            seen[mode].push(select.value)
          }
        },
      )
      expect(seen.vdom).toEqual(['', 'b', 'b'])
      expect(seen.vapor).toEqual(seen.vdom)
    })

    test.each([
      ':value="data.value"',
      'v-bind="data.attrs"',
      'v-model="data.value"',
    ])(
      'syncs %s when a direct option before a conditional option changes',
      async binding => {
        await renderParity(
          {
            App: `<template><select ${binding}><option :value="data.option">A</option><option v-if="data.show" value="c">C</option></select></template>`,
          },
          () =>
            ref({ value: 'b', attrs: { value: 'b' }, option: 'a', show: true }),
          async (data, root) => {
            const select = root.querySelector('select')!
            expect(select.selectedIndex).toBe(-1)
            data.value.option = 'b'
            await nextTick()
            expect(select.value).toBe('b')
          },
        )
      },
    )

    test('syncs fallthrough select value when a direct option changes', async () => {
      await renderParity(
        {
          App: `<template><components.MySelect :value="data.value" :option="data.option" /></template>`,
          MySelect: `<script setup>defineProps(['option'])</script><template><select><option value="a">A</option><option :value="option">B</option></select></template>`,
        },
        () => ref({ value: 'b', option: 'c' }),
        async (data, root) => {
          const select = root.querySelector('select')!
          expect(select.selectedIndex).toBe(-1)
          data.value.option = 'b'
          await nextTick()
          expect(select.value).toBe('b')
        },
      )
    })

    test.each([':value="data.value"', 'v-model="data.value"'])(
      'keeps %s when selectedIndex falls through to a static select',
      async binding => {
        await renderParity(
          {
            App: `<template><components.MySelect :selectedIndex="data.index" /></template>`,
            MySelect: `<template><select ${binding}><option>a</option><option>b</option></select></template>`,
          },
          () => ref({ value: 'b', index: 1 }),
          async (data, root) => {
            const select = root.querySelector('select')!
            expect(select.value).toBe('b')
            data.value.index = 0
            await nextTick()
            expect(select.value).toBe('b')
          },
        )
      },
    )

    test('applies spread select value after key-only option bindings in a keyed row', async () => {
      await renderParity(
        {
          App: `<template><div v-for="row in data.rows" :key="row.id"><select v-bind="data.attrs"><option :value="row.id">A</option></select></div></template>`,
        },
        () => ref({ rows: [{ id: 'x' }], attrs: { value: 'x' } }),
        (_data, root) => {
          expect(root.querySelector('select')!.value).toBe('x')
        },
      )
    })

    test('reapplies a key-only select value when a direct option changes', async () => {
      await renderParity(
        {
          App: `<template><div v-for="row in data.rows" :key="row.id"><select :value="row.id"><option :value="data.option">A</option></select></div></template>`,
        },
        () => ref({ rows: [{ id: 'b' }], option: 'a' }),
        async (data, root) => {
          const select = root.querySelector('select')!
          expect(select.selectedIndex).toBe(-1)
          data.value.option = 'b'
          await nextTick()
          expect(select.value).toBe('b')
        },
      )
    })

    test.each(['div', 'components.Wrapper'])(
      'syncs a select inside %s when a selector updates its options',
      async wrapper => {
        await renderParity(
          {
            App: `<template><${wrapper}><select v-model="data.value"><option v-for="o in data.options" :key="o.id" :value="o.id === data.active ? 'x' : 'y'">{{ o.id }}</option></select></${wrapper}></template>`,
            Wrapper: `<template><div><slot /></div></template>`,
          },
          () => ref({ options: [{ id: 1 }, { id: 2 }], active: 1, value: 'x' }),
          async (data, root) => {
            const select = root.querySelector('select')!
            expect(select.selectedIndex).toBe(0)
            data.value.active = 2
            await nextTick()
            expect(select.selectedIndex).toBe(1)
          },
        )
      },
    )

    test.each([':value="data.value"', 'v-model="data.value"'])(
      'syncs %s when a directive updates a listed option',
      async binding => {
        const data = ref({ value: 'b', options: [{ value: 'a' }] })
        const App = compile(
          `<script setup>
            const data = _data
            const vOptionValue = _components.optionValue
          </script>
          <template><div><select ${binding}><option v-for="o in data.options" v-option-value="o.value">A</option></select></div></template>`,
          data,
          {
            optionValue(el: HTMLOptionElement, get: () => string) {
              renderEffect(() => {
                el.value = get()
              })
            },
          },
        )
        const root = document.createElement('div')
        const app = createVaporApp(App)
        app.mount(root)
        try {
          const select = root.querySelector('select')!
          expect(select.selectedIndex).toBe(-1)
          data.value.options[0].value = 'b'
          await nextTick()
          expect(select.value).toBe('b')
          expect(select.selectedIndex).toBe(0)
        } finally {
          app.unmount()
        }
      },
    )

    test.each([
      `v-bind="row.id === data.active ? { value: 'b' } : { value: 'a' }"`,
      `:value="row.value" :selectedIndex="row.id === data.active ? 0 : 1"`,
    ])(
      'orders select bindings before the final value in a keyed row with %s',
      async binding => {
        await renderParity(
          {
            App: `<template><div v-for="row in data.rows" :key="row.id"><select ${binding}><option>a</option><option>b</option></select></div></template>`,
          },
          () => ref({ rows: [{ id: 1, value: 'b' }], active: 1 }),
          (_data, root) => {
            expect(root.querySelector('select')!.value).toBe('b')
          },
        )
      },
    )

    test('sets multiple before selected on a sibling select in a keyed row', async () => {
      await renderParity(
        {
          App: `<template><div v-for="row in data.rows" :key="row.id">
            <select value="x"><option value="x">X</option></select>
            <select :multiple="row.id === data.active">
              <option :selected="data.checked">a</option>
              <option :selected="data.checked">b</option>
            </select>
          </div></template>`,
        },
        () => ref({ rows: [{ id: 1 }], active: 1, checked: true }),
        (_, root) => {
          const select = root.querySelectorAll('select')[1]
          expect(select.multiple).toBe(true)
          expect(Array.from(select.options, o => o.selected)).toEqual([
            true,
            true,
          ])
        },
      )
    })

    test('sets the id of a sibling input before its function ref in a keyed row', async () => {
      await renderParity(
        {
          App: `<template><div v-for="row in data.rows" :key="row.id">
            <select value="x"><option value="x">X</option></select>
            <input :id="row.id" :ref="el => { if (el) data.ids.push(el.id) }">
          </div></template>`,
        },
        () => ref({ rows: [{ id: 'one' }], ids: [] as string[] }),
        (data, root) => {
          expect(root.querySelector('input')!.id).toBe('one')
          expect(data.value.ids).toEqual(['one'])
        },
      )
    })
  })
})

test('preserves an empty static class alongside inactive class bindings', async () => {
  const { vdom, vapor } = await renderParity(
    {
      App: `<template><div>
        <i class="" :class="{ active: data.active }" />
        <b :class="{ active: data.active, extra: data.extra }" class=" " />
      </div></template>`,
    },
    () => ref({ active: false, extra: false }),
    () => {},
  )
  expect(vdom.after).toBe('<div><i class=""></i><b class=""></b></div>')
  expect(vapor.after).toBe(vdom.after)
})

test.each([true, false])(
  'keeps an unchanged class from overwriting className or ^class (active: %s)',
  async active => {
    await renderParity(
      {
        App: `<template><div>
          <i :className="data.name" :class="{ active: data.active }" />
          <b :className="data.name" :class="{ active: data.active, other: data.other }" />
          <span v-bind="{ '^class': data.name, class: { active: data.active } }" />
        </div></template>`,
      },
      () => ref({ active, other: false, name: 'initial' }),
      async (data, root, mode) => {
        const expectClass = (value: string) => {
          const classes = Array.from(root.querySelectorAll('i, b, span'), el =>
            el.getAttribute('class'),
          )
          expect(classes, mode).toEqual([value, value, value])
        }
        expectClass(active ? 'active' : '')
        data.value.name = 'updated'
        await nextTick()
        expectClass('updated')
        data.value.active = !active
        await nextTick()
        expectClass(active ? '' : 'active')
      },
    )
  },
)

test('preserves className after an initially inactive class', async () => {
  await renderParity(
    {
      App: `<template><div :title="data.title">
        <i :class="{ active: data.active }" className="base" />
        <b :class="{ active: data.active }" :className="data.name" />
      </div></template>`,
    },
    () => ref({ active: false, name: 'initial', title: 'before' }),
    async (data, root, mode) => {
      const classes = () =>
        Array.from(root.querySelectorAll('i, b'), el => el.className)
      expect(classes(), mode).toEqual(['base', 'initial'])
      data.value.title = 'after'
      await nextTick()
      expect(classes(), mode).toEqual(['base', 'initial'])
      data.value.active = true
      await nextTick()
      expect(classes(), mode).toEqual(['active', 'active'])
    },
  )
})

test('object v-bind omits nullish classes on HTML and SVG across updates', async () => {
  await renderParity(
    {
      App: `<template><div><i v-bind="data" /><svg v-bind="data" /></div></template>`,
    },
    () => ref({ class: null }),
    async (data, root, mode) => {
      const classes = () =>
        Array.from(root.querySelectorAll('i, svg'), el =>
          el.getAttribute('class'),
        )
      expect(classes(), mode).toEqual([null, null])
      for (const value of [undefined, null, 'active', undefined, '', null]) {
        data.value = { class: value }
        await nextTick()
        expect(classes(), mode).toEqual([value ?? null, value ?? null])
      }
    },
  )
})

test('object v-bind keeps an empty normalized class when only title changes', async () => {
  await renderParity(
    {
      App: `<template><div><i v-bind="data" /><svg v-bind="data" /></div></template>`,
    },
    () => ref({ class: { active: false }, title: 'one' }),
    async (data, root, mode) => {
      const classes = () =>
        Array.from(root.querySelectorAll('i, svg'), el =>
          el.getAttribute('class'),
        )
      expect(classes(), mode).toEqual(['', ''])
      data.value.title = 'two'
      await nextTick()
      expect(classes(), mode).toEqual(['', ''])
    },
  )
})

test('preserves object key ordering and overrides in SVG classes', async () => {
  const { vdom, vapor } = await renderParity(
    {
      App: `<template><svg>
        <g :class="{ active: data, 1: true }" />
        <g :class="{ active: data, active: false }" />
      </svg></template>`,
    },
    () => ref(true),
    () => {},
  )
  expect(vdom.after).toBe('<svg><g class="1 active"></g><g class=""></g></svg>')
  expect(vapor.after).toBe(vdom.after)
})

test('object v-bind only patches own keys of the copied props', () => {
  const data = ref({ id: 'own', ['__proto__']: { title: 'inherited' } })
  const App = compile(`<template><div v-bind="data" /></template>`, data)
  const host = document.createElement('div')
  const app = createVaporApp(App)
  app.mount(host)
  try {
    expect(host.innerHTML).toBe('<div id="own"></div>')
  } finally {
    app.unmount()
  }
})
