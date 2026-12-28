import type { MockedFunction } from 'vite-plus/test'
import type { VaporElement } from '../src/apiDefineCustomElement'
import { compile, compileToVaporRender } from './_utils'
import { DynamicFragment, SlotFragment } from '../src/fragment'
import { VaporComponentFlags, VaporSlotFlags } from '@vue/shared'
import {
  type HMRRuntime,
  type Ref,
  type VueElement,
  createApp,
  defineCustomElement,
  h,
  inject,
  nextTick,
  onBeforeMount,
  onMounted,
  provide,
  ref,
  toDisplayString,
  useHost,
  useInstanceInfo,
  useShadowRoot,
} from '@vue/runtime-dom'
import {
  VaporTeleport,
  child,
  createComponent,
  createIf,
  createPlainElement,
  createSlot,
  createVaporApp,
  defineVaporAsyncComponent,
  defineVaporComponent,
  defineVaporCustomElement,
  defineVaporSSRCustomElement,
  delegateEvents,
  enableScopeId,
  next,
  on,
  renderEffect,
  setInsertionState,
  setText,
  setValue,
  template,
  txt,
} from '../src'

declare var __VUE_HMR_RUNTIME__: HMRRuntime

describe('defineVaporCustomElement', () => {
  const container = document.createElement('div')
  document.body.appendChild(container)

  beforeEach(() => {
    container.innerHTML = ''
  })

  delegateEvents('input', 'click', 'mousedown')
  function render(tag: string, props: any) {
    const root = document.createElement('div')
    document.body.appendChild(root)
    createVaporApp({
      setup() {
        return createPlainElement(
          tag,
          props,
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    }).mount(root)

    return {
      container: root,
    }
  }

  describe('mounting/unmount', () => {
    const E = defineVaporCustomElement({
      props: {
        msg: {
          type: String,
          default: 'hello',
        },
      },
      setup(props: any) {
        const n0 = template('<div> </div>', 1)() as any
        const x0 = txt(n0) as any
        renderEffect(() => setText(x0, toDisplayString(props.msg)))
        return n0
      },
    })
    customElements.define('my-element', E)

    test('should work', () => {
      container.innerHTML = `<my-element></my-element>`
      const e = container.childNodes[0] as VaporElement
      expect(e).toBeInstanceOf(E)
      expect(e._instance).toBeTruthy()
      expect(e.shadowRoot!.innerHTML).toBe(`<div>hello</div>`)
    })

    test('should work w/ manual instantiation', () => {
      const e = new E({ msg: 'inline' })
      // should lazy init
      expect(e._instance).toBe(null)
      // should initialize on connect
      container.appendChild(e)
      expect(e._instance).toBeTruthy()
      expect(e.shadowRoot!.innerHTML).toBe(`<div>inline</div>`)
    })

    test('should unmount on remove', async () => {
      container.innerHTML = `<my-element></my-element>`
      const e = container.childNodes[0] as VaporElement
      container.removeChild(e)
      await nextTick()
      expect(e._instance).toBe(null)
      expect(e.shadowRoot!.innerHTML).toBe('')
    })

    test('When elements move, avoid prematurely disconnecting MutationObserver', async () => {
      const CustomInput = defineVaporCustomElement({
        props: ['value'],
        emits: ['update'],
        setup(props: any, { emit }: any) {
          const n0 = template('<input type="number">', 1)() as any
          n0.$evtinput = () => {
            const num = (n0 as HTMLInputElement).valueAsNumber
            emit('update', Number.isNaN(num) ? null : num)
          }
          renderEffect(() => {
            setValue(n0, props.value)
          })
          return n0
        },
      })
      customElements.define('my-el-input', CustomInput)
      const num = ref('12')
      const containerComp = defineVaporComponent({
        setup() {
          const n1 = template('<div><!><div id="move"></div></div>', 1)() as any
          setInsertionState(n1, child(n1))
          createPlainElement('my-el-input', () => ({
            value: num.value,
            onInput: ($event: CustomEvent) => {
              num.value = $event.detail[0]
            },
          }))
          return n1
        },
      })
      const app = createVaporApp(containerComp)
      const container = document.createElement('div')
      document.body.appendChild(container)
      app.mount(container)
      const myInputEl = container.querySelector('my-el-input')!
      const inputEl = myInputEl.shadowRoot!.querySelector('input')!
      await nextTick()
      expect(inputEl.value).toBe('12')
      const moveEl = container.querySelector('#move')!
      moveEl.append(myInputEl)
      await nextTick()
      myInputEl.removeAttribute('value')
      await nextTick()
      await nextTick()
      expect(inputEl.value).toBe('')
    })

    test('should not unmount on move', async () => {
      container.innerHTML = `<div><my-element></my-element></div>`
      const e = container.childNodes[0].childNodes[0] as VaporElement
      const i = e._instance
      // moving from one parent to another - this will trigger both disconnect
      // and connected callbacks synchronously
      container.appendChild(e)
      await nextTick()
      // should be the same instance
      expect(e._instance).toBe(i)
      expect(e.shadowRoot!.innerHTML).toBe('<div>hello</div>')
    })

    test('remove then insert again', async () => {
      container.innerHTML = `<my-element></my-element>`
      const e = container.childNodes[0] as VaporElement
      container.removeChild(e)
      await nextTick()
      expect(e._instance).toBe(null)
      expect(e.shadowRoot!.innerHTML).toBe('')
      container.appendChild(e)
      expect(e._instance).toBeTruthy()
      expect(e.shadowRoot!.innerHTML).toBe('<div>hello</div>')
    })
  })

  describe('props', () => {
    const E = defineVaporCustomElement({
      props: {
        foo: [String, null],
        bar: Object,
        bazQux: null,
        value: null,
      },
      setup(props: any) {
        const n0 = template('<div> </div>', 1)() as any
        const x0 = txt(n0) as any
        const n1 = template('<div> </div>', 1)() as any
        const x1 = txt(n1) as any

        renderEffect(() => setText(x0, props.foo || ''))
        renderEffect(() =>
          setText(x1, props.bazQux || (props.bar && props.bar.x)),
        )
        return [n0, n1]
      },
    })
    customElements.define('my-el-props', E)

    test('renders custom element w/ correct object prop value', () => {
      const { container } = render('my-el-props', () => ({
        value: {
          x: 1,
        },
      }))

      const el = container.children[0]
      expect((el as any).value).toEqual({ x: 1 })
    })

    test('props via attribute', async () => {
      // bazQux should map to `baz-qux` attribute
      container.innerHTML = `<my-el-props foo="hello" baz-qux="bye"></my-el-props>`
      const e = container.childNodes[0] as VaporElement
      expect(e.shadowRoot!.innerHTML).toBe('<div>hello</div><div>bye</div>')

      // change attr
      e.setAttribute('foo', 'changed')
      await nextTick()
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe('<div>changed</div><div>bye</div>')

      e.setAttribute('baz-qux', 'changed')
      await nextTick()
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe(
        '<div>changed</div><div>changed</div>',
      )
    })

    test('updates nested child component when prop changes', async () => {
      const Child = defineVaporComponent({
        props: {
          msg: String,
        },
        setup(props: any) {
          const n0 = template('<span> </span>', 1)() as any
          const x0 = txt(n0) as any
          renderEffect(() => setText(x0, props.msg))
          return n0
        },
      })
      const E = defineVaporCustomElement({
        props: {
          msg: String,
        },
        setup(props: any) {
          const n0 = template('<div></div>', 1)() as any
          setInsertionState(n0)
          createComponent(Child, () => ({ msg: props.msg }))
          return n0
        },
      })
      customElements.define('my-el-props-nested-child-update', E)
      container.innerHTML = `<my-el-props-nested-child-update msg="one"></my-el-props-nested-child-update>`
      const e = container.childNodes[0] as VaporElement
      expect(e.shadowRoot!.innerHTML).toBe('<div><span>one</span></div>')

      e.setAttribute('msg', 'two')
      await nextTick()
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe('<div><span>two</span></div>')
    })

    test('props via properties', async () => {
      const e = new E()
      e.foo = 'one'
      e.bar = { x: 'two' }
      container.appendChild(e)
      expect(e.shadowRoot!.innerHTML).toBe('<div>one</div><div>two</div>')

      // reflect
      // should reflect primitive value
      expect(e.getAttribute('foo')).toBe('one')
      // should not reflect rich data
      expect(e.hasAttribute('bar')).toBe(false)

      e.foo = 'three'
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe('<div>three</div><div>two</div>')
      expect(e.getAttribute('foo')).toBe('three')

      e.foo = null
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe('<div></div><div>two</div>')
      expect(e.hasAttribute('foo')).toBe(false)

      e.foo = undefined
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe('<div></div><div>two</div>')
      expect(e.hasAttribute('foo')).toBe(false)
      expect(e.foo).toBe(undefined)

      e.bazQux = 'four'
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe('<div></div><div>four</div>')
      expect(e.getAttribute('baz-qux')).toBe('four')
    })

    test('preserves function-valued properties without calling them during delivery', async () => {
      const first = vi.fn(() => 'first')
      const second = vi.fn(() => 'second')
      let readCallback!: () => Function | undefined
      const FunctionElement = defineVaporCustomElement({
        props: { callback: Function },
        setup(props) {
          readCallback = () => props.callback
          return template('<div>child</div>')()
        },
      })
      customElements.define('my-el-function-property', FunctionElement)
      const element = new FunctionElement({ callback: first })
      container.appendChild(element)

      expect(readCallback()).toBe(first)
      expect(first).not.toHaveBeenCalled()

      element.callback = second
      expect(readCallback()).toBe(first)
      await nextTick()
      expect(readCallback()).toBe(second)
      expect(first).not.toHaveBeenCalled()
      expect(second).not.toHaveBeenCalled()
      expect(readCallback()!()).toBe('second')
      expect(second).toHaveBeenCalledTimes(1)
    })

    test('props via attributes and properties changed together', async () => {
      const e = new E()
      e.foo = 'foo1'
      e.bar = { x: 'bar1' }
      container.appendChild(e)
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe('<div>foo1</div><div>bar1</div>')

      // change attr then property
      e.setAttribute('foo', 'foo2')
      e.bar = { x: 'bar2' }
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe('<div>foo2</div><div>bar2</div>')
      expect(e.getAttribute('foo')).toBe('foo2')
      expect(e.hasAttribute('bar')).toBe(false)

      // change prop then attr
      e.bar = { x: 'bar3' }
      e.setAttribute('foo', 'foo3')
      await nextTick()
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe('<div>foo3</div><div>bar3</div>')
      expect(e.getAttribute('foo')).toBe('foo3')
      expect(e.hasAttribute('bar')).toBe(false)
    })

    test('props via hyphen property', async () => {
      const Comp = defineVaporCustomElement({
        props: {
          fooBar: Boolean,
        },
        setup() {
          return template('Comp')()
        },
      })
      customElements.define('my-el-comp', Comp)

      const { container } = render('my-el-comp', () => ({
        'foo-bar': true,
      }))

      const el = container.children[0]
      expect((el as any).outerHTML).toBe('<my-el-comp foo-bar=""></my-el-comp>')
    })

    test('attribute -> prop type casting', async () => {
      const E = defineVaporCustomElement({
        props: {
          fooBar: Number, // test casting of camelCase prop names
          bar: Boolean,
          baz: String,
        },
        setup(props: any) {
          const n0 = template(' ')() as any
          renderEffect(() => {
            const texts = []
            texts.push(
              toDisplayString(props.fooBar),
              toDisplayString(typeof props.fooBar),
              toDisplayString(props.bar),
              toDisplayString(typeof props.bar),
              toDisplayString(props.baz),
              toDisplayString(typeof props.baz),
            )
            setText(n0, texts.join(' '))
          })
          return n0
        },
      })
      customElements.define('my-el-props-cast', E)
      container.innerHTML = `<my-el-props-cast foo-bar="1" baz="12345"></my-el-props-cast>`
      const e = container.childNodes[0] as VaporElement
      expect(e.shadowRoot!.innerHTML).toBe(
        `1 number false boolean 12345 string`,
      )

      e.setAttribute('bar', '')
      await nextTick()
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe(`1 number true boolean 12345 string`)

      e.setAttribute('foo-bar', '2e1')
      await nextTick()
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe(
        `20 number true boolean 12345 string`,
      )

      e.setAttribute('baz', '2e1')
      await nextTick()
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe(`20 number true boolean 2e1 string`)
    })

    test('attr casting w/ programmatic creation', () => {
      const E = defineVaporCustomElement({
        props: {
          foo: Number,
        },
        setup(props: any) {
          const n0 = template(' ')() as any
          renderEffect(() => {
            setText(n0, `foo type: ${typeof props.foo}`)
          })
          return n0
        },
      })
      customElements.define('my-element-programmatic', E)
      const el = document.createElement('my-element-programmatic') as any
      el.setAttribute('foo', '123')
      container.appendChild(el)
      expect(el.shadowRoot.innerHTML).toBe(`foo type: number`)
    })

    test('handling properties set before upgrading', () => {
      const E = defineVaporCustomElement({
        props: {
          foo: String,
          dataAge: Number,
        },
        setup(props: any) {
          expect(props.foo).toBe('hello')
          expect(props.dataAge).toBe(5)

          const n0 = template('<div> </div>', 1)() as any
          const x0 = txt(n0) as any
          renderEffect(() => setText(x0, `foo: ${props.foo}`))
          return n0
        },
      })
      const el = document.createElement('my-el-upgrade') as any
      el.foo = 'hello'
      el.dataset.age = 5
      el.notProp = 1
      container.appendChild(el)
      customElements.define('my-el-upgrade', E)
      expect(el.shadowRoot.firstChild.innerHTML).toBe(`foo: hello`)
      // should not reflect if not declared as a prop
      expect(el.hasAttribute('not-prop')).toBe(false)
    })

    test('handle properties set before connecting', () => {
      const obj = { a: 1 }
      const E = defineVaporCustomElement({
        props: {
          foo: String,
          post: Object,
        },
        setup(props: any) {
          expect(props.foo).toBe('hello')
          expect(props.post).toBe(obj)

          const n0 = template(' ', 1)() as any
          renderEffect(() => setText(n0, JSON.stringify(props.post)))
          return n0
        },
      })
      customElements.define('my-el-preconnect', E)
      const el = document.createElement('my-el-preconnect') as any
      el.foo = 'hello'
      el.post = obj

      container.appendChild(el)
      expect(el.shadowRoot.innerHTML).toBe(JSON.stringify(obj))
    })

    test('handle components with no props', async () => {
      const E = defineVaporCustomElement({
        setup() {
          return template('<div>foo</div>', 1)()
        },
      })
      customElements.define('my-element-noprops', E)
      const el = document.createElement('my-element-noprops')
      container.appendChild(el)
      await nextTick()
      expect(el.shadowRoot!.innerHTML).toMatchInlineSnapshot('"<div>foo</div>"')
    })

    test('set number value in dom property', async () => {
      const E = defineVaporCustomElement({
        props: {
          'max-age': Number,
        },
        setup(props: any) {
          const n0 = template(' ')() as any
          renderEffect(() => {
            setText(n0, `max age: ${props.maxAge}/type: ${typeof props.maxAge}`)
          })
          return n0
        },
      })
      customElements.define('my-element-number-property', E)
      const el = document.createElement('my-element-number-property') as any
      container.appendChild(el)
      el.maxAge = 50
      expect(el.maxAge).toBe(50)
      await nextTick()
      expect(el.shadowRoot.innerHTML).toBe('max age: 50/type: number')
    })

    test('should reflect default value', () => {
      const E = defineVaporCustomElement({
        props: {
          value: {
            type: String,
            default: 'hi',
          },
        },
        setup(props: any) {
          const n0 = template(' ')() as any
          renderEffect(() => setText(n0, props.value))
          return n0
        },
      })
      customElements.define('my-el-default-val', E)
      container.innerHTML = `<my-el-default-val></my-el-default-val>`
      const e = container.childNodes[0] as any
      expect(e.value).toBe('hi')
    })

    test('Boolean prop with default true', async () => {
      const E = defineVaporCustomElement({
        props: {
          foo: {
            type: Boolean,
            default: true,
          },
        },
        setup(props: any) {
          const n0 = template(' ')() as any
          renderEffect(() => setText(n0, String(props.foo)))
          return n0
        },
      })
      customElements.define('my-el-default-true', E)
      container.innerHTML = `<my-el-default-true></my-el-default-true>`
      const e = container.childNodes[0] as HTMLElement & { foo: any },
        shadowRoot = e.shadowRoot as ShadowRoot
      expect(shadowRoot.innerHTML).toBe('true')
      e.foo = undefined
      await nextTick()
      expect(shadowRoot.innerHTML).toBe('true')
      e.foo = false
      await nextTick()
      expect(shadowRoot.innerHTML).toBe('false')
      e.foo = null
      await nextTick()
      expect(shadowRoot.innerHTML).toBe('null')
      e.foo = ''
      await nextTick()
      expect(shadowRoot.innerHTML).toBe('true')
    })

    test('support direct setup function syntax with extra options', () => {
      const E = defineVaporCustomElement(
        (props: any) => {
          const n0 = template(' ')() as any
          renderEffect(() => setText(n0, props.text))
          return n0
        },
        {
          props: {
            text: String,
          },
        },
      )
      customElements.define('my-el-setup-with-props', E)
      container.innerHTML = `<my-el-setup-with-props text="hello"></my-el-setup-with-props>`
      const e = container.childNodes[0] as VaporElement
      expect(e.shadowRoot!.innerHTML).toBe('hello')
    })

    test('prop types validation', async () => {
      const E = defineVaporCustomElement({
        props: {
          num: {
            type: [Number, String],
          },
          bool: {
            type: Boolean,
          },
        },
        setup(props: any) {
          const n0 = template(
            '<div><span> </span><span> </span></div>',
            1,
          )() as any
          const n1 = child(n0) as any
          const n2 = next(n1) as any
          const x0 = txt(n1) as any
          const x1 = txt(n2) as any
          renderEffect(() => setText(x0, `${props.num} is ${typeof props.num}`))
          renderEffect(() =>
            setText(x1, `${props.bool} is ${typeof props.bool}`),
          )
          return n0
        },
      })

      customElements.define('my-el-with-type-props', E)
      const { container } = render('my-el-with-type-props', () => ({
        num: 1,
        bool: true,
      }))
      const e = container.childNodes[0] as VaporElement
      // @ts-expect-error
      expect(e.num).toBe(1)
      // @ts-expect-error
      expect(e.bool).toBe(true)
      expect(e.shadowRoot!.innerHTML).toBe(
        '<div><span>1 is number</span><span>true is boolean</span></div>',
      )
    })
  })

  describe('attrs', () => {
    const E = defineVaporCustomElement({
      setup(_: any, { attrs }: any) {
        const n0 = template('<div> </div>', 1)() as any
        const x0 = txt(n0) as any
        renderEffect(() => setText(x0, toDisplayString(attrs.foo)))
        return n0
      },
    })
    customElements.define('my-el-attrs', E)

    test('attrs via attribute', async () => {
      container.innerHTML = `<my-el-attrs foo="hello"></my-el-attrs>`
      const e = container.childNodes[0] as VaporElement
      expect(e.shadowRoot!.innerHTML).toBe('<div foo="hello">hello</div>')

      e.setAttribute('foo', 'changed')
      await nextTick()
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe('<div foo="changed">changed</div>')
    })

    test('attr added after mount falls through when none existed at mount', async () => {
      const E = defineVaporCustomElement({
        props: { msg: String },
        setup(props: any) {
          const n0 = template('<div> </div>', 1)() as any
          const x0 = txt(n0) as any
          renderEffect(() => setText(x0, toDisplayString(props.msg)))
          return n0
        },
      })
      customElements.define('my-el-late-attr', E)
      container.innerHTML = `<my-el-late-attr></my-el-late-attr>`
      const e = container.childNodes[0] as VaporElement
      expect(e.shadowRoot!.innerHTML).toBe('<div></div>')

      e.setAttribute('foo', 'bar')
      await nextTick()
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe('<div foo="bar"></div>')

      e.removeAttribute('foo')
      await nextTick()
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe('<div></div>')
    })

    test('non-declared properties should not show up in $attrs', () => {
      const e = new E()
      // @ts-expect-error
      e.foo = '123'
      container.appendChild(e)
      expect(e.shadowRoot!.innerHTML).toBe('<div></div>')
    })

    // #12408
    test('should set number tabindex as attribute', () => {
      const { container: root } = render('my-el-attrs', () => ({
        tabindex: 1,
        'data-test': true,
      }))
      const el = root.children[0] as HTMLElement
      expect(el.getAttribute('tabindex')).toBe('1')
      expect(el.getAttribute('data-test')).toBe('true')
    })

    test('should keep undeclared native attrs as attrs', () => {
      const { container: root } = render('my-el-attrs', () => ({
        translate: 'no',
      }))
      const el = root.children[0] as HTMLElement
      expect(el.getAttribute('translate')).toBe('no')
      expect(el.translate).toBe(false)
    })

    // https://github.com/vuejs/core/issues/12964
    // Disabled because of missing support for `delegatesFocus` in jsdom
    // https://github.com/jsdom/jsdom/issues/3418
    // use vitest browser mode instead
    test.todo('shadowRoot should be initialized with delegatesFocus', () => {
      const E = defineVaporCustomElement(
        {
          setup() {
            return template('<input tabindex="1">', 1)()
          },
        },
        { shadowRootOptions: { delegatesFocus: true } },
      )
      customElements.define('my-el-with-delegate-focus', E)

      const e = new E()
      container.appendChild(e)
      expect(e.shadowRoot!.delegatesFocus).toBe(true)
    })
  })

  describe('emits', () => {
    const CompDef = defineVaporComponent({
      setup(_, { emit }) {
        emit('created')
        const n0 = template('<div></div>', 1)() as any
        n0.$evtclick = () => {
          emit('my-click', 1)
        }
        n0.$evtmousedown = () => {
          emit('myEvent', 1) // validate hyphenation
        }
        on(n0, 'wheel', () => {
          emit('my-wheel', { bubbles: true }, 1)
        })
        return n0
      },
    })
    const E = defineVaporCustomElement(CompDef)
    customElements.define('my-el-emits', E)

    test('emit on connect', () => {
      const e = new E()
      const spy = vi.fn()
      e.addEventListener('created', spy)
      container.appendChild(e)
      expect(spy).toHaveBeenCalled()
    })

    test('emit on interaction', () => {
      container.innerHTML = `<my-el-emits></my-el-emits>`
      const e = container.childNodes[0] as VaporElement
      const spy = vi.fn()
      e.addEventListener('my-click', spy)
      // Use click() method which triggers a real click event
      // with bubbles: true and composed: true
      ;(e.shadowRoot!.childNodes[0] as HTMLElement).click()
      expect(spy).toHaveBeenCalledTimes(1)
      expect(spy.mock.calls[0][0]).toMatchObject({
        detail: [1],
      })
    })

    test('case transform for camelCase event', () => {
      container.innerHTML = `<my-el-emits></my-el-emits>`
      const e = container.childNodes[0] as VaporElement
      const spy1 = vi.fn()
      e.addEventListener('myEvent', spy1)
      const spy2 = vi.fn()
      // emitting myEvent, but listening for my-event. This happens when
      // using the custom element in a Vue template
      e.addEventListener('my-event', spy2)
      e.shadowRoot!.childNodes[0].dispatchEvent(
        new CustomEvent('mousedown', {
          bubbles: true,
          composed: true,
        }),
      )
      expect(spy1).toHaveBeenCalledTimes(1)
      expect(spy2).toHaveBeenCalledTimes(1)
    })

    test('emit from within async component wrapper', async () => {
      const p = new Promise<typeof CompDef>(res => res(CompDef))
      const E = defineVaporCustomElement(defineVaporAsyncComponent(() => p))
      customElements.define('my-async-el-emits', E)
      container.innerHTML = `<my-async-el-emits></my-async-el-emits>`
      const e = container.childNodes[0] as VaporElement
      const spy = vi.fn()
      e.addEventListener('my-click', spy)
      // this feels brittle but seems necessary to reach the node in the DOM.
      await customElements.whenDefined('my-async-el-emits')
      await nextTick()
      await nextTick()
      e.shadowRoot!.childNodes[0].dispatchEvent(
        new CustomEvent('click', {
          bubbles: true,
          composed: true,
        }),
      )
      expect(spy).toHaveBeenCalled()
      expect(spy.mock.calls[0][0]).toMatchObject({
        detail: [1],
      })
    })

    test('emit in an async component wrapper with properties bound', async () => {
      const E = defineVaporCustomElement(
        defineVaporAsyncComponent(
          () => new Promise<typeof CompDef>(res => res(CompDef)),
        ),
      )
      customElements.define('my-async-el-props-emits', E)
      container.innerHTML = `<my-async-el-props-emits id="my_async_el_props_emits"></my-async-el-props-emits>`
      const e = container.childNodes[0] as VaporElement
      const spy = vi.fn()
      e.addEventListener('my-click', spy)
      await customElements.whenDefined('my-async-el-props-emits')
      await nextTick()
      await nextTick()
      e.shadowRoot!.childNodes[0].dispatchEvent(
        new CustomEvent('click', {
          bubbles: true,
          composed: true,
        }),
      )
      expect(spy).toHaveBeenCalled()
      expect(spy.mock.calls[0][0]).toMatchObject({
        detail: [1],
      })
    })

    test('emit with options', async () => {
      container.innerHTML = `<my-el-emits></my-el-emits>`
      const e = container.childNodes[0] as VaporElement
      const spy = vi.fn()
      e.addEventListener('my-wheel', spy)
      e.shadowRoot!.childNodes[0].dispatchEvent(
        new CustomEvent('wheel', {
          bubbles: true,
          composed: true,
        }),
      )
      expect(spy).toHaveBeenCalledTimes(1)
      expect(spy.mock.calls[0][0]).toMatchObject({
        bubbles: true,
        detail: [{ bubbles: true }, 1],
      })
    })
  })

  describe('slots', () => {
    const E = defineVaporCustomElement({
      setup() {
        const t0 = template('<div>fallback</div>')
        const t1 = template('<div></div>')
        const n3 = t1() as any
        setInsertionState(n3)
        createSlot('default', null, () => {
          const n2 = t0()
          return n2
        })
        const n5 = t1() as any
        setInsertionState(n5)
        createSlot('named', null)
        return [n3, n5]
      },
    })
    customElements.define('my-el-slots', E)

    test('anchored native slot outlet adopts the placeholder', () => {
      const E = defineVaporCustomElement({
        setup() {
          const n = template('<div><!><span></span></div>', 1)() as any
          setInsertionState(n, child(n))
          createSlot('default', null)
          return n
        },
      })
      customElements.define('my-el-anchored-slot', E)
      container.innerHTML = `<my-el-anchored-slot><b>hi</b></my-el-anchored-slot>`
      const e = container.childNodes[0] as VaporElement
      expect(e.shadowRoot!.innerHTML).toBe(
        `<div><slot></slot><!--slot--><span></span></div>`,
      )
    })

    test('render slots correctly', () => {
      container.innerHTML = `<my-el-slots><span>hi</span></my-el-slots>`
      const e = container.childNodes[0] as VaporElement
      // native slots allocation does not affect innerHTML, so we just
      // verify that we've rendered the correct native slots here...
      expect(e.shadowRoot!.innerHTML).toBe(
        `<div>` +
          `<slot><div>fallback</div></slot>` +
          `</div>` +
          `<div>` +
          `<slot name="named"></slot>` +
          `</div>`,
      )
    })

    test('render slot props', async () => {
      const foo = ref('foo')
      const E = defineVaporCustomElement({
        setup() {
          const n0 = template('<div></div>')() as any
          setInsertionState(n0)
          createSlot('default', () => ({ class: foo.value }))
          return [n0]
        },
      })
      customElements.define('my-el-slot-props', E)
      container.innerHTML = `<my-el-slot-props><span>hi</span></my-el-slot-props>`
      const e = container.childNodes[0] as VaporElement
      expect(e.shadowRoot!.innerHTML).toBe(
        `<div><slot class="foo"></slot></div>`,
      )

      foo.value = 'bar'
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe(
        `<div><slot class="bar"></slot></div>`,
      )
    })

    test('native outlet uses the fast-path fragment', () => {
      let block: any
      const E = defineVaporCustomElement({
        setup() {
          block = createSlot('default', null, () =>
            template('<i>fallback</i>')(),
          )
          return block
        },
      })
      customElements.define('my-el-native-slot-fast-path', E)
      container.innerHTML = `<my-el-native-slot-fast-path></my-el-native-slot-fast-path>`
      const e = container.childNodes[0] as VaporElement
      expect(e.shadowRoot!.innerHTML).toBe(`<slot><i>fallback</i></slot>`)
      // the browser decides fallback visibility, so no SlotFragment is needed
      expect(block).toBeInstanceOf(DynamicFragment)
      expect(block).not.toBeInstanceOf(SlotFragment)
    })

    test('native outlet forwarded through a child slot', async () => {
      const Child = defineVaporComponent({
        setup() {
          return createSlot('default', null, () =>
            template('<i>child fallback</i>')(),
          )
        },
      })
      const E = defineVaporCustomElement({
        setup() {
          return createComponent(Child, null, {
            default: () =>
              createSlot('default', null, undefined, VaporSlotFlags.FORWARDED),
          })
        },
      })
      customElements.define('my-el-native-slot-forwarded', E)
      container.innerHTML =
        `<my-el-native-slot-forwarded>` +
        `<span>content</span>` +
        `</my-el-native-slot-forwarded>`
      const e = container.childNodes[0] as VaporElement
      // the native outlet is valid content for the child's boundary, so the
      // child fallback stays hidden and the light DOM is projected
      expect(e.shadowRoot!.innerHTML).toBe(`<slot></slot>`)
      expect(
        (e.shadowRoot!.querySelector('slot') as HTMLSlotElement)
          .assignedNodes()
          .map(n => (n as Element).outerHTML),
      ).toEqual([`<span>content</span>`])
    })

    test('dynamic slot name updates the native outlet in place', async () => {
      const name = ref('a')
      const fallback = vi.fn(() => template('<i>fallback</i>')())
      const E = defineVaporCustomElement({
        setup() {
          return createSlot(() => name.value, null, fallback)
        },
      })
      customElements.define('my-el-dynamic-slot-name', E)
      container.innerHTML =
        `<my-el-dynamic-slot-name>` +
        `<div slot="b">b</div>` +
        `</my-el-dynamic-slot-name>`
      const e = container.childNodes[0] as VaporElement
      expect(e.shadowRoot!.innerHTML).toBe(
        `<slot name="a"><i>fallback</i></slot><!--slot-->`,
      )
      expect(fallback).toHaveBeenCalledTimes(1)

      name.value = 'b'
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe(
        `<slot name="b"><i>fallback</i></slot><!--slot-->`,
      )
      // the outlet is updated in place, not re-created
      expect(fallback).toHaveBeenCalledTimes(1)

      name.value = 'default'
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe(
        `<slot><i>fallback</i></slot><!--slot-->`,
      )
    })

    test('applies v-once to slot props', async () => {
      const foo = ref('foo')
      const E = defineVaporCustomElement({
        setup() {
          const n0 = template('<div></div>')() as any
          setInsertionState(n0)
          createSlot(
            'default',
            () => ({ class: foo.value }),
            undefined,
            VaporSlotFlags.ONCE,
          )
          return [n0]
        },
      })
      customElements.define('my-el-slot-props-once', E)
      container.innerHTML = `<my-el-slot-props-once><span>hi</span></my-el-slot-props-once>`
      const e = container.childNodes[0] as VaporElement
      expect(e.shadowRoot!.innerHTML).toBe(
        `<div><slot class="foo"></slot></div>`,
      )

      foo.value = 'bar'
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe(
        `<div><slot class="foo"></slot></div>`,
      )
    })

    // the outlet is an element of the owner's own template, so it is stamped
    // like any other element there (vdom renders `<slot>` with the owner's
    // scope id too)
    test('native slot outlet carries the owner scope id', () => {
      enableScopeId()
      const E = defineVaporCustomElement({
        __scopeId: 'data-v-owner',
        setup() {
          const n0 = template('<div data-v-owner></div>')() as any
          setInsertionState(n0)
          createSlot('default', null)
          return n0
        },
      } as any)
      customElements.define('my-el-slot-scope-id', E)
      container.innerHTML = `<my-el-slot-scope-id><b>hi</b></my-el-slot-scope-id>`
      const e = container.childNodes[0] as VaporElement
      expect(e.shadowRoot!.innerHTML).toBe(
        `<div data-v-owner=""><slot data-v-owner=""></slot></div>`,
      )
    })

    test('native slot outlet carries the owner scope id without :slotted', () => {
      enableScopeId()
      const E = defineVaporCustomElement({
        __scopeId: 'data-v-owner',
        setup() {
          const n0 = template('<div data-v-owner></div>')() as any
          setInsertionState(n0)
          createSlot('default', null, undefined, VaporSlotFlags.NO_SLOTTED)
          return n0
        },
      } as any)
      customElements.define('my-el-slot-scope-id-no-slotted', E)
      container.innerHTML = `<my-el-slot-scope-id-no-slotted><b>hi</b></my-el-slot-scope-id-no-slotted>`
      const e = container.childNodes[0] as VaporElement
      expect(e.shadowRoot!.innerHTML).toBe(
        `<div data-v-owner=""><slot data-v-owner=""></slot></div>`,
      )
    })

    test('forwarded native slot outlet keeps the forwarding scope ids', () => {
      enableScopeId()
      const Child = defineVaporComponent({
        __scopeId: 'data-v-child',
        setup() {
          return createSlot('default', null)
        },
      })
      const E = defineVaporCustomElement({
        __scopeId: 'data-v-owner',
        setup() {
          return createComponent(Child, null, {
            default: () =>
              createSlot('default', null, undefined, VaporSlotFlags.FORWARDED),
          })
        },
      } as any)
      customElements.define('my-el-slot-scope-id-forwarded', E)
      container.innerHTML = `<my-el-slot-scope-id-forwarded><b>hi</b></my-el-slot-scope-id-forwarded>`
      const e = container.childNodes[0] as VaporElement
      expect(e.shadowRoot!.innerHTML).toBe(
        `<slot data-v-owner="" data-v-child-s=""></slot>`,
      )
    })

    test('native slot outlet of an owner without a scope id', () => {
      const E = defineVaporCustomElement({
        setup() {
          const n0 = template('<div></div>')() as any
          setInsertionState(n0)
          createSlot('default', null)
          return n0
        },
      } as any)
      customElements.define('my-el-slot-no-scope-id', E)
      container.innerHTML = `<my-el-slot-no-scope-id><b>hi</b></my-el-slot-no-scope-id>`
      const e = container.childNodes[0] as VaporElement
      expect(e.shadowRoot!.innerHTML).toBe(`<div><slot></slot></div>`)
    })

    // the outlet is not the root of the slot content here, so the enclosing
    // slot context's ids have to be written on it directly
    test('nested native slot outlet keeps the enclosing slot scope ids', () => {
      enableScopeId()
      const Child = defineVaporComponent({
        __scopeId: 'data-v-child',
        setup() {
          return createSlot('default', null)
        },
      } as any)
      const E = defineVaporCustomElement({
        __scopeId: 'data-v-owner',
        setup() {
          return createComponent(Child, null, {
            default: () => {
              const n0 = template('<div data-v-owner></div>')() as any
              setInsertionState(n0)
              createSlot('default', null)
              return n0
            },
          })
        },
      } as any)
      customElements.define('my-el-slot-scope-id-nested', E)
      container.innerHTML = `<my-el-slot-scope-id-nested><b>hi</b></my-el-slot-scope-id-nested>`
      const e = container.childNodes[0] as VaporElement
      expect(e.shadowRoot!.innerHTML).toBe(
        `<div data-v-owner="" data-v-child-s="">` +
          `<slot data-v-owner="" data-v-child-s=""></slot>` +
          `</div>`,
      )
    })
  })

  describe('provide/inject', () => {
    const Consumer = defineVaporCustomElement({
      setup() {
        const foo = inject<Ref>('foo')!
        const n0 = template('<div> </div>', 1)() as any
        const x0 = txt(n0) as any
        renderEffect(() => setText(x0, toDisplayString(foo.value)))
        return n0
      },
    })
    customElements.define('my-consumer', Consumer)

    test('over nested usage', async () => {
      const foo = ref('injected!')
      const Provider = defineVaporCustomElement({
        setup() {
          provide('foo', foo)
          return createPlainElement('my-consumer')
        },
      })
      customElements.define('my-provider', Provider)
      container.innerHTML = `<my-provider><my-provider>`
      const provider = container.childNodes[0] as VaporElement
      const consumer = provider.shadowRoot!.childNodes[0] as VaporElement

      expect(consumer.shadowRoot!.innerHTML).toBe(`<div>injected!</div>`)

      foo.value = 'changed!'
      await nextTick()
      expect(consumer.shadowRoot!.innerHTML).toBe(`<div>changed!</div>`)
    })

    test('over slot composition', async () => {
      const foo = ref('injected!')
      const Provider = defineVaporCustomElement({
        setup() {
          provide('foo', foo)
          return createSlot('default', null)
        },
      })
      customElements.define('my-provider-2', Provider)

      container.innerHTML = `<my-provider-2><my-consumer></my-consumer><my-provider-2>`
      const provider = container.childNodes[0]
      const consumer = provider.childNodes[0] as VaporElement
      expect(consumer.shadowRoot!.innerHTML).toBe(`<div>injected!</div>`)

      foo.value = 'changed!'
      await nextTick()
      expect(consumer.shadowRoot!.innerHTML).toBe(`<div>changed!</div>`)
    })

    test('inherited from ancestors', async () => {
      const fooA = ref('FooA!')
      const fooB = ref('FooB!')
      const ProviderA = defineVaporCustomElement({
        setup() {
          provide('fooA', fooA)
          return createPlainElement('provider-b')
        },
      })
      const ProviderB = defineVaporCustomElement({
        setup() {
          provide('fooB', fooB)
          return createPlainElement('my-multi-consumer')
        },
      })

      const Consumer = defineVaporCustomElement({
        setup() {
          const fooA = inject<Ref>('fooA')!
          const fooB = inject<Ref>('fooB')!
          const n0 = template('<div> </div>', 1)() as any
          const x0 = txt(n0) as any
          renderEffect(() => setText(x0, `${fooA.value} ${fooB.value}`))
          return n0
        },
      })

      customElements.define('provider-a', ProviderA)
      customElements.define('provider-b', ProviderB)
      customElements.define('my-multi-consumer', Consumer)
      container.innerHTML = `<provider-a><provider-a>`
      const providerA = container.childNodes[0] as VaporElement
      const providerB = providerA.shadowRoot!.childNodes[0] as VaporElement
      const consumer = providerB.shadowRoot!.childNodes[0] as VaporElement

      expect(consumer.shadowRoot!.innerHTML).toBe(`<div>FooA! FooB!</div>`)

      fooA.value = 'changedA!'
      fooB.value = 'changedB!'
      await nextTick()
      expect(consumer.shadowRoot!.innerHTML).toBe(
        `<div>changedA! changedB!</div>`,
      )
    })

    test('should resolve correct parent when element is slotted in shadow DOM', async () => {
      const GrandParent = defineVaporCustomElement({
        setup() {
          provide('foo', ref('GrandParent'))
          const n0 = createPlainElement('my-parent-in-shadow', null, {
            default: () => template('<slot></slot>')(),
          })
          return n0
        },
      })
      const Parent = defineVaporCustomElement({
        setup() {
          provide('foo', ref('Parent'))
          return template('<slot></slot>')()
        },
      })
      customElements.define('my-grand-parent', GrandParent)
      customElements.define('my-parent-in-shadow', Parent)
      container.innerHTML = `<my-grand-parent><my-consumer></my-consumer></my-grand-parent>`
      const grandParent = container.childNodes[0] as VaporElement,
        consumer = grandParent.firstElementChild as VaporElement
      expect(consumer.shadowRoot!.textContent).toBe('Parent')
    })

    test('inherited from app context within nested elements', async () => {
      const outerValues: (string | undefined)[] = []
      const innerValues: (string | undefined)[] = []
      const innerChildValues: (string | undefined)[] = []

      const Outer = defineVaporCustomElement(
        {
          setup() {
            outerValues.push(
              inject<string>('shared'),
              inject<string>('outer'),
              inject<string>('inner'),
            )

            const n0 = template('<div></div>', 1)() as any
            setInsertionState(n0)
            createSlot('default', null)
            return n0
          },
        },
        {
          configureApp(app: any) {
            app.provide('shared', 'shared')
            app.provide('outer', 'outer')
          },
        },
      )

      const Inner = defineVaporCustomElement(
        {
          setup() {
            // ensure values are not self-injected
            provide('inner', 'inner-child')

            innerValues.push(
              inject<string>('shared'),
              inject<string>('outer'),
              inject<string>('inner'),
            )
            const n0 = template('<div></div>', 1)() as any
            setInsertionState(n0)
            createSlot('default', null)
            return n0
          },
        },
        {
          configureApp(app: any) {
            app.provide('outer', 'override-outer')
            app.provide('inner', 'inner')
          },
        },
      )

      const InnerChild = defineVaporCustomElement({
        setup() {
          innerChildValues.push(
            inject<string>('shared'),
            inject<string>('outer'),
            inject<string>('inner'),
          )
          const n0 = template('<div></div>', 1)() as any
          return n0
        },
      })

      customElements.define('provide-from-app-outer', Outer)
      customElements.define('provide-from-app-inner', Inner)
      customElements.define('provide-from-app-inner-child', InnerChild)

      container.innerHTML =
        '<provide-from-app-outer>' +
        '<provide-from-app-inner>' +
        '<provide-from-app-inner-child></provide-from-app-inner-child>' +
        '</provide-from-app-inner>' +
        '</provide-from-app-outer>'

      const outer = container.childNodes[0] as VaporElement
      expect(outer.shadowRoot!.innerHTML).toBe('<div><slot></slot></div>')

      expect('[Vue warn]: injection "inner" not found.').toHaveBeenWarnedTimes(
        1,
      )
      expect(
        '[Vue warn]: App already provides property with key "outer" inherited from its parent element. ' +
          'It will be overwritten with the new value.',
      ).toHaveBeenWarnedTimes(1)

      expect(outerValues).toEqual(['shared', 'outer', undefined])
      expect(innerValues).toEqual(['shared', 'override-outer', 'inner'])
      expect(innerChildValues).toEqual([
        'shared',
        'override-outer',
        'inner-child',
      ])
    })
  })

  describe('styles', () => {
    function assertStyles(el: VaporElement, css: string[]) {
      const styles = el.shadowRoot?.querySelectorAll('style')!
      expect(styles.length).toBe(css.length) // should not duplicate multiple copies from Bar
      for (let i = 0; i < css.length; i++) {
        expect(styles[i].textContent).toBe(css[i])
      }
    }

    test('should attach styles to shadow dom', async () => {
      const def = defineVaporComponent({
        __hmrId: 'foo',
        styles: [`div { color: red; }`],
        setup() {
          return template('<div>hello</div>', 1)()
        },
      } as any)
      const Foo = defineVaporCustomElement(def)
      customElements.define('my-el-with-styles', Foo)
      container.innerHTML = `<my-el-with-styles></my-el-with-styles>`
      const el = container.childNodes[0] as VaporElement
      const style = el.shadowRoot?.querySelector('style')!
      expect(style.textContent).toBe(`div { color: red; }`)

      // hmr
      __VUE_HMR_RUNTIME__.reload('foo', {
        ...def,
        styles: [`div { color: blue; }`, `div { color: yellow; }`],
      } as any)

      await nextTick()
      assertStyles(el, [`div { color: blue; }`, `div { color: yellow; }`])
    })

    test("child components should inject styles to root element's shadow root", async () => {
      const Baz = () => createComponent(Bar)
      const Bar = defineVaporComponent({
        __hmrId: 'bar',
        styles: [`div { color: green; }`, `div { color: blue; }`],
        setup() {
          return template('bar')()
        },
      } as {})
      const Foo = defineVaporCustomElement({
        styles: [`div { color: red; }`],
        setup() {
          return [createComponent(Baz), createComponent(Baz)]
        },
      })
      customElements.define('my-el-with-child-styles', Foo)
      container.innerHTML = `<my-el-with-child-styles></my-el-with-child-styles>`
      const el = container.childNodes[0] as VaporElement

      // inject order should be child -> parent
      assertStyles(el, [
        `div { color: green; }`,
        `div { color: blue; }`,
        `div { color: red; }`,
      ])

      // hmr
      __VUE_HMR_RUNTIME__.reload(Bar.__hmrId!, {
        ...Bar,
        styles: [`div { color: red; }`, `div { color: yellow; }`],
      } as any)

      await nextTick()
      assertStyles(el, [
        `div { color: red; }`,
        `div { color: yellow; }`,
        `div { color: red; }`,
      ])

      __VUE_HMR_RUNTIME__.reload(Bar.__hmrId!, {
        ...Bar,
        styles: [`div { color: blue; }`],
      } as any)
      await nextTick()
      assertStyles(el, [`div { color: blue; }`, `div { color: red; }`])
    })

    test('root custom element HMR should preserve child-first style order', async () => {
      const Child = defineVaporComponent({
        styles: [`div { color: green; }`],
        setup() {
          return template('child')()
        },
      } as any)
      const def = defineVaporComponent({
        __hmrId: 'root-child-style-order',
        styles: [`div { color: red; }`],
        setup() {
          return createComponent(Child)
        },
      } as any)
      const Foo = defineVaporCustomElement(def)
      customElements.define('my-el-root-hmr-style-order', Foo)
      container.innerHTML = `<my-el-root-hmr-style-order></my-el-root-hmr-style-order>`
      const el = container.childNodes[0] as VaporElement

      assertStyles(el, [`div { color: green; }`, `div { color: red; }`])

      __VUE_HMR_RUNTIME__.reload((def as any).__hmrId!, {
        ...def,
        styles: [`div { color: blue; }`, `div { color: yellow; }`],
      } as any)

      await nextTick()
      assertStyles(el, [
        `div { color: green; }`,
        `div { color: blue; }`,
        `div { color: yellow; }`,
      ])
    })

    test('inject child component styles before parent styles', async () => {
      const Bar = defineVaporComponent({
        styles: [`div { color: green; }`],
        setup() {
          return template('bar')()
        },
      } as any)
      const Baz = () => createComponent(Bar)
      const WrapperBar = defineVaporComponent({
        styles: [`div { color: blue; }`],
        setup() {
          return createComponent(Baz)
        },
      } as any)
      const WBaz = () => createComponent(WrapperBar)
      const Foo = defineVaporCustomElement({
        styles: [`div { color: red; }`],
        setup() {
          return [createComponent(Baz), createComponent(WBaz)]
        },
      })
      customElements.define('my-el-with-wrapper-child-styles', Foo)
      container.innerHTML = `<my-el-with-wrapper-child-styles></my-el-with-wrapper-child-styles>`
      const el = container.childNodes[0] as VaporElement

      // inject order should be child -> parent
      assertStyles(el, [
        `div { color: green; }`,
        `div { color: blue; }`,
        `div { color: red; }`,
      ])
    })

    test('inject nested child component styles after HMR removes parent styles', async () => {
      const Bar = defineVaporComponent({
        __hmrId: 'nested-child-style-hmr-bar',
        styles: [`div { color: green; }`],
        setup() {
          return template('bar')()
        },
      } as any)
      const WrapperBar = defineVaporComponent({
        __hmrId: 'nested-child-style-hmr-wrapper',
        styles: [`div { color: blue; }`],
        setup() {
          return createComponent(Bar)
        },
      } as any)
      const Foo = defineVaporCustomElement({
        styles: [`div { color: red; }`],
        setup() {
          return createComponent(WrapperBar)
        },
      })
      customElements.define('my-el-with-hmr-nested-child-styles', Foo)
      container.innerHTML = `<my-el-with-hmr-nested-child-styles></my-el-with-hmr-nested-child-styles>`
      const el = container.childNodes[0] as VaporElement

      assertStyles(el, [
        `div { color: green; }`,
        `div { color: blue; }`,
        `div { color: red; }`,
      ])

      __VUE_HMR_RUNTIME__.reload((WrapperBar as any).__hmrId!, {
        ...WrapperBar,
        styles: undefined,
      } as any)
      await nextTick()
      assertStyles(el, [`div { color: green; }`, `div { color: red; }`])

      __VUE_HMR_RUNTIME__.reload((Bar as any).__hmrId!, {
        ...Bar,
        styles: [`div { color: yellow; }`],
      } as any)
      await nextTick()
      assertStyles(el, [`div { color: yellow; }`, `div { color: red; }`])
    })

    test('inject child component styles when parent has no styles', async () => {
      const Bar = defineVaporComponent({
        styles: [`div { color: green; }`],
        setup() {
          return template('bar')()
        },
      } as any)
      const Baz = () => createComponent(Bar)
      const WrapperBar = defineVaporComponent({
        styles: [`div { color: blue; }`],
        setup() {
          return createComponent(Baz)
        },
      } as any)
      const WBaz = () => createComponent(WrapperBar)
      // without styles
      const Foo = defineVaporCustomElement({
        setup() {
          return [createComponent(Baz), createComponent(WBaz)]
        },
      })
      customElements.define('my-el-with-inject-child-styles', Foo)
      container.innerHTML = `<my-el-with-inject-child-styles></my-el-with-inject-child-styles>`
      const el = container.childNodes[0] as VaporElement

      assertStyles(el, [`div { color: green; }`, `div { color: blue; }`])
    })

    test('inject nested child component styles', async () => {
      const Bar = defineVaporComponent({
        styles: [`div { color: green; }`],
        setup() {
          return template('bar')()
        },
      } as any)
      const Baz = defineVaporComponent({
        styles: [`div { color: yellow; }`],
        setup() {
          return createComponent(Bar)
        },
      } as any)
      const WrapperBar = defineVaporComponent({
        styles: [`div { color: blue; }`],
        setup() {
          return createComponent(Baz)
        },
      } as any)
      const WBaz = defineVaporComponent({
        styles: [`div { color: black; }`],
        setup() {
          return createComponent(WrapperBar)
        },
      } as any)
      const Foo = defineVaporCustomElement({
        styles: [`div { color: red; }`],
        setup() {
          return [createComponent(Baz), createComponent(WBaz)]
        },
      })
      customElements.define('my-el-with-inject-nested-child-styles', Foo)
      container.innerHTML = `<my-el-with-inject-nested-child-styles></my-el-with-inject-nested-child-styles>`
      const el = container.childNodes[0] as VaporElement
      assertStyles(el, [
        `div { color: green; }`,
        `div { color: yellow; }`,
        `div { color: blue; }`,
        `div { color: black; }`,
        `div { color: red; }`,
      ])
    })

    test("child components should not inject styles to root element's shadow root w/ shadowRoot false", async () => {
      const Bar = defineVaporComponent({
        styles: [`div { color: green; }`],
        setup() {
          return template('bar')()
        },
      } as any)
      const Baz = () => createComponent(Bar)
      const Foo = defineVaporCustomElement(
        {
          setup() {
            return [createComponent(Baz)]
          },
        },
        { shadowRoot: false },
      )

      customElements.define('my-foo-with-shadowroot-false', Foo)
      container.innerHTML = `<my-foo-with-shadowroot-false></my-foo-with-shadowroot-false>`
      const el = container.childNodes[0] as VaporElement
      const style = el.shadowRoot?.querySelector('style')
      expect(style).toBeUndefined()
    })

    test('with nonce', () => {
      const Foo = defineVaporCustomElement(
        {
          styles: [`div { color: red; }`],
          setup() {
            return template('<div>hello</div>', 1)()
          },
        },
        { nonce: 'xxx' },
      )
      customElements.define('my-el-with-nonce', Foo)
      container.innerHTML = `<my-el-with-nonce></my-el-with-nonce>`
      const el = container.childNodes[0] as VaporElement
      const style = el.shadowRoot?.querySelector('style')!
      expect(style.getAttribute('nonce')).toBe('xxx')
    })
  })

  describe('async', () => {
    test('should work', async () => {
      const loaderSpy = vi.fn()
      const E = defineVaporCustomElement(
        defineVaporAsyncComponent(() => {
          loaderSpy()
          return Promise.resolve(
            defineVaporComponent({
              props: ['msg'],
              styles: [`div { color: red }`],
              setup(props: any) {
                const n0 = template('<div> </div>', 1)() as any
                const x0 = txt(n0) as any
                renderEffect(() => setText(x0, props.msg))
                return n0
              },
            } as any),
          )
        }),
      )
      customElements.define('my-el-async', E)
      container.innerHTML =
        `<my-el-async msg="hello"></my-el-async>` +
        `<my-el-async msg="world"></my-el-async>`

      await new Promise(r => setTimeout(r))

      // loader should be called only once
      expect(loaderSpy).toHaveBeenCalledTimes(1)

      const e1 = container.childNodes[0] as VaporElement
      const e2 = container.childNodes[1] as VaporElement

      // should inject styles
      expect(e1.shadowRoot!.innerHTML).toBe(
        `<style>div { color: red }</style><div>hello</div>`,
      )
      expect(e2.shadowRoot!.innerHTML).toBe(
        `<style>div { color: red }</style><div>world</div>`,
      )

      // attr
      e1.setAttribute('msg', 'attr')
      await nextTick()
      await nextTick()
      expect((e1 as any).msg).toBe('attr')
      expect(e1.shadowRoot!.innerHTML).toBe(
        `<style>div { color: red }</style><div>attr</div>`,
      )

      // props
      expect(`msg` in e1).toBe(true)
      ;(e1 as any).msg = 'prop'
      expect(e1.getAttribute('msg')).toBe('prop')
      await nextTick()
      expect(e1.shadowRoot!.innerHTML).toBe(
        `<style>div { color: red }</style><div>prop</div>`,
      )
    })

    test('set DOM property before resolve', async () => {
      const E = defineVaporCustomElement(
        defineVaporAsyncComponent(() => {
          return Promise.resolve(
            defineVaporComponent({
              props: ['msg'],
              setup(props: any) {
                expect(typeof props.msg).toBe('string')
                const n0 = template('<div> </div>', 1)() as any
                const x0 = txt(n0) as any
                renderEffect(() => setText(x0, props.msg))
                return n0
              },
            }),
          )
        }),
      )
      customElements.define('my-el-async-2', E)

      const e1 = new E() as any

      // set property before connect
      e1.msg = 'hello'

      const e2 = new E() as any

      container.appendChild(e1)
      container.appendChild(e2)

      // set property after connect but before resolve
      e2.msg = 'world'

      await new Promise(r => setTimeout(r))

      expect(e1.shadowRoot!.innerHTML).toBe(`<div>hello</div>`)
      expect(e2.shadowRoot!.innerHTML).toBe(`<div>world</div>`)

      e1.msg = 'world'
      await nextTick()
      expect(e1.shadowRoot!.innerHTML).toBe(`<div>world</div>`)

      e2.msg = 'hello'
      await nextTick()
      expect(e2.shadowRoot!.innerHTML).toBe(`<div>hello</div>`)
    })

    test('render object prop before resolve', async () => {
      const AsyncComp = defineVaporComponent({
        props: { value: Object },
        setup(props: any) {
          const n0 = template('<div> </div>', 1)() as any
          const x0 = txt(n0) as any
          renderEffect(() => setText(x0, props.value.x))
          return n0
        },
      })
      let resolve!: (comp: typeof AsyncComp) => void
      const p = new Promise<typeof AsyncComp>(res => {
        resolve = res
      })
      const E = defineVaporCustomElement(defineVaporAsyncComponent(() => p))
      customElements.define('my-el-async-object-prop', E)

      const root = document.createElement('div')
      document.body.appendChild(root)
      const value = { x: 1 }

      const app = createVaporApp({
        setup() {
          return createPlainElement(
            'my-el-async-object-prop',
            () => ({ value: value }),
            null,
            VaporComponentFlags.SINGLE_ROOT,
          )
        },
      })
      app.mount(root)

      const el = root.children[0] as VaporElement & { value: typeof value }
      expect(el.value).toBe(value)
      expect(el.getAttribute('value')).toBe(null)

      resolve(AsyncComp)

      await new Promise(r => setTimeout(r))

      expect(el.value).toBe(value)
      expect(el.getAttribute('value')).toBe(null)
      expect(el.shadowRoot!.innerHTML).toBe(`<div>1</div>`)

      app.unmount()
      root.remove()
    })

    test('Number prop casting before resolve', async () => {
      const E = defineVaporCustomElement(
        defineVaporAsyncComponent(() => {
          return Promise.resolve(
            defineVaporComponent({
              props: { n: Number },
              setup(props: any) {
                expect(props.n).toBe(20)
                const n0 = template('<div> </div>', 1)() as any
                const x0 = txt(n0) as any
                renderEffect(() => setText(x0, `${props.n},${typeof props.n}`))
                return n0
              },
            }),
          )
        }),
      )
      customElements.define('my-el-async-3', E)
      container.innerHTML = `<my-el-async-3 n="2e1"></my-el-async-3>`

      await new Promise(r => setTimeout(r))

      const e = container.childNodes[0] as VaporElement
      expect(e.shadowRoot!.innerHTML).toBe(`<div>20,number</div>`)
    })

    test('with slots', async () => {
      const E = defineVaporCustomElement(
        defineVaporAsyncComponent(() => {
          return Promise.resolve(
            defineVaporComponent({
              setup() {
                const t0 = template('<div>fallback</div>')
                const t1 = template('<div></div>')
                const n3 = t1() as any
                setInsertionState(n3)
                createSlot('default', null, () => {
                  const n2 = t0()
                  return n2
                })
                const n5 = t1() as any
                setInsertionState(n5)
                createSlot('named', null)
                return [n3, n5]
              },
            }),
          )
        }),
      )
      customElements.define('my-el-async-slots', E)
      container.innerHTML = `<my-el-async-slots><span>hi</span></my-el-async-slots>`

      await new Promise(r => setTimeout(r))

      const e = container.childNodes[0] as VaporElement
      expect(e.shadowRoot!.innerHTML).toBe(
        `<div>` +
          `<slot><div>fallback</div></slot>` +
          `</div><div>` +
          `<slot name="named"></slot>` +
          `</div>`,
      )
    })

    test('with slots and shadowRoot: false', async () => {
      const E = defineVaporCustomElement(
        defineVaporAsyncComponent(() =>
          Promise.resolve(
            defineVaporComponent({
              setup() {
                return createSlot('default')
              },
            }),
          ),
        ),
        { shadowRoot: false },
      )
      customElements.define('my-el-async-light-dom-slots', E)
      container.innerHTML =
        `<my-el-async-light-dom-slots>` +
        `<span>content</span>` +
        `</my-el-async-light-dom-slots>`

      await new Promise(r => setTimeout(r))

      // the resolved def replaces `_def`, so the shadow root decision must
      // come from the root actually created for the host
      const e = container.childNodes[0] as VaporElement
      expect(e.shadowRoot).toBe(null)
      expect(e.innerHTML).toBe(`<span>content</span>`)
    })
  })

  describe('shadowRoot: false', () => {
    const E = defineVaporCustomElement({
      shadowRoot: false,
      props: {
        msg: {
          type: String,
          default: 'hello',
        },
      },
      setup(props: any) {
        const n0 = template('<div> </div>')() as any
        const x0 = txt(n0) as any
        renderEffect(() => setText(x0, toDisplayString(props.msg)))
        return n0
      },
    })
    customElements.define('my-el-shadowroot-false', E)

    test('anchored slot adopts the placeholder', () => {
      const AnchoredSlot = defineVaporCustomElement({
        shadowRoot: false,
        setup() {
          const n = template('<div><!><span></span></div>', 1)() as any
          setInsertionState(n, child(n))
          createSlot('default')
          return n
        },
      })
      customElements.define(
        'my-el-shadowroot-false-anchored-slot',
        AnchoredSlot,
      )
      container.innerHTML =
        '<my-el-shadowroot-false-anchored-slot><b>hi</b></my-el-shadowroot-false-anchored-slot>'
      const e = container.firstChild as VaporElement
      expect(e.innerHTML).toBe('<div><b>hi</b><!--slot--><span></span></div>')
    })

    test('should work', async () => {
      function raf() {
        return new Promise(resolve => {
          requestAnimationFrame(resolve)
        })
      }

      container.innerHTML = `<my-el-shadowroot-false></my-el-shadowroot-false>`
      const e = container.childNodes[0] as VaporElement
      await raf()
      expect(e).toBeInstanceOf(E)
      expect(e._instance).toBeTruthy()
      expect(e.innerHTML).toBe(`<div>hello</div>`)
      expect(e.shadowRoot).toBe(null)
    })

    const toggle = ref(true)
    const ES = defineVaporCustomElement(
      {
        setup() {
          const n0 = createSlot('default')
          const n1 = createIf(
            () => toggle.value,
            () => createSlot('named'),
          )
          const n2 = createSlot('omitted', null, () =>
            template('<div>fallback</div>')(),
          )
          return [n0, n1, n2]
        },
      },
      { shadowRoot: false },
    )
    customElements.define('my-el-shadowroot-false-slots', ES)

    test('should render slots', async () => {
      container.innerHTML =
        `<my-el-shadowroot-false-slots>` +
        `<span>default</span>text` +
        `<div slot="named">named</div>` +
        `</my-el-shadowroot-false-slots>`
      const e = container.childNodes[0] as VaporElement
      // native slots allocation does not affect innerHTML, so we just
      // verify that we've rendered the correct native slots here...
      expect(e.innerHTML).toBe(
        `<span>default</span>text` +
          `<div slot="named">named</div>` +
          `<div>fallback</div>`,
      )

      toggle.value = false
      await nextTick()
      expect(e.innerHTML).toBe(
        `<span>default</span>text` + `<!--if-->` + `<div>fallback</div>`,
      )
    })

    test('should update nested slot fallback rendered from outer fallback', async () => {
      const showNamedFallback = ref(true)
      const NestedFallback = defineVaporCustomElement(
        {
          setup() {
            return createSlot('default', null, () =>
              createSlot('named', null, () =>
                createIf(
                  () => showNamedFallback.value,
                  () => template('<span>named fallback</span>')(),
                ),
              ),
            )
          },
        },
        { shadowRoot: false },
      )
      customElements.define(
        'my-el-shadowroot-false-nested-fallback',
        NestedFallback,
      )

      container.innerHTML =
        `<my-el-shadowroot-false-nested-fallback>` +
        `</my-el-shadowroot-false-nested-fallback>`
      const e = container.childNodes[0] as VaporElement

      expect(e.innerHTML).toBe(`<span>named fallback</span>`)

      showNamedFallback.value = false
      await nextTick()
      expect(e.innerHTML).toBe(`<!--if-->`)

      showNamedFallback.value = true
      await nextTick()
      expect(e.innerHTML).toBe(`<span>named fallback</span><!--if-->`)
    })

    test('should render nested slot content from outer fallback', async () => {
      const NestedContent = defineVaporCustomElement(
        {
          setup() {
            return createSlot('default', null, () => createSlot('named'))
          },
        },
        { shadowRoot: false },
      )
      customElements.define(
        'my-el-shadowroot-false-nested-content',
        NestedContent,
      )

      container.innerHTML =
        `<my-el-shadowroot-false-nested-content>` +
        `<div slot="named">named</div>` +
        `</my-el-shadowroot-false-nested-content>`
      const e = container.childNodes[0] as VaporElement

      expect(e.innerHTML).toBe(`<div slot="named">named</div>`)
    })

    test('should unmount nested slot fallback rendered from outer fallback after updates', async () => {
      const showNamedFallback = ref(true)
      const NestedFallback = defineVaporCustomElement(
        {
          setup() {
            return createSlot('default', null, () =>
              createSlot('named', null, () =>
                createIf(
                  () => showNamedFallback.value,
                  () => template('<span>named fallback</span>')(),
                ),
              ),
            )
          },
        },
        { shadowRoot: false },
      )
      customElements.define(
        'my-el-shadowroot-false-nested-fallback-unmount',
        NestedFallback,
      )

      container.innerHTML =
        `<my-el-shadowroot-false-nested-fallback-unmount>` +
        `</my-el-shadowroot-false-nested-fallback-unmount>`
      const e = container.childNodes[0] as VaporElement

      expect(e.innerHTML).toBe(`<span>named fallback</span>`)

      showNamedFallback.value = false
      await nextTick()
      expect(e.innerHTML).toBe(`<!--if-->`)
      showNamedFallback.value = true
      await nextTick()
      expect(e.innerHTML).toBe(`<span>named fallback</span><!--if-->`)

      container.removeChild(e)
      await nextTick()
      expect(e.innerHTML).toBe(``)
      expect(e._instance).toBe(null)
    })

    test('render nested customElement w/ shadowRoot false', async () => {
      const calls: string[] = []

      const Child = defineVaporCustomElement(
        {
          setup() {
            calls.push('child rendering')
            onMounted(() => {
              calls.push('child mounted')
            })
            return createSlot('default')
          },
        },
        { shadowRoot: false },
      )
      customElements.define('my-child', Child)

      const Parent = defineVaporCustomElement(
        {
          setup() {
            calls.push('parent rendering')
            onMounted(() => {
              calls.push('parent mounted')
            })
            return createSlot('default')
          },
        },
        { shadowRoot: false },
      )
      customElements.define('my-parent', Parent)

      const App = {
        setup() {
          return createPlainElement('my-parent', null, {
            default: () =>
              createPlainElement('my-child', null, {
                default: () => template('<span>default</span>')(),
              }),
          })
        },
      }
      const app = createVaporApp(App)
      app.mount(container)
      await nextTick()
      const e = container.childNodes[0] as VaporElement
      expect(e.innerHTML).toBe(
        `<my-child data-v-app=""><span>default</span></my-child>`,
      )
      // light DOM content renders in place as part of the parent's mount, so
      // the nested element connects and mounts before the parent's own
      // mounted hook, like a regular child component
      expect(calls).toEqual([
        'parent rendering',
        'child rendering',
        'child mounted',
        'parent mounted',
      ])
      app.unmount()
    })

    test('dynamic slot name re-projects light DOM content', async () => {
      const name = ref('a')
      const E = defineVaporCustomElement(
        { setup: () => createSlot(() => name.value) },
        { shadowRoot: false },
      )
      customElements.define('my-el-shadowroot-false-dynamic-name', E)
      container.innerHTML =
        `<my-el-shadowroot-false-dynamic-name>` +
        `<div slot="a">A</div><div slot="b">B</div>` +
        `</my-el-shadowroot-false-dynamic-name>`
      const e = container.childNodes[0] as VaporElement
      expect(e.innerHTML).toBe(`<div slot="a">A</div><!--slot-->`)

      name.value = 'b'
      await nextTick()
      expect(e.innerHTML).toBe(`<div slot="b">B</div><!--slot-->`)

      name.value = 'a'
      await nextTick()
      expect(e.innerHTML).toBe(`<div slot="a">A</div><!--slot-->`)
    })

    test('forwarded slot revealed by a child update renders light DOM content', async () => {
      const show = ref(false)
      const Child = defineVaporComponent({
        setup() {
          return createIf(
            () => show.value,
            () => createSlot('default'),
          )
        },
      })
      const E = defineVaporCustomElement(
        {
          setup() {
            return createComponent(Child, null, {
              default: () => createSlot('default'),
            })
          },
        },
        { shadowRoot: false },
      )
      customElements.define('my-el-shadowroot-false-forwarded', E)
      container.innerHTML =
        `<my-el-shadowroot-false-forwarded>` +
        `<b>hi</b>` +
        `</my-el-shadowroot-false-forwarded>`
      const e = container.childNodes[0] as VaporElement
      expect(e.innerHTML).toBe(`<!--if-->`)

      show.value = true
      await nextTick()
      expect(e.innerHTML).toBe(`<b>hi</b><!--if-->`)

      show.value = false
      await nextTick()
      expect(e.innerHTML).toBe(`<!--if-->`)

      show.value = true
      await nextTick()
      expect(e.innerHTML).toBe(`<b>hi</b><!--if-->`)
    })

    test('exposes light DOM slots to setup', () => {
      let keys: string[] = []
      const E = defineVaporCustomElement(
        {
          setup(_: any, { slots }: any) {
            keys = Object.keys(slots)
            return createSlot('default')
          },
        },
        { shadowRoot: false },
      )
      customElements.define('my-el-shadowroot-false-slot-keys', E)
      container.innerHTML =
        `<my-el-shadowroot-false-slot-keys>` +
        `text<div slot="named"></div>` +
        `</my-el-shadowroot-false-slot-keys>`
      expect(keys).toEqual(['default', 'named'])
    })

    test('render nested Teleport w/ shadowRoot false', async () => {
      const target = document.createElement('div')
      const Child = defineVaporCustomElement(
        {
          setup() {
            return createComponent(VaporTeleport, () => ({ to: target }), {
              default: () => createSlot('default'),
            })
          },
        },
        { shadowRoot: false },
      )
      customElements.define('my-el-teleport-child', Child)
      const Parent = defineVaporCustomElement(
        {
          setup() {
            return createSlot('default')
          },
        },
        { shadowRoot: false },
      )
      customElements.define('my-el-teleport-parent', Parent)

      const App = {
        setup() {
          return createPlainElement('my-el-teleport-parent', null, {
            default: () =>
              createPlainElement('my-el-teleport-child', null, {
                default: () => template('<span>default</span>')(),
              }),
          })
        },
      }
      const app = createVaporApp(App)
      app.mount(container)
      await nextTick()
      expect(target.innerHTML).toBe(`<span>default</span>`)
      app.unmount()
    })

    test('render two Teleports w/ shadowRoot false', async () => {
      const target1 = document.createElement('div')
      const target2 = document.createElement('span')
      const Child = defineVaporCustomElement(
        {
          setup() {
            return [
              createComponent(VaporTeleport, () => ({ to: target1 }), {
                default: () => createSlot('header'),
              }),
              createComponent(VaporTeleport, () => ({ to: target2 }), {
                default: () => createSlot('body'),
              }),
            ]
          },
        },
        { shadowRoot: false },
      )
      customElements.define('my-el-two-teleport-child', Child)

      const App = {
        setup() {
          return createPlainElement('my-el-two-teleport-child', null, {
            default: () => [
              template('<div slot="header">header</div>')(),
              template('<span slot="body">body</span>')(),
            ],
          })
        },
      }
      const app = createVaporApp(App)
      app.mount(container)
      await nextTick()
      expect(target1.outerHTML).toBe(
        `<div><div slot="header">header</div></div>`,
      )
      expect(target2.outerHTML).toBe(
        `<span><span slot="body">body</span></span>`,
      )
      app.unmount()
    })

    test('render two Teleports w/ shadowRoot false (with disabled)', async () => {
      const target1 = document.createElement('div')
      const target2 = document.createElement('span')
      const Child = defineVaporCustomElement(
        {
          setup() {
            return [
              createComponent(
                VaporTeleport,
                // with disabled: true
                () => ({ to: target1, disabled: true }),
                {
                  default: () => createSlot('header'),
                },
              ),
              createComponent(VaporTeleport, () => ({ to: target2 }), {
                default: () => createSlot('body'),
              }),
            ]
          },
        },
        { shadowRoot: false },
      )
      customElements.define('my-el-two-teleport-child-0', Child)

      const App = {
        setup() {
          return createPlainElement('my-el-two-teleport-child-0', null, {
            default: () => [
              template('<div slot="header">header</div>')(),
              template('<span slot="body">body</span>')(),
            ],
          })
        },
      }
      const app = createVaporApp(App)
      app.mount(container)
      await nextTick()
      expect(target1.outerHTML).toBe(`<div></div>`)
      expect(target2.outerHTML).toBe(
        `<span><span slot="body">body</span></span>`,
      )
      app.unmount()
    })

    test('toggle nested custom element with shadowRoot: false', async () => {
      customElements.define(
        'my-el-child-shadow-false',
        defineVaporCustomElement(
          {
            setup() {
              const n0 = template('<div></div>')() as any
              setInsertionState(n0)
              createSlot('default', null)
              return n0
            },
          },
          { shadowRoot: false },
        ),
      )
      const ChildWrapper = {
        setup() {
          return createPlainElement('my-el-child-shadow-false', null, {
            default: () => template('child')(),
          })
        },
      }

      customElements.define(
        'my-el-parent-shadow-false',
        defineVaporCustomElement(
          {
            props: {
              isShown: { type: Boolean, required: true },
            },
            setup(props: any) {
              return createIf(
                () => props.isShown,
                () => {
                  const n0 = template('<div></div>')() as any
                  setInsertionState(n0)
                  createSlot('default', null)
                  return n0
                },
              )
            },
          },
          { shadowRoot: false },
        ),
      )
      const ParentWrapper = {
        props: {
          isShown: { type: Boolean, required: true },
        },
        setup(props: any) {
          return createPlainElement(
            'my-el-parent-shadow-false',
            () => ({ isShown: props.isShown }),
            {
              default: () => createSlot('default'),
            },
          )
        },
      }

      const isShown = ref(true)
      const App = {
        setup() {
          return createComponent(
            ParentWrapper,
            () => ({ isShown: isShown.value }),
            {
              default: () => createComponent(ChildWrapper),
            },
          )
        },
      }
      const container = document.createElement('div')
      document.body.appendChild(container)
      const app = createVaporApp(App)
      app.mount(container)
      expect(container.innerHTML).toBe(
        `<my-el-parent-shadow-false is-shown="" data-v-app="">` +
          `<div>` +
          `<my-el-child-shadow-false data-v-app="">` +
          `<div>child</div>` +
          `</my-el-child-shadow-false>` +
          `</div>` +
          `</my-el-parent-shadow-false>`,
      )

      isShown.value = false
      await nextTick()
      expect(container.innerHTML).toBe(
        `<my-el-parent-shadow-false data-v-app=""><!--if--></my-el-parent-shadow-false>`,
      )

      isShown.value = true
      await nextTick()
      expect(container.innerHTML).toBe(
        `<my-el-parent-shadow-false data-v-app="" is-shown="">` +
          `<div>` +
          `<my-el-child-shadow-false data-v-app="">` +
          `<div>child</div>` +
          `</my-el-child-shadow-false>` +
          `</div><!--if-->` +
          `</my-el-parent-shadow-false>`,
      )
    })
  })

  describe('helpers', () => {
    test('useHost', () => {
      const Foo = defineVaporCustomElement({
        setup() {
          const host = useHost()!
          host.setAttribute('id', 'host')
          return template('<div>hello</div>')()
        },
      })
      customElements.define('my-el-use-host', Foo)
      container.innerHTML = `<my-el-use-host>`
      const el = container.childNodes[0] as VaporElement
      expect(el.id).toBe('host')
    })

    test('useShadowRoot for style injection', () => {
      const Foo = defineVaporCustomElement({
        setup() {
          const root = useShadowRoot()!
          const style = document.createElement('style')
          style.innerHTML = `div { color: red; }`
          root.appendChild(style)
          return template('<div>hello</div>')()
        },
      })
      customElements.define('my-el-use-shadow-root', Foo)
      container.innerHTML = `<my-el-use-shadow-root>`
      const el = container.childNodes[0] as VaporElement
      const style = el.shadowRoot?.querySelector('style')!
      expect(style.textContent).toBe(`div { color: red; }`)
    })

    test('useInstanceInfo().ce', () => {
      let ce: any
      const Foo = defineVaporCustomElement({
        setup() {
          ce = useInstanceInfo()!.ce
          return template('<div>hello</div>')()
        },
      })
      customElements.define('my-el-use-instance-ce', Foo)
      container.innerHTML = `<my-el-use-instance-ce>`
      expect(ce).toBe(container.childNodes[0])
    })
  })

  describe('expose', () => {
    test('expose w/ options api', async () => {
      const E = defineVaporCustomElement({
        setup(_: any, { expose }: any) {
          const value = ref(0)
          const foo = () => {
            value.value++
          }
          expose({ foo })
          const n0 = template('<div> </div>', 1)() as any
          const x0 = txt(n0) as any
          renderEffect(() => setText(x0, `${value.value}`))
          return n0
        },
      })
      customElements.define('my-el-expose-options-api', E)

      container.innerHTML = `<my-el-expose-options-api></my-el-expose-options-api>`
      const e = container.childNodes[0] as VaporElement & {
        foo: () => void
      }
      expect(e.shadowRoot!.innerHTML).toBe(`<div>0</div>`)
      e.foo()
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe(`<div>1</div>`)
    })

    test('expose attributes and callback', async () => {
      type SetValue = (value: string) => void
      let fn: MockedFunction<SetValue>

      const E = defineVaporCustomElement({
        setup(_: any, { expose }: any) {
          const value = ref('hello')

          const setValue = (fn = vi.fn((_value: string) => {
            value.value = _value
          }))

          expose({
            setValue,
            value,
          })

          const n0 = template('<div> </div>', 1)() as any
          const x0 = txt(n0) as any
          renderEffect(() => setText(x0, value.value))
          return n0
        },
      })
      customElements.define('my-el-expose', E)

      container.innerHTML = `<my-el-expose></my-el-expose>`
      const e = container.childNodes[0] as VaporElement & {
        value: string
        setValue: MockedFunction<SetValue>
      }
      expect(e.shadowRoot!.innerHTML).toBe(`<div>hello</div>`)
      expect(e.value).toBe('hello')
      expect(e.setValue).toBe(fn!)
      e.setValue('world')
      expect(e.value).toBe('world')
      await nextTick()
      expect(e.shadowRoot!.innerHTML).toBe(`<div>world</div>`)
    })

    test('warning when exposing an existing property', () => {
      const E = defineVaporCustomElement({
        props: {
          value: String,
        },
        setup(props: any, { expose }: any) {
          expose({
            value: 'hello',
          })

          const n0 = template('<div> </div>', 1)() as any
          const x0 = txt(n0) as any
          renderEffect(() => setText(x0, props.value))
          return n0
        },
      })

      customElements.define('my-el-expose-two', E)
      container.innerHTML = `<my-el-expose-two value="world"></my-el-expose-two>`

      expect(
        `[Vue warn]: Exposed property "value" already exists on custom element.`,
      ).toHaveBeenWarned()
    })
  })

  test('async & nested custom elements', async () => {
    let fooVal: string | undefined = ''
    const E = defineVaporCustomElement(
      defineVaporAsyncComponent(() => {
        return Promise.resolve(
          defineVaporComponent({
            setup() {
              provide('foo', 'foo')
              const n0 = template('<div></div>')() as any
              setInsertionState(n0)
              createSlot('default', null)
              return n0
            },
          }),
        )
      }),
    )

    const EChild = defineVaporCustomElement({
      setup() {
        fooVal = inject('foo')
        const n0 = template('<div>child</div>')()
        return n0
      },
    })
    customElements.define('my-el-async-nested-ce', E)
    customElements.define('slotted-child', EChild)
    container.innerHTML = `<my-el-async-nested-ce><div><slotted-child></slotted-child></div></my-el-async-nested-ce>`

    await new Promise(r => setTimeout(r))
    const e = container.childNodes[0] as VaporElement
    expect(e.shadowRoot!.innerHTML).toBe(`<div><slot></slot></div>`)
    expect(fooVal).toBe('foo')
  })

  test('async & multiple levels of nested custom elements', async () => {
    let fooVal: string | undefined = ''
    let barVal: string | undefined = ''
    const E = defineVaporCustomElement(
      defineVaporAsyncComponent(() => {
        return Promise.resolve(
          defineVaporComponent({
            setup() {
              provide('foo', 'foo')
              const n0 = template('<div></div>')() as any
              setInsertionState(n0)
              createSlot('default', null)
              return n0
            },
          }),
        )
      }),
    )

    const EChild = defineVaporCustomElement({
      setup() {
        provide('bar', 'bar')
        const n0 = template('<div></div>')() as any
        setInsertionState(n0)
        createSlot('default', null)
        return n0
      },
    })

    const EChild2 = defineVaporCustomElement({
      setup() {
        fooVal = inject('foo')
        barVal = inject('bar')
        const n0 = template('<div>child</div>')()
        return n0
      },
    })
    customElements.define('my-el-async-nested-m-ce', E)
    customElements.define('slotted-child-m', EChild)
    customElements.define('slotted-child2-m', EChild2)
    container.innerHTML =
      `<my-el-async-nested-m-ce>` +
      `<div><slotted-child-m>` +
      `<slotted-child2-m></slotted-child2-m>` +
      `</slotted-child-m></div>` +
      `</my-el-async-nested-m-ce>`

    await new Promise(r => setTimeout(r))
    const e = container.childNodes[0] as VaporElement
    expect(e.shadowRoot!.innerHTML).toBe(`<div><slot></slot></div>`)
    expect(fooVal).toBe('foo')
    expect(barVal).toBe('bar')
  })

  describe('configureApp', () => {
    test('should work', () => {
      const E = defineVaporCustomElement(
        () => {
          const msg = inject('msg')
          const n0 = template('<div> </div>', 1)() as any
          const x0 = txt(n0) as any
          renderEffect(() => setText(x0, msg as string))
          return n0
        },
        {
          configureApp(app: any) {
            app.provide('msg', 'app-injected')
          },
        },
      )
      customElements.define('my-element-with-app', E)

      container.innerHTML = `<my-element-with-app></my-element-with-app>`
      const e = container.childNodes[0] as VaporElement
      expect(e.shadowRoot?.innerHTML).toBe('<div>app-injected</div>')
    })

    test('work with async component', async () => {
      const AsyncComp = defineVaporAsyncComponent(() => {
        return Promise.resolve(
          defineVaporComponent({
            setup() {
              const msg = inject('msg')
              const n0 = template('<div> </div>', 1)() as any
              const x0 = txt(n0) as any
              renderEffect(() => setText(x0, msg as string))
              return n0
            },
          }),
        )
      })
      const E = defineVaporCustomElement(AsyncComp, {
        configureApp(app: any) {
          app.provide('msg', 'app-injected')
        },
      })
      customElements.define('my-async-element-with-app', E)

      container.innerHTML = `<my-async-element-with-app></my-async-element-with-app>`
      const e = container.childNodes[0] as VaporElement
      await new Promise(r => setTimeout(r))
      expect(e.shadowRoot?.innerHTML).toBe('<div>app-injected</div>')
    })

    test('with hmr reload', async () => {
      const __hmrId = '__hmrWithApp'
      const def = defineVaporComponent({
        __hmrId,
        setup() {
          const msg = inject('msg')
          const n0 = template('<div><span> </span></div>')() as any
          const n1 = child(n0) as any
          const x1 = txt(n1) as any
          renderEffect(() => setText(x1, msg as string))
          return n0
        },
      })
      const E = defineVaporCustomElement(def, {
        configureApp(app: any) {
          app.provide('msg', 'app-injected')
        },
      })
      customElements.define('my-element-with-app-hmr', E)

      container.innerHTML = `<my-element-with-app-hmr></my-element-with-app-hmr>`
      const el = container.childNodes[0] as VaporElement
      expect(el.shadowRoot?.innerHTML).toBe(
        `<div><span>app-injected</span></div>`,
      )

      // hmr
      __VUE_HMR_RUNTIME__.reload(__hmrId, def as any)

      await nextTick()
      expect(el.shadowRoot?.innerHTML).toBe(
        `<div><span>app-injected</span></div>`,
      )
    })
  })

  // #9885
  // test('avoid double mount when prop is set immediately after mount', () => {
  //   customElements.define(
  //     'my-input-dupe',
  //     defineVaporCustomElement({
  //       props: {
  //         value: String,
  //       },
  //       render() {
  //         return 'hello'
  //       },
  //     }),
  //   )
  //   const container = document.createElement('div')
  //   document.body.appendChild(container)
  //   createVaporApp({
  //     // render() {
  //     //   return h('div', [
  //     //     h('my-input-dupe', {
  //     //       onVnodeMounted(vnode) {
  //     //         vnode.el!.value = 'fesfes'
  //     //       },
  //     //     }),
  //     //   ])
  //     // },
  //     setup() {
  //       // const n0 = template('<div></div>')() as any
  //     }
  //   }).mount(container)
  //   expect(container.children[0].children[0].shadowRoot?.innerHTML).toBe(
  //     'hello',
  //   )
  // })

  test('Props can be casted when mounting custom elements in component rendering functions', async () => {
    const E = defineVaporCustomElement(
      defineVaporAsyncComponent(() =>
        Promise.resolve(
          defineVaporComponent({
            props: ['fooValue'],
            setup(props: any) {
              expect(props.fooValue).toBe('fooValue')
              const n0 = template('<div> </div>', 1)() as any
              const x0 = txt(n0) as any
              renderEffect(() => setText(x0, props.fooValue))
              return n0
            },
          }),
        ),
      ),
    )
    customElements.define('my-el-async-4', E)
    const R = defineVaporComponent({
      setup() {
        const fooValue = ref('fooValue')
        const n0 = template('<div></div>')() as any
        setInsertionState(n0)
        createPlainElement('my-el-async-4', () => ({
          fooValue: fooValue.value,
        }))
        return n0
      },
    })

    const app = createVaporApp(R)
    app.mount(container)
    await new Promise(r => setTimeout(r))
    const e = container.querySelector('my-el-async-4') as VaporElement
    expect(e.shadowRoot!.innerHTML).toBe(`<div>fooValue</div>`)
    app.unmount()
  })

  test('delete prop on attr removal', async () => {
    const E = defineVaporCustomElement({
      props: {
        boo: {
          type: Boolean,
        },
      },
      setup(props: any) {
        const n0 = template(' ')() as any
        renderEffect(() => setText(n0, `${props.boo},${typeof props.boo}`))
        return n0
      },
    })
    customElements.define('el-attr-removal', E)
    container.innerHTML = '<el-attr-removal boo>'
    const e = container.childNodes[0] as VaporElement
    expect(e.shadowRoot!.innerHTML).toBe(`true,boolean`)
    e.removeAttribute('boo')
    await nextTick()
    await nextTick()
    expect(e.shadowRoot!.innerHTML).toBe(`false,boolean`)
  })

  test('hyphenated attr removal', async () => {
    const E = defineVaporCustomElement({
      props: {
        fooBar: {
          type: Boolean,
        },
      },
      setup(props: any) {
        const n0 = template(' ')() as any
        renderEffect(() => setText(n0, toDisplayString(props.fooBar)))
        return n0
      },
    })
    customElements.define('el-hyphenated-attr-removal', E)
    const toggle = ref(true)
    const { container } = render('el-hyphenated-attr-removal', () => ({
      'foo-bar': toggle.value ? '' : null,
    }))
    const el = container.children[0]
    expect(el.hasAttribute('foo-bar')).toBe(true)
    expect((el as any).outerHTML).toBe(
      `<el-hyphenated-attr-removal foo-bar=""></el-hyphenated-attr-removal>`,
    )

    toggle.value = false
    await nextTick()
    expect(el.hasAttribute('foo-bar')).toBe(false)
    expect((el as any).outerHTML).toBe(
      `<el-hyphenated-attr-removal></el-hyphenated-attr-removal>`,
    )
  })

  test('no unexpected mutation of the 1st argument', () => {
    const Foo = {
      __vapor: true,
      name: 'Foo',
    }

    defineVaporCustomElement(Foo, { shadowRoot: false })

    expect(Foo).toEqual({
      __vapor: true,
      name: 'Foo',
    })
  })

  test('inherit slots', () => {
    const Comp = defineVaporCustomElement({
      setup(props, { slots }) {
        return createPlainElement('a', props, slots)
      },
    })
    customElements.define('my-comp', Comp)
    container.innerHTML = `<my-comp><my-comp>`
    const comp = container.childNodes[0] as VaporElement
    const consumer = comp.shadowRoot!.childNodes[0] as VaporElement
    expect(consumer.tagName).toBe('A')
  })

  test('preserve number literals on custom element props', () => {
    customElements.define(
      'number-probe',
      class extends HTMLElement {
        set count(value: unknown) {
          this.textContent = `${typeof value}/${value === 0}`
        }
      },
    )

    const app = createVaporApp({
      render: compileToVaporRender('<number-probe :count="0" />', {
        isCustomElement: tag => tag === 'number-probe',
      }),
    })
    app.mount(container)
    expect(container.textContent).toBe('number/true')
    app.unmount()
  })

  test('hydrating an SSR custom element mounts it once', async () => {
    const beforeMount = vi.fn()
    // jsdom has no declarative shadow DOM: attach the pre-rendered shadow
    // root before the element is upgraded
    const el = document.createElement('my-ssr-mount-once')
    el.attachShadow({ mode: 'open' }).innerHTML = '<div>ssr</div>'
    customElements.define(
      'my-ssr-mount-once',
      defineVaporSSRCustomElement({
        setup() {
          onBeforeMount(beforeMount)
          return template('<div>ssr</div>', 1)()
        },
      }),
    )
    container.appendChild(el)
    await nextTick()
    expect(el.shadowRoot!.innerHTML).toBe('<div>ssr</div>')
    expect(beforeMount).toHaveBeenCalledTimes(1)
  })

  test('sets template refs and mounts children before mounted', () => {
    const calls: string[] = []
    const Child = defineVaporComponent({
      setup() {
        onMounted(() => calls.push('child mounted'))
        return {}
      },
      render: compileToVaporRender('<p>child</p>'),
    })
    const E = defineVaporCustomElement(
      defineVaporComponent({
        components: { Child },
        setup() {
          const el = ref<HTMLElement | null>(null)
          onMounted(() => calls.push(`mounted ${el.value && el.value.tagName}`))
          return { el }
        },
        render: compileToVaporRender('<div ref="el"><Child /></div>'),
      }),
    )
    customElements.define('my-el-mount-order', E)
    container.innerHTML = `<my-el-mount-order></my-el-mount-order>`
    expect(calls).toEqual(['child mounted', 'mounted DIV'])
  })

  afterAll(async () => {
    document.body.innerHTML = ''
    await nextTick()
  })

  test('patches all props of a Vue custom element together', async () => {
    let prop1Calls = 0
    let prop2Calls = 0
    const E = defineCustomElement({
      props: {
        prop1: { type: String, default: 'default1' },
        prop2: { type: String, default: 'default2' },
      },
      data() {
        return { data1: 'defaultData1', data2: 'defaultData2' }
      },
      watch: {
        prop1() {
          prop1Calls++
          this.data2 = this.prop2
        },
        prop2() {
          prop2Calls++
          this.data1 = this.prop1
        },
      },
      render() {
        return h('div', [
          h('h1', this.prop1),
          h('h1', this.prop2),
          h('h2', this.data1),
          h('h2', this.data2),
        ])
      },
    })
    customElements.define('my-vdom-watch-element', E)

    const data = ref({ prop1: 'default1', prop2: 'default2' })
    const App = compile(
      `<template>
        <my-vdom-watch-element
          :prop1="data.prop1"
          :prop2="data.prop2"
        />
      </template>`,
      data,
      {},
      {
        compilerOptions: {
          isCustomElement: tag => tag === 'my-vdom-watch-element',
        },
      },
    )
    const app = createVaporApp(App)
    app.mount(container)
    const e = container.childNodes[0] as VueElement
    expect(e).toBeInstanceOf(E)
    expect(e.shadowRoot!.innerHTML).toBe(
      `<div><h1>default1</h1><h1>default2</h1><h2>defaultData1</h2><h2>defaultData2</h2></div>`,
    )

    data.value.prop1 = 'newValue1'
    data.value.prop2 = 'newValue2'
    await nextTick()
    expect(e.shadowRoot!.innerHTML).toBe(
      `<div><h1>newValue1</h1><h1>newValue2</h1><h2>newValue1</h2><h2>newValue2</h2></div>`,
    )
    expect(prop1Calls).toBe(1)
    expect(prop2Calls).toBe(1)

    data.value.prop1 = 'newValue3'
    await nextTick()
    expect(e.shadowRoot!.innerHTML).toBe(
      `<div><h1>newValue3</h1><h1>newValue2</h1><h2>newValue1</h2><h2>newValue2</h2></div>`,
    )
    expect(prop1Calls).toBe(2)
    expect(prop2Calls).toBe(1)
    app.unmount()
  })
})

describe('HMR reload of a vapor custom element root', () => {
  let container: HTMLElement

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  // a disconnected element unmounts a tick later
  afterEach(async () => {
    container.remove()
    await nextTick()
    await nextTick()
  })

  // the shape a dev build compiles to: setup bindings and a separate render
  const def = (id: string, msg: string, tpl: string, extra?: any): any => ({
    __hmrId: id,
    __vapor: true,
    props: { label: String },
    emits: ['ready'],
    setup(_: any, { emit }: any) {
      onMounted(() => emit('ready', msg))
      return { msg: ref(msg) }
    },
    render: compileToVaporRender(tpl),
    ...extra,
  })

  test('mounts the new definition with the props set on the host', async () => {
    const id = 'my-el-hmr-reload'
    const tpl = `<div>{{ msg }} {{ label }}</div>`
    customElements.define(id, defineVaporCustomElement(def(id, 'hello', tpl)))
    container.innerHTML = `<my-el-hmr-reload label="a"></my-el-hmr-reload>`
    const el = container.childNodes[0] as VaporElement & { label: string }
    await nextTick()
    expect(el.shadowRoot!.innerHTML).toBe(`<div>hello a</div>`)

    const ready = vi.fn()
    el.addEventListener('ready', e => ready((e as CustomEvent).detail))
    __VUE_HMR_RUNTIME__.reload(id, def(id, 'changed', tpl))
    await nextTick()
    expect(el.shadowRoot!.innerHTML).toBe(`<div>changed a</div>`)
    // the new root is the host's component: it emits and takes props through it
    expect(ready).toHaveBeenCalledTimes(1)
    expect(ready).toHaveBeenCalledWith(['changed'])
    el.label = 'b'
    await nextTick()
    expect(el.shadowRoot!.innerHTML).toBe(`<div>changed b</div>`)

    // and the one a disconnect unmounts
    container.removeChild(el)
    await nextTick()
    await nextTick()
    expect(el.shadowRoot!.innerHTML).toBe('')
  })

  test('renders the slotted children of a shadowRoot: false host again', async () => {
    const id = 'my-el-hmr-reload-slots'
    const tpl = `<div>{{ msg }}<slot /></div>`
    customElements.define(
      id,
      defineVaporCustomElement(def(id, 'hello', tpl), { shadowRoot: false }),
    )
    container.innerHTML = `<my-el-hmr-reload-slots><span>slotted</span></my-el-hmr-reload-slots>`
    const el = container.childNodes[0] as VaporElement
    await nextTick()
    const html = () => el.innerHTML.replace(/<!--.*?-->/g, '')
    expect(html()).toBe(`<div>hello<span>slotted</span></div>`)

    __VUE_HMR_RUNTIME__.reload(id, def(id, 'changed', tpl))
    await nextTick()
    expect(html()).toBe(`<div>changed<span>slotted</span></div>`)
  })
})

test('Transition attrs stop at the native slot of a vapor custom element', async () => {
  const data = ref('inner')
  customElements.define(
    'my-el-transition-slot',
    defineVaporCustomElement(
      compile(
        `<template>
          <Transition :css="false" id="outer" class="outer">
            <slot class="base">
              <span :id="data">fallback</span>
            </slot>
          </Transition>
        </template>`,
        data,
      ),
    ),
  )
  const el = document.createElement('my-el-transition-slot') as VaporElement
  document.body.appendChild(el)
  await nextTick()
  const slot = el.shadowRoot!.querySelector('slot')!
  expect(slot.id).toBe('outer')
  expect(slot.className).toBe('base outer')
  expect(slot.firstElementChild!.id).toBe('inner')

  data.value = 'changed'
  await nextTick()
  expect(slot.firstElementChild!.id).toBe('changed')

  // a disconnected element unmounts a tick later
  el.remove()
  await nextTick()
  await nextTick()
})

test('hydrates a native <slot> with fallback in an SSR custom element', async () => {
  const data = ref('fb')
  const el = document.createElement('my-ssr-native-slot')
  const shadow = el.attachShadow({ mode: 'open' })
  shadow.innerHTML = '<div><slot><span>fb</span></slot><i>after</i></div>'
  const ssrSlot = shadow.querySelector('slot')!
  const ssrSpan = shadow.querySelector('span')!
  const ssrAfter = shadow.querySelector('i')!

  customElements.define(
    'my-ssr-native-slot',
    defineVaporSSRCustomElement(
      compile(
        `<template><div><slot><span>{{ data }}</span></slot><i>after</i></div></template>`,
        data,
      ),
    ),
  )
  document.body.appendChild(el)
  await nextTick()

  expect(shadow.querySelector('slot')).toBe(ssrSlot)
  expect(shadow.querySelector('span')).toBe(ssrSpan)
  expect(shadow.querySelector('i')).toBe(ssrAfter)
  expect(`Hydration`).not.toHaveBeenWarned()

  data.value = 'fb2'
  await nextTick()
  expect(ssrSpan.textContent).toBe('fb2')

  el.remove()
  await nextTick()
  await nextTick()
})

test('replaces a mismatched nested native <slot> without corrupting trailing siblings', async () => {
  const data = ref({ fb: 'fb', tail: 'tail' })
  const el = document.createElement('my-ssr-native-slot-mismatch')
  const shadow = el.attachShadow({ mode: 'open' })
  shadow.innerHTML = '<div><p>wrong</p><i>tail</i></div>'
  const ssrTail = shadow.querySelector('i')!

  customElements.define(
    'my-ssr-native-slot-mismatch',
    defineVaporSSRCustomElement(
      compile(
        `<template><div><slot><span>{{ data.fb }}</span></slot><i>{{ data.tail }}</i></div></template>`,
        data,
      ),
    ),
  )
  document.body.appendChild(el)
  await nextTick()

  expect(`Hydration node mismatch`).toHaveBeenWarnedTimes(1)
  expect(`hydration cursor`).not.toHaveBeenWarned()
  expect(shadow.innerHTML).toBe(
    '<div><slot><span>fb</span></slot><i>tail</i></div>',
  )
  expect(shadow.querySelector('i')).toBe(ssrTail)

  data.value.fb = 'fb2'
  data.value.tail = 'tail2'
  await nextTick()
  expect(shadow.querySelector('span')!.textContent).toBe('fb2')
  expect(ssrTail.textContent).toBe('tail2')

  el.remove()
  await nextTick()
  await nextTick()
})

test('replaces a mismatched root native <slot> without corrupting trailing siblings', async () => {
  const data = ref({ fb: 'fb', tail: 'tail' })
  const el = document.createElement('my-ssr-root-native-slot-mismatch')
  const shadow = el.attachShadow({ mode: 'open' })
  shadow.innerHTML = '<!--[$--><p>wrong</p><i>tail</i><!--]-->'
  const ssrTail = shadow.querySelector('i')!

  customElements.define(
    'my-ssr-root-native-slot-mismatch',
    defineVaporSSRCustomElement(
      compile(
        `<template><slot><span>{{ data.fb }}</span></slot><i>{{ data.tail }}</i></template>`,
        data,
      ),
    ),
  )
  document.body.appendChild(el)
  await nextTick()

  expect(`Hydration node mismatch`).toHaveBeenWarnedTimes(1)
  expect(`hydration cursor`).not.toHaveBeenWarned()
  expect(`recreated root is not a root`).not.toHaveBeenWarned()
  expect(shadow.innerHTML).toBe(
    '<!--[$--><slot><span>fb</span></slot><i>tail</i><!--]-->',
  )
  expect(shadow.querySelector('i')).toBe(ssrTail)

  data.value.fb = 'fb2'
  data.value.tail = 'tail2'
  await nextTick()
  expect(shadow.querySelector('span')!.textContent).toBe('fb2')
  expect(ssrTail.textContent).toBe('tail2')

  el.remove()
  await nextTick()
  await nextTick()
})

test('patches external Vue custom element props via createCustomElement', () => {
  const beginPatch = vi.fn()
  const endPatch = vi.fn()
  const received: unknown[] = []

  class ExternalVueCE extends HTMLElement {
    _isVueCE = true
    _def = { props: ['fooBar'] }
    _beginPatch() {
      beginPatch()
    }
    _endPatch() {
      endPatch()
    }
    set fooBar(val: unknown) {
      received.push(val)
    }
  }
  customElements.define('external-vue-ce', ExternalVueCE)

  const container = document.createElement('div')
  const val = { ok: true }
  const app = createVaporApp({
    setup() {
      return { val }
    },
    render: compileToVaporRender('<external-vue-ce :foo-bar="val" />', {
      isCustomElement: tag => tag === 'external-vue-ce',
    }),
  })
  app.mount(container)

  expect(beginPatch).toHaveBeenCalledTimes(1)
  expect(endPatch).toHaveBeenCalledTimes(1)
  expect(received).toEqual([val])
  app.unmount()
})

test.each([
  ['vapor', true],
  ['vdom', false],
])(
  'a %s parent passing a new array on every render updates once',
  async (name, vapor) => {
    const tag = `my-new-array-${name}`
    const Child = compile(
      `<script setup vapor>defineProps({ items: Array, max: Number })</script>
      <template><p>{{ items }} / {{ max }}</p></template>`,
      ref({}),
    )
    customElements.define(tag, defineVaporCustomElement(Child))

    const max = ref(2)
    const render = vi.fn()
    const App = compile(
      `<script setup>const { max, render } = _data</script>
      <template>
        <${tag} :items="(render(), [1, 2, 3].filter(n => n <= max))" :max="max" />
      </template>`,
      { max, render } as any,
      {},
      { vapor, compilerOptions: { isCustomElement: t => t === tag } },
    )
    const root = document.createElement('div')
    document.body.appendChild(root)
    const app = vapor ? createVaporApp(App) : createApp(App)
    app.mount(root)
    await nextTick()
    const text = () => root.querySelector(tag)!.shadowRoot!.textContent
    expect(text()).toBe('[\n  1,\n  2\n] / 2')
    expect(render).toHaveBeenCalledTimes(1)

    max.value = 1
    await nextTick()
    await nextTick()
    expect(text()).toBe('[\n  1\n] / 1')
    expect(render).toHaveBeenCalledTimes(2)

    app.unmount()
    root.remove()
  },
)
