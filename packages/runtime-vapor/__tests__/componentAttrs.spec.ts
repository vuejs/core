import {
  type Ref,
  isReactive,
  isShallow,
  nextTick,
  onUpdated,
  ref,
  shallowRef,
  toRaw,
  watchSyncEffect,
  withModifiers,
} from '@vue/runtime-dom'
import {
  VaporKeepAlive,
  VaporTeleport,
  createComponent,
  createDynamicComponent,
  createIf,
  createKeyedFragment,
  createSlot,
  defineVaporComponent,
  delegateEvents,
  renderEffect,
  setClass,
  setDynamicProps,
  setInsertionState,
  setProp,
  setStyle,
  template,
} from '../src'
import { compile, makeRender, renderParity, stripAnchors } from './_utils'
import { VaporComponentFlags, VaporIfFlags, stringifyStyle } from '@vue/shared'
import { setElementText } from '../src/dom/prop'
import { attrsProxyHandlers } from '../src/componentProps'

const define = makeRender<any>()
delegateEvents('click')

describe('attribute fallthrough', () => {
  it('should allow attrs to fallthrough', async () => {
    const t0 = template('<div>', 1)
    const { component: Child } = define({
      props: ['foo'],
      setup(props: any) {
        const n0 = t0() as Element
        renderEffect(() => setElementText(n0, props.foo))
        return n0
      },
    })

    const foo = ref(1)
    const id = ref('a')
    const { host } = define({
      setup() {
        return createComponent(
          Child,
          () => ({
            foo: foo.value,
            id: id.value,
          }),
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    }).render()
    expect(host.innerHTML).toBe('<div id="a">1</div>')

    foo.value++
    await nextTick()
    expect(host.innerHTML).toBe('<div id="a">2</div>')

    id.value = 'b'
    await nextTick()
    expect(host.innerHTML).toBe('<div id="b">2</div>')
  })

  it('should only allow whitelisted fallthrough on functional component with optional props', async () => {
    const click = vi.fn()
    const childUpdated = vi.fn()

    const count = ref(0)

    function inc() {
      count.value++
      click()
    }

    const Hello = () =>
      createComponent(Child, () => ({
        foo: count.value + 1,
        id: 'test',
        class: 'c' + count.value,
        style: {
          color: count.value ? 'red' : 'green',
        },
        onClick: inc,
      }))

    const { component: Child } = define((props: any) => {
      childUpdated()
      const n0 = template(
        '<div class="c2" style="font-weight: bold"></div>',
        1,
      )() as Element
      renderEffect(() => setElementText(n0, props.foo))
      return n0
    })

    const { host } = define(Hello).render()
    expect(host.innerHTML).toBe(
      '<div class="c2 c0" style="font-weight: bold; color: green;">1</div>',
    )

    const node = host.children[0] as HTMLElement

    // not whitelisted
    expect(node.getAttribute('id')).toBe(null)
    expect(node.getAttribute('foo')).toBe(null)

    // whitelisted: style, class, event listeners
    expect(node.getAttribute('class')).toBe('c2 c0')
    expect(node.style.color).toBe('green')
    expect(node.style.fontWeight).toBe('bold')
    node.dispatchEvent(new CustomEvent('click'))
    expect(click).toHaveBeenCalled()

    await nextTick()
    expect(childUpdated).toHaveBeenCalled()
    expect(node.getAttribute('id')).toBe(null)
    expect(node.getAttribute('foo')).toBe(null)
    expect(node.getAttribute('class')).toBe('c2 c1')
    expect(node.style.color).toBe('red')
    expect(node.style.fontWeight).toBe('bold')
  })

  it('should preserve root bindings excluded from functional fallthrough', async () => {
    const title = ref('one')
    const { component: Child } = define((props: any) => {
      const n0 = template('<div></div>', 1)() as Element
      renderEffect(() => setProp(n0, 'title', `child:${props.title}`))
      return n0
    })

    const { host } = define({
      setup() {
        return createComponent(Child, () => ({
          title: title.value,
        }))
      },
    }).render()

    expect(host.innerHTML).toBe('<div title="child:one"></div>')

    title.value = 'two'
    await nextTick()
    expect(host.innerHTML).toBe('<div title="child:two"></div>')
  })

  it('should only allow whitelisted fallthrough on functional component dynamic root branch', async () => {
    const show = ref(false)
    const parentClass = ref('c0')

    const t0 = template('<div class="c2">off</div>', 1)
    const t1 = template('<div class="c2">on</div>', 1)
    const { component: Child } = define(() => {
      return createIf(
        () => (show.value ? 0 : 1),
        i => (i === 0 ? t1() : t0()),
        VaporIfFlags.CHAIN,
      )
    })

    const { host } = define(() =>
      createComponent(Child, () => ({
        foo: 'bar',
        id: 'test',
        class: parentClass.value,
      })),
    ).render()

    const assertRoot = (text: string) => {
      const node = host.children[0] as HTMLElement
      expect(node.textContent).toBe(text)
      expect(node.getAttribute('id')).toBe(null)
      expect(node.getAttribute('foo')).toBe(null)
      expect(node.classList.contains('c2')).toBe(true)
      expect(node.classList.contains(parentClass.value)).toBe(true)
    }

    assertRoot('off')

    show.value = true
    await nextTick()
    assertRoot('on')

    parentClass.value = 'c1'
    await nextTick()
    assertRoot('on')
  })

  it('should allow all attrs on functional component with declared props', async () => {
    const click = vi.fn()
    const childUpdated = vi.fn()
    const count = ref(0)

    function inc() {
      count.value++
      click()
    }

    const Hello = () =>
      createComponent(Child, () => ({
        foo: count.value + 1,
        id: 'test',
        class: 'c' + count.value,
        style: { color: count.value ? 'red' : 'green' },
        onClick: inc,
      }))

    const Child = defineVaporComponent((props: any) => {
      childUpdated()
      const n0 = template(
        '<div class="c2" style="font-weight: bold"></div>',
        1,
      )() as Element
      renderEffect(() => setElementText(n0, props.foo))
      return n0
    })

    // @ts-expect-error
    Child.props = ['foo']

    const { host } = define(Hello).render()
    const node = host.children[0] as HTMLElement

    expect(node.getAttribute('id')).toBe('test')
    expect(node.getAttribute('foo')).toBe(null) // declared as prop
    expect(node.getAttribute('class')).toBe('c2 c0')
    expect(node.style.color).toBe('green')
    expect(node.style.fontWeight).toBe('bold')
    node.dispatchEvent(new CustomEvent('click'))
    expect(click).toHaveBeenCalled()

    await nextTick()
    expect(childUpdated).toHaveBeenCalled()
    expect(node.getAttribute('id')).toBe('test')
    expect(node.getAttribute('foo')).toBe(null)
    expect(node.getAttribute('class')).toBe('c2 c1')
    expect(node.style.color).toBe('red')
    expect(node.style.fontWeight).toBe('bold')
  })

  it('should fallthrough for nested components', async () => {
    const click = vi.fn()
    const childUpdated = vi.fn()
    const grandChildUpdated = vi.fn()

    const Hello = {
      setup() {
        const count = ref(0)

        function inc() {
          count.value++
          click()
        }

        return createComponent(Child, () => ({
          foo: count.value + 1,
          id: 'test',
          class: 'c' + count.value,
          style: {
            color: count.value ? 'red' : 'green',
          },
          onClick: inc,
        }))
      },
    }

    const Child = defineVaporComponent({
      setup(props: any) {
        onUpdated(childUpdated)
        // HOC simply passing props down.
        // this will result in merging the same attrs, but should be deduped by
        // `mergeProps`.
        return createComponent(
          GrandChild,
          props,
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    })

    const GrandChild = defineVaporComponent({
      props: {
        id: String,
        foo: Number,
      },
      setup(props) {
        onUpdated(grandChildUpdated)
        const n0 = template(
          '<div class="c2" style="font-weight: bold"></div>',
          1,
        )() as Element
        renderEffect(() => {
          setProp(n0, 'id', props.id)
          setElementText(n0, props.foo)
        })
        return n0
      },
    })

    const { host } = define(Hello).render()
    expect(host.innerHTML).toBe(
      '<div class="c2 c0" style="font-weight: bold; color: green;" id="test">1</div>',
    )

    const node = host.children[0] as HTMLElement

    // with declared props, any parent attr that isn't a prop falls through
    expect(node.getAttribute('id')).toBe('test')
    expect(node.getAttribute('class')).toBe('c2 c0')
    expect(node.style.color).toBe('green')
    expect(node.style.fontWeight).toBe('bold')
    node.dispatchEvent(new CustomEvent('click'))
    expect(click).toHaveBeenCalled()

    // ...while declared ones remain props
    expect(node.hasAttribute('foo')).toBe(false)

    await nextTick()
    // child should not update, due to it not accessing props
    // this is a optimization in vapor mode
    expect(childUpdated).not.toHaveBeenCalled()
    expect(grandChildUpdated).toHaveBeenCalled()
    expect(node.getAttribute('id')).toBe('test')
    expect(node.getAttribute('class')).toBe('c2 c1')
    expect(node.style.color).toBe('red')
    expect(node.style.fontWeight).toBe('bold')

    expect(node.hasAttribute('foo')).toBe(false)
  })

  it('should not fallthrough with inheritAttrs: false', () => {
    const Parent = defineVaporComponent({
      setup() {
        return createComponent(Child, () => ({ foo: 1, class: 'parent' }))
      },
    })

    const Child = defineVaporComponent({
      props: ['foo'],
      inheritAttrs: false,
      setup(props) {
        const n0 = template('<div></div>', 1)() as Element
        renderEffect(() => setElementText(n0, props.foo))
        return n0
      },
    })

    const { html } = define(Parent).render()

    // should not contain class
    expect(html()).toMatch(`<div>1</div>`)
  })

  it('explicit spreading with inheritAttrs: false', () => {
    const click = vi.fn()
    const Parent = defineVaporComponent({
      setup() {
        return createComponent(Child, () => ({
          foo: 1,
          class: 'parent',
          onClick: click,
        }))
      },
    })

    const Child = defineVaporComponent({
      props: ['foo'],
      inheritAttrs: false,
      setup(props, { attrs }) {
        const n0 = template('<div>', 1)() as Element
        renderEffect(() => {
          setElementText(n0, props.foo)
          setDynamicProps(n0, [{ class: 'child' }, attrs])
        })
        return n0
      },
    })

    const { host, html } = define(Parent).render()

    // should merge parent/child classes
    expect(html()).toMatch(`<div class="child parent">1</div>`)
    ;(host.children[0] as HTMLElement).click()
    expect(click).toHaveBeenCalledTimes(1)
  })

  it('should warn when fallthrough fails on non-single-root', () => {
    const Parent = {
      setup() {
        return createComponent(Child, () => ({
          foo: 1,
          class: 'parent',
          onBar: () => {},
        }))
      },
    }

    const Child = defineVaporComponent({
      props: ['foo'],
      render() {
        return [template('<div></div>')(), template('<div></div>')()]
      },
    })

    define(Parent).render()

    expect(`Extraneous non-props attributes (class)`).toHaveBeenWarned()
    expect(`Extraneous non-emits event listeners`).toHaveBeenWarned()
  })

  it('should warn when fallthrough fails on teleport root node', () => {
    const Parent = {
      render() {
        return createComponent(Child, () => ({ class: 'parent' }))
      },
    }

    const target = document.createElement('div')
    const Child = defineVaporComponent({
      render() {
        return createComponent(VaporTeleport, () => ({ to: target }), {
          default: () => template('<div></div>')(),
        })
      },
    })

    document.body.appendChild(target)
    define(Parent).render()

    expect(`Extraneous non-props attributes (class)`).toHaveBeenWarned()
  })

  it('should warn when fallthrough fails on dynamic teleport root branch', async () => {
    const show = ref(false)
    const target = document.createElement('div')
    document.body.appendChild(target)

    const fallback = template('<div>fallback</div>', 1)
    const teleported = template('<div>teleported</div>')
    const { component: Child } = define(() =>
      createIf(
        () => (show.value ? 0 : 1),
        i =>
          i === 0
            ? createComponent(VaporTeleport, () => ({ to: target }), {
                default: () => teleported(),
              })
            : fallback(),
        VaporIfFlags.CHAIN,
      ),
    )

    const { host } = define(() =>
      createComponent(Child, () => ({ class: 'parent' })),
    ).render()

    expect((host.children[0] as HTMLElement).className).toBe('parent')

    show.value = true
    await nextTick()

    expect(`Extraneous non-props attributes (class)`).toHaveBeenWarned()
  })

  it('should dedupe same listeners when $attrs is used during render', () => {
    const click = vi.fn()
    const count = ref(0)

    function inc() {
      count.value++
      click()
    }

    const Parent = {
      render() {
        return createComponent(Child, () => ({ onClick: inc }))
      },
    }

    const Child = defineVaporComponent({
      setup(_, { attrs }) {
        const n0 = template('<div></div>', 1)() as any
        n0.$evtclick = withModifiers(() => {}, ['prevent', 'stop'])
        renderEffect(() => setDynamicProps(n0, [attrs]))
        return n0
      },
    })

    const { host } = define(Parent).render()
    const node = host.children[0] as HTMLElement
    node.dispatchEvent(new CustomEvent('click'))
    expect(click).toHaveBeenCalledTimes(1)
    expect(count.value).toBe(1)
  })

  it('should not warn when context.attrs is used during render', () => {
    const Parent = {
      render() {
        return createComponent(Child, () => ({
          foo: 1,
          class: 'parent',
          onBar: () => {},
        }))
      },
    }

    const Child = defineVaporComponent({
      props: ['foo'],
      render(_ctx, $props, $emit, $attrs, $slots) {
        const n0 = template('<div></div>')() as Element
        const n1 = template('<div></div>')() as Element
        renderEffect(() => {
          setDynamicProps(n1, [$attrs])
        })
        return [n0, n1]
      },
    })

    const { html } = define(Parent).render()

    expect(`Extraneous non-props attributes`).not.toHaveBeenWarned()
    expect(`Extraneous non-emits event listeners`).not.toHaveBeenWarned()

    expect(html()).toBe(`<div></div><div class="parent"></div>`)
  })

  it('should not warn when context.attrs is used during render (functional)', () => {
    const Parent = {
      render() {
        return createComponent(Child, () => ({
          foo: 1,
          class: 'parent',
          onBar: () => {},
        }))
      },
    }

    const { component: Child } = define((_: any, { attrs }: any) => {
      const n0 = template('<div></div>')() as Element
      const n1 = template('<div></div>')() as Element
      renderEffect(() => {
        setDynamicProps(n1, [attrs])
      })
      return [n0, n1]
    })

    Child.props = ['foo']

    const { html } = define(Parent).render()

    expect(`Extraneous non-props attributes`).not.toHaveBeenWarned()
    expect(`Extraneous non-emits event listeners`).not.toHaveBeenWarned()
    expect(html()).toBe(`<div></div><div class="parent"></div>`)
  })

  it('should not warn when functional component has optional props', () => {
    const Parent = {
      render() {
        return createComponent(Child, () => ({
          foo: 1,
          class: 'parent',
          onBar: () => {},
        }))
      },
    }

    const { component: Child } = define((props: any) => {
      const n0 = template('<div></div>')() as Element
      const n1 = template('<div></div>')() as Element
      renderEffect(() => {
        setClass(n1, props.class)
      })
      return [n0, n1]
    })

    const { html } = define(Parent).render()

    expect(`Extraneous non-props attributes`).not.toHaveBeenWarned()
    expect(`Extraneous non-emits event listeners`).not.toHaveBeenWarned()
    expect(html()).toBe(`<div></div><div class="parent"></div>`)
  })

  it('should warn when functional component has props and does not use attrs', () => {
    const Parent = {
      render() {
        return createComponent(Child, () => ({
          foo: 1,
          class: 'parent',
          onBar: () => {},
        }))
      },
    }

    const { component: Child } = define(() => [
      template('<div></div>')(),
      template('<div></div>')(),
    ])

    Child.props = ['foo']

    const { html } = define(Parent).render()

    expect(`Extraneous non-props attributes`).toHaveBeenWarned()
    expect(`Extraneous non-emits event listeners`).toHaveBeenWarned()
    expect(html()).toBe(`<div></div><div></div>`)
  })

  it('should not warn when only emits is defined', () => {
    const Parent = {
      render() {
        return createComponent(Child, () => ({
          onBar: () => {},
        }))
      },
    }

    const Child = defineVaporComponent({
      emits: ['bar'],
      render() {
        const n0 = template('<div></div>')() as Element
        const n1 = template('<div></div>')() as Element

        return [n0, n1]
      },
    })

    define(Parent).render()
    expect(`Extraneous non-emits event listeners`).not.toHaveBeenWarned()
  })

  it('should not let listener fallthrough when declared in emits (stateful)', () => {
    const Child = defineVaporComponent({
      emits: ['click'],
      render(_ctx, $props, $emit, $attrs, $slots) {
        const n0 = template('<button>hello</button>')() as any
        n0.$evtclick = () => {
          $emit('click', 'custom')
        }
        return n0
      },
    })

    const onClick = vi.fn()
    const App = defineVaporComponent({
      render() {
        return createComponent(
          Child,
          () => ({
            onClick: onClick,
          }),
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    })

    const { host } = define(App).render()
    const node = host.children[0] as HTMLElement
    node.click()
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(onClick).toHaveBeenCalledWith('custom')
  })

  it('should not let listener fallthrough when declared in emits (functional)', () => {
    const { component: Child } = define((_: any, { emit }: any) => {
      // should not be in props
      expect((_ as any).onClick).toBeUndefined()
      const n0 = template('<button></button>')() as any
      n0.$evtclick = () => {
        emit('click', 'custom')
      }
      return n0
    })
    Child.emits = ['click']

    const onClick = vi.fn()
    const App = defineVaporComponent({
      render() {
        return createComponent(Child, () => ({
          onClick: onClick,
        }))
      },
    })

    const { host } = define(App).render()
    const node = host.children[0] as HTMLElement
    node.click()
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(onClick).toHaveBeenCalledWith('custom')
  })

  it('should support fallthrough for single element + comments', () => {
    const click = vi.fn()

    const Hello = defineVaporComponent({
      render() {
        return createComponent(Child, () => ({
          class: 'foo',
          onClick: click,
        }))
      },
    })

    const Child = defineVaporComponent({
      render() {
        return [
          template('<!--hello-->')(),
          template('<button></button>')(),
          template('<!--world-->')(),
        ]
      },
    })

    const { host } = define(Hello).render()

    expect(host.innerHTML).toBe(
      `<!--hello--><button class="foo"></button><!--world-->`,
    )
    const button = host.children[0] as HTMLElement
    button.dispatchEvent(new CustomEvent('click'))
    expect(click).toHaveBeenCalled()
  })

  it('should support fallthrough for nested element + comments', async () => {
    const toggle = ref(false)
    const Child = defineVaporComponent({
      setup() {
        const n0 = template('<!-- comment A -->')() as any
        const n1 = createIf(
          () => (toggle.value ? 0 : 1),
          i => {
            if (i === 0) return template('<span>Foo</span>')()
            const n2 = template('<!-- comment B -->')() as any
            const n3 = template('<div>Bar</div>')() as any
            return [n2, n3]
          },
          VaporIfFlags.CHAIN,
        )
        return [n0, n1]
      },
    })

    const Root = defineVaporComponent({
      setup() {
        return createComponent(Child, () => ({ class: 'red' }))
      },
    })

    const { host } = define(Root).render()

    expect(host.innerHTML).toBe(
      `<!-- comment A --><!-- comment B --><div class="red">Bar</div>`,
    )

    toggle.value = true
    await nextTick()
    expect(host.innerHTML).toBe(
      `<!-- comment A --><span class="red">Foo</span><!--if-->`,
    )
  })

  it('should not fallthrough v-model listeners with corresponding declared prop', () => {
    let textFoo = ''
    let textBar = ''
    const click = vi.fn()

    const App = defineVaporComponent({
      render() {
        return createComponent(Child, () => ({
          modelValue: textFoo,
          'onUpdate:modelValue': (val: string) => {
            textFoo = val
          },
        }))
      },
    })

    const Child = defineVaporComponent({
      props: ['modelValue'],
      setup(_props, { emit }) {
        return createComponent(GrandChild, () => ({
          modelValue: textBar,
          'onUpdate:modelValue': (val: string) => {
            textBar = val
            emit('update:modelValue', 'from Child')
          },
        }))
      },
    })

    const GrandChild = defineVaporComponent({
      props: ['modelValue'],
      setup(_props, { emit }) {
        const n0 = template('<button></button>')() as any
        n0.$evtclick = () => {
          click()
          emit('update:modelValue', 'from GrandChild')
        }
        return n0
      },
    })

    const { host } = define(App).render()
    const node = host.children[0] as HTMLElement
    node.click()
    expect(click).toHaveBeenCalled()
    expect(textBar).toBe('from GrandChild')
    expect(textFoo).toBe('from Child')
  })

  it('should track this.$attrs access in slots', async () => {
    const GrandChild = defineVaporComponent({
      render() {
        return createSlot('default')
      },
    })
    const Child = defineVaporComponent({
      components: { GrandChild },
      render(_ctx, $props, $emit, $attrs, $slots) {
        const n0 = template('<div></div>')() as any
        setInsertionState(n0)
        createComponent(GrandChild, null, {
          default: () => {
            const n1 = template(' ')()
            renderEffect(() => setElementText(n1, $attrs.foo))
            return n1
          },
        })
        return n0
      },
    })

    const obj = ref(1)
    const App = defineVaporComponent({
      render() {
        return createComponent(Child, () => ({ foo: obj.value }))
      },
    })

    const { html } = define(App).render()
    expect(html()).toBe('<div foo="1">1</div>')

    obj.value = 2
    await nextTick()
    expect(html()).toBe('<div foo="2">2</div>')
  })

  it('should allow attrs to fallthrough on component with comment at root', async () => {
    const t0 = template('<!--comment-->')
    const t1 = template('<div>')
    const { component: Child } = define({
      props: ['foo'],
      setup(props: any) {
        const n0 = t0()
        const n1 = t1()
        renderEffect(() => setElementText(n1, props.foo))
        return [n0, n1]
      },
    })

    const foo = ref(1)
    const id = ref('a')
    const { host } = define({
      setup() {
        return createComponent(
          Child,
          () => ({
            foo: foo.value,
            id: id.value,
          }),
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    }).render()
    expect(host.innerHTML).toBe('<!--comment--><div id="a">1</div>')

    foo.value++
    await nextTick()
    expect(host.innerHTML).toBe('<!--comment--><div id="a">2</div>')

    id.value = 'b'
    await nextTick()
    expect(host.innerHTML).toBe('<!--comment--><div id="b">2</div>')
  })

  it('if block', async () => {
    const t0 = template('<div>foo</div>', 1)
    const t1 = template('<div>bar</div>', 1)
    const t2 = template('<div>baz</div>', 1)
    const { component: Child } = define({
      setup() {
        const n0 = createIf(
          () => (true ? 0 : 1),
          i => {
            if (i === 0) {
              const n2 = t0()
              return n2
            }
            return createIf(
              () => (false ? 0 : 1),
              j => {
                if (j === 0) {
                  const n4 = t1()
                  return n4
                }
                const n7 = t2()
                return n7
              },
              VaporIfFlags.CHAIN,
            )
          },
          VaporIfFlags.CHAIN,
        )
        return n0
      },
    })

    const id = ref('a')
    const { host } = define({
      setup() {
        return createComponent(
          Child,
          () => ({
            id: id.value,
          }),
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    }).render()
    expect(host.innerHTML).toBe('<div id="a">foo</div>')
  })

  it('should fallthrough attrs on v-else-if component root branch', async () => {
    const data = ref({
      loading: false,
      id: 'foo',
    })
    const Child = compile(
      `<script setup vapor>
        defineProps({
          loading: {
            type: Boolean,
            default: false
          }
        })
      </script>
      <template>
        <div v-if="loading" class="simple-button">
          loading === true
        </div>
        <div v-else-if="loading === false" class="simple-button">
          loading === false
        </div>
      </template>`,
      data,
    )
    const Parent = compile(
      `<script setup vapor>
        const data = _data
        const Child = _components.Child
      </script>
      <template>
        <Child :loading="data.loading" :id="data.id" class="custom-btn" />
      </template>`,
      data,
      { Child },
    )

    const { host } = define(Parent).render()

    const root = () => host.querySelector('.simple-button') as HTMLElement
    const assertRoot = (text: string) => {
      const el = root()
      expect(el.classList.contains('simple-button')).toBe(true)
      expect(el.classList.contains('custom-btn')).toBe(true)
      expect(el.id).toBe(data.value.id)
      expect(el.textContent!.trim()).toBe(text)
    }

    assertRoot('loading === false')

    data.value.id = 'bar'
    await nextTick()
    assertRoot('loading === false')

    data.value.loading = true
    await nextTick()
    assertRoot('loading === true')

    data.value.loading = false
    await nextTick()
    assertRoot('loading === false')
  })

  it('should not fallthrough attrs into nested slot branch', async () => {
    const show = ref(false)
    const Child = compile(
      `<script setup vapor>
        defineProps({
          show: Boolean
        })
      </script>
      <template>
        <div v-if="!show">fallback</div>
        <slot v-else-if="show" />
      </template>`,
      show,
    )
    const Parent = compile(
      `<script setup vapor>
        const show = _data
        const Child = _components.Child
      </script>
      <template>
        <Child :show="show" class="custom-btn">
          <span>slot</span>
        </Child>
      </template>`,
      show,
      { Child },
    )

    const { host } = define(Parent).render()

    expect((host.querySelector('div') as HTMLElement).className).toBe(
      'custom-btn',
    )

    show.value = true
    await nextTick()
    const span = host.querySelector('span') as HTMLElement
    expect(span.className).toBe('')
    expect(`Extraneous non-props attributes (class)`).toHaveBeenWarned()
  })

  it('should not fallthrough attrs into initially active nested slot branch', async () => {
    const show = ref(true)
    const Child = compile(
      `<script setup vapor>
        defineProps({
          show: Boolean
        })
      </script>
      <template>
        <div v-if="!show">fallback</div>
        <slot v-else-if="show" />
      </template>`,
      show,
    )
    const Parent = compile(
      `<script setup vapor>
        const show = _data
        const Child = _components.Child
      </script>
      <template>
        <Child :show="show" class="custom-btn">
          <span>slot</span>
        </Child>
      </template>`,
      show,
      { Child },
    )

    const { host } = define(Parent).render()
    const span = host.querySelector('span') as HTMLElement

    expect(span.className).toBe('')
    expect(`Extraneous non-props attributes (class)`).toHaveBeenWarned()
  })

  it('should not allow attrs to fallthrough on component with multiple roots', async () => {
    const t0 = template('<span>')
    const t1 = template('<div>')
    const { component: Child } = define({
      props: ['foo'],
      setup(props: any) {
        const n0 = t0()
        const n1 = t1()
        renderEffect(() => setElementText(n1, props.foo))
        return [n0, n1]
      },
    })

    const foo = ref(1)
    const id = ref('a')
    const { host } = define({
      setup() {
        return createComponent(
          Child,
          () => ({
            foo: foo.value,
            id: id.value,
          }),
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    }).render()
    expect(host.innerHTML).toBe('<span></span><div>1</div>')
    expect(`Extraneous non-props attributes (id)`).toHaveBeenWarned()
  })

  it('should not apply attrs to dynamic branch inside multi-root component', async () => {
    const ok = ref(false)

    const t0 = template('<div>one</div>', 1)
    const t1 = template('<span>two</span>')

    const { component: Child } = define({
      setup() {
        return [
          createIf(
            () => ok.value,
            () => t0(),
          ),
          t1(),
        ]
      },
    })

    const { host } = define(() =>
      createComponent(Child, () => ({ class: 'x' })),
    ).render()

    expect(`Extraneous non-props attributes (class)`).toHaveBeenWarned()

    ok.value = true
    await nextTick()

    expect((host.querySelector('div') as HTMLElement).className).toBe('')
  })

  it('should warn for initially active multi-root dynamic root branch', async () => {
    const ok = ref(true)

    const t0 = template('<div>one</div>')
    const t1 = template('<span>two</span>')
    const t2 = template('<p>three</p>', 1)

    const { component: Child } = define({
      setup() {
        return createIf(
          () => (ok.value ? 0 : 1),
          i => (i === 0 ? [t0(), t1()] : t2()),
          VaporIfFlags.CHAIN,
        )
      },
    })

    const { host } = define(() =>
      createComponent(Child, () => ({ class: 'x' })),
    ).render()

    expect((host.querySelector('div') as HTMLElement).className).toBe('')
    expect((host.querySelector('span') as HTMLElement).className).toBe('')
    expect(`Extraneous non-props attributes (class)`).toHaveBeenWarned()

    ok.value = false
    await nextTick()

    expect((host.querySelector('p') as HTMLElement).className).toBe('x')
  })

  it('should not allow attrs to fallthrough on component with single comment root', async () => {
    const t0 = template('<!--comment-->')
    const { component: Child } = define({
      setup() {
        const n0 = t0()
        return [n0]
      },
    })

    const id = ref('a')
    const { host } = define({
      setup() {
        return createComponent(
          Child,
          () => ({ id: id.value }),
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    }).render()
    expect(host.innerHTML).toBe('<!--comment-->')
    expect(`Extraneous non-props attributes (id)`).toHaveBeenWarned()
  })

  it('should not fallthrough if explicitly pass inheritAttrs: false', async () => {
    const t0 = template('<div>', 1)
    const { component: Child } = define({
      props: ['foo'],
      inheritAttrs: false,
      setup(props: any) {
        const n0 = t0() as Element
        renderEffect(() => setElementText(n0, props.foo))
        return n0
      },
    })

    const foo = ref(1)
    const id = ref('a')
    const { host } = define({
      setup() {
        return createComponent(
          Child,
          () => ({
            foo: foo.value,
            id: id.value,
          }),
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    }).render()
    expect(host.innerHTML).toBe('<div>1</div>')

    foo.value++
    await nextTick()
    expect(host.innerHTML).toBe('<div>2</div>')

    id.value = 'b'
    await nextTick()
    expect(host.innerHTML).toBe('<div>2</div>')
  })

  it('should pass through attrs in nested single root components', async () => {
    const t0 = template('<div>', 1)
    const { component: Grandson } = define({
      props: ['custom-attr'],
      setup(_: any, { attrs }: any) {
        const n0 = t0() as Element
        renderEffect(() => setElementText(n0, attrs.foo))
        return n0
      },
    })

    const { component: Child } = define({
      setup() {
        const n0 = createComponent(
          Grandson,
          () => ({
            'custom-attr': 'custom-attr',
          }),
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
        return n0
      },
    })

    const foo = ref(1)
    const id = ref('a')
    const { host } = define({
      setup() {
        return createComponent(
          Child,
          () => ({
            foo: foo.value,
            id: id.value,
          }),
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    }).render()
    expect(host.innerHTML).toBe('<div foo="1" id="a">1</div>')

    foo.value++
    await nextTick()
    expect(host.innerHTML).toBe('<div foo="2" id="a">2</div>')

    id.value = 'b'
    await nextTick()
    expect(host.innerHTML).toBe('<div foo="2" id="b">2</div>')
  })

  it('should merge classes', async () => {
    const rootClass = ref('root')
    const parentClass = ref('parent')
    const childClass = ref('child')

    const t0 = template('<div>', 1 /* root */)
    const Child = defineVaporComponent({
      setup() {
        const n = t0() as Element
        renderEffect(() => {
          // binding on template root generates a root class setter
          setClass(n, childClass.value)
        })
        return n
      },
    })

    const Parent = defineVaporComponent({
      setup() {
        return createComponent(
          Child,
          () => ({
            class: parentClass.value,
          }),
          null,
          VaporComponentFlags.SINGLE_ROOT, // pass single root flag
        )
      },
    })

    const { host } = define({
      setup() {
        return createComponent(Parent, () => ({
          class: rootClass.value,
        }))
      },
    }).render()

    const list = host.children[0].classList
    // assert classes without being order-sensitive
    function assertClasses(cls: string[]) {
      expect(list.length).toBe(cls.length)
      for (const c of cls) {
        expect(list.contains(c)).toBe(true)
      }
    }

    assertClasses(['root', 'parent', 'child'])

    rootClass.value = 'root1'
    await nextTick()
    assertClasses(['root1', 'parent', 'child'])

    parentClass.value = 'parent1'
    await nextTick()
    assertClasses(['root1', 'parent1', 'child'])

    childClass.value = 'child1'
    await nextTick()
    assertClasses(['root1', 'parent1', 'child1'])
  })

  it('should merge styles', async () => {
    const rootStyle: Ref<string | Record<string, string>> = ref('color:red')
    const parentStyle: Ref<string | null> = ref('font-size:12px')
    const childStyle = ref('font-weight:bold')

    const t0 = template('<div>', 1 /* root */)
    const Child = defineVaporComponent({
      setup() {
        const n = t0() as Element
        renderEffect(() => {
          // binding on template root generates a root class setter
          setStyle(n, childStyle.value)
        })
        return n
      },
    })

    const Parent = defineVaporComponent({
      setup() {
        return createComponent(
          Child,
          () => ({
            style: parentStyle.value,
          }),
          null,
          VaporComponentFlags.SINGLE_ROOT, // pass single root flag
        )
      },
    })

    const { host } = define({
      setup() {
        return createComponent(Parent, () => ({
          style: rootStyle.value,
        }))
      },
    }).render()

    const el = host.children[0] as HTMLElement

    function getCSS() {
      return el.style.cssText.replace(/\s+/g, '')
    }

    function assertStyles() {
      const css = getCSS()
      expect(css).toContain(stringifyStyle(rootStyle.value))
      if (parentStyle.value) {
        expect(css).toContain(stringifyStyle(parentStyle.value))
      }
      expect(css).toContain(stringifyStyle(childStyle.value))
    }

    assertStyles()

    rootStyle.value = { color: 'green' }
    await nextTick()
    assertStyles()
    expect(getCSS()).not.toContain('color:red')

    parentStyle.value = null
    await nextTick()
    assertStyles()
    expect(getCSS()).not.toContain('font-size:12px')

    childStyle.value = 'font-weight:500'
    await nextTick()
    assertStyles()
    expect(getCSS()).not.toContain('font-size:bold')
  })

  it('should fallthrough attrs to dynamic component', async () => {
    const Comp = defineVaporComponent({
      setup() {
        const n1 = createDynamicComponent(
          () => 'button',
          null,
          {
            default: () => {
              const n0 = createSlot('default', null)
              return n0
            },
          },
          VaporComponentFlags.SINGLE_ROOT,
        )
        return n1
      },
    })

    const { html } = define({
      setup() {
        return createComponent(
          Comp,
          () => ({
            class: 'foo',
          }),
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    }).render()

    expect(html()).toBe('<button class="foo"></button>')
  })

  it('parent value should take priority', async () => {
    const parentVal = ref('parent')
    const childVal = ref('child')

    const t0 = template('<div>', 1 /* root */)
    const Child = defineVaporComponent({
      setup() {
        const n = t0()
        renderEffect(() => {
          // prop bindings on template root generates extra `root: true` flag
          setProp(n, 'id', childVal.value)
          setProp(n, 'aria-x', childVal.value)
          setDynamicProps(n, [{ 'aria-y': childVal.value }])
        })
        return n
      },
    })

    const { host } = define({
      setup() {
        return createComponent(Child, () => ({
          id: parentVal.value,
          'aria-x': parentVal.value,
          'aria-y': parentVal.value,
        }))
      },
    }).render()

    const el = host.children[0]
    expect(el.id).toBe(parentVal.value)
    expect(el.getAttribute('aria-x')).toBe(parentVal.value)
    expect(el.getAttribute('aria-y')).toBe(parentVal.value)

    childVal.value = 'child1'
    await nextTick()
    expect(el.id).toBe(parentVal.value)
    expect(el.getAttribute('aria-x')).toBe(parentVal.value)
    expect(el.getAttribute('aria-y')).toBe(parentVal.value)

    parentVal.value = 'parent1'
    await nextTick()
    expect(el.id).toBe(parentVal.value)
    expect(el.getAttribute('aria-x')).toBe(parentVal.value)
    expect(el.getAttribute('aria-y')).toBe(parentVal.value)
  })

  it('empty string should not be passed to classList.add', async () => {
    const t0 = template('<div>', 1 /* root */)
    const Child = defineVaporComponent({
      setup() {
        const n = t0() as Element
        renderEffect(() => {
          setClass(n, {
            foo: false,
          })
        })
        return n
      },
    })

    const Parent = defineVaporComponent({
      setup() {
        return createComponent(
          Child,
          () => ({
            class: {
              bar: false,
            },
          }),
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    })

    const { host } = define({
      setup() {
        return createComponent(Parent)
      },
    }).render()

    const el = host.children[0]
    expect(el.classList.length).toBe(0)
  })

  it('passes v-text to components as a reactive textContent prop', async () => {
    const value = ref('<b>one</b>')
    const Child = compile(
      `<script setup vapor>
        const props = defineProps(['textContent'])
      </script>
      <template><div>prop:{{ props.textContent }}</div></template>`,
      ref(null),
    )
    const Parent = compile(
      `<template><components.Child v-text="data" /></template>`,
      value,
      { Child },
    )

    const { host } = define(Parent).render()
    expect(host.innerHTML).toBe('<div>prop:&lt;b&gt;one&lt;/b&gt;</div>')

    value.value = '<i>two</i>'
    await nextTick()
    expect(host.innerHTML).toBe('<div>prop:&lt;i&gt;two&lt;/i&gt;</div>')
  })

  it('passes v-html to components as a reactive innerHTML prop', async () => {
    const value = ref('<b>one</b>')
    const Child = compile(
      `<script setup vapor>
        const props = defineProps(['innerHTML'])
      </script>
      <template><div>prop:{{ props.innerHTML }}</div></template>`,
      ref(null),
    )
    const Parent = compile(
      `<template><components.Child v-html="data" /></template>`,
      value,
      { Child },
    )

    const { host } = define(Parent).render()
    expect(host.innerHTML).toBe('<div>prop:&lt;b&gt;one&lt;/b&gt;</div>')

    value.value = '<i>two</i>'
    await nextTick()
    expect(host.innerHTML).toBe('<div>prop:&lt;i&gt;two&lt;/i&gt;</div>')
  })

  it('warns when v-text cannot fall through to a text root', () => {
    const Child = compile(`<template>child</template>`, ref(null))
    const Parent = compile(
      `<template><components.Child v-text="data" /></template>`,
      ref('foo'),
      { Child },
    )

    const { host } = define(Parent).render()
    expect(host.textContent).toBe('child')
    expect(`Extraneous non-props attributes (textContent)`).toHaveBeenWarned()
  })

  it('warns when v-html cannot fall through to a text root', () => {
    const Child = compile(`<template>child</template>`, ref(null))
    const Parent = compile(
      `<template><components.Child v-html="data" /></template>`,
      ref('<b>foo</b>'),
      { Child },
    )

    const { host } = define(Parent).render()
    expect(host.textContent).toBe('child')
    expect(`Extraneous non-props attributes (innerHTML)`).toHaveBeenWarned()
  })

  it('does not warn for filtered functional fallthrough on a text root', () => {
    const { component: Child } = define(() => template('child')())
    const Parent = compile(
      `<template><components.Child v-text="data" /></template>`,
      ref('foo'),
      { Child },
    )

    const { host } = define(Parent).render()
    expect(host.textContent).toBe('child')
    expect(`Extraneous non-props attributes`).not.toHaveBeenWarned()
  })

  it('warns for unfiltered functional fallthrough on a text root when props are declared', () => {
    const { component: Child } = define(() => template('child')())
    Child.props = ['foo']
    const Parent = compile(
      `<template><components.Child v-text="data" /></template>`,
      ref('foo'),
      { Child },
    )

    const { host } = define(Parent).render()
    expect(host.textContent).toBe('child')
    // a functional component with declared props receives full fallthrough,
    // and a text root cannot accept it — align with vdom's warning
    expect(`Extraneous non-props attributes`).toHaveBeenWarned()
  })

  it('applies v-text fallthrough after switching dynamic components', async () => {
    const state = ref({ current: 'A', content: '<b>one</b>' })
    const A = compile(`<template><div>A</div></template>`, ref(null))
    const B = compile(`<template><div>B</div></template>`, ref(null))
    const Parent = compile(
      `<template>
        <component
          :is="components[data.current]"
          v-text="data.content"
        />
      </template>`,
      state,
      { A, B },
    )

    const { host } = define(Parent).render()
    expect(host.innerHTML).toBe('<div>&lt;b&gt;one&lt;/b&gt;</div>')

    state.value = { ...state.value, current: 'B' }
    await nextTick()
    expect(host.innerHTML).toBe(
      '<div>&lt;b&gt;one&lt;/b&gt;</div><!--dynamic-component-->',
    )

    state.value = { ...state.value, content: '<i>two</i>' }
    await nextTick()
    expect(host.innerHTML).toBe(
      '<div>&lt;i&gt;two&lt;/i&gt;</div><!--dynamic-component-->',
    )
  })

  it('applies v-html fallthrough after switching dynamic components', async () => {
    const state = ref({ current: 'A', content: '<b>one</b>' })
    const A = compile(`<template><div>A</div></template>`, ref(null))
    const B = compile(`<template><div>B</div></template>`, ref(null))
    const Parent = compile(
      `<template>
        <component
          :is="components[data.current]"
          v-html="data.content"
        />
      </template>`,
      state,
      { A, B },
    )

    const { host } = define(Parent).render()
    expect(host.innerHTML).toBe('<div><b>one</b></div>')

    state.value = { ...state.value, current: 'B' }
    await nextTick()
    expect(host.innerHTML).toBe('<div><b>one</b></div><!--dynamic-component-->')

    state.value = { ...state.value, content: '<i>two</i>' }
    await nextTick()
    expect(host.innerHTML).toBe('<div><i>two</i></div><!--dynamic-component-->')
  })

  it('does not accumulate fallthrough sources across dynamic component switches', async () => {
    const state = ref({ current: 'A' })
    // attrs bound onto a non-root element go through the full class merge
    // instead of the root's class layers, so a duplicated
    // source shows up in the DOM
    const compileInner = (text: string) =>
      compile(
        `<script setup vapor>
          import { useAttrs } from 'vue'
          defineOptions({ inheritAttrs: false })
          const attrs = useAttrs()
        </script>
        <template><div><span v-bind="attrs">${text}</span></div></template>`,
        ref(null),
      )
    const A = compileInner('A')
    const B = compileInner('B')
    const Child = compile(
      `<template>
        <component :is="components[data.current]" :foo="1" />
      </template>`,
      state,
      { A, B },
    )
    const Parent = compile(
      `<template><components.Child class="c" /></template>`,
      ref(null),
      { Child },
    )

    const { host } = define(Parent).render()
    expect(host.innerHTML).toBe('<div><span foo="1" class="c">A</span></div>')

    for (const current of ['B', 'A', 'B']) {
      state.value = { current }
      await nextTick()
    }
    expect(host.innerHTML).toBe(
      '<div><span foo="1" class="c">B</span></div><!--dynamic-component-->',
    )
  })

  // #15277
  it('should pass fallthrough attrs to declared props with inheritAttrs: false', () => {
    const Child = compile(
      `<script setup vapor>
        const { class: className } = defineProps({ class: String })
        defineOptions({ inheritAttrs: false })
      </script>
      <template>
        <div :class="className">class prop = {{ className ?? 'DROPPED' }}</div>
      </template>`,
      ref(null),
    )
    const Middle = compile(
      `<template><components.Child /></template>`,
      ref(null),
      { Child },
    )
    const App = compile(
      `<template><components.Middle class="forwarded-marker" /></template>`,
      ref(null),
      { Middle },
    )

    const { host } = define(App).render()
    expect(host.innerHTML).toBe(
      '<div class="forwarded-marker">class prop = forwarded-marker</div>',
    )
  })

  it('should not pass attrs through a component with inheritAttrs: false', () => {
    const Child = compile(
      `<script setup vapor>
        const { class: className } = defineProps({ class: String })
      </script>
      <template>
        <div :class="className">class prop = {{ className ?? 'DROPPED' }}</div>
      </template>`,
      ref(null),
    )
    const Middle = compile(
      `<script setup vapor>
        const Child = _components.Child
        defineOptions({ inheritAttrs: false })
      </script>
      <template><Child /></template>`,
      ref(null),
      { Child },
    )
    const App = compile(
      `<template><components.Middle class="forwarded-marker" /></template>`,
      ref(null),
      { Middle },
    )

    const { host } = define(App).render()
    expect(host.innerHTML).toBe('<div>class prop = DROPPED</div>')
  })

  it('should apply dynamic attrs that appear after mount', async () => {
    const t0 = template('<div>', 1)
    const { component: Child } = define({
      setup() {
        return t0()
      },
    })

    const attrs = ref<Record<string, any>>({})
    const { host } = define({
      setup() {
        return createComponent(
          Child,
          () => ({ ...attrs.value }),
          null,
          VaporComponentFlags.SINGLE_ROOT | VaporComponentFlags.DYNAMIC_PROPS,
        )
      },
    }).render()
    expect(host.innerHTML).toBe('<div></div>')

    attrs.value = { id: 'late' }
    await nextTick()
    expect(host.innerHTML).toBe('<div id="late"></div>')

    attrs.value = {}
    await nextTick()
    expect(host.innerHTML).toBe('<div></div>')
  })

  it('should clean up functional fallthrough when allowed keys are removed', async () => {
    const attrs = ref<Record<string, any>>({ class: 'foo' })
    const Fn = () => template('<div>', 1)()
    const { host } = define({
      setup() {
        return createComponent(
          Fn as any,
          () => ({ ...attrs.value }),
          null,
          VaporComponentFlags.SINGLE_ROOT | VaporComponentFlags.DYNAMIC_PROPS,
        )
      },
    }).render()
    const node = host.children[0] as HTMLElement
    expect(node.className).toBe('foo')

    // class removed; id is not a functional fallthrough key, so the
    // resolved fallthrough set becomes empty and must still diff away
    // the previously applied class
    attrs.value = { id: 'x' }
    await nextTick()
    expect(node.className).toBe('')
    expect(node.getAttribute('id')).toBe(null)
  })

  it('should filter functional fallthrough forwarded to a component root', () => {
    const t0 = template('<div>', 1)
    const { component: Inner } = define({
      setup() {
        return t0()
      },
    })
    const Fn = () =>
      createComponent(Inner, null, null, VaporComponentFlags.SINGLE_ROOT)
    const { host } = define({
      setup() {
        return createComponent(
          Fn as any,
          () => ({ id: 'x', class: 'c' }),
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    }).render()
    const node = host.children[0] as HTMLElement
    expect(node.getAttribute('class')).toBe('c')
    expect(node.getAttribute('id')).toBe(null)
  })

  it('should not fallthrough v-model listeners with a declared prop', () => {
    const declared = vi.fn()
    const undeclared = vi.fn()
    const t0 = template('<div>', 1)
    const { component: Child } = define({
      props: ['foo'],
      setup() {
        return t0()
      },
    })
    const { host } = define({
      setup() {
        return createComponent(
          Child,
          () => ({
            'onUpdate:foo': declared,
            'onUpdate:bar': undeclared,
            id: 'x',
          }),
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    }).render()
    const node = host.children[0] as HTMLElement
    expect(node.getAttribute('id')).toBe('x')
    node.dispatchEvent(new CustomEvent('update:foo'))
    expect(declared).not.toHaveBeenCalled()
    node.dispatchEvent(new CustomEvent('update:bar'))
    expect(undeclared).toHaveBeenCalled()
  })

  it('should not forward declared v-model listeners into a component root', () => {
    const handler = vi.fn()
    const t0 = template('<div>', 1)
    const { component: Child } = define({
      setup() {
        return t0()
      },
    })
    const { component: Middle } = define({
      props: ['foo'],
      setup() {
        return createComponent(
          Child,
          null,
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    })
    const { host } = define({
      setup() {
        return createComponent(
          Middle,
          () => ({
            'onUpdate:foo': handler,
            id: 'x',
          }),
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    }).render()
    const node = host.children[0] as HTMLElement
    expect(node.getAttribute('id')).toBe('x')
    node.dispatchEvent(new CustomEvent('update:foo'))
    expect(handler).not.toHaveBeenCalled()
  })

  it('should stop updating fallthrough attrs on a root detached by branch switch', async () => {
    const show = ref(true)
    const id = ref('a')
    const t0 = template('<div>foo</div>', 1)
    const { component: Child } = define({
      setup() {
        return createIf(
          () => show.value,
          () => t0(),
        )
      },
    })
    const { host } = define({
      setup() {
        return createComponent(
          Child,
          () => ({ id: id.value }),
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    }).render()

    const initialRoot = host.querySelector('div')!
    expect(initialRoot.getAttribute('id')).toBe('a')

    show.value = false
    await nextTick()
    expect(initialRoot.isConnected).toBe(false)

    id.value = 'b'
    await nextTick()
    // the branch scope owns the effect, so the detached root is not updated
    expect(initialRoot.getAttribute('id')).toBe('a')

    show.value = true
    await nextTick()
    expect(host.innerHTML).toBe('<div id="b">foo</div><!--if-->')
  })

  it('should stop updating fallthrough attrs on a detached nested branch root', async () => {
    const outer = ref(true)
    const inner = ref(true)
    const id = ref('a')
    const t0 = template('<div>outer</div>', 1)
    const t1 = template('<p>inner</p>', 1)
    const t2 = template('<span>inner-else</span>', 1)
    const { component: Child } = define({
      setup() {
        return createIf(
          () => (outer.value ? 0 : 1),
          i =>
            i === 0
              ? t0()
              : createIf(
                  () => (inner.value ? 0 : 1),
                  j => (j === 0 ? t1() : t2()),
                  VaporIfFlags.CHAIN,
                ),
          VaporIfFlags.CHAIN,
        )
      },
    })
    const { host } = define({
      setup() {
        return createComponent(
          Child,
          () => ({ id: id.value }),
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    }).render()

    outer.value = false
    await nextTick()
    const innerEl = host.querySelector('p')!
    expect(innerEl.getAttribute('id')).toBe('a')

    // switching only the inner branch stops the inner branch scope, which
    // owns the effect for the inner root
    inner.value = false
    await nextTick()
    expect(innerEl.isConnected).toBe(false)

    id.value = 'b'
    await nextTick()
    expect(innerEl.getAttribute('id')).toBe('a')
    expect(host.querySelector('span')!.getAttribute('id')).toBe('b')
  })

  it('should scope fallthrough for no-scope nested branch roots', async () => {
    const outer = ref(true)
    const inner = ref(true)
    const id = ref('a')
    const t0 = template('<div>outer</div>', 1)
    const t1 = template('<p>inner</p>', 1)
    const t2 = template('<span>inner-else</span>', 1)
    const { component: Child } = define({
      setup() {
        return createIf(
          () => (outer.value ? 0 : 1),
          i =>
            i === 0
              ? t0()
              : createIf(
                  () => (inner.value ? 0 : 1),
                  j => (j === 0 ? t1() : t2()),
                  VaporIfFlags.CHAIN,
                  3,
                ),
          VaporIfFlags.CHAIN,
        )
      },
    })
    const { host } = define({
      setup() {
        return createComponent(
          Child,
          () => ({ id: id.value }),
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    }).render()

    outer.value = false
    await nextTick()
    const innerEl = host.querySelector('p')!
    expect(innerEl.getAttribute('id')).toBe('a')

    // the no-scope inner branch received a retrofitted scope owning the
    // effect; switching it stops that scope
    inner.value = false
    await nextTick()
    expect(innerEl.isConnected).toBe(false)
    id.value = 'b'
    await nextTick()
    expect(innerEl.getAttribute('id')).toBe('a')
    const spanEl = host.querySelector('span')!
    expect(spanEl.getAttribute('id')).toBe('b')

    // switching the outer branch tears the nested chain down with it
    outer.value = true
    await nextTick()
    expect(spanEl.isConnected).toBe(false)
    id.value = 'c'
    await nextTick()
    expect(spanEl.getAttribute('id')).toBe('b')
    expect(host.querySelector('div')!.getAttribute('id')).toBe('c')
  })

  it('should reapply fallthrough attrs across keyed root re-renders', async () => {
    const key = ref(0)
    const id = ref('a')
    const t0 = template('<div>keyed</div>', 1)
    const { component: Child } = define({
      setup() {
        return createKeyedFragment(
          () => key.value,
          () => t0(),
        )
      },
    })
    const { host } = define({
      setup() {
        return createComponent(
          Child,
          () => ({ id: id.value }),
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    }).render()
    const first = host.querySelector('div')!
    expect(first.getAttribute('id')).toBe('a')

    key.value++
    await nextTick()
    const second = host.querySelector('div')!
    expect(second).not.toBe(first)
    expect(second.getAttribute('id')).toBe('a')

    id.value = 'b'
    await nextTick()
    expect(second.getAttribute('id')).toBe('b')
    // the replaced root's effect died with its branch scope
    expect(first.getAttribute('id')).toBe('a')
  })

  it('should allow all attrs on a bare functional component with declared props', async () => {
    const Fn = ((props: any) => {
      const n0 = template('<div>', 1)() as Element
      renderEffect(() => setElementText(n0, props.foo))
      return n0
    }) as any
    Fn.props = ['foo']

    const id = ref('a')
    const { host } = define({
      setup() {
        return createComponent(
          Fn,
          () => ({ foo: 1, id: id.value }),
          null,
          VaporComponentFlags.SINGLE_ROOT,
        )
      },
    }).render()

    const node = host.children[0] as HTMLElement
    // vdom: a functional component that declares props receives full
    // fallthrough, not just the class/style/listener whitelist
    expect(node.getAttribute('id')).toBe('a')
    expect(node.getAttribute('foo')).toBe(null) // declared prop
    expect(node.textContent).toBe('1')

    id.value = 'b'
    await nextTick()
    expect(node.getAttribute('id')).toBe('b')
  })

  it('should freeze fallthrough on KeepAlive-cached components and catch up on reactivation', async () => {
    const current = ref('one')
    const id = ref('a')
    const One = defineVaporComponent({
      name: 'One',
      setup() {
        return template('<div>one</div>', 1)()
      },
    })
    const Two = defineVaporComponent({
      name: 'Two',
      setup() {
        return template('<span>two</span>', 1)()
      },
    })
    const views: Record<string, any> = { one: One, two: Two }
    const { host } = define({
      setup() {
        return createComponent(VaporKeepAlive as any, null, {
          default: () =>
            createDynamicComponent(
              () => views[current.value],
              () => ({
                id: id.value,
              }),
            ),
        })
      },
    }).render()

    const oneEl = host.querySelector('div')!
    expect(oneEl.getAttribute('id')).toBe('a')

    current.value = 'two'
    await nextTick()
    expect(oneEl.isConnected).toBe(false)

    id.value = 'b'
    await nextTick()
    // cached: committed inputs are frozen, the cached root must not update
    expect(oneEl.getAttribute('id')).toBe('a')
    expect(host.querySelector('span')!.getAttribute('id')).toBe('b')

    current.value = 'one'
    await nextTick()
    // reactivated: committed inputs resume and the effect catches up
    expect(oneEl.isConnected).toBe(true)
    expect(oneEl.getAttribute('id')).toBe('b')
  })

  it('should not inherit attrs into a dynamic branch inside slot content', async () => {
    const show = ref(true)
    const Child = compile(`<template><slot /></template>`, ref(null))
    const Middle = compile(
      `<script setup vapor>
        const Child = _components.Child
        const show = _data
      </script>
      <template>
        <Child>
          <div v-if="show">if</div>
          <span v-else>else</span>
        </Child>
      </template>`,
      show,
      { Child },
    )
    const App = compile(
      `<template><components.Middle class="parent" /></template>`,
      ref(null),
      { Middle },
    )

    const { host } = define(App).render()
    // a slot outlet root cannot receive fallthrough attrs
    expect(host.querySelector('div')!.className).toBe('')
    expect(`Extraneous non-props attributes (class)`).toHaveBeenWarnedTimes(1)

    // the slot boundary still holds after the inner branch switches
    show.value = false
    await nextTick()
    expect(host.querySelector('span')!.className).toBe('')
  })

  it('should preserve style merging order from static and v-bind props', () => {
    const Child = defineVaporComponent({
      setup() {
        return template('<div></div>')()
      },
    })
    const Parent = compile(
      '<template><components.Child style="color:red" v-bind="data.attrs" /></template>',
      { attrs: { style: { color: 'blue' } } } as any,
      { Child },
    )

    const { html } = define(Parent).render()
    expect(html()).toBe('<div style="color: blue;"></div>')
  })

  // #15442
  it.each([true, false])(
    'should merge static component listeners with v-on object bindings (static first: %s)',
    async staticFirst => {
      const calls: string[] = []
      const onStatic = () => calls.push('static')
      const onObject = () => calls.push('object')
      const onExtra = () => calls.push('extra')
      const data = ref<{
        onStatic: () => void
        listeners: Record<string, Function | Function[] | null | undefined>
      }>({ onStatic, listeners: { click: onObject } })
      const Child = compile(
        '<template><button>click</button></template>',
        ref(null),
      )
      const bindings = staticFirst
        ? '@click="data.onStatic" v-on="data.listeners"'
        : 'v-on="data.listeners" @click="data.onStatic"'
      const Parent = compile(
        `<template><components.Child ${bindings} /></template>`,
        data,
        { Child },
      )

      const { host } = define(Parent).render()
      const button = host.querySelector('button')!
      button.click()
      expect(calls).toEqual(
        staticFirst ? ['static', 'object'] : ['object', 'static'],
      )

      calls.length = 0
      data.value.listeners.click = [onObject, onExtra]
      await nextTick()
      button.click()
      expect(calls).toEqual(
        staticFirst
          ? ['static', 'object', 'extra']
          : ['object', 'extra', 'static'],
      )

      for (const listeners of [{ click: onStatic }, { click: null }, {}]) {
        calls.length = 0
        data.value.listeners = listeners
        await nextTick()
        button.click()
        expect(calls).toEqual(['static'])
      }
    },
  )

  it('should not fallthrough reserved props from v-bind object', () => {
    const data = ref({
      attrs: { key: 'a', ref_for: true, ref_key: 'r', id: 'foo' },
      attrKeys: [] as string[],
    })
    const Child = compile(
      `<script setup vapor>
        import { useAttrs } from 'vue'
        _data.value.attrKeys = Object.keys(useAttrs())
      </script>
      <template><div /></template>`,
      data,
    )
    const Parent = compile(
      `<template><components.Child v-bind="data.attrs" /></template>`,
      data,
      { Child },
    )

    const { host } = define(Parent).render()
    expect(host.innerHTML).toBe('<div id="foo"></div>')
    expect(data.value.attrKeys).toEqual(['id'])
  })

  it('should not fallthrough nullish dynamic argument', () => {
    const data = ref({ name: null as string | null, onFoo: () => {} })
    const Child = compile('<template><div>child</div></template>', data)
    const Parent = compile(
      `<template><components.Child @[data.name]="data.onFoo" /></template>`,
      data,
      { Child },
    )

    const { host } = define(Parent).render()
    expect(host.innerHTML).toBe('<div>child</div>')
  })

  test('should not pass fallthrough attrs to the fallback of a slot outlet root', async () => {
    const cls: Record<string, string> = {}
    const { vdom, vapor } = await renderParity(
      {
        A: `<template><div id="a">A</div></template>`,
        Child: `<template><slot><components.A /></slot></template>`,
        App: `<template><components.Child class="outer" /></template>`,
      },
      () => ref(null),
      (_data, root, mode) => {
        cls[mode] = root.querySelector('#a')!.className
      },
    )
    expect(cls.vdom).toBe('')
    expect(cls.vapor).toBe(cls.vdom)
    expect(vapor.text).toBe(vdom.text)
    expect('Extraneous non-props attributes (class)').toHaveBeenWarned()
  })

  test('should drop a dynamic attr whose name is nullish', async () => {
    const initial: Record<string, string> = {}
    const zero: Record<string, string> = {}
    const { vdom, vapor } = await renderParity(
      {
        Child: `<template><p>{{ Object.keys($attrs).join() }}</p></template>`,
        App: `<template><div :[data.name]="data.v">x</div><components.Child :[data.name]="data.v" /></template>`,
      },
      () => ref<any>({ name: null, v: 'v' }),
      async (data, root, mode) => {
        initial[mode] = root.innerHTML
        data.value.name = 'foo'
        await nextTick()
        data.value.name = 0
        await nextTick()
        zero[mode] = root.innerHTML
        data.value.name = undefined
      },
    )
    expect(initial.vdom).toBe('<div>x</div><p></p>')
    expect(initial.vapor).toBe(initial.vdom)
    expect(zero.vdom).toBe('<div>x</div><p></p>')
    expect(zero.vapor).toBe(zero.vdom)
    expect(vdom.after).toBe('<div>x</div><p></p>')
    expect(vapor.after).toBe(vdom.after)
  })

  // #15625: a root's own class / style and the fallthrough one are two
  // layers; each step compares what the root shows with vdom
  async function layerParity(
    read: (el: Element) => string,
    srcs: Record<string, string>,
    makeData: () => Ref<any>,
    steps: ((data: Ref<any>) => void)[],
  ): Promise<string[]> {
    const seen: Record<string, string[]> = { vdom: [], vapor: [] }
    await renderParity(srcs, makeData, async (data, root, mode) => {
      seen[mode].push(read(root.firstElementChild!))
      for (const step of steps) {
        step(data)
        await nextTick()
        seen[mode].push(read(root.firstElementChild!))
      }
    })
    expect(seen.vapor).toEqual(seen.vdom)
    return seen.vdom
  }
  const classParity = layerParity.bind(null, el =>
    Array.from(el.classList).sort().join(' '),
  )
  const styleParity = layerParity.bind(null, el =>
    (el.getAttribute('style') || '')
      .split(';')
      .map(s => s.trim())
      .filter(Boolean)
      .sort()
      .join('; '),
  )

  test('keeps the template class when an overlapping fallthrough class changes', async () => {
    const seen = await classParity(
      {
        Child: `<template><div class="shared">x</div></template>`,
        App: `<template><components.Child :class="data.cls" /></template>`,
      },
      () => ref({ cls: 'shared extra' }),
      [
        data => (data.value.cls = ''),
        data => (data.value.cls = 'other'),
        data => (data.value.cls = null),
      ],
    )
    expect(seen).toEqual(['extra shared', 'shared', 'other shared', 'shared'])
  })

  test('keeps a class held by both the root binding and the fallthrough until both drop it', async () => {
    const seen = await classParity(
      {
        Child: `<template><div :class="data.child">x</div></template>`,
        App: `<template><components.Child :class="data.parent" /></template>`,
      },
      () => ref({ child: 'shared', parent: 'shared' }),
      [
        data => (data.value.child = ''),
        data => (data.value.parent = ''),
        data => (data.value.child = 'shared'),
      ],
    )
    expect(seen).toEqual(['shared', 'shared', '', 'shared'])
  })

  test('keeps the fallthrough class when the root binding moves away from it', async () => {
    const seen = await classParity(
      {
        Child: `<template><div :class="data.child">x</div></template>`,
        App: `<template><components.Child :class="data.parent" /></template>`,
      },
      () => ref({ child: 'a', parent: 'a' }),
      [data => (data.value.child = 'b'), data => (data.value.parent = 'c')],
    )
    expect(seen).toEqual(['a', 'a b', 'b c'])
  })

  test('keeps a static class folded into the root binding across fallthrough changes', async () => {
    const seen = await classParity(
      {
        Child: `<template><div class="shared" :class="data.child">x</div></template>`,
        App: `<template><components.Child :class="data.parent" /></template>`,
      },
      () => ref({ child: 'own', parent: 'shared own extra' }),
      [data => (data.value.parent = ''), data => (data.value.child = '')],
    )
    expect(seen).toEqual(['extra own shared', 'own shared', 'shared'])
  })

  test('keeps a root v-bind class across fallthrough changes', async () => {
    const seen = await classParity(
      {
        Child: `<template><div class="s" v-bind="data.obj">x</div></template>`,
        App: `<template><components.Child :class="data.parent" /></template>`,
      },
      () => ref({ obj: { class: 'o' }, parent: 's o p' }),
      [
        data => (data.value.parent = ''),
        data => (data.value.obj = { class: '' }),
      ],
    )
    expect(seen).toEqual(['o p s', 'o s', 's'])
  })

  test('keeps a setClassName root class across fallthrough changes', async () => {
    const seen = await classParity(
      {
        Child: `<template><div class="a" :class="{ b: data.ok }">x</div></template>`,
        App: `<template><components.Child :class="data.parent" /></template>`,
      },
      () => ref({ ok: true, parent: 'a b' }),
      [
        data => (data.value.parent = ''),
        data => (data.value.ok = false),
        data => (data.value.parent = 'b'),
      ],
    )
    expect(seen).toEqual(['a b', 'a b', 'a', 'a b'])
  })

  test('keeps the template class when fallthrough class sources are removed one by one', async () => {
    const seen = await classParity(
      {
        Child: `<template><div class="c">x</div></template>`,
        App: `<template><components.Child :class="data.x" v-bind="data.attrs" /></template>`,
      },
      () => ref({ x: 'x c', attrs: { class: 'y c' } }),
      [
        data => (data.value.x = ''),
        data => (data.value.attrs = {}),
        data => (data.value.x = 'x'),
      ],
    )
    expect(seen).toEqual(['c x y', 'c y', 'c', 'c x'])
  })

  test('keeps a dynamic element root class across fallthrough changes', async () => {
    const seen = await classParity(
      {
        Child: `<template><component :is="'div'" v-bind="data.obj" class="c">x</component></template>`,
        App: `<template><components.Child :class="data.parent" /></template>`,
      },
      () => ref({ obj: { class: 'o' }, parent: 'c o p' }),
      [data => (data.value.parent = ''), data => (data.value.obj = {})],
    )
    expect(seen).toEqual(['c o p', 'c o', 'c'])
  })

  test('keeps the template class through a nested fallthrough chain', async () => {
    const seen = await classParity(
      {
        Child: `<template><div class="c">x</div></template>`,
        Parent: `<template><components.Child :class="data.p" /></template>`,
        App: `<template><components.Parent :class="data.gp" /></template>`,
      },
      () => ref({ gp: 'g c', p: 'p c' }),
      [
        data => (data.value.gp = ''),
        data => (data.value.p = ''),
        data => (data.value.gp = 'g'),
      ],
    )
    expect(seen).toEqual(['c g p', 'c p', 'c', 'c g'])
  })

  test('keeps the template class when the fallthrough class arrives after mount', async () => {
    const seen = await classParity(
      {
        Child: `<template><div class="s">x</div></template>`,
        App: `<template><components.Child v-bind="data.attrs" /></template>`,
      },
      () => ref({ attrs: {} }),
      [
        data => (data.value.attrs = { class: 's a' }),
        data => (data.value.attrs = {}),
      ],
    )
    expect(seen).toEqual(['s', 'a s', 's'])
  })

  // coverage guard: the DOM does not split a class token on a non-ASCII space
  test('does not split a template class token on a non-breaking space', async () => {
    const seen = await classParity(
      {
        Child: `<template><div class="a&#160;b">x</div></template>`,
        App: `<template><components.Child :class="data.parent" /></template>`,
      },
      () => ref({ parent: 'a' }),
      [data => (data.value.parent = '')],
    )
    expect(seen).toEqual(['a a b', 'a b'])
  })

  test('restores the template style when an overlapping fallthrough style changes', async () => {
    const seen = await styleParity(
      {
        Child: `<template><div style="color: red; font-weight: bold">x</div></template>`,
        App: `<template><components.Child :style="data.sty" /></template>`,
      },
      () => ref({ sty: 'color: blue; background-color: lightblue' }),
      [
        data => (data.value.sty = ''),
        data => (data.value.sty = { color: 'green' }),
        data => (data.value.sty = null),
      ],
    )
    expect(seen).toEqual([
      'background-color: lightblue; color: blue; font-weight: bold',
      'color: red; font-weight: bold',
      'color: green; font-weight: bold',
      'color: red; font-weight: bold',
    ])
  })

  test('lets the fallthrough style win while the root binding changes, then restores the binding', async () => {
    const seen = await styleParity(
      {
        Child: `<template><div :style="data.child">x</div></template>`,
        App: `<template><components.Child :style="data.parent" /></template>`,
      },
      () => ref({ child: 'color: red', parent: 'color: blue' }),
      [
        data => (data.value.child = 'color: green'),
        data => (data.value.parent = ''),
        data => (data.value.child = 'color: red'),
      ],
    )
    expect(seen).toEqual([
      'color: blue',
      'color: blue',
      'color: green',
      'color: red',
    ])
  })

  test('restores a static style folded into the root binding when the fallthrough drops that property', async () => {
    const seen = await styleParity(
      {
        Child: `<template><div style="color: red" :style="data.child">x</div></template>`,
        App: `<template><components.Child :style="data.parent" /></template>`,
      },
      () =>
        ref({
          child: { fontWeight: 'bold' },
          parent: { color: 'blue', margin: '1px' },
        }),
      [
        data => (data.value.parent = { margin: '2px' }),
        data => (data.value.parent = {}),
      ],
    )
    expect(seen).toEqual([
      'color: blue; font-weight: bold; margin: 1px',
      'color: red; font-weight: bold; margin: 2px',
      'color: red; font-weight: bold',
    ])
  })

  test('merges the root binding and the fallthrough style when both change in one tick', async () => {
    const seen = await styleParity(
      {
        Child: `<template><div :style="data.child">x</div></template>`,
        App: `<template><components.Child :style="data.parent" /></template>`,
      },
      () => ref({ child: 'color: red', parent: 'color: blue' }),
      [
        data => {
          data.value.child = 'color: green'
          data.value.parent = ''
        },
        data => {
          data.value.child = 'color: red'
          data.value.parent = 'color: blue'
        },
      ],
    )
    expect(seen).toEqual(['color: blue', 'color: green', 'color: blue'])
  })

  test('restores the template style of a root inside a branch', async () => {
    const seen = await styleParity(
      {
        Child: `<template><div v-if="data.ok" style="color: red">x</div><span v-else style="color: red">y</span></template>`,
        App: `<template><components.Child :style="data.parent" /></template>`,
      },
      () => ref({ ok: true, parent: 'color: blue' }),
      [
        data => (data.value.parent = ''),
        data => (data.value.ok = false),
        data => (data.value.parent = 'color: blue'),
        data => (data.value.parent = ''),
      ],
    )
    expect(seen).toEqual([
      'color: blue',
      'color: red',
      'color: red',
      'color: blue',
      'color: red',
    ])
  })

  test('restores a root v-bind style when the fallthrough spread drops it', async () => {
    const seen = await styleParity(
      {
        Child: `<template><div v-bind="data.obj">x</div></template>`,
        App: `<template><components.Child v-bind="data.attrs" /></template>`,
      },
      () =>
        ref({
          obj: { style: { color: 'red' } },
          attrs: { style: { color: 'blue' }, id: 'a' },
        }),
      [
        data => (data.value.attrs = { id: 'a' }),
        data => (data.value.attrs = { style: { color: 'blue' } }),
        data => (data.value.attrs = {}),
      ],
    )
    expect(seen).toEqual([
      'color: blue',
      'color: red',
      'color: blue',
      'color: red',
    ])
  })

  test('merges a mixed root binding and a fallthrough spread through their changes', async () => {
    const seen = await styleParity(
      {
        Child: `<template><div :class="data.a" v-bind="data.obj" :style="data.s">x</div></template>`,
        App: `<template><components.Child v-bind="data.attrs" /></template>`,
      },
      () =>
        ref({
          a: 'a',
          obj: { class: 'o', style: { color: 'red', margin: '1px' } },
          s: { padding: '1px' },
          attrs: { class: 'a o', style: { color: 'blue' } },
        }),
      [
        data => (data.value.attrs = {}),
        data => (data.value.attrs = { class: 'a', style: { margin: '3px' } }),
        data => (data.value.obj = {}),
        data => (data.value.attrs = {}),
      ],
    )
    expect(seen).toEqual([
      'color: blue; margin: 1px; padding: 1px',
      'color: red; margin: 1px; padding: 1px',
      'color: red; margin: 3px; padding: 1px',
      'margin: 3px; padding: 1px',
      'padding: 1px',
    ])
  })

  test('keeps the root css vars when the fallthrough style arrives late, changes and goes', async () => {
    const seen = await styleParity(
      {
        Child: `<script setup>const data = _data</script>
          <template><div>x</div></template>
          <style>div { color: v-bind('data.color') }</style>`,
        App: `<template><components.Child v-bind="data.attrs" /></template>`,
      },
      () => ref({ attrs: {}, color: 'red' }),
      [
        data => (data.value.attrs = { style: 'color: blue' }),
        data => (data.value.color = 'purple'),
        data => (data.value.attrs = { style: 'color: green' }),
        data => (data.value.attrs = {}),
      ],
    )
    expect(seen).toEqual([
      '--v51566ce1: red',
      '--v51566ce1: red; color: blue',
      '--v51566ce1: purple; color: blue',
      '--v51566ce1: purple; color: green',
      '--v51566ce1: purple',
    ])
  })

  test('keeps the root css vars when the root binding is removed after the fallthrough style', async () => {
    const seen = await styleParity(
      {
        Child: `<script setup>const data = _data</script>
          <template><div :style="data.own">x</div></template>
          <style>div { color: v-bind('data.color') }</style>`,
        App: `<template><components.Child v-bind="data.attrs" /></template>`,
      },
      () =>
        ref({
          own: { width: '1px' },
          attrs: { style: { color: 'blue' } },
          color: 'red',
        }),
      [
        data => (data.value.color = 'purple'),
        data => (data.value.attrs = {}),
        data => (data.value.own = null),
      ],
    )
    expect(seen).toEqual([
      '--v51566ce1: red; color: blue; width: 1px',
      '--v51566ce1: purple; color: blue; width: 1px',
      '--v51566ce1: purple; width: 1px',
      '--v51566ce1: purple',
    ])
  })

  // coverage guard: v-show keeps owning display across the merge
  test('keeps v-show in charge of display across fallthrough style changes', async () => {
    const seen = await styleParity(
      {
        Child: `<template><div v-show="data.show" style="color: red">x</div></template>`,
        App: `<template><components.Child :style="data.parent" /></template>`,
      },
      () => ref({ show: true, parent: 'display: flex' }),
      [
        data => (data.value.show = false),
        data => (data.value.parent = ''),
        data => (data.value.show = true),
      ],
    )
    expect(seen).toEqual([
      'color: red; display: flex',
      'color: red; display: none',
      'color: red; display: none',
      'color: red',
    ])
  })

  // #15635: a root's own listeners and the fallthrough ones are two layers
  // too; vdom composes them into one handler list, own first, instead of
  // letting either replace the other
  const calls: string[] = []
  const on = (label: string) => () => calls.push(label)
  const clickParity = layerParity.bind(null, (el: Element) => {
    calls.length = 0
    ;(el as HTMLElement).click()
    return calls.join(' ')
  })

  test('dynamic component root listener runs before the fallthrough one', async () => {
    const seen = await clickParity(
      {
        Child: `<template><component :is="'button'" @click="data.root">x</component></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () => ref({ root: on('root'), parent: on('parent') }),
      [
        data => (data.value.root = on('root2')),
        data => (data.value.parent = on('parent2')),
      ],
    )
    expect(seen).toEqual(['root parent', 'root2 parent', 'root2 parent2'])
  })

  test('v-bind root listener runs before the fallthrough one', async () => {
    const seen = await clickParity(
      {
        Child: `<template><button v-bind="{ onClick: data.root }">x</button></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () => ref({ root: on('root'), parent: on('parent') }),
      [
        data => (data.value.root = on('root2')),
        data => (data.value.parent = on('parent2')),
      ],
    )
    expect(seen).toEqual(['root parent', 'root2 parent', 'root2 parent2'])
  })

  test('$attrs bound back on the root registers each handler once', async () => {
    const seen = await clickParity(
      {
        Child: `<template><button v-bind="$attrs">x</button></template>`,
        App: `<template><components.Child @click="data.a" v-on="{ click: data.b }" /></template>`,
      },
      () => ref({ a: on('a'), b: on('b') }),
      [data => (data.value.a = on('a2'))],
    )
    expect(seen).toEqual(['a b', 'a2 b'])
  })

  test('root list holding the fallthrough handler keeps its own', async () => {
    const parent = on('parent')
    const seen = await clickParity(
      {
        Child: `<template><button v-bind="{ onClick: [data.root, data.parent] }">x</button></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () => ref({ root: on('root'), parent }),
      [],
    )
    expect(seen).toEqual(['root parent'])
  })

  test('root list stays unchanged when a fallthrough handler joins it', async () => {
    const seen = await clickParity(
      {
        Child: `<template><button v-bind="{ onClick: data.root }">x</button></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () => ref({ root: [on('root')], parent: on('parent') }),
      [data => (data.value.parent = on('parent2'))],
    )
    expect(seen).toEqual(['root parent', 'root parent2'])
  })

  test('fallthrough listener bound after mount', async () => {
    const seen = await clickParity(
      {
        Child: `<template><button v-bind="{ onClick: data.root }">x</button></template>`,
        App: `<template><components.Child v-bind="data.parentProps" /></template>`,
      },
      () => ref({ root: on('root'), parentProps: {} as any }),
      [
        data => (data.value.parentProps = { onClick: on('parent') }),
        data => (data.value.parentProps = { onClick: on('parent2') }),
        data => (data.value.parentProps = {}),
      ],
    )
    expect(seen).toEqual(['root', 'root parent', 'root parent2', 'root'])
  })

  test('root drops its own listener and binds it again', async () => {
    const seen = await clickParity(
      {
        Child: `<template><button v-bind="data.rootProps">x</button></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () =>
        ref({
          rootProps: { onClick: on('root') } as any,
          parent: on('parent'),
        }),
      [
        data => (data.value.rootProps = {}),
        data => (data.value.rootProps = { id: 'a' }),
        data => (data.value.rootProps = { onClick: on('root2') }),
      ],
    )
    expect(seen).toEqual(['root parent', 'parent', 'parent', 'root2 parent'])
  })

  test('once root listener next to a plain fallthrough one', async () => {
    const seen: Record<string, string[]> = { vdom: [], vapor: [] }
    await renderParity(
      {
        Child: `<template><button v-bind="{ onClickOnce: data.root }">x</button></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () => ref({ root: on('root'), parent: on('parent') }),
      async (data, root, mode) => {
        const click = () => {
          calls.length = 0
          ;(root.firstElementChild as HTMLElement).click()
          return calls.join(' ')
        }
        // a vdom invoker ignores events fired in the tick it was attached in
        await new Promise(r => setTimeout(r, 2))
        seen[mode].push(click(), click())
        data.value.root = on('root2')
        await nextTick()
        seen[mode].push(click())
      },
    )
    expect(seen.vapor).toEqual(seen.vdom)
    expect(seen.vdom).toEqual(['root parent', 'parent', 'parent'])
  })

  test('stopImmediatePropagation in the root listener stops the fallthrough one', async () => {
    const seen = await clickParity(
      {
        Child: `<template><button v-bind="{ onClick: data.root }">x</button></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () =>
        ref({
          root: (e: Event) => {
            calls.push('root')
            e.stopImmediatePropagation()
          },
          parent: on('parent'),
        }),
      [],
    )
    expect(seen).toEqual(['root'])
  })

  test('static root listener runs before the fallthrough one', async () => {
    const seen = await clickParity(
      {
        Child: `<template><button @click="data.root">x</button></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () => ref({ root: on('root'), parent: on('parent') }),
      [data => (data.value.parent = on('parent2'))],
    )
    expect(seen).toEqual(['root parent', 'root parent2'])
  })

  test('v-on object root listener runs before the fallthrough one', async () => {
    const seen = await clickParity(
      {
        Child: `<template><button v-on="{ click: data.root }">x</button></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () => ref({ root: on('root'), parent: on('parent') }),
      [
        data => (data.value.root = on('root2')),
        data => (data.value.parent = on('parent2')),
      ],
    )
    expect(seen).toEqual(['root parent', 'root2 parent', 'root2 parent2'])
  })

  test('v-on object root listener keeps a camelCase event name', async () => {
    const seen = await layerParity(
      el =>
        ['myEvent', 'my-event']
          .map(name => {
            calls.length = 0
            el.dispatchEvent(new CustomEvent(name))
            return calls.join(' ')
          })
          .join(','),
      {
        Child: `<template><div v-on="{ myEvent: data.root }">x</div></template>`,
        App: `<template><components.Child @my-event="data.parent" /></template>`,
      },
      () => ref({ root: on('root'), parent: on('parent') }),
      [],
    )
    expect(seen).toEqual(['root,parent'])
  })

  test('a handler listed twice by the parent runs twice on a root without its own', async () => {
    const parent = on('parent')
    const seen = await clickParity(
      {
        Child: `<template><button>x</button></template>`,
        App: `<template><components.Child v-bind="{ onClick: [data.parent, data.parent] }" /></template>`,
      },
      () => ref({ parent }),
      [],
    )
    expect(seen).toEqual(['parent parent'])
  })

  // `el.click()` would call a listener mistakenly written as the `click`
  // property, so a real event is dispatched
  test('a static listener next to an expanded v-bind literal stays bound', async () => {
    const seen = await layerParity(
      el => {
        calls.length = 0
        el.dispatchEvent(new MouseEvent('click'))
        return `${el.id} ${calls.join(' ')}`
      },
      {
        Child: `<template><button v-bind="{ id: 'btn' }" @click="data.root">x</button></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () => ref({ root: on('root'), parent: on('parent') }),
      [data => (data.value.parent = on('parent2'))],
    )
    expect(seen).toEqual(['btn root parent', 'btn root parent2'])
  })

  test('a static listener with a constant dynamic name joins the merge', async () => {
    const seen = await clickParity(
      {
        Child: `<template><button v-on="data.events" @['click']="data.root">x</button></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () =>
        ref({
          events: { click: on('object') } as any,
          root: on('root'),
          parent: on('parent'),
        }),
      [data => (data.value.root = on('root2'))],
    )
    expect(seen).toEqual(['object root parent', 'object root2 parent'])
  })

  test('v-bind and v-on object listeners on the same root both stay', async () => {
    const seen = await clickParity(
      {
        Child: `<template><button v-bind="data.rootProps" v-on="data.events">x</button></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () =>
        ref({
          rootProps: { onClick: on('bind') } as any,
          events: { click: on('object') } as any,
          parent: on('parent'),
        }),
      [
        data => (data.value.events = {}),
        data => (data.value.events = { click: on('object2') }),
        data => (data.value.rootProps = {}),
        data => (data.value.rootProps = { onClick: on('bind2') }),
      ],
    )
    expect(seen).toEqual([
      'bind object parent',
      'bind parent',
      'bind object2 parent',
      'object2 parent',
      'bind2 object2 parent',
    ])
  })

  test('v-on object before v-bind on the same root keeps the template order', async () => {
    const seen = await clickParity(
      {
        Child: `<template><button v-on="data.events" v-bind="data.rootProps">x</button></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () =>
        ref({
          rootProps: { onClick: on('bind') } as any,
          events: { click: on('object') } as any,
          parent: on('parent'),
        }),
      [
        data => (data.value.rootProps = { onClick: on('bind2') }),
        data => (data.value.events = { click: on('object2') }),
      ],
    )
    expect(seen).toEqual([
      'object bind parent',
      'object bind2 parent',
      'object2 bind2 parent',
    ])
  })

  test('a handler listed twice by the root runs twice', async () => {
    const seen = await clickParity(
      {
        Child: `<template><button v-bind="{ onClick: [data.root, data.root] }">x</button></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () => ref({ root: on('root'), parent: on('parent') }),
      [],
    )
    expect(seen).toEqual(['root root parent'])
  })

  test('a handler listed twice by the parent runs twice', async () => {
    const parent = on('parent')
    const seen = await clickParity(
      {
        Child: `<template><button v-bind="{ onClick: data.root }">x</button></template>`,
        App: `<template><components.Child v-bind="{ onClick: [data.parent, data.parent] }" /></template>`,
      },
      () => ref({ root: on('root'), parent }),
      [],
    )
    expect(seen).toEqual(['root parent parent'])
  })

  // vdom caches a member-expression handler behind a wrapper, so binding the
  // fallthrough listener back statically runs it twice there as well
  test('static listener bound back from $attrs runs twice like vdom', async () => {
    const seen = await clickParity(
      {
        Child: `<template><button @click="$attrs.onClick">x</button></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () => ref({ parent: on('parent') }),
      [],
    )
    expect(seen).toEqual(['parent parent'])
  })

  test('v-on object before a static listener keeps the template order', async () => {
    const seen = await clickParity(
      {
        Child: `<template><button v-on="data.events" @click="data.root">x</button></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () =>
        ref({
          events: { click: on('object') } as any,
          root: on('root'),
          parent: on('parent'),
        }),
      [
        data => (data.value.root = on('root2')),
        data => (data.value.events = { click: on('object2') }),
      ],
    )
    expect(seen).toEqual([
      'object root parent',
      'object root2 parent',
      'object2 root2 parent',
    ])
  })

  test('v-bind before a static listener keeps the template order', async () => {
    const seen = await clickParity(
      {
        Child: `<template><button v-bind="data.rootProps" @click="data.root">x</button></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () =>
        ref({
          rootProps: { onClick: on('bind') } as any,
          root: on('root'),
          parent: on('parent'),
        }),
      [
        data => (data.value.rootProps = { onClick: on('bind2') }),
        data => (data.value.root = on('root2')),
      ],
    )
    expect(seen).toEqual([
      'bind root parent',
      'bind2 root parent',
      'bind2 root2 parent',
    ])
  })

  test(':onClick root listener runs before the fallthrough one', async () => {
    const seen = await clickParity(
      {
        Child: `<template><button :onClick="data.root">x</button></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () => ref({ root: on('root'), parent: on('parent') }),
      [
        data => (data.value.root = on('root2')),
        data => (data.value.parent = on('parent2')),
      ],
    )
    expect(seen).toEqual(['root parent', 'root2 parent', 'root2 parent2'])
  })

  test(':onClick merges with a v-on object and a static listener in template order', async () => {
    const seen = await clickParity(
      {
        Child: `<template><button :onClick="data.bound" v-on="data.events" @click="data.root">x</button></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () =>
        ref({
          bound: on('bound'),
          events: { click: on('object') } as any,
          root: on('root'),
          parent: on('parent'),
        }),
      [data => (data.value.bound = on('bound2'))],
    )
    expect(seen).toEqual([
      'bound object root parent',
      'bound2 object root parent',
    ])
  })

  test('a merged static listener keeps the receiver of a member expression', async () => {
    const seen = await clickParity(
      {
        Child: `<template><button v-bind="data.rest" @click="data.controller.handleClick">x</button></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () => {
        const controller = {
          handleClick() {
            // `this` is the reactive proxy of the controller
            calls.push(
              this && this.handleClick === controller.handleClick
                ? 'this'
                : 'lost',
            )
          },
        }
        return ref({ rest: { id: 'a' }, controller, parent: on('parent') })
      },
      [],
    )
    expect(seen).toEqual(['this parent'])
  })

  test('root inside a v-if branch', async () => {
    const seen = await clickParity(
      {
        Child: `<template><button v-if="data.show" v-bind="{ onClick: data.root }">x</button><span v-else>y</span></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () => ref({ show: true, root: on('root'), parent: on('parent') }),
      [
        data => (data.value.root = on('root2')),
        data => (data.value.show = false),
        data => (data.value.show = true),
      ],
    )
    expect(seen).toEqual([
      'root parent',
      'root2 parent',
      'parent',
      'root2 parent',
    ])
  })

  test('the same handler in both layers runs once', async () => {
    const shared = on('shared')
    const seen = await clickParity(
      {
        Child: `<template><button v-bind="{ onClick: data.shared }">x</button></template>`,
        App: `<template><components.Child @click="data.shared" /></template>`,
      },
      () => ref({ shared }),
      [],
    )
    expect(seen).toEqual(['shared'])
  })

  test('listeners forwarded through a component root', async () => {
    const seen = await clickParity(
      {
        Inner: `<template><button v-bind="{ onClick: data.root }">x</button></template>`,
        Child: `<template><components.Inner @click="data.mid" /></template>`,
        App: `<template><components.Child @click="data.parent" /></template>`,
      },
      () => ref({ root: on('root'), mid: on('mid'), parent: on('parent') }),
      [data => (data.value.mid = on('mid2'))],
    )
    expect(seen).toEqual(['root mid parent', 'root mid2 parent'])
  })

  test('a fallthrough listener list changed in place', async () => {
    const seen = await clickParity(
      {
        Child: `<template><button>x</button></template>`,
        App: `
          <script setup>
            const components = _components
            const handlers = _data.value.handlers
          </script>
          <template>
            <components.Child :onClick="handlers" />
          </template>
        `,
      },
      () => ref({ handlers: [on('a')] }),
      [data => (data.value.handlers[0] = on('b'))],
    )
    expect(seen).toEqual(['a', 'b'])
  })

  test('tracks missing attrs across undefined additions, value changes, and deletion', async () => {
    const data = shallowRef<{ stable: string; extra?: unknown }>({
      stable: 'fixed',
    })
    const reads: unknown[] = []
    const presence: boolean[] = []
    const keys: (string | symbol)[][] = []
    const stableReads: unknown[] = []
    const Child = defineVaporComponent({
      inheritAttrs: false,
      setup(_, { attrs }) {
        watchSyncEffect(() => reads.push(attrs.extra))
        watchSyncEffect(() => presence.push('extra' in attrs))
        watchSyncEffect(() => keys.push(Reflect.ownKeys(attrs)))
        watchSyncEffect(() => stableReads.push(attrs.stable))
        return []
      },
    })
    const { app } = define(
      compile(`<template><components.Child v-bind="data" /></template>`, data, {
        Child,
      }),
    ).render()

    data.value = { stable: 'fixed', extra: undefined }
    await nextTick()
    expect(reads).toEqual([undefined, undefined])
    expect(presence).toEqual([false, true])
    expect(keys).toEqual([['stable'], ['stable', 'extra']])

    data.value = { stable: 'fixed', extra: 'added' }
    await nextTick()
    expect(reads).toEqual([undefined, undefined, 'added'])
    expect(presence).toEqual([false, true, true])
    expect(keys).toEqual([['stable'], ['stable', 'extra']])

    data.value = { stable: 'fixed' }
    await nextTick()
    expect(reads).toEqual([undefined, undefined, 'added', undefined])
    expect(presence).toEqual([false, true, true, false])
    expect(keys).toEqual([['stable'], ['stable', 'extra'], ['stable']])
    expect(stableReads).toEqual(['fixed'])
    app.unmount()
  })

  test('exposes only attr keys without private reactive flags or inherited members', () => {
    let attrs: any
    let props: any
    const Child = defineVaporComponent({
      props: ['value'],
      setup(received, context) {
        props = received
        attrs = context.attrs
        return []
      },
    })
    const { app } = define(
      compile(
        '<template><components.Child value="1" title="initial" /></template>',
        ref({}),
        { Child },
      ),
    ).render()
    expect(isReactive(props)).toBe(true)
    expect(isShallow(props)).toBe(true)
    expect(isReactive(attrs)).toBe(false)
    expect(isShallow(attrs)).toBe(false)
    expect(toRaw(attrs)).toBe(attrs)
    for (const key of [
      '__v_raw',
      '__v_isReactive',
      '__v_isShallow',
      'toString',
      'constructor',
      'value',
    ]) {
      expect(attrs[key]).toBe((Object.prototype as any)[key])
      expect(key in attrs).toBe(false)
    }
    expect(Object.keys(attrs)).toEqual(['title'])
    expect(attrs.title).toBe('initial')
    app.unmount()
  })

  test('static style reaches attrs as an object', async () => {
    const child = `<template><div :style="{ ...$attrs.style, color: 'red' }">{{ typeof $attrs.style }}</div></template>`
    const App = `<template><components.Child style="width: 200px" /><components.VdomChild style="width: 200px" /></template>`
    const VdomChild = compile(
      `<script setup>const data = _data</script>${child}`,
      ref(null),
      {},
      { vapor: false },
    )
    expect(VdomChild.__vapor).toBeFalsy()
    const { vdom, vapor } = await renderParity(
      { Child: child, App },
      () => ref(null),
      () => {},
      { VdomChild },
    )
    expect(vdom.after).toBe(
      '<div style="width: 200px; color: red;">object</div>'.repeat(2),
    )
    expect(vapor.after).toBe(vdom.after)
  })

  test('should pass fallthrough attrs through a root Transition into slot content', async () => {
    const html: Record<string, string[]> = { vdom: [], vapor: [] }
    await renderParity(
      {
        Child: `<template><transition><slot /></transition></template>`,
        App: `<template>
          <components.Child :class="data.cls" data-x="1">
            <div v-if="data.ok" class="a">a</div>
            <span v-else class="b">b</span>
          </components.Child>
        </template>`,
      },
      () => ref({ cls: 'w', ok: true }),
      async (data, root, mode) => {
        html[mode].push(stripAnchors(root.innerHTML))
        data.value.cls = 'w2'
        await nextTick()
        html[mode].push(stripAnchors(root.innerHTML))
        data.value.ok = false
        await nextTick()
        html[mode].push(stripAnchors(root.innerHTML))
      },
    )
    expect(html.vdom[0]).toBe('<div class="a w" data-x="1">a</div>')
    expect(html.vapor).toEqual(html.vdom)
  })

  test('should pass fallthrough attrs through a root Transition into a slot fallback', async () => {
    const data = ref({ cls: 'w', ok: false })
    const Child = compile(
      `<template><transition><slot><i>fb</i></slot></transition></template>`,
      data,
    )
    const App = compile(
      `<template>
        <components.Child :class="data.cls"><b v-if="data.ok" /></components.Child>
      </template>`,
      data,
      { Child },
    )
    const { host } = define(App).render()
    const fallbacks = [host.querySelector('i')!]
    expect(fallbacks[0].className).toBe('w')

    data.value.ok = true
    await nextTick()
    expect(host.querySelector('b')!.classList).toContain('w')
    data.value.ok = false
    await nextTick()
    fallbacks.push(host.querySelector('i:last-child')!)
    expect(fallbacks[1].classList).toContain('w')

    data.value.ok = true
    await nextTick()
    data.value.cls = 'w2'
    await nextTick()
    expect(host.querySelector('b')!.classList).toContain('w2')
    // the fallbacks that left keep what they had
    expect(fallbacks.map(el => el.classList.contains('w2'))).toEqual([
      false,
      false,
    ])
  })

  describe('transition fallthrough stops at its child', () => {
    const run = (srcs: Record<string, string>) =>
      layerParity(
        el => stripAnchors(el.outerHTML),
        {
          Foo: `<template><p class="foo">foo</p></template>`,
          App: `<template>
            <components.Child :class="data.cls" />
          </template>`,
          ...srcs,
        },
        () => ref({ cls: 'w', ok: true, n: 1 }),
        [
          data => (data.value = { cls: 'x', ok: false, n: 2 }),
          data => (data.value.ok = true),
        ],
      )

    test('a component nested in the child gets no attrs', async () => {
      const seen = await run({
        Child: `<template>
          <transition>
            <div><components.Foo /></div>
          </transition>
        </template>`,
      })
      expect(seen).toEqual([
        '<div class="w"><p class="foo">foo</p></div>',
        '<div class="x"><p class="foo">foo</p></div>',
        '<div class="x"><p class="foo">foo</p></div>',
      ])
    })

    test('a component under a v-if or v-for nested in the child gets no attrs', async () => {
      const seen = await run({
        Child: `<template>
          <transition>
            <div>
              <components.Foo v-if="data.ok" />
              <components.Foo v-for="i in data.n" :key="i" />
            </div>
          </transition>
        </template>`,
      })
      expect(seen).toEqual([
        '<div class="w"><p class="foo">foo</p><p class="foo">foo</p></div>',
        '<div class="x"><p class="foo">foo</p><p class="foo">foo</p></div>',
        '<div class="x"><p class="foo">foo</p><p class="foo">foo</p><p class="foo">foo</p></div>',
      ])
    })

    test('a component nested in slotted content gets no attrs', async () => {
      const seen = await run({
        Child: `<template>
          <transition>
            <slot />
          </transition>
        </template>`,
        App: `<template>
          <components.Child :class="data.cls">
            <div><components.Foo /></div>
          </components.Child>
        </template>`,
      })
      expect(seen).toEqual([
        '<div class="w"><p class="foo">foo</p></div>',
        '<div class="x"><p class="foo">foo</p></div>',
        '<div class="x"><p class="foo">foo</p></div>',
      ])
    })

    test('a slotted component gets no attrs through an outlet nested in the child', async () => {
      const seen = await run({
        Child: `<template>
          <transition>
            <div><slot /></div>
          </transition>
        </template>`,
        App: `<template>
          <components.Child :class="data.cls">
            <components.Foo />
          </components.Child>
        </template>`,
      })
      expect(seen).toEqual([
        '<div class="w"><p class="foo">foo</p></div>',
        '<div class="x"><p class="foo">foo</p></div>',
        '<div class="x"><p class="foo">foo</p></div>',
      ])
    })

    test('a component nested in a dynamic native element standing as the child gets no attrs', async () => {
      const seen = await run({
        Child: `<template>
          <transition>
            <component :is="data.tag || 'div'">
              <components.Foo />
            </component>
          </transition>
        </template>`,
      })
      expect(seen).toEqual([
        '<div class="w"><p class="foo">foo</p></div>',
        '<div class="x"><p class="foo">foo</p></div>',
        '<div class="x"><p class="foo">foo</p></div>',
      ])
    })

    test('a component in a teleport standing as the child gets no attrs', async () => {
      const seen = await run({
        Child: `<template>
          <transition>
            <teleport to="body" disabled>
              <components.Foo />
            </teleport>
          </transition>
        </template>`,
      })
      expect(seen).toEqual([
        '<p class="foo">foo</p>',
        '<p class="foo">foo</p>',
        '<p class="foo">foo</p>',
      ])
      expect('Extraneous non-props attributes (class)').toHaveBeenWarned()
    })
  })

  // #16420
  const attrParity = layerParity.bind(null, (el: Element) =>
    Array.from(el.attributes, a => `${a.name}="${a.value}"`)
      .sort()
      .join(' '),
  )

  test('sets fallthrough attrs on an svg root as attributes', async () => {
    const seen = await attrParity(
      {
        Child: `<template>
          <svg width="100" height="60" fill="red"></svg>
        </template>`,
        App: `<template>
          <components.Child
            :width="data.w"
            :height="data.h"
            :viewBox="data.box"
            fill="green"
          />
        </template>`,
      },
      () => ref({ w: 40, h: 24, box: '0 0 40 24' }),
      [data => (data.value = { w: 20, h: 12, box: '0 0 20 12' })],
    )
    expect(seen).toEqual([
      'fill="green" height="24" viewBox="0 0 40 24" width="40"',
      'fill="green" height="12" viewBox="0 0 20 12" width="20"',
    ])
  })

  test('removes a fallthrough attr an svg root no longer gets', async () => {
    const seen = await attrParity(
      {
        Child: `<template>
          <svg></svg>
        </template>`,
        App: `<template>
          <components.Child v-bind="data.attrs" />
        </template>`,
      },
      () => ref<any>({ attrs: { width: 40, viewBox: '0 0 40 24' } }),
      [
        data => (data.value.attrs = {}),
        data => (data.value.attrs = { width: 20 }),
      ],
    )
    expect(seen).toEqual(['viewBox="0 0 40 24" width="40"', '', 'width="20"'])
  })

  test('restores the root bindings when the fallthrough drops their attrs', async () => {
    const attrs = { tabindex: 5, 'aria-label': 'b', id: 'b', hidden: true }
    const seen = await attrParity(
      {
        Child: `<template>
          <div
            :tabindex="data.index"
            :aria-label="data.name"
            :id="data.name"
            :hidden="data.hidden"
          />
        </template>`,
        App: `<template>
          <components.Child v-bind="data.attrs" />
        </template>`,
      },
      () => ref<any>({ index: -1, name: 'a', hidden: false, attrs }),
      [
        data => (data.value.attrs = { id: 'b' }),
        data => (data.value.attrs = {}),
        data => (data.value.attrs = attrs),
        data => (data.value.attrs = {}),
      ],
    )
    const given = 'aria-label="b" hidden="" id="b" tabindex="5"'
    const own = 'aria-label="a" id="a" tabindex="-1"'
    expect(seen).toEqual([
      given,
      'aria-label="a" id="b" tabindex="-1"',
      own,
      given,
      own,
    ])
  })

  test('restores the latest value of a root binding that changes under the fallthrough', async () => {
    const attrs = { title: 'b', 'data-x': 'b' }
    const seen = await attrParity(
      {
        Child: `<template>
          <div :title="data.own" :data-x="data.own" />
        </template>`,
        App: `<template>
          <components.Child v-bind="data.attrs" />
        </template>`,
      },
      () => ref<any>({ own: 'a', attrs }),
      [
        data => (data.value.own = 'c'),
        data => (data.value.attrs = {}),
        data => (data.value.attrs = attrs),
        data => (data.value.own = null),
        data => (data.value.attrs = {}),
        data => (data.value.own = 'd'),
        data => (data.value.attrs = attrs),
        data => (data.value = { own: 'b', attrs: {} }),
      ],
    )
    const given = 'data-x="b" title="b"'
    expect(seen).toEqual([
      given,
      given,
      'data-x="c" title="c"',
      given,
      given,
      '',
      'data-x="d" title="d"',
      given,
      given,
    ])
  })

  test('restores a root attr without removing it first', async () => {
    const attrs = ref<any>({ tabindex: 5 })
    const Child = compile(
      `<template>
        <div :tabindex="data" />
      </template>`,
      ref(-1),
    )
    const App = compile(
      `<template>
        <components.Child v-bind="data" />
      </template>`,
      attrs,
      { Child },
    )
    const { host } = define(App).render()
    const el = host.firstElementChild!
    const remove = vi.spyOn(el, 'removeAttribute')
    const set = vi.spyOn(el, 'setAttribute')

    // an element loses the focus once its tabindex is gone
    attrs.value = {}
    await nextTick()
    expect(remove).not.toHaveBeenCalled()
    expect(set.mock.calls).toEqual([['tabindex', -1]])
  })

  test('restores the root bindings of a branch', async () => {
    const seen = await attrParity(
      {
        Child: `<template>
          <div v-if="data.ok" :id="data.own" />
          <p v-else :id="data.own" />
        </template>`,
        App: `<template>
          <components.Child v-bind="data.attrs" />
        </template>`,
      },
      () => ref<any>({ ok: true, own: 'a', attrs: { id: 'b' } }),
      [
        data => (data.value.attrs = {}),
        data => (data.value.attrs = { id: 'b' }),
        data => (data.value.ok = false),
        data => (data.value.attrs = {}),
      ],
    )
    expect(seen).toEqual(['id="b"', 'id="a"', 'id="b"', 'id="b"', 'id="a"'])
  })

  test('restores the root bindings through a nested fallthrough chain', async () => {
    const data = ref<any>({ own: 'a', attrs: { id: 'c', title: 'c' } })
    const Inner = compile(
      `<template>
        <div :id="data.own" :title="data.own" />
      </template>`,
      data,
    )
    const Child = compile(
      `<template>
        <components.Inner id="b" />
      </template>`,
      data,
      { Inner },
    )
    const App = compile(
      `<template>
        <components.Child v-bind="data.attrs" />
      </template>`,
      data,
      { Child },
    )
    const { host } = define(App).render()
    expect(host.innerHTML).toBe('<div id="c" title="c"></div>')

    data.value.attrs = {}
    await nextTick()
    expect(host.innerHTML).toBe('<div id="b" title="a"></div>')
  })

  test('restores the attr bindings of an svg root', async () => {
    const seen = await attrParity(
      {
        Child: `<template>
          <svg :viewBox="data.box" :width="data.w" />
        </template>`,
        App: `<template>
          <components.Child v-bind="data.attrs" />
        </template>`,
      },
      () =>
        ref<any>({
          box: '0 0 100 60',
          w: 100,
          attrs: { viewBox: '0 0 40 24', width: 40 },
        }),
      [data => (data.value.attrs = {})],
    )
    expect(seen).toEqual([
      'viewBox="0 0 40 24" width="40"',
      'viewBox="0 0 100 60" width="100"',
    ])
  })

  test('restores the attrs of a root v-bind object', async () => {
    const seen = await attrParity(
      {
        Child: `<template>
          <div v-bind="data.own" />
        </template>`,
        App: `<template>
          <components.Child v-bind="data.attrs" />
        </template>`,
      },
      () => ref<any>({ own: { id: 'a', title: 'a', class: 'a' }, attrs: {} }),
      [
        data => (data.value.attrs = { id: 'b', title: 'b', class: 'b' }),
        data => (data.value.attrs = {}),
        data => (data.value.attrs = { id: 'b', title: 'b' }),
        data => (data.value.own = { id: 'c', class: 'c' }),
        data => (data.value.attrs = {}),
      ],
    )
    const own = 'class="a" id="a" title="a"'
    expect(seen).toEqual([
      own,
      'class="a b" id="b" title="b"',
      own,
      'class="a" id="b" title="b"',
      'class="c" id="b" title="b"',
      'class="c" id="c"',
    ])
  })

  test('restores the value and checked bindings of an input root', async () => {
    const seen = await layerParity(
      el => {
        const { value, checked } = el as HTMLInputElement
        return `${value} ${checked}`
      },
      {
        Child: `<template>
          <input type="checkbox" :value="data.value" :checked="data.checked" />
        </template>`,
        App: `<template>
          <components.Child v-bind="data.attrs" />
        </template>`,
      },
      () =>
        ref<any>({
          value: 'a',
          checked: true,
          attrs: { value: 'b', checked: false },
        }),
      [data => (data.value.attrs = {})],
    )
    expect(seen).toEqual(['b false', 'a true'])
  })

  test.each([
    [
      'v-once',
      `<script setup>
        const data = _data
      </script>
      <template>
        <div v-once :id="data.own" />
      </template>`,
    ],
    [
      'constant',
      `<script setup>
        const own = 'a'
      </script>
      <template>
        <div :id="own" />
      </template>`,
    ],
  ])(
    'restores a %s root binding the fallthrough takes over later',
    async (_, Child) => {
      const seen = await attrParity(
        {
          Child,
          App: `<template>
            <components.Child v-bind="data.attrs" />
          </template>`,
        },
        () => ref<any>({ own: 'a', attrs: {} }),
        [
          data => (data.value.attrs = { id: 'b' }),
          data => (data.value.attrs = {}),
        ],
      )
      expect(seen).toEqual(['id="a"', 'id="b"', 'id="a"'])
    },
  )

  test.each([
    ['binding', ':id="data.own.id"'],
    ['v-bind object', 'v-bind="data.own"'],
  ])(
    'restores the %s of slot content under a Transition',
    async (_, binding) => {
      const seen = await attrParity(
        {
          Child: `<template>
            <Transition>
              <slot />
            </Transition>
          </template>`,
          App: `<template>
            <components.Child v-bind="data.attrs">
              <div ${binding} />
            </components.Child>
          </template>`,
        },
        () => ref<any>({ own: { id: 'a' }, attrs: { id: 'b', title: 'b' } }),
        [
          data => (data.value.attrs = { title: 'b' }),
          data => (data.value.attrs = { id: 'b', title: 'b' }),
          data => (data.value.own = { id: 'c' }),
          data => (data.value.attrs = { title: 'b' }),
        ],
      )
      const given = 'id="b" title="b"'
      expect(seen).toEqual([
        given,
        'id="a" title="b"',
        given,
        given,
        'id="c" title="b"',
      ])
    },
  )

  // setting an attr again can clear a canvas, reload an iframe or undo what the
  // user did to a details or checkbox
  test('does not set an attr again when the fallthrough has the value of the root', async () => {
    const seen: Record<string, string[]> = { vdom: [], vapor: [] }
    await renderParity(
      {
        Child: `<template>
          <details :open="data.open" :data-x="data.own" />
        </template>`,
        App: `<template>
          <components.Child v-bind="data.attrs" />
        </template>`,
      },
      () => ref<any>({ open: true, own: 'a', attrs: {} }),
      async (data, root, mode) => {
        let writes: (string | null)[] = []
        const observer = new MutationObserver(records => {
          writes.push(...records.map(r => r.attributeName))
        })
        observer.observe(root, { attributes: true, subtree: true })
        for (const change of [
          { attrs: { open: true, 'data-x': 'a' } },
          { attrs: {} },
          { own: 'b', attrs: { 'data-x': 'b' } },
          { attrs: { 'data-x': 'c' } },
          { own: 'c' },
          { attrs: {} },
          // the root gives the value up in the same tick: removing it first
          // would take the focus off an element with a tabindex
          { own: null, attrs: { 'data-x': 'c' } },
        ]) {
          writes = []
          Object.assign(data.value, change)
          await nextTick()
          await nextTick()
          const x = root.firstElementChild!.getAttribute('data-x')
          seen[mode].push(`${x} [${writes}]`)
        }
        observer.disconnect()
      },
    )
    expect(seen.vapor).toEqual(seen.vdom)
    expect(seen.vdom).toEqual([
      'a []',
      'a []',
      'b [data-x]',
      'c [data-x]',
      'c []',
      'c []',
      'c []',
    ])
  })

  test.each([
    ['a v-bind object', 'v-bind="data.own"'],
    ['a v-once binding', `v-once :data-x="data.own['data-x']"`],
  ])(
    'does not set an attr again when the fallthrough has the value of %s',
    async (_, binding) => {
      const writes: Record<string, number> = { vdom: 0, vapor: 0 }
      await renderParity(
        {
          Child: `<template>
            <div ${binding} />
          </template>`,
          App: `<template>
            <components.Child v-bind="data.attrs" />
          </template>`,
        },
        () => ref<any>({ own: { 'data-x': 'a' }, attrs: {} }),
        async (data, root, mode) => {
          const observer = new MutationObserver(records => {
            writes[mode] += records.length
          })
          observer.observe(root, { attributes: true, subtree: true })
          for (const attrs of [{ 'data-x': 'a' }, {}]) {
            data.value.attrs = attrs
            await nextTick()
            await nextTick()
          }
          observer.disconnect()
          expect(root.innerHTML).toBe('<div data-x="a"></div>')
        },
      )
      expect(writes).toEqual({ vdom: 0, vapor: 0 })
    },
  )

  test('removes a static root attr the fallthrough takes over with null', async () => {
    const seen = await attrParity(
      {
        Child: `<template>
          <div id="a" />
        </template>`,
        App: `<template>
          <components.Child v-bind="data.attrs" />
        </template>`,
      },
      () => ref<any>({ attrs: {} }),
      [data => (data.value.attrs = { id: null })],
    )
    expect(seen).toEqual(['id="a"', ''])
  })

  test.each([
    ['its value', ':value="data.value"', { max: 20, value: 10 }, { max: 100 }],
    [
      'both',
      'v-bind="{ value: data.value, max: data.max }"',
      { value: 10, max: 20 },
      {},
    ],
  ])(
    'restores the value of a range input after its max when the fallthrough drops %s',
    async (_, bindings, attrs, next) => {
      const seen = await layerParity(
        el => (el as HTMLInputElement).value,
        {
          Child: `<template>
            <input type="range" ${bindings} />
          </template>`,
          App: `<template>
            <components.Child v-bind="data.attrs" />
          </template>`,
        },
        () => ref<any>({ value: 80, max: 100, attrs }),
        [data => (data.value.attrs = next)],
      )
      expect(seen).toEqual(['10', '80'])
    },
  )

  test('does not fall back to Object.prototype keys when fallthrough drops them', async () => {
    const data = ref<any>({ box: '0 0 10 10', attrs: { toString: 'b' } })
    const Child = compile(
      `<template><svg :viewBox="data.box" /></template>`,
      data,
    )
    const App = compile(
      `<template><components.Child v-bind="data.attrs" /></template>`,
      data,
      { Child },
    )
    const { host } = define(App).render()
    const el = host.firstElementChild!
    expect(el.getAttribute('toString')).toBe('b')

    data.value.attrs = {}
    await nextTick()
    expect(el.hasAttribute('toString')).toBe(false)
    expect(el.getAttribute('viewBox')).toBe('0 0 10 10')
  })

  test('restores a non-input root value attr when the fallthrough drops it', async () => {
    const seen = await attrParity(
      {
        Child: `<template>
          <div :value="data.own" />
        </template>`,
        App: `<template>
          <components.Child v-bind="data.attrs" />
        </template>`,
      },
      () => ref<any>({ own: 'a', attrs: { value: 'b' } }),
      [data => (data.value.attrs = {})],
    )
    expect(seen).toEqual(['value="b"', 'value="a"'])
  })

  test('does not rewrite an input root value when an unrelated fallthrough attr updates', async () => {
    const data = ref({ own: 'a', row: 1, cls: 'x' })
    const Child = compile(
      `<template><input :value="data.own" /></template>`,
      data,
    )
    const App = compile(
      `<template><components.Child :data-row="data.row" :class="data.cls" /></template>`,
      data,
      { Child },
    )
    const { host } = define(App).render()
    const input = host.firstElementChild as HTMLInputElement
    input.value = 'typed'
    const setAttribute = vi.spyOn(input, 'setAttribute')

    data.value.row = 2
    data.value.cls = 'y'
    await nextTick()

    expect(setAttribute.mock.calls).toEqual([['data-row', 2]])
    expect(input.value).toBe('typed')
    expect(input.className).toBe('y')
  })

  test('does not set an unchanged fallthrough object again', async () => {
    const list = ['a']
    await renderParity(
      {
        Child: `<template>
          <div />
        </template>`,
        App: `<template>
          <components.Child v-bind="data" />
        </template>`,
      },
      () => shallowRef<any>({ 'data-list': list, title: 'a' }),
      async (data, root) => {
        const el = root.firstElementChild!
        const setAttribute = vi.spyOn(el, 'setAttribute')
        data.value = { 'data-list': list, title: 'b' }
        await nextTick()
        expect(el.outerHTML).toContain('title="b"')
        expect(setAttribute).not.toHaveBeenCalled()
      },
    )
  })

  test.each([
    ['a class', 'class="outer"', 'decorated outer own'],
    ['an empty class', ':class="data"', 'decorated own'],
  ])(
    'keeps a class added by a directive on the root inheriting %s',
    async (_, attr, expected) => {
      const seen = await classParity(
        {
          Child: `
            <script setup>
              const vDecorate = el => el.classList.add('decorated')
            </script>
            <template>
              <div class="own" v-decorate>x</div>
            </template>
          `,
          App: `
            <template>
              <components.Child ${attr} />
            </template>
          `,
        },
        () => ref(''),
        [],
      )
      expect(seen).toEqual([expected])
    },
  )
})

describe('checkbox model value bindings', () => {
  test.each([
    [':value="data.own.value" v-bind="data.spread"', 'spread', 'own'],
    ['v-bind="data.spread" :value="data.own.value"', 'own', 'spread'],
  ])('tracks the winning value in %s', async (bindings, winner, loser) => {
    await renderParity(
      {
        App: `<template><input type="checkbox" v-model="data.selected" ${bindings}></template>`,
      },
      () => ref({ selected: [1], own: { value: 1 }, spread: { value: 1 } }),
      async (data, root) => {
        const input = root.querySelector('input')!
        expect(input.checked).toBe(true)
        data.value[loser].value = 2
        await nextTick()
        expect(input.checked).toBe(true)
        data.value[winner].value = 2
        await nextTick()
        expect(input.checked).toBe(false)
        data.value[winner].value = 1
        await nextTick()
        expect(input.checked).toBe(true)
      },
    )
  })

  test('tracks value supplied by a dynamic argument', async () => {
    await renderParity(
      {
        App: `<template><input type="checkbox" v-model="data.selected" :[data.key]="data.option"></template>`,
      },
      () => ref({ selected: [1], key: 'value', option: 1 }),
      async (data, root) => {
        const input = root.querySelector('input')!
        expect(input.checked).toBe(true)
        data.value.option = 2
        await nextTick()
        expect(input.checked).toBe(false)
        data.value.key = 'title'
        await nextTick()
        expect(input.checked).toBe(false)
        data.value.key = 'value'
        data.value.option = 1
        await nextTick()
        expect(input.checked).toBe(true)
      },
    )
  })

  test('tracks value after the checkbox model becomes an array', async () => {
    await renderParity(
      {
        App: `<template><input type="checkbox" v-model="data.selected" :value="data.option"></template>`,
      },
      () => ref({ selected: false as boolean | number[], option: 1 }),
      async (data, root) => {
        const input = root.querySelector('input')!
        expect(input.checked).toBe(false)
        data.value.option = 2
        await nextTick()
        expect(input.checked).toBe(false)
        data.value.selected = [2]
        await nextTick()
        expect(input.checked).toBe(true)
        data.value.option = 1
        await nextTick()
        expect(input.checked).toBe(false)
      },
    )
  })

  test('tracks the winning fallthrough value across component modes', async () => {
    const child = `<script setup>defineProps(['data'])</script>
      <template><input type="checkbox" v-model="data.selected" :value="data.own"></template>`
    await renderParity(
      {
        Child: child,
        App: `<template><div>
          <components.Child :data="data" :value="data.parent" />
          <components.VdomChild :data="data" :value="data.parent" />
          <components.VaporChild :data="data" :value="data.parent" />
        </div></template>`,
      },
      () => ref({ selected: [2], own: 1, parent: 2 }),
      async (data, root) => {
        const inputs = Array.from(root.querySelectorAll('input'))
        expect(inputs.map(input => input.checked)).toEqual([true, true, true])
        data.value.own = 3
        await nextTick()
        expect(inputs.map(input => input.checked)).toEqual([true, true, true])
        data.value.parent = 3
        await nextTick()
        expect(inputs.map(input => input.checked)).toEqual([
          false,
          false,
          false,
        ])
        data.value.parent = 2
        await nextTick()
        expect(inputs.map(input => input.checked)).toEqual([true, true, true])
      },
      {
        VdomChild: compile(child, ref(null), {}, { vapor: false }),
        VaporChild: compile(child, ref(null), {}, { vapor: true }),
      },
    )
  })
})

test('attrs object supports hasOwnProperty like vdom', async () => {
  const { vdom, vapor } = await renderParity(
    {
      Comp: `<script setup>
        import { useAttrs } from 'vue'
        const attrs = useAttrs()
      </script>
      <template><p>{{ attrs.hasOwnProperty('id') }}-{{ $attrs.hasOwnProperty('title') }}-{{ attrs.hasOwnProperty('missing') }}</p></template>`,
      App: `<template><components.Comp v-bind="data" /></template>`,
    },
    () => ref<any>({ id: 'a', title: 't' }),
    async (data, root) => {
      expect(root.textContent).toBe('true-true-false')
      data.value = { id: 'a' }
    },
  )
  expect(vdom.text).toBe('true-false-false')
  expect(vapor.after).toBe(vdom.after)
})

test('attrs with an undefined value shadow Object.prototype until removed', async () => {
  const { vdom, vapor } = await renderParity(
    {
      Comp: `<script setup>
        import { useAttrs } from 'vue'
        defineOptions({ inheritAttrs: false })
        const attrs = useAttrs()
      </script>
      <template><p>{{ attrs.toString === undefined }}-{{ attrs.toString === Object.prototype.toString }}</p></template>`,
      App: `<template><components.Comp v-bind="data" /></template>`,
    },
    () => ref<any>({}),
    async (data, root) => {
      expect(root.textContent).toBe('false-true')
      data.value = { toString: undefined }
      await nextTick()
      expect(root.textContent).toBe('true-false')
      data.value = {}
    },
  )
  expect(vdom.text).toBe('false-true')
  expect(vapor.after).toBe(vdom.after)
})

describe('fallthrough is set up only when a passed key can be an attr', () => {
  const WithEmits = `
    <script setup vapor>
      defineProps({ msg: String })
      defineEmits(['pick'])
    </script>
    <template>
      <div>{{ msg }}</div>
    </template>
  `
  const WithModel = `
    <script setup vapor>
      const model = defineModel()
    </script>
    <template>
      <div>{{ model }}</div>
    </template>
  `
  const WithModelProp = `
    <script setup vapor>
      defineProps({ modelValue: String })
    </script>
    <template>
      <div>{{ modelValue }}</div>
    </template>
  `

  function mountChild(child: string, usage: string, components = {}) {
    const Child = compile(child, ref(null), components)
    const App = compile(
      `<script setup vapor>
        import { ref } from 'vue'
        const Child = _components.Child
        const msg = ref('a')
        const onPick = () => {}
      </script>
      <template>
        ${usage}
      </template>`,
      ref(null),
      { Child },
    )
    return define(App).render().instance!.block as any
  }

  test.each([
    [
      'a listener for a declared event',
      WithEmits,
      `<Child :msg="msg" @pick="onPick" />`,
    ],
    [
      'a once listener for a declared event',
      WithEmits,
      `<Child :msg="msg" @pick.once="onPick" />`,
    ],
    ['v-model on a defineModel prop', WithModel, `<Child v-model="msg" />`],
    ['a static key', WithEmits, `<Child :msg="msg" key="a" />`],
  ])('not for %s', (_, child, usage) => {
    expect(mountChild(child, usage).hasFallthrough).toBeFalsy()
  })

  test('not for the component root of a component passed no attr', () => {
    const Inner = compile(
      `<script setup vapor>
        defineProps({ msg: String })
      </script>
      <template>
        <div>{{ msg }}</div>
      </template>`,
      ref(null),
    )
    const child = mountChild(
      `<script setup vapor>
        const Inner = _components.Inner
        defineProps({ msg: String })
        defineEmits(['pick'])
      </script>
      <template>
        <Inner :msg="msg" />
      </template>`,
      `<Child :msg="msg" @pick="onPick" />`,
      { Inner },
    )
    expect(child.block.hasFallthrough).toBeFalsy()
  })

  // guards
  test.each([
    [
      'a listener for an undeclared event',
      WithEmits,
      `<Child :msg="msg" @other="onPick" />`,
    ],
    ['a plain attr', WithEmits, `<Child :msg="msg" class="x" />`],
    [
      'v-model whose update event is not declared',
      WithModelProp,
      `<Child v-model="msg" />`,
    ],
  ])('for %s', (_, child, usage) => {
    expect(mountChild(child, usage).hasFallthrough).toBeTruthy()
  })
})

describe('fallthrough reads attrs without going through their proxy', () => {
  test('applying them to the root does not enumerate the proxy', async () => {
    const data = ref({ title: 'a' })
    const Child = compile(
      `<script setup vapor>
        defineProps({ msg: String })
      </script>
      <template>
        <div>{{ msg }}</div>
      </template>`,
      data,
    )
    const ownKeys = vi.spyOn(attrsProxyHandlers, 'ownKeys')
    try {
      const App = compile(
        `<template>
          <components.Child msg="m" class="x" :title="data.title" />
        </template>`,
        data,
        { Child },
      )
      const { host } = define(App).render()
      expect(host.innerHTML).toBe('<div class="x" title="a">m</div>')
      data.value.title = 'b'
      await nextTick()
      expect(host.innerHTML).toBe('<div class="x" title="b">m</div>')
      expect(ownKeys).not.toHaveBeenCalled()
    } finally {
      ownKeys.mockRestore()
    }
  })

  // Applying them to an element root is not the component reading them.
  test('a root switched from an element to text warns like vdom', async () => {
    const { vdom, vapor } = await renderParity(
      {
        Comp: `
          <template>
            <p v-if="data.show">hello</p>
            <template v-else>bye</template>
          </template>
        `,
        App: `
          <template>
            <components.Comp title="t" />
          </template>
        `,
      },
      () => ref({ show: true }),
      async (data, root) => {
        expect(root.innerHTML).toContain('<p title="t">hello</p>')
        data.value.show = false
      },
    )
    expect(vdom.text).toBe('bye')
    expect(vapor.text).toBe(vdom.text)
    expect('Extraneous non-props attributes (title)').toHaveBeenWarnedTimes(2)
  })

  // guard
  test('a text root does not warn once the component read its attrs', async () => {
    const { vdom, vapor } = await renderParity(
      {
        Comp: `
          <template>
            {{ $attrs.title }}
          </template>
        `,
        App: `
          <template>
            <components.Comp :title="data.title" />
          </template>
        `,
      },
      () => ref({ title: 'a' }),
      async data => {
        data.value.title = 'b'
      },
    )
    expect(vdom.text.trim()).toBe('b')
    expect(vapor.text).toBe(vdom.text)
  })

  test('normalizes fallthrough attrs via mergeProps when child has no own props', async () => {
    const seen: Record<string, any> = {}
    await renderParity(
      {
        Child: `<script setup>
          import { useAttrs } from 'vue'
          const attrs = useAttrs()
          _data.value.record({
            style: attrs.style,
            cls: attrs.class,
            hasModelUpdate: 'onUpdate:foo' in attrs,
          })
        </script>
        <template><div>child</div></template>`,
        Wrapper: `<template><components.Child /></template>`,
        App: `<template>
          <components.Wrapper
            :style="'color: red'"
            :class="false"
            :onUpdate:foo="undefined"
          />
        </template>`,
      },
      () => {
        let recorded: any
        return ref({
          record(val: any) {
            recorded = val
          },
          get recorded() {
            return recorded
          },
        })
      },
      (data, _root, mode) => {
        seen[mode] = data.value.recorded
      },
    )
    expect(seen.vdom).toEqual({
      style: { color: 'red' },
      cls: '',
      hasModelUpdate: false,
    })
    expect(seen.vapor).toEqual(seen.vdom)
  })
})

describe('lazy fallthrough effect for direct element roots', () => {
  test('does not create a fallthrough renderEffect for static fallthrough attrs alongside dynamic props', async () => {
    const data = ref({ n: 1 })
    const Child = compile(
      `<script setup vapor>
        defineProps(['n'])
      </script>
      <template>
        <span>{{ n }}</span>
      </template>`,
      data,
    )
    const App = compile(
      `<script setup vapor>
        const Child = _components.Child
        const data = _data
      </script>
      <template>
        <Child :n="data.n" class="fixed" />
      </template>`,
      data,
      { Child },
    )
    const { host, instance } = define(App).render()
    const child = instance!.block as any
    expect(host.innerHTML).toBe('<span class="fixed">1</span>')
    // Only the text interpolation renderEffect; no fallthrough renderEffect.
    expect(child.effectCount).toBe(1)
    expect(Object.getOwnPropertySymbols(child.propsDeps)).toHaveLength(0)

    data.value.n = 2
    await nextTick()
    expect(host.innerHTML).toBe('<span class="fixed">2</span>')
    expect(child.effectCount).toBe(1)
    expect(Object.getOwnPropertySymbols(child.propsDeps)).toHaveLength(0)
  })

  test('activates fallthrough renderEffect on first attr change and fires update hooks', async () => {
    const events: string[] = []
    const data = ref({ n: 1, cls: 'a', log: (e: string) => events.push(e) })
    const Child = compile(
      `<script setup vapor>
        import { onBeforeUpdate, onUpdated } from 'vue'
        defineProps(['n'])
        onBeforeUpdate(() => _data.value.log('bu'))
        onUpdated(() => _data.value.log('u'))
      </script>
      <template>
        <span>{{ n }}</span>
      </template>`,
      data,
    )
    const App = compile(
      `<script setup vapor>
        const Child = _components.Child
        const data = _data
      </script>
      <template>
        <Child :n="data.n" :class="data.cls" />
      </template>`,
      data,
      { Child },
    )
    const { host, instance } = define(App).render()
    const child = instance!.block as any
    expect(host.innerHTML).toBe('<span class="a">1</span>')
    expect(child.effectCount).toBe(1)

    data.value.cls = 'b'
    await nextTick()
    expect(host.innerHTML).toBe('<span class="b">1</span>')
    expect(events).toEqual(['bu', 'u'])
    expect(child.effectCount).toBe(2)

    data.value.cls = 'c'
    await nextTick()
    expect(host.innerHTML).toBe('<span class="c">1</span>')
    expect(events).toEqual(['bu', 'u', 'bu', 'u'])
  })

  test('tracks in-place mutation when a fallthrough listener changes to a reactive array', async () => {
    const seen: string[] = []
    const first = () => seen.push('first')
    const data = ref<any>({
      handler: first,
      list: [() => seen.push('a')],
    })
    const Child = compile(`<template><button>x</button></template>`, data)
    const App = compile(
      `<script setup vapor>
        const Child = _components.Child
        const data = _data
      </script>
      <template>
        <Child :onClick="data.handler" />
      </template>`,
      data,
      { Child },
    )
    const { host } = define(App).render()
    const button = host.querySelector('button')!
    button.click()
    expect(seen).toEqual(['first'])

    data.value.handler = data.value.list
    await nextTick()
    button.click()
    expect(seen).toEqual(['first', 'a'])

    data.value.list[0] = () => seen.push('b')
    await nextTick()
    button.click()
    expect(seen).toEqual(['first', 'a', 'b'])
  })

  test('creates no fallthrough effect for v-once and constant-factory attrs even with non-direct roots', async () => {
    const data = ref({ n: 1, show: true })
    const Child = compile(
      `<script setup vapor>
        defineProps(['n'])
        const show = _data
      </script>
      <template>
        <span v-if="show.show">{{ n }}</span>
      </template>`,
      data,
    )
    const OnceApp = compile(
      `<script setup vapor>
        const Child = _components.Child
        const data = _data
      </script>
      <template>
        <Child v-once :n="data.n" class="fixed" />
      </template>`,
      data,
      { Child },
    )
    const onceRes = define(OnceApp).render()
    const onceChild = onceRes.instance!.block as any
    // Only the v-if and the text interpolation.
    expect(onceChild.effectCount).toBe(2)
    expect(onceRes.host.innerHTML).toBe('<span class="fixed">1</span>')
    onceRes.app.unmount()

    const ConstApp = compile(
      `<script setup vapor>
        const Child = _components.Child
        const getVal = () => 42
      </script>
      <template>
        <Child :n="getVal()" class="fixed" />
      </template>`,
      data,
      { Child },
    )
    const constRes = define(ConstApp).render()
    const constChild = constRes.instance!.block as any
    expect(constChild.effectCount).toBe(2)
    expect(constRes.host.innerHTML).toBe('<span class="fixed">42</span>')
  })

  test('flushes deferred fallthrough update when a paused scope resumes', async () => {
    const data = ref({ n: 1, cls: 'a' })
    const Child = compile(
      `<script setup vapor>
        defineProps(['n'])
      </script>
      <template>
        <span>{{ n }}</span>
      </template>`,
      data,
    )
    const App = compile(
      `<script setup vapor>
        const Child = _components.Child
        const data = _data
      </script>
      <template>
        <Child :n="data.n" :class="data.cls" />
      </template>`,
      data,
      { Child },
    )
    const { host, instance } = define(App).render()
    const child = instance!.block as any
    expect(host.innerHTML).toBe('<span class="a">1</span>')

    child.scope.pause()
    data.value.cls = 'b'
    await nextTick()
    expect(host.innerHTML).toBe('<span class="a">1</span>')

    child.scope.resume()
    await nextTick()
    expect(host.innerHTML).toBe('<span class="b">1</span>')
  })

  test('defers fallthrough effect for dynamic-key v-bind until attrs change', async () => {
    const data = shallowRef<Record<string, unknown>>({ n: 1 })
    const Child = compile(
      `<script setup vapor>
        defineProps(['n'])
      </script>
      <template>
        <span>{{ n }}</span>
      </template>`,
      data,
    )
    const App = compile(
      `<script setup vapor>
        const Child = _components.Child
        const data = _data
      </script>
      <template>
        <Child v-bind="data" />
      </template>`,
      data,
      { Child },
    )
    const { host, instance, app } = define(App).render()
    const child = instance!.block as any
    expect(host.innerHTML).toBe('<span>1</span>')
    // Only the text interpolation effect.
    expect(child.effectCount).toBe(1)

    // Declared prop updates keep fallthrough deferred
    data.value = { n: 2 }
    await nextTick()
    expect(host.innerHTML).toBe('<span>2</span>')
    expect(child.effectCount).toBe(1)

    // Adding an attr activates the fallthrough effect
    data.value = { n: 2, title: 'hi' }
    await nextTick()
    expect(host.innerHTML).toBe('<span title="hi">2</span>')
    expect(child.effectCount).toBe(2)

    // Subsequent attr updates and removals continue through the active effect
    data.value = { n: 2, title: 'bye' }
    await nextTick()
    expect(host.innerHTML).toBe('<span title="bye">2</span>')
    expect(child.effectCount).toBe(2)

    data.value = { n: 2 }
    await nextTick()
    expect(host.innerHTML).toBe('<span>2</span>')
    app.unmount()

    // Also works when the child reads no props (propsDeps is undefined)
    const StaticChild = compile(
      `<template><span>static</span></template>`,
      data,
    )
    const StaticApp = compile(
      `<script setup vapor>
        const Child = _components.StaticChild
        const data = _data
      </script>
      <template>
        <Child v-bind="data" />
      </template>`,
      data,
      { StaticChild },
    )
    data.value = {}
    const staticRes = define(StaticApp).render()
    const staticChild = staticRes.instance!.block as any
    expect(staticRes.host.innerHTML).toBe('<span>static</span>')
    expect(staticChild.effectCount).toBe(0)
    expect(staticChild.propsDeps).toBeUndefined()

    data.value = { title: 'added' }
    await nextTick()
    expect(staticRes.host.innerHTML).toBe('<span title="added">static</span>')
    expect(staticChild.effectCount).toBe(1)

    data.value = {}
    await nextTick()
    expect(staticRes.host.innerHTML).toBe('<span>static</span>')
    staticRes.app.unmount()
  })

  test('defers fallthrough effect on single-root wrapper components', async () => {
    const data = ref({ label: 'one', cls: 'btn' })
    const BaseButton = compile(
      `<script setup vapor>
        defineProps(['text'])
      </script>
      <template>
        <button>{{ text }}</button>
      </template>`,
      data,
    )
    const Button = compile(
      `<script setup vapor>
        defineProps(['label'])
        const BaseButton = _components.BaseButton
      </script>
      <template>
        <BaseButton :text="label" />
      </template>`,
      data,
      { BaseButton },
    )
    const App = compile(
      `<script setup vapor>
        const Button = _components.Button
        const data = _data
      </script>
      <template>
        <Button :label="data.label" :class="data.cls" />
      </template>`,
      data,
      { Button },
    )
    const { host, instance, app } = define(App).render()
    const button = instance!.block as any
    const baseButton = button.block as any
    expect(host.innerHTML).toBe('<button class="btn">one</button>')
    // Only the text interpolation effect on BaseButton.
    expect(baseButton.effectCount).toBe(1)

    // Prop-only update does not activate fallthrough effect on BaseButton
    data.value.label = 'two'
    await nextTick()
    expect(host.innerHTML).toBe('<button class="btn">two</button>')
    expect(baseButton.effectCount).toBe(1)

    // Attr update activates BaseButton fallthrough effect
    data.value.cls = 'btn active'
    await nextTick()
    expect(host.innerHTML).toBe('<button class="btn active">two</button>')
    expect(baseButton.effectCount).toBe(2)

    data.value.cls = 'btn'
    await nextTick()
    expect(host.innerHTML).toBe('<button class="btn">two</button>')
    app.unmount()

    // All-static wrapper creates no fallthrough effect on BaseButton even with non-direct root
    const BranchBase = compile(
      `<script setup vapor>
        defineProps(['text'])
        const show = _data
      </script>
      <template>
        <button v-if="show.label">{{ text }}</button>
      </template>`,
      data,
    )
    const BranchButton = compile(
      `<script setup vapor>
        defineProps(['label'])
        const BaseButton = _components.BranchBase
      </script>
      <template>
        <BaseButton :text="label" />
      </template>`,
      data,
      { BranchBase },
    )
    const StaticApp = compile(
      `<script setup vapor>
        const Button = _components.BranchButton
      </script>
      <template>
        <Button label="fixed" class="btn" />
      </template>`,
      data,
      { BranchButton },
    )
    const staticRes = define(StaticApp).render()
    const staticBase = (staticRes.instance!.block as any).block as any
    expect(staticRes.host.innerHTML).toBe('<button class="btn">fixed</button>')
    // Only the v-if and text interpolation effects.
    expect(staticBase.effectCount).toBe(2)
    staticRes.app.unmount()
  })

  test('creates no fallthrough effect for v-once with v-bind even with non-direct roots', () => {
    const show = ref(true)
    const data = shallowRef<Record<string, unknown>>({ n: 1, class: 'fixed' })
    const Child = compile(
      `<script setup vapor>
        defineProps(['n'])
        const show = _data
      </script>
      <template>
        <span v-if="show">{{ n }}</span>
      </template>`,
      show,
    )
    const App = compile(
      `<script setup vapor>
        const Child = _components.Child
        const data = _data
      </script>
      <template>
        <Child v-once v-bind="data" />
      </template>`,
      data,
      { Child },
    )
    const res1 = define(App).render()
    const child1 = res1.instance!.block as any
    expect(res1.host.innerHTML).toBe('<span class="fixed">1</span>')
    // Only the v-if and text interpolation effects.
    expect(child1.effectCount).toBe(2)
    res1.app.unmount()

    data.value = { n: 2 }
    const res2 = define(App).render()
    const child2 = res2.instance!.block as any
    expect(res2.host.innerHTML).toBe('<span>2</span>')
    expect(child2.effectCount).toBe(2)
    res2.app.unmount()
  })

  test('empty props array keeps reactive props proxy and patches fallthrough attrs with vdom parity', async () => {
    const snapshots: Record<'vdom' | 'vapor', string[]> = {
      vdom: [],
      vapor: [],
    }
    await renderParity(
      {
        Empty: `<script setup>
          import { isReactive } from 'vue'
          const props = defineProps([])
          const emit = defineEmits(['ping'])
          const reactive = isReactive(props)
        </script>
        <template><i @click="emit('ping')">{{ reactive }}</i></template>`,
        App: `<template>
          <components.Empty :data-a="data.a" :data-b="data.b" @ping="data.hits++" />
          <components.Empty v-bind="data.dyn" />
        </template>`,
      },
      () =>
        ref({
          a: '1',
          b: '2',
          hits: 0,
          dyn: { 'data-x': 'x', 'data-y': 'yes' } as Record<string, any>,
        }),
      async (data, root, mode) => {
        snapshots[mode].push(root.innerHTML)
        root.querySelector('i')!.click()
        data.value.a = '3'
        data.value.dyn = { 'data-x': 'y' }
        await nextTick()
        snapshots[mode].push(`${root.innerHTML}|${data.value.hits}`)
        data.value.dyn = {}
        await nextTick()
        snapshots[mode].push(root.innerHTML)
      },
    )
    expect(snapshots.vapor).toEqual(snapshots.vdom)
    expect(snapshots.vapor).toEqual([
      '<i data-a="1" data-b="2">true</i><i data-x="x" data-y="yes">true</i>',
      '<i data-a="3" data-b="2">true</i><i data-x="y">true</i>|1',
      '<i data-a="3" data-b="2">true</i><i>true</i>',
    ])
  })

  test('updates fallthrough attrs when reserved props or emits trigger in-place propsValues patching', async () => {
    const snapshots: Record<'vdom' | 'vapor', string[]> = {
      vdom: [],
      vapor: [],
    }
    await renderParity(
      {
        Leaf: `<script setup>defineEmits(['ping'])</script>
          <template><p>ok</p></template>`,
        App: `<template>
          <components.Leaf :data-n="data.n" @ping="() => {}" />
          <components.Leaf key="k" :data-n="data.n" />
        </template>`,
      },
      () => ref({ n: 1 }),
      async (data, root, mode) => {
        snapshots[mode].push(root.innerHTML)
        data.value.n = 2
        await nextTick()
        snapshots[mode].push(root.innerHTML)
      },
    )
    expect(snapshots.vapor).toEqual(snapshots.vdom)
    expect(snapshots.vapor).toEqual([
      '<p data-n="1">ok</p><p data-n="1">ok</p>',
      '<p data-n="2">ok</p><p data-n="2">ok</p>',
    ])
  })

  test('merges fallthrough class on HTML and SVG roots with vdom parity', async () => {
    const snapshots: Record<'vdom' | 'vapor', string[]> = {
      vdom: [],
      vapor: [],
    }
    await renderParity(
      {
        HtmlLeaf: `<template><i class="own">h</i></template>`,
        SvgLeaf: `<template><g class="own" /></template>`,
        App: `<template>
          <components.HtmlLeaf :class="data.cls" />
          <svg><components.SvgLeaf :class="data.cls" /></svg>
        </template>`,
      },
      () => ref<any>({ cls: 'ft' }),
      async (data, root, mode) => {
        snapshots[mode].push(root.innerHTML)
        data.value.cls = 'ft2'
        await nextTick()
        snapshots[mode].push(root.innerHTML)
        data.value.cls = null
        await nextTick()
        snapshots[mode].push(root.innerHTML)
      },
    )
    expect(snapshots.vapor).toEqual(snapshots.vdom)
    expect(snapshots.vapor).toEqual([
      '<i class="own ft">h</i><svg><g class="own ft"></g></svg>',
      '<i class="own ft2">h</i><svg><g class="own ft2"></g></svg>',
      '<i class="own">h</i><svg><g class="own"></g></svg>',
    ])
  })

  test.each(['{{ data.msg }}', '<span>{{ data.msg }}</span>'])(
    'preserves v-html fallthrough when a v-if root updates %s',
    async content => {
      const data = ref({ show: true, msg: 'child', html: '<b>parent</b>' })
      const Child = compile(
        `<template><div v-if="data.show">${content}</div></template>`,
        data,
      )
      const App = compile(
        `<template><components.Child v-html="data.html" /></template>`,
        data,
        { Child },
      )
      const { host } = define(App).render()
      expect(host.innerHTML).toBe('<div><b>parent</b></div>')

      data.value.msg = 'updated'
      await nextTick()
      expect(host.innerHTML).toBe('<div><b>parent</b></div>')

      data.value.show = false
      await nextTick()
      data.value.show = true
      await nextTick()
      expect(stripAnchors(host.innerHTML)).toBe('<div><b>parent</b></div>')

      data.value.msg = 'again'
      await nextTick()
      expect(stripAnchors(host.innerHTML)).toBe('<div><b>parent</b></div>')
    },
  )

  test.each(['{{ data.msg }}', '<span>{{ data.msg }}</span>'])(
    'preserves v-text fallthrough when a v-if root updates %s',
    async content => {
      const data = ref({ show: true, msg: 'child', txt: 'parent' })
      const Child = compile(
        `<template><div v-if="data.show">${content}</div></template>`,
        data,
      )
      const App = compile(
        `<template><components.Child v-text="data.txt" /></template>`,
        data,
        { Child },
      )
      const { host } = define(App).render()
      expect(host.innerHTML).toBe('<div>parent</div>')

      data.value.msg = 'updated'
      await nextTick()
      expect(host.innerHTML).toBe('<div>parent</div>')
    },
  )
})
