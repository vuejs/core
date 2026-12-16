import {
  VaporKeepAlive,
  child,
  createComponent,
  createDynamicComponent,
  createFor,
  createIf,
  createSlot,
  createTemplateRefSetter,
  defineVaporAsyncComponent,
  defineVaporComponent,
  delegateEvents,
  insert,
  renderEffect,
  setStaticTemplateRef,
  setTemplateRefBinding,
  template,
} from '../../src'
import {
  compile,
  makeRender,
  renderParity,
  runtimeDom,
  runtimeVapor,
} from '../_utils'
import {
  type ShallowRef,
  computed,
  currentInstance,
  defineAsyncComponent,
  nextTick,
  reactive,
  ref,
  shallowRef,
  useTemplateRef,
  watchEffect,
} from '@vue/runtime-dom'
import { setElementText, setText } from '../../src/dom/prop'
import type { VaporComponent } from '../../src/component'

const define = makeRender()
const timeout = (n: number = 0) => new Promise(r => setTimeout(r, n))

describe('api: template ref', () => {
  test('string ref mount', () => {
    const t0 = template('<div ref="refKey"></div>')
    const el = ref(null)
    const { render } = define({
      setup() {
        return {
          refKey: el,
        }
      },
      render() {
        const n0 = t0()
        createTemplateRefSetter()(n0 as Element, 'refKey')
        return n0
      },
    })

    const { host } = render()
    expect(el.value).toBe(host.children[0])
  })

  test('static string ref helper mount', () => {
    const t0 = template('<div ref="refKey"></div>')
    const el = ref(null)
    const { render } = define({
      setup() {
        return {
          refKey: el,
        }
      },
      render() {
        const n0 = t0()
        setStaticTemplateRef(n0 as Element, 'refKey')
        return n0
      },
    })

    const { host } = render()
    expect(el.value).toBe(host.children[0])
  })

  it('string ref update', async () => {
    const t0 = template('<div></div>')
    const fooEl = ref(null)
    const barEl = ref(null)
    const refKey = ref('foo')

    const { render } = define({
      setup() {
        return {
          foo: fooEl,
          bar: barEl,
        }
      },
      render() {
        const n0 = t0()
        const setRef = createTemplateRefSetter()
        renderEffect(() => {
          setRef(n0 as Element, refKey.value)
        })
        return n0
      },
    })
    const { host } = render()
    expect(fooEl.value).toBe(host.children[0])
    expect(barEl.value).toBe(null)

    refKey.value = 'bar'
    await nextTick()
    expect(barEl.value).toBe(host.children[0])
    expect(fooEl.value).toBe(null)
  })

  it('string ref binding update', async () => {
    const t0 = template('<div></div>')
    const fooEl = ref(null)
    const barEl = ref(null)
    const refKey = ref('foo')

    const { render } = define({
      setup() {
        return {
          foo: fooEl,
          bar: barEl,
        }
      },
      render() {
        const n0 = t0()
        setTemplateRefBinding(n0 as Element, () => refKey.value)
        return n0
      },
    })
    const { host } = render()
    expect(fooEl.value).toBe(host.children[0])
    expect(barEl.value).toBe(null)

    refKey.value = 'bar'
    await nextTick()
    expect(barEl.value).toBe(host.children[0])
    expect(fooEl.value).toBe(null)
  })

  it('dynamic component ref binding keeps a stable update hook', async () => {
    const Child = defineVaporComponent({
      setup() {
        return template('<div>child</div>')()
      },
    })
    const fooEl = ref(null)
    const barEl = ref(null)
    const refKey = ref('foo')
    let frag: any

    const { render } = define({
      setup() {
        return {
          foo: fooEl,
          bar: barEl,
        }
      },
      render() {
        const n0 = createDynamicComponent(() => Child) as any
        frag = n0
        setTemplateRefBinding(n0, () => refKey.value)
        return n0
      },
    })
    render()
    const updateHook = frag.u![0]

    expect(frag.u).toHaveLength(1)

    refKey.value = 'bar'
    await nextTick()

    expect(frag.u).toHaveLength(1)
    expect(frag.u![0]).toBe(updateHook)
    expect(fooEl.value).toBe(null)
    expect(barEl.value).not.toBe(null)
  })

  it('dynamic component ref binding handles component and ref key switching together', async () => {
    const One = defineVaporComponent({
      setup(_, { expose }) {
        expose({ name: 'one' })
        return template('<div>one</div>')()
      },
    })
    const Two = defineVaporComponent({
      setup(_, { expose }) {
        expose({ name: 'two' })
        return template('<div>two</div>')()
      },
    })

    const views = [One, Two]
    const view = ref(0)
    const refKey = ref<'foo' | 'bar'>('foo')
    const foo = ref<any>(null)
    const bar = ref<any>(null)

    const { render } = define({
      setup() {
        return { foo, bar }
      },
      render() {
        const n0 = createDynamicComponent(() => views[view.value]) as any
        setTemplateRefBinding(n0, () => refKey.value)
        return n0
      },
    })

    render()
    expect(foo.value).toMatchObject({ name: 'one' })
    expect(bar.value).toBe(null)

    view.value = 1
    refKey.value = 'bar'
    await nextTick()

    expect(foo.value).toBe(null)
    expect(bar.value).toMatchObject({ name: 'two' })
  })

  it('dynamic ref can be null or undefined without warning', async () => {
    const t0 = template('<div></div>')
    const el = ref(null)
    const refKey = ref<any>('foo')

    const { render } = define({
      setup() {
        return {
          foo: el,
        }
      },
      render() {
        const n0 = t0()
        const setRef = createTemplateRefSetter()
        renderEffect(() => {
          setRef(n0 as Element, refKey.value)
        })
        return n0
      },
    })

    const { host } = render()
    expect(el.value).toBe(host.children[0])

    refKey.value = null
    await nextTick()
    expect(el.value).toBe(null)
    expect('Invalid template ref type:').not.toHaveBeenWarned()

    refKey.value = 'foo'
    await nextTick()
    expect(el.value).toBe(host.children[0])

    refKey.value = undefined
    await nextTick()
    expect(el.value).toBe(null)
    expect('Invalid template ref type:').not.toHaveBeenWarned()
  })

  it('dynamic direct refs with ref_keys clear the old ref', async () => {
    const t0 = template('<div></div>')
    const refKey = ref<'foo' | 'bar'>('foo')
    let tRefs!: Record<'foo' | 'bar', ShallowRef>

    const { render } = define({
      setup() {
        tRefs = {
          foo: useTemplateRef('foo'),
          bar: useTemplateRef('bar'),
        }
      },
      render() {
        const n0 = t0()
        const setRef = createTemplateRefSetter()
        renderEffect(() => {
          const key = refKey.value
          setRef(n0 as Element, tRefs[key], false, key)
        })
        return n0
      },
    })
    const { host } = render()
    expect(tRefs.foo.value).toBe(host.children[0])
    expect(tRefs.bar.value).toBe(null)

    refKey.value = 'bar'
    await nextTick()

    expect(tRefs.foo.value).toBe(null)
    expect(tRefs.bar.value).toBe(host.children[0])
  })

  it('string ref unmount', async () => {
    const t0 = template('<div></div>')
    const el = ref(null)
    const toggle = ref(true)

    const { render } = define({
      setup() {
        return {
          refKey: el,
        }
      },
      render() {
        const setRef = createTemplateRefSetter()
        const n0 = createIf(
          () => toggle.value,
          () => {
            const n1 = t0()
            setRef(n1 as Element, 'refKey')
            return n1
          },
        )
        return n0
      },
    })
    const { host } = render()
    expect(el.value).toBe(host.children[0])

    toggle.value = false
    await nextTick()
    expect(el.value).toBe(null)
  })

  it('function ref mount', () => {
    const fn = vi.fn()
    const t0 = template('<div></div>')
    const { render } = define({
      render() {
        const n0 = t0()
        createTemplateRefSetter()(n0 as Element, fn)
        return n0
      },
    })

    const { host } = render()
    expect(fn.mock.calls[0][0]).toBe(host.children[0])
  })

  it('function ref update', async () => {
    const fn1 = vi.fn()
    const fn2 = vi.fn()
    const fn = ref(fn1)

    const t0 = template('<div></div>')
    const { render } = define({
      render() {
        const n0 = t0()
        const setRef = createTemplateRefSetter()
        renderEffect(() => {
          setRef(n0 as Element, fn.value)
        })
        return n0
      },
    })

    const { host } = render()

    expect(fn1.mock.calls).toHaveLength(1)
    expect(fn1.mock.calls[0][0]).toBe(host.children[0])
    expect(fn2.mock.calls).toHaveLength(0)

    fn.value = fn2
    await nextTick()
    expect(fn1.mock.calls).toHaveLength(1)
    expect(fn2.mock.calls).toHaveLength(1)
    expect(fn2.mock.calls[0][0]).toBe(host.children[0])
  })

  it('function ref binding update', async () => {
    const fn1 = vi.fn()
    const fn2 = vi.fn()
    const fn = ref(fn1)

    const t0 = template('<div></div>')
    const { render } = define({
      render() {
        const n0 = t0()
        setTemplateRefBinding(n0 as Element, () => fn.value)
        return n0
      },
    })

    const { host } = render()

    expect(fn1.mock.calls).toHaveLength(1)
    expect(fn1.mock.calls[0][0]).toBe(host.children[0])
    expect(fn2.mock.calls).toHaveLength(0)

    fn.value = fn2
    await nextTick()
    expect(fn1.mock.calls).toHaveLength(1)
    expect(fn2.mock.calls).toHaveLength(1)
    expect(fn2.mock.calls[0][0]).toBe(host.children[0])
  })

  it('function ref unmount', async () => {
    const fn = vi.fn()
    const toggle = ref(true)

    const t0 = template('<div></div>')
    const { render } = define({
      render() {
        const setRef = createTemplateRefSetter()
        const n0 = createIf(
          () => toggle.value,
          () => {
            const n1 = t0()
            setRef(n1 as Element, fn)
            return n1
          },
        )
        return n0
      },
    })
    const { host } = render()
    expect(fn.mock.calls[0][0]).toBe(host.children[0])
    toggle.value = false
    await nextTick()
    expect(fn.mock.calls[1][0]).toBe(null)
  })

  test('useTemplateRef mount', () => {
    const t0 = template('<div ref="refKey"></div>')
    let r
    let n
    const { render } = define({
      setup() {
        r = useTemplateRef('foo')
        n = t0()
        createTemplateRefSetter()(n as Element, 'foo')
        return n
      },
    })

    const { host } = render()
    expect(r!.value).toBe(host.children[0])
  })

  test('useTemplateRef update', async () => {
    const t0 = template('<div></div>')
    let fooEl: ShallowRef
    let barEl: ShallowRef
    const refKey = ref('foo')

    const { render } = define({
      setup() {
        return {
          foo: shallowRef(fooEl),
          bar: shallowRef(barEl),
        }
      },
      render() {
        fooEl = useTemplateRef('foo')
        barEl = useTemplateRef('bar')
        const n0 = t0()
        const setRef = createTemplateRefSetter()
        renderEffect(() => {
          setRef(n0 as Element, refKey.value)
        })
        return n0
      },
    })
    const { host } = render()
    expect(fooEl!.value).toBe(host.children[0])
    expect(barEl!.value).toBe(null)

    refKey.value = 'bar'
    await nextTick()
    expect(barEl!.value).toBe(host.children[0])
    expect(fooEl!.value).toBe(null)
  })

  it('should work with direct reactive property', () => {
    const state = reactive({
      refKey: null,
    })

    const t0 = template('<div></div>')
    const { render } = define({
      setup() {
        return state
      },
      render() {
        const n0 = t0()
        createTemplateRefSetter()(n0 as Element, 'refKey')
        return n0
      },
    })
    const { host } = render()
    expect(state.refKey).toBe(host.children[0])
    expect('Template ref "refKey" used on a non-ref value').toHaveBeenWarned()
  })

  test('multiple root refs', () => {
    const refKey1 = ref(null)
    const refKey2 = ref(null)
    const refKey3 = ref(null)

    const t0 = template('<div></div>')
    const t1 = template('<div></div>')
    const t2 = template('<div></div>')
    const { render } = define({
      setup() {
        return {
          refKey1,
          refKey2,
          refKey3,
        }
      },
      render() {
        const n0 = t0()
        const n1 = t1()
        const n2 = t2()
        createTemplateRefSetter()(n0 as Element, 'refKey1')
        createTemplateRefSetter()(n1 as Element, 'refKey2')
        createTemplateRefSetter()(n2 as Element, 'refKey3')
        return [n0, n1, n2]
      },
    })
    const { host } = render()
    // Note: toBe Condition is different from core test case
    // Core test case is expecting refKey1.value to be host.children[1]
    expect(refKey1.value).toBe(host.children[0])
    expect(refKey2.value).toBe(host.children[1])
    expect(refKey3.value).toBe(host.children[2])
  })

  // #1505
  test('reactive template ref in the same template', async () => {
    const t0 = template('<div id="foo"></div>')
    const el = ref<HTMLElement>()
    const { render } = define({
      render() {
        const n0 = t0()
        createTemplateRefSetter()(n0 as Element, el)
        renderEffect(() => {
          setElementText(n0, el.value && el.value.getAttribute('id'))
        })
        return n0
      },
    })

    const { host } = render()
    // ref not ready on first render, but should queue an update immediately
    expect(host.innerHTML).toBe(`<div id="foo"></div>`)
    await nextTick()
    // ref should be updated
    expect(host.innerHTML).toBe(`<div id="foo">foo</div>`)
  })

  // #1834
  test('exchange refs', async () => {
    const refToggle = ref(false)
    const spy = vi.fn()

    const t0 = template('<p></p>')
    const t1 = template('<i></i>')
    const { render } = define({
      render() {
        const instance = currentInstance!
        const n0 = t0()
        const n1 = t1()
        const setRef = createTemplateRefSetter()
        renderEffect(() => {
          setRef(n0 as Element, refToggle.value ? 'foo' : 'bar')
        })
        renderEffect(() => {
          setRef(n1 as Element, refToggle.value ? 'bar' : 'foo')
        })
        watchEffect(
          () => {
            refToggle.value
            spy(
              (instance.refs.foo as HTMLElement).tagName,
              (instance.refs.bar as HTMLElement).tagName,
            )
          },
          {
            flush: 'post',
          },
        )
        return [n0, n1]
      },
    })

    render()

    expect(spy.mock.calls[0][0]).toBe('I')
    expect(spy.mock.calls[0][1]).toBe('P')
    refToggle.value = true
    await nextTick()
    expect(spy.mock.calls[1][0]).toBe('P')
    expect(spy.mock.calls[1][1]).toBe('I')
  })

  // #1789
  test('toggle the same ref to different elements', async () => {
    const refToggle = ref(false)
    const spy = vi.fn()

    const t0 = template('<p></p>')
    const t1 = template('<i></i>')
    const { render } = define({
      render() {
        const instance = currentInstance!
        const setRef = createTemplateRefSetter()
        const n0 = createIf(
          () => refToggle.value,
          () => {
            const n1 = t0()
            setRef(n1 as Element, 'foo')
            return n1
          },
          () => {
            const n1 = t1()
            setRef(n1 as Element, 'foo')
            return n1
          },
        )
        watchEffect(
          () => {
            refToggle.value
            spy((instance.refs.foo as HTMLElement).tagName)
          },
          {
            flush: 'post',
          },
        )
        return [n0]
      },
    })

    render()

    expect(spy.mock.calls[0][0]).toBe('I')
    refToggle.value = true
    await nextTick()
    expect(spy.mock.calls[1][0]).toBe('P')
  })

  // compiled output of v-for + template ref
  test('ref in v-for', async () => {
    const show = ref(true)
    const list = reactive([1, 2, 3])
    const listRefs = ref([])
    const mapRefs = () => listRefs.value.map((n: HTMLElement) => n.innerHTML)

    const t0 = template('<ul></ul>')
    const t1 = template('<li></li>')
    const { render } = define({
      render() {
        const setRef = createTemplateRefSetter()
        const n0 = createIf(
          () => show.value,
          () => {
            const n1 = t0()
            const n2 = createFor(
              () => list,
              item => {
                const n1 = t1()
                setRef(n1 as Element, listRefs, true)
                renderEffect(() => {
                  setElementText(n1, item.value)
                })
                return n1
              },
            )
            insert(n2, n1 as ParentNode)
            return n1
          },
        )
        return n0
      },
    })
    render()

    expect(mapRefs()).toMatchObject(['1', '2', '3'])

    list.push(4)
    await nextTick()
    expect(mapRefs()).toMatchObject(['1', '2', '3', '4'])

    list.shift()
    await nextTick()
    expect(mapRefs()).toMatchObject(['2', '3', '4'])

    show.value = !show.value
    await nextTick()

    expect(mapRefs()).toMatchObject([])

    show.value = !show.value
    await nextTick()
    expect(mapRefs()).toMatchObject(['2', '3', '4'])
  })

  test('named ref in v-for', async () => {
    const show = ref(true)
    const list = reactive([1, 2, 3])
    const listRefs = ref([])
    const mapRefs = () => listRefs.value.map((n: HTMLElement) => n.innerHTML)

    const t0 = template('<ul></ul>')
    const t1 = template('<li></li>')
    const { render } = define({
      setup() {
        return { listRefs }
      },
      render() {
        const setRef = createTemplateRefSetter()
        const n0 = createIf(
          () => show.value,
          () => {
            const n1 = t0()
            const n2 = createFor(
              () => list,
              item => {
                const n1 = t1()
                setRef(n1 as Element, 'listRefs', true)
                renderEffect(() => {
                  setElementText(n1, item.value)
                })
                return n1
              },
            )
            insert(n2, n1 as ParentNode)
            return n1
          },
        )
        return n0
      },
    })
    render()

    expect(mapRefs()).toMatchObject(['1', '2', '3'])

    list.push(4)
    await nextTick()
    expect(mapRefs()).toMatchObject(['1', '2', '3', '4'])

    list.shift()
    await nextTick()
    expect(mapRefs()).toMatchObject(['2', '3', '4'])

    show.value = !show.value
    await nextTick()

    expect(mapRefs()).toMatchObject([])

    show.value = !show.value
    await nextTick()
    expect(mapRefs()).toMatchObject(['2', '3', '4'])
  })

  // #6697 v-for ref behaves differently under production and development
  test('named ref in v-for , should be responsive when rendering', async () => {
    const list = ref([1, 2, 3])
    const listRefs = ref([])

    const t0 = template('<div><div></div><ul></ul></div>')
    const t1 = template('<li></li>')
    const { render } = define({
      setup() {
        return { listRefs }
      },
      render() {
        const n0 = t0()
        const n1 = n0.firstChild
        const n2 = n1!.nextSibling!
        const setRef = createTemplateRefSetter()
        const n3 = createFor(
          () => list.value,
          item => {
            const n4 = t1()
            setRef(n4 as Element, 'listRefs', true)
            renderEffect(() => {
              setElementText(n4, item.value)
            })
            return n4
          },
        )
        insert(n3, n2 as unknown as ParentNode)
        renderEffect(() => {
          setElementText(n1!, String(listRefs.value))
        })
        return n0
      },
    })

    const { host } = render()

    await nextTick()
    expect(String(listRefs.value)).toBe(
      '[object HTMLLIElement],[object HTMLLIElement],[object HTMLLIElement]',
    )
    expect(host.innerHTML).toBe(
      '<div><div>[object HTMLLIElement],[object HTMLLIElement],[object HTMLLIElement]</div><ul><li>1</li><li>2</li><li>3</li><!--for--></ul></div>',
    )

    list.value.splice(0, 1)
    await nextTick()
    expect(String(listRefs.value)).toBe(
      '[object HTMLLIElement],[object HTMLLIElement]',
    )
    expect(host.innerHTML).toBe(
      '<div><div>[object HTMLLIElement],[object HTMLLIElement]</div><ul><li>2</li><li>3</li><!--for--></ul></div>',
    )
  })

  test('string ref inside slots', () => {
    const { component: Child } = define({
      setup() {
        return createSlot('default')
      },
    })

    const r = ref()
    let n

    const { render } = define({
      setup() {
        return {
          foo: r,
        }
      },
      render() {
        const setRef = createTemplateRefSetter()
        const n0 = createComponent(Child, null, {
          default: () => {
            n = document.createElement('div')
            setRef(n, 'foo')
            return n
          },
        })
        return n0
      },
    })

    render()
    expect(r.value).toBe(n)
  })

  test('dynamic string ref binding inside slots', () => {
    let childInstance: any
    const { component: Child } = define({
      setup() {
        childInstance = currentInstance
        return createSlot('default')
      },
    })

    const r = ref()
    const refName = ref('foo')
    let n

    const { render } = define({
      setup() {
        return {
          foo: r,
        }
      },
      render() {
        const n0 = createComponent(Child, null, {
          default: () => {
            n = document.createElement('div')
            // no owner setter threaded in: the helper resolves the ref owner
            // itself via getScopeOwner()
            setTemplateRefBinding(n, () => refName.value)
            return n
          },
        })
        return n0
      },
    })

    render()
    expect(r.value).toBe(n)
    expect(childInstance.refs.foo).toBeUndefined()
  })

  test('inline ref inside slots', () => {
    const { component: Child } = define({
      setup() {
        return createSlot('default')
      },
    })

    const r = ref()
    let n

    const { render } = define({
      setup() {
        const setRef = createTemplateRefSetter()
        const n0 = createComponent(Child, null, {
          default: () => {
            n = document.createElement('div')
            setRef(n, r)
            return n
          },
        })
        return n0
      },
    })

    render()
    expect(r.value).toBe(n)
  })

  test('useTemplateRef ref inside slots', () => {
    const { component: Child } = define({
      setup() {
        return createSlot('default')
      },
    })

    let r: ShallowRef
    let n

    const { render } = define({
      setup() {
        r = useTemplateRef('foo')
        const setRef = createTemplateRefSetter()
        const n0 = createComponent(Child, null, {
          default: () => {
            n = document.createElement('div')
            setRef(n, 'foo')
            return n
          },
        })
        return n0
      },
    })

    render()
    expect(r!.value).toBe(n)
  })

  // Compiled counterparts of the hand-written slot cases above: these exercise
  // the real codegen path, where the ref owner is resolved at runtime by
  // getScopeOwner() rather than threaded in from the owner's render scope.
  test('compiled static ref inside slots binds to the owner', () => {
    const data = ref(0)
    const Child = compile(`<template><slot /></template>`, data)
    const Parent = compile(
      `<template>
        <components.Child><div ref="foo">slotted</div></components.Child>
      </template>`,
      data,
      { Child },
    )

    const { instance, host } = define(Parent).render()
    const el = host.querySelector('div')
    expect(el).not.toBe(null)
    expect((instance as any).refs.foo).toBe(el)
  })

  test('compiled dynamic ref inside slots binds to the owner', async () => {
    const data = ref({ name: 'foo' })
    const Child = compile(`<template><slot /></template>`, data)
    const Parent = compile(
      `<template>
        <components.Child><div :ref="data.name">slotted</div></components.Child>
      </template>`,
      data,
      { Child },
    )

    const { instance, host } = define(Parent).render()
    const el = host.querySelector('div')
    const refs = (instance as any).refs
    expect(refs.foo).toBe(el)

    data.value = { name: 'bar' }
    await nextTick()
    expect(refs.foo).toBe(null)
    expect(refs.bar).toBe(el)
  })

  test('work with dynamic component', async () => {
    const Child = defineVaporComponent({
      setup(_, { expose }) {
        const msg = ref('one')
        expose({ setMsg: (m: string) => (msg.value = m) })
        const n0 = template(`<div> </div>`)() as any
        const x0 = child(n0) as any
        renderEffect(() => setText(x0, msg.value))
        return n0
      },
    })

    const views: Record<string, VaporComponent> = { child: Child }
    const view = ref('child')
    const refKey = ref<any>(null)

    const { html } = define({
      setup() {
        const setRef = createTemplateRefSetter()
        const n0 = createDynamicComponent(() => views[view.value]) as any
        setRef(n0, refKey)
        return n0
      },
    }).render()

    expect(html()).toBe('<div>one</div><!--dynamic-component-->')
    expect(refKey.value).toBeDefined()

    refKey.value.setMsg('changed')
    await nextTick()
    expect(html()).toBe('<div>changed</div><!--dynamic-component-->')
  })

  test('component static ref updates after async resolve', async () => {
    let resolve: (comp: VaporComponent) => void
    const AsyncChild = defineVaporAsyncComponent(
      () =>
        new Promise<VaporComponent>(r => {
          resolve = r
        }),
    )
    const Child = defineVaporComponent({
      setup(_, { expose }) {
        expose({ name: 'async child' })
        return template('<div>async child</div>')()
      },
    })
    const foo = ref(null)

    const { html } = define({
      setup() {
        return { foo }
      },
      render() {
        const n0 = createComponent(AsyncChild)
        setStaticTemplateRef(n0, 'foo')
        return n0
      },
    }).render()

    expect(foo.value).toBe(null)
    expect(html()).toBe('<!--async component-->')

    resolve!(Child)
    await timeout()

    expect(foo.value).toMatchObject({ name: 'async child' })
    expect(html()).toBe('<div>async child</div><!--async component-->')
  })

  test('component static useTemplateRef updates after async resolve', async () => {
    let resolve: (comp: VaporComponent) => void
    const AsyncChild = defineVaporAsyncComponent(
      () =>
        new Promise<VaporComponent>(r => {
          resolve = r
        }),
    )
    const Child = defineVaporComponent({
      setup(_, { expose }) {
        expose({ name: 'async child' })
        return template('<div>async child</div>')()
      },
    })
    let foo: ShallowRef

    const { html } = define({
      setup() {
        foo = useTemplateRef('foo')
      },
      render() {
        const n0 = createComponent(AsyncChild)
        setStaticTemplateRef(n0, foo!, 'foo')
        return n0
      },
    }).render()

    expect(foo!.value).toBe(null)
    expect(html()).toBe('<!--async component-->')

    resolve!(Child)
    await timeout()

    expect(foo!.value).toMatchObject({ name: 'async child' })
    expect(html()).toBe('<div>async child</div><!--async component-->')
  })

  test('component static ref updates when switching dynamic components', async () => {
    const One = defineVaporComponent({
      setup(_, { expose }) {
        expose({ name: 'one' })
        return template('<div>one</div>')()
      },
    })
    const Two = defineVaporComponent({
      setup(_, { expose }) {
        expose({ name: 'two' })
        return template('<div>two</div>')()
      },
    })

    const views: VaporComponent[] = [One, Two]
    const view = ref(0)
    const foo = ref<any>(null)

    const { html } = define({
      setup() {
        return { foo }
      },
      render() {
        const n0 = createDynamicComponent(() => views[view.value]) as any
        setStaticTemplateRef(n0, 'foo')
        return n0
      },
    }).render()

    await nextTick()
    const one = foo.value
    expect(one).toMatchObject({ name: 'one' })
    expect(html()).toBe('<div>one</div><!--dynamic-component-->')

    view.value = 1
    await nextTick()

    expect(foo.value).toMatchObject({ name: 'two' })
    expect(foo.value).not.toBe(one)
    expect(html()).toBe('<div>two</div><!--dynamic-component-->')
  })

  test('components that change their dynamics', async () => {
    const Child1 = defineVaporComponent({
      setup(_, { expose }) {
        expose({ setMsg: () => (msg.value = 'one') })
        const n0 = template(`<div>1`)() as any
        return n0
      },
    })
    const Child2 = defineVaporComponent({
      setup(_, { expose }) {
        expose({ setMsg: () => (msg.value = 'two') })
        const n0 = template(`<div>2`)() as any
        return n0
      },
    })

    const view = shallowRef(Child1)
    const refKey = ref<any>(null)
    const msg = ref('')

    const { html } = define({
      setup() {
        const setRef = createTemplateRefSetter()
        const n0 = createDynamicComponent(() => view.value) as any
        setRef(n0, refKey)
        return n0
      },
    }).render()

    expect(refKey.value).toBeDefined()

    expect(html()).toBe('<div>1</div><!--dynamic-component-->')
    refKey.value.setMsg()
    expect(msg.value).toBe('one')

    view.value = Child2
    await nextTick()
    expect(html()).toBe('<div>2</div><!--dynamic-component-->')
    refKey.value.setMsg()
    expect(msg.value).toBe('two')
  })

  test('useTemplateRef should update when switching dynamic components', async () => {
    const One = defineVaporComponent({
      setup(_, { expose }) {
        expose({ name: 'one' })
        return template('<div>one</div>')()
      },
    })

    const Two = defineVaporComponent({
      setup(_, { expose }) {
        expose({ name: 'two' })
        return template('<div>two</div>')()
      },
    })

    const views: VaporComponent[] = [One, Two]
    const view = ref(0)
    const refNames: string[] = []
    let compRef: ShallowRef

    const { html } = define({
      setup() {
        compRef = useTemplateRef('compRef')
        watchEffect(() => {
          const value = compRef.value as { name?: string } | null
          if (value?.name) {
            refNames.push(value.name)
          }
        })

        const setRef = createTemplateRefSetter()
        const n0 = createDynamicComponent(() => views[view.value]) as any
        setRef(n0, compRef, false, 'compRef')
        return n0
      },
    }).render()

    await nextTick()
    const one = compRef!.value
    expect(one).toMatchObject({ name: 'one' })
    expect(html()).toBe('<div>one</div><!--dynamic-component-->')

    view.value = 1
    await nextTick()
    const two = compRef!.value
    expect(two).toMatchObject({ name: 'two' })
    expect(two).not.toBe(one)
    expect(html()).toBe('<div>two</div><!--dynamic-component-->')

    view.value = 0
    await nextTick()
    expect(compRef!.value).toMatchObject({ name: 'one' })
    expect(compRef!.value).not.toBe(two)
    expect(refNames).toContain('two')
  })

  test('dynamic component should not register duplicate updated handlers for refs', async () => {
    const One = defineVaporComponent({
      setup() {
        return template('<div>one</div>')()
      },
    })

    const Two = defineVaporComponent({
      setup() {
        return template('<div>two</div>')()
      },
    })

    const views: VaporComponent[] = [One, Two]
    const view = ref(0)
    const useA = ref(true)
    const refA = ref<any>(null)
    const refB = ref<any>(null)
    let frag: any

    define({
      setup() {
        const setRef = createTemplateRefSetter()
        frag = createDynamicComponent(() => views[view.value]) as any
        renderEffect(() => {
          setRef(frag, useA.value ? refA : refB)
        })
        return frag
      },
    }).render()

    expect(frag.u.length).toBe(1)

    useA.value = false
    await nextTick()
    expect(frag.u.length).toBe(1)

    view.value = 1
    await nextTick()
    expect(frag.u.length).toBe(1)
  })

  test('dynamic component function ref should cleanup old branch with null', async () => {
    const One = defineVaporComponent({
      setup(_, { expose }) {
        expose({ name: 'one' })
        return template('<div>one</div>')()
      },
    })

    const Two = defineVaporComponent({
      setup(_, { expose }) {
        expose({ name: 'two' })
        return template('<div>two</div>')()
      },
    })

    const views: VaporComponent[] = [One, Two]
    const view = ref(0)
    const fnRef = vi.fn()

    define({
      setup() {
        const setRef = createTemplateRefSetter()
        const n0 = createDynamicComponent(() => views[view.value]) as any
        setRef(n0, fnRef as any)
        return n0
      },
    }).render()

    expect(fnRef).toHaveBeenCalledTimes(1)
    expect(fnRef.mock.calls[0][0]).toMatchObject({ name: 'one' })

    view.value = 1
    await nextTick()

    const callArgs = fnRef.mock.calls.map(args => args[0])
    expect(callArgs).toContain(null)
    expect(fnRef.mock.calls[fnRef.mock.calls.length - 1][0]).toMatchObject({
      name: 'two',
    })
  })

  test('dynamic component function ref should cleanup previous callback when ref changes', async () => {
    const One = defineVaporComponent({
      setup(_, { expose }) {
        expose({ name: 'one' })
        return template('<div>one</div>')()
      },
    })

    const useA = ref(true)
    const fnA = vi.fn()
    const fnB = vi.fn()

    define({
      setup() {
        const setRef = createTemplateRefSetter()
        const n0 = createDynamicComponent(() => One) as any
        renderEffect(() => {
          setRef(n0, useA.value ? (fnA as any) : (fnB as any))
        })
        return n0
      },
    }).render()

    expect(fnA.mock.calls[fnA.mock.calls.length - 1][0]).toMatchObject({
      name: 'one',
    })
    expect(fnB).toHaveBeenCalledTimes(0)

    useA.value = false
    await nextTick()

    const fnAArgs = fnA.mock.calls.map(args => args[0])
    expect(fnAArgs).toContain(null)
    expect(fnB.mock.calls[fnB.mock.calls.length - 1][0]).toMatchObject({
      name: 'one',
    })
  })

  test('dynamic component ref_for should keep sibling refs when one branch updates', async () => {
    const One = defineVaporComponent({
      setup(_, { expose }) {
        expose({ name: 'one' })
        return template('<div>one</div>')()
      },
    })

    const Two = defineVaporComponent({
      setup(_, { expose }) {
        expose({ name: 'two' })
        return template('<div>two</div>')()
      },
    })

    const views: VaporComponent[] = [One, Two]
    const view = ref(0)
    const listRef = ref<any[]>([])

    define({
      setup() {
        return { listRef }
      },
      render() {
        const n0 = template('<div></div>')() as Element
        const setRef = createTemplateRefSetter()
        const n1 = createDynamicComponent(() => views[view.value]) as any
        const n2 = createDynamicComponent(() => One) as any
        setRef(n1, listRef as any, true)
        setRef(n2, listRef as any, true)
        insert(n1, n0 as ParentNode)
        insert(n2, n0 as ParentNode)
        return n0
      },
    }).render()

    await nextTick()
    expect(listRef.value).toHaveLength(2)
    expect(listRef.value.filter(i => i?.name === 'one')).toHaveLength(2)

    view.value = 1
    await nextTick()
    expect(listRef.value).toHaveLength(2)
    expect(listRef.value.filter(i => i?.name === 'one')).toHaveLength(1)
    expect(listRef.value.some(i => i?.name === 'two')).toBe(true)
  })

  test('should not attempt to set when variable name is same as key', () => {
    let tRef: ShallowRef
    const key = 'refKey'
    define({
      setup() {
        tRef = useTemplateRef('_')
        return {
          [key]: tRef,
        }
      },
      render() {
        const n0 = template('<div></div>')() as Element
        createTemplateRefSetter()(n0, key)
        return n0
      },
    }).render()
    expect('target is readonly').not.toHaveBeenWarned()
    expect(tRef!.value).toBe(null)
  })

  test('should work when used as direct ref value (compiled in prod mode)', () => {
    __DEV__ = false
    try {
      let foo: ShallowRef
      const { host } = define({
        setup() {
          foo = useTemplateRef('foo')
          const n0 = template('<div></div>')() as Element
          createTemplateRefSetter()(n0, foo)
          return n0
        },
      }).render()
      expect('target is readonly').not.toHaveBeenWarned()
      expect(foo!.value).toBe(host.children[0])
    } finally {
      __DEV__ = true
    }
  })

  it('should not register duplicate onScopeDispose callbacks for dynamic function refs', async () => {
    const fn1 = vi.fn()
    const fn2 = vi.fn()
    const toggle = ref(true)
    const t0 = template('<div></div>')

    const { app } = define({
      render() {
        const n0 = t0()
        let r0: any
        renderEffect(() => {
          r0 = createTemplateRefSetter()(
            n0 as Element,
            toggle.value ? fn1 : fn2,
            r0,
          )
        })
        return n0
      },
    }).render()

    expect(fn1).toHaveBeenCalledTimes(1)
    expect(fn2).toHaveBeenCalledTimes(0)
    const { cleanups } = (app._instance as any).renderScope
    expect(cleanups.length).toBe(1)

    toggle.value = false
    await nextTick()
    expect(fn1).toHaveBeenCalledTimes(1)
    expect(fn2).toHaveBeenCalledTimes(1)
    expect(cleanups.length).toBe(1)

    toggle.value = true
    await nextTick()
    expect(fn1).toHaveBeenCalledTimes(2)
    expect(fn2).toHaveBeenCalledTimes(1)
    expect(cleanups.length).toBe(1)

    app.unmount()
    await nextTick()
    // expected fn1 to be called again during scope dispose
    expect(fn1).toHaveBeenCalledTimes(3)
    expect(fn2).toHaveBeenCalledTimes(1)
  })

  it('should not register duplicate onScopeDispose callbacks for dynamic string refs', async () => {
    const el1 = ref(null)
    const el2 = ref(null)
    const toggle = ref(true)
    const t0 = template('<div></div>')

    const { app, host } = define({
      setup() {
        return { ref1: el1, ref2: el2 }
      },
      render() {
        const n0 = t0()
        const setRef = createTemplateRefSetter()
        renderEffect(() => {
          setRef(n0 as Element, toggle.value ? 'ref1' : 'ref2')
        })
        return n0
      },
    }).render()

    expect(el1.value).toBe(host.children[0])
    expect(el2.value).toBe(null)
    const { cleanups } = (app._instance as any).renderScope
    expect(cleanups.length).toBe(1)

    toggle.value = false
    await nextTick()
    expect(el1.value).toBe(null)
    expect(el2.value).toBe(host.children[0])
    expect(cleanups.length).toBe(1)

    app.unmount()
    await nextTick()
    expect(el1.value).toBe(null)
    expect(el2.value).toBe(null)
  })

  test('should work when used with direct ref value with ref_key', () => {
    let tRef: ShallowRef
    const key = 'refKey'
    const { host } = define({
      setup() {
        tRef = useTemplateRef(key)
      },
      render() {
        const n0 = template('<div></div>')() as Element
        createTemplateRefSetter()(n0, tRef!, false, key)
        return n0
      },
    }).render()

    expect('target is readonly').not.toHaveBeenWarned()
    expect(tRef!.value).toBe(host.children[0])
  })

  test('should work when used with direct ref value with ref_key and ref_for', () => {
    let tRef: ShallowRef
    const key = 'refKey'
    define({
      setup() {
        tRef = useTemplateRef(key)
      },
      render() {
        const n0 = template('<div></div>')() as Element
        const n1 = createFor(
          () => [1, 2, 3],
          x => {
            const n2 = template('<span></span>')() as Element
            createTemplateRefSetter()(n2, tRef!, true, key)
            setElementText(n2, x)
            return n2
          },
        )
        insert(n1, n0 as ParentNode)
        return n0
      },
    }).render()

    expect('target is readonly').not.toHaveBeenWarned()
    expect(tRef!.value).toHaveLength(3)
  })

  test('should not work when used with direct ref value without ref_key (in dev mode)', () => {
    let tRef: ShallowRef
    define({
      setup() {
        tRef = useTemplateRef('refKey')
      },
      render() {
        const n0 = template('<div></div>')() as Element
        createTemplateRefSetter()(n0, tRef!)
        return n0
      },
    }).render()

    expect(tRef!.value).toBeNull()
  })

  test('should work when used as direct ref value with ref_key and ref_for (compiled in prod mode)', () => {
    __DEV__ = false
    try {
      let tRef: ShallowRef
      const key = 'refKey'
      define({
        setup() {
          tRef = useTemplateRef(key)
        },
        render() {
          const n0 = template('<div></div>')() as Element
          const n1 = createFor(
            () => [1, 2, 3],
            x => {
              const n2 = template('<span></span>')() as Element
              createTemplateRefSetter()(n2, tRef!, true, key)
              setElementText(n2, x)
              return n2
            },
          )
          insert(n1, n0 as ParentNode)
          return n0
        },
      }).render()

      expect('target is readonly').not.toHaveBeenWarned()
      expect(tRef!.value).toHaveLength(3)
    } finally {
      __DEV__ = true
    }
  })

  test('should work when used as direct ref value with ref_for but without ref_key (compiled in prod mode)', () => {
    __DEV__ = false
    try {
      let tRef: ShallowRef
      define({
        setup() {
          tRef = useTemplateRef('refKey')
        },
        render() {
          const n0 = template('<div></div>')() as Element
          const n1 = createFor(
            () => [1, 2, 3],
            x => {
              const n2 = template('<span></span>')() as Element
              createTemplateRefSetter()(n2, tRef!, true)
              setElementText(n2, x)
              return n2
            },
          )
          insert(n1, n0 as ParentNode)
          return n0
        },
      }).render()

      expect('target is readonly').not.toHaveBeenWarned()
      expect(tRef!.value).toHaveLength(3)
    } finally {
      __DEV__ = true
    }
  })

  // #12749
  test(`don't update setup ref for useTemplateRef key`, () => {
    let foo: ShallowRef
    let bar: ReturnType<typeof ref>
    const { host } = define({
      setup() {
        foo = useTemplateRef('bar')
        bar = ref(null)
        return { bar }
      },
      render() {
        const n0 = template('<div></div>')() as Element
        createTemplateRefSetter()(n0, 'bar')
        return n0
      },
    }).render()

    expect(bar!.value).toBe(null)
    expect(foo!.value).toBe(host.children[0])
  })

  test(`don't update setup ref for useTemplateRef key (compiled in prod mode)`, () => {
    __DEV__ = false
    try {
      let foo: ReturnType<typeof ref>
      let fooRef: ShallowRef
      const { host } = define({
        setup() {
          foo = ref('hello')
          fooRef = useTemplateRef('foo')
        },
        render() {
          const n0 = template('<div></div>')() as Element
          createTemplateRefSetter()(n0, foo!, false, 'foo')
          return n0
        },
      }).render()

      expect(foo!.value).toBe('hello')
      expect(fooRef!.value).toBe(host.children[0])
    } finally {
      __DEV__ = true
    }
  })

  test('dynamic component function ref should not be called with null when its value is unchanged', async () => {
    const data = ref({ tag: 'input', count: 0 })
    const calls: (string | null)[] = []
    const record = (el: Element | null) => calls.push(el && el.tagName)
    const App = compile(
      `<script setup vapor>
        const data = _data
        function setRef(el) {
          _components.record(el)
          data.value.count
        }
      </script>
      <template><component :is="data.tag" :ref="setRef" /></template>`,
      data,
      { record },
    )
    const { app } = define(App).render()
    expect(calls).toEqual(['INPUT'])

    data.value.count++
    await nextTick()
    expect(calls).toEqual(['INPUT', 'INPUT'])

    data.value.tag = 'textarea'
    await nextTick()
    expect(calls).toEqual(['INPUT', 'INPUT', null, 'TEXTAREA'])

    app.unmount()
    expect(calls).toEqual(['INPUT', 'INPUT', null, 'TEXTAREA', null])
  })

  test('dynamic component ref_for should keep an unchanged item in place', async () => {
    const data = ref({
      groups: { text: 'inputs', email: 'inputs' } as Record<string, string>,
      list: [
        { id: '1', type: 'text' },
        { id: '2', type: 'text' },
      ],
    })
    const App = compile(
      `<template><div>
        <component v-for="item in data.list" :key="item.id" :is="'input'" :id="item.id" :ref="data.groups[item.type]" />
      </div></template>`,
      data,
    )
    const { instance } = define(App).render()
    const ids = () => (instance as any).refs.inputs.map((el: Element) => el.id)
    await nextTick()
    expect(ids()).toEqual(['1', '2'])

    data.value.list[0].type = 'email'
    await nextTick()
    expect(ids()).toEqual(['1', '2'])
  })

  test.each([
    ['element', `input`],
    ['dynamic component', `component :is="'input'"`],
  ])(
    '%s ref_for should drop an item removed before its pending set',
    async (_, tag) => {
      const data = ref({
        groups: { text: 'inputs', email: 'inputs' } as Record<string, string>,
        list: [
          { id: '1', type: 'text' },
          { id: '2', type: 'text' },
        ],
      })
      // removes the first item from a watcher, after the item's ref was applied
      // again in the same flush but before the post-render set
      const Observer = compile(
        `<script setup vapor>
        import { watch } from 'vue'
        const props = defineProps(['type'])
        const emit = defineEmits(['remove'])
        watch(
          () => props.type,
          type => {
            if (type === 'email') emit('remove')
          },
        )
      </script>
      <template><span>observer</span></template>`,
        data,
      )
      const App = compile(
        `<script setup vapor>
        const data = _data
        const Observer = _components.Observer
      </script>
      <template>
        <div>
          <${tag}
            v-for="item in data.list"
            :key="item.id"
            :id="item.id"
            :ref="data.groups[item.type]"
          />
          <Observer
            :type="data.list[0]?.type"
            @remove="data.list.shift()"
          />
        </div>
      </template>`,
        data,
        { Observer },
      )
      const { instance, host } = define(App).render()
      const ids = () =>
        (instance as any).refs.inputs.map((el: Element) => el.id)
      await nextTick()
      expect(ids()).toEqual(['1', '2'])

      data.value.list[0].type = 'email'
      await nextTick()
      expect(Array.from(host.querySelectorAll('input'), el => el.id)).toEqual([
        '2',
      ])
      expect(ids()).toEqual(['2'])
    },
  )

  test.each([
    ['Ref', 'ref'],
    ['string ref', 'string'],
    ['useTemplateRef', 'useTemplateRef'],
    ['component with defineExpose', 'component'],
  ] as const)(
    'dynamic %s switching to null does not clobber another live element ref on unmount (parity)',
    async (_, kind) => {
      for (const [first, second] of [
        [1, 2],
        [2, 1],
      ] as const) {
        const snapshots: Record<'vdom' | 'vapor', (string | null)[]> = {
          vdom: [],
          vapor: [],
        }

        const Child = `
          <script setup>
            const props = defineProps(['id'])
            defineExpose({ id: props.id })
          </script>
          <template><span>{{ id }}</span></template>
        `

        const App =
          kind === 'ref'
            ? `
              <script setup>
                import { ref } from 'vue'
                const data = _data
                const refs = { target: ref(null) }
                data.value.read = () => refs.target.value?.id ?? null
              </script>
              <template>
                <div v-if="data.show1" id="el1" :ref="data.active === 1 ? refs.target : null" />
                <div v-if="data.show2" id="el2" :ref="data.active === 2 ? refs.target : null" />
              </template>
            `
            : kind === 'string'
              ? `
                <script setup>
                  const data = _data
                  const inst = _components.getInst()
                  data.value.read = () => inst.refs.target?.id ?? null
                </script>
                <template>
                  <div v-if="data.show1" id="el1" :ref="data.active === 1 ? 'target' : null" />
                  <div v-if="data.show2" id="el2" :ref="data.active === 2 ? 'target' : null" />
                </template>
              `
              : kind === 'useTemplateRef'
                ? `
                  <script setup>
                    import { useTemplateRef } from 'vue'
                    const data = _data
                    const target = useTemplateRef('target')
                    data.value.read = () => target.value?.id ?? null
                  </script>
                  <template>
                    <div v-if="data.show1" id="el1" :ref="data.active === 1 ? 'target' : null" />
                    <div v-if="data.show2" id="el2" :ref="data.active === 2 ? 'target' : null" />
                  </template>
                `
                : `
                  <script setup>
                    import { ref } from 'vue'
                    const data = _data
                    const Child = _components.Child
                    const refs = { target: ref(null) }
                    data.value.read = () => refs.target.value?.id ?? null
                  </script>
                  <template>
                    <Child v-if="data.show1" id="el1" :ref="data.active === 1 ? refs.target : null" />
                    <Child v-if="data.show2" id="el2" :ref="data.active === 2 ? refs.target : null" />
                  </template>
                `

        const srcs: Record<string, string> =
          kind === 'component' ? { Child, App } : { App }

        await renderParity(
          srcs,
          () =>
            ref<any>({
              active: first,
              show1: true,
              show2: true,
              read: () => null,
            }),
          async (data, _root, mode) => {
            snapshots[mode].push(data.value.read())

            data.value.active = second
            await nextTick()
            snapshots[mode].push(data.value.read())

            if (first === 1) {
              data.value.show1 = false
            } else {
              data.value.show2 = false
            }
            await nextTick()
            snapshots[mode].push(data.value.read())
          },
          { getInst: () => currentInstance },
        )

        const expected = [`el${first}`, `el${second}`, `el${second}`]
        expect(snapshots.vdom).toEqual(expected)
        expect(snapshots.vapor).toEqual(snapshots.vdom)
      }
    },
  )

  test.each([
    ['element', false],
    ['static component with defineExpose', true],
  ] as const)(
    'dynamic function ref switching to null/undefined on %s calls fn(null) with VDOM parity',
    async (_, isComponent) => {
      const calls: Record<'vdom' | 'vapor', (string | null)[]> = {
        vdom: [],
        vapor: [],
      }

      const Child = `
        <script setup>
          defineExpose({ tag: 'CHILD' })
        </script>
        <template><span>child</span></template>
      `

      const targetTag = isComponent ? 'Child' : 'div'
      const App = `
        <script setup>
          const data = _data
          ${isComponent ? 'const Child = _components.Child' : ''}
          const fn = el => {
            data.value.record(el ? (el.tag || el.tagName) : null)
          }
        </script>
        <template>
          <${targetTag} v-if="data.show" :ref="data.mode === 'fn' ? fn : data.mode === 'null' ? null : undefined" />
        </template>
      `

      const srcs: Record<string, string> = isComponent
        ? { Child, App }
        : { App }
      const expectedVal = isComponent ? 'CHILD' : 'DIV'

      // 1. fn -> null -> fn -> undefined -> fn -> unmount
      let runIdx = 0
      await renderParity(
        srcs,
        () => {
          const modeKey = runIdx++ === 0 ? 'vdom' : 'vapor'
          return ref<any>({
            show: true,
            mode: 'fn',
            record: (v: string | null) => calls[modeKey].push(v),
          })
        },
        async data => {
          data.value.mode = 'null'
          await nextTick()
          data.value.mode = 'fn'
          await nextTick()
          data.value.mode = 'undef'
          await nextTick()
          data.value.mode = 'fn'
          await nextTick()
          data.value.show = false
          await nextTick()
        },
      )

      expect(calls.vdom).toEqual([
        expectedVal,
        null,
        expectedVal,
        null,
        expectedVal,
        null,
      ])
      expect(calls.vapor).toEqual(calls.vdom)

      // 2. fn -> null -> unmount (no duplicate null on unmount)
      calls.vdom = []
      calls.vapor = []
      runIdx = 0
      await renderParity(
        srcs,
        () => {
          const modeKey = runIdx++ === 0 ? 'vdom' : 'vapor'
          return ref<any>({
            show: true,
            mode: 'fn',
            record: (v: string | null) => calls[modeKey].push(v),
          })
        },
        async data => {
          data.value.mode = 'null'
          await nextTick()
          data.value.show = false
          await nextTick()
        },
      )

      expect(calls.vdom).toEqual([expectedVal, null])
      expect(calls.vapor).toEqual(calls.vdom)
    },
  )

  test.each([
    ['Ref', 'ref'],
    ['string ref', 'string'],
    ['useTemplateRef', 'useTemplateRef'],
  ] as const)(
    'dynamic ref_for (%s) switching one item to null and back preserves siblings (parity)',
    async (_, kind) => {
      const snapshots: Record<'vdom' | 'vapor', string[][]> = {
        vdom: [],
        vapor: [],
      }

      const App =
        kind === 'ref'
          ? `
            <script setup>
              import { ref } from 'vue'
              const data = _data
              const refs = { listA: ref([]) }
              data.value.readA = () => (refs.listA.value || []).map(el => el.id).sort()
            </script>
            <template>
              <div v-for="item in data.items" :key="item.id" :id="item.id" :ref="item.active ? refs.listA : null" />
            </template>
          `
          : kind === 'string'
            ? `
              <script setup>
                const data = _data
                const inst = _components.getInst()
                data.value.readA = () => (inst.refs.listA || []).map(el => el.id).sort()
              </script>
              <template>
                <div v-for="item in data.items" :key="item.id" :id="item.id" :ref="item.active ? 'listA' : null" />
              </template>
            `
            : `
              <script setup>
                import { useTemplateRef } from 'vue'
                const data = _data
                const listA = useTemplateRef('listA')
                data.value.readA = () => (listA.value || []).map(el => el.id).sort()
              </script>
              <template>
                <div v-for="item in data.items" :key="item.id" :id="item.id" :ref="item.active ? 'listA' : null" />
              </template>
            `

      await renderParity(
        { App },
        () =>
          ref<any>({
            items: [
              { id: '1', active: true },
              { id: '2', active: true },
              { id: '3', active: true },
            ],
            readA: () => [],
          }),
        async (data, _root, mode) => {
          snapshots[mode].push(data.value.readA())

          // switch item 1 to null: siblings 2, 3 remain
          data.value.items[0].active = false
          await nextTick()
          snapshots[mode].push(data.value.readA())

          // switch item 1 back to listA: all 3 present
          data.value.items[0].active = true
          await nextTick()
          snapshots[mode].push(data.value.readA())

          // switch item 1 to null again and then unmount it
          data.value.items[0].active = false
          await nextTick()
          snapshots[mode].push(data.value.readA())

          data.value.items.shift()
          await nextTick()
          snapshots[mode].push(data.value.readA())
        },
        { getInst: () => currentInstance },
      )

      expect(snapshots.vdom).toEqual([
        ['1', '2', '3'],
        ['2', '3'],
        ['1', '2', '3'],
        ['2', '3'],
        ['2', '3'],
      ])
      expect(snapshots.vapor).toEqual(snapshots.vdom)
    },
  )

  test('dynamic ref_for switching one item from listA to listB preserves remaining siblings (parity)', async () => {
    const snapshots: Record<'vdom' | 'vapor', { a: string[]; b: string[] }[]> =
      {
        vdom: [],
        vapor: [],
      }

    const App = `
      <script setup>
        import { ref } from 'vue'
        const data = _data
        const refs = { listA: ref([]), listB: ref([]) }
        data.value.read = () => ({
          a: (refs.listA.value || []).map(el => el.id).sort(),
          b: (refs.listB.value || []).map(el => el.id).sort(),
        })
      </script>
      <template>
        <div
          v-for="item in data.items"
          :key="item.id"
          :id="item.id"
          :ref="item.group === 'a' ? refs.listA : refs.listB"
        />
      </template>
    `

    await renderParity(
      { App },
      () =>
        ref<any>({
          items: [
            { id: '1', group: 'a' },
            { id: '2', group: 'a' },
            { id: '3', group: 'a' },
          ],
          read: () => ({ a: [], b: [] }),
        }),
      async (data, _root, mode) => {
        snapshots[mode].push(data.value.read())

        data.value.items[0].group = 'b'
        await nextTick()
        snapshots[mode].push(data.value.read())

        // unmount switched item 1 — must remove from listB only, leaving listA intact
        data.value.items.shift()
        await nextTick()
        snapshots[mode].push(data.value.read())
      },
    )

    expect(snapshots.vdom).toEqual([
      { a: ['1', '2', '3'], b: [] },
      { a: ['2', '3'], b: ['1'] },
      { a: ['2', '3'], b: [] },
    ])
    expect(snapshots.vapor).toEqual(snapshots.vdom)
  })

  test('dynamic ref_for over static component with defineExpose switching to listB and null (parity)', async () => {
    const snapshots: Record<'vdom' | 'vapor', { a: string[]; b: string[] }[]> =
      {
        vdom: [],
        vapor: [],
      }

    const Child = `
      <script setup>
        const props = defineProps(['id'])
        defineExpose({ id: props.id })
      </script>
      <template><span>{{ id }}</span></template>
    `

    const App = `
      <script setup>
        import { ref } from 'vue'
        const data = _data
        const Child = _components.Child
        const refs = { listA: ref([]), listB: ref([]) }
        data.value.read = () => ({
          a: (refs.listA.value || []).map(c => c.id).sort(),
          b: (refs.listB.value || []).map(c => c.id).sort(),
        })
      </script>
      <template>
        <Child
          v-for="item in data.items"
          :key="item.id"
          :id="item.id"
          :ref="item.group === 'a' ? refs.listA : item.group === 'b' ? refs.listB : null"
        />
      </template>
    `

    await renderParity(
      { Child, App },
      () =>
        ref<any>({
          items: [
            { id: 'c1', group: 'a' },
            { id: 'c2', group: 'a' },
            { id: 'c3', group: 'a' },
          ],
          read: () => ({ a: [], b: [] }),
        }),
      async (data, _root, mode) => {
        snapshots[mode].push(data.value.read())

        data.value.items[0].group = 'b'
        await nextTick()
        snapshots[mode].push(data.value.read())

        data.value.items[1].group = null
        await nextTick()
        snapshots[mode].push(data.value.read())

        // unmount the null-ref item c2; listA (c3) and listB (c1) stay intact
        data.value.items.splice(1, 1)
        await nextTick()
        snapshots[mode].push(data.value.read())
      },
    )

    expect(snapshots.vdom).toEqual([
      { a: ['c1', 'c2', 'c3'], b: [] },
      { a: ['c2', 'c3'], b: ['c1'] },
      { a: ['c3'], b: ['c1'] },
      { a: ['c3'], b: ['c1'] },
    ])
    expect(snapshots.vapor).toEqual(snapshots.vdom)
  })

  test('dynamic useTemplateRef with ref_key inside v-for removes only switched item', async () => {
    let itemsRef: ShallowRef<Element[] | null>
    const list = reactive([
      { id: '1', active: true },
      { id: '2', active: true },
      { id: '3', active: true },
    ])
    const key = 'items'

    define({
      setup() {
        itemsRef = useTemplateRef(key)
      },
      render() {
        const n0 = template('<div></div>')() as Element
        const setRef = createTemplateRefSetter()
        const n1 = createFor(
          () => list,
          item => {
            const n2 = template('<span></span>')() as Element
            n2.id = item.value.id
            renderEffect(() => {
              setRef(
                n2,
                item.value.active ? (itemsRef! as any) : (null as any),
                true,
                key,
              )
            })
            return n2
          },
          item => item.id,
        )
        insert(n1, n0 as ParentNode)
        return n0
      },
    }).render()

    await nextTick()
    expect(itemsRef!.value!.map(el => el.id).sort()).toEqual(['1', '2', '3'])

    list[0].active = false
    await nextTick()
    expect(itemsRef!.value!.map(el => el.id).sort()).toEqual(['2', '3'])

    list[0].active = true
    await nextTick()
    expect(itemsRef!.value!.map(el => el.id).sort()).toEqual(['1', '2', '3'])

    list[0].active = false
    await nextTick()
    list.shift()
    await nextTick()
    expect(itemsRef!.value!.map(el => el.id).sort()).toEqual(['2', '3'])
  })

  test('async component switching dynamic function ref and Ref to null after resolve and unmount', async () => {
    let resolveComp!: (comp: any) => void
    const AsyncChild = defineVaporAsyncComponent(
      () =>
        new Promise(r => {
          resolveComp = r
        }),
    )
    const Inner = defineVaporComponent({
      setup(_, { expose }) {
        expose({ name: 'async-inner' })
        return template('<span>inner</span>')()
      },
    })

    // 1. active ? fn : null
    const fnCalls: any[] = []
    const fn = (el: any) => fnCalls.push(el ? el.name : null)
    const activeFn = ref(true)
    const showFn = ref(true)

    const { app: app1 } = define({
      render() {
        const setRef = createTemplateRefSetter()
        return createIf(
          () => showFn.value,
          () => {
            const comp = createComponent(AsyncChild)
            renderEffect(() => {
              setRef(comp, activeFn.value ? (fn as any) : (null as any))
            })
            return comp
          },
        )
      },
    }).render()

    resolveComp(Inner)
    await timeout(10)
    await nextTick()
    expect(fnCalls).toEqual([null, 'async-inner'])

    activeFn.value = false
    await nextTick()
    expect(fnCalls).toEqual([null, 'async-inner', null])

    showFn.value = false
    await nextTick()
    // no duplicate null on unmount
    expect(fnCalls).toEqual([null, 'async-inner', null])
    app1.unmount()

    // 2. active ? targetRef : null with another live element taking targetRef
    let resolveComp2!: (comp: any) => void
    const AsyncChild2 = defineVaporAsyncComponent(
      () =>
        new Promise(r => {
          resolveComp2 = r
        }),
    )
    const targetRef = ref<any>(null)
    const activeTarget = ref(1)
    const showAsync = ref(true)

    const { host, app: app2 } = define({
      render() {
        const container = template('<div></div>')() as Element
        const setRef = createTemplateRefSetter()
        const n1 = createIf(
          () => showAsync.value,
          () => {
            const comp = createComponent(AsyncChild2)
            renderEffect(() => {
              setRef(comp, activeTarget.value === 1 ? targetRef : (null as any))
            })
            return comp
          },
        )
        const liveDiv = template('<p id="live"></p>')() as Element
        renderEffect(() => {
          setRef(liveDiv, activeTarget.value === 2 ? targetRef : (null as any))
        })
        insert(n1, container as ParentNode)
        insert(liveDiv, container as ParentNode)
        return container
      },
    }).render()

    resolveComp2(Inner)
    await timeout(10)
    await nextTick()
    expect(targetRef.value).toMatchObject({ name: 'async-inner' })

    activeTarget.value = 2
    await nextTick()
    const liveEl = host.querySelector('#live')
    expect(targetRef.value).toBe(liveEl)

    showAsync.value = false
    await nextTick()
    expect(targetRef.value).toBe(liveEl)
    app2.unmount()
  })

  test('KeepAlive deactivation and ref change while deactivated does not clobber another live element ref on reactivation', async () => {
    const CompA = defineVaporComponent({
      name: 'CompA',
      setup(_, { expose }) {
        expose({ name: 'A' })
        return template('<div>A</div>')()
      },
    })

    const targetRef = ref<any>(null)
    const otherRef = ref<any>(null)
    const showA = ref(true)
    const useTargetForA = ref(true)
    const useTargetForLive = ref(false)

    const { host } = define({
      render() {
        const container = template('<div></div>')() as Element
        const setRef = createTemplateRefSetter()
        const keepAlive = createComponent(VaporKeepAlive, null, {
          default: () =>
            createIf(
              () => showA.value,
              () => {
                const comp = createComponent(CompA)
                renderEffect(() => {
                  setRef(comp, useTargetForA.value ? targetRef : otherRef)
                })
                return comp
              },
            ),
        })
        const liveDiv = template('<span id="live">live</span>')() as Element
        renderEffect(() => {
          setRef(liveDiv, useTargetForLive.value ? targetRef : (null as any))
        })
        insert(keepAlive, container as ParentNode)
        insert(liveDiv, container as ParentNode)
        return container
      },
    }).render()

    await nextTick()
    const liveEl = host.querySelector('#live')
    expect(targetRef.value).toMatchObject({ name: 'A' })
    expect(otherRef.value).toBe(null)

    // Deactivate CompA -> unsetRef clears targetRef
    showA.value = false
    await nextTick()
    expect(targetRef.value).toBe(null)

    // While CompA is deactivated, live element claims targetRef and CompA's ref switches to otherRef
    useTargetForLive.value = true
    useTargetForA.value = false
    await nextTick()
    expect(targetRef.value).toBe(liveEl)
    expect(otherRef.value).toBe(null)

    // Reactivate CompA -> must NOT clobber targetRef (owned by liveEl) and should populate otherRef
    showA.value = true
    await nextTick()
    expect(targetRef.value).toBe(liveEl)
    expect(otherRef.value).toMatchObject({ name: 'A' })
  })

  test('DynamicFragment in v-for switching both component and ref target simultaneously removes old exposed value from old array', async () => {
    const One = defineVaporComponent({
      setup(_, { expose }) {
        expose({ name: 'one' })
        return template('<div>one</div>')()
      },
    })
    const Two = defineVaporComponent({
      setup(_, { expose }) {
        expose({ name: 'two' })
        return template('<div>two</div>')()
      },
    })

    const views: VaporComponent[] = [One, Two]
    const view1 = ref(0)
    const group1 = ref<'a' | 'b'>('a')
    const listA = ref<any[]>([])
    const listB = ref<any[]>([])

    define({
      render() {
        const container = template('<div></div>')() as Element
        const setRef = createTemplateRefSetter()
        const n1 = createDynamicComponent(() => views[view1.value]) as any
        const n2 = createDynamicComponent(() => One) as any
        renderEffect(() => {
          setRef(
            n1,
            group1.value === 'a' ? (listA as any) : (listB as any),
            true,
          )
        })
        setRef(n2, listA as any, true)
        insert(n1, container as ParentNode)
        insert(n2, container as ParentNode)
        return container
      },
    }).render()

    await nextTick()
    expect(listA.value.map(x => x.name)).toEqual(['one', 'one'])
    expect(listB.value).toEqual([])

    // Switch both component (One -> Two) and ref target (listA -> listB) in the same flush
    view1.value = 1
    group1.value = 'b'
    await nextTick()

    expect(listA.value.map(x => x.name)).toEqual(['one'])
    expect(listB.value.map(x => x.name)).toEqual(['two'])
  })

  test('re-entrant function ref unmounting element inside fn(null) invokes fn(null) once', async () => {
    const active = ref(true)
    const calls: (string | null)[] = []
    let unmountApp!: () => void

    const fn = (el: Element | null) => {
      calls.push(el ? el.tagName : null)
      if (el === null) {
        // Synchronously unmount while inside unsetRef(el) -> fn(null)
        unmountApp()
      }
    }

    const { app } = define({
      render() {
        const n0 = template('<div></div>')() as Element
        const setRef = createTemplateRefSetter()
        renderEffect(() => {
          setRef(n0, active.value ? (fn as any) : (null as any))
        })
        return n0
      },
    }).render()

    unmountApp = () => app.unmount()
    expect(calls).toEqual(['DIV'])

    active.value = false
    await nextTick()
    expect(calls).toEqual(['DIV', null])
  })

  // #16602
  test.each([
    [
      'v-if',
      `<input
        v-if="data.count"
        :ref="components.focus"
      />`,
    ],
    [
      'v-for',
      `<input
        v-for="n in data.count"
        :ref="components.focus"
      />`,
    ],
    [
      'v-if as a dynamic component',
      `<component
        v-if="data.count"
        :is="'input'"
        :ref="components.focus"
      />`,
    ],
  ])('function ref can focus an input inserted by %s', async (_, content) => {
    const data = ref({ count: 0 })
    const focused: boolean[] = []
    const focus = (el: HTMLInputElement | null) => {
      if (el) {
        el.focus()
        focused.push(document.activeElement === el)
      }
    }
    const App = compile(
      `<template>
        <div>
          ${content}
        </div>
      </template>`,
      data,
      { focus },
    )
    define(App).render()

    data.value.count++
    await nextTick()
    expect(focused).toEqual([true])
  })

  test('function refs observe insertion into the parent on initial mount', () => {
    const data = ref({})
    const calls: unknown[][] = []
    const capture = (el: Element | null) => {
      if (el) calls.push([el.tagName, el.isConnected, el.parentNode !== null])
    }
    const App = compile(
      `<script setup vapor>
        import { onMounted } from 'vue'
        const components = _components
        onMounted(() => components.calls.push(['mounted']))
      </script>
      <template>
        <div :ref="components.capture">
          <span :ref="components.capture" />
        </div>
      </template>`,
      data,
      { capture, calls },
    )
    define(App).render()

    expect(calls).toEqual([
      ['SPAN', false, true],
      ['DIV', true, true],
      ['mounted'],
    ])
  })

  test('function ref still tracks reactive reads after insertion', async () => {
    const data = ref({ value: 0 })
    const capture = vi.fn((el: Element | null) => el && data.value.value)
    const App = compile(
      `<template>
        <div :ref="components.capture" />
      </template>`,
      data,
      { capture },
    )
    const { host, app } = define(App).render()
    const el = host.firstElementChild!
    expect(capture.mock.calls[0][0]).toBe(el)

    // A later ref update still runs if the consumer temporarily detaches it.
    el.remove()
    data.value.value++
    await nextTick()
    expect(capture.mock.calls[1][0]).toBe(el)

    host.appendChild(el)
    app.unmount()
    expect(capture.mock.calls[2][0]).toBe(null)
    expect(capture).toHaveBeenCalledTimes(3)
  })

  test('function ref is called again when a binding of its element updates', async () => {
    const data = ref({ show: false, label: 'a', extra: 0 })
    const calls: [string, number][] = []
    const capture = (el: HTMLInputElement | null) => {
      if (el) calls.push([el.value, data.value.extra])
    }
    const App = compile(
      `<template>
        <div>
          <input
            v-if="data.show"
            :value="data.label"
            :ref="components.capture"
          />
        </div>
      </template>`,
      data,
      { capture },
    )
    define(App).render()

    data.value.show = true
    await nextTick()
    expect(calls).toEqual([['a', 0]])

    data.value.label = 'b'
    await nextTick()
    expect(calls).toEqual([
      ['a', 0],
      ['b', 0],
    ])

    data.value.extra = 1
    await nextTick()
    expect(calls).toEqual([
      ['a', 0],
      ['b', 0],
      ['b', 1],
    ])

    data.value.label = 'c'
    data.value.extra = 2
    await nextTick()
    expect(calls).toEqual([
      ['a', 0],
      ['b', 0],
      ['b', 1],
      ['c', 2],
    ])
  })

  test.each(['v-if="data.count"', 'v-for="n in data.count"'])(
    'function ref on a component inserted by %s is called after insertion',
    async directive => {
      const data = ref({ count: 0 })
      const calls: [string, boolean][] = []
      const record = (child: { name: string } | null) => {
        if (child) {
          calls.push([child.name, document.getElementById('child') !== null])
        }
      }
      const Child = compile(
        `<script setup vapor>
          defineExpose({ name: 'child' })
        </script>
        <template>
          <input id="child" />
        </template>`,
        data,
      )
      const App = compile(
        `<template>
          <div>
            <components.Child
              ${directive}
              :ref="components.record"
            />
          </div>
        </template>`,
        data,
        { Child, record },
      )
      define(App).render()

      data.value.count++
      await nextTick()
      expect(calls).toEqual([['child', true]])
    },
  )

  // mounts `content` as slot content that stays out of the DOM until the
  // fallback has left, and shows it
  async function mountHeldSlot(
    data: any,
    content: string,
    components: Record<string, any>,
  ) {
    let finishLeave!: () => void
    const Field = compile(
      `<template>
        <Transition
          :css="false"
          mode="out-in"
          @leave="components.leave"
        >
          <slot>
            <i>fallback</i>
          </slot>
        </Transition>
      </template>`,
      data,
      { leave: (_: Element, done: () => void) => (finishLeave = done) },
    )
    const App = compile(
      `<template>
        <components.Field>
          ${content}
        </components.Field>
      </template>`,
      data,
      { ...components, Field },
    )
    const { host } = define(App).render()
    data.value.show = true
    await nextTick()
    return { host, finishLeave: () => finishLeave() }
  }

  test('function ref is not called for a target removed before it was inserted', async () => {
    const data = ref({ show: false })
    const calls: (string | null)[] = []
    const record = (el: Element | null) => calls.push(el && el.tagName)
    const { host } = await mountHeldSlot(
      data,
      `<input
        v-if="data.show"
        :ref="components.record"
      />`,
      { record },
    )
    expect(host.querySelector('input')).toBe(null)

    data.value.show = false
    await nextTick()
    expect(calls).toEqual([])
  })

  test('function ref turned off and on before insertion is called once inserted', async () => {
    const data = ref({ show: false, enabled: true })
    const focused: boolean[] = []
    const focus = (el: HTMLInputElement | null) => {
      if (el) {
        el.focus()
        focused.push(document.activeElement === el)
      }
    }
    const { finishLeave } = await mountHeldSlot(
      data,
      `<input
        v-if="data.show"
        :ref="data.enabled ? components.focus : null"
      />`,
      { focus },
    )
    data.value.enabled = false
    await nextTick()
    data.value.enabled = true
    await nextTick()
    expect(focused).toEqual([])

    finishLeave()
    await nextTick()
    expect(focused).toEqual([true])
  })

  test('function ref evaluated again before insertion is not called with null', async () => {
    const data = ref({ show: false, selected: 'a' })
    const calls: (string | null)[] = []
    const record = (el: Element | null) => calls.push(el && el.tagName)
    const { finishLeave } = await mountHeldSlot(
      data,
      `<component
        v-if="data.show"
        :is="'input'"
        :ref="data.selected && components.record"
      />`,
      { record },
    )
    data.value.selected = 'b'
    await nextTick()
    expect(calls).toEqual([])

    finishLeave()
    await nextTick()
    expect(calls).toEqual(['INPUT'])
  })

  test('function ref of slot content runs in the context of the slot owner', async () => {
    const data = ref({})
    const ids: string[] = []
    // the hook gives this component an id boundary of its own
    const Frame = compile(
      `<script setup vapor>
        import { onServerPrefetch } from 'vue'
        onServerPrefetch(() => {})
      </script>
      <template>
        <slot />
      </template>`,
      data,
    )
    const App = compile(
      `<script setup vapor>
        import { useId } from 'vue'
        const components = _components
        components.ids.push(useId())
        function attach(el) {
          if (el) components.ids.push(useId())
        }
      </script>
      <template>
        <components.Frame>
          <input :ref="attach" />
        </components.Frame>
      </template>`,
      data,
      { Frame, ids },
    )
    define(App).render()
    expect(ids).toEqual(['v-0', 'v-1'])
  })

  test('warning from a function ref called at insertion reaches the warn handler', () => {
    const data = ref({})
    const attach = (el: Element | null) => {
      if (el) runtimeDom.warn('field has no controller')
    }
    const App = compile(
      `<template>
        <input :ref="components.attach" />
      </template>`,
      data,
      { attach },
    )
    const handler = vi.fn()
    const { app, mount } = define(App).create()
    app.config.warnHandler = handler
    mount()

    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler.mock.calls[0][0]).toBe('field has no controller')
    expect(handler.mock.calls[0][1]).toBe(app._instance)
  })

  test.each([
    [
      'at the root',
      `<Teleport
        :to="components.target"
        :ref="components.record"
      >
        <i />
      </Teleport>`,
    ],
    [
      'under v-if',
      `<div>
        <Teleport
          v-if="data.show"
          :to="components.target"
          :ref="components.record"
        >
          <i />
        </Teleport>
      </div>`,
    ],
  ])(
    'function ref on a Teleport %s is called after its placeholder is inserted',
    async (_, content) => {
      const data = ref({ show: false })
      const target = document.createElement('div')
      const calls: boolean[] = []
      const record = (el: Node | null) => {
        if (el) calls.push(el.parentNode !== null)
      }
      const App = compile(
        `<template>
          ${content}
        </template>`,
        data,
        { target, record },
      )
      define(App).render()

      data.value.show = true
      await nextTick()
      expect(calls).toEqual([true])
    },
  )

  test('function ref on a kept-alive component is called after it is moved back', async () => {
    const data = ref({ show: false })
    const calls: (boolean | null)[] = []
    const children = new Set<unknown>()
    const record = (child: unknown) => {
      if (child) children.add(child)
      calls.push(child ? document.getElementById('child') !== null : null)
    }
    const Child = compile(
      `<template>
        <input id="child" />
      </template>`,
      data,
    )
    const App = compile(
      `<template>
        <div>
          <KeepAlive>
            <components.Child
              v-if="data.show"
              :ref="components.record"
            />
          </KeepAlive>
        </div>
      </template>`,
      data,
      { Child, record },
    )
    define(App).render()

    for (const show of [true, false, true, false, true]) {
      data.value.show = show
      await nextTick()
    }
    expect(calls).toEqual([true, null, true, null, true])
    expect(children.size).toBe(1)
  })

  test('function ref turned on while a kept-alive component is moved back is called before post watchers', async () => {
    const data = ref({ show: true, on: false })
    const log: string[] = []
    const record = (child: unknown) => {
      log.push(child ? 'ref' : 'null')
    }
    const Child = compile(
      `<template>
        <input />
      </template>`,
      data,
    )
    const App = compile(
      `<script setup vapor>
        import { watch } from 'vue'
        const data = _data
        const components = _components
        watch(
          () => data.value.show,
          () => components.log.push('post'),
          { flush: 'post' },
        )
      </script>
      <template>
        <Transition
          :css="false"
          @before-enter="data.on = true"
        >
          <KeepAlive>
            <components.Child
              v-if="data.show"
              :ref="data.on ? components.record : null"
            />
          </KeepAlive>
        </Transition>
      </template>`,
      data,
      { Child, record, log },
    )
    define(App).render()

    data.value.show = false
    await nextTick()
    expect(log).toEqual(['post'])

    data.value.show = true
    await nextTick()
    expect(log).toEqual(['post', 'ref', 'post'])
  })

  test.each([
    ['an element', '<button>ok</button>', 'BUTTON'],
    ['text', 'ok', '#text'],
  ])(
    'function ref on a root slot outlet observes the insertion of %s',
    (_, content, nodeName) => {
      const data = ref({})
      const calls: unknown[][] = []
      const capture = (el: Node | null) => {
        if (el) calls.push([el.nodeName, el.isConnected])
      }
      const Child = compile(
        `<template>
          <slot :ref="components.capture" />
        </template>`,
        data,
        { capture },
      )
      const App = compile(
        `<template>
          <components.Child>
            ${content}
          </components.Child>
        </template>`,
        data,
        { Child },
      )
      define(App).render()

      expect(calls).toEqual([[nodeName, true]])
    },
  )

  test('refs on a nested slot outlet and its content are cleared independently', () => {
    const data = ref({})
    const outlet = vi.fn()
    const content = vi.fn()
    const Child = compile(
      `<template><div><slot :ref="components.outlet" /></div></template>`,
      data,
      { outlet },
    )
    const App = compile(
      `<template>
        <components.Child><button :ref="components.content" /></components.Child>
      </template>`,
      data,
      { Child, content },
    )
    const { app, host } = define(App).render()
    const button = host.querySelector('button')
    app.unmount()
    expect(content.mock.calls.map(([el]) => el)).toEqual([button, null])
    expect(outlet.mock.calls.map(([el]) => el)).toEqual([button, null])
  })

  test('ref on a root slot outlet follows its resolved async component', async () => {
    const data = ref({})
    const capture = vi.fn()
    const Child = compile(
      `<template><slot :ref="components.capture" /></template>`,
      data,
      { capture },
    )
    const Async = defineVaporAsyncComponent(async () =>
      compile(
        `<script setup>defineExpose({ ready: true })</script>
         <template><button /></template>`,
        data,
      ),
    )
    const App = compile(
      `<template><components.Child><components.Async /></components.Child></template>`,
      data,
      { Child, Async },
    )
    const { host, app } = define(App).render()
    await timeout()
    expect(host.querySelector('button')).not.toBeNull()
    expect(capture.mock.lastCall![0]).toEqual({ ready: true })
    app.unmount()
  })

  test('function ref on a cached component reused by another branch is unset for the old branch, then set for the new one', async () => {
    const data = ref({ tab: 'first' })
    const Child = compile(
      `<template>
        <input id="child" />
      </template>`,
      data,
    )
    const calls: string[] = []
    const log = (name: string) => (child: unknown) => {
      const where = document.getElementById('child') ? 'child' : 'stored'
      calls.push(`${name}(${child ? where : 'null'})`)
    }
    const App = compile(
      `<template>
        <KeepAlive>
          <template v-if="data.tab === 'first'">
            <components.Child key="shared" :ref="components.first" />
          </template>
          <template v-else>
            <components.Child key="shared" :ref="components.second" />
          </template>
        </KeepAlive>
      </template>`,
      data,
      { Child, first: log('first'), second: log('second') },
    )
    const host = document.createElement('section')
    document.body.appendChild(host)
    const app = runtimeVapor.createVaporApp(App)
    app.mount(host)
    const input = host.querySelector('input')
    expect(calls).toEqual(['first(child)'])

    calls.length = 0
    data.value.tab = 'second'
    await nextTick()
    expect(host.querySelector('input')).toBe(input)
    expect(calls).toEqual(['first(null)', 'second(child)'])

    calls.length = 0
    data.value.tab = 'first'
    await nextTick()
    expect(host.querySelector('input')).toBe(input)
    expect(calls).toEqual(['second(null)', 'first(child)'])
    app.unmount()
  })

  test('function ref replacing a string ref is called on an element its consumer detached', async () => {
    const data = ref<{ binding: unknown }>({ binding: 'field' })
    const calls: string[] = []
    const record = (el: unknown) => {
      calls.push(el ? 'set' : 'null')
    }
    const App = compile(
      `<template>
        <input :ref="data.binding" />
      </template>`,
      data,
    )
    const { host, app } = define(App).render()
    const input = host.querySelector('input')!

    input.remove()
    data.value.binding = record
    await nextTick()
    expect(calls).toEqual(['set'])

    host.appendChild(input)
    app.unmount()
    expect(calls).toEqual(['set', 'null'])
  })

  test('static element ref with useTemplateRef across v-if branches and unmount', async () => {
    const data = ref({ branch: 1 })
    let inputRef: ShallowRef<HTMLElement | null>
    const App = compile(
      `<script setup vapor>
        import { useTemplateRef } from 'vue'
        const data = _data
        const input = useTemplateRef('input')
        _components.capture(input)
      </script>
      <template>
        <input v-if="data.branch === 1" ref="input" id="a" />
        <textarea v-else-if="data.branch === 2" ref="input" id="b" />
        <span v-else>none</span>
      </template>`,
      data,
      {
        capture(r: ShallowRef<HTMLElement | null>) {
          inputRef = r
        },
      },
    )

    const { host, app } = define(App).render()
    expect(inputRef!.value).toBe(host.querySelector('#a'))

    data.value.branch = 2
    await nextTick()
    expect(inputRef!.value).toBe(host.querySelector('#b'))

    // Rapid toggle before post-flush should not leave a stale ref behind
    data.value.branch = 1
    data.value.branch = 0
    await nextTick()
    expect(inputRef!.value).toBe(null)

    data.value.branch = 1
    await nextTick()
    expect(inputRef!.value).toBe(host.querySelector('#a'))

    app.unmount()
    expect(inputRef!.value).toBe(null)
  })

  test('static element ref does not overwrite setup ref when useTemplateRef owns key in prod mode', () => {
    __DEV__ = false
    try {
      const data = ref({})
      let fooVal: any
      let fooRef: ShallowRef<HTMLElement | null>
      const App = compile(
        `<script setup vapor>
          import { ref, useTemplateRef } from 'vue'
          const foo = ref('hello')
          const el = useTemplateRef('foo')
          _components.capture(foo, el)
        </script>
        <template>
          <div ref="foo" id="target" />
        </template>`,
        data,
        {
          capture(a: any, b: ShallowRef<HTMLElement | null>) {
            fooVal = a
            fooRef = b
          },
        },
      )

      const { host, app } = define(App).render()
      expect(fooVal.value).toBe('hello')
      expect(fooRef!.value).toBe(host.querySelector('#target'))

      app.unmount()
      expect(fooVal.value).toBe('hello')
      expect(fooRef!.value).toBe(null)
    } finally {
      __DEV__ = true
    }
  })

  test('static ref respects useTemplateRef registered in onBeforeMount', () => {
    let field!: ShallowRef<string>
    let outlet!: ShallowRef<Element | null>
    const App = compile(
      `<script setup vapor>
        import { onBeforeMount, ref, useTemplateRef } from 'vue'
        const field = ref('seed')
        onBeforeMount(() => _components.capture(field, useTemplateRef('field')))
      </script>
      <template><input ref="field" /></template>`,
      ref({}),
      {
        capture(a: typeof field, b: typeof outlet) {
          field = a
          outlet = b
        },
      },
    )

    const { host, app } = define(App).render()
    expect(outlet.value).toBe(host.querySelector('input'))
    expect(field.value).toBe('seed')
    app.unmount()
    expect(outlet.value).toBeNull()
    expect(field.value).toBe('seed')
  })
})

describe('interop: template ref', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  const triggerEvent = (type: string, el: Element) => {
    const event = new Event(type, { bubbles: true })
    el.dispatchEvent(event)
  }

  delegateEvents('click')

  async function testTemplateRefInterop(
    code: string,
    components: Record<string, { code: string; vapor: boolean }> = {},
    data: any = {},
    { vapor = false } = {},
  ) {
    const clientComponents: any = {}
    for (const key in components) {
      const comp = components[key]
      const code = comp.code
      const isVaporComp = !!comp.vapor
      clientComponents[key] = compile(code, data, clientComponents, {
        vapor: isVaporComp,
      })
    }

    const clientComp = compile(code, data, clientComponents, {
      vapor,
    })

    const app = (vapor ? runtimeVapor.createVaporApp : runtimeDom.createApp)(
      clientComp,
    )
    app.use(runtimeVapor.vaporInteropPlugin)

    const container = document.createElement('div')
    document.body.appendChild(container)
    app.mount(container)
    return { container }
  }

  test('vdom app: useTemplateRef with vapor child', async () => {
    const { container } = await testTemplateRefInterop(
      `<script setup>
        import { useTemplateRef } from 'vue'
        const components = _components;
        const elRef = useTemplateRef('el')
        function click() {
          elRef.value.change()
        }
      </script>
      <template>
        <button class="btn" @click="click"></button>
        <components.VaporChild ref="el"/>
      </template>`,
      {
        VaporChild: {
          code: `
            <script vapor>
              import { ref } from 'vue'
              const msg = ref('foo')
              function change(){
                msg.value = 'bar'
              }
              defineExpose({ change })
            </script>
            <template><div>{{msg}}</div></template>
          `,
          vapor: true,
        },
      },
    )

    expect(container.innerHTML).toBe(
      `<button class="btn"></button><div>foo</div>`,
    )

    const btn = container.querySelector('.btn')
    triggerEvent('click', btn!)
    await nextTick()
    expect(container.innerHTML).toBe(
      `<button class="btn"></button><div>bar</div>`,
    )
  })

  test('vdom app: static ref with vapor child', async () => {
    const { container } = await testTemplateRefInterop(
      `<script setup>
        import { ref } from 'vue'
        const components = _components;
        const elRef = ref(null)
        function click() {
          elRef.value.change()
        }
      </script>
      <template>
        <button class="btn" @click="click"></button>
        <components.VaporChild ref="elRef"/>
      </template>`,
      {
        VaporChild: {
          code: `
            <script vapor>
              import { ref } from 'vue'
              const msg = ref('foo')
              function change(){
                msg.value = 'bar'
              }
              defineExpose({ change })
            </script>
            <template><div>{{msg}}</div></template>
          `,
          vapor: true,
        },
      },
    )

    expect(container.innerHTML).toBe(
      `<button class="btn"></button><div>foo</div>`,
    )

    const btn = container.querySelector('.btn')
    triggerEvent('click', btn!)
    await nextTick()
    expect(container.innerHTML).toBe(
      `<button class="btn"></button><div>bar</div>`,
    )
  })

  test('vapor app: useTemplateRef with vdom child', async () => {
    const { container } = await testTemplateRefInterop(
      `<script vapor>
        import { useTemplateRef } from 'vue'
        const components = _components;
        const elRef = useTemplateRef('el')
        function click() {
          elRef.value.change()
        }
      </script>
      <template>
        <button class="btn" @click="click"></button>
        <components.VDOMChild ref="el"/>
      </template>`,
      {
        VDOMChild: {
          code: `
            <script setup>
              import { ref } from 'vue'
              const msg = ref('foo')
              function change(){
                msg.value = 'bar'
              }
              defineExpose({ change })
            </script>
            <template><div>{{msg}}</div></template>
          `,
          vapor: false,
        },
      },
      undefined,
      { vapor: true },
    )

    expect(container.innerHTML).toBe(
      `<button class="btn"></button><div>foo</div>`,
    )

    const btn = container.querySelector('.btn')
    triggerEvent('click', btn!)
    await nextTick()
    expect(container.innerHTML).toBe(
      `<button class="btn"></button><div>bar</div>`,
    )
  })

  test('vapor app: useTemplateRef with vdom child + insertionState', async () => {
    const { container } = await testTemplateRefInterop(
      `<script vapor>
        import { useTemplateRef } from 'vue'
        const components = _components;
        const elRef = useTemplateRef('el')
        function click() {
          elRef.value.change()
        }
      </script>
      <template>
        <div>
          <button class="btn" @click="click"></button>
          <components.VDOMChild ref="el"/>
        </div>
      </template>`,
      {
        VDOMChild: {
          code: `
            <script setup>
              import { ref } from 'vue'
              const msg = ref('foo')
              function change(){
                msg.value = 'bar'
              }
              defineExpose({ change })
            </script>
            <template><div>{{msg}}</div></template>
          `,
          vapor: false,
        },
      },
      undefined,
      { vapor: true },
    )

    expect(container.innerHTML).toBe(
      `<div><button class="btn"></button><div>foo</div></div>`,
    )

    const btn = container.querySelector('.btn')
    triggerEvent('click', btn!)
    await nextTick()
    expect(container.innerHTML).toBe(
      `<div><button class="btn"></button><div>bar</div></div>`,
    )
  })

  // Slot content declared by a Vapor owner but rendered by a VDOM child: the
  // ref must land on the owner, not on the component executing the slot.
  test('vapor app: ref in slot passed to vdom child binds to the owner', async () => {
    const { container } = await testTemplateRefInterop(
      `<script setup>
        import { useTemplateRef } from 'vue'
        const components = _components;
        const elRef = useTemplateRef('el')
        function click() {
          elRef.value.textContent = 'changed'
        }
      </script>
      <template>
        <button class="btn" @click="click"></button>
        <components.VdomChild><div ref="el">slotted</div></components.VdomChild>
      </template>`,
      {
        VdomChild: {
          code: `
          <template>
            <slot/>
          </template>`,
          vapor: false,
        },
      },
      {},
      { vapor: true },
    )

    expect(container.innerHTML).contains('slotted')
    triggerEvent('click', container.querySelector('.btn')!)
    await nextTick()
    expect(container.innerHTML).contains('changed')
  })

  test('vapor app: static ref with vdom child', async () => {
    const { container } = await testTemplateRefInterop(
      `<script vapor>
        import { ref } from 'vue'
        const components = _components;
        const elRef = ref(null)
        function click() {
          elRef.value.change()
        }
      </script>
      <template>
        <button class="btn" @click="click"></button>
        <components.VDomChild ref="elRef"/>
      </template>`,
      {
        VDomChild: {
          code: `
            <script setup>
              import { ref } from 'vue'
              const msg = ref('foo')
              function change(){
                msg.value = 'bar'
              }
              defineExpose({ change })
            </script>
            <template><div>{{msg}}</div></template>
          `,
          vapor: false,
        },
      },
      undefined,
      { vapor: true },
    )

    expect(container.innerHTML).toBe(
      `<button class="btn"></button><div>foo</div>`,
    )

    const btn = container.querySelector('.btn')
    triggerEvent('click', btn!)
    await nextTick()
    expect(container.innerHTML).toBe(
      `<button class="btn"></button><div>bar</div>`,
    )
  })

  test('function ref on a component with a pending async setup does not wait for it', async () => {
    const calls: (string | null)[] = []
    let resolve!: () => void
    const data = {
      wait: new Promise<void>(r => (resolve = r)),
      record: (child: { name: string } | null) =>
        calls.push(child && child.name),
    }
    const { container } = await testTemplateRefInterop(
      `<script setup>
        const components = _components
      </script>
      <template>
        <Suspense>
          <components.Owner />
          <template #fallback>waiting</template>
        </Suspense>
      </template>`,
      {
        Child: {
          code: `<script setup vapor>
            defineExpose({ name: 'child' })
            await _data.wait
          </script>
          <template>
            <button>ready</button>
          </template>`,
          vapor: true,
        },
        Owner: {
          code: `<script setup vapor>
            const data = _data
            const components = _components
          </script>
          <template>
            <components.Child :ref="data.record" />
          </template>`,
          vapor: true,
        },
      },
      data,
    )
    expect(container.textContent).toBe('waiting')
    expect(calls).toEqual(['child'])

    resolve()
    await timeout()
    await nextTick()
    expect(container.textContent).toBe('ready')
    expect(calls).toEqual(['child'])
  })

  test.each([false, true])(
    'function ref on a kept-alive vdom component is called after it is moved back (async: %s)',
    async isAsync => {
      const data = ref({ show: true })
      const Inner = compile(
        `<script setup>
          defineExpose({ name: 'child' })
        </script>
        <template>
          <input />
        </template>`,
        data,
        {},
        { vapor: false },
      )
      const Child = isAsync
        ? runtimeDom.defineAsyncComponent(() => Promise.resolve(Inner))
        : Inner
      const calls: [string, boolean][] = []
      let input: HTMLInputElement | null = null
      const record = (child: { name: string } | null) => {
        if (child && input) calls.push([child.name, input.isConnected])
      }
      const App = compile(
        `<script setup vapor>
          const data = _data
          const components = _components
        </script>
        <template>
          <main>
            <KeepAlive>
              <components.Child
                v-if="data.show"
                :ref="components.record"
              />
            </KeepAlive>
          </main>
        </template>`,
        data,
        { Child, record },
      )
      const host = document.createElement('section')
      document.body.appendChild(host)
      const app = runtimeVapor.createVaporApp(App)
      app.use(runtimeVapor.vaporInteropPlugin)
      app.mount(host)
      await timeout()
      input = host.querySelector('input')
      expect(input).not.toBeNull()

      data.value.show = false
      await nextTick()
      data.value.show = true
      await nextTick()
      expect(calls).toEqual([['child', true]])
      expect(host.querySelector('input')).toBe(input)
      app.unmount()
    },
  )

  test('function ref on a kept-alive vdom component still tracks reactive reads after it is moved back', async () => {
    const data = ref({ show: true, n: 0 })
    const Child = compile(
      `<script setup>
        const data = _data
      </script>
      <template>
        <input />
      </template>`,
      data,
      {},
      { vapor: false },
    )
    const calls: number[] = []
    const record = (child: unknown) => {
      if (child) calls.push(data.value.n)
    }
    const App = compile(
      `<script setup vapor>
        const data = _data
        const components = _components
      </script>
      <template>
        <KeepAlive>
          <components.Child
            v-if="data.show"
            :ref="components.record"
          />
        </KeepAlive>
      </template>`,
      data,
      { Child, record },
    )
    const host = document.createElement('section')
    document.body.appendChild(host)
    const app = runtimeVapor.createVaporApp(App)
    app.use(runtimeVapor.vaporInteropPlugin)
    app.mount(host)

    data.value.show = false
    await nextTick()
    data.value.show = true
    await nextTick()
    calls.length = 0
    data.value.n++
    await nextTick()
    expect(calls).toEqual([1])
    app.unmount()
  })

  test('effects created by a function ref on a kept-alive vdom component stop with its branch', async () => {
    const data = ref({ show: true, n: 0 })
    const hooks = { runs: 0 }
    const Child = compile(
      `<script setup>
        const data = _data
      </script>
      <template>
        <input />
      </template>`,
      data,
      {},
      { vapor: false },
    )
    const App = compile(
      `<script setup vapor>
        import { watchEffect } from 'vue'
        const data = _data
        const components = _components
        let mounted = false
        function attach(child) {
          if (!child) return
          // only the calls made on reactivation
          if (!mounted) return (mounted = true)
          watchEffect(() => {
            data.value.n
            components.hooks.runs++
          })
        }
      </script>
      <template>
        <KeepAlive>
          <components.Child
            v-if="data.show"
            :ref="attach"
          />
        </KeepAlive>
      </template>`,
      data,
      { Child, hooks },
    )
    const host = document.createElement('section')
    document.body.appendChild(host)
    const app = runtimeVapor.createVaporApp(App)
    app.use(runtimeVapor.vaporInteropPlugin)
    app.mount(host)

    const active: number[] = []
    const hidden: number[] = []
    for (let i = 0; i < 3; i++) {
      data.value.show = false
      await nextTick()
      hooks.runs = 0
      data.value.n++
      await nextTick()
      hidden.push(hooks.runs)
      data.value.show = true
      await nextTick()
      hooks.runs = 0
      data.value.n++
      await nextTick()
      active.push(hooks.runs)
    }
    expect(active).toEqual([1, 1, 1])
    expect(hidden).toEqual([0, 0, 0])
    app.unmount()
  })

  test.each([
    ['at the root', `<components.Child :ref="components.record" />`],
    [
      'under v-if',
      `<main>
        <components.Child
          v-if="data.show"
          :ref="components.record"
        />
      </main>`,
    ],
    [
      'under v-if at the root',
      `<components.Child
        v-if="data.show"
        :ref="components.record"
      />`,
    ],
    [
      'under v-for',
      `<main>
        <components.Child
          v-for="i in data.list"
          :key="i"
          :ref="components.record"
        />
      </main>`,
    ],
    [
      'in slot content',
      `<components.Wrap>
        <components.Child :ref="components.record" />
      </components.Wrap>`,
    ],
  ])(
    'function ref on a vdom component still tracks reactive reads after insertion (%s)',
    async (_, template) => {
      const data = ref({ show: true, list: [1], n: 0 })
      const Child = compile(
        `<script setup>
          const data = _data
        </script>
        <template>
          <input />
        </template>`,
        data,
        {},
        { vapor: false },
      )
      const Wrap = compile(
        `<template>
          <div>
            <slot />
          </div>
        </template>`,
        data,
      )
      const calls: number[] = []
      const record = (child: unknown) => {
        if (child) calls.push(data.value.n)
      }
      const App = compile(
        `<script setup vapor>
          const data = _data
          const components = _components
        </script>
        <template>
          ${template}
        </template>`,
        data,
        { Child, Wrap, record },
      )
      const host = document.createElement('section')
      document.body.appendChild(host)
      const app = runtimeVapor.createVaporApp(App)
      app.use(runtimeVapor.vaporInteropPlugin)
      app.mount(host)
      expect(calls).toEqual([0])

      data.value.n++
      await nextTick()
      expect(calls).toEqual([0, 1])
      app.unmount()
    },
  )

  test('effects created by a function ref on a vdom component at insertion stop with its branch', async () => {
    const data = ref({ show: true, n: 0 })
    const hooks = { runs: 0 }
    const Child = compile(
      `<script setup>
        const data = _data
      </script>
      <template>
        <input />
      </template>`,
      data,
      {},
      { vapor: false },
    )
    const App = compile(
      `<script setup vapor>
        import { watchEffect } from 'vue'
        const data = _data
        const components = _components
        function attach(child) {
          if (!child) return
          watchEffect(() => {
            data.value.n
            components.hooks.runs++
          })
        }
      </script>
      <template>
        <components.Child
          v-if="data.show"
          :ref="attach"
        />
      </template>`,
      data,
      { Child, hooks },
    )
    const host = document.createElement('section')
    document.body.appendChild(host)
    const app = runtimeVapor.createVaporApp(App)
    app.use(runtimeVapor.vaporInteropPlugin)
    app.mount(host)
    expect(hooks.runs).toBe(1)

    data.value.show = false
    await nextTick()
    hooks.runs = 0
    data.value.n++
    await nextTick()
    expect(hooks.runs).toBe(0)
    app.unmount()
  })

  test.each([
    [
      'at the root',
      `<components.Child
        :label="data.label"
        :ref="components.record"
      />`,
    ],
    [
      'in an element',
      `<main>
        <components.Child
          :label="data.label"
          :ref="components.record"
        />
      </main>`,
    ],
  ])(
    'function ref on a vdom component reading one of its props is called once, after the child is patched (%s)',
    async (_, template) => {
      const data = ref({ label: 'old' })
      const Child = compile(
        `<script setup>
          defineProps(['label'])
        </script>
        <template>
          <span>{{ label }}</span>
        </template>`,
        data,
        {},
        { vapor: false },
      )
      const calls: string[] = []
      const record = (child: { $el: Element } | null) => {
        if (child) calls.push(`${data.value.label}/${child.$el.textContent}`)
      }
      const App = compile(
        `<script setup vapor>
          const data = _data
          const components = _components
        </script>
        <template>
          ${template}
        </template>`,
        data,
        { Child, record },
      )
      const host = document.createElement('section')
      document.body.appendChild(host)
      const app = runtimeVapor.createVaporApp(App)
      app.use(runtimeVapor.vaporInteropPlugin)
      app.mount(host)
      expect(calls).toEqual(['old/old'])

      data.value.label = 'new'
      await nextTick()
      expect(calls).toEqual(['old/old', 'new/new'])
      app.unmount()
    },
  )

  test.each([
    [
      'at the root',
      `<component
        :is="components[data.tab]"
        :ref="components.record"
      />`,
    ],
    [
      'in an element',
      `<main>
        <component
          :is="components[data.tab]"
          :ref="components.record"
        />
      </main>`,
    ],
    [
      'in KeepAlive',
      `<KeepAlive>
        <component
          :is="components[data.tab]"
          :ref="components.record"
        />
      </KeepAlive>`,
    ],
  ])(
    'function ref on a dynamic vdom component reading what switches it is called once, for the new component only (%s)',
    async (_, template) => {
      const data = ref({ tab: 'A', n: 0 })
      const page = (name: string) =>
        compile(
          `<script setup>
            defineExpose({ name: '${name}' })
          </script>
          <template>
            <p>${name}</p>
          </template>`,
          data,
          {},
          { vapor: false },
        )
      const calls: string[] = []
      const record = (child: { name: string } | null) => {
        calls.push(
          child ? `${data.value.tab}/${child.name}/${data.value.n}` : 'clear',
        )
      }
      const App = compile(
        `<script setup vapor>
          const data = _data
          const components = _components
        </script>
        <template>
          ${template}
        </template>`,
        data,
        { A: page('A'), B: page('B'), record },
      )
      const host = document.createElement('section')
      document.body.appendChild(host)
      const app = runtimeVapor.createVaporApp(App)
      app.use(runtimeVapor.vaporInteropPlugin)
      app.mount(host)
      expect(calls).toEqual(['A/A/0'])

      data.value.tab = 'B'
      await nextTick()
      expect(calls).toEqual(['A/A/0', 'clear', 'B/B/0'])

      data.value.n++
      await nextTick()
      expect(calls).toEqual(['A/A/0', 'clear', 'B/B/0', 'B/B/1'])

      data.value.tab = 'A'
      await nextTick()
      expect(calls).toEqual([
        'A/A/0',
        'clear',
        'B/B/0',
        'B/B/1',
        'clear',
        'A/A/1',
      ])
      app.unmount()
    },
  )

  test.each([
    [
      'at the root',
      `<components.Child
        :link="data.link"
        :ref="components.record"
      />`,
    ],
    [
      'in an element',
      `<main>
        <components.Child
          :link="data.link"
          :ref="components.record"
        />
      </main>`,
    ],
  ])(
    'function ref on a vdom component no longer tracks what only an earlier call read (%s)',
    async (_, template) => {
      const data = ref({
        link: false,
        labels: { BUTTON: 'button', A: 'link' } as Record<string, string>,
      })
      const Child = compile(
        `<script setup>
          defineProps(['link'])
        </script>
        <template>
          <a v-if="link">docs</a>
          <button v-else>docs</button>
        </template>`,
        data,
        {},
        { vapor: false },
      )
      const calls: string[] = []
      const record = (child: { $el: Element } | null) => {
        if (child) calls.push(data.value.labels[child.$el.tagName])
      }
      const App = compile(
        `<script setup vapor>
          const data = _data
          const components = _components
        </script>
        <template>
          ${template}
        </template>`,
        data,
        { Child, record },
      )
      const host = document.createElement('section')
      document.body.appendChild(host)
      const app = runtimeVapor.createVaporApp(App)
      app.use(runtimeVapor.vaporInteropPlugin)
      app.mount(host)
      expect(calls).toEqual(['button'])

      data.value.link = true
      await nextTick()
      expect(calls).toEqual(['button', 'link'])

      data.value.labels.BUTTON = 'changed'
      await nextTick()
      expect(calls).toEqual(['button', 'link'])

      data.value.labels.A = 'changed'
      await nextTick()
      expect(calls).toEqual(['button', 'link', 'changed'])
      app.unmount()
    },
  )

  test('function ref on a vdom component reading a computed is not called again while its value is the same', async () => {
    const data = ref({ n: 0 })
    const big = computed(() => data.value.n > 5)
    const Child = compile(
      `<script setup>
        const data = _data
      </script>
      <template>
        <input />
      </template>`,
      data,
      {},
      { vapor: false },
    )
    const calls: boolean[] = []
    const record = (child: unknown) => {
      if (child) calls.push(big.value)
    }
    const App = compile(
      `<script setup vapor>
        const components = _components
      </script>
      <template>
        <components.Child :ref="components.record" />
      </template>`,
      data,
      { Child, record },
    )
    const host = document.createElement('section')
    document.body.appendChild(host)
    const app = runtimeVapor.createVaporApp(App)
    app.use(runtimeVapor.vaporInteropPlugin)
    app.mount(host)

    data.value.n++
    await nextTick()
    expect(calls).toEqual([false])

    data.value.n = 9
    await nextTick()
    expect(calls).toEqual([false, true])
    app.unmount()
  })

  test('function ref on a vdom component writing what it reads is called again until it settles', async () => {
    const data = ref({ n: 0 })
    const Child = compile(
      `<script setup>
        const data = _data
      </script>
      <template>
        <input />
      </template>`,
      data,
      {},
      { vapor: false },
    )
    const calls: number[] = []
    const record = (child: unknown) => {
      if (child) {
        calls.push(data.value.n)
        if (data.value.n < 2) data.value.n++
      }
    }
    const App = compile(
      `<script setup vapor>
        const components = _components
      </script>
      <template>
        <components.Child :ref="components.record" />
      </template>`,
      data,
      { Child, record },
    )
    const host = document.createElement('section')
    document.body.appendChild(host)
    const app = runtimeVapor.createVaporApp(App)
    app.use(runtimeVapor.vaporInteropPlugin)
    app.mount(host)
    await nextTick()
    expect(calls).toEqual([0, 1, 2])
    app.unmount()
  })

  test('function ref on a vdom component under v-once is not called again', async () => {
    const data = ref({ n: 0 })
    const Child = compile(
      `<script setup>
        const data = _data
      </script>
      <template>
        <input />
      </template>`,
      data,
      {},
      { vapor: false },
    )
    const calls: number[] = []
    const record = (child: unknown) => {
      if (child) calls.push(data.value.n)
    }
    const App = compile(
      `<script setup vapor>
        const components = _components
      </script>
      <template>
        <main>
          <components.Child
            v-once
            :ref="components.record"
          />
        </main>
      </template>`,
      data,
      { Child, record },
    )
    const host = document.createElement('section')
    document.body.appendChild(host)
    const app = runtimeVapor.createVaporApp(App)
    app.use(runtimeVapor.vaporInteropPlugin)
    app.mount(host)

    data.value.n++
    await nextTick()
    expect(calls).toEqual([0])
    app.unmount()
  })

  test('function ref turned off on a vdom component no longer tracks what it read', async () => {
    const data = ref({ on: true, n: 0 })
    let evals = 0
    const double = computed(() => (evals++, data.value.n * 2))
    const Child = compile(
      `<script setup>
        const data = _data
      </script>
      <template>
        <input />
      </template>`,
      data,
      {},
      { vapor: false },
    )
    const record = (child: unknown) => {
      if (child) double.value
    }
    const App = compile(
      `<script setup vapor>
        const data = _data
        const components = _components
      </script>
      <template>
        <components.Child :ref="data.on ? components.record : null" />
      </template>`,
      data,
      { Child, record },
    )
    const host = document.createElement('section')
    document.body.appendChild(host)
    const app = runtimeVapor.createVaporApp(App)
    app.use(runtimeVapor.vaporInteropPlugin)
    app.mount(host)
    expect(evals).toBe(1)

    data.value.on = false
    await nextTick()
    data.value.n++
    await nextTick()
    expect(evals).toBe(1)
    app.unmount()
  })

  test('function ref on a resolved async vdom component mounted again still tracks reactive reads', async () => {
    const data = ref({ show: true, n: 0 })
    const Inner = compile(
      `<script setup>
        const data = _data
      </script>
      <template>
        <input />
      </template>`,
      data,
      {},
      { vapor: false },
    )
    const Child = runtimeDom.defineAsyncComponent(() => Promise.resolve(Inner))
    const calls: number[] = []
    const record = (child: unknown) => {
      if (child) calls.push(data.value.n)
    }
    const App = compile(
      `<script setup vapor>
        const data = _data
        const components = _components
      </script>
      <template>
        <main v-if="data.show">
          <components.Child :ref="components.record" />
        </main>
      </template>`,
      data,
      { Child, record },
    )
    const host = document.createElement('section')
    document.body.appendChild(host)
    const app = runtimeVapor.createVaporApp(App)
    app.use(runtimeVapor.vaporInteropPlugin)
    app.mount(host)
    await timeout()
    await nextTick()

    data.value.show = false
    await nextTick()
    data.value.show = true
    await nextTick()
    expect(calls).toEqual([0, 0])

    data.value.n++
    await nextTick()
    expect(calls).toEqual([0, 0, 1])
    app.unmount()
  })

  test('function ref on a cached vdom component reused by another branch still tracks reactive reads', async () => {
    const data = ref({ tab: 'first', n: 0 })
    const Child = compile(
      `<script setup>
        const data = _data
      </script>
      <template>
        <input />
      </template>`,
      data,
      {},
      { vapor: false },
    )
    const calls: string[] = []
    const first = (child: unknown) => {
      if (child) calls.push(`first:${data.value.n}`)
    }
    const second = (child: unknown) => {
      if (child) calls.push(`second:${data.value.n}`)
    }
    const App = compile(
      `<script setup vapor>
        const data = _data
        const components = _components
      </script>
      <template>
        <KeepAlive>
          <template v-if="data.tab === 'first'">
            <components.Child key="shared" :ref="components.first" />
          </template>
          <template v-else>
            <components.Child key="shared" :ref="components.second" />
          </template>
        </KeepAlive>
      </template>`,
      data,
      { Child, first, second },
    )
    const host = document.createElement('section')
    document.body.appendChild(host)
    const app = runtimeVapor.createVaporApp(App)
    app.use(runtimeVapor.vaporInteropPlugin)
    app.mount(host)
    const input = host.querySelector('input')

    data.value.tab = 'second'
    await nextTick()
    expect(host.querySelector('input')).toBe(input)
    calls.length = 0
    data.value.n++
    await nextTick()
    expect(calls).toEqual(['second:1'])

    data.value.tab = 'first'
    await nextTick()
    expect(host.querySelector('input')).toBe(input)
    calls.length = 0
    data.value.n++
    await nextTick()
    expect(calls).toEqual(['first:2'])
    app.unmount()
  })

  test('effects created by a function ref on a cached vdom component reused by another branch stay with that branch', async () => {
    const data = ref({ tab: 'first', include: ['CacheChild'], n: 0 })
    const hooks = { runs: 0 }
    const Child = compile(
      `<script setup>
        defineOptions({ name: 'CacheChild' })
      </script>
      <template>
        <input />
      </template>`,
      data,
      {},
      { vapor: false },
    )
    const App = compile(
      `<script setup vapor>
        import { watchEffect } from 'vue'
        const data = _data
        const components = _components
        let watching = false
        function first() {}
        function second(child) {
          if (!child || watching) return
          watching = true
          watchEffect(() => {
            data.value.n
            components.hooks.runs++
          })
        }
      </script>
      <template>
        <KeepAlive :include="data.include">
          <template v-if="data.tab === 'first'">
            <components.Child key="shared" :ref="first" />
          </template>
          <template v-else>
            <components.Child key="shared" :ref="second" />
          </template>
        </KeepAlive>
      </template>`,
      data,
      { Child, hooks },
    )
    const host = document.createElement('section')
    document.body.appendChild(host)
    const app = runtimeVapor.createVaporApp(App)
    app.use(runtimeVapor.vaporInteropPlugin)
    app.mount(host)
    const input = host.querySelector('input')

    data.value.tab = 'second'
    await nextTick()
    expect(host.querySelector('input')).toBe(input)
    hooks.runs = 0
    data.value.n++
    await nextTick()
    expect(hooks.runs).toBe(1)

    // no longer cached, still the one on the page
    data.value.include = []
    await nextTick()
    hooks.runs = 0
    data.value.n++
    await nextTick()
    expect(hooks.runs).toBe(1)

    app.unmount()
    hooks.runs = 0
    data.value.n++
    await nextTick()
    expect(hooks.runs).toBe(0)
  })

  test('function ref on a cached vdom component reused by another branch is unset for the old branch, then set for the new one', async () => {
    const data = ref({ tab: 'first' })
    const Child = compile(
      `<script setup>
        const data = _data
      </script>
      <template>
        <input />
      </template>`,
      data,
      {},
      { vapor: false },
    )
    const calls: string[] = []
    const log = (name: string) => (child: unknown) => {
      calls.push(`${name}(${child ? 'child' : 'null'})`)
    }
    const App = compile(
      `<template>
        <KeepAlive>
          <template v-if="data.tab === 'first'">
            <components.Child key="shared" :ref="components.first" />
          </template>
          <template v-else>
            <components.Child key="shared" :ref="components.second" />
          </template>
        </KeepAlive>
      </template>`,
      data,
      { Child, first: log('first'), second: log('second') },
    )
    const host = document.createElement('section')
    document.body.appendChild(host)
    const app = runtimeVapor.createVaporApp(App)
    app.use(runtimeVapor.vaporInteropPlugin)
    app.mount(host)
    const input = host.querySelector('input')
    expect(calls).toEqual(['first(child)'])

    calls.length = 0
    data.value.tab = 'second'
    await nextTick()
    expect(host.querySelector('input')).toBe(input)
    expect(calls).toEqual(['first(null)', 'second(child)'])

    calls.length = 0
    data.value.tab = 'first'
    await nextTick()
    expect(host.querySelector('input')).toBe(input)
    expect(calls).toEqual(['second(null)', 'first(child)'])
    app.unmount()
  })

  test('string ref on a cached vdom component reused by another branch moves to the ref of the new branch', async () => {
    const data = ref({ tab: 'first' })
    const Child = compile(
      `<script setup>
        const data = _data
      </script>
      <template>
        <input />
      </template>`,
      data,
      {},
      { vapor: false },
    )
    const refs = {} as Record<'a' | 'b', ShallowRef<any>>
    const App = compile(
      `<script setup vapor>
        import { ref } from 'vue'
        const data = _data
        const components = _components
        const a = ref(null)
        const b = ref(null)
        Object.assign(components.refs, { a, b })
      </script>
      <template>
        <KeepAlive>
          <template v-if="data.tab === 'first'">
            <components.Child key="shared" ref="a" />
          </template>
          <template v-else>
            <components.Child key="shared" ref="b" />
          </template>
        </KeepAlive>
      </template>`,
      data,
      { Child, refs },
    )
    const host = document.createElement('section')
    document.body.appendChild(host)
    const app = runtimeVapor.createVaporApp(App)
    app.use(runtimeVapor.vaporInteropPlugin)
    app.mount(host)
    const input = host.querySelector('input')
    expect(refs.a.value.$el).toBe(input)
    expect(refs.b.value).toBe(null)

    data.value.tab = 'second'
    await nextTick()
    expect(refs.a.value).toBe(null)
    expect(refs.b.value.$el).toBe(input)
    app.unmount()
  })

  test.each([
    'data.on ? components.second : null',
    'data.on && components.second',
  ])(
    'function ref on a cached vdom component reused by a branch whose ref is off (%s) is unset once',
    async binding => {
      const data = ref({ tab: 'first', on: false })
      const Child = compile(
        `<script setup>
          const data = _data
        </script>
        <template>
          <input />
        </template>`,
        data,
        {},
        { vapor: false },
      )
      const calls: string[] = []
      const log = (name: string) => (child: unknown) => {
        calls.push(`${name}(${child ? 'child' : 'null'})`)
      }
      const App = compile(
        `<template>
          <KeepAlive>
            <template v-if="data.tab === 'first'">
              <components.Child key="shared" :ref="components.first" />
            </template>
            <template v-else>
              <components.Child key="shared" :ref="${binding}" />
            </template>
          </KeepAlive>
        </template>`,
        data,
        { Child, first: log('first'), second: log('second') },
      )
      const host = document.createElement('section')
      document.body.appendChild(host)
      const app = runtimeVapor.createVaporApp(App)
      app.use(runtimeVapor.vaporInteropPlugin)
      app.mount(host)
      const input = host.querySelector('input')
      expect(calls).toEqual(['first(child)'])

      calls.length = 0
      data.value.tab = 'second'
      await nextTick()
      expect(host.querySelector('input')).toBe(input)
      expect(calls).toEqual(['first(null)'])

      data.value.on = true
      await nextTick()
      expect(calls).toEqual(['first(null)', 'second(child)'])
      app.unmount()
    },
  )

  test.each([
    ['component', false],
    ['resolved async component', true],
  ])(
    'function ref on a cached vdom %s is unset once around a branch without a ref',
    async (_, isAsync) => {
      const data = ref({ tab: 'first' })
      const Inner = compile(
        `<script setup>
          const data = _data
        </script>
        <template>
          <input />
        </template>`,
        data,
        {},
        { vapor: false },
      )
      const Child = isAsync
        ? defineAsyncComponent(() => Promise.resolve(Inner))
        : Inner
      const calls: string[] = []
      const log = (name: string) => (child: unknown) => {
        calls.push(`${name}(${child ? 'child' : 'null'})`)
      }
      const App = compile(
        `<template>
          <KeepAlive>
            <template v-if="data.tab === 'first'">
              <components.Child key="shared" :ref="components.first" />
            </template>
            <template v-else-if="data.tab === 'second'">
              <components.Child key="shared" />
            </template>
            <template v-else>
              <components.Child key="shared" :ref="components.third" />
            </template>
          </KeepAlive>
        </template>`,
        data,
        { Child, first: log('first'), third: log('third') },
      )
      const host = document.createElement('section')
      document.body.appendChild(host)
      const app = runtimeVapor.createVaporApp(App)
      app.use(runtimeVapor.vaporInteropPlugin)
      app.mount(host)
      await timeout()
      const input = host.querySelector('input')

      calls.length = 0
      data.value.tab = 'second'
      await nextTick()
      expect(host.querySelector('input')).toBe(input)
      expect(calls).toEqual(['first(null)'])

      calls.length = 0
      data.value.tab = 'third'
      await nextTick()
      expect(host.querySelector('input')).toBe(input)
      expect(calls).toEqual(['third(child)'])

      calls.length = 0
      data.value.tab = 'second'
      await nextTick()
      app.unmount()
      expect(calls).toEqual(['third(null)'])
    },
  )

  test('string ref in v-for turned off while its vdom async component is cached leaves the list', async () => {
    const data = ref({
      rows: [
        { id: 'a', show: true, on: true },
        { id: 'b', show: true, on: true },
      ],
    })
    const Inner = compile(
      `<script setup>
        defineProps(['id'])
      </script>
      <template>
        <input :id="id" />
      </template>`,
      data,
      {},
      { vapor: false },
    )
    const Child = defineAsyncComponent(() => Promise.resolve(Inner))
    const refs: { list?: ShallowRef<any[]> } = {}
    const App = compile(
      `<script setup vapor>
        import { useTemplateRef } from 'vue'
        const data = _data
        const components = _components
        components.refs.list = useTemplateRef('list')
      </script>
      <template>
        <section
          v-for="row in data.rows"
          :key="row.id"
        >
          <KeepAlive>
            <components.Child
              v-if="row.show"
              :id="row.id"
              :ref="row.on ? 'list' : null"
            />
          </KeepAlive>
        </section>
      </template>`,
      data,
      { Child, refs },
    )
    const host = document.createElement('section')
    document.body.appendChild(host)
    const app = runtimeVapor.createVaporApp(App)
    app.use(runtimeVapor.vaporInteropPlugin)
    app.mount(host)
    await timeout()
    await nextTick()
    const ids = () => refs.list!.value.map(child => child.$el.id).sort()
    expect(ids()).toEqual(['a', 'b'])

    const row = data.value.rows[0]
    row.show = false
    await nextTick()
    row.on = false
    await nextTick()
    row.show = true
    await nextTick()
    expect(ids()).toEqual(['b'])
    app.unmount()
    expect(ids()).toEqual([])
  })

  test('function ref on a pending vdom async component reused by another branch moves to its loading component', async () => {
    const data = ref({ tab: 'first' })
    const component = (kind: string) =>
      compile(
        `<script setup>
          defineExpose({ kind: '${kind}' })
        </script>
        <template>
          <input />
        </template>`,
        data,
        {},
        { vapor: false },
      )
    let resolve!: (page: unknown) => void
    const Page = defineAsyncComponent({
      loader: () => new Promise<any>(r => (resolve = r)),
      loadingComponent: component('loading'),
      delay: 0,
    })
    const calls: string[] = []
    const log = (name: string) => (child: any) => {
      calls.push(`${name}(${child ? child.kind : 'null'})`)
    }
    const App = compile(
      `<template>
        <KeepAlive>
          <template v-if="data.tab === 'first'">
            <components.Page key="shared" :ref="components.first" />
          </template>
          <template v-else>
            <components.Page key="shared" :ref="components.second" />
          </template>
        </KeepAlive>
      </template>`,
      data,
      { Page, first: log('first'), second: log('second') },
    )
    const host = document.createElement('section')
    document.body.appendChild(host)
    const app = runtimeVapor.createVaporApp(App)
    app.use(runtimeVapor.vaporInteropPlugin)
    app.mount(host)
    expect(calls).toEqual(['first(loading)'])

    calls.length = 0
    data.value.tab = 'second'
    await nextTick()
    expect(calls).toEqual(['first(null)', 'second(loading)'])

    calls.length = 0
    resolve(component('page'))
    await timeout()
    await nextTick()
    expect(calls).toEqual(['second(null)', 'second(page)'])
    app.unmount()
  })

  test.each([false, true])(
    'static ref on a dynamic vdom child is cleared once (switch to an element: %s)',
    async switchToElement => {
      const Child = compile(
        `<script setup>defineExpose({ name: 'child' })</script>
        <template><button /></template>`,
        ref({}),
        {},
        { vapor: false },
      )
      const view = shallowRef(Child)
      const calls: (string | null)[] = []
      const App = compile(
        `<script setup vapor>
          import { computed } from 'vue'
          const view = _data
          const out = computed({
            get: () => null,
            set: value => _components.calls.push(value && (value.nodeName || value.name)),
          })
        </script>
        <template><component :is="view" ref="out" /></template>`,
        view,
        { calls },
      )
      const app = runtimeVapor.createVaporApp(App)
      app.use(runtimeVapor.vaporInteropPlugin)
      app.mount(document.createElement('div'))
      if (switchToElement) {
        view.value = 'input'
        await nextTick()
      }
      app.unmount()
      expect(calls).toEqual(
        switchToElement ? ['child', null, 'INPUT', null] : ['child', null],
      )
    },
  )
})

// runs as a vdom app too: the vapor one has to match it
describe.each([
  ['vdom', false],
  ['vapor', true],
])('template ref: function ref on a dynamic component (%s)', (_, vapor) => {
  const define = (
    script: string,
    template: string,
    data: any,
    components: Record<string, any> = {},
  ) =>
    compile(
      `<script setup${vapor ? ' vapor' : ''}>
        const data = _data
        const components = _components
        ${script}
      </script>
      <template>
        ${template}
      </template>`,
      data,
      components,
      { vapor },
    )
  const mount = (App: any) => {
    const app = (vapor ? runtimeVapor.createVaporApp : runtimeDom.createApp)(
      App,
    )
    app.mount(document.createElement('section'))
    return app
  }

  test.each([
    [
      'at the root',
      `<component
        :is="components[data.tab]"
        :ref="components.record"
      />`,
    ],
    [
      'under v-for',
      `<component
        v-for="i in 1"
        :key="i"
        :is="components[data.tab]"
        :ref="components.record"
      />`,
    ],
    [
      'beside another binding',
      `<component
        :is="components[data.tab]"
        :ref="components.record"
      />
      <i>{{ data.tab }}</i>`,
    ],
  ])(
    'reading what switches it is called once, for the new component only (%s)',
    async (_, template) => {
      const data = ref({ tab: 'A', n: 0 })
      const page = (name: string) =>
        define(`defineExpose({ name: '${name}' })`, `<p>${name}</p>`, data)
      const calls: string[] = []
      const record = (child: { name: string } | null) => {
        calls.push(
          child ? `${data.value.tab}/${child.name}/${data.value.n}` : 'clear',
        )
      }
      const app = mount(
        define('', template, data, { A: page('A'), B: page('B'), record }),
      )
      expect(calls).toEqual(['A/A/0'])

      data.value.tab = 'B'
      await nextTick()
      expect(calls).toEqual(['A/A/0', 'clear', 'B/B/0'])

      data.value.n++
      await nextTick()
      expect(calls).toEqual(['A/A/0', 'clear', 'B/B/0', 'B/B/1'])

      data.value.tab = 'A'
      await nextTick()
      expect(calls).toEqual([
        'A/A/0',
        'clear',
        'B/B/0',
        'B/B/1',
        'clear',
        'A/A/1',
      ])
      app.unmount()
    },
  )

  test('a state read only while clearing the old target does not call it again', async () => {
    const data = ref({ tag: 'input', cleared: 0 })
    const calls: string[] = []
    const record = (el: Element | null) => {
      calls.push(
        el ? `${el.tagName}/${data.value.tag}` : `clear/${data.value.cleared}`,
      )
    }
    const app = mount(
      define(
        '',
        `<component
          :is="data.tag"
          :ref="components.record"
        />`,
        data,
        { record },
      ),
    )
    data.value.tag = 'textarea'
    await nextTick()
    expect(calls).toEqual(['INPUT/input', 'clear/0', 'TEXTAREA/textarea'])

    data.value.cleared++
    await nextTick()
    expect(calls).toEqual(['INPUT/input', 'clear/0', 'TEXTAREA/textarea'])
    app.unmount()
  })

  test('counting the cleared targets still calls the new one once', async () => {
    const data = ref({ tag: 'input', cleared: 0 })
    const calls: string[] = []
    const record = (el: Element | null) => {
      if (el) {
        calls.push(`${el.tagName}/${data.value.tag}`)
      } else {
        data.value.cleared++
        calls.push('clear')
      }
    }
    const app = mount(
      define(
        '',
        `<component
          :is="data.tag"
          :ref="components.record"
        />`,
        data,
        { record },
      ),
    )
    data.value.tag = 'textarea'
    await nextTick()
    expect(calls).toEqual(['INPUT/input', 'clear', 'TEXTAREA/textarea'])
    app.unmount()
  })

  test('a state read only while clearing a replaced function does not call the new one again', async () => {
    const data = ref({ tag: 'input', next: false, cleared: 0 })
    const calls: string[] = []
    const first = (el: Element | null) => {
      calls.push(
        el ? `first/${el.tagName}` : `first/clear/${data.value.cleared}`,
      )
    }
    const second = (el: Element | null) => {
      calls.push(el ? `second/${el.tagName}` : 'second/clear')
    }
    const app = mount(
      define(
        '',
        `<component
          :is="data.tag"
          :ref="data.next ? components.second : components.first"
        />`,
        data,
        { first, second },
      ),
    )
    data.value.tag = 'textarea'
    data.value.next = true
    await nextTick()
    expect(calls).toEqual(['first/INPUT', 'first/clear/0', 'second/TEXTAREA'])

    data.value.cleared++
    await nextTick()
    expect(calls).toEqual(['first/INPUT', 'first/clear/0', 'second/TEXTAREA'])
    app.unmount()
  })
})
