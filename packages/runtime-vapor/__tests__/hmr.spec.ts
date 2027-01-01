import {
  type HMRRuntime,
  Transition,
  TransitionGroup,
  type VNode,
  cloneVNode,
  computed,
  createApp,
  currentInstance,
  h,
  inject,
  nextTick,
  onActivated,
  onDeactivated,
  onMounted,
  onScopeDispose,
  onUnmounted,
  popWarningContext,
  provide,
  reactive,
  ref,
  renderSlot,
  setCurrentInstance,
  toDisplayString,
  vShow,
  warn,
  watchEffect,
  withDirectives,
} from '@vue/runtime-dom'
import {
  compileToVaporRender as compileToFunction,
  makeRender,
  runtimeDom,
} from './_utils'
import {
  createComponent,
  createSlot,
  createTemplateRefSetter,
  createVaporApp,
  createVaporSSRApp,
  defineVaporAsyncComponent,
  defineVaporComponent,
  delegateEvents,
  insert,
  renderEffect,
  setText,
  template,
  useVaporCssVars,
  vaporInteropPlugin,
} from '@vue/runtime-vapor'
import { BindingTypes } from '@vue/compiler-core'
import { compileScript, parse } from '@vue/compiler-sfc'
import type { VaporComponent } from '../src/component'

declare var __VUE_HMR_RUNTIME__: HMRRuntime
const { createRecord, rerender, reload } = __VUE_HMR_RUNTIME__

const define = makeRender()
const timeout = (n: number = 0) => new Promise(r => setTimeout(r, n))

const triggerEvent = (type: string, el: Element) => {
  const event = new Event(type, { bubbles: true })
  el.dispatchEvent(event)
}
delegateEvents('click')

beforeEach(() => {
  document.body.innerHTML = ''
})

describe('hot module replacement', () => {
  test('inject global runtime', () => {
    expect(createRecord).toBeDefined()
    expect(rerender).toBeDefined()
    expect(reload).toBeDefined()
  })

  test('createRecord', () => {
    expect(createRecord('test1', {})).toBe(true)
    // if id has already been created, should return false
    expect(createRecord('test1', {})).toBe(false)
  })

  test('rerender', async () => {
    const root = document.createElement('div')
    const parentId = 'test2-parent'
    const childId = 'test2-child'
    document.body.appendChild(root)

    const Child = defineVaporComponent({
      __hmrId: childId,
      render: compileToFunction('<div><slot/></div>'),
    })
    createRecord(childId, Child as any)

    const Parent = defineVaporComponent({
      __hmrId: parentId,
      components: { Child },
      setup() {
        const count = ref(0)
        return { count }
      },
      render: compileToFunction(
        `<div @click="count++">{{ count }}<Child>{{ count }}</Child></div>`,
      ),
    })
    createRecord(parentId, Parent as any)

    const { mount } = define(Parent).create()
    mount(root)
    expect(root.innerHTML).toBe(`<div>0<div>0</div></div>`)

    // Perform some state change. This change should be preserved after the
    // re-render!
    // triggerEvent(root.children[0] as TestElement, 'click')
    triggerEvent('click', root.children[0])
    await nextTick()
    expect(root.innerHTML).toBe(`<div>1<div>1</div></div>`)

    // Update text while preserving state
    rerender(
      parentId,
      compileToFunction(
        `<div @click="count++">{{ count }}!<Child>{{ count }}</Child></div>`,
      ),
    )
    expect(root.innerHTML).toBe(`<div>1!<div>1</div></div>`)

    // Should force child update on slot content change
    rerender(
      parentId,
      compileToFunction(
        `<div @click="count++">{{ count }}!<Child>{{ count }}!</Child></div>`,
      ),
    )
    expect(root.innerHTML).toBe(`<div>1!<div>1!</div></div>`)

    // Should force update element children despite block optimization
    rerender(
      parentId,
      compileToFunction(
        `<div @click="count++">{{ count }}<span>{{ count }}</span>
      <Child>{{ count }}!</Child>
    </div>`,
      ),
    )
    expect(root.innerHTML).toBe(`<div>1<span>1</span><div>1!</div></div>`)

    // Should force update child slot elements
    rerender(
      parentId,
      compileToFunction(
        `<div @click="count++">
      <Child><span>{{ count }}</span></Child>
    </div>`,
      ),
    )
    expect(root.innerHTML).toBe(`<div><div><span>1</span></div></div>`)
  })

  test('reload', async () => {
    const root = document.createElement('div')
    const childId = 'test3-child'
    const unmountSpy = vi.fn()
    const mountSpy = vi.fn()
    const Child = defineVaporComponent({
      __hmrId: childId,
      setup() {
        onUnmounted(unmountSpy)
        const count = ref(0)
        return { count }
      },
      render: compileToFunction(`<div @click="count++">{{ count }}</div>`),
    })
    createRecord(childId, Child as any)

    const Parent = defineVaporComponent({
      __hmrId: 'parentId',
      render: () => createComponent(Child),
    })

    define(Parent).create().mount(root)
    expect(root.innerHTML).toBe(`<div>0</div>`)

    reload(childId, {
      __hmrId: childId,
      setup() {
        onMounted(mountSpy)
        const count = ref(1)
        return { count }
      },
      render: compileToFunction(`<div @click="count++">{{ count }}</div>`),
    })
    await nextTick()
    expect(root.innerHTML).toBe(`<div>1</div>`)
    expect(unmountSpy).toHaveBeenCalledTimes(1)
    expect(mountSpy).toHaveBeenCalledTimes(1)
  })

  test('reload child should preserve parent setup effects', async () => {
    const root = document.createElement('div')
    const childId = 'test-reload-child-preserve-parent-effects'
    const parentCount = ref(0)
    const spy = vi.fn()

    const Child = defineVaporComponent({
      __hmrId: childId,
      render: () => template('<div>old</div>')(),
    })
    createRecord(childId, Child as any)

    const Parent = defineVaporComponent({
      setup() {
        watchEffect(() => spy(parentCount.value))
      },
      render: () => createComponent(Child),
    })

    createVaporApp(Parent).mount(root)
    expect(root.innerHTML).toBe(`<div>old</div>`)
    expect(spy).toHaveBeenLastCalledWith(0)

    reload(childId, {
      __vapor: true,
      __hmrId: childId,
      render: () => template('<div>new</div>')(),
    })
    await nextTick()
    expect(root.innerHTML).toBe(`<div>new</div>`)

    parentCount.value++
    await nextTick()
    expect(spy).toHaveBeenLastCalledWith(1)
  })

  test('reload root vapor component should preserve appContext provide/inject', async () => {
    const root = document.createElement('div')
    const appId = 'test-root-reload-app-context'

    const Child = defineVaporComponent({
      setup() {
        const msg = inject('msg')
        return { msg }
      },
      render: compileToFunction(`<div>{{ msg }}</div>`),
    })

    const App = defineVaporComponent({
      __hmrId: appId,
      render: () => createComponent(Child),
    })
    createRecord(appId, App as any)

    const app = createVaporApp(App)
    app.provide('msg', 'app-injected')
    app.mount(root)
    expect(root.innerHTML).toBe(`<div>app-injected</div>`)

    reload(appId, {
      __vapor: true,
      __hmrId: appId,
      render: () => createComponent(Child),
    })

    await nextTick()
    expect(root.innerHTML).toBe(`<div>app-injected</div>`)
  })

  test('reload root vapor component should update app instance for unmount', async () => {
    const root = document.createElement('div')
    const appId = 'test-root-reload-app-unmount'
    const oldUnmountSpy = vi.fn()
    const newUnmountSpy = vi.fn()

    const App = defineVaporComponent({
      __hmrId: appId,
      setup() {
        onUnmounted(oldUnmountSpy)
      },
      render: () => template(`<div>old</div>`)(),
    })
    createRecord(appId, App as any)

    const app = createVaporApp(App)
    app.mount(root)
    expect(root.innerHTML).toBe(`<div>old</div>`)

    reload(appId, {
      __vapor: true,
      __hmrId: appId,
      setup() {
        onUnmounted(newUnmountSpy)
      },
      render: () => template(`<div>new</div>`)(),
    })

    await nextTick()
    expect(root.innerHTML).toBe(`<div>new</div>`)
    expect(oldUnmountSpy).toHaveBeenCalledTimes(1)

    app.unmount()
    await nextTick()
    expect(root.innerHTML).toBe(``)
    expect(newUnmountSpy).toHaveBeenCalledTimes(1)
  })

  test('failed rerender restores current instance and warning context', () => {
    const root = document.createElement('div')
    const id = 'test-rerender-restore-context'
    const warnHandler = vi.fn()
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const Comp = defineVaporComponent({
      __hmrId: id,
      render: () => template('ok')(),
    })
    createRecord(id, Comp as any)

    const app = createVaporApp(Comp)
    app.config.warnHandler = warnHandler
    app.mount(root)
    expect(currentInstance).toBe(null)

    rerender(id, () => {
      throw new Error('hmr rerender error')
    })
    warnHandler.mockClear()

    const leakedInstance = currentInstance
    setCurrentInstance(null, undefined)
    warn('after failed hmr')
    popWarningContext()
    errorSpy.mockRestore()

    expect(
      '[HMR] Something went wrong during Vue component hot-reload.',
    ).toHaveBeenWarned()
    expect('[Vue warn]: after failed hmr').toHaveBeenWarned()
    expect(leakedInstance).toBe(null)
    expect(warnHandler).not.toHaveBeenCalled()
  })

  test('failed reload restores current instance', () => {
    const root = document.createElement('div')
    const childId = 'test-reload-restore-context-child'
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const Child = defineVaporComponent({
      __hmrId: childId,
      render: () => template('old')(),
    })
    createRecord(childId, Child as any)

    const Parent = defineVaporComponent({
      render: () => createComponent(Child),
    })

    createVaporApp(Parent).mount(root)
    expect(currentInstance).toBe(null)

    reload(childId, {
      __vapor: true,
      __hmrId: childId,
      setup() {
        throw new Error('hmr reload error')
      },
      render: () => template('new')(),
    })

    const leakedInstance = currentInstance
    setCurrentInstance(null, undefined)
    errorSpy.mockRestore()

    expect(
      '[Vue warn]: Unhandled error during execution of setup function',
    ).toHaveBeenWarned()
    expect(
      '[Vue warn]: Unhandled error during execution of render function',
    ).not.toHaveBeenWarned()
    expect(
      '[HMR] Something went wrong during Vue component hot-reload.',
    ).toHaveBeenWarned()
    expect(leakedInstance).toBe(null)
  })

  test('rerender should preserve fallthrough attrs', () => {
    const root = document.createElement('div')
    const childId = 'test-rerender-fallthrough-child'

    const Child = defineVaporComponent({
      __hmrId: childId,
      render: compileToFunction(`<div>child</div>`),
    })
    createRecord(childId, Child as any)

    const Parent = defineVaporComponent({
      components: { Child },
      render: compileToFunction(`<Child class="test" />`),
    })

    define(Parent).create().mount(root)
    expect(root.innerHTML).toBe(`<div class="test">child</div>`)

    rerender(childId, compileToFunction(`<div>child2</div>`))
    expect(root.innerHTML).toBe(`<div class="test">child2</div>`)
  })

  test('reload child under setup-only parent should preserve parent fallthrough attrs', async () => {
    const root = document.createElement('div')
    const childId = 'test-reload-setup-only-fallthrough-child'

    const Child = defineVaporComponent({
      __hmrId: childId,
      render: compileToFunction(`<span>old</span>`),
    })
    createRecord(childId, Child as any)

    const Parent = defineVaporComponent({
      setup() {
        const el = template('<b></b>')() as ParentNode
        insert(createComponent(Child), el)
        return el
      },
    })

    const GrandParent = defineVaporComponent({
      components: { Parent: Parent as any },
      render: compileToFunction(`<Parent class="test" />`),
    })

    define(GrandParent).create().mount(root)
    expect(root.innerHTML).toBe(`<b class="test"><span>old</span></b>`)

    reload(childId, {
      __vapor: true,
      __hmrId: childId,
      render: compileToFunction(`<span>new</span>`),
    })
    await nextTick()
    expect(root.innerHTML).toBe(`<b class="test"><span>new</span></b>`)
  })

  test('rerender should tear down element-nested child components', async () => {
    const root = document.createElement('div')
    const parentId = 'test-rerender-nested-teardown-parent'
    const external = ref(0)
    const effectSpy = vi.fn()
    const mountSpy = vi.fn()
    const unmountSpy = vi.fn()

    const Child = defineVaporComponent({
      setup() {
        watchEffect(() => effectSpy(external.value))
        onMounted(mountSpy)
        onUnmounted(unmountSpy)
      },
      render: () => template('<i>c</i>')(),
    })

    const Parent = defineVaporComponent({
      __hmrId: parentId,
      components: { Child },
      // element-nested child: not part of the parent's logical block graph
      render: compileToFunction(`<div>x<Child/></div>`),
    })
    createRecord(parentId, Parent as any)

    const { app } = define(Parent).create().mount(root)
    await nextTick()
    expect(effectSpy).toHaveBeenCalledTimes(1)
    expect(mountSpy).toHaveBeenCalledTimes(1)

    rerender(parentId, compileToFunction(`<div>y<Child/></div>`))
    await nextTick()
    expect(root.innerHTML).toBe(`<div>y<i>c</i></div>`)
    expect(unmountSpy).toHaveBeenCalledTimes(1)
    expect(mountSpy).toHaveBeenCalledTimes(2)
    expect(effectSpy).toHaveBeenCalledTimes(2)
    external.value++
    await nextTick()
    expect(effectSpy).toHaveBeenCalledTimes(3)

    app.unmount()
    await nextTick()
    expect(unmountSpy).toHaveBeenCalledTimes(2)
  })

  // coverage guard: the rerendered root must receive the owner's css vars
  test('rerender re-applies css vars to the new root', async () => {
    const root = document.createElement('div')
    const id = 'test-rerender-css-vars'
    const state = reactive({ color: 'red' })
    const Comp = defineVaporComponent({
      __hmrId: id,
      setup() {
        useVaporCssVars(() => state)
      },
      render: compileToFunction(`<div>x</div>`),
    })
    createRecord(id, Comp as any)

    define(Comp).create().mount(root)
    expect(root.innerHTML).toBe(`<div style="--color: red;">x</div>`)

    rerender(id, compileToFunction(`<span>y</span>`))
    await nextTick()
    expect(root.innerHTML).toBe(`<span style="--color: red;">y</span>`)
  })

  test('rerender should unregister replaced child instances from hmr records', () => {
    const root = document.createElement('div')
    const parentId = 'test-rerender-unregister-parent'
    const childId = 'test-rerender-unregister-child'
    const renderSpy = vi.fn()

    const Child = defineVaporComponent({
      __hmrId: childId,
      render: compileToFunction(`<span>v1</span>`),
    })
    createRecord(childId, Child as any)

    const Parent = defineVaporComponent({
      __hmrId: parentId,
      components: { Child },
      render: compileToFunction(`<div>x<Child/></div>`),
    })
    createRecord(parentId, Parent as any)

    define(Parent).create().mount(root)
    rerender(parentId, compileToFunction(`<div>y<Child/></div>`))
    expect(root.innerHTML).toBe(`<div>y<span>v1</span></div>`)

    // a leaked old instance would invoke the new render a second time
    rerender(childId, () => {
      renderSpy()
      return template('<span>v2</span>')()
    })
    expect(root.innerHTML).toBe(`<div>y<span>v2</span></div>`)
    expect(renderSpy).toHaveBeenCalledTimes(1)
  })

  // the vapor fast path rerenders parents synchronously; re-running a mounted
  // parent's setup (e.g. its provide() calls) is only exempt from misuse
  // warnings while the hmr updating flag is set
  test('reload with vapor fast path should set hmr updating state', async () => {
    const childId = 'test-fast-path-reload-hmr-flag'
    const Child = defineVaporComponent({
      __hmrId: childId,
      render: compileToFunction(`<div>foo</div>`),
    })
    createRecord(childId, Child as any)

    const Parent = defineVaporComponent({
      setup() {
        provide('foo', 'bar')
        return createComponent(Child)
      },
    })

    const { html } = define({
      setup() {
        return createComponent(Parent)
      },
    }).render()

    expect(html()).toBe('<div>foo</div>')

    // __vapor is present on real plugin payloads and selects the fast path
    reload(childId, {
      __vapor: true,
      __hmrId: childId,
      render: compileToFunction(`<div>bar</div>`),
    })

    await nextTick()
    expect(html()).toBe('<div>bar</div>')
    expect('provide() can only be used inside setup()').not.toHaveBeenWarned()
  })

  test('failed rerender should still reset hmr updating state', async () => {
    const root = document.createElement('div')
    const id = 'test-failed-rerender-hmr-flag'
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const Comp = defineVaporComponent({
      __hmrId: id,
      render: () => template('ok')(),
    })
    createRecord(id, Comp as any)

    const app = createVaporApp(Comp)
    app.mount(root)

    rerender(id, () => {
      throw new Error('hmr rerender error')
    })
    errorSpy.mockRestore()
    expect(
      'Unhandled error during execution of render function',
    ).toHaveBeenWarned()
    expect(
      '[HMR] Something went wrong during Vue component hot-reload.',
    ).toHaveBeenWarned()
    await nextTick()

    // the flag must not leak past the failed update: provide() misuse on a
    // mounted instance is only exempt from the warning while it is set
    setCurrentInstance((app as any)._instance)
    provide('foo', 'bar')
    setCurrentInstance(null, undefined)
    expect('provide() can only be used inside setup()').toHaveBeenWarned()
  })

  test('failed queued reload should still reset hmr updating state', async () => {
    const root = document.createElement('div')
    const childId = 'test-failed-queued-reload-hmr-flag'
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const Child = defineVaporComponent({
      __hmrId: childId,
      render: () => template('old')(),
    })
    createRecord(childId, Child as any)

    const Parent = defineVaporComponent({
      render: () => createComponent(Child),
    })

    const app = createVaporApp(Parent)
    app.mount(root)

    // no __vapor on the payload -> fallback path -> queued parent update
    reload(childId, {
      __hmrId: childId,
      setup() {
        throw new Error('hmr reload error')
      },
      render: () => template('new')(),
    })
    // the queued parent rerender rethrows the setup error in tests
    await nextTick().catch(() => {})
    errorSpy.mockRestore()
    expect(
      'Unhandled error during execution of setup function',
    ).toHaveBeenWarned()
    expect(
      'Unhandled error during execution of render function',
    ).not.toHaveBeenWarned()
    expect(
      'Unhandled error during execution of scheduler flush',
    ).toHaveBeenWarned()

    setCurrentInstance((app as any)._instance)
    provide('foo', 'bar')
    setCurrentInstance(null, undefined)
    expect('provide() can only be used inside setup()').toHaveBeenWarned()
  })

  test('reload KeepAlive slot', async () => {
    const root = document.createElement('div')
    document.body.appendChild(root)
    const childId = 'test-child-keep-alive'
    const unmountSpy = vi.fn()
    const mountSpy = vi.fn()
    const activeSpy = vi.fn()
    const deactivatedSpy = vi.fn()

    const Child = defineVaporComponent({
      __hmrId: childId,
      setup() {
        onUnmounted(unmountSpy)
        const count = ref(0)
        return { count }
      },
      render: compileToFunction(`<div>{{ count }}</div>`),
    })
    createRecord(childId, Child as any)

    const Parent = defineVaporComponent({
      __hmrId: 'parentId',
      components: { Child },
      setup() {
        const toggle = ref(true)
        return { toggle }
      },
      render: compileToFunction(
        `<button @click="toggle = !toggle" />
        <KeepAlive><Child v-if="toggle" /></KeepAlive>`,
      ),
    })

    define(Parent).create().mount(root)
    expect(root.innerHTML).toBe(`<button></button><div>0</div>`)

    reload(childId, {
      __hmrId: childId,
      __vapor: true,
      setup() {
        onMounted(mountSpy)
        onUnmounted(unmountSpy)
        onActivated(activeSpy)
        onDeactivated(deactivatedSpy)
        const count = ref(1)
        return { count }
      },
      render: compileToFunction(`<div>{{ count }}</div>`),
    })
    await nextTick()
    expect(root.innerHTML).toBe(`<button></button><div>1</div>`)
    expect(unmountSpy).toHaveBeenCalledTimes(1)
    expect(mountSpy).toHaveBeenCalledTimes(1)
    expect(activeSpy).toHaveBeenCalledTimes(1)
    expect(deactivatedSpy).toHaveBeenCalledTimes(0)

    // should not unmount when toggling
    triggerEvent('click', root.children[0] as Element)
    await nextTick()
    expect(unmountSpy).toHaveBeenCalledTimes(1)
    expect(mountSpy).toHaveBeenCalledTimes(1)
    expect(activeSpy).toHaveBeenCalledTimes(1)
    expect(deactivatedSpy).toHaveBeenCalledTimes(1)

    // should not mount when toggling
    triggerEvent('click', root.children[0] as Element)
    await nextTick()
    expect(unmountSpy).toHaveBeenCalledTimes(1)
    expect(mountSpy).toHaveBeenCalledTimes(1)
    expect(activeSpy).toHaveBeenCalledTimes(2)
    expect(deactivatedSpy).toHaveBeenCalledTimes(1)
  })

  test('reload deactivated KeepAlive child', async () => {
    const root = document.createElement('div')
    document.body.appendChild(root)
    const childId = 'test-child-keep-alive-deactivated'
    const oldUnmountSpy = vi.fn()
    const oldActiveSpy = vi.fn()
    const oldDeactivatedSpy = vi.fn()
    const newUnmountSpy = vi.fn()
    const newMountSpy = vi.fn()
    const newActiveSpy = vi.fn()
    const newDeactivatedSpy = vi.fn()

    const Child = defineVaporComponent({
      __hmrId: childId,
      setup() {
        onUnmounted(oldUnmountSpy)
        onActivated(oldActiveSpy)
        onDeactivated(oldDeactivatedSpy)
        const count = ref(0)
        return { count }
      },
      render: compileToFunction(`<div>{{ count }}</div>`),
    })
    createRecord(childId, Child as any)

    const Parent = defineVaporComponent({
      __hmrId: 'parentId-keep-alive-deactivated',
      components: { Child },
      setup() {
        const toggle = ref(true)
        return { toggle }
      },
      render: compileToFunction(
        `<button @click="toggle = !toggle" />
        <KeepAlive><Child v-if="toggle" /></KeepAlive>`,
      ),
    })

    define(Parent).create().mount(root)
    expect(root.innerHTML).toBe(`<button></button><div>0</div>`)
    expect(oldActiveSpy).toHaveBeenCalledTimes(1)
    expect(oldDeactivatedSpy).toHaveBeenCalledTimes(0)
    expect(oldUnmountSpy).toHaveBeenCalledTimes(0)

    // deactivate and move child into KeepAlive cache
    triggerEvent('click', root.children[0] as Element)
    await nextTick()
    expect(root.innerHTML).toBe(`<button></button><!--if-->`)
    expect(oldDeactivatedSpy).toHaveBeenCalledTimes(1)
    expect(oldUnmountSpy).toHaveBeenCalledTimes(0)

    // reload while child is cached but inactive
    reload(childId, {
      __hmrId: childId,
      __vapor: true,
      setup() {
        onMounted(newMountSpy)
        onUnmounted(newUnmountSpy)
        onActivated(newActiveSpy)
        onDeactivated(newDeactivatedSpy)
        const count = ref(1)
        return { count }
      },
      render: compileToFunction(`<div>{{ count }}</div>`),
    })
    await nextTick()
    expect(root.innerHTML).toBe(`<button></button><!--if-->`)
    // old cached instance should be unmounted during KeepAlive HMR rerender
    expect(oldUnmountSpy).toHaveBeenCalledTimes(1)

    // re-activate should render the new component instance
    triggerEvent('click', root.children[0] as Element)
    await nextTick()
    expect(root.innerHTML).toBe(`<button></button><div>1</div><!--if-->`)
    expect(newMountSpy).toHaveBeenCalledTimes(1)
    expect(newActiveSpy).toHaveBeenCalledTimes(1)
    expect(newDeactivatedSpy).toHaveBeenCalledTimes(0)

    // subsequent toggles should use KeepAlive cache for the new instance
    triggerEvent('click', root.children[0] as Element)
    await nextTick()
    expect(root.innerHTML).toBe(`<button></button><!--if-->`)
    expect(newMountSpy).toHaveBeenCalledTimes(1)
    expect(newActiveSpy).toHaveBeenCalledTimes(1)
    expect(newDeactivatedSpy).toHaveBeenCalledTimes(1)

    triggerEvent('click', root.children[0] as Element)
    await nextTick()
    expect(root.innerHTML).toBe(`<button></button><div>1</div><!--if-->`)
    expect(newMountSpy).toHaveBeenCalledTimes(1)
    expect(newActiveSpy).toHaveBeenCalledTimes(2)
    expect(newDeactivatedSpy).toHaveBeenCalledTimes(1)
    expect(newUnmountSpy).toHaveBeenCalledTimes(0)
  })

  test('reload KeepAlive slot in Transition', async () => {
    const root = document.createElement('div')
    document.body.appendChild(root)
    const childId = 'test-transition-keep-alive-reload'
    const unmountSpy = vi.fn()
    const mountSpy = vi.fn()
    const activeSpy = vi.fn()
    const deactivatedSpy = vi.fn()

    const Child = defineVaporComponent({
      __hmrId: childId,
      setup() {
        onUnmounted(unmountSpy)
        const count = ref(0)
        return { count }
      },
      render: compileToFunction(`<div>{{ count }}</div>`),
    })
    createRecord(childId, Child as any)

    const Parent = defineVaporComponent({
      __hmrId: 'parentId',
      components: { Child },
      setup() {
        const toggle = ref(true)
        function onLeave(_: any, done: Function) {
          setTimeout(done, 0)
        }
        return { toggle, onLeave }
      },
      render: compileToFunction(
        `<button @click="toggle = !toggle" />
        <Transition @leave="onLeave">
          <KeepAlive><Child v-if="toggle" /></KeepAlive>
        </Transition>`,
      ),
    })

    define(Parent).create().mount(root)
    expect(root.innerHTML).toBe(`<button></button><div>0</div>`)

    reload(childId, {
      __hmrId: childId,
      __vapor: true,
      setup() {
        onMounted(mountSpy)
        onUnmounted(unmountSpy)
        onActivated(activeSpy)
        onDeactivated(deactivatedSpy)
        const count = ref(1)
        return { count }
      },
      render: compileToFunction(`<div>{{ count }}</div>`),
    })
    await nextTick()
    await new Promise(r => setTimeout(r, 0))
    expect(root.innerHTML).toBe(`<button></button><div>1</div>`)
    expect(unmountSpy).toHaveBeenCalledTimes(1)
    expect(mountSpy).toHaveBeenCalledTimes(1)
    expect(activeSpy).toHaveBeenCalledTimes(1)
    expect(deactivatedSpy).toHaveBeenCalledTimes(0)

    // should not unmount when toggling; the recreated content keeps its
    // transition hooks
    triggerEvent('click', root.children[0] as Element)
    await nextTick()
    expect(root.innerHTML).toBe(
      `<button></button><div class="v-leave-from v-leave-active">1</div><!--if-->`,
    )
    await timeout()
    expect(root.innerHTML).toBe(`<button></button><!--if-->`)
    expect(unmountSpy).toHaveBeenCalledTimes(1)
    expect(mountSpy).toHaveBeenCalledTimes(1)
    expect(activeSpy).toHaveBeenCalledTimes(1)
    expect(deactivatedSpy).toHaveBeenCalledTimes(1)

    // should not mount when toggling; enter classes stay in place - jsdom
    // never fires transitionend
    triggerEvent('click', root.children[0] as Element)
    await nextTick()
    expect(root.innerHTML).toBe(
      `<button></button><div class="v-enter-from v-enter-active">1</div><!--if-->`,
    )
    expect(unmountSpy).toHaveBeenCalledTimes(1)
    expect(mountSpy).toHaveBeenCalledTimes(1)
    expect(activeSpy).toHaveBeenCalledTimes(2)
    expect(deactivatedSpy).toHaveBeenCalledTimes(1)
  })

  test('reload KeepAlive slot in Transition with out-in', async () => {
    const root = document.createElement('div')
    document.body.appendChild(root)
    const childId = 'test-transition-keep-alive-reload-with-out-in'
    const unmountSpy = vi.fn()
    const mountSpy = vi.fn()
    const activeSpy = vi.fn()
    const deactivatedSpy = vi.fn()

    const Child = defineVaporComponent({
      name: 'original',
      __hmrId: childId,
      setup() {
        onUnmounted(unmountSpy)
        const count = ref(0)
        return { count }
      },
      render: compileToFunction(`<div>{{ count }}</div>`),
    })
    createRecord(childId, Child as any)

    const Parent = defineVaporComponent({
      components: { Child },
      setup() {
        function onLeave(_: any, done: Function) {
          setTimeout(done, 0)
        }
        const toggle = ref(true)
        return { toggle, onLeave }
      },
      render: compileToFunction(
        `<button @click="toggle = !toggle" />
        <Transition mode="out-in" @leave="onLeave">
          <KeepAlive><Child v-if="toggle" /></KeepAlive>
        </Transition>`,
      ),
    })

    define(Parent).create().mount(root)
    expect(root.innerHTML).toBe(`<button></button><div>0</div>`)

    reload(childId, {
      name: 'updated',
      __hmrId: childId,
      __vapor: true,
      setup() {
        onMounted(mountSpy)
        onUnmounted(unmountSpy)
        onActivated(activeSpy)
        onDeactivated(deactivatedSpy)
        const count = ref(1)
        return { count }
      },
      render: compileToFunction(`<div>{{ count }}</div>`),
    })
    await nextTick()
    await new Promise(r => setTimeout(r, 0))
    expect(root.innerHTML).toBe(`<button></button><div>1</div>`)
    expect(unmountSpy).toHaveBeenCalledTimes(1)
    expect(mountSpy).toHaveBeenCalledTimes(1)
    expect(activeSpy).toHaveBeenCalledTimes(1)
    expect(deactivatedSpy).toHaveBeenCalledTimes(0)

    // should not unmount when toggling
    triggerEvent('click', root.children[0] as Element)
    await nextTick()
    await new Promise(r => setTimeout(r, 0))
    expect(root.innerHTML).toBe(`<button></button><!--if-->`)
    expect(unmountSpy).toHaveBeenCalledTimes(1)
    expect(mountSpy).toHaveBeenCalledTimes(1)
    expect(activeSpy).toHaveBeenCalledTimes(1)
    expect(deactivatedSpy).toHaveBeenCalledTimes(1)

    // should not mount when toggling; enter classes stay in place - jsdom
    // never fires transitionend
    triggerEvent('click', root.children[0] as Element)
    await nextTick()
    expect(root.innerHTML).toBe(
      `<button></button><div class="v-enter-from v-enter-active">1</div><!--if-->`,
    )
    expect(unmountSpy).toHaveBeenCalledTimes(1)
    expect(mountSpy).toHaveBeenCalledTimes(1)
    expect(activeSpy).toHaveBeenCalledTimes(2)
    expect(deactivatedSpy).toHaveBeenCalledTimes(1)
  })

  test('reload child through parent rerender', async () => {
    const root = document.createElement('div')
    document.body.appendChild(root)
    const childId = 'test-child-6930'
    const unmountSpy = vi.fn()
    const mountSpy = vi.fn()

    const Child = defineVaporComponent({
      __hmrId: childId,
      setup(_, { expose }) {
        const count = ref(0)
        expose({
          count,
        })
        onUnmounted(unmountSpy)
        return { count }
      },
      render: compileToFunction(`<div @click="count++">{{ count }}</div>`),
    })
    createRecord(childId, Child as any)

    const Parent = defineVaporComponent({
      setup() {
        const com1 = ref()
        const changeRef1 = (value: any) => (com1.value = value)
        const com2 = ref()
        const changeRef2 = (value: any) => (com2.value = value)
        const setRef = createTemplateRefSetter()
        const n0 = createComponent(Child)
        setRef(n0, changeRef1)
        const n1 = createComponent(Child)
        setRef(n1, changeRef2)
        const n2 = template(' ')() as any
        renderEffect(() => {
          setText(n2, toDisplayString(com1.value?.count))
        })
        return [n0, n1, n2]
      },
    })

    define(Parent).create().mount(root)
    await nextTick()
    expect(root.innerHTML).toBe(`<div>0</div><div>0</div>0`)

    reload(childId, {
      __hmrId: childId,
      __vapor: true,
      setup(_, { expose }) {
        onMounted(mountSpy)
        const count = ref(1)
        expose({
          count,
        })
        return { count }
      },
      render: compileToFunction(`<div @click="count++">{{ count }}</div>`),
    })
    await nextTick()
    await nextTick()
    expect(root.innerHTML).toBe(`<div>1</div><div>1</div>1`)
    expect(unmountSpy).toHaveBeenCalledTimes(2)
    expect(mountSpy).toHaveBeenCalledTimes(2)
  })

  test('reload multiple children under same vapor parent should rerender parent once', async () => {
    const root = document.createElement('div')
    const childId = 'test-child-reload-same-vapor-parent'

    const Child = defineVaporComponent({
      __hmrId: childId,
      render: () => template('<div>old</div>')(),
    })
    createRecord(childId, Child as any)

    let parentRenderCount = 0
    const Parent = defineVaporComponent({
      render() {
        parentRenderCount++
        return [createComponent(Child), createComponent(Child)]
      },
    })

    createVaporApp(Parent).mount(root)
    expect(root.innerHTML).toBe(`<div>old</div><div>old</div>`)
    expect(parentRenderCount).toBe(1)

    reload(childId, {
      __vapor: true,
      __hmrId: childId,
      render: () => template('<div>new</div>')(),
    })
    await nextTick()

    expect(root.innerHTML).toBe(`<div>new</div><div>new</div>`)
    expect(parentRenderCount).toBe(2)
  })

  test('reload vapor child under dirty ancestor should not rerender stale owner', async () => {
    const root = document.createElement('div')
    const id = 'test-child-reload-dirty-ancestor'

    let Child: any
    const Wrapper = defineVaporComponent({
      render() {
        return createComponent(Child, () => ({ nested: true }))
      },
    })

    Child = defineVaporComponent({
      __hmrId: id,
      props: ['nested'],
      setup(props: any) {
        return { nested: props.nested }
      },
      render: compileToFunction(
        `<div>old {{ nested ? 'nested' : 'root' }}</div><Wrapper v-if="!nested" />`,
      ),
    })
    Child.components = { Wrapper }
    createRecord(id, Child)

    createVaporApp(Child, { nested: false }).mount(root)
    expect(root.textContent).toBe(`old rootold nested`)

    const NewChild: any = {
      __vapor: true,
      __hmrId: id,
      props: ['nested'],
      setup(props: any) {
        return { nested: props.nested }
      },
      render: compileToFunction(
        `<div>new {{ nested ? 'nested' : 'root' }}</div><Wrapper v-if="!nested" />`,
      ),
    }
    NewChild.components = { Wrapper }
    reload(id, NewChild)
    await nextTick()

    expect(root.textContent).toBe(`new rootnew nested`)
  })

  test('static el reference', async () => {
    const root = document.createElement('div')
    document.body.appendChild(root)
    const id = 'test-static-el'

    const template = `<div>
    <div>{{ count }}</div>
    <button @click="count++">++</button>
  </div>`

    const Comp = defineVaporComponent({
      __hmrId: id,
      setup() {
        const count = ref(0)
        return { count }
      },
      render: compileToFunction(template),
    })
    createRecord(id, Comp as any)

    define(Comp).create().mount(root)
    expect(root.innerHTML).toBe(`<div><div>0</div><button>++</button></div>`)

    // 1. click to trigger update
    triggerEvent('click', root.children[0].children[1] as Element)
    await nextTick()
    expect(root.innerHTML).toBe(`<div><div>1</div><button>++</button></div>`)

    // 2. trigger HMR
    rerender(
      id,
      compileToFunction(template.replace(`<button`, `<button class="foo"`)),
    )
    expect(root.innerHTML).toBe(
      `<div><div>1</div><button class="foo">++</button></div>`,
    )
  })

  test('force update child component w/ static props', () => {
    const root = document.createElement('div')
    const parentId = 'test-force-props-parent'
    const childId = 'test-force-props-child'

    const Child = defineVaporComponent({
      __hmrId: childId,
      props: {
        msg: String,
      },
      render: compileToFunction(`<div>{{ msg }}</div>`, {
        bindingMetadata: {
          msg: BindingTypes.PROPS,
        },
      }),
    })
    createRecord(childId, Child as any)

    const Parent = defineVaporComponent({
      __hmrId: parentId,
      components: { Child },
      render: compileToFunction(`<Child msg="foo" />`),
    })
    createRecord(parentId, Parent as any)

    define(Parent).create().mount(root)
    expect(root.innerHTML).toBe(`<div>foo</div>`)

    rerender(parentId, compileToFunction(`<Child msg="bar" />`))
    expect(root.innerHTML).toBe(`<div>bar</div>`)
  })

  test('remove static class from parent', () => {
    const root = document.createElement('div')
    const parentId = 'test-force-class-parent'
    const childId = 'test-force-class-child'

    const Child = defineVaporComponent({
      __hmrId: childId,
      render: compileToFunction(`<div>child</div>`),
    })
    createRecord(childId, Child as any)

    const Parent = defineVaporComponent({
      __hmrId: parentId,
      components: { Child },
      render: compileToFunction(`<Child class="test" />`),
    })
    createRecord(parentId, Parent as any)

    define(Parent).create().mount(root)
    expect(root.innerHTML).toBe(`<div class="test">child</div>`)

    rerender(parentId, compileToFunction(`<Child/>`))
    expect(root.innerHTML).toBe(`<div>child</div>`)
  })

  test('rerender if any parent in the parent chain', () => {
    const root = document.createElement('div')
    const parent = 'test-force-props-parent-'
    const childId = 'test-force-props-child'

    const numberOfParents = 5

    const Child = defineVaporComponent({
      __hmrId: childId,
      render: compileToFunction(`<div>child</div>`),
    })
    createRecord(childId, Child as any)

    const components: VaporComponent[] = []

    for (let i = 0; i < numberOfParents; i++) {
      const parentId = `${parent}${i}`
      const parentComp: VaporComponent = {
        __vapor: true,
        __hmrId: parentId,
      }
      components.push(parentComp)
      if (i === 0) {
        parentComp.render = compileToFunction(`<Child />`)
        parentComp.components = {
          Child,
        }
      } else {
        parentComp.render = compileToFunction(`<Parent />`)
        parentComp.components = {
          Parent: components[i - 1],
        }
      }

      createRecord(parentId, parentComp as any)
    }

    const last = components[components.length - 1]

    define(last).create().mount(root)
    expect(root.innerHTML).toBe(`<div>child</div>`)

    rerender(last.__hmrId!, compileToFunction(`<Parent class="test"/>`))
    expect(root.innerHTML).toBe(`<div class="test">child</div>`)
  })

  test('rerender with Teleport', () => {
    const root = document.createElement('div')
    const target = document.createElement('div')
    document.body.appendChild(root)
    document.body.appendChild(target)
    const parentId = 'parent-teleport'

    const Child = defineVaporComponent({
      setup() {
        return { target }
      },
      render: compileToFunction(`
        <teleport :to="target">
          <div>
            <slot/>
          </div>
        </teleport>
      `),
    })

    const Parent = {
      __vapor: true,
      __hmrId: parentId,
      components: { Child },
      render: compileToFunction(`
        <Child>
          <template #default>
            <div>1</div>
          </template>
        </Child>
      `),
    }
    createRecord(parentId, Parent as any)

    define(Parent).create().mount(root)
    expect(root.innerHTML).toBe(`<!--teleport start--><!--teleport end-->`)
    expect(target.innerHTML).toBe(`<div><div>1</div></div>`)

    rerender(
      parentId,
      compileToFunction(`
      <Child>
        <template #default>
          <div>1</div>
          <div>2</div>
        </template>
      </Child>
    `),
    )
    expect(root.innerHTML).toBe(`<!--teleport start--><!--teleport end-->`)
    expect(target.innerHTML).toBe(`<div><div>1</div><div>2</div></div>`)
  })

  test('rerender for component that has no active instance yet', () => {
    const id = 'no-active-instance-rerender'
    const Foo = {
      __vapor: true,
      __hmrId: id,
      render: () => template('foo')(),
    }

    createRecord(id, Foo)
    rerender(id, () => template('bar')())

    const root = document.createElement('div')
    define(Foo).create().mount(root)
    expect(root.innerHTML).toBe('bar')
  })

  test('reload for component that has no active instance yet', () => {
    const id = 'no-active-instance-reload'
    const Foo = {
      __vapor: true,
      __hmrId: id,
      render: () => template('foo')(),
    }

    createRecord(id, Foo)
    reload(id, {
      __hmrId: id,
      render: () => template('bar')(),
    })

    const root = document.createElement('div')
    define(Foo).render({}, root)
    expect(root.innerHTML).toBe('bar')
  })

  test('force update slot content change', () => {
    const root = document.createElement('div')
    const parentId = 'test-force-computed-parent'
    const childId = 'test-force-computed-child'

    const Child = {
      __vapor: true,
      __hmrId: childId,
      setup(_: any, { slots }: any) {
        const slotContent = computed(() => {
          return slots.default?.()
        })
        return { slotContent }
      },
      render: compileToFunction(`<component :is="() => slotContent" />`),
    }
    createRecord(childId, Child)

    const Parent = {
      __vapor: true,
      __hmrId: parentId,
      components: { Child },
      render: compileToFunction(`<Child>1</Child>`),
    }
    createRecord(parentId, Parent)

    // render(h(Parent), root)
    define(Parent).render({}, root)
    expect(root.innerHTML).toBe(`1`)

    rerender(parentId, compileToFunction(`<Child>2</Child>`))
    expect(root.innerHTML).toBe(`2`)
  })

  // #11248
  test('reload async component with multiple instances', async () => {
    const root = document.createElement('div')
    const childId = 'test-child-id'
    const Child = {
      __vapor: true,
      __hmrId: childId,
      setup() {
        const count = ref(0)
        return { count }
      },
      render: compileToFunction(`<div>{{ count }}</div>`),
    }
    const Comp = defineVaporAsyncComponent(() => Promise.resolve(Child))
    const appId = 'test-app-id'
    const App = {
      __hmrId: appId,
      render() {
        return [createComponent(Comp), createComponent(Comp)]
      },
    }
    createRecord(appId, App)

    define(App).render({}, root)

    await timeout()

    expect(root.innerHTML).toBe(
      `<div>0</div><!--async component--><div>0</div><!--async component-->`,
    )

    // change count to 1
    reload(childId, {
      __vapor: true,
      __hmrId: childId,
      setup() {
        const count = ref(1)
        return { count }
      },
      render: compileToFunction(`<div>{{ count }}</div>`),
    })

    await timeout()

    expect(root.innerHTML).toBe(`<div>1</div><div>1</div>`)
  })

  test.todo('reload async child wrapped in Suspense + KeepAlive', async () => {
    //   const id = 'async-child-reload'
    //   const AsyncChild: ComponentOptions = {
    //     __hmrId: id,
    //     async setup() {
    //       await nextTick()
    //       return () => 'foo'
    //     },
    //   }
    //   createRecord(id, AsyncChild)
    //   const appId = 'test-app-id'
    //   const App: ComponentOptions = {
    //     __hmrId: appId,
    //     components: { AsyncChild },
    //     render: compileToFunction(`
    //       <div>
    //       <Suspense>
    //         <KeepAlive>
    //           <AsyncChild />
    //         </KeepAlive>
    //       </Suspense>
    //     </div>
    //     `),
    //   }
    //   const root = nodeOps.createElement('div')
    //   render(h(App), root)
    //   expect(serializeInner(root)).toBe('<div><!----></div>')
    //   await timeout()
    //   expect(serializeInner(root)).toBe('<div>foo</div>')
    //   reload(id, {
    //     __hmrId: id,
    //     async setup() {
    //       await nextTick()
    //       return () => 'bar'
    //     },
    //   })
    //   await timeout()
    //   expect(serializeInner(root)).toBe('<div>bar</div>')
  })

  test.todo('multi reload child wrapped in Suspense + KeepAlive', async () => {
    //   const id = 'test-child-reload-3'
    //   const Child: ComponentOptions = {
    //     __hmrId: id,
    //     setup() {
    //       const count = ref(0)
    //       return { count }
    //     },
    //     render: compileToFunction(`<div>{{ count }}</div>`),
    //   }
    //   createRecord(id, Child)
    //   const appId = 'test-app-id'
    //   const App: ComponentOptions = {
    //     __hmrId: appId,
    //     components: { Child },
    //     render: compileToFunction(`
    //       <KeepAlive>
    //         <Suspense>
    //           <Child />
    //         </Suspense>
    //       </KeepAlive>
    //     `),
    //   }
    //   const root = nodeOps.createElement('div')
    //   render(h(App), root)
    //   expect(serializeInner(root)).toBe('<div>0</div>')
    //   await timeout()
    //   reload(id, {
    //     __hmrId: id,
    //     setup() {
    //       const count = ref(1)
    //       return { count }
    //     },
    //     render: compileToFunction(`<div>{{ count }}</div>`),
    //   })
    //   await timeout()
    //   expect(serializeInner(root)).toBe('<div>1</div>')
    //   reload(id, {
    //     __hmrId: id,
    //     setup() {
    //       const count = ref(2)
    //       return { count }
    //     },
    //     render: compileToFunction(`<div>{{ count }}</div>`),
    //   })
    //   await timeout()
    //   expect(serializeInner(root)).toBe('<div>2</div>')
  })

  test('rerender for nested component', () => {
    const id = 'child-nested-rerender'
    const Foo = {
      __vapor: true,
      __hmrId: id,
      setup(_ctx: any, { slots }: any) {
        return slots.default()
      },
    }
    createRecord(id, Foo)

    const parentId = 'parent-nested-rerender'
    const Parent = {
      __vapor: true,
      __hmrId: parentId,
      render() {
        return createComponent(
          Foo,
          {},
          {
            default: () => {
              return createSlot('default')
            },
          },
        )
      },
    }

    const appId = 'app-nested-rerender'
    const App = {
      __vapor: true,
      __hmrId: appId,
      render: () =>
        createComponent(
          Parent,
          {},
          {
            default: () => {
              return createComponent(
                Foo,
                {},
                {
                  default: () => template('foo')(),
                },
              )
            },
          },
        ),
    }
    createRecord(parentId, App)

    const root = document.createElement('div')
    define(App).render({}, root)
    expect(root.innerHTML).toBe('foo<!--slot-->')

    rerender(id, () => template('bar')())
    expect(root.innerHTML).toBe('bar')
  })

  test('reload nested components from single update', async () => {
    const innerId = 'nested-reload-inner'
    const outerId = 'nested-reload-outer'

    let Inner = {
      __vapor: true,
      __hmrId: innerId,
      render() {
        return template('<div>foo</div>')()
      },
    }
    let Outer = {
      __vapor: true,
      __hmrId: outerId,
      render() {
        return createComponent(Inner as any)
      },
    }

    createRecord(innerId, Inner)
    createRecord(outerId, Outer)

    const App = {
      __vapor: true,
      render: () => createComponent(Outer),
    }

    const root = document.createElement('div')
    define(App).render({}, root)
    expect(root.innerHTML).toBe('<div>foo</div>')

    Inner = {
      __vapor: true,
      __hmrId: innerId,
      render() {
        return template('<div>bar</div>')()
      },
    }
    Outer = {
      __vapor: true,
      __hmrId: outerId,
      render() {
        return createComponent(Inner as any)
      },
    }

    // trigger reload for both Outer and Inner
    reload(outerId, Outer)
    reload(innerId, Inner)
    await nextTick()

    expect(root.innerHTML).toBe('<div>bar</div>')
  })

  test('child reload + parent reload', async () => {
    const root = document.createElement('div')
    const childId = 'test1-child-reload'
    const parentId = 'test1-parent-reload'

    const { component: Child } = define({
      __hmrId: childId,
      setup() {
        const msg = ref('child')
        return { msg }
      },
      render: compileToFunction(`<div>{{ msg }}</div>`),
    })
    createRecord(childId, Child as any)

    const { mount, component: Parent } = define({
      __hmrId: parentId,
      components: { Child },
      setup() {
        const msg = ref('root')
        return { msg }
      },
      render: compileToFunction(`<Child/><div>{{ msg }}</div>`),
    }).create()
    createRecord(parentId, Parent as any)
    mount(root)

    expect(root.innerHTML).toMatchInlineSnapshot(
      `"<div>child</div><div>root</div>"`,
    )

    // reload child
    reload(childId, {
      __hmrId: childId,
      __vapor: true,
      setup() {
        const msg = ref('child changed')
        return { msg }
      },
      render: compileToFunction(`<div>{{ msg }}</div>`),
    })
    expect(root.innerHTML).toMatchInlineSnapshot(
      `"<div>child changed</div><div>root</div>"`,
    )

    // reload child again
    reload(childId, {
      __hmrId: childId,
      __vapor: true,
      setup() {
        const msg = ref('child changed2')
        return { msg }
      },
      render: compileToFunction(`<div>{{ msg }}</div>`),
    })
    expect(root.innerHTML).toMatchInlineSnapshot(
      `"<div>child changed2</div><div>root</div>"`,
    )

    // reload parent
    reload(parentId, {
      __hmrId: parentId,
      __vapor: true,
      // @ts-expect-error
      components: { Child },
      setup() {
        const msg = ref('root changed')
        return { msg }
      },
      render: compileToFunction(`<Child/><div>{{ msg }}</div>`),
    })
    expect(root.innerHTML).toMatchInlineSnapshot(
      `"<div>child changed2</div><div>root changed</div>"`,
    )
  })

  test('child reload in dynamic branch should not break subsequent parent reload', async () => {
    const root = document.createElement('div')
    const childId = 'test-dynamic-child-reload'
    const parentId = 'test-dynamic-parent-reload'

    const Child = defineVaporComponent({
      __hmrId: childId,
      setup() {
        const msg = ref('child')
        return { msg }
      },
      render: compileToFunction(`<div>{{ msg }}</div>`),
    })
    createRecord(childId, Child as any)

    const { mount, component: Parent } = define({
      __hmrId: parentId,
      components: { Child },
      setup() {
        const ok = ref(true)
        return { ok }
      },
      render: compileToFunction(`<Child v-if="ok" />`),
    }).create()
    createRecord(parentId, Parent as any)

    mount(root)
    expect(root.innerHTML).toBe(`<div>child</div>`)

    reload(childId, {
      __vapor: true,
      __hmrId: childId,
      setup() {
        const msg = ref('child changed')
        return { msg }
      },
      render: compileToFunction(`<div>{{ msg }}</div>`),
    })
    expect(root.innerHTML).toBe(`<div>child changed</div>`)

    reload(parentId, {
      __vapor: true,
      __hmrId: parentId,
      components: { Child },
      setup() {
        const ok = ref(true)
        return { ok }
      },
      render: compileToFunction(`<Child v-if="ok" />`),
    })

    await nextTick()
    expect(root.innerHTML).toBe(`<div>child changed</div>`)
  })

  test('child reload with multiple instances in dynamic branch should keep parent reload stable', async () => {
    const root = document.createElement('div')
    const childId = 'test-dynamic-multi-child-reload'
    const parentId = 'test-dynamic-multi-parent-reload'

    const Child = defineVaporComponent({
      __hmrId: childId,
      setup() {
        const msg = ref('child')
        return { msg }
      },
      render: compileToFunction(`<div>{{ msg }}</div>`),
    })
    createRecord(childId, Child as any)

    const { mount, component: Parent } = define({
      __hmrId: parentId,
      components: { Child },
      setup() {
        const ok = ref(true)
        return { ok }
      },
      render: compileToFunction(
        `<template v-if="ok"><Child/><Child/></template>`,
      ),
    }).create()
    createRecord(parentId, Parent as any)

    mount(root)
    expect(root.textContent).toBe(`childchild`)

    reload(childId, {
      __vapor: true,
      __hmrId: childId,
      setup() {
        const msg = ref('child changed')
        return { msg }
      },
      render: compileToFunction(`<div>{{ msg }}</div>`),
    })
    expect(root.textContent).toBe(`child changedchild changed`)

    reload(parentId, {
      __vapor: true,
      __hmrId: parentId,
      components: { Child },
      setup() {
        const ok = ref(true)
        return { ok }
      },
      render: compileToFunction(
        `<template v-if="ok"><Child/><Child/></template>`,
      ),
    })

    await nextTick()
    expect(root.textContent).toBe(`child changedchild changed`)
  })

  test('child reload in teleport dynamic branch should not break subsequent parent reload', async () => {
    const root = document.createElement('div')
    const target = document.createElement('div')
    document.body.appendChild(root)
    document.body.appendChild(target)
    const childId = 'test-teleport-dynamic-child-reload'
    const parentId = 'test-teleport-dynamic-parent-reload'

    const Child = defineVaporComponent({
      __hmrId: childId,
      setup() {
        const msg = ref('child')
        return { msg }
      },
      render: compileToFunction(`<div>{{ msg }}</div>`),
    })
    createRecord(childId, Child as any)

    const { mount, component: Parent } = define({
      __hmrId: parentId,
      components: { Child },
      setup() {
        const ok = ref(true)
        return { ok, target }
      },
      render: compileToFunction(
        `<teleport :to="target"><template v-if="ok"><Child/><span>sibling</span></template></teleport>`,
      ),
    }).create()
    createRecord(parentId, Parent as any)

    mount(root)
    expect(target.textContent).toBe(`childsibling`)

    reload(childId, {
      __vapor: true,
      __hmrId: childId,
      setup() {
        const msg = ref('child changed')
        return { msg }
      },
      render: compileToFunction(`<div>{{ msg }}</div>`),
    })
    expect(target.textContent).toBe(`child changedsibling`)

    reload(parentId, {
      __vapor: true,
      __hmrId: parentId,
      components: { Child },
      setup() {
        const ok = ref(true)
        return { ok, target }
      },
      render: compileToFunction(
        `<teleport :to="target"><template v-if="ok"><Child/><span>sibling</span></template></teleport>`,
      ),
    })

    await nextTick()
    expect(target.textContent).toBe(`child changedsibling`)
  })

  // Vapor router-view has no render function (setup-only).
  // When HMR rerender is triggered, the setup function is re-executed.
  // Ensure provide() warning is suppressed.
  test('rerender setup-only component', async () => {
    const childId = 'test-child-reload-01'
    const Child = defineVaporComponent({
      __hmrId: childId,
      render: compileToFunction(`<div>foo</div>`),
    })
    createRecord(childId, Child as any)

    // without a render function
    const Parent = defineVaporComponent({
      setup() {
        provide('foo', 'bar')
        return createComponent(Child)
      },
    })

    const { html } = define({
      setup() {
        return createComponent(Parent)
      },
    }).render()

    expect(html()).toBe('<div>foo</div>')

    // will trigger parent rerender
    reload(childId, {
      __hmrId: childId,
      render: compileToFunction(`<div>bar</div>`),
    })

    await nextTick()
    expect(html()).toBe('<div>bar</div>')
    expect('provide() can only be used inside setup()').not.toHaveBeenWarned()
  })

  test('rerender introducing CSS modules preserves setup state', async () => {
    const id = 'rerender-unused-css-modules'
    const template = '<button @click="count++">{{ count }}</button>'
    const { descriptor } = parse(`
      <script setup vapor>
      import { ref } from 'vue'
      const count = ref(0)
      </script>
      <template>${template}</template>
      <style module>.red { color: red }</style>
      <style module="classes">.blue { color: blue }</style>
    `)
    const { content, bindings } = compileScript(descriptor, {
      id,
      genDefaultAs: '__sfc__',
    })
    const code = content
      .replace(/\bimport {/g, 'const {')
      .replace(/ as _/g, ': _')
      .replace(/} from ['"]vue['"]/g, '} = Vue')
    const Comp = new Function('Vue', `${code}\nreturn __sfc__`)(runtimeDom)
    Comp.__hmrId = id
    Comp.__cssModules = {
      $style: { red: 'red' },
      classes: { blue: 'blue' },
    }
    Comp.render = compileToFunction(template, { bindingMetadata: bindings })
    const setup = vi.spyOn(Comp, 'setup')
    createRecord(id, Comp)

    const root = document.createElement('div')
    document.body.appendChild(root)
    define(Comp).create().mount(root)
    triggerEvent('click', root.children[0])
    await nextTick()
    expect(root.innerHTML).toBe('<button>1</button>')

    rerender(
      id,
      compileToFunction(
        '<button :class="[$style.red, classes.blue]" @click="count++">{{ count }}</button>',
        { bindingMetadata: bindings },
      ),
    )
    expect(root.innerHTML).toBe('<button class="red blue">1</button>')
    expect(setup).toHaveBeenCalledTimes(1)

    triggerEvent('click', root.children[0])
    await nextTick()
    expect(root.innerHTML).toBe('<button class="red blue">2</button>')
  })

  describe('switch vapor/vdom modes', () => {
    test('reload vapor child under vdom parent should rerender parent', async () => {
      const id = 'vapor-child-under-vdom-parent'
      const Child = {
        __vapor: true,
        __hmrId: id,
        render() {
          return template('<div>foo</div>')()
        },
      }
      createRecord(id, Child)

      let parentRenderCount = 0
      const Parent = {
        render() {
          parentRenderCount++
          return h(Child as any)
        },
      }
      const root = document.createElement('div')
      const app = createApp(Parent)
      app.use(vaporInteropPlugin)
      app.mount(root)
      expect(root.innerHTML).toBe('<div>foo</div>')
      expect(parentRenderCount).toBe(1)

      reload(id, {
        __vapor: true,
        __hmrId: id,
        render() {
          return template('<div>bar</div>')()
        },
      })

      await nextTick()
      expect(root.innerHTML).toBe('<div>bar</div>')
      expect(parentRenderCount).toBe(2)
    })

    test('reload multiple vapor children under same vdom parent should rerender parent once', async () => {
      const id = 'multiple-vapor-children-under-vdom-parent'
      const Child = {
        __vapor: true,
        __hmrId: id,
        render() {
          return template('<div>foo</div>')()
        },
      }
      createRecord(id, Child)

      let parentRenderCount = 0
      const Parent = {
        render() {
          parentRenderCount++
          return [h(Child as any), h(Child as any)]
        },
      }
      const root = document.createElement('div')
      const app = createApp(Parent)
      app.use(vaporInteropPlugin)
      app.mount(root)
      expect(root.innerHTML).toBe('<div>foo</div><div>foo</div>')
      expect(parentRenderCount).toBe(1)

      reload(id, {
        __vapor: true,
        __hmrId: id,
        render() {
          return template('<div>bar</div>')()
        },
      })

      await nextTick()
      expect(root.innerHTML).toBe('<div>bar</div><div>bar</div>')
      expect(parentRenderCount).toBe(2)
    })

    test('vapor -> vdom', async () => {
      const id = 'vapor-to-vdom'
      const Comp = {
        __vapor: true,
        __hmrId: id,
        render() {
          return template('<div>foo</div>')()
        },
      }
      createRecord(id, Comp)

      const App = {
        render() {
          return h(Comp as any)
        },
      }
      const root = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin)
      app.mount(root)
      expect(root.innerHTML).toBe('<div>foo</div>')

      // switch to vdom
      reload(id, {
        __hmrId: id,
        render() {
          return h('div', 'bar')
        },
      })

      await nextTick()
      expect(root.innerHTML).toBe('<div>bar</div>')
    })

    test('vdom -> vapor', async () => {
      const id = 'vdom-to-vapor'
      const Comp = {
        __hmrId: id,
        render() {
          return h('div', 'foo')
        },
      }
      createRecord(id, Comp)

      const App = {
        render() {
          return h(Comp)
        },
      }
      const root = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin)
      app.mount(root)
      expect(root.innerHTML).toBe('<div>foo</div>')

      // switch to vapor
      reload(id, {
        __vapor: true,
        __hmrId: id,
        render() {
          return template('<div>bar</div>')()
        },
      })

      await nextTick()
      expect(root.innerHTML).toBe('<div>bar</div>')
    })
  })

  test('reload a child under two KeepAlives rerenders the parent once', async () => {
    const root = document.createElement('div')
    const childId = 'test-child-two-keep-alives'
    const Child = defineVaporComponent({
      __hmrId: childId,
      setup() {
        return {}
      },
      render: compileToFunction(`<div>0</div>`),
    })
    createRecord(childId, Child as any)

    const Parent = defineVaporComponent({
      __hmrId: 'parent-two-keep-alives',
      components: { Child },
      setup() {
        return {}
      },
      render: compileToFunction(
        `<KeepAlive><Child /></KeepAlive><KeepAlive><Child /></KeepAlive>`,
      ),
    })
    define(Parent).create().mount(root)

    const setupSpy = vi.fn()
    const unmountSpy = vi.fn()
    reload(childId, {
      __hmrId: childId,
      __vapor: true,
      setup() {
        setupSpy()
        onUnmounted(unmountSpy)
        return {}
      },
      render: compileToFunction(`<div>1</div>`),
    })
    await nextTick()
    expect(root.innerHTML).toBe(`<div>1</div><div>1</div>`)
    expect(setupSpy).toHaveBeenCalledTimes(2)
    expect(unmountSpy).toHaveBeenCalledTimes(0)
  })

  test('a creation that fails on its inputs leaves no instance behind', () => {
    const root = document.createElement('div')
    const childId = 'test-failed-inputs-child'
    const Child = defineVaporComponent({
      __hmrId: childId,
      render: compileToFunction('<div><slot/></div>'),
    })
    createRecord(childId, Child as any)
    const Parent = defineVaporComponent({
      components: { Child },
      setup() {
        return { obj: undefined as any }
      },
      render: compileToFunction(
        `<Child><template v-if="obj.x" #default>x</template></Child>`,
      ),
    })
    const app = createVaporApp(Parent)
    const errors: unknown[] = []
    app.config.errorHandler = e => errors.push(e)
    app.mount(root)
    expect(errors.length).toBe(1)
    rerender(childId, compileToFunction('<div>!<slot/></div>'))
    app.unmount()
  })

  describe('rerender a component on a root chain', () => {
    const showOpts = { bindingMetadata: { show: BindingTypes.SETUP_REF } }

    test('child of Transition: the new root takes the hooks over', async () => {
      const root = document.createElement('div')
      document.body.appendChild(root)
      const id = 'test-root-chain-transition'
      const Child = defineVaporComponent({
        __hmrId: id,
        render: compileToFunction(`<div>a</div>`),
      })
      createRecord(id, Child as any)
      const show = ref(true)
      const Parent = defineVaporComponent({
        components: { Child },
        setup: () => ({ show }),
        render: compileToFunction(
          `<Transition><Child v-if="show" /></Transition>`,
          showOpts,
        ),
      })
      define(Parent).create().mount(root)

      // swapped in place: the old root does not leave, the new one does not
      // enter
      rerender(id, compileToFunction(`<div>b</div>`))
      await nextTick()
      expect(root.innerHTML).toBe(`<div>b</div>`)

      show.value = false
      await nextTick()
      expect(root.innerHTML).toBe(
        `<div class="v-leave-from v-leave-active">b</div><!--if-->`,
      )
    })

    test('child of Transition with an empty v-if root', async () => {
      const root = document.createElement('div')
      document.body.appendChild(root)
      const id = 'test-root-chain-transition-empty'
      const ok = ref(false)
      const opts = { bindingMetadata: { ok: BindingTypes.SETUP_REF } }
      const Child = defineVaporComponent({
        __hmrId: id,
        setup: () => ({ ok }),
        render: compileToFunction(`<div v-if="ok">a</div>`, opts),
      })
      createRecord(id, Child as any)
      const Parent = defineVaporComponent({
        components: { Child },
        render: compileToFunction(`<Transition><Child /></Transition>`),
      })
      define(Parent).create().mount(root)

      rerender(id, compileToFunction(`<div v-if="ok">b</div>`, opts))
      await nextTick()
      expect(root.innerHTML).toBe(`<!--if-->`)

      ok.value = true
      await nextTick()
      expect(root.innerHTML).toBe(
        `<div class="v-enter-from v-enter-active">b</div><!--if-->`,
      )
    })

    test('slot content of a Transition child', async () => {
      const root = document.createElement('div')
      document.body.appendChild(root)
      const id = 'test-root-chain-transition-slotted'
      const wrapperId = 'test-root-chain-transition-wrapper'
      const Child = defineVaporComponent({
        __hmrId: id,
        render: compileToFunction(`<div>a</div>`),
      })
      createRecord(id, Child as any)
      const Wrapper = defineVaporComponent({
        __hmrId: wrapperId,
        render: compileToFunction(`<slot />`),
      })
      createRecord(wrapperId, Wrapper as any)
      const show = ref(true)
      const Parent = defineVaporComponent({
        components: { Child, Wrapper },
        setup: () => ({ show }),
        render: compileToFunction(
          `<Transition><Wrapper v-if="show"><Child /></Wrapper></Transition>`,
          showOpts,
        ),
      })
      define(Parent).create().mount(root)
      const html = root.innerHTML

      rerender(id, compileToFunction(`<div>a</div>`))
      await nextTick()
      expect(root.innerHTML).toBe(html)

      rerender(wrapperId, compileToFunction(`<slot />`))
      await nextTick()
      expect(root.innerHTML).toBe(html)

      show.value = false
      await nextTick()
      expect(root.innerHTML).toContain(
        `<div class="v-leave-from v-leave-active">a</div>`,
      )
    })

    test('child of TransitionGroup', async () => {
      const root = document.createElement('div')
      document.body.appendChild(root)
      const id = 'test-root-chain-transition-group'
      const Child = defineVaporComponent({
        __hmrId: id,
        render: compileToFunction(`<div>a</div>`),
      })
      createRecord(id, Child as any)
      const list = ref([1, 2])
      const Parent = defineVaporComponent({
        components: { Child },
        setup: () => ({ list }),
        render: compileToFunction(
          `<TransitionGroup><Child v-for="i in list" :key="i" /></TransitionGroup>`,
          { bindingMetadata: { list: BindingTypes.SETUP_REF } },
        ),
      })
      define(Parent).create().mount(root)

      rerender(id, compileToFunction(`<div>b</div>`))
      await nextTick()
      expect(root.innerHTML).toBe(`<div>b</div><div>b</div><!--for-->`)

      list.value = [1]
      await nextTick()
      expect(root.innerHTML).toBe(
        `<div>b</div><div class="v-leave-from v-leave-active">b</div><!--for-->`,
      )
    })

    test('child of TransitionGroup with an initially empty root', async () => {
      const id = 'test-transition-group-empty-root'
      const show = ref(true)
      const Child = defineVaporComponent({
        __hmrId: id,
        setup: () => ({ show: ref(false) }),
        render: compileToFunction(`<div v-if="show">a</div>`, showOpts),
      })
      createRecord(id, Child as any)
      const Parent = defineVaporComponent({
        components: { Child },
        setup: () => ({ show }),
        render: compileToFunction(
          `<TransitionGroup><Child v-if="show" key="row" /></TransitionGroup>`,
          showOpts,
        ),
      })
      const { host } = define(Parent).render()
      rerender(id, compileToFunction(`<div>b</div>`))
      await nextTick()
      show.value = false
      await nextTick()
      expect(host.querySelector('div')!.classList).toContain('v-leave-active')
    })

    test('vapor child of a vdom Transition', async () => {
      const root = document.createElement('div')
      document.body.appendChild(root)
      const id = 'test-root-chain-vdom-transition'
      const open = ref(true)
      const opts = { bindingMetadata: { open: BindingTypes.SETUP_REF } }
      const Child = defineVaporComponent({
        __hmrId: id,
        setup: () => ({ open }),
        render: compileToFunction(`<div v-show="open">a</div>`, opts),
      })
      createRecord(id, Child as any)
      const app = createApp({
        render: () => h(Transition, null, () => h(Child as any)),
      })
      app.use(vaporInteropPlugin)
      app.mount(root)

      rerender(id, compileToFunction(`<div v-show="open">b</div>`, opts))
      await nextTick()
      expect(root.innerHTML).toBe(`<div>b</div>`)

      open.value = false
      await nextTick()
      expect(root.innerHTML).toBe(
        `<div class="v-leave-from v-leave-active">b</div>`,
      )
    })

    test('vapor grandchild of a vdom Transition', async () => {
      const root = document.createElement('div')
      document.body.appendChild(root)
      const id = 'test-root-chain-vdom-transition-nested'
      const GrandChild = defineVaporComponent({
        __hmrId: id,
        render: compileToFunction(`<div>a</div>`),
      })
      createRecord(id, GrandChild as any)
      const Child = defineVaporComponent({
        components: { GrandChild },
        render: compileToFunction(`<GrandChild />`),
      })
      const show = ref(true)
      const app = createApp({
        render: () =>
          h(Transition, null, () => (show.value ? h(Child as any) : null)),
      })
      app.use(vaporInteropPlugin)
      app.mount(root)

      rerender(id, compileToFunction(`<div>b</div>`))
      await nextTick()
      expect(root.innerHTML).toBe(`<div>b</div>`)

      show.value = false
      await nextTick()
      expect(root.innerHTML).toBe(
        `<div class="v-leave-from v-leave-active">b</div><!---->`,
      )
    })

    test('parent v-show and directives land on the new root', async () => {
      const root = document.createElement('div')
      const id = 'test-root-chain-directives'
      const Child = defineVaporComponent({
        __hmrId: id,
        render: compileToFunction(`<div>a</div>`),
      })
      createRecord(id, Child as any)
      const show = ref(false)
      const msg = ref('x')
      const cleanup = vi.fn()
      const Parent = defineVaporComponent({
        components: { Child },
        directives: {
          title: (el: Element, value: () => string) => {
            renderEffect(() => el.setAttribute('title', value()))
            return cleanup
          },
        },
        setup: () => ({ show, msg }),
        render: compileToFunction(`<Child v-show="show" v-title="msg" />`, {
          bindingMetadata: {
            show: BindingTypes.SETUP_REF,
            msg: BindingTypes.SETUP_REF,
          },
        }),
      })
      define(Parent).create().mount(root)
      const prevRoot = root.firstChild as Element
      expect(root.innerHTML).toBe(
        `<div style="display: none;" title="x">a</div>`,
      )

      rerender(id, compileToFunction(`<div>b</div>`))
      await nextTick()
      expect(root.innerHTML).toBe(
        `<div style="display: none;" title="x">b</div>`,
      )
      expect(cleanup).toHaveBeenCalledTimes(1)

      show.value = true
      msg.value = 'y'
      await nextTick()
      expect(root.innerHTML).toBe(`<div style="" title="y">b</div>`)
      expect(prevRoot.getAttribute('title')).toBe('x')
    })

    test('grandchild under a parent Transition, v-show and directive', async () => {
      const root = document.createElement('div')
      document.body.appendChild(root)
      const id = 'test-root-chain-nested'
      const GrandChild = defineVaporComponent({
        __hmrId: id,
        render: compileToFunction(`<div>a</div>`),
      })
      createRecord(id, GrandChild as any)
      const Child = defineVaporComponent({
        components: { GrandChild },
        render: compileToFunction(`<GrandChild />`),
      })
      const show = ref(false)
      const Parent = defineVaporComponent({
        components: { Child },
        directives: { mark: (el: Element) => el.setAttribute('data-mark', '') },
        setup: () => ({ show }),
        render: compileToFunction(
          `<Transition><Child v-show="show" v-mark /></Transition>`,
          showOpts,
        ),
      })
      define(Parent).create().mount(root)

      rerender(id, compileToFunction(`<div>b</div>`))
      await nextTick()
      expect(root.innerHTML).toBe(
        `<div style="display: none;" data-mark="">b</div>`,
      )

      show.value = true
      await nextTick()
      expect(root.innerHTML).toBe(
        `<div style="" data-mark="" class="v-enter-from v-enter-active">b</div>`,
      )
    })

    test('vdom directives on a vapor child are mounted on the new root', async () => {
      const root = document.createElement('div')
      document.body.appendChild(root)
      const id = 'test-root-chain-vdom-directives'
      const Child = defineVaporComponent({
        __hmrId: id,
        render: compileToFunction(`<div>a</div>`),
      })
      createRecord(id, Child as any)
      const show = ref(false)
      const calls: string[] = []
      const vMark = {
        mounted: (el: Element) => {
          el.setAttribute('data-mark', '')
          calls.push(`mounted ${el.textContent}`)
        },
        unmounted: (el: Element) => calls.push(`unmounted ${el.textContent}`),
      }
      const app = createApp({
        render: () =>
          withDirectives(h(Child as any), [[vShow, show.value], [vMark]]),
      })
      app.use(vaporInteropPlugin)
      app.mount(root)
      expect(calls).toEqual(['mounted a'])

      rerender(id, compileToFunction(`<div>b</div>`))
      await nextTick()
      expect(root.innerHTML).toBe(
        `<div style="display: none;" data-mark="">b</div>`,
      )
      expect(calls).toEqual(['mounted a', 'unmounted a', 'mounted b'])

      show.value = true
      await nextTick()
      expect(root.innerHTML).toBe(`<div style="" data-mark="">b</div>`)
    })

    test('slot wrapper around the children of a TransitionGroup', async () => {
      const root = document.createElement('div')
      document.body.appendChild(root)
      const id = 'test-root-chain-transition-group-wrapper'
      const Wrapper = defineVaporComponent({
        __hmrId: id,
        render: compileToFunction(`<slot />`),
      })
      createRecord(id, Wrapper as any)
      const list = ref([1, 2])
      const Parent = defineVaporComponent({
        components: { Wrapper },
        setup: () => ({ list }),
        render: compileToFunction(
          `<TransitionGroup><Wrapper><div v-for="i in list" :key="i">{{ i }}</div></Wrapper></TransitionGroup>`,
          { bindingMetadata: { list: BindingTypes.SETUP_REF } },
        ),
      })
      define(Parent).create().mount(root)
      const html = root.innerHTML
      expect(html).toContain(`<div>1</div><div>2</div>`)

      rerender(id, compileToFunction(`<slot />`))
      await nextTick()
      expect(root.innerHTML).toBe(html)

      list.value = [1]
      await nextTick()
      expect(root.innerHTML).toContain(
        `<div>1</div><div class="v-leave-from v-leave-active">2</div>`,
      )
    })

    test('multi-root child of TransitionGroup', async () => {
      const root = document.createElement('div')
      document.body.appendChild(root)
      const id = 'test-root-chain-transition-group-multi-root'
      const Child = defineVaporComponent({
        __hmrId: id,
        render: compileToFunction(`<div>a</div><p>a</p>`),
      })
      createRecord(id, Child as any)
      const list = ref([1, 2])
      const Parent = defineVaporComponent({
        components: { Child },
        setup: () => ({ list }),
        render: compileToFunction(
          `<TransitionGroup><Child v-for="i in list" :key="i" /></TransitionGroup>`,
          { bindingMetadata: { list: BindingTypes.SETUP_REF } },
        ),
      })
      define(Parent).create().mount(root)

      rerender(id, compileToFunction(`<div>b</div><p>b</p>`))
      await nextTick()
      expect(root.innerHTML).toBe(
        `<div>b</div><p>b</p><div>b</div><p>b</p><!--for-->`,
      )

      list.value = [1]
      await nextTick()
      expect(root.innerHTML).toBe(
        `<div>b</div><p>b</p>` +
          `<div class="v-leave-from v-leave-active">b</div>` +
          `<p class="v-leave-from v-leave-active">b</p><!--for-->`,
      )
    })

    test('vdom v-show on a vapor child of a vdom Transition', async () => {
      const root = document.createElement('div')
      document.body.appendChild(root)
      const id = 'test-root-chain-vdom-transition-vshow'
      const Child = defineVaporComponent({
        __hmrId: id,
        render: compileToFunction(`<div>a</div>`),
      })
      createRecord(id, Child as any)
      const show = ref(true)
      const app = createApp({
        render: () =>
          h(Transition, null, () =>
            withDirectives(h(Child as any), [[vShow, show.value]]),
          ),
      })
      app.use(vaporInteropPlugin)
      app.mount(root)
      await nextTick()
      expect(root.innerHTML).toBe(`<div>a</div>`)

      // swapped in place: the shown root does not enter again
      rerender(id, compileToFunction(`<div>b</div>`))
      await nextTick()
      expect(root.innerHTML).toBe(`<div>b</div>`)

      show.value = false
      await nextTick()
      expect(root.innerHTML).toBe(
        `<div class="v-leave-from v-leave-active">b</div>`,
      )
    })
  })

  // the hydrated child's close is the anchor of the v-if rendering it: a
  // rerender puts the new roots before it
  test('rerender a hydrated multi-root child of a v-if', async () => {
    const childId = 'test-hydrated-multi-root-child'
    const Child = defineVaporComponent({
      __hmrId: childId,
      render: compileToFunction(`<p>a</p><p>b</p>`),
    })
    createRecord(childId, Child as any)
    const show = ref(true)
    const Parent = defineVaporComponent({
      components: { Child },
      setup: () => ({ show }),
      render: compileToFunction(`<Child v-if="show" /><b>after</b>`),
    })
    const root = document.createElement('div')
    root.innerHTML = `<!--[$--><!--[$--><p>a</p><p>b</p><!--]--><b>after</b><!--]-->`
    document.body.appendChild(root)
    createVaporSSRApp(Parent).mount(root)

    rerender(childId, compileToFunction(`<p>a1</p><p>b1</p>`))
    expect(root.innerHTML).toBe(
      `<!--[$--><!--[$--><p>a1</p><p>b1</p><!--]--><b>after</b><!--]-->`,
    )

    show.value = false
    await nextTick()
    expect(root.innerHTML).toBe(
      `<!--[$--><!--[$--><!--if--><!--]--><b>after</b><!--]-->`,
    )

    show.value = true
    await nextTick()
    expect(root.innerHTML).toBe(
      `<!--[$--><!--[$--><p>a1</p><p>b1</p><!--if--><!--]--><b>after</b><!--]-->`,
    )
  })

  describe('rerender around a component that renders no node', () => {
    let count = 0
    const record = (tpl: string, components?: Record<string, any>) => {
      const id = `no-node-${count++}`
      const comp = defineVaporComponent({
        __hmrId: id,
        components,
        render: compileToFunction(tpl),
      })
      createRecord(id, comp as any)
      return { id, comp }
    }
    const html = (root: Element) => root.innerHTML.replace(/<!--.*?-->/g, '')
    const mountVapor = (comp: any) => {
      const root = document.createElement('div')
      document.body.appendChild(root)
      createVaporApp(comp).mount(root)
      return root
    }
    // from nothing to content, back to nothing, to content again
    const fill = (id: string, root: Element, wrap = (s: string) => s) => {
      rerender(id, compileToFunction('<p>new</p>'))
      expect(html(root)).toBe(wrap('<p>new</p>'))
      rerender(id, compileToFunction(''))
      expect(html(root)).toBe(wrap(''))
      rerender(id, compileToFunction('<p>again</p>'))
      expect(html(root)).toBe(wrap('<p>again</p>'))
    }

    test('the root itself', () => {
      const { id, comp } = record('')
      const root = mountVapor(comp)
      expect(html(root)).toBe('')
      fill(id, root)
    })

    test('reloading the root itself', () => {
      const { id, comp } = record('')
      const root = mountVapor(comp)
      reload(id, {
        __vapor: true,
        __hmrId: id,
        render: compileToFunction('<p>new</p>'),
      })
      expect(html(root)).toBe('<p>new</p>')
    })

    test.each([
      ['<p>a</p><Child /><p>b</p>', '<p>a</p>', '<p>b</p>'],
      ['<div><Child /></div>', '<div>', '</div>'],
      ['<Child />', '', ''],
    ])('a child in %s', (tpl, before, after) => {
      const { id, comp: Child } = record('')
      const root = mountVapor(record(tpl, { Child }).comp)
      expect(html(root)).toBe(before + after)
      fill(id, root, s => before + s + after)
    })

    test('a vapor child of a vdom parent', () => {
      const { id, comp: Child } = record('')
      const root = document.createElement('div')
      document.body.appendChild(root)
      createApp({
        render: () => [h('p', 'a'), h(Child as any), h('p', 'b')],
      })
        .use(vaporInteropPlugin)
        .mount(root)
      expect(html(root)).toBe('<p>a</p><p>b</p>')
      fill(id, root, s => `<p>a</p>${s}<p>b</p>`)
    })

    test('the parent ending with it', () => {
      const { comp: Child } = record('')
      const { id, comp } = record('<p>a</p><Child />', { Child })
      const root = mountVapor(comp)
      rerender(id, compileToFunction('<p>b</p><Child />'))
      expect(html(root)).toBe('<p>b</p>')
    })
  })

  test('reload a child again after its parent was reloaded with the new definition', () => {
    const childId = 'test-child-new-definition'
    const parentId = 'test-parent-new-definition'
    const child = (msg: string): any => ({
      __hmrId: childId,
      __vapor: true,
      render: compileToFunction(`<div>${msg}</div>`),
    })
    const parent = (Child: any): any => ({
      __hmrId: parentId,
      __vapor: true,
      components: { Child },
      render: compileToFunction(`<Child />`),
    })
    const ChildA = child('A')
    createRecord(childId, ChildA)
    const Parent = parent(ChildA)
    createRecord(parentId, Parent)
    const root = document.createElement('div')
    document.body.appendChild(root)
    createVaporApp(Parent).mount(root)
    expect(root.innerHTML).toBe('<div>A</div>')

    // every update of a module exports a new definition object
    const ChildB = child('B')
    reload(childId, ChildB)
    expect(root.innerHTML).toBe('<div>B</div>')

    // the parent's updated module imports the child's latest one
    reload(parentId, parent(ChildB))
    expect(root.innerHTML).toBe('<div>B</div>')

    reload(childId, child('C'))
    expect(root.innerHTML).toBe('<div>C</div>')
  })

  test('vdom directives on a vapor slot vnode follow a rerendered root', async () => {
    const log: string[] = []
    const record = (name: string) => (el: Element) =>
      log.push(`${name} ${el.tagName.toLowerCase()}`)
    const dir = { mounted: record('mounted'), unmounted: record('unmounted') }
    // element-plus `ElOnlyChild`
    const OnlyChild = {
      setup(_: any, { slots }: any) {
        return () =>
          withDirectives(cloneVNode(slots.default()[0] as VNode), [[dir]])
      },
    }
    const childId = 'slot-dirs-child'
    const Child = defineVaporComponent({
      __hmrId: childId,
      render: compileToFunction('<i>a</i>'),
    })
    createRecord(childId, Child as any)
    const Parent = defineVaporComponent({
      components: { OnlyChild, Child },
      render: compileToFunction('<OnlyChild><Child /></OnlyChild>'),
    })
    createVaporApp(Parent)
      .use(vaporInteropPlugin)
      .mount(document.createElement('div'))
    await nextTick()
    rerender(childId, compileToFunction('<b>b</b>'))
    await nextTick()
    expect(log).toEqual(['mounted i', 'unmounted i', 'mounted b'])
  })

  test('rerender during an out-in leave of vdom slot content', async () => {
    const root = document.createElement('div')
    const id = 'out-in-vdom-slot'
    const tab = ref('A')
    let finishLeave!: () => void
    const Wrapper = defineVaporComponent({
      __hmrId: id,
      setup: () => ({
        onLeave(_: Element, done: () => void) {
          finishLeave = done
        },
      }),
      render: compileToFunction(
        '<Transition mode="out-in" :css="false" @leave="onLeave"><slot /></Transition>',
      ),
    })
    createRecord(id, Wrapper as any)
    createApp({
      render: () =>
        h(Wrapper as any, null, () => h('h2', { key: tab.value }, tab.value)),
    })
      .use(vaporInteropPlugin)
      .mount(root)

    tab.value = 'B'
    await nextTick()
    expect(root.textContent).toBe('A')

    rerender(id, compileToFunction('<slot />'))
    finishLeave()
    expect(root.textContent).toBe('B')
  })

  test('rerender of an empty slot outlet root keeps its siblings', () => {
    const root = document.createElement('div')
    document.body.appendChild(root)
    let siblingSetups = 0
    const Sibling = defineVaporComponent({
      setup() {
        siblingSetups++
        return {}
      },
      render: compileToFunction('<i>sibling</i>'),
    })
    const childId = 'empty-outlet-child'
    const Child = defineVaporComponent({
      __hmrId: childId,
      render: compileToFunction('<slot />'),
    })
    createRecord(childId, Child as any)
    const Parent = defineVaporComponent({
      components: { Sibling, Child },
      render: compileToFunction(
        `<div>
          <Sibling />
          <Child />
        </div>`,
      ),
    })
    const { mount } = define(Parent).create()
    mount(root)
    const sibling = root.querySelector('i')

    rerender(
      childId,
      compileToFunction(
        `<slot />
        <p>new</p>`,
      ),
    )
    expect(root.querySelector('p')!.textContent).toBe('new')
    expect(root.querySelector('i')).toBe(sibling)
    expect(siblingSetups).toBe(1)
  })

  describe('rerender of a slot outlet root without a node', () => {
    let count = 0
    // a parent with a sibling, and `Child`: by default a slot outlet root,
    // given `content`
    const mountOutlet = (
      content: string,
      components: Record<string, any>,
      tpl = '<slot />',
    ) => {
      const root = document.createElement('div')
      document.body.appendChild(root)
      const setups = { sibling: 0 }
      const Sibling = defineVaporComponent({
        setup() {
          setups.sibling++
          return {}
        },
        render: compileToFunction('<i>sibling</i>'),
      })
      const childId = `outlet-root-${count++}`
      const Child = defineVaporComponent({
        __hmrId: childId,
        components,
        render: compileToFunction(tpl),
      })
      createRecord(childId, Child as any)
      const Parent = defineVaporComponent({
        components: { Sibling, Child, ...components },
        render: compileToFunction(
          `<div>
            <Sibling />
            <Child>${content}</Child>
          </div>`,
        ),
      })
      const { mount } = define(Parent).create()
      mount(root)
      const sibling = root.querySelector('i')
      return {
        // rerenders the outlet's component and tells whether the sibling stayed
        rerenderOutlet() {
          rerender(
            childId,
            compileToFunction(
              `${tpl}
              <p>new</p>`,
            ),
          )
          expect(root.querySelector('p')!.textContent).toBe('new')
          expect(root.querySelector('i')).toBe(sibling)
          expect(setups.sibling).toBe(1)
        },
      }
    }
    const headless = (tpl = '') => {
      const id = `outlet-root-headless-${count++}`
      const comp = defineVaporComponent({
        __hmrId: id,
        render: compileToFunction(tpl),
      })
      createRecord(id, comp as any)
      return { id, comp }
    }

    test('content is a component that renders no node', () => {
      const { comp: Headless } = headless()
      mountOutlet('<Headless />', { Headless }).rerenderOutlet()
    })

    test('content is two components that render no node', () => {
      const { comp: Headless } = headless()
      mountOutlet('<Headless /><Headless />', { Headless }).rerenderOutlet()
    })

    test('content loses its nodes through a rerender', () => {
      const { id, comp: Headless } = headless('<span>content</span>')
      const outlet = mountOutlet('<Headless />', { Headless })
      rerender(id, compileToFunction(''))
      outlet.rerenderOutlet()
    })

    test('the root is a slot outlet root that is not hot-updatable', () => {
      const Wrapper = defineVaporComponent({
        render: compileToFunction('<slot />'),
      })
      mountOutlet('', { Wrapper }, '<Wrapper />').rerenderOutlet()
    })
  })

  describe('reload vapor slot content rendered by a vdom component', () => {
    let count = 0
    const makeChild = (vapor: boolean, onSetup?: () => void) => {
      const id = `vdom-slot-child-${count++}`
      const unmounted = vi.fn()
      const mounted = vi.fn()
      const def = (version: number, asVapor = vapor): any => {
        const setup = (_: any, { expose }: any) => {
          expose({ version })
          if (onSetup) onSetup()
          onMounted(mounted)
          onUnmounted(unmounted)
        }
        return asVapor
          ? {
              __vapor: true,
              __hmrId: id,
              setup,
              render: compileToFunction(`<i>v${version}</i>`),
            }
          : { __hmrId: id, setup, render: () => h('i', `v${version}`) }
      }
      const Child = def(1)
      createRecord(id, Child)
      return {
        Child,
        mounted,
        unmounted,
        edit: (version: number, asVapor = vapor) =>
          reload(id, def(version, asVapor)),
      }
    }
    // counts its clicks, so a kept instance is told from a new one
    const Kid = defineVaporComponent({
      setup: () => ({ n: ref(0) }),
      render: compileToFunction(`<b @click="n++">{{ n }}</b>`),
    })
    const Wrap = {
      render(this: any) {
        return h('aside', [renderSlot(this.$slots, 'default')])
      },
    }
    const mountApp = async (
      tpl: string,
      components: Record<string, any>,
      setup?: () => Record<string, any>,
    ) => {
      const root = document.createElement('div')
      document.body.appendChild(root)
      const app = createVaporApp(
        defineVaporComponent({
          components: { Kid, Wrap, ...components },
          setup,
          render: compileToFunction(tpl),
        }),
      )
      app.use(vaporInteropPlugin).mount(root)
      root.querySelectorAll('b').forEach(el => triggerEvent('click', el))
      await nextTick()
      const text = () =>
        [...root.querySelectorAll('i, b')].map(el => el.textContent).join()
      return { app, root, text }
    }

    test.each([
      ['Wrap', true],
      ['Wrap', false],
      ['Suspense', true],
      ['Suspense', false],
    ])('%s, vapor child: %s', async (tag, vapor) => {
      const { Child, mounted, unmounted, edit } = makeChild(vapor)
      const { app, root, text } = await mountApp(
        `<${tag}><p><Child /></p></${tag}><Kid />`,
        { Child },
      )
      expect(text()).toBe('v1,1')

      for (const version of [2, 3]) {
        edit(version)
        await nextTick()
        // only the content of the slot is created again
        expect(text()).toBe(`v${version},1`)
        expect(mounted).toHaveBeenCalledTimes(version)
        expect(unmounted).toHaveBeenCalledTimes(version - 1)
      }

      app.unmount()
      expect(unmounted).toHaveBeenCalledTimes(3)
      expect(root.innerHTML).toBe('')
    })

    test.each([true, false])(
      'preserves sibling named slots when reloading a child in one slot (vapor child: %s)',
      async vapor => {
        const { Child, edit } = makeChild(vapor)
        const Layout = {
          render(this: any) {
            return h('div', [
              renderSlot(this.$slots, 'header'),
              renderSlot(this.$slots, 'default'),
              renderSlot(this.$slots, 'footer'),
            ])
          },
        }
        const { text } = await mountApp(
          `<Layout>
            <template #header><Kid /></template>
            <template #default><Child /></template>
            <template #footer><Kid /></template>
          </Layout>`,
          { Layout, Child },
        )
        expect(text()).toBe('1,v1,1')

        edit(2)
        await nextTick()
        expect(text()).toBe('1,v2,1')
      },
    )

    test.each([true, false])(
      'preserves sibling rows in vdom v-for slot rendering (vapor child: %s)',
      async vapor => {
        const { Child, edit } = makeChild(vapor)
        const List = {
          props: ['items'],
          render(this: any) {
            return h(
              'ul',
              this.items.map((item: number) =>
                h('li', { key: item }, [
                  renderSlot(this.$slots, 'default', { item }),
                ]),
              ),
            )
          },
        }
        const { text } = await mountApp(
          `<List :items="[1, 2, 3]" v-slot="{ item }">
            <Child v-if="item === 3" />
            <Kid v-else />
          </List>`,
          { List, Child },
        )
        expect(text()).toBe('1,1,v1')

        edit(2)
        await nextTick()
        expect(text()).toBe('1,1,v2')
      },
    )

    test.each([
      [true, true],
      [true, false],
      [false, true],
      [false, false],
    ])(
      'does not remount pending Suspense default branch when reloading fallback child (async vapor: %s, fallback vapor: %s)',
      async (asyncVapor, fallbackVapor) => {
        const { Child, edit } = makeChild(fallbackVapor)
        let resolveAsync!: () => void
        const asyncSetup = vi.fn(
          () => new Promise<void>(r => (resolveAsync = r)),
        )
        const AsyncComp: any = asyncVapor
          ? defineVaporComponent({
              async setup() {
                await asyncSetup()
                return {}
              },
              render: compileToFunction(`<i>async</i>`),
            })
          : {
              async setup() {
                await asyncSetup()
                return () => h('i', 'async')
              },
            }
        const { text } = await mountApp(
          `<Suspense><AsyncComp /><template #fallback><Child /></template></Suspense>`,
          { AsyncComp, Child },
        )
        expect(text()).toBe('v1')
        expect(asyncSetup).toHaveBeenCalledTimes(1)

        edit(2)
        await nextTick()
        expect(text()).toBe('v2')
        expect(asyncSetup).toHaveBeenCalledTimes(1)

        edit(3)
        await nextTick()
        expect(text()).toBe('v3')
        expect(asyncSetup).toHaveBeenCalledTimes(1)

        resolveAsync()
        await timeout()
        expect(text()).toBe('async')
      },
    )

    test.each([true, false])(
      'keeps the slot content when the vdom component renders the child itself (vapor child: %s)',
      async vapor => {
        const { Child, edit } = makeChild(vapor)
        // as `RouterView` does with the page
        const View = {
          render(this: any) {
            return renderSlot(this.$slots, 'default', { page: h(Child) })
          },
        }
        // creates the vnode in setup (vnode.ctx === null)
        const SetupView = {
          setup(_: any, { slots }: any) {
            const page = h(Child)
            return () => renderSlot(slots, 'default', { page })
          },
        }
        const Layout = {
          render(this: any) {
            return [h(Child), renderSlot(this.$slots, 'default')]
          },
        }
        // forwards the slot next to a child of its own
        const Page = {
          render(this: any) {
            return h(Layout, null, {
              default: () => [h(Child), renderSlot(this.$slots, 'default')],
            })
          },
        }
        // forwards vapor slot alongside a separate vdom slot
        const SplitLayout = {
          render(this: any) {
            return [
              renderSlot(this.$slots, 'default'),
              renderSlot(this.$slots, 'side'),
            ]
          },
        }
        const SplitPage = {
          render(this: any) {
            return h(SplitLayout, null, {
              default: this.$slots.default,
              side: () => h(Child),
            })
          },
        }
        // 3-layer VDOM forwarding: Wrap -> Middle (<slot /> + Child) -> Layout (<slot />)
        const DeepLayout = {
          render(this: any) {
            return h('main', [renderSlot(this.$slots, 'default')])
          },
        }
        const DeepMiddle = {
          render(this: any) {
            return h(DeepLayout, null, {
              default: () => [renderSlot(this.$slots, 'default'), h(Child)],
            })
          },
        }
        const DeepWrap = {
          render(this: any) {
            return h(DeepMiddle, null, {
              default: () => [renderSlot(this.$slots, 'default')],
            })
          },
        }
        const { text } = await mountApp(
          `<View v-slot="{ page }"><Kid /><component :is="page" /></View>
          <SetupView v-slot="{ page }"><Kid /><component :is="page" /></SetupView>
          <Page><Kid /></Page>
          <SplitPage><Kid /></SplitPage>
          <DeepWrap><Kid /></DeepWrap>`,
          { View, SetupView, Page, SplitPage, DeepWrap },
        )
        expect(text()).toBe('1,v1,1,v1,v1,v1,1,1,v1,1,v1')

        edit(2)
        await nextTick()
        expect(text()).toBe('1,v2,1,v2,v2,v2,1,1,v2,1,v2')
      },
    )

    test.each([true, false])(
      'reloads dynamic vnode child passed through an intermediate vdom wrapper (vapor child: %s)',
      async vapor => {
        const { Child, edit } = makeChild(vapor)
        const View = {
          render(this: any) {
            return renderSlot(this.$slots, 'default', { page: h(Child) })
          },
        }
        const { text } = await mountApp(
          `<View v-slot="{ page }"><Wrap><Kid /><component :is="page" /></Wrap></View>`,
          { View },
        )
        expect(text()).toBe('1,v1')

        edit(2)
        await nextTick()
        expect(text()).toBe('1,v2')
      },
    )

    test.each([true, false])(
      'replaces the content once when it updates the vdom component (vapor child: %s)',
      async vapor => {
        // as a tab does in its tabs
        const { Child, mounted, edit } = makeChild(vapor, () => {
          const tabs = inject<number[]>('tabs')!
          tabs.push(tabs.length)
          onUnmounted(() => tabs.pop())
        })
        const Tabs = {
          setup(_: any, { slots }: any) {
            const tabs = reactive<number[]>([])
            provide('tabs', tabs)
            return () => [h('b', tabs.length), renderSlot(slots, 'default')]
          },
        }
        const { text } = await mountApp(`<Tabs><Child /></Tabs>`, {
          Tabs,
          Child,
        })
        expect(text()).toBe('1,v1')

        edit(2)
        await nextTick()
        expect(text()).toBe('1,v2')
        expect(mounted).toHaveBeenCalledTimes(2)
      },
    )

    test.each([true, false])(
      'reloads child mounted lazily via v-if and v-for after parent patch (vapor child: %s)',
      async vapor => {
        const { Child, edit } = makeChild(vapor)
        const tick = ref(0)
        const show = ref(false)
        const items = ref<number[]>([])
        const DynamicWrap = {
          render(this: any) {
            return h('section', { 'data-tick': tick.value }, [
              renderSlot(this.$slots, 'default'),
            ])
          },
        }
        const { text } = await mountApp(
          `<DynamicWrap>
            <Child v-if="show" />
            <Child v-for="item in items" :key="item" />
          </DynamicWrap>`,
          { DynamicWrap, Child },
          () => ({ show, items }),
        )
        expect(text()).toBe('')

        // patch DynamicWrap before the lazy children mount
        tick.value++
        await nextTick()
        show.value = true
        items.value.push(1)
        await nextTick()
        expect(text()).toBe('v1,v1')

        edit(2)
        await nextTick()
        expect(text()).toBe('v2,v2')
      },
    )

    test.each([true, false])(
      'reloads child in forwarded vapor and vdom slots (vapor child: %s)',
      async vapor => {
        const { Child, edit } = makeChild(vapor)
        const Mid = defineVaporComponent({
          components: { Wrap },
          render: compileToFunction(`<Wrap><slot /></Wrap>`),
        })
        const NestedMid = defineVaporComponent({
          components: { Wrap },
          render: compileToFunction(`<Wrap><p><slot /></p></Wrap>`),
        })
        const { text } = await mountApp(
          `<Mid><Child /></Mid><NestedMid><Child /></NestedMid><Kid />`,
          {
            Mid,
            NestedMid,
            Child,
          },
        )
        expect(text()).toBe('v1,v1,1')

        edit(2)
        await nextTick()
        expect(text()).toBe('v2,v2,1')

        // VDOM App -> VaporMid (<Wrap><Kid /><slot /></Wrap>) -> VDOM Wrap -> VDOM slot
        const root2 = document.createElement('div')
        document.body.appendChild(root2)
        const VaporMid = defineVaporComponent({
          components: { Wrap, Kid },
          render: compileToFunction(`<Wrap><Kid /><slot /></Wrap>`),
        })
        const app2 = createApp({
          render: () => h(VaporMid as any, null, { default: () => h(Child) }),
        })
        app2.use(vaporInteropPlugin).mount(root2)
        root2.querySelectorAll('b').forEach(el => triggerEvent('click', el))
        await nextTick()
        const text2 = () =>
          [...root2.querySelectorAll('i, b')].map(el => el.textContent).join()
        expect(text2()).toBe('1,v2')

        edit(3)
        await nextTick()
        expect(text2()).toBe('1,v3')
        app2.unmount()
      },
    )

    test.each([true, false])(
      'swaps in place under vdom Transition without triggering leave/enter (vapor child: %s)',
      async vapor => {
        const { Child, edit } = makeChild(vapor)
        const show = ref(true)
        const onEnter = vi.fn((_el: Element, done: () => void) => done())
        let finishLeave: (() => void) | undefined
        const onLeave = vi.fn((_el: Element, done: () => void) => {
          finishLeave = done
        })
        const Fade = {
          render(this: any) {
            return h(
              Transition,
              { css: false, onEnter, onLeave },
              {
                default: () =>
                  show.value ? renderSlot(this.$slots, 'default') : null,
              },
            )
          },
        }
        const { root, text } = await mountApp(`<Fade><Child /></Fade>`, {
          Fade,
          Child,
        })
        expect(text()).toBe('v1')
        expect(onEnter).toHaveBeenCalledTimes(0)
        expect(onLeave).toHaveBeenCalledTimes(0)

        edit(2)
        await nextTick()
        expect(onLeave).toHaveBeenCalledTimes(0)
        expect(onEnter).toHaveBeenCalledTimes(0)
        expect(text()).toBe('v2')
        expect(root.querySelectorAll('i').length).toBe(1)

        // real transitions still work after HMR swap
        show.value = false
        await nextTick()
        expect(onLeave).toHaveBeenCalledTimes(1)
        expect(root.querySelectorAll('i').length).toBe(1)
        finishLeave!()
        expect(root.querySelectorAll('i').length).toBe(0)
      },
    )

    test.each([
      ['vapor -> vdom', true, false],
      ['vdom -> vapor', false, true],
    ])(
      'switches mode inside vapor slot of vdom component (%s)',
      async (_, fromVapor, toVapor) => {
        const { Child, mounted, unmounted, edit } = makeChild(fromVapor)
        const { app, root, text } = await mountApp(`<Wrap><Child /></Wrap>`, {
          Child,
        })
        expect(text()).toBe('v1')

        edit(2, toVapor)
        await nextTick()
        expect(text()).toBe('v2')
        expect(mounted).toHaveBeenCalledTimes(2)
        expect(unmounted).toHaveBeenCalledTimes(1)

        edit(3, fromVapor)
        await nextTick()
        expect(text()).toBe('v3')
        expect(mounted).toHaveBeenCalledTimes(3)
        expect(unmounted).toHaveBeenCalledTimes(2)

        app.unmount()
        expect(unmounted).toHaveBeenCalledTimes(3)
        expect(root.innerHTML).toBe('')
      },
    )

    test.each([true, false])(
      're-attaches vdom directives and ref on remounted vapor slot (vapor child: %s)',
      async vapor => {
        const { Child, edit } = makeChild(vapor)
        const log: string[] = []
        const dir = {
          mounted: (el: Element) => log.push(`m:${el.textContent}`),
          unmounted: (el: Element) => log.push(`u:${el.textContent}`),
        }
        const slotEl = ref<any>(null)
        const OnlyChild = {
          setup(_: any, { slots }: any) {
            return () =>
              withDirectives(
                cloneVNode(slots.default()[0] as VNode, {
                  class: 'tagged',
                  ref: slotEl,
                }),
                [[dir]],
              )
          },
        }
        const { root, text } = await mountApp(
          `<OnlyChild><Child /></OnlyChild>`,
          { OnlyChild, Child },
        )
        expect(text()).toBe('v1')
        expect(slotEl.value).toEqual({ version: 1 })
        expect(root.querySelector('i')!.className).toBe('tagged')
        expect(log).toEqual(['m:v1'])

        edit(2)
        await nextTick()
        expect(text()).toBe('v2')
        expect(slotEl.value).toEqual({ version: 2 })
        expect(root.querySelector('i')!.className).toBe('tagged')
        expect(log).toEqual(['m:v1', 'u:v1', 'm:v2'])
      },
    )

    test.each([true, false])(
      'reloads non-component dynamic vnode tree passed through an intermediate vdom wrapper (vapor child: %s)',
      async vapor => {
        const { Child, edit } = makeChild(vapor)
        const View = {
          render(this: any) {
            return renderSlot(this.$slots, 'default', {
              page: h('div', [
                h('input'),
                h('section', [h(Child, { key: 'child' })]),
              ]),
            })
          },
        }
        const { root, text } = await mountApp(
          `<View v-slot="{ page }"><Wrap><Kid /><component :is="page" /></Wrap></View>`,
          { View },
        )
        expect(text()).toBe('1,v1')
        root.querySelector('input')!.value = 'draft'

        for (const version of [2, 3]) {
          edit(version)
          await nextTick()
          expect(text()).toBe(`1,v${version}`)
          expect(root.querySelector('input')!.value).toBe('draft')
        }
      },
    )

    test.each([true, false])(
      'keeps sibling vapor slot when reloading child in vdom fallback of another slot (vapor child: %s)',
      async vapor => {
        const { Child, edit } = makeChild(vapor)
        const FallbackLayout = {
          render(this: any) {
            return h('div', [
              renderSlot(this.$slots, 'header'),
              renderSlot(this.$slots, 'default', {}, () => [h(Child)]),
            ])
          },
        }
        const { text } = await mountApp(
          `<FallbackLayout>
            <template #header><Kid /></template>
            <template #default><span v-if="false">empty</span></template>
          </FallbackLayout>`,
          { FallbackLayout },
        )
        expect(text()).toBe('1,v1')

        edit(2)
        await nextTick()
        expect(text()).toBe('1,v2')
      },
    )

    test.each([true, false])(
      'swaps in place under vdom TransitionGroup without triggering leave/enter (vapor child: %s)',
      async vapor => {
        const { Child, edit } = makeChild(vapor)
        const onEnter = vi.fn((_el: Element, done: () => void) => done())
        const onLeave = vi.fn()
        const Group = {
          render(this: any) {
            return h(
              TransitionGroup,
              { tag: 'div', css: false, onEnter, onLeave },
              { default: () => renderSlot(this.$slots, 'default') },
            )
          },
        }
        const { root, text } = await mountApp(
          `<Group><Child key="a" /><Kid key="b" /></Group>`,
          { Group, Child },
        )
        expect(text()).toBe('v1,1')
        expect(onEnter).toHaveBeenCalledTimes(0)
        expect(onLeave).toHaveBeenCalledTimes(0)

        edit(2)
        await nextTick()
        expect(onLeave).toHaveBeenCalledTimes(0)
        expect(onEnter).toHaveBeenCalledTimes(0)
        expect(text()).toBe('v2,0')
        expect(root.querySelectorAll('i').length).toBe(1)
      },
    )

    test.each([true, false])(
      'reloads async child inside Suspense vapor slot (vapor child: %s)',
      async vapor => {
        const id = `vdom-slot-async-child-${count++}`
        const def = (version: number): any => {
          const setup = async () => {
            await Promise.resolve()
            return {}
          }
          return vapor
            ? {
                __vapor: true,
                __hmrId: id,
                setup,
                render: compileToFunction(`<i>v${version}</i>`),
              }
            : { __hmrId: id, setup, render: () => h('i', `v${version}`) }
        }
        const AsyncChild = def(1)
        createRecord(id, AsyncChild)
        const { text } = await mountApp(
          `<Suspense><AsyncChild /><template #fallback><b>loading</b></template></Suspense><Kid />`,
          { AsyncChild },
        )
        await timeout()
        expect(text()).toBe('v1,1')

        reload(id, def(2))
        await timeout()
        expect(text()).toBe('v2,1')
      },
    )

    test.each([true, false])(
      'reloads async child inside Suspense vapor slot while still pending (vapor child: %s)',
      async vapor => {
        const id = `vdom-slot-pending-async-${count++}`
        let resolveFirst!: () => void
        const def = (version: number): any => {
          const setup = async () => {
            if (version === 1) {
              await new Promise<void>(r => (resolveFirst = r))
            } else {
              await Promise.resolve()
            }
            return {}
          }
          return vapor
            ? {
                __vapor: true,
                __hmrId: id,
                setup,
                render: compileToFunction(`<i>v${version}</i>`),
              }
            : { __hmrId: id, setup, render: () => h('i', `v${version}`) }
        }
        const AsyncChild = def(1)
        createRecord(id, AsyncChild)
        const { text } = await mountApp(
          `<Suspense><AsyncChild /><template #fallback><b>loading</b></template></Suspense><Kid />`,
          { AsyncChild },
        )
        expect(text()).toBe('loading,1')

        reload(id, def(2))
        await nextTick()
        expect(text()).toBe('loading,1')

        resolveFirst()
        await timeout()
        expect(text()).toBe('v2,1')
      },
    )

    test.each([true, false])(
      'reloads child inside hydrated vapor slot of a vdom component (vapor child: %s)',
      async vapor => {
        const { Child, mounted, unmounted, edit } = makeChild(vapor)
        const root = document.createElement('div')
        root.innerHTML = `<div><aside><!--[--><p><i>v1</i></p><!--]--></aside><b>0</b></div>`
        document.body.appendChild(root)
        const app = createVaporSSRApp(
          defineVaporComponent({
            components: { Kid, Wrap, Child },
            render: compileToFunction(
              `<div><Wrap><p><Child /></p></Wrap><Kid /></div>`,
            ),
          }),
        )
        app.use(vaporInteropPlugin).mount(root)
        root.querySelectorAll('b').forEach(el => triggerEvent('click', el))
        await nextTick()
        const text = () =>
          [...root.querySelectorAll('i, b')].map(el => el.textContent).join()
        expect(text()).toBe('v1,1')

        edit(2)
        await nextTick()
        expect(text()).toBe('v2,1')
        expect(mounted).toHaveBeenCalledTimes(2)
        expect(unmounted).toHaveBeenCalledTimes(1)

        app.unmount()
        expect(unmounted).toHaveBeenCalledTimes(2)
        expect(root.innerHTML).toBe('')
      },
    )

    test.each([true, false])(
      'reloads a dynamic vnode in a forwarded vapor slot (vapor child: %s)',
      async vapor => {
        const { Child, edit } = makeChild(vapor)
        const Mid = defineVaporComponent({
          components: { Wrap },
          render: compileToFunction(`<Wrap><slot /></Wrap>`),
        })
        const Forward = {
          render(this: any) {
            return h(Mid as any, null, {
              default: () =>
                renderSlot(this.$slots, 'default', { page: h(Child) }),
            })
          },
        }
        const { app, text } = await mountApp(
          `<Forward v-slot="{ page }"><Kid /><component :is="page" /></Forward>`,
          { Forward },
        )
        expect(text()).toBe('1,v1')

        edit(2)
        await nextTick()
        expect(text()).toBe('1,v2')
        app.unmount()
      },
    )

    test.each([true, false])(
      'reloads a slot-provided vnode under v-once (vapor child: %s)',
      async vapor => {
        const { Child, edit } = makeChild(vapor)
        const View = {
          render(this: any) {
            return renderSlot(this.$slots, 'default', { page: h(Child) })
          },
        }
        const { app, text } = await mountApp(
          `<View v-slot="{ page }"><component :is="page" v-once /></View>`,
          { View },
        )
        expect(text()).toBe('v1')

        edit(2)
        await nextTick()
        expect(text()).toBe('v2')
        app.unmount()
      },
    )

    test.each([
      [true, true],
      [true, false],
      [false, true],
      [false, false],
    ])(
      'reloads a dynamic vnode without starting a vdom leave (vapor child: %s, element root: %s)',
      async (vapor, element) => {
        const { Child, edit } = makeChild(vapor)
        const show = ref(true)
        const onEnter = vi.fn()
        let finishLeave!: () => void
        const onLeave = vi.fn((_el: Element, done: () => void) => {
          finishLeave = done
        })
        const Fade = {
          render(this: any) {
            return h(
              Transition,
              { css: false, onEnter, onLeave },
              {
                default: () =>
                  show.value ? renderSlot(this.$slots, 'default') : null,
              },
            )
          },
        }
        const { app, text } = await mountApp(
          `<Fade><component :is="page" /></Fade>`,
          { Fade },
          () => ({ page: element ? h('div', [h(Child)]) : h(Child) }),
        )
        expect(text()).toBe('v1')

        edit(2)
        await nextTick()
        expect(text()).toBe('v2')
        expect(onLeave).not.toHaveBeenCalled()
        expect(onEnter).not.toHaveBeenCalled()

        show.value = false
        await nextTick()
        expect(onLeave).toHaveBeenCalledTimes(1)
        expect(text()).toBe('v2')
        finishLeave()
        expect(text()).toBe('')
        app.unmount()
      },
    )

    test.each([
      [true, true],
      [true, false],
      [false, true],
      [false, false],
    ])(
      'keeps v-show on a dynamic vnode hidden by the vdom slot consumer (vapor child: %s, element root: %s)',
      async (vapor, element) => {
        const { Child, edit } = makeChild(vapor)
        const Hidden = {
          render(this: any) {
            return withDirectives(this.$slots.default()[0], [[vShow, false]])
          },
        }
        const { app, root, text } = await mountApp(
          `<Hidden><component :is="page" /></Hidden>`,
          { Hidden },
          () => ({ page: element ? h('article', [h(Child)]) : h(Child) }),
        )
        const display = () =>
          (root.firstElementChild as HTMLElement).style.display
        expect(text()).toBe('v1')
        expect(display()).toBe('none')

        edit(2)
        await nextTick()
        expect(text()).toBe('v2')
        expect(display()).toBe('none')

        edit(3, !vapor)
        await nextTick()
        expect(text()).toBe('v3')
        expect(display()).toBe('none')

        reload(Child.__hmrId, {
          ...Child,
          __vapor: true,
          render: compileToFunction('<i>one</i><i>two</i>'),
        })
        await nextTick()
        expect(text()).toBe('one,two')
        expect(display()).toBe(element ? 'none' : '')
        app.unmount()
      },
    )

    test.each([true, false])(
      'skips transitions when the vdom slot supplies a fresh vnode during reload (vapor child: %s)',
      async vapor => {
        const { Child, edit } = makeChild(vapor)
        const onEnter = vi.fn()
        const onLeave = vi.fn()
        const Fade = {
          render(this: any) {
            return h(
              Transition,
              { css: false, onEnter, onLeave },
              {
                default: () =>
                  renderSlot(this.$slots, 'default', { page: h(Child) }),
              },
            )
          },
        }
        const { app, text } = await mountApp(
          `<Fade v-slot="{ page }"><component :is="page" /></Fade>`,
          { Fade },
        )
        expect(text()).toBe('v1')

        edit(2)
        await nextTick()
        expect(text()).toBe('v2')
        expect(onLeave).not.toHaveBeenCalled()
        expect(onEnter).not.toHaveBeenCalled()
        app.unmount()
      },
    )

    test.each([
      [true, true],
      [false, true],
      [true, false],
      [false, false],
    ])(
      'recovers from failed setup in a vdom slot (vapor child: %s, already mounted: %s)',
      async (vapor, mounted) => {
        let fail = false
        const { Child, edit } = makeChild(vapor, () => {
          if (fail) throw new Error('setup failed')
        })
        const show = ref(mounted)
        const render = vi.fn(function (this: any) {
          return show.value ? renderSlot(this.$slots, 'default') : null
        })
        const { app, root, text } = await mountApp(
          `<ToggleWrap><Child /></ToggleWrap><Kid />`,
          { ToggleWrap: { render }, Child },
        )
        expect(text()).toBe(mounted ? 'v1,1' : '1')

        fail = true
        edit(2)
        show.value = true
        await expect(nextTick()).rejects.toThrow('setup failed')
        expect('execution of setup function').toHaveBeenWarned()
        if (!mounted) expect('execution of component update').toHaveBeenWarned()
        expect('Active effect was not restored correctly').toHaveBeenWarned()
        expect(text()).toBe('1')

        fail = false
        for (const version of [3, 4]) {
          edit(version)
          await nextTick()
          expect(text()).toBe(`v${version},1`)
        }

        fail = true
        edit(5)
        await expect(nextTick()).rejects.toThrow('setup failed')
        expect('execution of scheduler flush').toHaveBeenWarned()
        expect(text()).toBe('1')
        show.value = false
        await nextTick()
        expect(text()).toBe('1')

        // A hidden slot must no longer subscribe to the failed child's edits.
        render.mockClear()
        fail = false
        edit(6)
        await nextTick()
        expect(render).not.toHaveBeenCalled()
        show.value = true
        await nextTick()
        expect(text()).toBe('v6,1')
        app.unmount()
        expect(root.innerHTML).toBe('')
      },
    )

    test('unregisters a failed v-for vapor child and does not leak dispose tracking into vdom parent', async () => {
      let fail = false
      const leaked = ref(0)
      const { Child, edit } = makeChild(true, () => {
        onScopeDispose(() => {
          void leaked.value
        })
        if (fail) throw new Error('setup failed')
      })
      const show = ref(true)
      const render = vi.fn(function (this: any) {
        return show.value ? renderSlot(this.$slots, 'default') : null
      })
      const { app, root, text } = await mountApp(
        `<ToggleWrap><Child v-for="i in 2" :key="i" /></ToggleWrap>`,
        { ToggleWrap: { render }, Child },
      )
      expect(text()).toBe('v1,v1')

      fail = true
      edit(2)
      await expect(nextTick()).rejects.toThrow('setup failed')
      expect('execution of setup function').toHaveBeenWarned()
      expect('execution of scheduler flush').toHaveBeenWarned()
      expect('Active effect was not restored correctly').toHaveBeenWarned()
      expect(text()).toBe('')

      // Fixing v3 should recover cleanly even under v-for!
      fail = false
      edit(3)
      await nextTick()
      expect(text()).toBe('v3,v3')

      fail = true
      edit(4)
      await expect(nextTick()).rejects.toThrow('setup failed')
      show.value = false
      await nextTick()

      // Hidden slot must not stay subscribed to the failed v-for child's edits.
      render.mockClear()
      fail = false
      edit(5)
      await nextTick()
      expect(render).not.toHaveBeenCalled()

      // Also verify direct failed child does not leak onScopeDispose tracking
      // into the vdom parent render effect when unmounted.
      show.value = true
      await nextTick()
      expect(text()).toBe('v5,v5')
      app.unmount()
      expect(root.innerHTML).toBe('')

      const {
        app: app2,
        root: root2,
        text: text2,
      } = await mountApp(`<ToggleWrap><Child /></ToggleWrap>`, {
        ToggleWrap: { render },
        Child,
      })
      expect(text2()).toBe('v5')

      fail = true
      edit(6)
      await expect(nextTick()).rejects.toThrow('setup failed')
      show.value = false
      await nextTick()

      render.mockClear()
      leaked.value++
      await nextTick()
      expect(render).not.toHaveBeenCalled()

      app2.unmount()
      expect(root2.innerHTML).toBe('')
    })

    test('disposes a failed slot child when a sibling mounts later', async () => {
      const showChild = ref(false)
      const showKid = ref(false)
      const dispose = vi.fn()
      const { Child, edit } = makeChild(true, () => {
        onScopeDispose(dispose)
        throw new Error('setup failed')
      })
      const { app, text } = await mountApp(
        `<Wrap><Child v-if="showChild" /><Kid v-if="showKid" /></Wrap>`,
        { Child },
        () => ({ showChild, showKid }),
      )

      edit(2)
      showChild.value = true
      await expect(nextTick()).rejects.toThrow('setup failed')
      expect('execution of setup function').toHaveBeenWarned()
      expect('execution of component update').toHaveBeenWarned()

      showKid.value = true
      await nextTick()
      expect(text()).toBe('0')
      app.unmount()
      expect(dispose).toHaveBeenCalledTimes(1)
    })
  })
})
