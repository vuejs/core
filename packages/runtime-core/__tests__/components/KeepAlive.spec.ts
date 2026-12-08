import {
  type Component,
  type ComponentOptions,
  type ComponentPublicInstance,
  KeepAlive,
  type Ref,
  Suspense,
  Teleport,
  type TestElement,
  cloneVNode,
  createApp,
  createVNode,
  defineAsyncComponent,
  defineComponent,
  h,
  inject,
  markRaw,
  nextTick,
  nodeOps,
  onActivated,
  onDeactivated,
  onMounted,
  onUnmounted,
  provide,
  reactive,
  ref,
  render,
  serializeInner,
  shallowRef,
} from '@vue/runtime-test'
import type { KeepAliveProps } from '../../src/components/KeepAlive'

const timeout = (n: number = 0) => new Promise(r => setTimeout(r, n))

describe('KeepAlive', () => {
  let one: ComponentOptions
  let two: ComponentOptions
  let oneTest: ComponentOptions
  let views: Record<string, ComponentOptions>
  let root: TestElement

  beforeEach(() => {
    root = nodeOps.createElement('div')
    one = {
      name: 'one',
      data: () => ({ msg: 'one' }),
      render(this: any) {
        return h('div', this.msg)
      },
      created: vi.fn(),
      mounted: vi.fn(),
      activated: vi.fn(),
      deactivated: vi.fn(),
      unmounted: vi.fn(),
    }
    oneTest = {
      name: 'oneTest',
      data: () => ({ msg: 'oneTest' }),
      render(this: any) {
        return h('div', this.msg)
      },
      created: vi.fn(),
      mounted: vi.fn(),
      activated: vi.fn(),
      deactivated: vi.fn(),
      unmounted: vi.fn(),
    }
    two = {
      name: 'two',
      data: () => ({ msg: 'two' }),
      render(this: any) {
        return h('div', this.msg)
      },
      created: vi.fn(),
      mounted: vi.fn(),
      activated: vi.fn(),
      deactivated: vi.fn(),
      unmounted: vi.fn(),
    }
    views = {
      one,
      oneTest,
      two,
    }
  })

  function assertHookCalls(component: any, callCounts: number[]) {
    expect([
      component.created.mock.calls.length,
      component.mounted.mock.calls.length,
      component.activated.mock.calls.length,
      component.deactivated.mock.calls.length,
      component.unmounted.mock.calls.length,
    ]).toEqual(callCounts)
  }

  test('should preserve state', async () => {
    const viewRef = ref('one')
    const instanceRef = ref<any>(null)
    const App = {
      render() {
        return h(KeepAlive, null, {
          default: () => h(views[viewRef.value], { ref: instanceRef }),
        })
      },
    }
    render(h(App), root)
    expect(serializeInner(root)).toBe(`<div>one</div>`)
    instanceRef.value.msg = 'changed'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>changed</div>`)
    viewRef.value = 'two'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>two</div>`)
    viewRef.value = 'one'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>changed</div>`)
  })

  test('should call correct lifecycle hooks', async () => {
    const toggle = ref(true)
    const viewRef = ref('one')
    const App = {
      render() {
        return toggle.value ? h(KeepAlive, () => h(views[viewRef.value])) : null
      },
    }
    render(h(App), root)

    expect(serializeInner(root)).toBe(`<div>one</div>`)
    assertHookCalls(one, [1, 1, 1, 0, 0])
    assertHookCalls(two, [0, 0, 0, 0, 0])

    // toggle kept-alive component
    viewRef.value = 'two'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>two</div>`)
    assertHookCalls(one, [1, 1, 1, 1, 0])
    assertHookCalls(two, [1, 1, 1, 0, 0])

    viewRef.value = 'one'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>one</div>`)
    assertHookCalls(one, [1, 1, 2, 1, 0])
    assertHookCalls(two, [1, 1, 1, 1, 0])

    viewRef.value = 'two'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>two</div>`)
    assertHookCalls(one, [1, 1, 2, 2, 0])
    assertHookCalls(two, [1, 1, 2, 1, 0])

    // teardown keep-alive, should unmount all components including cached
    toggle.value = false
    await nextTick()
    expect(serializeInner(root)).toBe(`<!---->`)
    assertHookCalls(one, [1, 1, 2, 2, 1])
    assertHookCalls(two, [1, 1, 2, 2, 1])
  })

  test('should call correct lifecycle hooks when toggle the KeepAlive first', async () => {
    const toggle = ref(true)
    const viewRef = ref('one')
    const App = {
      render() {
        return toggle.value ? h(KeepAlive, () => h(views[viewRef.value])) : null
      },
    }
    render(h(App), root)

    expect(serializeInner(root)).toBe(`<div>one</div>`)
    assertHookCalls(one, [1, 1, 1, 0, 0])
    assertHookCalls(two, [0, 0, 0, 0, 0])

    // should unmount 'one' component when toggle the KeepAlive first
    toggle.value = false
    await nextTick()
    expect(serializeInner(root)).toBe(`<!---->`)
    assertHookCalls(one, [1, 1, 1, 1, 1])
    assertHookCalls(two, [0, 0, 0, 0, 0])

    toggle.value = true
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>one</div>`)
    assertHookCalls(one, [2, 2, 2, 1, 1])
    assertHookCalls(two, [0, 0, 0, 0, 0])

    // 1. the first time toggle kept-alive component
    viewRef.value = 'two'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>two</div>`)
    assertHookCalls(one, [2, 2, 2, 2, 1])
    assertHookCalls(two, [1, 1, 1, 0, 0])

    // 2. should unmount all components including cached
    toggle.value = false
    await nextTick()
    expect(serializeInner(root)).toBe(`<!---->`)
    assertHookCalls(one, [2, 2, 2, 2, 2])
    assertHookCalls(two, [1, 1, 1, 1, 1])
  })

  test('should call lifecycle hooks on nested components', async () => {
    one.render = () => h(two)

    const toggle = ref(true)
    const App = {
      render() {
        return h(KeepAlive, () => (toggle.value ? h(one) : null))
      },
    }
    render(h(App), root)

    expect(serializeInner(root)).toBe(`<div>two</div>`)
    assertHookCalls(one, [1, 1, 1, 0, 0])
    assertHookCalls(two, [1, 1, 1, 0, 0])

    toggle.value = false
    await nextTick()
    expect(serializeInner(root)).toBe(`<!---->`)
    assertHookCalls(one, [1, 1, 1, 1, 0])
    assertHookCalls(two, [1, 1, 1, 1, 0])

    toggle.value = true
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>two</div>`)
    assertHookCalls(one, [1, 1, 2, 1, 0])
    assertHookCalls(two, [1, 1, 2, 1, 0])

    toggle.value = false
    await nextTick()
    expect(serializeInner(root)).toBe(`<!---->`)
    assertHookCalls(one, [1, 1, 2, 2, 0])
    assertHookCalls(two, [1, 1, 2, 2, 0])
  })

  // #1742
  test('should call lifecycle hooks on nested components when root component no hooks', async () => {
    const two = {
      name: 'two',
      data: () => ({ msg: 'two' }),
      render(this: any) {
        return h('div', this.msg)
      },
      activated: vi.fn(),
    }
    const one = {
      name: 'one',
      data: () => ({ msg: 'one' }),
      render(this: any) {
        return h(two)
      },
    }

    const toggle = ref(true)
    const App = {
      render() {
        return h(KeepAlive, () => (toggle.value ? h(one) : null))
      },
    }
    render(h(App), root)

    expect(serializeInner(root)).toBe(`<div>two</div>`)
    expect(two.activated).toHaveBeenCalledTimes(1)
  })

  test('should call correct hooks for nested keep-alive', async () => {
    const toggle2 = ref(true)
    one.render = () => h(KeepAlive, () => (toggle2.value ? h(two) : null))

    const toggle1 = ref(true)
    const App = {
      render() {
        return h(KeepAlive, () => (toggle1.value ? h(one) : null))
      },
    }
    render(h(App), root)

    expect(serializeInner(root)).toBe(`<div>two</div>`)
    assertHookCalls(one, [1, 1, 1, 0, 0])
    assertHookCalls(two, [1, 1, 1, 0, 0])

    toggle1.value = false
    await nextTick()
    expect(serializeInner(root)).toBe(`<!---->`)
    assertHookCalls(one, [1, 1, 1, 1, 0])
    assertHookCalls(two, [1, 1, 1, 1, 0])

    toggle1.value = true
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>two</div>`)
    assertHookCalls(one, [1, 1, 2, 1, 0])
    assertHookCalls(two, [1, 1, 2, 1, 0])

    // toggle nested instance
    toggle2.value = false
    await nextTick()
    expect(serializeInner(root)).toBe(`<!---->`)
    assertHookCalls(one, [1, 1, 2, 1, 0])
    assertHookCalls(two, [1, 1, 2, 2, 0])

    toggle2.value = true
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>two</div>`)
    assertHookCalls(one, [1, 1, 2, 1, 0])
    assertHookCalls(two, [1, 1, 3, 2, 0])

    toggle1.value = false
    await nextTick()
    expect(serializeInner(root)).toBe(`<!---->`)
    assertHookCalls(one, [1, 1, 2, 2, 0])
    assertHookCalls(two, [1, 1, 3, 3, 0])

    // toggle nested instance when parent is deactivated
    toggle2.value = false
    await nextTick()
    expect(serializeInner(root)).toBe(`<!---->`)
    assertHookCalls(one, [1, 1, 2, 2, 0])
    assertHookCalls(two, [1, 1, 3, 3, 0]) // should not be affected

    toggle2.value = true
    await nextTick()
    expect(serializeInner(root)).toBe(`<!---->`)
    assertHookCalls(one, [1, 1, 2, 2, 0])
    assertHookCalls(two, [1, 1, 3, 3, 0]) // should not be affected

    toggle1.value = true
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>two</div>`)
    assertHookCalls(one, [1, 1, 3, 2, 0])
    assertHookCalls(two, [1, 1, 4, 3, 0])

    toggle1.value = false
    toggle2.value = false
    await nextTick()
    expect(serializeInner(root)).toBe(`<!---->`)
    assertHookCalls(one, [1, 1, 3, 3, 0])
    assertHookCalls(two, [1, 1, 4, 4, 0])

    toggle1.value = true
    await nextTick()
    expect(serializeInner(root)).toBe(`<!---->`)
    assertHookCalls(one, [1, 1, 4, 3, 0])
    assertHookCalls(two, [1, 1, 4, 4, 0]) // should remain inactive
  })

  async function assertNameMatch(props: KeepAliveProps) {
    const outerRef = ref(true)
    const viewRef = ref('one')
    const App = {
      render() {
        return outerRef.value
          ? h(KeepAlive, props, () => h(views[viewRef.value]))
          : null
      },
    }
    render(h(App), root)

    expect(serializeInner(root)).toBe(`<div>one</div>`)
    assertHookCalls(one, [1, 1, 1, 0, 0])
    assertHookCalls(two, [0, 0, 0, 0, 0])

    viewRef.value = 'two'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>two</div>`)
    assertHookCalls(one, [1, 1, 1, 1, 0])
    assertHookCalls(two, [1, 1, 0, 0, 0])

    viewRef.value = 'one'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>one</div>`)
    assertHookCalls(one, [1, 1, 2, 1, 0])
    assertHookCalls(two, [1, 1, 0, 0, 1])

    viewRef.value = 'two'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>two</div>`)
    assertHookCalls(one, [1, 1, 2, 2, 0])
    assertHookCalls(two, [2, 2, 0, 0, 1])

    // teardown
    outerRef.value = false
    await nextTick()
    expect(serializeInner(root)).toBe(`<!---->`)
    assertHookCalls(one, [1, 1, 2, 2, 1])
    assertHookCalls(two, [2, 2, 0, 0, 2])
  }

  async function assertNameMatchWithFlag(props: KeepAliveProps) {
    const outerRef = ref(true)
    const viewRef = ref('one')
    const App = {
      render() {
        return outerRef.value
          ? h(KeepAlive, props, () => h(views[viewRef.value]))
          : null
      },
    }
    render(h(App), root)

    expect(serializeInner(root)).toBe(`<div>one</div>`)
    assertHookCalls(one, [1, 1, 1, 0, 0])
    assertHookCalls(oneTest, [0, 0, 0, 0, 0])
    assertHookCalls(two, [0, 0, 0, 0, 0])

    viewRef.value = 'oneTest'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>oneTest</div>`)
    assertHookCalls(one, [1, 1, 1, 1, 0])
    assertHookCalls(oneTest, [1, 1, 1, 0, 0])
    assertHookCalls(two, [0, 0, 0, 0, 0])

    viewRef.value = 'two'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>two</div>`)
    assertHookCalls(one, [1, 1, 1, 1, 0])
    assertHookCalls(oneTest, [1, 1, 1, 1, 0])
    assertHookCalls(two, [1, 1, 0, 0, 0])

    viewRef.value = 'one'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>one</div>`)
    assertHookCalls(one, [1, 1, 2, 1, 0])
    assertHookCalls(oneTest, [1, 1, 1, 1, 0])
    assertHookCalls(two, [1, 1, 0, 0, 1])

    viewRef.value = 'oneTest'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>oneTest</div>`)
    assertHookCalls(one, [1, 1, 2, 2, 0])
    assertHookCalls(oneTest, [1, 1, 2, 1, 0])
    assertHookCalls(two, [1, 1, 0, 0, 1])

    viewRef.value = 'two'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>two</div>`)
    assertHookCalls(one, [1, 1, 2, 2, 0])
    assertHookCalls(oneTest, [1, 1, 2, 2, 0])
    assertHookCalls(two, [2, 2, 0, 0, 1])

    // teardown
    outerRef.value = false
    await nextTick()
    expect(serializeInner(root)).toBe(`<!---->`)
    assertHookCalls(one, [1, 1, 2, 2, 1])
    assertHookCalls(oneTest, [1, 1, 2, 2, 1])
    assertHookCalls(two, [2, 2, 0, 0, 2])
  }

  async function assertNameMatchWithFlagExclude(props: KeepAliveProps) {
    const outerRef = ref(true)
    const viewRef = ref('one')
    const App = {
      render() {
        return outerRef.value
          ? h(KeepAlive, props, () => h(views[viewRef.value]))
          : null
      },
    }
    render(h(App), root)

    expect(serializeInner(root)).toBe(`<div>one</div>`)
    assertHookCalls(one, [1, 1, 0, 0, 0])
    assertHookCalls(oneTest, [0, 0, 0, 0, 0])
    assertHookCalls(two, [0, 0, 0, 0, 0])

    viewRef.value = 'oneTest'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>oneTest</div>`)
    assertHookCalls(one, [1, 1, 0, 0, 1])
    assertHookCalls(oneTest, [1, 1, 0, 0, 0])
    assertHookCalls(two, [0, 0, 0, 0, 0])

    viewRef.value = 'two'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>two</div>`)
    assertHookCalls(one, [1, 1, 0, 0, 1])
    assertHookCalls(oneTest, [1, 1, 0, 0, 1])
    assertHookCalls(two, [1, 1, 1, 0, 0])

    viewRef.value = 'one'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>one</div>`)
    assertHookCalls(one, [2, 2, 0, 0, 1])
    assertHookCalls(oneTest, [1, 1, 0, 0, 1])
    assertHookCalls(two, [1, 1, 1, 1, 0])

    viewRef.value = 'oneTest'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>oneTest</div>`)
    assertHookCalls(one, [2, 2, 0, 0, 2])
    assertHookCalls(oneTest, [2, 2, 0, 0, 1])
    assertHookCalls(two, [1, 1, 1, 1, 0])

    viewRef.value = 'two'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div>two</div>`)
    assertHookCalls(one, [2, 2, 0, 0, 2])
    assertHookCalls(oneTest, [2, 2, 0, 0, 2])
    assertHookCalls(two, [1, 1, 2, 1, 0])

    // teardown
    outerRef.value = false
    await nextTick()
    expect(serializeInner(root)).toBe(`<!---->`)
    assertHookCalls(one, [2, 2, 0, 0, 2])
    assertHookCalls(oneTest, [2, 2, 0, 0, 2])
    assertHookCalls(two, [1, 1, 2, 2, 1])
  }

  describe('props', () => {
    test('include (string)', async () => {
      await assertNameMatch({ include: 'one' })
    })

    test('include (regex)', async () => {
      await assertNameMatch({ include: /^one$/ })
    })

    test('include (regex with g flag)', async () => {
      await assertNameMatchWithFlag({ include: /one/g })
    })

    test('include (array)', async () => {
      await assertNameMatch({ include: ['one'] })
    })

    test('exclude (string)', async () => {
      await assertNameMatch({ exclude: 'two' })
    })

    test('exclude (regex)', async () => {
      await assertNameMatch({ exclude: /^two$/ })
    })

    test('exclude (regex with a flag)', async () => {
      await assertNameMatchWithFlagExclude({ exclude: /one/g })
    })

    test('exclude (array)', async () => {
      await assertNameMatch({ exclude: ['two'] })
    })

    test('include + exclude', async () => {
      await assertNameMatch({ include: 'one,two', exclude: 'two' })
    })

    test('max', async () => {
      const spyAC = vi.fn()
      const spyBC = vi.fn()
      const spyCC = vi.fn()
      const spyAA = vi.fn()
      const spyBA = vi.fn()
      const spyCA = vi.fn()
      const spyADA = vi.fn()
      const spyBDA = vi.fn()
      const spyCDA = vi.fn()
      const spyAUM = vi.fn()
      const spyBUM = vi.fn()
      const spyCUM = vi.fn()

      function assertCount(calls: number[]) {
        expect([
          spyAC.mock.calls.length,
          spyAA.mock.calls.length,
          spyADA.mock.calls.length,
          spyAUM.mock.calls.length,
          spyBC.mock.calls.length,
          spyBA.mock.calls.length,
          spyBDA.mock.calls.length,
          spyBUM.mock.calls.length,
          spyCC.mock.calls.length,
          spyCA.mock.calls.length,
          spyCDA.mock.calls.length,
          spyCUM.mock.calls.length,
        ]).toEqual(calls)
      }

      const viewRef = ref('a')
      const views: Record<string, ComponentOptions> = {
        a: {
          render: () => `one`,
          created: spyAC,
          activated: spyAA,
          deactivated: spyADA,
          unmounted: spyAUM,
        },
        b: {
          render: () => `two`,
          created: spyBC,
          activated: spyBA,
          deactivated: spyBDA,
          unmounted: spyBUM,
        },
        c: {
          render: () => `three`,
          created: spyCC,
          activated: spyCA,
          deactivated: spyCDA,
          unmounted: spyCUM,
        },
      }

      const App = {
        render() {
          return h(KeepAlive, { max: 2 }, () => {
            return h(views[viewRef.value])
          })
        },
      }
      render(h(App), root)
      assertCount([1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])

      viewRef.value = 'b'
      await nextTick()
      assertCount([1, 1, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0])

      viewRef.value = 'c'
      await nextTick()
      // should prune A because max cache reached
      assertCount([1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 0, 0])

      viewRef.value = 'b'
      await nextTick()
      // B should be reused, and made latest
      assertCount([1, 1, 1, 1, 1, 2, 1, 0, 1, 1, 1, 0])

      viewRef.value = 'a'
      await nextTick()
      // C should be pruned because B was used last so C is the oldest cached
      assertCount([2, 2, 1, 1, 1, 2, 2, 0, 1, 1, 1, 1])
    })

    // #15710
    test('max should unmount pruned current component when reusing mounted vnode', async () => {
      const viewRef = ref('one')
      const reuse = ref(false)
      let prev: any
      const App = {
        render() {
          if (reuse.value && prev) return prev
          return (prev = h(KeepAlive, { max: 1 }, () =>
            h(views[viewRef.value]),
          ))
        },
      }
      render(h(App), root)
      expect(serializeInner(root)).toBe(`<div>one</div>`)

      reuse.value = true
      await nextTick()
      expect(serializeInner(root)).toBe(`<div>one</div>`)

      reuse.value = false
      viewRef.value = 'two'
      await nextTick()
      expect(serializeInner(root)).toBe(`<div>two</div>`)
      expect(one.deactivated).not.toHaveBeenCalled()
      expect(one.unmounted).toHaveBeenCalledTimes(1)
    })

    test('max should not unmount current component when pruning a key that was never cached', async () => {
      // never resolves, so it is discarded before it enters the cache but its
      // key still counts towards `max`
      const Pending = {
        name: 'Pending',
        async setup() {
          await new Promise(() => {})
          return () => h('div', 'pending')
        },
      }
      const viewRef = shallowRef<ComponentOptions>(Pending)
      const App = {
        render() {
          return h(KeepAlive, { max: 2 }, () =>
            h(Suspense, null, {
              default: h(viewRef.value),
              fallback: h('div', 'loading'),
            }),
          )
        },
      }
      render(h(App), root)
      expect(serializeInner(root)).toBe(`<div>loading</div>`)

      viewRef.value = one
      await nextTick()
      expect(serializeInner(root)).toBe(`<div>one</div>`)
      assertHookCalls(one, [1, 1, 1, 0, 0])

      // keys = [Pending, one, two] > max: Pending is pruned, `one` must stay
      // kept-alive
      viewRef.value = two
      await nextTick()
      expect(serializeInner(root)).toBe(`<div>two</div>`)
      assertHookCalls(one, [1, 1, 1, 1, 0])
      assertHookCalls(two, [1, 1, 1, 0, 0])

      viewRef.value = one
      await nextTick()
      expect(serializeInner(root)).toBe(`<div>one</div>`)
      assertHookCalls(one, [1, 1, 2, 1, 0])
      assertHookCalls(two, [1, 1, 1, 1, 0])
    })
  })

  describe('cache invalidation', () => {
    function setup() {
      const viewRef = ref('one')
      const includeRef = ref('one,two')
      const App = {
        render() {
          return h(
            KeepAlive,
            {
              include: includeRef.value,
            },
            () => h(views[viewRef.value]),
          )
        },
      }
      render(h(App), root)
      return { viewRef, includeRef }
    }

    function setupExclude() {
      const viewRef = ref('one')
      const excludeRef = ref('')
      const App = {
        render() {
          return h(
            KeepAlive,
            {
              exclude: excludeRef.value,
            },
            () => h(views[viewRef.value]),
          )
        },
      }
      render(h(App), root)
      return { viewRef, excludeRef }
    }

    test('on include change', async () => {
      const { viewRef, includeRef } = setup()

      viewRef.value = 'two'
      await nextTick()
      assertHookCalls(one, [1, 1, 1, 1, 0])
      assertHookCalls(two, [1, 1, 1, 0, 0])

      includeRef.value = 'two'
      await nextTick()
      assertHookCalls(one, [1, 1, 1, 1, 1])
      assertHookCalls(two, [1, 1, 1, 0, 0])

      viewRef.value = 'one'
      await nextTick()
      assertHookCalls(one, [2, 2, 1, 1, 1])
      assertHookCalls(two, [1, 1, 1, 1, 0])
    })

    test('on exclude change', async () => {
      const { viewRef, excludeRef } = setupExclude()

      viewRef.value = 'two'
      await nextTick()
      assertHookCalls(one, [1, 1, 1, 1, 0])
      assertHookCalls(two, [1, 1, 1, 0, 0])

      excludeRef.value = 'one'
      await nextTick()
      assertHookCalls(one, [1, 1, 1, 1, 1])
      assertHookCalls(two, [1, 1, 1, 0, 0])

      viewRef.value = 'one'
      await nextTick()
      assertHookCalls(one, [2, 2, 1, 1, 1])
      assertHookCalls(two, [1, 1, 1, 1, 0])
    })

    test('on include change + view switch', async () => {
      const { viewRef, includeRef } = setup()

      viewRef.value = 'two'
      await nextTick()
      assertHookCalls(one, [1, 1, 1, 1, 0])
      assertHookCalls(two, [1, 1, 1, 0, 0])

      includeRef.value = 'one'
      viewRef.value = 'one'
      await nextTick()
      assertHookCalls(one, [1, 1, 2, 1, 0])
      // two should be pruned
      assertHookCalls(two, [1, 1, 1, 1, 1])
    })

    test('on exclude change + view switch', async () => {
      const { viewRef, excludeRef } = setupExclude()

      viewRef.value = 'two'
      await nextTick()
      assertHookCalls(one, [1, 1, 1, 1, 0])
      assertHookCalls(two, [1, 1, 1, 0, 0])

      excludeRef.value = 'two'
      viewRef.value = 'one'
      await nextTick()
      assertHookCalls(one, [1, 1, 2, 1, 0])
      // two should be pruned
      assertHookCalls(two, [1, 1, 1, 1, 1])
    })

    test('should not prune current active instance', async () => {
      const { viewRef, includeRef } = setup()

      includeRef.value = 'two'
      await nextTick()
      assertHookCalls(one, [1, 1, 1, 0, 0])
      assertHookCalls(two, [0, 0, 0, 0, 0])

      viewRef.value = 'two'
      await nextTick()
      assertHookCalls(one, [1, 1, 1, 0, 1])
      assertHookCalls(two, [1, 1, 1, 0, 0])
    })

    async function assertAnonymous(include: boolean) {
      const one = {
        name: 'one',
        created: vi.fn(),
        render: () => 'one',
      }

      const two = {
        // anonymous
        created: vi.fn(),
        render: () => 'two',
      }

      const views: any = { one, two }
      const viewRef = ref('one')

      const App = {
        render() {
          return h(
            KeepAlive,
            {
              include: include ? 'one' : undefined,
            },
            () => h(views[viewRef.value]),
          )
        },
      }
      render(h(App), root)

      function assert(oneCreateCount: number, twoCreateCount: number) {
        expect(one.created.mock.calls.length).toBe(oneCreateCount)
        expect(two.created.mock.calls.length).toBe(twoCreateCount)
      }

      assert(1, 0)

      viewRef.value = 'two'
      await nextTick()
      assert(1, 1)

      viewRef.value = 'one'
      await nextTick()
      assert(1, 1)

      viewRef.value = 'two'
      await nextTick()
      // two should be re-created if include is specified, since it's not matched
      // otherwise it should be cached.
      assert(1, include ? 2 : 1)
    }

    // 2.x #6938
    test('should not cache anonymous component when include is specified', async () => {
      await assertAnonymous(true)
    })

    test('should cache anonymous components if include is not specified', async () => {
      await assertAnonymous(false)
    })

    // 2.x #7105
    test('should not destroy active instance when pruning cache', async () => {
      const Foo = {
        render: () => 'foo',
        unmounted: vi.fn(),
      }
      const includeRef = ref(['foo'])
      const App = {
        render() {
          return h(
            KeepAlive,
            {
              include: includeRef.value,
            },
            () => h(Foo),
          )
        },
      }
      render(h(App), root)
      // condition: a render where a previous component is reused
      includeRef.value = ['foo', 'bar']
      await nextTick()
      includeRef.value = []
      await nextTick()
      expect(Foo.unmounted).not.toHaveBeenCalled()
    })

    test('should update re-activated component if props have changed', async () => {
      const Foo = (props: { n: number }) => props.n

      const toggle = ref(true)
      const n = ref(0)

      const App = {
        setup() {
          return () =>
            h(KeepAlive, () => (toggle.value ? h(Foo, { n: n.value }) : null))
        },
      }

      render(h(App), root)
      expect(serializeInner(root)).toBe(`0`)

      toggle.value = false
      await nextTick()
      expect(serializeInner(root)).toBe(`<!---->`)

      n.value++
      await nextTick()
      toggle.value = true
      await nextTick()
      expect(serializeInner(root)).toBe(`1`)
    })
  })

  it('should call correct vnode hooks', async () => {
    const Foo = markRaw({
      name: 'Foo',
      render() {
        return h('Foo')
      },
    })
    const Bar = markRaw({
      name: 'Bar',
      render() {
        return h('Bar')
      },
    })

    const spyMounted = vi.fn()
    const spyUnmounted = vi.fn()

    const RouterView = defineComponent({
      setup(_, { slots }) {
        const Component = inject<Ref<ComponentPublicInstance>>('component')
        const refView = ref()

        let componentProps = {
          ref: refView,
          onVnodeMounted() {
            spyMounted()
          },
          onVnodeUnmounted() {
            spyUnmounted()
          },
        }

        return () => {
          const child: any = slots.default!({
            Component: Component!.value,
          })[0]

          const innerChild = child.children[0]
          child.children[0] = cloneVNode(innerChild, componentProps)
          return child
        }
      },
    })

    let toggle: () => void = () => {}

    const App = defineComponent({
      setup() {
        const component = ref(Foo)

        provide('component', component)

        toggle = () => {
          component.value = component.value === Foo ? Bar : Foo
        }
        return {
          component,
          toggle,
        }
      },
      render() {
        return h(RouterView, null, {
          default: ({ Component }: any) => h(KeepAlive, null, [h(Component)]),
        })
      },
    })

    render(h(App), root)
    await nextTick()
    expect(spyMounted).toHaveBeenCalledTimes(1)
    expect(spyUnmounted).toHaveBeenCalledTimes(0)

    toggle()
    await nextTick()

    expect(spyMounted).toHaveBeenCalledTimes(2)
    expect(spyUnmounted).toHaveBeenCalledTimes(1)

    toggle()
    await nextTick()
    expect(spyMounted).toHaveBeenCalledTimes(3)
    expect(spyUnmounted).toHaveBeenCalledTimes(2)

    render(null, root)
    await nextTick()
    expect(spyMounted).toHaveBeenCalledTimes(3)
    expect(spyUnmounted).toHaveBeenCalledTimes(4)
  })

  // #1511
  test('should work with cloned root due to scopeId / fallthrough attrs', async () => {
    const viewRef = ref('one')
    const instanceRef = ref<any>(null)
    const App = {
      __scopeId: 'foo',
      render: () => {
        return h(KeepAlive, null, {
          default: () => h(views[viewRef.value], { ref: instanceRef }),
        })
      },
    }
    render(h(App), root)
    expect(serializeInner(root)).toBe(`<div foo>one</div>`)
    instanceRef.value.msg = 'changed'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div foo>changed</div>`)
    viewRef.value = 'two'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div foo>two</div>`)
    viewRef.value = 'one'
    await nextTick()
    expect(serializeInner(root)).toBe(`<div foo>changed</div>`)
  })

  test('should work with async component', async () => {
    let resolve: (comp: Component) => void
    const AsyncComp = defineAsyncComponent(
      () =>
        new Promise(r => {
          resolve = r as any
        }),
    )

    const toggle = ref(true)
    const instanceRef = ref<any>(null)
    const App = {
      render: () => {
        return h(KeepAlive, { include: 'Foo' }, () =>
          toggle.value ? h(AsyncComp, { ref: instanceRef }) : null,
        )
      },
    }

    render(h(App), root)
    // async component has not been resolved
    expect(serializeInner(root)).toBe('<!---->')

    resolve!({
      name: 'Foo',
      data: () => ({ count: 0 }),
      render() {
        return h('p', this.count)
      },
    })

    await timeout()
    // resolved
    expect(serializeInner(root)).toBe('<p>0</p>')

    // change state + toggle out
    instanceRef.value.count++
    toggle.value = false
    await nextTick()
    expect(serializeInner(root)).toBe('<!---->')

    // toggle in, state should be maintained
    toggle.value = true
    await nextTick()
    expect(serializeInner(root)).toBe('<p>1</p>')
  })

  // #4976
  test('handle error in async onActivated', async () => {
    const err = new Error('foo')
    const handler = vi.fn()

    const app = createApp({
      setup() {
        return () => h(KeepAlive, null, () => h(Child))
      },
    })

    const Child = {
      setup() {
        onActivated(async () => {
          throw err
        })
      },
      render() {},
    }

    app.config.errorHandler = handler
    app.mount(nodeOps.createElement('div'))

    await nextTick()
    expect(handler).toHaveBeenCalledWith(err, {}, 'activated hook')
  })

  // #3648
  test('should avoid unmount later included components', async () => {
    const unmountedA = vi.fn()
    const mountedA = vi.fn()
    const activatedA = vi.fn()
    const deactivatedA = vi.fn()
    const unmountedB = vi.fn()
    const mountedB = vi.fn()

    const A = {
      name: 'A',
      setup() {
        onMounted(mountedA)
        onUnmounted(unmountedA)
        onActivated(activatedA)
        onDeactivated(deactivatedA)
        return () => 'A'
      },
    }
    const B = {
      name: 'B',
      setup() {
        onMounted(mountedB)
        onUnmounted(unmountedB)
        return () => 'B'
      },
    }

    const include = reactive<string[]>([])
    const current = shallowRef(A)
    const app = createApp({
      setup() {
        return () => {
          return [
            h(
              KeepAlive,
              {
                include,
              },
              h(current.value),
            ),
          ]
        }
      },
    })

    app.mount(root)

    expect(serializeInner(root)).toBe(`A`)
    expect(mountedA).toHaveBeenCalledTimes(1)
    expect(unmountedA).toHaveBeenCalledTimes(0)
    expect(activatedA).toHaveBeenCalledTimes(0)
    expect(deactivatedA).toHaveBeenCalledTimes(0)
    expect(mountedB).toHaveBeenCalledTimes(0)
    expect(unmountedB).toHaveBeenCalledTimes(0)

    include.push('A') // cache A
    await nextTick()
    current.value = B // toggle to B
    await nextTick()
    expect(serializeInner(root)).toBe(`B`)
    expect(mountedA).toHaveBeenCalledTimes(1)
    expect(unmountedA).toHaveBeenCalledTimes(0)
    expect(activatedA).toHaveBeenCalledTimes(0)
    expect(deactivatedA).toHaveBeenCalledTimes(1)
    expect(mountedB).toHaveBeenCalledTimes(1)
    expect(unmountedB).toHaveBeenCalledTimes(0)
  })

  // #11717
  test('remove component from include then switching child', async () => {
    const About = {
      name: 'About',
      render() {
        return h('h1', 'About')
      },
    }
    const mountedHome = vi.fn()
    const unmountedHome = vi.fn()
    const activatedHome = vi.fn()
    const deactivatedHome = vi.fn()
    const Home = {
      name: 'Home',
      setup() {
        onMounted(mountedHome)
        onUnmounted(unmountedHome)
        onDeactivated(deactivatedHome)
        onActivated(activatedHome)
        return () => {
          h('h1', 'Home')
        }
      },
    }
    const activeViewName = ref('Home')
    const cacheList = reactive(['Home'])
    const App = createApp({
      setup() {
        return () => {
          return [
            h(
              KeepAlive,
              {
                include: cacheList,
              },
              [activeViewName.value === 'Home' ? h(Home) : h(About)],
            ),
          ]
        }
      },
    })
    App.mount(nodeOps.createElement('div'))
    expect(mountedHome).toHaveBeenCalledTimes(1)
    expect(activatedHome).toHaveBeenCalledTimes(1)
    cacheList.splice(0, 1)
    await nextTick()
    activeViewName.value = 'About'
    await nextTick()
    expect(deactivatedHome).toHaveBeenCalledTimes(0)
    expect(unmountedHome).toHaveBeenCalledTimes(1)
  })

  test('should work with async component when update `include` props', async () => {
    let resolve: (comp: Component) => void
    const AsyncComp = defineAsyncComponent(
      () =>
        new Promise(r => {
          resolve = r as any
        }),
    )

    const toggle = ref(true)
    const instanceRef = ref<any>(null)
    const keepaliveInclude = ref(['Foo'])
    const App = {
      render: () => {
        return h(KeepAlive, { include: keepaliveInclude.value }, () =>
          toggle.value ? h(AsyncComp, { ref: instanceRef }) : null,
        )
      },
    }

    render(h(App), root)
    // async component has not been resolved
    expect(serializeInner(root)).toBe('<!---->')

    resolve!({
      name: 'Foo',
      data: () => ({ count: 0 }),
      render() {
        return h('p', this.count)
      },
    })

    await timeout()
    // resolved
    expect(serializeInner(root)).toBe('<p>0</p>')

    // change state + toggle out + update `include` props
    instanceRef.value.count++
    toggle.value = false
    keepaliveInclude.value = ['Foo']
    await nextTick()
    expect(serializeInner(root)).toBe('<!---->')

    // toggle in, state should be maintained
    toggle.value = true
    await nextTick()
    expect(serializeInner(root)).toBe('<p>1</p>')
  })

  // #5603
  describe('with Teleport', () => {
    let target: TestElement

    beforeEach(() => {
      target = nodeOps.createElement('div')
    })

    const Other = {
      name: 'Other',
      render: () => h('div', 'other'),
    }

    async function assertToggle(
      Modal: Component,
      props: Record<string, any> = {},
      onDeactivated?: () => void,
    ) {
      const toggle = ref(true)
      const App = {
        render: () =>
          h(KeepAlive, null, () => (toggle.value ? h(Modal, props) : h(Other))),
      }
      render(h(App), root)
      expect(serializeInner(target)).toBe('<div>modal</div>')

      toggle.value = false
      await nextTick()
      expect(serializeInner(root)).toBe('<div>other</div>')
      expect(serializeInner(target)).toBe('')

      onDeactivated?.()
      toggle.value = true
      await nextTick()
      expect(serializeInner(root)).not.toContain('other')
      return App
    }

    test('moves teleported content out of the target and back', async () => {
      const Modal = {
        render: () =>
          h('div', [h(Teleport, { to: target }, h('div', 'modal'))]),
      }
      await assertToggle(Modal)
      expect(serializeInner(root)).toBe(
        '<div><!--teleport start--><!--teleport end--></div>',
      )
      expect(serializeInner(target)).toBe('<div>modal</div>')
    })

    test('teleport as the root of the component', async () => {
      const Modal = {
        render: () => h(Teleport, { to: target }, h('div', 'modal')),
      }
      await assertToggle(Modal)
      expect(serializeInner(target)).toBe('<div>modal</div>')
    })

    test('teleport in a child component', async () => {
      const Child = {
        render: () => h(Teleport, { to: target }, h('div', 'modal')),
      }
      const Modal = {
        render: () => h('section', [h(Child)]),
      }
      await assertToggle(Modal)
      expect(serializeInner(target)).toBe('<div>modal</div>')
    })

    test('nested teleports', async () => {
      const inner = nodeOps.createElement('div')
      const Modal = {
        render: () =>
          h('div', [
            h(Teleport, { to: target }, [
              h('div', 'modal'),
              h(Teleport, { to: inner }, h('span', 'inner')),
            ]),
          ]),
      }
      const toggle = ref(true)
      render(
        h({
          render: () =>
            h(KeepAlive, null, () => (toggle.value ? h(Modal) : h(Other))),
        }),
        root,
      )
      expect(serializeInner(inner)).toBe('<span>inner</span>')

      toggle.value = false
      await nextTick()
      expect(serializeInner(target)).toBe('')
      expect(serializeInner(inner)).toBe('')

      toggle.value = true
      await nextTick()
      expect(serializeInner(target)).toBe(
        '<div>modal</div><!--teleport start--><!--teleport end-->',
      )
      expect(serializeInner(inner)).toBe('<span>inner</span>')
    })

    test('disabled teleport stays with the component', async () => {
      const Modal = {
        render: () =>
          h('div', [
            h(Teleport, { to: target, disabled: true }, h('div', 'modal')),
          ]),
      }
      const toggle = ref(true)
      render(
        h({
          render: () =>
            h(KeepAlive, null, () => (toggle.value ? h(Modal) : h(Other))),
        }),
        root,
      )
      expect(serializeInner(root)).toBe(
        '<div><!--teleport start--><div>modal</div><!--teleport end--></div>',
      )

      toggle.value = false
      await nextTick()
      expect(serializeInner(root)).toBe('<div>other</div>')
      expect(serializeInner(target)).toBe('')

      toggle.value = true
      await nextTick()
      expect(serializeInner(root)).toBe(
        '<div><!--teleport start--><div>modal</div><!--teleport end--></div>',
      )
      expect(serializeInner(target)).toBe('')
    })

    test('content updated while deactivated is patched in the target', async () => {
      const msg = ref('modal')
      const Modal = {
        props: ['msg'],
        render: (ctx: any) =>
          h('div', [h(Teleport, { to: target }, h('div', ctx.msg))]),
      }
      const props = reactive({ msg: msg.value })
      await assertToggle(Modal, props, () => {
        props.msg = 'updated'
      })
      expect(serializeInner(target)).toBe('<div>updated</div>')
    })

    test('teleported content updated while deactivated stays out of the target', async () => {
      const items = ref(['a', 'b'])
      const Modal = {
        render: () =>
          h('div', [
            h(
              Teleport,
              { to: target },
              items.value.map(i => h('div', { key: i }, i)),
            ),
          ]),
      }
      const toggle = ref(true)
      render(
        h({
          render: () =>
            h(KeepAlive, null, () => (toggle.value ? h(Modal) : h(Other))),
        }),
        root,
      )
      expect(serializeInner(target)).toBe('<div>a</div><div>b</div>')

      toggle.value = false
      await nextTick()
      expect(serializeInner(target)).toBe('')

      items.value = ['a', 'x', 'b', 'c']
      await nextTick()
      expect(serializeInner(target)).toBe('')

      items.value = ['c', 'a']
      await nextTick()
      expect(serializeInner(target)).toBe('')

      toggle.value = true
      await nextTick()
      expect(serializeInner(target)).toBe('<div>c</div><div>a</div>')
    })

    test('teleport target or disabled changed while deactivated', async () => {
      const other = nodeOps.createElement('div')
      const to = ref<TestElement>(target)
      const disabled = ref(true)
      const Modal = {
        render: () =>
          h('div', [
            h(Teleport, { to: to.value }, h('div', 'modal')),
            h(Teleport, { to: target, disabled: disabled.value }, h('p', 'p')),
          ]),
      }
      const toggle = ref(true)
      render(
        h({
          render: () =>
            h(KeepAlive, null, () => (toggle.value ? h(Modal) : h(Other))),
        }),
        root,
      )
      toggle.value = false
      await nextTick()
      to.value = other
      disabled.value = false
      await nextTick()
      expect(serializeInner(target)).toBe('')
      expect(serializeInner(other)).toBe('')
      expect(serializeInner(root)).toBe('<div>other</div>')

      toggle.value = true
      await nextTick()
      expect(serializeInner(other)).toBe('<div>modal</div>')
      expect(serializeInner(target)).toBe('<p>p</p>')
    })

    test('enabled with a new target while deactivated', async () => {
      const other = nodeOps.createElement('div')
      const to = ref<TestElement>(target)
      const disabled = ref(true)
      const items = ref(['a', 'b'])
      const Modal = {
        render: () =>
          h('div', [
            h(
              Teleport,
              { to: to.value, disabled: disabled.value },
              items.value.map(i => h('i', { key: i }, i)),
            ),
          ]),
      }
      const toggle = ref(true)
      render(
        h({
          render: () =>
            h(KeepAlive, null, () => (toggle.value ? h(Modal) : h(Other))),
        }),
        root,
      )
      toggle.value = false
      await nextTick()
      to.value = other
      disabled.value = false
      await nextTick()
      items.value = ['a', 'x', 'b']
      await nextTick()
      expect(serializeInner(other)).toBe('')
      expect(serializeInner(root)).toBe('<div>other</div>')

      toggle.value = true
      await nextTick()
      expect(serializeInner(other)).toBe('<i>a</i><i>x</i><i>b</i>')
      expect(serializeInner(target)).toBe('')
    })

    test('teleport whose children become null while deactivated', async () => {
      const show = ref(true)
      const Modal = {
        render: () =>
          h('div', [
            createVNode(
              Teleport,
              { to: target },
              show.value ? [h('div', 'modal')] : null,
            ),
          ]),
      }
      const toggle = ref(true)
      render(
        h({
          render: () =>
            h(KeepAlive, null, () => (toggle.value ? h(Modal) : h(Other))),
        }),
        root,
      )
      toggle.value = false
      await nextTick()
      show.value = false
      await nextTick()
      toggle.value = true
      await nextTick()
      show.value = true
      await nextTick()
      expect(serializeInner(target)).toBe('<div>modal</div>')
    })

    test('teleport mounted while deactivated', async () => {
      const show = ref(false)
      const Modal = {
        render: () =>
          h('div', [
            show.value ? h(Teleport, { to: target }, h('div', 'modal')) : null,
          ]),
      }
      const toggle = ref(true)
      render(
        h({
          render: () =>
            h(KeepAlive, null, () => (toggle.value ? h(Modal) : h(Other))),
        }),
        root,
      )
      toggle.value = false
      await nextTick()
      show.value = true
      await nextTick()
      expect(serializeInner(target)).toBe('')

      toggle.value = true
      await nextTick()
      expect(serializeInner(target)).toBe('<div>modal</div>')
    })

    describe('nested KeepAlive', () => {
      const outer = ref(true)
      const inner = ref(true)
      const A = {
        name: 'A',
        render: () =>
          h('div', [h(Teleport, { to: target }, h('div', 'modal'))]),
      }
      const B = { name: 'B', render: () => h('div', 'b') }
      const O = {
        name: 'O',
        render: () => h(KeepAlive, null, () => (inner.value ? h(A) : h(B))),
      }

      beforeEach(() => {
        outer.value = true
        inner.value = true
        render(
          h({
            render: () =>
              h(KeepAlive, null, () => (outer.value ? h(O) : h(Other))),
          }),
          root,
        )
        expect(serializeInner(target)).toBe('<div>modal</div>')
      })

      test('inner switch while the outer one is deactivated', async () => {
        outer.value = false
        await nextTick()
        expect(serializeInner(target)).toBe('')

        inner.value = false
        await nextTick()
        outer.value = true
        await nextTick()
        expect(serializeInner(root)).toBe('<div>b</div>')
        expect(serializeInner(target)).toBe('')

        inner.value = true
        await nextTick()
        expect(serializeInner(target)).toBe('<div>modal</div>')
      })

      test('inner activation while the outer one is deactivated', async () => {
        inner.value = false
        await nextTick()
        outer.value = false
        await nextTick()
        inner.value = true
        await nextTick()
        expect(serializeInner(target)).toBe('')

        outer.value = true
        await nextTick()
        expect(serializeInner(target)).toBe('<div>modal</div>')
      })
    })

    test('teleport without a target in a deactivated component', async () => {
      const Child = { render: () => h('div', 'child') }
      const Modal = {
        render: () => h('div', [h(Teleport, { to: null }, [h(Child)])]),
      }
      await assertToggleRoot(Modal)
      expect('Invalid Teleport target: null').toHaveBeenWarned()
      expect('Invalid Teleport target on mount').toHaveBeenWarned()
    })

    async function assertToggleRoot(Modal: Component) {
      const toggle = ref(true)
      render(
        h({
          render: () =>
            h(KeepAlive, null, () => (toggle.value ? h(Modal) : h(Other))),
        }),
        root,
      )
      toggle.value = false
      await nextTick()
      expect(serializeInner(root)).toBe('<div>other</div>')
      toggle.value = true
      await nextTick()
      expect(serializeInner(root)).toBe(
        '<div><!--teleport start--><!--teleport end--></div>',
      )
    }

    test('unmounting a deactivated component removes its teleported content', async () => {
      const Modal = {
        name: 'Modal',
        render: () =>
          h('div', [h(Teleport, { to: target }, h('div', 'modal'))]),
      }
      const toggle = ref(true)
      const include = ref(['Modal'])
      render(
        h({
          render: () =>
            h(KeepAlive, { include: include.value }, () =>
              toggle.value ? h(Modal) : h(Other),
            ),
        }),
        root,
      )
      toggle.value = false
      await nextTick()
      expect(serializeInner(target)).toBe('')

      include.value = []
      await nextTick()
      render(null, root)
      expect(serializeInner(target)).toBe('')
      expect(serializeInner(root)).toBe('')
    })
  })
})
