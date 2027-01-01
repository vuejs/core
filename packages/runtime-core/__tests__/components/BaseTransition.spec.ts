import {
  BaseTransition,
  type BaseTransitionProps,
  type ComponentOptions,
  KeepAlive,
  Suspense,
  Teleport,
  type TestElement,
  type VNodeProps,
  h,
  nextTick,
  nodeOps,
  onUnmounted,
  ref,
  render,
  serialize,
  serializeInner,
  shallowRef,
} from '@vue/runtime-test'
import * as runtime from '@vue/runtime-test'
import { compile } from '@vue/compiler-dom'

function mount(
  props: BaseTransitionProps<TestElement>,
  slot: () => any,
  withKeepAlive = false,
) {
  const root = nodeOps.createElement('div')
  const show = ref(true)
  const unmount = () => (show.value = false)
  const App = {
    render() {
      return show.value
        ? h(BaseTransition, props, () => {
            return withKeepAlive ? h(KeepAlive, null, slot()) : slot()
          })
        : null
    },
  }
  render(h(App), root)

  return { root, unmount }
}

function mockProps(
  extra: BaseTransitionProps<TestElement> = {},
  withKeepAlive = false,
) {
  const cbs: {
    doneEnter: Record<string, () => void>
    doneLeave: Record<string, () => void>
  } = {
    doneEnter: {},
    doneLeave: {},
  }
  const props: BaseTransitionProps<TestElement> = {
    onBeforeEnter: vi.fn(el => {
      if (!extra.persisted && !withKeepAlive) {
        expect(el.parentNode).toBeNull()
      }
    }),
    onEnter: vi.fn((el, done) => {
      cbs.doneEnter[serialize(el as TestElement)] = done
    }),
    onAfterEnter: vi.fn<(el: TestElement) => void>(),
    onEnterCancelled: vi.fn<(el: TestElement) => void>(),
    onBeforeLeave: vi.fn<(el: TestElement) => void>(),
    onLeave: vi.fn((el, done) => {
      cbs.doneLeave[serialize(el as TestElement)] = done
    }),
    onAfterLeave: vi.fn<(el: TestElement) => void>(),
    onLeaveCancelled: vi.fn<(el: TestElement) => void>(),
    onBeforeAppear: vi.fn<(el: TestElement) => void>(),
    onAppear: vi.fn((el, done) => {
      cbs.doneEnter[serialize(el as TestElement)] = done
    }),
    onAfterAppear: vi.fn<(el: TestElement) => void>(),
    onAppearCancelled: vi.fn<(el: TestElement) => void>(),
    ...extra,
  }
  return {
    props,
    cbs,
  }
}

function assertCalls(
  props: BaseTransitionProps<TestElement>,
  calls: Record<string, number>,
) {
  Object.keys(calls).forEach(key => {
    expect(props[key as keyof BaseTransitionProps]).toHaveBeenCalledTimes(
      calls[key],
    )
  })
}

function assertCalledWithEl(fn: any, expected: string, callIndex = 0) {
  expect(serialize(fn.mock.calls[callIndex][0])).toBe(expected)
}

interface ToggleOptions {
  trueBranch: () => any
  falseBranch: () => any
  trueSerialized: string
  falseSerialized: string
}

type TestFn = (o: ToggleOptions, withKeepAlive?: boolean) => void

function runTestWithElements(tester: TestFn) {
  return tester({
    trueBranch: () => h('div'),
    falseBranch: () => h('span'),
    trueSerialized: `<div></div>`,
    falseSerialized: `<span></span>`,
  })
}

function runTestWithComponents(tester: TestFn) {
  const CompA = ({ msg }: { msg: string }) => h('div', msg)
  // test HOC
  const CompB = ({ msg }: { msg: string }) => h(CompC, { msg })
  const CompC = ({ msg }: { msg: string }) => h('span', msg)
  return tester({
    trueBranch: () => h(CompA, { msg: 'foo' }),
    falseBranch: () => h(CompB, { msg: 'bar' }),
    trueSerialized: `<div>foo</div>`,
    falseSerialized: `<span>bar</span>`,
  })
}

function runTestWithKeepAlive(tester: TestFn) {
  const trueComp = {
    setup() {
      const count = ref(0)
      return () => h('div', count.value)
    },
  }
  const falseComp = {
    setup() {
      const count = ref(0)
      return () => h('span', count.value)
    },
  }
  return tester(
    {
      trueBranch: () => h(trueComp),
      falseBranch: () => h(falseComp),
      trueSerialized: `<div>0</div>`,
      falseSerialized: `<span>0</span>`,
    },
    true /* withKeepAlive: true */,
  )
}

describe('BaseTransition', () => {
  test('appear: true w/ appear hooks', () => {
    const { props, cbs } = mockProps({
      appear: true,
    })
    mount(props, () => h('div'))
    expect(props.onBeforeAppear).toHaveBeenCalledTimes(1)
    expect(props.onAppear).toHaveBeenCalledTimes(1)
    expect(props.onAfterAppear).not.toHaveBeenCalled()

    // enter should not be called
    expect(props.onBeforeEnter).not.toHaveBeenCalled()
    expect(props.onEnter).not.toHaveBeenCalled()
    expect(props.onAfterEnter).not.toHaveBeenCalled()

    cbs.doneEnter[`<div></div>`]()
    expect(props.onAfterAppear).toHaveBeenCalledTimes(1)
    expect(props.onAfterEnter).not.toHaveBeenCalled()
  })

  test('appear: true w/ fallback to enter hooks', () => {
    const { props, cbs } = mockProps({
      appear: true,
      onBeforeAppear: undefined,
      onAppear: undefined,
      onAfterAppear: undefined,
      onAppearCancelled: undefined,
    })
    mount(props, () => h('div'))
    expect(props.onBeforeEnter).toHaveBeenCalledTimes(1)
    expect(props.onEnter).toHaveBeenCalledTimes(1)
    expect(props.onAfterEnter).not.toHaveBeenCalled()
    cbs.doneEnter[`<div></div>`]()
    expect(props.onAfterEnter).toHaveBeenCalledTimes(1)
  })

  describe('persisted: true', () => {
    // this is pretty much how v-show is implemented
    // (but using the directive API instead)
    function mockPersistedHooks() {
      const state = { show: true }
      const toggle = ref(true)
      const hooks: VNodeProps = {
        onVnodeBeforeMount(vnode) {
          vnode.transition!.beforeEnter(vnode.el!)
        },
        onVnodeMounted(vnode) {
          vnode.transition!.enter(vnode.el!)
        },
        onVnodeUpdated(vnode, oldVnode) {
          if (oldVnode.props!.id !== vnode.props!.id) {
            if (vnode.props!.id) {
              vnode.transition!.beforeEnter(vnode.el!)
              state.show = true
              vnode.transition!.enter(vnode.el!)
            } else {
              vnode.transition!.leave(vnode.el!, () => {
                state.show = false
              })
            }
          }
        },
      }
      return { state, toggle, hooks }
    }

    test('w/ appear: false', async () => {
      const { props, cbs } = mockProps({ persisted: true })
      const { toggle, state, hooks } = mockPersistedHooks()

      mount(props, () => h('div', { id: toggle.value, ...hooks }))
      // without appear: true, enter hooks should not be called on mount
      expect(props.onBeforeEnter).not.toHaveBeenCalled()
      expect(props.onEnter).not.toHaveBeenCalled()
      expect(props.onAfterEnter).not.toHaveBeenCalled()

      toggle.value = false
      await nextTick()
      expect(props.onBeforeLeave).toHaveBeenCalledTimes(1)
      expect(props.onLeave).toHaveBeenCalledTimes(1)
      expect(props.onAfterLeave).not.toHaveBeenCalled()
      expect(state.show).toBe(true) // should still be shown
      cbs.doneLeave[`<div id=false></div>`]()
      expect(state.show).toBe(false) // should be hidden now
      expect(props.onAfterLeave).toHaveBeenCalledTimes(1)

      toggle.value = true
      await nextTick()
      expect(props.onBeforeEnter).toHaveBeenCalledTimes(1)
      expect(props.onEnter).toHaveBeenCalledTimes(1)
      expect(props.onAfterEnter).not.toHaveBeenCalled()
      expect(state.show).toBe(true) // should be shown now
      cbs.doneEnter[`<div id=true></div>`]()
      expect(props.onAfterEnter).toHaveBeenCalledTimes(1)
    })

    test('w/ appear: true', () => {
      const { props, cbs } = mockProps({ persisted: true, appear: true })
      const { hooks } = mockPersistedHooks()
      mount(props, () => h('div', hooks))

      expect(props.onBeforeAppear).toHaveBeenCalledTimes(1)
      expect(props.onAppear).toHaveBeenCalledTimes(1)
      expect(props.onAfterAppear).not.toHaveBeenCalled()
      cbs.doneEnter[`<div></div>`]()
      expect(props.onAfterAppear).toHaveBeenCalledTimes(1)
    })

    // #14031
    test('w/ KeepAlive activate/deactivate should not call enter/leave hooks', async () => {
      const { props } = mockProps({ persisted: true })
      const { hooks } = mockPersistedHooks()
      const which = ref<'A' | 'B'>('A')
      const CompA = {
        name: 'CompA',
        render: () => h('div', { id: 'A', ...hooks }),
      }
      const CompB = {
        name: 'CompB',
        render: () => h('span', { id: 'B' }),
      }
      const root = nodeOps.createElement('div')
      const App = {
        render() {
          return h(BaseTransition, props, () =>
            h(KeepAlive, null, which.value === 'A' ? h(CompA) : h(CompB)),
          )
        },
      }
      render(h(App), root)

      // initial mount: persisted, so no auto enter hooks
      expect(props.onBeforeEnter).not.toHaveBeenCalled()
      expect(props.onEnter).not.toHaveBeenCalled()
      expect(props.onAfterEnter).not.toHaveBeenCalled()

      // switch to B → A is deactivated (moved to storage). Since the
      // transition on A's <div> is persisted, no leave hooks should fire.
      which.value = 'B'
      await nextTick()
      expect(props.onBeforeLeave).not.toHaveBeenCalled()
      expect(props.onLeave).not.toHaveBeenCalled()
      expect(props.onAfterLeave).not.toHaveBeenCalled()

      // switch back to A → A is activated (moved back from storage). The
      // persisted transition still shouldn't auto-fire enter hooks.
      which.value = 'A'
      await nextTick()
      expect(props.onBeforeEnter).not.toHaveBeenCalled()
      expect(props.onEnter).not.toHaveBeenCalled()
      expect(props.onAfterEnter).not.toHaveBeenCalled()
    })

    test('w/ KeepAlive and mode: "out-in" should not wait for hooks', async () => {
      const { props } = mockProps({ persisted: true, mode: 'out-in' })
      const CompA = { render: () => h('div', 'a') }
      const CompB = { render: () => h('span', 'b') }
      const view = shallowRef<ComponentOptions>(CompA)
      const { root } = mount(props, () => h(view.value), true)
      expect(serializeInner(root)).toBe('<div>a</div>')

      view.value = CompB
      await nextTick()
      expect(serializeInner(root)).toBe('<span>b</span>')

      view.value = CompA
      await nextTick()
      expect(serializeInner(root)).toBe('<div>a</div>')
      expect(props.onLeave).not.toHaveBeenCalled()
    })
  })

  describe('toggle on-off', () => {
    async function testToggleOnOff(
      {
        trueBranch,
        trueSerialized,
        falseBranch,
        falseSerialized,
      }: ToggleOptions,
      mode?: BaseTransitionProps['mode'],
    ) {
      const toggle = ref(true)
      const { props, cbs } = mockProps({ mode })
      const { root } = mount(props, () =>
        toggle.value ? trueBranch() : falseBranch(),
      )

      // without appear: true, enter hooks should not be called on mount
      expect(props.onBeforeEnter).not.toHaveBeenCalled()
      expect(props.onEnter).not.toHaveBeenCalled()
      expect(props.onAfterEnter).not.toHaveBeenCalled()

      toggle.value = false
      await nextTick()
      // comment placeholder enters immediately
      expect(serializeInner(root)).toBe(`${trueSerialized}${falseSerialized}`)
      expect(props.onBeforeLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onBeforeLeave, trueSerialized)
      expect(props.onLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onLeave, trueSerialized)
      expect(props.onAfterLeave).not.toHaveBeenCalled()
      cbs.doneLeave[trueSerialized]()
      expect(serializeInner(root)).toBe(falseSerialized)
      expect(props.onAfterLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onAfterLeave, trueSerialized)

      toggle.value = true
      await nextTick()
      expect(serializeInner(root)).toBe(trueSerialized)
      // before enter spy asserts node has no parent when it's called
      expect(props.onBeforeEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onBeforeEnter, trueSerialized)
      expect(props.onEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onEnter, trueSerialized)
      expect(props.onAfterEnter).not.toHaveBeenCalled()
      cbs.doneEnter[trueSerialized]()
      expect(props.onAfterEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onAfterEnter, trueSerialized)

      assertCalls(props, {
        onBeforeEnter: 1,
        onEnter: 1,
        onAfterEnter: 1,
        onEnterCancelled: 0,
        onBeforeLeave: 1,
        onLeave: 1,
        onAfterLeave: 1,
        onLeaveCancelled: 0,
      })
    }

    test('w/ element', async () => {
      await testToggleOnOff({
        trueBranch: () => h('div'),
        trueSerialized: `<div></div>`,
        falseBranch: () => null,
        falseSerialized: `<!---->`,
      })
    })

    test('w/ component', async () => {
      const Comp = ({ msg }: { msg: string }) => h('div', msg)
      await testToggleOnOff({
        trueBranch: () => h(Comp, { msg: 'hello' }),
        trueSerialized: `<div>hello</div>`,
        falseBranch: () => null,
        falseSerialized: `<!---->`,
      })
    })

    test('w/ mode: "in-out', async () => {
      await testToggleOnOff(
        {
          trueBranch: () => h('div'),
          trueSerialized: `<div></div>`,
          falseBranch: () => null,
          falseSerialized: `<!---->`,
        },
        'in-out',
      )
    })
  })

  describe('toggle on-off before finish', () => {
    async function testToggleOnOffBeforeFinish({
      trueBranch,
      trueSerialized,
      falseBranch = () => null,
      falseSerialized = `<!---->`,
    }: ToggleOptions) {
      const toggle = ref(false)
      const { props, cbs } = mockProps()
      const { root } = mount(props, () =>
        toggle.value ? trueBranch() : falseBranch(),
      )

      // start enter
      toggle.value = true
      await nextTick()
      expect(serializeInner(root)).toBe(trueSerialized)
      expect(props.onBeforeEnter).toHaveBeenCalledTimes(1)
      expect(props.onEnter).toHaveBeenCalledTimes(1)

      // leave before enter finishes
      toggle.value = false
      await nextTick()
      expect(serializeInner(root)).toBe(`${trueSerialized}${falseSerialized}`)
      expect(props.onEnterCancelled).toHaveBeenCalled()
      expect(props.onBeforeLeave).toHaveBeenCalledTimes(1)
      expect(props.onLeave).toHaveBeenCalledTimes(1)
      expect(props.onAfterLeave).not.toHaveBeenCalled()
      // calling doneEnter now should have no effect
      cbs.doneEnter[trueSerialized]()
      expect(props.onAfterEnter).not.toHaveBeenCalled()

      // enter again before leave finishes
      toggle.value = true
      await nextTick()
      expect(props.onBeforeEnter).toHaveBeenCalledTimes(2)
      expect(props.onEnter).toHaveBeenCalledTimes(2)
      // 1. should remove the previous leaving <div> so there is only one <div>
      // 2. should remove the comment placeholder for the off branch
      expect(serializeInner(root)).toBe(trueSerialized)
      // note onLeaveCancelled is NOT called because it was a forced early
      // removal instead of a cancel. Instead, onAfterLeave should be called.
      expect(props.onAfterLeave).toHaveBeenCalledTimes(1)
      // calling doneLeave again should have no effect now
      cbs.doneLeave[trueSerialized]()
      expect(props.onAfterLeave).toHaveBeenCalledTimes(1)
      cbs.doneEnter[trueSerialized]()
      expect(props.onAfterEnter).toHaveBeenCalledTimes(1)

      assertCalls(props, {
        onBeforeEnter: 2,
        onEnter: 2,
        onAfterEnter: 1,
        onEnterCancelled: 1,
        onBeforeLeave: 1,
        onLeave: 1,
        onAfterLeave: 1,
        onLeaveCancelled: 0,
      })
    }

    test('w/ element', async () => {
      await testToggleOnOffBeforeFinish({
        trueBranch: () => h('div'),
        trueSerialized: `<div></div>`,
        falseBranch: () => null,
        falseSerialized: `<!---->`,
      })
    })

    test('w/ component', async () => {
      const Comp = ({ msg }: { msg: string }) => h('div', msg)
      await testToggleOnOffBeforeFinish({
        trueBranch: () => h(Comp, { msg: 'hello' }),
        trueSerialized: `<div>hello</div>`,
        falseBranch: () => null,
        falseSerialized: `<!---->`,
      })
    })
  })

  describe('toggle between branches', () => {
    async function testToggleBranches(
      {
        trueBranch,
        falseBranch,
        trueSerialized,
        falseSerialized,
      }: ToggleOptions,
      withKeepAlive = false,
    ) {
      const toggle = ref(true)
      const { props, cbs } = mockProps({}, withKeepAlive)
      const { root } = mount(
        props,
        () => (toggle.value ? trueBranch() : falseBranch()),
        withKeepAlive,
      )

      // without appear: true, enter hooks should not be called on mount
      expect(props.onBeforeEnter).not.toHaveBeenCalled()
      expect(props.onEnter).not.toHaveBeenCalled()
      expect(props.onAfterEnter).not.toHaveBeenCalled()

      // start toggle
      toggle.value = false
      await nextTick()
      expect(serializeInner(root)).toBe(`${trueSerialized}${falseSerialized}`)
      // leave should be triggered
      expect(props.onBeforeLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onBeforeLeave, trueSerialized)
      expect(props.onLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onLeave, trueSerialized)
      expect(props.onAfterLeave).not.toHaveBeenCalled()
      // enter should also be triggered
      expect(props.onBeforeEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onBeforeEnter, falseSerialized)
      expect(props.onEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onEnter, falseSerialized)
      expect(props.onAfterEnter).not.toHaveBeenCalled()

      // finish enter
      cbs.doneEnter[falseSerialized]()
      expect(serializeInner(root)).toBe(`${trueSerialized}${falseSerialized}`)
      expect(props.onAfterEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onAfterEnter, falseSerialized)
      expect(props.onAfterLeave).not.toHaveBeenCalled()
      // finish leave
      cbs.doneLeave[trueSerialized]()
      expect(serializeInner(root)).toBe(`${falseSerialized}`)
      expect(props.onAfterLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onAfterLeave, trueSerialized)

      // toggle again
      toggle.value = true
      await nextTick()
      expect(serializeInner(root)).toBe(`${falseSerialized}${trueSerialized}`)
      // leave should be triggered
      expect(props.onBeforeLeave).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onBeforeLeave, falseSerialized, 1)
      expect(props.onLeave).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onLeave, falseSerialized, 1)
      expect(props.onAfterLeave).toHaveBeenCalledTimes(1)
      // enter should also be triggered
      expect(props.onBeforeEnter).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onBeforeEnter, trueSerialized, 1)
      expect(props.onEnter).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onEnter, trueSerialized, 1)
      expect(props.onAfterEnter).toHaveBeenCalledTimes(1)

      // finish leave first
      cbs.doneLeave[falseSerialized]()
      expect(serializeInner(root)).toBe(`${trueSerialized}`)
      expect(props.onAfterLeave).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onAfterLeave, falseSerialized, 1)
      expect(props.onAfterEnter).toHaveBeenCalledTimes(1)
      // finish enter
      cbs.doneEnter[trueSerialized]()
      expect(serializeInner(root)).toBe(`${trueSerialized}`)
      expect(props.onAfterEnter).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onAfterEnter, trueSerialized, 1)

      assertCalls(props, {
        onBeforeEnter: 2,
        onEnter: 2,
        onAfterEnter: 2,
        onBeforeLeave: 2,
        onLeave: 2,
        onAfterLeave: 2,
        onEnterCancelled: 0,
        onLeaveCancelled: 0,
      })
    }

    test('w/ elements', async () => {
      await runTestWithElements(testToggleBranches)
    })

    test('w/ components', async () => {
      await runTestWithComponents(testToggleBranches)
    })

    test('w/ KeepAlive', async () => {
      await runTestWithKeepAlive(testToggleBranches)
    })
  })

  describe('toggle between branches before finish', () => {
    async function testToggleBranchesBeforeFinish(
      {
        trueBranch,
        falseBranch,
        trueSerialized,
        falseSerialized,
      }: ToggleOptions,
      withKeepAlive = false,
    ) {
      const toggle = ref(true)
      const { props, cbs } = mockProps({}, withKeepAlive)
      const { root } = mount(
        props,
        () => (toggle.value ? trueBranch() : falseBranch()),
        withKeepAlive,
      )

      // start toggle
      toggle.value = false
      await nextTick()
      expect(serializeInner(root)).toBe(`${trueSerialized}${falseSerialized}`)
      // leave should be triggered
      expect(props.onBeforeLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onBeforeLeave, trueSerialized)
      expect(props.onLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onLeave, trueSerialized)
      expect(props.onAfterLeave).not.toHaveBeenCalled()
      // enter should also be triggered
      expect(props.onBeforeEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onBeforeEnter, falseSerialized)
      expect(props.onEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onEnter, falseSerialized)
      expect(props.onAfterEnter).not.toHaveBeenCalled()

      // toggle again before transition finishes
      toggle.value = true
      await nextTick()
      // the previous leaving true branch should have been force-removed
      expect(serializeInner(root)).toBe(`${falseSerialized}${trueSerialized}`)
      if (!withKeepAlive) {
        expect(props.onAfterLeave).toHaveBeenCalledTimes(1)
        assertCalledWithEl(props.onAfterLeave, trueSerialized)
      } else {
        expect(props.onLeaveCancelled).toHaveBeenCalledTimes(1)
        assertCalledWithEl(props.onLeaveCancelled, trueSerialized)
      }
      // false branch enter is cancelled
      expect(props.onEnterCancelled).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onEnterCancelled, falseSerialized)
      // calling false branch done should have no effect now
      cbs.doneEnter[falseSerialized]()
      expect(props.onAfterEnter).not.toHaveBeenCalled()
      // false branch leave triggered
      expect(props.onBeforeLeave).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onBeforeLeave, falseSerialized, 1)
      expect(props.onLeave).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onLeave, falseSerialized, 1)
      // true branch enter triggered
      expect(props.onBeforeEnter).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onBeforeEnter, trueSerialized, 1)
      expect(props.onEnter).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onEnter, trueSerialized, 1)
      expect(props.onAfterEnter).not.toHaveBeenCalled()

      // toggle again
      toggle.value = false
      await nextTick()
      // the previous leaving false branch should have been force-removed
      expect(serializeInner(root)).toBe(`${trueSerialized}${falseSerialized}`)
      if (!withKeepAlive) {
        expect(props.onAfterLeave).toHaveBeenCalledTimes(2)
        assertCalledWithEl(props.onAfterLeave, falseSerialized, 1)
      } else {
        expect(props.onLeaveCancelled).toHaveBeenCalledTimes(2)
        assertCalledWithEl(props.onLeaveCancelled, falseSerialized, 1)
      }
      // true branch enter is cancelled
      expect(props.onEnterCancelled).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onEnterCancelled, trueSerialized, 1)
      // calling true branch enter done should have no effect
      cbs.doneEnter[trueSerialized]()
      expect(props.onAfterEnter).not.toHaveBeenCalled()
      // true branch leave triggered (again)
      expect(props.onBeforeLeave).toHaveBeenCalledTimes(3)
      assertCalledWithEl(props.onBeforeLeave, trueSerialized, 2)
      expect(props.onLeave).toHaveBeenCalledTimes(3)
      assertCalledWithEl(props.onLeave, trueSerialized, 2)
      // false branch enter triggered (again)
      expect(props.onBeforeEnter).toHaveBeenCalledTimes(3)
      assertCalledWithEl(props.onBeforeEnter, falseSerialized, 2)
      expect(props.onEnter).toHaveBeenCalledTimes(3)
      assertCalledWithEl(props.onEnter, falseSerialized, 2)
      expect(props.onAfterEnter).not.toHaveBeenCalled()

      cbs.doneEnter[falseSerialized]()
      expect(props.onAfterEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onAfterEnter, falseSerialized)

      cbs.doneLeave[trueSerialized]()
      if (!withKeepAlive) {
        expect(props.onAfterLeave).toHaveBeenCalledTimes(3)
        assertCalledWithEl(props.onAfterLeave, trueSerialized, 2)
      } else {
        expect(props.onAfterLeave).toHaveBeenCalledTimes(1)
        assertCalledWithEl(props.onAfterLeave, trueSerialized)
      }

      assertCalls(props, {
        onBeforeEnter: 3,
        onEnter: 3,
        onAfterEnter: 1,
        onEnterCancelled: 2,
        onBeforeLeave: 3,
        onLeave: 3,
        onAfterLeave: withKeepAlive ? 1 : 3,
        onLeaveCancelled: withKeepAlive ? 2 : 0,
      })
    }

    test('w/ elements', async () => {
      await runTestWithElements(testToggleBranchesBeforeFinish)
    })

    test('w/ components', async () => {
      await runTestWithComponents(testToggleBranchesBeforeFinish)
    })

    test('w/ KeepAlive', async () => {
      await runTestWithKeepAlive(testToggleBranchesBeforeFinish)
    })
  })

  describe('mode: "out-in"', () => {
    async function testOutIn(
      {
        trueBranch,
        falseBranch,
        trueSerialized,
        falseSerialized,
      }: ToggleOptions,
      withKeepAlive = false,
    ) {
      const toggle = ref(true)
      const { props, cbs } = mockProps({ mode: 'out-in' }, withKeepAlive)
      const { root } = mount(
        props,
        () => (toggle.value ? trueBranch() : falseBranch()),
        withKeepAlive,
      )

      // trigger toggle
      toggle.value = false
      await nextTick()
      // a placeholder is injected until the leave finishes
      expect(serializeInner(root)).toBe(`${trueSerialized}<!---->`)
      expect(props.onBeforeLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onBeforeLeave, trueSerialized)
      expect(props.onLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onLeave, trueSerialized)
      expect(props.onAfterLeave).not.toHaveBeenCalled()
      // enter should not have started
      expect(props.onBeforeEnter).not.toHaveBeenCalled()
      expect(props.onEnter).not.toHaveBeenCalled()
      expect(props.onAfterEnter).not.toHaveBeenCalled()

      cbs.doneLeave[trueSerialized]()
      expect(props.onAfterLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onAfterLeave, trueSerialized)
      // have to wait for a tick because this triggers an update
      await nextTick()
      expect(serializeInner(root)).toBe(falseSerialized)
      // enter should start
      expect(props.onBeforeEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onBeforeEnter, falseSerialized)
      expect(props.onEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onEnter, falseSerialized)
      expect(props.onAfterEnter).not.toHaveBeenCalled()
      // finish enter
      cbs.doneEnter[falseSerialized]()
      expect(props.onAfterEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onAfterEnter, falseSerialized)

      // toggle again
      toggle.value = true
      await nextTick()
      expect(serializeInner(root)).toBe(`${falseSerialized}<!---->`)
      expect(props.onBeforeLeave).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onBeforeLeave, falseSerialized, 1)
      expect(props.onLeave).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onLeave, falseSerialized, 1)
      expect(props.onAfterLeave).toHaveBeenCalledTimes(1)
      // enter should not have started
      expect(props.onBeforeEnter).toHaveBeenCalledTimes(1)
      expect(props.onEnter).toHaveBeenCalledTimes(1)
      expect(props.onAfterEnter).toHaveBeenCalledTimes(1)

      cbs.doneLeave[falseSerialized]()
      expect(props.onAfterLeave).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onAfterLeave, falseSerialized, 1)
      await nextTick()
      expect(serializeInner(root)).toBe(trueSerialized)
      // enter should start
      expect(props.onBeforeEnter).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onBeforeEnter, trueSerialized, 1)
      expect(props.onEnter).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onEnter, trueSerialized, 1)
      expect(props.onAfterEnter).toHaveBeenCalledTimes(1)
      // finish enter
      cbs.doneEnter[trueSerialized]()
      expect(props.onAfterEnter).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onAfterEnter, trueSerialized, 1)

      assertCalls(props, {
        onBeforeEnter: 2,
        onEnter: 2,
        onAfterEnter: 2,
        onEnterCancelled: 0,
        onBeforeLeave: 2,
        onLeave: 2,
        onAfterLeave: 2,
        onLeaveCancelled: 0,
      })
    }

    test('w/ elements', async () => {
      await runTestWithElements(testOutIn)
    })

    test('w/ components', async () => {
      await runTestWithComponents(testOutIn)
    })

    test('w/ KeepAlive', async () => {
      await runTestWithKeepAlive(testOutIn)
    })
  })

  // #6835
  describe('mode: "out-in" toggle again after unmounted', () => {
    async function testOutIn(
      {
        trueBranch,
        falseBranch,
        trueSerialized,
        falseSerialized,
      }: ToggleOptions,
      withKeepAlive = false,
    ) {
      const toggle = ref(true)
      const { props, cbs } = mockProps({ mode: 'out-in' }, withKeepAlive)
      const { root, unmount } = mount(
        props,
        () => (toggle.value ? trueBranch() : falseBranch()),
        withKeepAlive,
      )

      // trigger toggle
      toggle.value = false
      await nextTick()
      // a placeholder is injected until the leave finishes
      expect(serializeInner(root)).toBe(`${trueSerialized}<!---->`)
      expect(props.onBeforeLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onBeforeLeave, trueSerialized)
      expect(props.onLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onLeave, trueSerialized)
      expect(props.onAfterLeave).not.toHaveBeenCalled()
      // enter should not have started
      expect(props.onBeforeEnter).not.toHaveBeenCalled()
      expect(props.onEnter).not.toHaveBeenCalled()
      expect(props.onAfterEnter).not.toHaveBeenCalled()

      cbs.doneLeave[trueSerialized]()
      expect(props.onAfterLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onAfterLeave, trueSerialized)
      // have to wait for a tick because this triggers an update
      await nextTick()
      expect(serializeInner(root)).toBe(falseSerialized)
      // enter should start
      expect(props.onBeforeEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onBeforeEnter, falseSerialized)
      expect(props.onEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onEnter, falseSerialized)
      expect(props.onAfterEnter).not.toHaveBeenCalled()
      // finish enter
      cbs.doneEnter[falseSerialized]()
      expect(props.onAfterEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onAfterEnter, falseSerialized)

      unmount()
      // toggle again after unmounted should not throw error
      toggle.value = true
      await nextTick()
      expect(serializeInner(root)).toBe(`<!---->`)

      assertCalls(props, {
        onBeforeEnter: 1,
        onEnter: 1,
        onAfterEnter: 1,
        onEnterCancelled: 0,
        onBeforeLeave: 1,
        onLeave: 1,
        onAfterLeave: 1,
        onLeaveCancelled: 0,
      })
    }

    test('w/ elements', async () => {
      await runTestWithElements(testOutIn)
    })

    test('w/ components', async () => {
      await runTestWithComponents(testOutIn)
    })

    test('w/ KeepAlive', async () => {
      await runTestWithKeepAlive(testOutIn)
    })
  })

  describe('mode: "out-in" toggle before finish', () => {
    async function testOutInBeforeFinish(
      { trueBranch, falseBranch, trueSerialized }: ToggleOptions,
      withKeepAlive = false,
    ) {
      const toggle = ref(true)
      const { props, cbs } = mockProps({ mode: 'out-in' }, withKeepAlive)
      const { root } = mount(
        props,
        () => (toggle.value ? trueBranch() : falseBranch()),
        withKeepAlive,
      )

      // trigger toggle
      toggle.value = false
      await nextTick()
      // toggle again before finish
      toggle.value = true
      await nextTick()
      // expected behavior: the previous true branch is preserved,
      // and a placeholder is injected for the replacement.
      // the leaving node is replaced with the replace node (of the same branch)
      // when it finishes leaving
      expect(serializeInner(root)).toBe(`${trueSerialized}<!---->`)
      // enter hooks should never be called (for neither branch)
      expect(props.onBeforeEnter).not.toHaveBeenCalled()
      expect(props.onEnter).not.toHaveBeenCalled()
      expect(props.onAfterEnter).not.toHaveBeenCalled()

      // finish leave
      cbs.doneLeave[trueSerialized]()
      expect(props.onAfterLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onAfterLeave, trueSerialized)
      await nextTick()
      // leaving node and placeholder removed, enter node injected
      expect(serializeInner(root)).toBe(trueSerialized)
      // enter should start
      expect(props.onBeforeEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onBeforeEnter, trueSerialized)
      expect(props.onEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onEnter, trueSerialized)
      expect(props.onAfterEnter).not.toHaveBeenCalled()
      // finish enter
      cbs.doneEnter[trueSerialized]()
      expect(props.onAfterEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onAfterEnter, trueSerialized)

      assertCalls(props, {
        onBeforeEnter: 1,
        onEnter: 1,
        onAfterEnter: 1,
        onEnterCancelled: 0,
        onBeforeLeave: 1,
        onLeave: 1,
        onAfterLeave: 1,
        onLeaveCancelled: 0,
      })
    }

    test('w/ elements', async () => {
      await runTestWithElements(testOutInBeforeFinish)
    })

    test('w/ components', async () => {
      await runTestWithComponents(testOutInBeforeFinish)
    })

    test('w/ KeepAlive', async () => {
      await runTestWithKeepAlive(testOutInBeforeFinish)
    })
  })

  describe('mode: "out-in" double quick toggle', () => {
    async function testOutInDoubleToggle(
      {
        trueBranch,
        falseBranch,
        trueSerialized,
        falseSerialized,
      }: ToggleOptions,
      withKeepAlive = false,
    ) {
      const toggle = ref(true)
      const { props, cbs } = mockProps({ mode: 'out-in' }, withKeepAlive)
      const { root } = mount(
        props,
        () => (toggle.value ? trueBranch() : falseBranch()),
        withKeepAlive,
      )

      // double quick toggle
      toggle.value = false
      await nextTick()
      toggle.value = true
      await nextTick()
      toggle.value = false
      await nextTick()

      // expected behavior: the leaving true branch is preserved no matter
      // how many times the state is toggled as long as the leave isn't finished
      // yet. A placeholder is injected for the replacement.
      expect(serializeInner(root)).toBe(`${trueSerialized}<!---->`)
      // enter hooks should never be called (for neither branch)
      expect(props.onBeforeEnter).not.toHaveBeenCalled()
      expect(props.onEnter).not.toHaveBeenCalled()
      expect(props.onAfterEnter).not.toHaveBeenCalled()

      // finish leave
      cbs.doneLeave[trueSerialized]()
      expect(props.onAfterLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onAfterLeave, trueSerialized)
      await nextTick()
      // leaving node and placeholder removed, enter node injected
      expect(serializeInner(root)).toBe(falseSerialized)
      // enter should start
      expect(props.onBeforeEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onBeforeEnter, falseSerialized)
      expect(props.onEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onEnter, falseSerialized)
      expect(props.onAfterEnter).not.toHaveBeenCalled()
      // finish enter
      cbs.doneEnter[falseSerialized]()
      expect(props.onAfterEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onAfterEnter, falseSerialized)

      assertCalls(props, {
        onBeforeEnter: 1,
        onEnter: 1,
        onAfterEnter: 1,
        onEnterCancelled: 0,
        onBeforeLeave: 1,
        onLeave: 1,
        onAfterLeave: 1,
        onLeaveCancelled: 0,
      })
    }

    test('w/ elements', async () => {
      await runTestWithElements(testOutInDoubleToggle)
    })

    test('w/ components', async () => {
      await runTestWithComponents(testOutInDoubleToggle)
    })

    test('w/ KeepAlive', async () => {
      await runTestWithKeepAlive(testOutInDoubleToggle)
    })
  })

  describe('mode: "in-out"', () => {
    async function testInOut(
      {
        trueBranch,
        falseBranch,
        trueSerialized,
        falseSerialized,
      }: ToggleOptions,
      withKeepAlive = false,
    ) {
      const toggle = ref(true)
      const { props, cbs } = mockProps({ mode: 'in-out' }, withKeepAlive)
      const { root } = mount(
        props,
        () => (toggle.value ? trueBranch() : falseBranch()),
        withKeepAlive,
      )

      toggle.value = false
      await nextTick()
      expect(serializeInner(root)).toBe(`${trueSerialized}${falseSerialized}`)
      // enter should start
      expect(props.onBeforeEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onBeforeEnter, falseSerialized)
      expect(props.onEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onEnter, falseSerialized)
      expect(props.onAfterEnter).not.toHaveBeenCalled()
      // leave should not start
      expect(props.onBeforeLeave).not.toHaveBeenCalled()
      expect(props.onLeave).not.toHaveBeenCalled()
      expect(props.onAfterLeave).not.toHaveBeenCalled()

      // finish enter
      cbs.doneEnter[falseSerialized]()
      expect(props.onAfterEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onAfterEnter, falseSerialized)

      // leave should start now
      expect(props.onBeforeLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onBeforeLeave, trueSerialized)
      expect(props.onLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onLeave, trueSerialized)
      expect(props.onAfterLeave).not.toHaveBeenCalled()
      // finish leave
      cbs.doneLeave[trueSerialized]()
      expect(props.onAfterLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onAfterLeave, trueSerialized)

      // toggle again
      toggle.value = true
      await nextTick()
      expect(serializeInner(root)).toBe(`${falseSerialized}${trueSerialized}`)
      // enter should start
      expect(props.onBeforeEnter).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onBeforeEnter, trueSerialized, 1)
      expect(props.onEnter).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onEnter, trueSerialized, 1)
      expect(props.onAfterEnter).toHaveBeenCalledTimes(1)
      // leave should not start
      expect(props.onBeforeLeave).toHaveBeenCalledTimes(1)
      expect(props.onLeave).toHaveBeenCalledTimes(1)
      expect(props.onAfterLeave).toHaveBeenCalledTimes(1)

      // finish enter
      cbs.doneEnter[trueSerialized]()
      expect(props.onAfterEnter).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onAfterEnter, trueSerialized, 1)

      // leave should start now
      expect(props.onBeforeLeave).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onBeforeLeave, falseSerialized, 1)
      expect(props.onLeave).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onLeave, falseSerialized, 1)
      expect(props.onAfterLeave).toHaveBeenCalledTimes(1)
      // finish leave
      cbs.doneLeave[falseSerialized]()
      expect(props.onAfterLeave).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onAfterLeave, falseSerialized, 1)

      assertCalls(props, {
        onBeforeEnter: 2,
        onEnter: 2,
        onAfterEnter: 2,
        onEnterCancelled: 0,
        onBeforeLeave: 2,
        onLeave: 2,
        onAfterLeave: 2,
        onLeaveCancelled: 0,
      })
    }

    test('w/ elements', async () => {
      await runTestWithElements(testInOut)
    })

    test('w/ components', async () => {
      await runTestWithComponents(testInOut)
    })

    test('w/ KeepAlive', async () => {
      await runTestWithKeepAlive(testInOut)
    })
  })

  describe('mode: "in-out" toggle before finish', () => {
    async function testInOutBeforeFinish(
      {
        trueBranch,
        falseBranch,
        trueSerialized,
        falseSerialized,
      }: ToggleOptions,
      withKeepAlive = false,
    ) {
      const toggle = ref(true)
      const { props, cbs } = mockProps({ mode: 'in-out' }, withKeepAlive)
      const { root } = mount(
        props,
        () => (toggle.value ? trueBranch() : falseBranch()),
        withKeepAlive,
      )

      toggle.value = false
      await nextTick()
      expect(serializeInner(root)).toBe(`${trueSerialized}${falseSerialized}`)

      // toggle back before enter finishes
      toggle.value = true
      await nextTick()
      // should force remove stale true branch
      expect(serializeInner(root)).toBe(`${falseSerialized}${trueSerialized}`)
      expect(props.onBeforeEnter).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onBeforeEnter, falseSerialized)
      assertCalledWithEl(props.onBeforeEnter, trueSerialized, 1)
      expect(props.onEnter).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onEnter, falseSerialized)
      assertCalledWithEl(props.onEnter, trueSerialized, 1)
      expect(props.onAfterEnter).not.toHaveBeenCalled()
      expect(props.onEnterCancelled).not.toHaveBeenCalled()

      // calling the enter done for false branch does fire the afterEnter
      // hook, but should have no other effects since stale branch has already
      // left
      cbs.doneEnter[falseSerialized]()
      expect(props.onAfterEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onAfterEnter, falseSerialized)

      // leave should not start for either branch
      expect(props.onBeforeLeave).not.toHaveBeenCalled()
      expect(props.onLeave).not.toHaveBeenCalled()
      expect(props.onAfterLeave).not.toHaveBeenCalled()

      cbs.doneEnter[trueSerialized]()
      expect(props.onAfterEnter).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onAfterEnter, trueSerialized, 1)
      // should start leave for false branch
      expect(props.onBeforeLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onBeforeLeave, falseSerialized)
      expect(props.onLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onLeave, falseSerialized)
      expect(props.onAfterLeave).not.toHaveBeenCalled()
      // finish leave
      cbs.doneLeave[falseSerialized]()
      expect(serializeInner(root)).toBe(trueSerialized)
      expect(props.onAfterLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onAfterLeave, falseSerialized)

      assertCalls(props, {
        onBeforeEnter: 2,
        onEnter: 2,
        onAfterEnter: 2,
        onEnterCancelled: 0,
        onBeforeLeave: 1,
        onLeave: 1,
        onAfterLeave: 1,
        onLeaveCancelled: 0,
      })
    }

    test('w/ elements', async () => {
      await runTestWithElements(testInOutBeforeFinish)
    })

    test('w/ components', async () => {
      await runTestWithComponents(testInOutBeforeFinish)
    })

    test('w/ KeepAlive', async () => {
      await runTestWithKeepAlive(testInOutBeforeFinish)
    })
  })

  // #10719
  test('should not error on KeepAlive w/ function children', () => {
    expect(() => mount({}, () => () => h('div'), true)).not.toThrow()
  })

  // #12465
  test('mode: "out-in" w/ KeepAlive + fallthrough attrs (prod mode)', async () => {
    __DEV__ = false
    async function testOutIn({ trueBranch, falseBranch }: ToggleOptions) {
      const toggle = ref(true)
      const { props, cbs } = mockProps({ mode: 'out-in' }, true)
      const root = nodeOps.createElement('div')
      const App = {
        render() {
          return h(
            BaseTransition,
            {
              ...props,
              class: 'test',
            },
            () =>
              h(KeepAlive, null, toggle.value ? trueBranch() : falseBranch()),
          )
        },
      }
      render(h(App), root)

      expect(serializeInner(root)).toBe(`<div class="test">0</div>`)

      // trigger toggle
      toggle.value = false
      await nextTick()
      expect(props.onBeforeLeave).toHaveBeenCalledTimes(1)
      expect(serialize((props.onBeforeLeave as any).mock.calls[0][0])).toBe(
        `<div class="test">0</div>`,
      )
      expect(props.onLeave).toHaveBeenCalledTimes(1)
      expect(serialize((props.onLeave as any).mock.calls[0][0])).toBe(
        `<div class="test">0</div>`,
      )
      expect(props.onAfterLeave).not.toHaveBeenCalled()
      // enter should not have started
      expect(props.onBeforeEnter).not.toHaveBeenCalled()
      expect(props.onEnter).not.toHaveBeenCalled()
      expect(props.onAfterEnter).not.toHaveBeenCalled()
      cbs.doneLeave[`<div class="test">0</div>`]()
      expect(serializeInner(root)).toBe(`<span class="test">0</span>`)
    }
    await runTestWithKeepAlive(testOutIn)
    __DEV__ = true
  })

  test('should preserve transition for component with KeepAlive root', async () => {
    const root = nodeOps.createElement('div')
    const show = ref(false)
    const onBeforeEnter = vi.fn()
    const Child = { render: () => h('div', 'content') }
    const Comp = {
      render: () => h(KeepAlive, null, { default: () => h(Child) }),
    }
    const App = () =>
      h(BaseTransition, { onBeforeEnter }, () => (show.value ? h(Comp) : null))

    render(h(App), root)

    show.value = true
    await nextTick()
    expect(serializeInner(root)).toBe('<div>content</div>')
    expect(onBeforeEnter).toHaveBeenCalledTimes(1)
  })

  test('should not warn on component with Suspense root', async () => {
    const root = nodeOps.createElement('div')
    const show = ref(false)
    const onBeforeEnter = vi.fn()
    const onBeforeLeave = vi.fn()
    const Comp = () => h(Suspense, null, { default: () => h('div', 'content') })
    const App = () =>
      h(BaseTransition, { onBeforeEnter, onBeforeLeave }, () =>
        show.value ? h(Comp) : null,
      )

    render(h(App), root)

    show.value = true
    await nextTick()
    expect(serializeInner(root)).toBe('<div>content</div>')
    expect(onBeforeEnter).toHaveBeenCalledTimes(1)

    show.value = false
    await nextTick()
    expect(onBeforeLeave).toHaveBeenCalledTimes(1)
  })

  test('should warn on component with Suspense root without an element', () => {
    const root = nodeOps.createElement('div')
    const onBeforeEnter = vi.fn()
    const Comp = () => h(Suspense, null, { default: () => 'content' })

    render(
      h(BaseTransition, { appear: true, onBeforeEnter }, () => h(Comp)),
      root,
    )
    expect(serializeInner(root)).toBe('content')
    expect(onBeforeEnter).not.toHaveBeenCalled()
    expect(
      'Component inside <Transition> renders non-element root node',
    ).toHaveBeenWarned()
  })

  test('should not error on component with empty Teleport root', () => {
    const root = nodeOps.createElement('div')
    const target = nodeOps.createElement('div')
    const Comp = () => h(Teleport, { to: target }, [])

    expect(() =>
      render(
        h(BaseTransition, null, () => h(Comp)),
        root,
      ),
    ).not.toThrow()
    expect(serializeInner(root)).toBe(
      '<!--teleport start--><!--teleport end-->',
    )
    expect(serializeInner(target)).toBe('')
    expect(
      'Component inside <Transition> renders non-element root node',
    ).toHaveBeenWarned()
  })

  test('should update transition hooks for component with Teleport root', async () => {
    const root = nodeOps.createElement('div')
    const target = nodeOps.createElement('div')
    const show = ref(true)
    const firstBeforeLeave = vi.fn()
    const nextBeforeLeave = vi.fn()
    const beforeLeave = ref(firstBeforeLeave)
    const Comp = () => h(Teleport, { to: target }, h('div', 'content'))
    const App = () =>
      h(BaseTransition, { onBeforeLeave: beforeLeave.value }, () =>
        show.value ? h(Comp) : null,
      )

    render(h(App), root)

    beforeLeave.value = nextBeforeLeave
    show.value = false
    await nextTick()

    expect(firstBeforeLeave).not.toHaveBeenCalled()
    expect(nextBeforeLeave).toHaveBeenCalledTimes(1)
  })

  describe.each([true, false])('comment roots (__DEV__: %s)', dev => {
    const roots = [
      ['element', '<!--start--><div>A</div><!--end-->', 5],
      ['component', '<!--start--><Leaf /><!--end-->', 5],
      [
        'nested fragment',
        '<!--start--><div v-if="false">If</div><!--between--><div v-else>A</div><!--end-->',
        dev ? 8 : 5,
      ],
    ] as const

    test.each(
      roots.flatMap(([name, template, nodes]) =>
        (['out-in', 'in-out'] as const).flatMap(mode =>
          [false, true].map(withKeepAlive => ({
            name,
            template,
            nodes,
            mode,
            withKeepAlive,
          })),
        ),
      ),
    )('$name, $mode, KeepAlive: $withKeepAlive', async options => {
      __DEV__ = dev
      try {
        const { template, nodes, mode, withKeepAlive } = options
        const { code } = compile(template, {
          comments: true,
          hoistStatic: true,
        })
        const One = {
          components: { Leaf: { render: () => h('div', 'A') } },
          render: new Function('Vue', code)(runtime),
        }
        const Two = { render: () => h('span', 'B') }
        const toggle = ref(true)
        const { props, cbs } = mockProps({ mode }, withKeepAlive)
        const { root } = mount(
          props,
          () => h(toggle.value ? One : Two),
          withKeepAlive,
        )
        expect(root.children).toHaveLength(nodes)

        for (const active of [false, true]) {
          const leaving = active ? '<span>B</span>' : '<div>A</div>'
          const entering = active ? '<div>A</div>' : '<span>B</span>'
          const call = active ? 1 : 0
          toggle.value = active
          await nextTick()

          if (mode === 'out-in') {
            expect(props.onLeave).toHaveBeenCalledTimes(call + 1)
            assertCalledWithEl(props.onLeave, leaving, call)
            expect(props.onEnter).toHaveBeenCalledTimes(call)
            cbs.doneLeave[leaving]()
            await nextTick()
            expect(props.onEnter).toHaveBeenCalledTimes(call + 1)
            assertCalledWithEl(props.onEnter, entering, call)
            cbs.doneEnter[entering]()
          } else {
            expect(props.onEnter).toHaveBeenCalledTimes(call + 1)
            assertCalledWithEl(props.onEnter, entering, call)
            expect(props.onLeave).toHaveBeenCalledTimes(call)
            cbs.doneEnter[entering]()
            expect(props.onLeave).toHaveBeenCalledTimes(call + 1)
            assertCalledWithEl(props.onLeave, leaving, call)
            cbs.doneLeave[leaving]()
            await nextTick()
          }

          expect(props.onAfterLeave).toHaveBeenCalledTimes(call + 1)
          expect(props.onAfterEnter).toHaveBeenCalledTimes(call + 1)
          expect(root.children).toHaveLength(active ? nodes : 1)
          expect(serializeInner(root)).toBe(
            active
              ? `<!--start-->${dev && options.name === 'nested fragment' ? '<!--between-->' : ''}<div>A</div><!--end-->`
              : '<span>B</span>',
          )
        }
      } finally {
        __DEV__ = true
      }
    })
  })

  test.each([false, true])(
    'should update leave hooks through comment roots (KeepAlive: %s)',
    async withKeepAlive => {
      const root = nodeOps.createElement('div')
      const toggle = ref(true)
      const firstLeave = vi.fn((_el, done) => done())
      const nextLeave = vi.fn((_el, done) => done())
      const onLeave = ref(firstLeave)
      const { code } = compile('<!--start--><div>A</div><!--end-->')
      const One = { render: new Function('Vue', code)(runtime) }
      const Two = { render: () => h('span', 'B') }
      const slot = () => h(toggle.value ? One : Two)
      const App = () =>
        h(BaseTransition, { onLeave: onLeave.value }, () =>
          withKeepAlive ? h(KeepAlive, null, slot()) : slot(),
        )
      render(h(App), root)

      onLeave.value = nextLeave
      toggle.value = false
      await nextTick()

      expect(firstLeave).not.toHaveBeenCalled()
      expect(nextLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(nextLeave, '<div>A</div>')
      expect(root.children).toHaveLength(1)
      expect(serializeInner(root)).toBe('<span>B</span>')
      render(null, root)
    },
  )

  test.each([true, false])(
    'should skip out-in leave for empty comment roots (__DEV__: %s)',
    async dev => {
      __DEV__ = dev
      try {
        const { code } = compile(
          '<!--start--><div v-if="false">A</div><!--end-->',
          { comments: true },
        )
        const One = { render: new Function('Vue', code)(runtime) }
        const toggle = ref(true)
        const { props } = mockProps({ mode: 'out-in' })
        const { root } = mount(props, () =>
          toggle.value ? h(One) : h('span', 'B'),
        )

        toggle.value = false
        await nextTick()

        expect(props.onLeave).not.toHaveBeenCalled()
        expect(props.onEnter).toHaveBeenCalledTimes(1)
        expect(serializeInner(root)).toBe('<span>B</span>')
        expect(root.children).toHaveLength(1)
      } finally {
        __DEV__ = true
      }
    },
  )

  test('should not animate a fragment with multiple element roots', async () => {
    const { code } = compile(
      '<!--start--><template v-if="true"><div>A</div><span>B</span></template><!--end-->',
    )
    const One = { render: new Function('Vue', code)(runtime) }
    const toggle = ref(true)
    const { props } = mockProps()
    const { root } = mount(props, () => (toggle.value ? h(One) : h('p', 'C')))
    expect(
      'Component inside <Transition> renders non-element root node',
    ).toHaveBeenWarned()

    toggle.value = false
    await nextTick()

    expect(props.onLeave).not.toHaveBeenCalled()
    expect(serializeInner(root)).toBe('<p>C</p>')
    expect(root.children).toHaveLength(1)
  })

  test.each(['default', 'in-out'] as const)(
    'should finish pending leave when a comment root re-enters (mode: %s)',
    async mode => {
      const { code } = compile('<!--start--><div>A</div><!--end-->', {
        comments: true,
        hoistStatic: true,
      })
      const One = { render: new Function('Vue', code)(runtime) }
      const Two = { render: () => h('span', 'B') }
      const toggle = ref(true)
      const { props, cbs } = mockProps({ mode })
      const { root } = mount(props, () =>
        h(toggle.value ? One : Two, { key: toggle.value ? 'one' : 'two' }),
      )
      const leavingNodes = root.children.slice()

      toggle.value = false
      await nextTick()
      cbs.doneEnter['<span>B</span>']()
      expect(props.onLeave).toHaveBeenCalledTimes(1)
      expect(props.onAfterLeave).not.toHaveBeenCalled()
      const finishFirstLeave = cbs.doneLeave['<div>A</div>']

      toggle.value = true
      await nextTick()
      expect(props.onAfterLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onAfterLeave, '<div>A</div>')
      expect(props.onLeaveCancelled).not.toHaveBeenCalled()
      expect(leavingNodes.every(node => node.parentNode === null)).toBe(true)
      expect(serializeInner(root)).toBe(
        '<span>B</span><!--start--><div>A</div><!--end-->',
      )
      expect(root.children).toHaveLength(6)

      cbs.doneEnter['<div>A</div>']()
      expect(props.onLeave).toHaveBeenCalledTimes(2)
      cbs.doneLeave['<span>B</span>']()
      finishFirstLeave()
      expect(props.onAfterLeave).toHaveBeenCalledTimes(2)
      expect(serializeInner(root)).toBe('<!--start--><div>A</div><!--end-->')
      expect(root.children).toHaveLength(5)
    },
  )

  test.each([true, false])(
    'should enter when a component updates its own root (__DEV__: %s)',
    async dev => {
      __DEV__ = dev
      try {
        const showA = ref(true)
        const { code } = compile(
          '<div v-if="showA">A</div><span v-else>B</span>',
          { prefixIdentifiers: true },
        )
        const Comp = {
          setup: () => ({ showA }),
          render: new Function('Vue', code)(runtime),
        }
        const { props, cbs } = mockProps()
        const { root } = mount(props, () => h(Comp))

        showA.value = false
        await nextTick()

        expect(props.onLeave).toHaveBeenCalledTimes(1)
        expect(props.onBeforeEnter).toHaveBeenCalledTimes(1)
        expect(props.onEnter).toHaveBeenCalledTimes(1)
        assertCalledWithEl(props.onEnter, '<span>B</span>')
        expect(props.onAfterLeave).toHaveBeenCalledTimes(1)
        assertCalledWithEl(props.onAfterLeave, '<div>A</div>')
        expect(serializeInner(root)).toBe('<span>B</span>')

        cbs.doneLeave['<div>A</div>']()
        expect(props.onAfterLeave).toHaveBeenCalledTimes(1)
        expect(props.onLeaveCancelled).not.toHaveBeenCalled()
        cbs.doneEnter['<span>B</span>']()
        expect(props.onAfterEnter).toHaveBeenCalledTimes(1)
      } finally {
        __DEV__ = true
      }
    },
  )

  describe('mode: "out-in" unmounted while the current branch leaves', () => {
    async function testOutIn(
      { trueBranch, falseBranch, trueSerialized }: ToggleOptions,
      withKeepAlive = false,
    ) {
      const toggle = ref(true)
      const { props, cbs } = mockProps({ mode: 'out-in' }, withKeepAlive)
      const { root, unmount } = mount(
        props,
        () => (toggle.value ? trueBranch() : falseBranch()),
        withKeepAlive,
      )

      toggle.value = false
      await nextTick()
      expect(serializeInner(root)).toBe(`${trueSerialized}<!---->`)

      unmount()
      await nextTick()
      // the leaving branch stays until its leave ends, unless KeepAlive
      // unmounts it with its cache
      expect(serializeInner(root)).toBe(
        withKeepAlive ? `<!---->` : `${trueSerialized}<!---->`,
      )

      // the pending branch is not rendered into the unmounted Transition
      if (!withKeepAlive) cbs.doneLeave[trueSerialized]()
      await nextTick()
      expect(serializeInner(root)).toBe(`<!---->`)

      assertCalls(props, {
        onBeforeEnter: 0,
        onEnter: 0,
        onAfterEnter: 0,
        onEnterCancelled: 0,
        onBeforeLeave: 1,
        onLeave: 1,
        onAfterLeave: withKeepAlive ? 0 : 1,
        onLeaveCancelled: 0,
      })
    }

    test('w/ elements', async () => {
      await runTestWithElements(testOutIn)
    })

    test('w/ components', async () => {
      await runTestWithComponents(testOutIn)
    })

    test('w/ KeepAlive', async () => {
      await runTestWithKeepAlive(testOutIn)
    })
  })

  test.each([true, false])(
    'mode: "in-out" w/ KeepAlive should unmount after a finished switch (__DEV__: %s)',
    async dev => {
      __DEV__ = dev
      try {
        const unmountedA = vi.fn()
        const unmountedB = vi.fn()
        const CompA = {
          setup() {
            onUnmounted(unmountedA)
            return () => h('div', 'A')
          },
        }
        const CompB = {
          setup() {
            onUnmounted(unmountedB)
            return () => h('span', 'B')
          },
        }
        const toggle = ref(true)
        const { props, cbs } = mockProps({ mode: 'in-out' }, true)
        const { root, unmount } = mount(
          props,
          () => h(toggle.value ? CompA : CompB),
          true,
        )

        toggle.value = false
        await nextTick()
        cbs.doneEnter['<span>B</span>']()
        cbs.doneLeave['<div>A</div>']()
        expect(serializeInner(root)).toBe('<span>B</span>')

        unmount()
        await nextTick()
        expect(serializeInner(root)).toBe('<!---->')
        expect(unmountedA).toHaveBeenCalledTimes(1)
        expect(unmountedB).toHaveBeenCalledTimes(1)
        expect(props.onLeave).toHaveBeenCalledTimes(1)
      } finally {
        __DEV__ = true
      }
    },
  )

  test.each([true, false])(
    'mode: "in-out" w/ KeepAlive should prune a cached child (enter finished: %s)',
    async enterFinished => {
      const unmountedA = vi.fn()
      const unmountedB = vi.fn()
      const CompA = {
        name: 'CompA',
        render: () => h('div', 'A'),
        unmounted: unmountedA,
      }
      const CompB = {
        name: 'CompB',
        render: () => h('span', 'B'),
        unmounted: unmountedB,
      }
      const toggle = ref(true)
      const include = ref('CompA,CompB')
      const { props, cbs } = mockProps({ mode: 'in-out' }, true)
      const { root, unmount } = mount(props, () =>
        h(KeepAlive, { include: include.value }, [
          h(toggle.value ? CompA : CompB),
        ]),
      )

      toggle.value = false
      await nextTick()
      if (enterFinished) {
        cbs.doneEnter['<span>B</span>']()
        cbs.doneLeave['<div>A</div>']()
      }

      include.value = 'CompB'
      await nextTick()
      expect(unmountedA).toHaveBeenCalledTimes(1)
      expect(unmountedB).not.toHaveBeenCalled()
      if (!enterFinished) {
        expect(serializeInner(root)).toBe('<div>A</div><span>B</span>')
        expect(props.onLeave).not.toHaveBeenCalled()
        cbs.doneEnter['<span>B</span>']()
      }
      expect(props.onLeave).toHaveBeenCalledTimes(enterFinished ? 2 : 1)
      cbs.doneLeave['<div>A</div>']()
      expect(serializeInner(root)).toBe('<span>B</span>')

      unmount()
      await nextTick()
      expect(serializeInner(root)).toBe('<!---->')
      expect(unmountedA).toHaveBeenCalledTimes(1)
      expect(unmountedB).toHaveBeenCalledTimes(1)
    },
  )

  // #16359
  test('should enter when a component root re-enters during its leave', async () => {
    const open = ref(true)
    // only the component reads `open`, so BaseTransition does not re-render
    const Comp = { render: () => (open.value ? h('div') : null) }
    const { props, cbs } = mockProps()
    const { root } = mount(props, () => h(Comp))

    open.value = false
    await nextTick()
    expect(props.onLeave).toHaveBeenCalledTimes(1)

    open.value = true
    await nextTick()
    expect(serializeInner(root)).toBe('<div></div><div></div>')
    const newEl = root.children[1]
    expect(props.onBeforeEnter).toHaveBeenCalledWith(newEl)
    expect(props.onEnter).toHaveBeenCalledWith(newEl, expect.any(Function))
    cbs.doneEnter['<div></div>']()
    expect(props.onAfterEnter).toHaveBeenCalledWith(newEl)

    cbs.doneLeave['<div></div>']()
    expect(serializeInner(root)).toBe('<div></div>')
    assertCalls(props, {
      onBeforeEnter: 1,
      onEnter: 1,
      onAfterEnter: 1,
      onEnterCancelled: 0,
      onBeforeLeave: 1,
      onLeave: 1,
      onAfterLeave: 1,
      onLeaveCancelled: 0,
    })
  })

  // a child of the entering element that changes state in its setup, so that
  // BaseTransition renders again before the post-flush enter
  const runInSetup = (effect: () => void) => ({
    setup() {
      effect()
      return () => null
    },
  })

  // #12091
  test('should not enter an element that updates and leaves in the flush that mounts it', async () => {
    const show = ref(false)
    const text = ref('a')
    const Update = runInSetup(() => (text.value = 'b'))
    const Hide = runInSetup(() => (show.value = false))
    const { props, cbs } = mockProps()
    const { root } = mount(props, () =>
      show.value
        ? h('div', [text.value, h(text.value === 'a' ? Update : Hide)])
        : null,
    )

    show.value = true
    await nextTick()
    cbs.doneLeave['<div>b<!----></div>']()
    expect(serializeInner(root)).toBe('<!---->')
    assertCalls(props, {
      onBeforeEnter: 1,
      onEnter: 0,
      onAfterEnter: 0,
      onEnterCancelled: 0,
      onBeforeLeave: 1,
      onLeave: 1,
      onAfterLeave: 1,
      onLeaveCancelled: 0,
    })
  })

  describe('mode: "in-out" replace the entering element in the flush that mounts it', () => {
    async function testInOutReplaceOnMount(withUpdate: boolean) {
      const view = ref('a')
      const text = ref('b')
      const Update = runInSetup(() => (text.value = 'b2'))
      const ToC = runInSetup(() => (view.value = 'c'))
      const { props, cbs } = mockProps({ mode: 'in-out' })
      const { root } = mount(props, () =>
        view.value === 'a'
          ? h('div', { key: 'a' }, 'a')
          : view.value === 'b'
            ? h('div', { key: 'b' }, [
                text.value,
                h(withUpdate && text.value === 'b' ? Update : ToC),
              ])
            : h('div', { key: 'c' }, 'c'),
      )

      view.value = 'b'
      await nextTick()
      // b leaves without an enter, so a does not wait for it
      expect(props.onEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onEnter, '<div>c</div>')
      expect(props.onLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onLeave, '<div>a</div>')

      cbs.doneLeave['<div>a</div>']()
      cbs.doneEnter['<div>c</div>']()
      cbs.doneLeave[`<div>${withUpdate ? 'b2' : 'b'}<!----></div>`]()
      expect(serializeInner(root)).toBe('<div>c</div>')
      assertCalls(props, {
        onBeforeEnter: 2,
        onEnter: 1,
        onAfterEnter: 1,
        onEnterCancelled: 0,
        onBeforeLeave: 2,
        onLeave: 2,
        onAfterLeave: 2,
        onLeaveCancelled: 0,
      })
    }

    test('w/o update', async () => {
      await testInOutReplaceOnMount(false)
    })

    test('w/ update', async () => {
      await testInOutReplaceOnMount(true)
    })
  })

  // #11061
  test('in-out with fallthrough attrs on the component roots', async () => {
    const One = { render: () => h('div', 'one') }
    const Two = { render: () => h('div', 'two') }
    const view = shallowRef<ComponentOptions>(One)
    const enters: (() => void)[] = []
    const leaves: (() => void)[] = []
    const App = {
      render: () =>
        h(
          BaseTransition,
          {
            mode: 'in-out',
            onEnter: (_: any, done: () => void) => {
              enters.push(done)
            },
            onLeave: (_: any, done: () => void) => {
              leaves.push(done)
            },
          },
          // the attr is passed through to the root, which gets cloned
          () => h(view.value, { foo: '1' }),
        ),
    }
    const root = nodeOps.createElement('div')
    render(h(App), root)
    expect(serializeInner(root)).toBe('<div foo="1">one</div>')

    view.value = Two
    await nextTick()
    expect(serializeInner(root)).toBe(
      '<div foo="1">one</div><div foo="1">two</div>',
    )
    expect(leaves.length).toBe(0)

    enters[0]()
    await nextTick()
    expect(leaves.length).toBe(1)
    leaves[0]()
    await nextTick()
    expect(serializeInner(root)).toBe('<div foo="1">two</div>')
  })

  // #15727
  describe('mode: "out-in" leave done synchronously', () => {
    async function testOutIn(
      {
        trueBranch,
        falseBranch,
        trueSerialized,
        falseSerialized,
      }: ToggleOptions,
      withKeepAlive = false,
    ) {
      const toggle = ref(true)
      const { props, cbs } = mockProps(
        { mode: 'out-in', onLeave: vi.fn((_el, done) => done()) },
        withKeepAlive,
      )
      const { root } = mount(
        props,
        () => (toggle.value ? trueBranch() : falseBranch()),
        withKeepAlive,
      )
      expect(serializeInner(root)).toBe(trueSerialized)

      // the leave finishes inside the patch that starts it
      toggle.value = false
      await nextTick()
      expect(props.onAfterLeave).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onAfterLeave, trueSerialized)
      expect(serializeInner(root)).toBe(falseSerialized)
      expect(props.onEnter).toHaveBeenCalledTimes(1)
      assertCalledWithEl(props.onEnter, falseSerialized)
      cbs.doneEnter[falseSerialized]()
      expect(props.onAfterEnter).toHaveBeenCalledTimes(1)

      toggle.value = true
      await nextTick()
      expect(props.onAfterLeave).toHaveBeenCalledTimes(2)
      assertCalledWithEl(props.onAfterLeave, falseSerialized, 1)
      expect(serializeInner(root)).toBe(trueSerialized)
    }

    test('w/ elements', async () => {
      await runTestWithElements(testOutIn)
    })

    test('w/ components', async () => {
      await runTestWithComponents(testOutIn)
    })

    test('w/ KeepAlive', async () => {
      await runTestWithKeepAlive(testOutIn)
    })
  })
})
