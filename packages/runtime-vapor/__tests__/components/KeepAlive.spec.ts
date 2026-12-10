import {
  createApp,
  defineAsyncComponent,
  h,
  markRaw,
  nextTick,
  onActivated,
  onBeforeMount,
  onBeforeUpdate,
  onDeactivated,
  onMounted,
  onUnmounted,
  reactive,
  ref,
  shallowRef,
  vModelText,
  withDirectives,
} from 'vue'
import {
  VaporBlockShape,
  VaporSlotStability,
  VaporVForFlags,
  extend,
} from '@vue/shared'
import {
  type VaporComponent,
  type VaporComponentInstance,
  currentInstance,
} from '../../src/component'
import type { RawProps } from '../../src/componentProps'
import {
  compile,
  ifChain,
  ifFlags,
  makeRender,
  renderParity,
  stripAnchors,
} from '../_utils'
import { VaporKeepAlive } from '../../src/components/KeepAlive'
import {
  child,
  createComponent,
  createDynamicComponent,
  createFor,
  createIf,
  createKeyedFragment,
  createSlot,
  createTemplateRefSetter,
  createVaporApp,
  defineVaporAsyncComponent,
  defineVaporComponent,
  renderEffect,
  setBlockKey,
  setText,
  template,
  vaporInteropPlugin,
} from '../../src'

const define = makeRender()
const timeout = (n: number = 0) => new Promise(r => setTimeout(r, n))
const singleRootIfElse =
  VaporBlockShape.SINGLE_ROOT | (VaporBlockShape.SINGLE_ROOT << 2)
const nonStableSlot = { _: VaporSlotStability.NON_STABLE } as const

describe('VaporKeepAlive', () => {
  let one: VaporComponent
  let two: VaporComponent
  let oneTest: VaporComponent
  let views: Record<string, VaporComponent>
  let root: HTMLDivElement

  type HookType = {
    beforeMount: any
    mounted: any
    activated: any
    deactivated: any
    unmounted: any
  }

  let oneHooks = {} as HookType
  let oneTestHooks = {} as HookType
  let twoHooks = {} as HookType

  beforeEach(() => {
    root = document.createElement('div')
    oneHooks = {
      beforeMount: vi.fn(),
      mounted: vi.fn(),
      activated: vi.fn(),
      deactivated: vi.fn(),
      unmounted: vi.fn(),
    }
    one = defineVaporComponent({
      name: 'one',
      setup(_, { expose }) {
        onBeforeMount(() => oneHooks.beforeMount())
        onMounted(() => oneHooks.mounted())
        onActivated(() => oneHooks.activated())
        onDeactivated(() => oneHooks.deactivated())
        onUnmounted(() => oneHooks.unmounted())

        const msg = ref('one')
        expose({ setMsg: (m: string) => (msg.value = m) })

        const n0 = template(`<div> </div>`)() as any
        const x0 = child(n0) as any
        renderEffect(() => setText(x0, msg.value))
        return n0
      },
    })
    oneTestHooks = {
      beforeMount: vi.fn(),
      mounted: vi.fn(),
      activated: vi.fn(),
      deactivated: vi.fn(),
      unmounted: vi.fn(),
    }
    oneTest = defineVaporComponent({
      name: 'oneTest',
      setup() {
        onBeforeMount(() => oneTestHooks.beforeMount())
        onMounted(() => oneTestHooks.mounted())
        onActivated(() => oneTestHooks.activated())
        onDeactivated(() => oneTestHooks.deactivated())
        onUnmounted(() => oneTestHooks.unmounted())

        const msg = ref('oneTest')
        const n0 = template(`<div> </div>`)() as any
        const x0 = child(n0) as any
        renderEffect(() => setText(x0, msg.value))
        return n0
      },
    })
    twoHooks = {
      beforeMount: vi.fn(),
      mounted: vi.fn(),
      activated: vi.fn(),
      deactivated: vi.fn(),
      unmounted: vi.fn(),
    }
    two = defineVaporComponent({
      name: 'two',
      setup() {
        onBeforeMount(() => twoHooks.beforeMount())
        onMounted(() => twoHooks.mounted())
        onActivated(() => {
          twoHooks.activated()
        })
        onDeactivated(() => twoHooks.deactivated())
        onUnmounted(() => twoHooks.unmounted())

        const msg = ref('two')
        const n0 = template(`<div> </div>`)() as any
        const x0 = child(n0) as any
        renderEffect(() => setText(x0, msg.value))
        return n0
      },
    })
    views = {
      one,
      oneTest,
      two,
    }
  })

  function assertHookCalls(
    hooks: {
      beforeMount: any
      mounted: any
      activated: any
      deactivated: any
      unmounted: any
    },
    callCounts: number[],
  ) {
    expect([
      hooks.beforeMount.mock.calls.length,
      hooks.mounted.mock.calls.length,
      hooks.activated.mock.calls.length,
      hooks.deactivated.mock.calls.length,
      hooks.unmounted.mock.calls.length,
    ]).toEqual(callCounts)
  }

  test('should preserve state', async () => {
    const viewRef = ref('one')
    const instanceRef = ref<any>(null)

    const { mount } = define({
      setup() {
        const setTemplateRef = createTemplateRefSetter()
        const n4 = createComponent(VaporKeepAlive, null, {
          default: () => {
            const n0 = createDynamicComponent(() => views[viewRef.value]) as any
            setTemplateRef(n0, instanceRef)
            return n0
          },
        })
        return n4
      },
    }).create()

    mount(root)
    expect(root.innerHTML).toBe(`<div>one</div><!--dynamic-component-->`)

    instanceRef.value.setMsg('changed')
    await nextTick()
    expect(root.innerHTML).toBe(`<div>changed</div><!--dynamic-component-->`)

    viewRef.value = 'two'
    await nextTick()
    expect(root.innerHTML).toBe(`<div>two</div><!--dynamic-component-->`)

    viewRef.value = 'one'
    await nextTick()
    expect(root.innerHTML).toBe(`<div>changed</div><!--dynamic-component-->`)
  })

  test('should not use wrapper key as child cache key', async () => {
    const viewRef = ref('one')
    let cache!: Map<any, any>

    const { mount } = define({
      setup() {
        const n0 = createComponent(VaporKeepAlive, null, {
          default: () => createDynamicComponent(() => views[viewRef.value]),
        })
        setBlockKey(n0, 'wrapper')
        cache = (n0 as any).__v_cache
        return n0
      },
    }).create()

    mount(root)
    await nextTick()
    expect(cache.has(one)).toBe(true)
    expect(cache.has('wrapper')).toBe(false)
    expect(oneHooks.beforeMount).toHaveBeenCalledTimes(1)

    viewRef.value = 'two'
    await nextTick()
    expect(cache.has(one)).toBe(true)
    expect(cache.has(two)).toBe(true)
    expect(cache.has('wrapper')).toBe(false)

    viewRef.value = 'one'
    await nextTick()
    expect(oneHooks.beforeMount).toHaveBeenCalledTimes(1)
  })

  test('should cache same component across branches', async () => {
    const toggle = ref(true)
    const instanceA = ref<any>(null)
    const instanceB = ref<any>(null)

    const { html } = define({
      setup() {
        const setRefA = createTemplateRefSetter()
        const setRefB = createTemplateRefSetter()
        return createComponent(VaporKeepAlive, null, {
          default: () =>
            createIf(
              () => toggle.value,
              () => {
                const n0 = createComponent(one)
                setRefA(n0, instanceA)
                return n0
              },
              () => {
                const n1 = createComponent(one)
                setRefB(n1, instanceB)
                return n1
              },
              ifFlags(singleRootIfElse, false, 0),
            ),
        })
      },
    }).render()

    expect(html()).toBe(`<div>one</div><!--if-->`)

    instanceA.value.setMsg('A')
    await nextTick()
    expect(html()).toBe(`<div>A</div><!--if-->`)

    toggle.value = false
    await nextTick()
    expect(html()).toBe(`<div>one</div><!--if-->`)

    instanceB.value.setMsg('B')
    await nextTick()
    expect(html()).toBe(`<div>B</div><!--if-->`)

    toggle.value = true
    await nextTick()
    expect(html()).toBe(`<div>A</div><!--if-->`)
  })

  test('should cache same component across branches with reusable keep-alive', async () => {
    const toggle = ref(true)
    const instanceA = ref<any>(null)
    const instanceB = ref<any>(null)

    const Comp = defineVaporComponent({
      setup() {
        return createComponent(VaporKeepAlive, null, {
          default: () => {
            const n0 = createSlot('default', null)
            return n0
          },
        })
      },
    })

    const { html } = define({
      setup() {
        const setRefA = createTemplateRefSetter()
        const setRefB = createTemplateRefSetter()
        return createComponent(Comp, null, {
          default: () =>
            createIf(
              () => toggle.value,
              () => {
                const n0 = createComponent(one)
                setRefA(n0, instanceA)
                return n0
              },
              () => {
                const n1 = createComponent(one)
                setRefB(n1, instanceB)
                return n1
              },
              ifFlags(singleRootIfElse, false, 0),
            ),
        })
      },
    }).render()

    expect(html()).toBe(`<div>one</div><!--if-->`)

    instanceA.value.setMsg('A')
    await nextTick()
    expect(html()).toBe(`<div>A</div><!--if-->`)

    toggle.value = false
    await nextTick()
    expect(html()).toBe(`<div>one</div><!--if-->`)

    instanceB.value.setMsg('B')
    await nextTick()
    expect(html()).toBe(`<div>B</div><!--if-->`)

    toggle.value = true
    await nextTick()
    expect(html()).toBe(`<div>A</div><!--if-->`)
  })

  test('should preserve active slot fallback across KeepAlive reactivation', async () => {
    const current = ref<'slot' | 'other'>('slot')
    const fallbackText = ref('fallback')
    const fallbackCalls = vi.fn()

    const SlotConsumer = defineVaporComponent({
      name: 'slot-consumer',
      setup() {
        return createSlot('default', null, () => {
          fallbackCalls()
          const n0 = template(`<div> </div>`)() as any
          const x0 = child(n0) as any
          renderEffect(() => setText(x0, fallbackText.value))
          return n0
        })
      },
    })

    const Other = defineVaporComponent({
      name: 'other-view',
      setup() {
        return template(`<p>other</p>`)() as any
      },
    })

    const { html } = define({
      setup() {
        return createComponent(VaporKeepAlive, null, {
          default: () =>
            createDynamicComponent(() =>
              current.value === 'slot' ? SlotConsumer : Other,
            ),
        })
      },
    }).render()

    expect(html()).toBe(`<div>fallback</div><!--dynamic-component-->`)
    expect(fallbackCalls).toHaveBeenCalledTimes(1)

    fallbackText.value = 'updated'
    await nextTick()
    expect(html()).toBe(`<div>updated</div><!--dynamic-component-->`)
    expect(fallbackCalls).toHaveBeenCalledTimes(1)

    current.value = 'other'
    await nextTick()
    expect(html()).toBe(`<p>other</p><!--dynamic-component-->`)
    expect(fallbackCalls).toHaveBeenCalledTimes(1)

    fallbackText.value = 'reactivated'
    await nextTick()
    expect(html()).toBe(`<p>other</p><!--dynamic-component-->`)

    current.value = 'slot'
    await nextTick()
    expect(html()).toBe(`<div>reactivated</div><!--dynamic-component-->`)
    expect(fallbackCalls).toHaveBeenCalledTimes(1)
  })

  test('should keep cached slot v-for branches isolated across reusable KeepAlive branches', async () => {
    const toggle = ref(true)
    const itemsA = ref([1, 2])
    const itemsB = ref([10])

    const SlotConsumer = defineVaporComponent({
      setup() {
        return createSlot('default', null, () =>
          template('<div>fallback</div>')(),
        )
      },
    })

    const ReusableKeepAlive = defineVaporComponent({
      setup() {
        return createComponent(VaporKeepAlive, null, {
          default: () => createSlot('default', null),
        })
      },
    })

    const renderItems = (items: typeof itemsA) =>
      createComponent(SlotConsumer, null, {
        default: extend(
          () =>
            createFor(
              () => items.value,
              item => {
                const n0 = template('<span> </span>')() as any
                const x0 = child(n0) as any
                renderEffect(() => setText(x0, String(item.value)))
                return n0
              },
              item => item,
              VaporVForFlags.SLOT_ROOT,
            ),
          nonStableSlot,
        ),
      })

    const { html } = define({
      setup() {
        return createComponent(ReusableKeepAlive, null, {
          default: () =>
            createIf(
              () => toggle.value,
              () => renderItems(itemsA),
              () => renderItems(itemsB),
              ifFlags(singleRootIfElse, false, 0),
            ),
        })
      },
    }).render()

    expect(html()).toBe(
      '<span>1</span><span>2</span><!--for--><!--slot--><!--if-->',
    )

    toggle.value = false
    await nextTick()
    expect(html()).toBe('<span>10</span><!--for--><!--slot--><!--if-->')

    itemsA.value = []
    await nextTick()
    expect(html()).toBe('<span>10</span><!--for--><!--slot--><!--if-->')

    itemsB.value = [20, 30]
    await nextTick()
    expect(html()).toBe(
      '<span>20</span><span>30</span><!--for--><!--slot--><!--if-->',
    )

    toggle.value = true
    await nextTick()
    expect(html()).toBe('<!--for--><div>fallback</div><!--slot--><!--if-->')

    itemsA.value = [3]
    await nextTick()
    expect(html()).toBe('<span>3</span><!--for--><!--slot--><!--if-->')
  })

  test('should call correct lifecycle hooks', async () => {
    const toggle = ref(true)
    const viewRef = ref('one')

    const { mount } = define({
      setup() {
        return createIf(
          () => toggle.value,
          () =>
            createComponent(VaporKeepAlive, null, {
              default: () => createDynamicComponent(() => views[viewRef.value]),
            }),
        )
      },
    }).create()
    mount(root)
    expect(root.innerHTML).toBe(
      `<div>one</div><!--dynamic-component--><!--if-->`,
    )
    assertHookCalls(oneHooks, [1, 1, 1, 0, 0])
    assertHookCalls(twoHooks, [0, 0, 0, 0, 0])

    // toggle kept-alive component
    viewRef.value = 'two'
    await nextTick()
    expect(root.innerHTML).toBe(
      `<div>two</div><!--dynamic-component--><!--if-->`,
    )
    assertHookCalls(oneHooks, [1, 1, 1, 1, 0])
    assertHookCalls(twoHooks, [1, 1, 1, 0, 0])

    viewRef.value = 'one'
    await nextTick()
    expect(root.innerHTML).toBe(
      `<div>one</div><!--dynamic-component--><!--if-->`,
    )
    assertHookCalls(oneHooks, [1, 1, 2, 1, 0])
    assertHookCalls(twoHooks, [1, 1, 1, 1, 0])

    viewRef.value = 'two'
    await nextTick()
    expect(root.innerHTML).toBe(
      `<div>two</div><!--dynamic-component--><!--if-->`,
    )
    assertHookCalls(oneHooks, [1, 1, 2, 2, 0])
    assertHookCalls(twoHooks, [1, 1, 2, 1, 0])

    // teardown keep-alive, should unmount all components including cached
    toggle.value = false
    await nextTick()
    expect(root.innerHTML).toBe(`<!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 2, 2, 1])
    assertHookCalls(twoHooks, [1, 1, 2, 2, 1])
  })

  test('should call correct lifecycle hooks when toggle the KeepAlive first', async () => {
    const toggle = ref(true)
    const viewRef = ref('one')

    const { mount } = define({
      setup() {
        return createIf(
          () => toggle.value,
          () =>
            createComponent(VaporKeepAlive, null, {
              default: () => createDynamicComponent(() => views[viewRef.value]),
            }),
        )
      },
    }).create()
    mount(root)
    expect(root.innerHTML).toBe(
      `<div>one</div><!--dynamic-component--><!--if-->`,
    )
    assertHookCalls(oneHooks, [1, 1, 1, 0, 0])
    assertHookCalls(twoHooks, [0, 0, 0, 0, 0])

    // should unmount 'one' component when toggle the KeepAlive first
    toggle.value = false
    await nextTick()
    expect(root.innerHTML).toBe(`<!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 1, 1, 1])
    assertHookCalls(twoHooks, [0, 0, 0, 0, 0])

    toggle.value = true
    await nextTick()
    expect(root.innerHTML).toBe(
      `<div>one</div><!--dynamic-component--><!--if-->`,
    )
    assertHookCalls(oneHooks, [2, 2, 2, 1, 1])
    assertHookCalls(twoHooks, [0, 0, 0, 0, 0])

    // 1. the first time toggle kept-alive component
    viewRef.value = 'two'
    await nextTick()
    expect(root.innerHTML).toBe(
      `<div>two</div><!--dynamic-component--><!--if-->`,
    )
    assertHookCalls(oneHooks, [2, 2, 2, 2, 1])
    assertHookCalls(twoHooks, [1, 1, 1, 0, 0])

    // 2. should unmount all components including cached
    toggle.value = false
    await nextTick()
    expect(root.innerHTML).toBe(`<!--if-->`)
    assertHookCalls(oneHooks, [2, 2, 2, 2, 2])
    assertHookCalls(twoHooks, [1, 1, 1, 1, 1])
  })

  test('should call lifecycle hooks on nested components', async () => {
    const one = defineVaporComponent({
      name: 'one',
      setup() {
        onBeforeMount(() => oneHooks.beforeMount())
        onMounted(() => oneHooks.mounted())
        onActivated(() => oneHooks.activated())
        onDeactivated(() => oneHooks.deactivated())
        onUnmounted(() => oneHooks.unmounted())
        return createComponent(two)
      },
    })
    const toggle = ref(true)
    const { html } = define({
      setup() {
        return createComponent(VaporKeepAlive, null, {
          default() {
            return createIf(
              () => toggle.value,
              () =>
                createComponent(one as any, null, {
                  default: () => createDynamicComponent(() => views['one']),
                }),
            )
          },
        })
      },
    }).render()
    expect(html()).toBe(`<div>two</div><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 1, 0, 0])
    assertHookCalls(twoHooks, [1, 1, 1, 0, 0])

    toggle.value = false
    await nextTick()
    expect(html()).toBe(`<!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 1, 1, 0])
    assertHookCalls(twoHooks, [1, 1, 1, 1, 0])

    toggle.value = true
    await nextTick()
    expect(html()).toBe(`<div>two</div><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 2, 1, 0])
    assertHookCalls(twoHooks, [1, 1, 2, 1, 0])

    toggle.value = false
    await nextTick()
    expect(html()).toBe(`<!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 2, 2, 0])
    assertHookCalls(twoHooks, [1, 1, 2, 2, 0])
  })

  test('should call lifecycle hooks on nested components when root component no hooks', async () => {
    const spy = vi.fn()
    const two = defineVaporComponent({
      name: 'two',
      setup() {
        onActivated(() => spy())
        return template(`<div>two</div>`)()
      },
    })
    const one = defineVaporComponent({
      name: 'one',
      setup() {
        return createComponent(two)
      },
    })

    const toggle = ref(true)
    const { html } = define({
      setup() {
        return createComponent(VaporKeepAlive, null, {
          default() {
            return createIf(
              () => toggle.value,
              () => createComponent(one),
            )
          },
        })
      },
    }).render()

    expect(html()).toBe(`<div>two</div><!--if-->`)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  test('should call correct hooks for nested keep-alive', async () => {
    const toggle2 = ref(true)
    const one = defineVaporComponent({
      name: 'one',
      setup() {
        onBeforeMount(() => oneHooks.beforeMount())
        onMounted(() => oneHooks.mounted())
        onActivated(() => oneHooks.activated())
        onDeactivated(() => oneHooks.deactivated())
        onUnmounted(() => oneHooks.unmounted())
        return createComponent(VaporKeepAlive, null, {
          default() {
            return createIf(
              () => toggle2.value,
              () => createComponent(two),
            )
          },
        })
      },
    })

    const toggle1 = ref(true)
    const { html } = define({
      setup() {
        return createComponent(VaporKeepAlive, null, {
          default() {
            return createIf(
              () => toggle1.value,
              () => createComponent(one),
            )
          },
        })
      },
    }).render()

    expect(html()).toBe(`<div>two</div><!--if--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 1, 0, 0])
    assertHookCalls(twoHooks, [1, 1, 1, 0, 0])

    toggle1.value = false
    await nextTick()
    expect(html()).toBe(`<!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 1, 1, 0])
    assertHookCalls(twoHooks, [1, 1, 1, 1, 0])

    toggle1.value = true
    await nextTick()
    expect(html()).toBe(`<div>two</div><!--if--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 2, 1, 0])
    assertHookCalls(twoHooks, [1, 1, 2, 1, 0])

    // toggle nested instance
    toggle2.value = false
    await nextTick()
    expect(html()).toBe(`<!--if--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 2, 1, 0])
    assertHookCalls(twoHooks, [1, 1, 2, 2, 0])

    toggle2.value = true
    await nextTick()
    expect(html()).toBe(`<div>two</div><!--if--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 2, 1, 0])
    // problem is component one isDeactivated. leading to
    // the activated hook of two is not called
    assertHookCalls(twoHooks, [1, 1, 3, 2, 0])

    toggle1.value = false
    await nextTick()
    expect(html()).toBe(`<!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 2, 2, 0])
    assertHookCalls(twoHooks, [1, 1, 3, 3, 0])

    // toggle nested instance when parent is deactivated
    toggle2.value = false
    await nextTick()
    expect(html()).toBe(`<!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 2, 2, 0])
    assertHookCalls(twoHooks, [1, 1, 3, 3, 0]) // should not be affected

    toggle2.value = true
    await nextTick()
    expect(html()).toBe(`<!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 2, 2, 0])
    assertHookCalls(twoHooks, [1, 1, 3, 3, 0]) // should not be affected

    toggle1.value = true
    await nextTick()
    expect(html()).toBe(`<div>two</div><!--if--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 3, 2, 0])
    assertHookCalls(twoHooks, [1, 1, 4, 3, 0])

    toggle1.value = false
    toggle2.value = false
    await nextTick()
    expect(html()).toBe(`<!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 3, 3, 0])
    assertHookCalls(twoHooks, [1, 1, 4, 4, 0])

    toggle1.value = true
    await nextTick()
    expect(html()).toBe(`<!--if--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 4, 3, 0])
    assertHookCalls(twoHooks, [1, 1, 4, 4, 0]) // should remain inactive
  })

  test('should cache components in nested DynamicFragment (v-if > dynamic component)', async () => {
    const outerIf = ref(true)
    const viewRef = ref('one')

    const { html } = define({
      setup() {
        return createComponent(VaporKeepAlive, null, {
          default: () =>
            createIf(
              () => outerIf.value,
              () => createDynamicComponent(() => views[viewRef.value]),
            ),
        })
      },
    }).render()

    expect(html()).toBe(`<div>one</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 1, 0, 0])
    assertHookCalls(twoHooks, [0, 0, 0, 0, 0])

    viewRef.value = 'two'
    await nextTick()
    expect(html()).toBe(`<div>two</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 1, 1, 0])
    assertHookCalls(twoHooks, [1, 1, 1, 0, 0])

    viewRef.value = 'one'
    await nextTick()
    expect(html()).toBe(`<div>one</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 2, 1, 0])
    assertHookCalls(twoHooks, [1, 1, 1, 1, 0])

    // Toggle v-if off
    outerIf.value = false
    await nextTick()
    expect(html()).toBe(`<!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 2, 2, 0])
    assertHookCalls(twoHooks, [1, 1, 1, 1, 0])

    // Toggle v-if back on
    outerIf.value = true
    await nextTick()
    expect(html()).toBe(`<div>one</div><!--dynamic-component--><!--if-->`)
    // one should be reactivated from cache
    assertHookCalls(oneHooks, [1, 1, 3, 2, 0])
    assertHookCalls(twoHooks, [1, 1, 1, 1, 0])
  })

  test('should cache components in nested DynamicFragment with initial false v-if', async () => {
    const outerIf = ref(false)
    const viewRef = ref('one')

    const { html } = define({
      setup() {
        return createComponent(VaporKeepAlive, null, {
          default: () =>
            createIf(
              () => outerIf.value,
              () => createDynamicComponent(() => views[viewRef.value]),
            ),
        })
      },
    }).render()

    // Initially v-if is false, nothing rendered
    expect(html()).toBe(`<!--if-->`)
    assertHookCalls(oneHooks, [0, 0, 0, 0, 0])
    assertHookCalls(twoHooks, [0, 0, 0, 0, 0])

    // Toggle v-if on - component should mount and activate
    outerIf.value = true
    await nextTick()
    expect(html()).toBe(`<div>one</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 1, 0, 0])
    assertHookCalls(twoHooks, [0, 0, 0, 0, 0])

    // Switch to component two
    viewRef.value = 'two'
    await nextTick()
    expect(html()).toBe(`<div>two</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 1, 1, 0])
    assertHookCalls(twoHooks, [1, 1, 1, 0, 0])

    // Switch back to one - should be reactivated from cache
    viewRef.value = 'one'
    await nextTick()
    expect(html()).toBe(`<div>one</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 2, 1, 0])
    assertHookCalls(twoHooks, [1, 1, 1, 1, 0])

    // Toggle v-if off
    outerIf.value = false
    await nextTick()
    expect(html()).toBe(`<!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 2, 2, 0])
    assertHookCalls(twoHooks, [1, 1, 1, 1, 0])

    // Toggle v-if back on - should reactivate from cache
    outerIf.value = true
    await nextTick()
    expect(html()).toBe(`<div>one</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 3, 2, 0])
    assertHookCalls(twoHooks, [1, 1, 1, 1, 0])
  })

  test('should cache async components in nested v-if', async () => {
    const asyncOneHooks = {
      mounted: vi.fn(),
      activated: vi.fn(),
      deactivated: vi.fn(),
      unmounted: vi.fn(),
    }

    const AsyncOne = defineVaporAsyncComponent({
      loader: () =>
        Promise.resolve(
          defineVaporComponent({
            name: 'AsyncOne',
            setup() {
              onMounted(asyncOneHooks.mounted)
              onActivated(asyncOneHooks.activated)
              onDeactivated(asyncOneHooks.deactivated)
              onUnmounted(asyncOneHooks.unmounted)
              return template('<div>async one</div>')()
            },
          }),
        ),
    })

    const outerIf = ref(true)

    const { html } = define({
      setup() {
        return createComponent(VaporKeepAlive, null, {
          default: () =>
            createIf(
              () => outerIf.value,
              () => createComponent(AsyncOne),
            ),
        })
      },
    }).render()

    await timeout()
    await nextTick()
    expect(html()).toBe('<div>async one</div><!--async component--><!--if-->')
    expect(asyncOneHooks.mounted).toHaveBeenCalledTimes(1)
    expect(asyncOneHooks.activated).toHaveBeenCalledTimes(1)

    // Toggle v-if off - should deactivate, not unmount
    outerIf.value = false
    await nextTick()
    expect(html()).toBe('<!--if-->')
    expect(asyncOneHooks.deactivated).toHaveBeenCalledTimes(1)
    expect(asyncOneHooks.unmounted).toHaveBeenCalledTimes(0)

    // Toggle back on - should reactivate from cache
    outerIf.value = true
    await nextTick()
    expect(html()).toBe('<div>async one</div><!--async component--><!--if-->')
    expect(asyncOneHooks.activated).toHaveBeenCalledTimes(2)
    expect(asyncOneHooks.mounted).toHaveBeenCalledTimes(1) // not re-mounted
  })

  test('should cache components in deeply nested v-if (v-if > v-if > component)', async () => {
    const compHooks = {
      mounted: vi.fn(),
      activated: vi.fn(),
      deactivated: vi.fn(),
      unmounted: vi.fn(),
    }

    const Comp = defineVaporComponent({
      name: 'Comp',
      setup() {
        onMounted(compHooks.mounted)
        onActivated(compHooks.activated)
        onDeactivated(compHooks.deactivated)
        onUnmounted(compHooks.unmounted)
        return template('<div>comp</div>')()
      },
    })

    const outerIf = ref(true)
    const innerIf = ref(true)

    const { html } = define({
      setup() {
        return createComponent(VaporKeepAlive, null, {
          default: () =>
            createIf(
              () => outerIf.value,
              () =>
                createIf(
                  () => innerIf.value,
                  () => createComponent(Comp),
                ),
            ),
        })
      },
    }).render()

    expect(html()).toBe('<div>comp</div><!--if--><!--if-->')
    expect(compHooks.mounted).toHaveBeenCalledTimes(1)
    expect(compHooks.activated).toHaveBeenCalledTimes(1)

    // Toggle inner v-if off
    innerIf.value = false
    await nextTick()
    expect(html()).toBe('<!--if--><!--if-->')
    expect(compHooks.deactivated).toHaveBeenCalledTimes(1)
    expect(compHooks.unmounted).toHaveBeenCalledTimes(0)

    // Toggle inner v-if back on - should reactivate
    innerIf.value = true
    await nextTick()
    expect(html()).toBe('<div>comp</div><!--if--><!--if-->')
    expect(compHooks.activated).toHaveBeenCalledTimes(2)
    expect(compHooks.mounted).toHaveBeenCalledTimes(1)

    // Toggle outer v-if off
    outerIf.value = false
    await nextTick()
    expect(html()).toBe('<!--if-->')
    expect(compHooks.deactivated).toHaveBeenCalledTimes(2)
    expect(compHooks.unmounted).toHaveBeenCalledTimes(0)

    // Toggle outer v-if back on - should reactivate
    outerIf.value = true
    await nextTick()
    expect(html()).toBe('<div>comp</div><!--if--><!--if-->')
    expect(compHooks.activated).toHaveBeenCalledTimes(3)
    expect(compHooks.mounted).toHaveBeenCalledTimes(1)
  })

  test('should update props after reactivating a nested unkeyed v-if branch', async () => {
    const mounted = vi.fn()
    const Child = defineVaporComponent({
      props: ['msg'],
      setup(props) {
        onMounted(mounted)
        const n0 = template(`<div> </div>`)() as any
        const x0 = child(n0) as any
        renderEffect(() => setText(x0, props.msg))
        return n0
      },
    })
    const state = reactive({ outer: true, inner: true, msg: 'a' })
    const App = compile(
      `<script setup vapor>
        const state = _data
        const Child = _components.Child
      </script>
      <template>
        <KeepAlive>
          <template v-if="state.outer">
            <Child v-if="state.inner" :msg="state.msg" />
          </template>
        </KeepAlive>
      </template>`,
      state as any,
      { Child },
    )
    const { host } = define(App).render()

    expect(host.textContent).toBe('a')
    expect(mounted).toHaveBeenCalledTimes(1)

    state.inner = false
    await nextTick()
    expect(host.textContent).toBe('')

    state.inner = true
    await nextTick()
    expect(host.textContent).toBe('a')
    expect(mounted).toHaveBeenCalledTimes(1)

    state.msg = 'b'
    await nextTick()
    expect(host.textContent).toBe('b')
  })

  test('should preserve component identity in nested keyed v-if branches', async () => {
    const mounted = vi.fn()
    let childInstance!: VaporComponentInstance
    const Child = defineVaporComponent({
      setup() {
        childInstance = currentInstance! as VaporComponentInstance
        onMounted(mounted)
        return template(`<div>child</div>`)()
      },
    })
    const state = reactive({ outer: true, inner: true })
    const App = compile(
      `<script setup vapor>
        const state = _data
        const Child = _components.Child
      </script>
      <template>
        <KeepAlive>
          <template v-if="state.outer">
            <Child v-if="state.inner" />
            <span v-else>inner-off</span>
          </template>
          <span v-else>outer-off</span>
        </KeepAlive>
      </template>`,
      state as any,
      { Child },
    )
    const { host } = define(App).render()

    expect(host.textContent).toBe('child')
    expect(mounted).toHaveBeenCalledTimes(1)
    expect(childInstance.$key).toBeUndefined()

    state.inner = false
    await nextTick()
    expect(host.textContent).toBe('inner-off')

    state.inner = true
    await nextTick()
    expect(host.textContent).toBe('child')
    expect(mounted).toHaveBeenCalledTimes(1)
  })

  test('should unmount a component reactivated in a nested v-if branch', async () => {
    const deactivated = vi.fn()
    const unmounted = vi.fn()
    let childInstance!: VaporComponentInstance
    const Child = defineVaporComponent({
      setup() {
        childInstance = currentInstance as VaporComponentInstance
        onDeactivated(deactivated)
        onUnmounted(unmounted)
        return template(`<div>child</div>`)()
      },
    })
    const state = reactive({ show: true, view: 'child' })
    const App = compile(
      `<script setup vapor>
        const state = _data
        const Child = _components.Child
      </script>
      <template>
        <div v-if="state.show">
          <KeepAlive>
            <span v-if="state.view === 'a'">a</span>
            <Child v-else-if="state.view === 'child'" />
            <span v-else>b</span>
          </KeepAlive>
        </div>
      </template>`,
      state as any,
      { Child },
    )
    const { host } = define(App).render()
    expect(host.textContent).toBe('child')
    const initialScope = childInstance.unmountScope!
    expect(initialScope.active).toBe(true)

    state.view = 'b'
    await nextTick()
    expect(host.textContent).toBe('b')
    expect(deactivated).toHaveBeenCalledTimes(1)
    expect(initialScope.active).toBe(false)
    expect(childInstance.unmountScope).toBeUndefined()

    state.view = 'child'
    await nextTick()
    expect(host.textContent).toBe('child')
    const reactivatedScope = childInstance.unmountScope!
    expect(reactivatedScope).not.toBe(initialScope)
    expect(reactivatedScope.active).toBe(true)

    state.show = false
    await nextTick()
    expect(host.textContent).toBe('')
    expect(deactivated).toHaveBeenCalledTimes(2)
    expect(unmounted).toHaveBeenCalledTimes(1)
    expect(reactivatedScope.active).toBe(false)
    expect(childInstance.unmountScope).toBeUndefined()
  })

  async function assertNameMatch(props: RawProps) {
    const outerRef = ref(true)
    const viewRef = ref('one')
    const { html } = define({
      setup() {
        return createIf(
          () => outerRef.value,
          () =>
            createComponent(VaporKeepAlive, props, {
              default: () => createDynamicComponent(() => views[viewRef.value]),
            }),
        )
      },
    }).render()

    expect(html()).toBe(`<div>one</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 1, 0, 0])
    assertHookCalls(twoHooks, [0, 0, 0, 0, 0])

    viewRef.value = 'two'
    await nextTick()
    expect(html()).toBe(`<div>two</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 1, 1, 0])
    assertHookCalls(twoHooks, [1, 1, 0, 0, 0])

    viewRef.value = 'one'
    await nextTick()
    expect(html()).toBe(`<div>one</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 2, 1, 0])
    assertHookCalls(twoHooks, [1, 1, 0, 0, 1])

    viewRef.value = 'two'
    await nextTick()
    expect(html()).toBe(`<div>two</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 2, 2, 0])
    assertHookCalls(twoHooks, [2, 2, 0, 0, 1])

    // teardown
    outerRef.value = false
    await nextTick()
    expect(html()).toBe(`<!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 2, 2, 1])
    assertHookCalls(twoHooks, [2, 2, 0, 0, 2])
  }

  async function assertNameMatchWithFlag(props: RawProps) {
    const outerRef = ref(true)
    const viewRef = ref('one')
    const { html } = define({
      setup() {
        return createIf(
          () => outerRef.value,
          () =>
            createComponent(VaporKeepAlive, props, {
              default: () => createDynamicComponent(() => views[viewRef.value]),
            }),
        )
      },
    }).render()

    expect(html()).toBe(`<div>one</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 1, 0, 0])
    assertHookCalls(oneTestHooks, [0, 0, 0, 0, 0])
    assertHookCalls(twoHooks, [0, 0, 0, 0, 0])

    viewRef.value = 'oneTest'
    await nextTick()
    expect(html()).toBe(`<div>oneTest</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 1, 1, 0])
    assertHookCalls(oneTestHooks, [1, 1, 1, 0, 0])
    assertHookCalls(twoHooks, [0, 0, 0, 0, 0])

    viewRef.value = 'two'
    await nextTick()
    expect(html()).toBe(`<div>two</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 1, 1, 0])
    assertHookCalls(oneTestHooks, [1, 1, 1, 1, 0])
    assertHookCalls(twoHooks, [1, 1, 0, 0, 0])

    viewRef.value = 'one'
    await nextTick()
    expect(html()).toBe(`<div>one</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 2, 1, 0])
    assertHookCalls(oneTestHooks, [1, 1, 1, 1, 0])
    assertHookCalls(twoHooks, [1, 1, 0, 0, 1])

    viewRef.value = 'oneTest'
    await nextTick()
    expect(html()).toBe(`<div>oneTest</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 2, 2, 0])
    assertHookCalls(oneTestHooks, [1, 1, 2, 1, 0])
    assertHookCalls(twoHooks, [1, 1, 0, 0, 1])

    viewRef.value = 'two'
    await nextTick()
    expect(html()).toBe(`<div>two</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 2, 2, 0])
    assertHookCalls(oneTestHooks, [1, 1, 2, 2, 0])
    assertHookCalls(twoHooks, [2, 2, 0, 0, 1])

    // teardown
    outerRef.value = false
    await nextTick()
    expect(html()).toBe(`<!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 2, 2, 1])
    assertHookCalls(oneTestHooks, [1, 1, 2, 2, 1])
    assertHookCalls(twoHooks, [2, 2, 0, 0, 2])
  }

  async function assertNameMatchWithFlagExclude(props: RawProps) {
    const outerRef = ref(true)
    const viewRef = ref('one')
    const { html } = define({
      setup() {
        return createIf(
          () => outerRef.value,
          () =>
            createComponent(VaporKeepAlive, props, {
              default: () => createDynamicComponent(() => views[viewRef.value]),
            }),
        )
      },
    }).render()

    expect(html()).toBe(`<div>one</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 0, 0, 0])
    assertHookCalls(oneTestHooks, [0, 0, 0, 0, 0])
    assertHookCalls(twoHooks, [0, 0, 0, 0, 0])

    viewRef.value = 'oneTest'
    await nextTick()
    expect(html()).toBe(`<div>oneTest</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 0, 0, 1])
    assertHookCalls(oneTestHooks, [1, 1, 0, 0, 0])
    assertHookCalls(twoHooks, [0, 0, 0, 0, 0])

    viewRef.value = 'two'
    await nextTick()
    expect(html()).toBe(`<div>two</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [1, 1, 0, 0, 1])
    assertHookCalls(oneTestHooks, [1, 1, 0, 0, 1])
    assertHookCalls(twoHooks, [1, 1, 1, 0, 0])

    viewRef.value = 'one'
    await nextTick()
    expect(html()).toBe(`<div>one</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [2, 2, 0, 0, 1])
    assertHookCalls(oneTestHooks, [1, 1, 0, 0, 1])
    assertHookCalls(twoHooks, [1, 1, 1, 1, 0])

    viewRef.value = 'oneTest'
    await nextTick()
    expect(html()).toBe(`<div>oneTest</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [2, 2, 0, 0, 2])
    assertHookCalls(oneTestHooks, [2, 2, 0, 0, 1])
    assertHookCalls(twoHooks, [1, 1, 1, 1, 0])

    viewRef.value = 'two'
    await nextTick()
    expect(html()).toBe(`<div>two</div><!--dynamic-component--><!--if-->`)
    assertHookCalls(oneHooks, [2, 2, 0, 0, 2])
    assertHookCalls(oneTestHooks, [2, 2, 0, 0, 2])
    assertHookCalls(twoHooks, [1, 1, 2, 1, 0])

    // teardown
    outerRef.value = false
    await nextTick()
    expect(html()).toBe(`<!--if-->`)
    assertHookCalls(oneHooks, [2, 2, 0, 0, 2])
    assertHookCalls(oneTestHooks, [2, 2, 0, 0, 2])
    assertHookCalls(twoHooks, [1, 1, 2, 2, 1])
  }

  describe('props', () => {
    test('include (string)', async () => {
      await assertNameMatch({ include: () => 'one' })
    })

    test('include (regex)', async () => {
      await assertNameMatch({ include: () => /^one$/ })
    })

    test('include (regex with g flag)', async () => {
      await assertNameMatchWithFlag({ include: () => /one/g })
    })

    test('include (array)', async () => {
      await assertNameMatch({ include: () => ['one'] })
    })

    test('exclude (string)', async () => {
      await assertNameMatch({ exclude: () => 'two' })
    })

    test('exclude (regex)', async () => {
      await assertNameMatch({ exclude: () => /^two$/ })
    })

    test('exclude (regex with a flag)', async () => {
      await assertNameMatchWithFlagExclude({ exclude: () => /one/g })
    })

    test('exclude (array)', async () => {
      await assertNameMatch({ exclude: () => ['two'] })
    })

    test('include + exclude', async () => {
      await assertNameMatch({ include: () => 'one,two', exclude: () => 'two' })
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
      const views: Record<string, VaporComponent> = {
        a: defineVaporComponent({
          name: 'a',
          setup() {
            onBeforeMount(() => spyAC())
            onActivated(() => spyAA())
            onDeactivated(() => spyADA())
            onUnmounted(() => spyAUM())
            return template(`one`)()
          },
        }),
        b: defineVaporComponent({
          name: 'b',
          setup() {
            onBeforeMount(() => spyBC())
            onActivated(() => spyBA())
            onDeactivated(() => spyBDA())
            onUnmounted(() => spyBUM())
            return template(`two`)()
          },
        }),
        c: defineVaporComponent({
          name: 'c',
          setup() {
            onBeforeMount(() => spyCC())
            onActivated(() => spyCA())
            onDeactivated(() => spyCDA())
            onUnmounted(() => spyCUM())
            return template(`three`)()
          },
        }),
      }

      define({
        setup() {
          return createComponent(
            VaporKeepAlive,
            { max: () => 2 },
            {
              default: () => createDynamicComponent(() => views[viewRef.value]),
            },
          )
        },
      }).render()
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

    test('unmounts without deactivating a branch pruned during the same switch', async () => {
      const deactivatedA = vi.fn()
      const unmountedA = vi.fn()
      const CompA = defineVaporComponent({
        setup() {
          onDeactivated(deactivatedA)
          onUnmounted(unmountedA)
          return template('<div>A</div>')()
        },
      })
      const CompB = compile(`<template><div>B</div></template>`, ref())
      const leaves: Array<() => void> = []
      const data = shallowRef({
        current: CompA,
        onLeave: (_el: Element, done: () => void) => leaves.push(done),
      })
      const App = compile(
        `<template>
          <Transition :css="false" @leave="data.onLeave">
            <KeepAlive :max="1">
              <component :is="data.current" />
            </KeepAlive>
          </Transition>
        </template>`,
        data,
      )
      const { host, app } = define(App as any).render()
      const a = host.firstElementChild

      data.value = { ...data.value, current: CompB }
      await nextTick()

      expect(deactivatedA).not.toHaveBeenCalled()
      expect(unmountedA).toHaveBeenCalledOnce()
      expect(leaves).toHaveLength(1)
      expect(a!.parentNode).toBe(host)

      leaves[0]()
      await nextTick()
      expect(a!.parentNode).toBeNull()

      app.unmount()
    })

    test('unmounts a cached branch with a pending deactivation leave', async () => {
      const CompA = compile(`<template><div>A</div></template>`, ref())
      const CompB = compile(`<template><div>B</div></template>`, ref())
      const leaves: Array<() => void> = []
      const data = shallowRef({
        current: CompA,
        onLeave: (_el: Element, done: () => void) => leaves.push(done),
      })
      const App = compile(
        `<template>
          <Transition :css="false" @leave="data.onLeave">
            <KeepAlive :max="2">
              <component :is="data.current" />
            </KeepAlive>
          </Transition>
        </template>`,
        data,
      )
      const { host, app } = define(App as any).render()
      const a = host.firstElementChild

      data.value = { ...data.value, current: CompB }
      await nextTick()

      expect(leaves).toHaveLength(1)
      expect(a!.parentNode).toBe(host)
      expect(() => app.unmount()).not.toThrow()
      expect(host.innerHTML).toBe('')
      expect(leaves).toHaveLength(1)

      leaves[0]()
      await nextTick()
      expect(host.innerHTML).toBe('')
    })
    // #14031
    test('relocates a persisted transition root on deactivate/activate', async () => {
      const onBeforeLeave = vi.fn()
      const onLeave = vi.fn((_el: Element, done: () => void) => done())
      const onBeforeEnter = vi.fn()
      const onEnter = vi.fn((_el: Element, done: () => void) => done())
      const CompA = compile(
        `<template><div v-show="true">A</div></template>`,
        ref(),
      )
      const CompB = compile(`<template><span>B</span></template>`, ref())
      const data = shallowRef({
        current: CompA,
        onBeforeLeave,
        onLeave,
        onBeforeEnter,
        onEnter,
      })
      const App = compile(
        `<template>
          <Transition
            persisted
            :css="false"
            @before-leave="data.onBeforeLeave"
            @leave="data.onLeave"
            @before-enter="data.onBeforeEnter"
            @enter="data.onEnter"
          >
            <KeepAlive>
              <component :is="data.current" />
            </KeepAlive>
          </Transition>
        </template>`,
        data,
      )
      const { host } = define(App as any).render()
      await nextTick()

      data.value = { ...data.value, current: CompB }
      await nextTick()
      expect(host.innerHTML).toBe('<span>B</span><!--dynamic-component-->')
      expect(onBeforeLeave).not.toHaveBeenCalled()
      expect(onLeave).not.toHaveBeenCalled()

      data.value = { ...data.value, current: CompA }
      await nextTick()
      expect(host.innerHTML).toBe('<div>A</div><!--dynamic-component-->')
      expect(onBeforeEnter).not.toHaveBeenCalled()
      expect(onEnter).not.toHaveBeenCalled()
    })

    test('unmounts an incoming branch superseded during mount', async () => {
      const deactivatedB = vi.fn()
      const unmountedB = vi.fn()
      const CompA = compile(`<template><div>A</div></template>`, ref())
      const CompC = compile(`<template><div>C</div></template>`, ref())
      const current = shallowRef<VaporComponent>()
      const CompB = defineVaporComponent({
        setup() {
          onBeforeMount(() => (current.value = CompC))
          onDeactivated(deactivatedB)
          onUnmounted(unmountedB)
          return template('<div>B</div>')()
        },
      })
      current.value = CompA
      const App = compile(
        `<template>
          <KeepAlive :max="1">
            <component :is="data" />
          </KeepAlive>
        </template>`,
        current,
      )
      const { host, app } = define(App as any).render()

      current.value = CompB
      await nextTick()

      expect(host.textContent).toBe('C')
      expect(deactivatedB).not.toHaveBeenCalled()
      expect(unmountedB).toHaveBeenCalledOnce()

      app.unmount()
    })

    test('unmounts without deactivating a branch pruned by a component created in a nested fragment', async () => {
      const data = ref({ tab: 'first', ok: true })
      const calls: string[] = []
      const CompA = compile(
        `<script setup vapor>
          import { onDeactivated, onUnmounted } from 'vue'
          const { calls } = _components
          onDeactivated(() => calls.push('deactivated'))
          onUnmounted(() => calls.push('unmounted'))
        </script>
        <template>
          <div>A</div>
        </template>`,
        data,
        { calls },
      )
      const CompB = compile(`<template><div>B</div></template>`, ref())
      const Cache = compile(
        `<template>
          <KeepAlive :max="1">
            <slot :name="data.tab" />
          </KeepAlive>
        </template>`,
        data,
      )
      const App = compile(
        `<template>
          <components.Cache>
            <template #first>
              <components.CompA />
            </template>
            <template #second>
              <components.CompB v-if="data.ok" />
            </template>
          </components.Cache>
        </template>`,
        data,
        { Cache, CompA, CompB },
      )
      const { host, app } = define(App as any).render()

      data.value.tab = 'second'
      await nextTick()
      expect(host.innerHTML).toBe('<div>B</div><!--if--><!--slot-->')
      expect(calls).toEqual(['unmounted'])

      app.unmount()
    })
  })

  describe('cache invalidation', () => {
    function setup(include = 'one,two') {
      const viewRef = ref('one')
      const includeRef = ref(include)
      define({
        setup() {
          return createComponent(
            VaporKeepAlive,
            { include: () => includeRef.value },
            {
              default: () => createDynamicComponent(() => views[viewRef.value]),
            },
          )
        },
      }).render()
      return { viewRef, includeRef }
    }

    function setupExclude(exclude = '') {
      const viewRef = ref('one')
      const excludeRef = ref(exclude)
      define({
        setup() {
          return createComponent(
            VaporKeepAlive,
            { exclude: () => excludeRef.value },
            {
              default: () => createDynamicComponent(() => views[viewRef.value]),
            },
          )
        },
      }).render()
      return { viewRef, excludeRef }
    }

    test('on include change', async () => {
      const { viewRef, includeRef } = setup()

      viewRef.value = 'two'
      await nextTick()
      assertHookCalls(oneHooks, [1, 1, 1, 1, 0])
      assertHookCalls(twoHooks, [1, 1, 1, 0, 0])

      includeRef.value = 'two'
      await nextTick()
      assertHookCalls(oneHooks, [1, 1, 1, 1, 1])
      assertHookCalls(twoHooks, [1, 1, 1, 0, 0])

      viewRef.value = 'one'
      await nextTick()
      assertHookCalls(oneHooks, [2, 2, 1, 1, 1])
      assertHookCalls(twoHooks, [1, 1, 1, 1, 0])
    })

    test('on exclude change', async () => {
      const { viewRef, excludeRef } = setupExclude()

      viewRef.value = 'two'
      await nextTick()
      assertHookCalls(oneHooks, [1, 1, 1, 1, 0])
      assertHookCalls(twoHooks, [1, 1, 1, 0, 0])

      excludeRef.value = 'one'
      await nextTick()
      assertHookCalls(oneHooks, [1, 1, 1, 1, 1])
      assertHookCalls(twoHooks, [1, 1, 1, 0, 0])

      viewRef.value = 'one'
      await nextTick()
      assertHookCalls(oneHooks, [2, 2, 1, 1, 1])
      assertHookCalls(twoHooks, [1, 1, 1, 1, 0])
    })

    test('on include change + view switch', async () => {
      const { viewRef, includeRef } = setup()

      viewRef.value = 'two'
      await nextTick()
      assertHookCalls(oneHooks, [1, 1, 1, 1, 0])
      assertHookCalls(twoHooks, [1, 1, 1, 0, 0])

      includeRef.value = 'one'
      viewRef.value = 'one'
      await nextTick()
      assertHookCalls(oneHooks, [1, 1, 2, 1, 0])
      // two should be pruned
      assertHookCalls(twoHooks, [1, 1, 1, 1, 1])
    })

    test('on exclude change + view switch', async () => {
      const { viewRef, excludeRef } = setupExclude()

      viewRef.value = 'two'
      await nextTick()
      assertHookCalls(oneHooks, [1, 1, 1, 1, 0])
      assertHookCalls(twoHooks, [1, 1, 1, 0, 0])

      excludeRef.value = 'two'
      viewRef.value = 'one'
      await nextTick()
      assertHookCalls(oneHooks, [1, 1, 2, 1, 0])
      // two should be pruned
      assertHookCalls(twoHooks, [1, 1, 1, 1, 1])
    })

    test('on include change matching current view', async () => {
      const { viewRef, includeRef } = setup('two')

      includeRef.value = 'one,two'
      await nextTick()
      viewRef.value = 'two'
      await nextTick()
      assertHookCalls(oneHooks, [1, 1, 0, 1, 0])

      viewRef.value = 'one'
      await nextTick()
      assertHookCalls(oneHooks, [1, 1, 1, 1, 0])
    })

    test('on exclude change matching current view', async () => {
      const { viewRef, excludeRef } = setupExclude('one')

      excludeRef.value = ''
      await nextTick()
      viewRef.value = 'two'
      await nextTick()
      assertHookCalls(oneHooks, [1, 1, 0, 1, 0])

      viewRef.value = 'one'
      await nextTick()
      assertHookCalls(oneHooks, [1, 1, 1, 1, 0])
    })

    test('on include change matching current view + view switch', async () => {
      const { viewRef, includeRef } = setup('two')

      includeRef.value = 'one,two'
      viewRef.value = 'two'
      await nextTick()
      assertHookCalls(oneHooks, [1, 1, 0, 0, 1])

      viewRef.value = 'one'
      await nextTick()
      assertHookCalls(oneHooks, [2, 2, 1, 0, 1])
    })

    test('should not prune current active instance', async () => {
      const { viewRef, includeRef } = setup()

      includeRef.value = 'two'
      await nextTick()
      assertHookCalls(oneHooks, [1, 1, 1, 0, 0])
      assertHookCalls(twoHooks, [0, 0, 0, 0, 0])

      viewRef.value = 'two'
      await nextTick()
      assertHookCalls(oneHooks, [1, 1, 1, 0, 1])
      assertHookCalls(twoHooks, [1, 1, 1, 0, 0])
    })

    async function assertAnonymous(include: boolean) {
      const oneBeforeMountHooks = vi.fn()
      const one = defineVaporComponent({
        name: 'one',
        setup() {
          onBeforeMount(() => oneBeforeMountHooks())
          return template(`one`)()
        },
      })

      const twoBeforeMountHooks = vi.fn()
      const two = defineVaporComponent({
        // anonymous
        setup() {
          onBeforeMount(() => twoBeforeMountHooks())
          return template(`two`)()
        },
      })

      const views: any = { one, two }
      const viewRef = ref('one')

      define({
        setup() {
          return createComponent(
            VaporKeepAlive,
            { include: () => (include ? 'one' : undefined) },
            {
              default: () => createDynamicComponent(() => views[viewRef.value]),
            },
          )
        },
      }).render()

      function assert(oneCreateCount: number, twoCreateCount: number) {
        expect(oneBeforeMountHooks.mock.calls.length).toBe(oneCreateCount)
        expect(twoBeforeMountHooks.mock.calls.length).toBe(twoCreateCount)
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

    test('should not cache anonymous component when include is specified', async () => {
      await assertAnonymous(true)
    })

    test('should cache anonymous components if include is not specified', async () => {
      await assertAnonymous(false)
    })

    test('should not destroy active instance when pruning cache', async () => {
      const unmounted = vi.fn()
      const Foo = defineVaporComponent({
        setup() {
          onUnmounted(() => unmounted())
          return template(`foo`)()
        },
      })

      const includeRef = ref(['foo'])
      define({
        setup() {
          return createComponent(
            VaporKeepAlive,
            { include: () => includeRef.value },
            {
              default: () => createDynamicComponent(() => Foo),
            },
          )
        },
      }).render()

      // condition: a render where a previous component is reused
      includeRef.value = ['foo', 'bar']
      await nextTick()
      includeRef.value = []
      await nextTick()
      expect(unmounted).not.toHaveBeenCalled()
    })

    test('should update re-activated component if props have changed', async () => {
      const Foo = defineVaporComponent({
        props: ['n'],
        setup(props) {
          const n0 = template(`<div> </div>`)() as any
          const x0 = child(n0) as any
          renderEffect(() => setText(x0, props.n))
          return n0
        },
      })

      const toggle = ref(true)
      const n = ref(0)
      const { html } = define({
        setup() {
          return createComponent(VaporKeepAlive, null, {
            default: () => {
              return createIf(
                () => toggle.value,
                () => createComponent(Foo, { n: () => n.value }),
              )
            },
          })
        },
      }).render()

      expect(html()).toBe(`<div>0</div><!--if-->`)

      toggle.value = false
      await nextTick()
      expect(html()).toBe(`<!--if-->`)

      n.value++
      await nextTick()
      toggle.value = true
      await nextTick()
      expect(html()).toBe(`<div>1</div><!--if-->`)
    })

    test('should isolate props between cached dynamic components', async () => {
      const fooCalls: Array<[number, number]> = []
      const Foo = compile(
        `<script setup vapor>
          import { watch } from 'vue'
          const calls = _data
          const props = defineProps(['n'])
          watch(
            () => props.n,
            (value, oldValue) => calls.push([value, oldValue]),
            { flush: 'sync' },
          )
        </script>
        <template><div>foo {{ props.n }}</div></template>`,
        fooCalls as any,
      )
      const Bar = compile(
        `<script setup vapor>
          const props = defineProps(['n'])
        </script>
        <template><div>bar {{ props.n }}</div></template>`,
        ref(),
      )
      const data = shallowRef({ current: Foo, n: 0 })
      const App = compile(
        `<script setup vapor>
          const data = _data
        </script>
        <template>
          <KeepAlive>
            <component :is="data.current" :n="data.n" />
          </KeepAlive>
        </template>`,
        data,
      )
      const { html } = define(App).render()

      expect(html()).toBe(`<div>foo 0</div><!--dynamic-component-->`)

      data.value = { current: Bar, n: 1 }
      await nextTick()
      expect(html()).toBe(`<div>bar 1</div><!--dynamic-component-->`)
      expect(fooCalls).toEqual([])

      data.value = { current: Foo, n: 2 }
      await nextTick()
      expect(html()).toBe(`<div>foo 2</div><!--dynamic-component-->`)
      expect(fooCalls).toEqual([[2, 0]])
    })

    test('should preserve raw prop source precedence across reactivation', async () => {
      const Child = compile(
        `<script setup vapor>
          const props = defineProps(['fooBar', 'stale', 'bar'])
        </script>
        <template><div>{{ props.fooBar }}|{{ props.stale }}|{{ props.bar }}</div></template>`,
        ref(),
      )
      const Other = compile(
        `<script setup vapor>
          defineProps(['fooBar', 'stale', 'bar'])
        </script>
        <template><div>other</div></template>`,
        ref(),
      )
      const current = shallowRef<VaporComponent>(Child)
      const data = reactive<{
        fooBar?: string
        stale?: string
        bar?: string
      }>({ fooBar: 'b', stale: 'stale' })
      const App = compile(
        `<script setup vapor>
          const current = _data.current
          const data = _data.data
        </script>
        <template>
          <KeepAlive>
            <component :is="current" foo-bar="a" v-bind="data" />
          </KeepAlive>
        </template>`,
        { current, data } as any,
      )

      const { html } = define(App).render()
      expect(html()).toBe(`<div>b|stale|</div><!--dynamic-component-->`)

      current.value = Other
      await nextTick()
      expect(html()).toBe(`<div>other</div><!--dynamic-component-->`)

      delete data.fooBar
      delete data.stale
      data.bar = 'bar'
      await nextTick()

      current.value = Child
      await nextTick()
      expect(html()).toBe(`<div>a||bar</div><!--dynamic-component-->`)
    })

    // #15228
    test('should not expose uncommitted props to a cached component', async () => {
      const watcherCalls: Array<[string, string]> = []
      const Hero = compile(
        `<script setup vapor>
          const props = defineProps({ item: { type: Object, required: true } })
        </script>
        <template><span>{{ props.item.id }}</span></template>`,
        ref(),
      )
      const Child = compile(
        `<script setup vapor>
          import { watch } from 'vue'
          const calls = _data
          const Hero = _components.Hero
          const props = defineProps({ item: { type: Object, required: true } })
          watch(
            () => props.item.id,
            (value, oldValue) => calls.push([value, oldValue]),
            { flush: 'sync' },
          )
        </script>
        <template><p>pane: {{ props.item.id }}</p><Hero :item="props.item" /></template>`,
        watcherCalls as any,
        { Hero },
      )
      const selected = ref<{ id: string } | undefined>({ id: 'A' })
      const App = compile(
        `<script setup vapor>
          const selected = _data
          const Child = _components.Child
        </script>
        <template>
          <KeepAlive>
            <Child v-if="selected" :item="selected" />
          </KeepAlive>
        </template>`,
        selected,
        { Child },
      )
      const { html } = define(App).render()

      expect(html()).toBe(`<p>pane: A</p><span>A</span><!--if-->`)

      selected.value = undefined
      await nextTick()
      expect(html()).toBe(`<!--if-->`)
      expect(watcherCalls).toEqual([])

      selected.value = { id: 'B' }
      await nextTick()
      expect(html()).toBe(`<p>pane: B</p><span>B</span><!--if-->`)
      expect(watcherCalls).toEqual([['B', 'A']])
      expect('type check failed for prop "item"').not.toHaveBeenWarned()
    })

    test('should preserve props when an async component resolves while deactivated', async () => {
      let resolve!: (comp: VaporComponent) => void
      const AsyncChild = defineVaporAsyncComponent(
        () => new Promise<VaporComponent>(r => (resolve = r)),
      )
      const Child = compile(
        `<script setup vapor>
          const props = defineProps({ item: { type: Object, required: true } })
        </script>
        <template><p>{{ props.item.id }}</p></template>`,
        ref(),
      )
      const selected = ref<{ id: string } | undefined>({ id: 'A' })
      const App = compile(
        `<script setup vapor>
          const selected = _data
          const AsyncChild = _components.AsyncChild
        </script>
        <template>
          <KeepAlive>
            <AsyncChild v-if="selected" :item="selected" />
          </KeepAlive>
        </template>`,
        selected,
        { AsyncChild },
      )
      const { html } = define(App).render()

      selected.value = undefined
      await nextTick()
      resolve(Child)
      await timeout()
      expect(html()).toBe(`<!--if-->`)
      expect('type check failed for prop "item"').not.toHaveBeenWarned()

      selected.value = { id: 'B' }
      await nextTick()
      expect(html()).toBe(`<p>B</p><!--async component--><!--if-->`)
    })
  })

  test('should work with async component', async () => {
    let resolve: (comp: VaporComponent) => void
    const AsyncComp = defineVaporAsyncComponent(
      () =>
        new Promise(r => {
          resolve = r as any
        }),
    )

    const toggle = ref(true)
    const instanceRef = ref<any>(null)
    const { html } = define({
      setup() {
        const setRef = createTemplateRefSetter()
        return createComponent(
          VaporKeepAlive,
          { include: () => 'Foo' },
          {
            default: () => {
              return createIf(
                () => toggle.value,
                () => {
                  const n0 = createComponent(AsyncComp)
                  setRef(n0, instanceRef)
                  return n0
                },
              )
            },
          },
        )
      },
    }).render()

    expect(html()).toBe(`<!--async component--><!--if-->`)

    resolve!(
      defineVaporComponent({
        name: 'Foo',
        setup(_, { expose }) {
          const count = ref(0)
          expose({
            inc: () => {
              count.value++
            },
          })

          const n0 = template(`<p> </p>`)() as any
          const x0 = child(n0) as any
          renderEffect(() => {
            setText(x0, String(count.value))
          })
          return n0
        },
      }),
    )

    await timeout()
    // resolved
    expect(html()).toBe(`<p>0</p><!--async component--><!--if-->`)

    // change state + toggle out
    instanceRef.value.inc()
    toggle.value = false
    await nextTick()
    expect(html()).toBe('<!--if-->')

    // toggle in, state should be maintained
    toggle.value = true
    await nextTick()
    expect(html()).toBe('<p>1</p><!--async component--><!--if-->')

    toggle.value = false
    await nextTick()
    expect(html()).toBe('<!--if-->')
  })

  test('should preserve errored async component state across KeepAlive reactivation', async () => {
    let reject: (e: Error) => void
    const loader = vi.fn(
      () =>
        new Promise<VaporComponent>((_resolve, _reject) => {
          reject = _reject
        }),
    )
    const AsyncComp = defineVaporAsyncComponent({
      loader,
      errorComponent: (props: { error: Error }) =>
        template(props.error.message)(),
    })

    const toggle = ref(true)
    const { app, mount, html } = define({
      setup() {
        return createComponent(VaporKeepAlive, null, {
          default: () =>
            createIf(
              () => toggle.value,
              () => createComponent(AsyncComp),
            ),
        })
      },
    }).create()

    const handler = vi.fn()
    app.config.errorHandler = handler
    mount()

    expect(html()).toBe('<!--async component--><!--if-->')
    expect(loader).toHaveBeenCalledTimes(1)

    const err = new Error('errored out')
    reject!(err)
    await timeout()
    expect(handler).toHaveBeenCalled()
    expect(html()).toBe('errored out<!--async component--><!--if-->')

    toggle.value = false
    await nextTick()
    expect(html()).toBe('<!--if-->')

    toggle.value = true
    await nextTick()
    expect(html()).toBe('errored out<!--async component--><!--if-->')
    expect(loader).toHaveBeenCalledTimes(1)
  })

  test('should preserve timed out async component state across KeepAlive reactivation', async () => {
    const loader = vi.fn(
      () =>
        new Promise<VaporComponent>(() => {
          // keep pending
        }),
    )
    const AsyncComp = defineVaporAsyncComponent({
      loader,
      timeout: 1,
      errorComponent: () => template('timed out')(),
    })

    const toggle = ref(true)
    const { app, mount, html } = define({
      setup() {
        return createComponent(VaporKeepAlive, null, {
          default: () =>
            createIf(
              () => toggle.value,
              () => createComponent(AsyncComp),
            ),
        })
      },
    }).create()

    const handler = vi.fn()
    app.config.errorHandler = handler
    mount()

    expect(html()).toBe('<!--async component--><!--if-->')
    expect(loader).toHaveBeenCalledTimes(1)

    await timeout(1)
    expect(handler).toHaveBeenCalled()
    expect(html()).toBe('timed out<!--async component--><!--if-->')

    toggle.value = false
    await nextTick()
    expect(html()).toBe('<!--if-->')

    toggle.value = true
    await nextTick()
    expect(html()).toBe('timed out<!--async component--><!--if-->')
    expect(loader).toHaveBeenCalledTimes(1)
  })

  test('should preserve timeout state when async component times out while deactivated in KeepAlive', async () => {
    const loader = vi.fn(
      () =>
        new Promise<VaporComponent>(() => {
          // keep pending
        }),
    )
    const AsyncComp = defineVaporAsyncComponent({
      loader,
      timeout: 1,
      errorComponent: () => template('timed out')(),
    })

    const toggle = ref(true)
    const { app, mount, html } = define({
      setup() {
        return createComponent(VaporKeepAlive, null, {
          default: () =>
            createIf(
              () => toggle.value,
              () => createComponent(AsyncComp),
            ),
        })
      },
    }).create()

    const handler = vi.fn()
    app.config.errorHandler = handler
    mount()

    expect(html()).toBe('<!--async component--><!--if-->')
    expect(loader).toHaveBeenCalledTimes(1)

    toggle.value = false
    await nextTick()
    expect(html()).toBe('<!--if-->')

    await timeout(1)
    await nextTick()
    expect(handler).toHaveBeenCalled()

    toggle.value = true
    await nextTick()
    expect(html()).toBe('timed out<!--async component--><!--if-->')
    expect(loader).toHaveBeenCalledTimes(1)
  })

  test('should update to resolved state when timed out async component resolves while deactivated in KeepAlive', async () => {
    let resolve: (comp: VaporComponent) => void
    const loader = vi.fn(
      () =>
        new Promise<VaporComponent>(_resolve => {
          resolve = _resolve
        }),
    )
    const AsyncComp = defineVaporAsyncComponent({
      loader,
      timeout: 1,
      errorComponent: () => template('timed out')(),
    })

    const toggle = ref(true)
    const { app, mount, html } = define({
      setup() {
        return createComponent(VaporKeepAlive, null, {
          default: () =>
            createIf(
              () => toggle.value,
              () => createComponent(AsyncComp),
            ),
        })
      },
    }).create()

    const handler = vi.fn()
    app.config.errorHandler = handler
    mount()

    expect(html()).toBe('<!--async component--><!--if-->')
    expect(loader).toHaveBeenCalledTimes(1)

    toggle.value = false
    await nextTick()
    expect(html()).toBe('<!--if-->')

    await timeout(1)
    await nextTick()
    expect(handler).toHaveBeenCalled()

    resolve!(
      defineVaporComponent({
        name: 'ResolvedAfterTimeout',
        setup() {
          return template('resolved')()
        },
      }),
    )
    await timeout()
    await nextTick()

    toggle.value = true
    await nextTick()
    expect(html()).toBe('resolved<!--async component--><!--if-->')
    expect(loader).toHaveBeenCalledTimes(1)
  })

  test('should preserve async retry progress when component resolves while deactivated in KeepAlive', async () => {
    let loaderCallCount = 0
    let resolve: (comp: VaporComponent) => void
    let reject: (e: Error) => void

    const AsyncComp = defineVaporAsyncComponent({
      loader: () => {
        loaderCallCount++
        return new Promise<VaporComponent>((_resolve, _reject) => {
          resolve = _resolve
          reject = _reject
        })
      },
      onError(error, retry, fail) {
        if (error.message === 'retry me') {
          retry()
        } else {
          fail()
        }
      },
    })

    const toggle = ref(true)
    const { app, mount, html } = define({
      setup() {
        return createComponent(VaporKeepAlive, null, {
          default: () =>
            createIf(
              () => toggle.value,
              () => createComponent(AsyncComp),
            ),
        })
      },
    }).create()

    const handler = vi.fn()
    app.config.errorHandler = handler
    mount()

    expect(html()).toBe('<!--async component--><!--if-->')
    expect(loaderCallCount).toBe(1)

    reject!(new Error('retry me'))
    await timeout()
    expect(handler).not.toHaveBeenCalled()
    expect(loaderCallCount).toBe(2)

    toggle.value = false
    await nextTick()
    expect(html()).toBe('<!--if-->')

    resolve!(
      defineVaporComponent({
        name: 'ResolvedAfterRetry',
        setup() {
          return template('resolved')()
        },
      }),
    )
    await timeout()
    await nextTick()

    toggle.value = true
    await nextTick()
    expect(html()).toBe('resolved<!--async component--><!--if-->')
    expect(loaderCallCount).toBe(2)
  })

  test('should cache resolved async component by include name after retry resolves while deactivated', async () => {
    let loaderCallCount = 0
    let resolve: (comp: VaporComponent) => void
    let reject: (e: Error) => void

    const AsyncComp = defineVaporAsyncComponent({
      loader: () => {
        loaderCallCount++
        return new Promise<VaporComponent>((_resolve, _reject) => {
          resolve = _resolve
          reject = _reject
        })
      },
      onError(error, retry, fail) {
        if (error.message === 'retry me') {
          retry()
        } else {
          fail()
        }
      },
    })

    const toggle = ref(true)
    const instanceRef = ref<any>(null)
    const { app, mount, html } = define({
      setup() {
        const setRef = createTemplateRefSetter()
        return createComponent(
          VaporKeepAlive,
          { include: () => 'Foo' },
          {
            default: () =>
              createIf(
                () => toggle.value,
                () => {
                  const comp = createComponent(AsyncComp)
                  setRef(comp, instanceRef)
                  return comp
                },
              ),
          },
        )
      },
    }).create()

    const handler = vi.fn()
    app.config.errorHandler = handler
    mount()

    expect(html()).toBe('<!--async component--><!--if-->')
    expect(loaderCallCount).toBe(1)

    reject!(new Error('retry me'))
    await timeout()
    expect(handler).not.toHaveBeenCalled()
    expect(loaderCallCount).toBe(2)

    toggle.value = false
    await nextTick()
    expect(html()).toBe('<!--if-->')

    resolve!(
      defineVaporComponent({
        name: 'Foo',
        setup(_, { expose }) {
          const count = ref(0)
          expose({
            inc: () => {
              count.value++
            },
          })
          const n0 = template('<p> </p>')() as any
          const x0 = child(n0) as any
          renderEffect(() => {
            setText(x0, String(count.value))
          })
          return n0
        },
      }),
    )
    await timeout()
    await nextTick()

    toggle.value = true
    await nextTick()
    expect(html()).toBe('<p>0</p><!--if-->')
    expect(loaderCallCount).toBe(2)

    instanceRef.value.inc()
    await nextTick()
    expect(html()).toBe('<p>1</p><!--if-->')

    toggle.value = false
    await nextTick()
    expect(html()).toBe('<!--if-->')

    toggle.value = true
    await nextTick()
    expect(html()).toBe('<p>1</p><!--if-->')
    expect(loaderCallCount).toBe(2)
  })

  test('should preserve loading state across KeepAlive reactivation', async () => {
    const loader = vi.fn(
      () =>
        new Promise<VaporComponent>(() => {
          // keep pending
        }),
    )
    const AsyncComp = defineVaporAsyncComponent({
      loader,
      loadingComponent: () => template('loading')(),
      delay: 0,
    })

    const toggle = ref(true)
    const { mount, html } = define({
      setup() {
        return createComponent(VaporKeepAlive, null, {
          default: () =>
            createIf(
              () => toggle.value,
              () => createComponent(AsyncComp),
            ),
        })
      },
    }).create()

    mount()

    expect(html()).toBe('loading<!--async component--><!--if-->')
    expect(loader).toHaveBeenCalledTimes(1)

    toggle.value = false
    await nextTick()
    expect(html()).toBe('<!--if-->')

    toggle.value = true
    await nextTick()
    expect(html()).toBe('loading<!--async component--><!--if-->')
    expect(loader).toHaveBeenCalledTimes(1)
  })

  test('should not cache resolved async component by exclude name after resolving while deactivated', async () => {
    let resolve: (comp: VaporComponent) => void
    const loader = vi.fn(
      () =>
        new Promise<VaporComponent>(_resolve => {
          resolve = _resolve
        }),
    )
    const AsyncComp = defineVaporAsyncComponent(loader)

    const toggle = ref(true)
    const instanceRef = ref<any>(null)
    const { mount, html } = define({
      setup() {
        const setRef = createTemplateRefSetter()
        return createComponent(
          VaporKeepAlive,
          { exclude: () => 'Foo' },
          {
            default: () =>
              createIf(
                () => toggle.value,
                () => {
                  const comp = createComponent(AsyncComp)
                  setRef(comp, instanceRef)
                  return comp
                },
              ),
          },
        )
      },
    }).create()

    mount()

    expect(html()).toBe('<!--async component--><!--if-->')
    expect(loader).toHaveBeenCalledTimes(1)

    toggle.value = false
    await nextTick()
    expect(html()).toBe('<!--if-->')

    resolve!(
      defineVaporComponent({
        name: 'Foo',
        setup(_, { expose }) {
          const count = ref(0)
          expose({
            inc: () => {
              count.value++
            },
          })
          const n0 = template('<p> </p>')() as any
          const x0 = child(n0) as any
          renderEffect(() => {
            setText(x0, String(count.value))
          })
          return n0
        },
      }),
    )
    await timeout()
    await nextTick()

    // the offscreen wrapper was pruned when it resolved to an excluded name:
    // re-entering creates the resolved component itself
    toggle.value = true
    await nextTick()
    expect(html()).toBe('<p>0</p><!--if-->')
    expect(loader).toHaveBeenCalledTimes(1)

    instanceRef.value.inc()
    await nextTick()
    expect(html()).toBe('<p>1</p><!--if-->')

    toggle.value = false
    await nextTick()
    expect(html()).toBe('<!--if-->')

    toggle.value = true
    await nextTick()
    expect(html()).toBe('<p>0</p><!--if-->')
    expect(loader).toHaveBeenCalledTimes(1)
  })

  test('should not cache resolved async component by exclude name after retry resolves while deactivated', async () => {
    let loaderCallCount = 0
    let resolve: (comp: VaporComponent) => void
    let reject: (e: Error) => void

    const AsyncComp = defineVaporAsyncComponent({
      loader: () => {
        loaderCallCount++
        return new Promise<VaporComponent>((_resolve, _reject) => {
          resolve = _resolve
          reject = _reject
        })
      },
      onError(error, retry, fail) {
        if (error.message === 'retry me') {
          retry()
        } else {
          fail()
        }
      },
    })

    const toggle = ref(true)
    const instanceRef = ref<any>(null)
    const { app, mount, html } = define({
      setup() {
        const setRef = createTemplateRefSetter()
        return createComponent(
          VaporKeepAlive,
          { exclude: () => 'Foo' },
          {
            default: () =>
              createIf(
                () => toggle.value,
                () => {
                  const comp = createComponent(AsyncComp)
                  setRef(comp, instanceRef)
                  return comp
                },
              ),
          },
        )
      },
    }).create()

    const handler = vi.fn()
    app.config.errorHandler = handler
    mount()

    expect(html()).toBe('<!--async component--><!--if-->')
    expect(loaderCallCount).toBe(1)

    reject!(new Error('retry me'))
    await timeout()
    expect(handler).not.toHaveBeenCalled()
    expect(loaderCallCount).toBe(2)

    toggle.value = false
    await nextTick()
    expect(html()).toBe('<!--if-->')

    resolve!(
      defineVaporComponent({
        name: 'Foo',
        setup(_, { expose }) {
          const count = ref(0)
          expose({
            inc: () => {
              count.value++
            },
          })
          const n0 = template('<p> </p>')() as any
          const x0 = child(n0) as any
          renderEffect(() => {
            setText(x0, String(count.value))
          })
          return n0
        },
      }),
    )
    await timeout()
    await nextTick()

    // the offscreen wrapper was pruned when it resolved to an excluded name:
    // re-entering creates the resolved component itself
    toggle.value = true
    await nextTick()
    expect(html()).toBe('<p>0</p><!--if-->')
    expect(loaderCallCount).toBe(2)

    instanceRef.value.inc()
    await nextTick()
    expect(html()).toBe('<p>1</p><!--if-->')

    toggle.value = false
    await nextTick()
    expect(html()).toBe('<!--if-->')

    toggle.value = true
    await nextTick()
    expect(html()).toBe('<p>0</p><!--if-->')
    expect(loaderCallCount).toBe(2)
  })

  test('should not cache async component when resolved name does not match include', async () => {
    let resolve: (comp: VaporComponent) => void
    const AsyncComp = defineVaporAsyncComponent(
      () =>
        new Promise(r => {
          resolve = r as any
        }),
    )

    const mounted = vi.fn()
    const unmounted = vi.fn()
    const activated = vi.fn()
    const deactivated = vi.fn()

    const toggle = ref(true)
    const { html } = define({
      setup() {
        return createComponent(
          VaporKeepAlive,
          // include only 'SomeOtherName', not 'Bar'
          { include: () => 'SomeOtherName' },
          {
            default: () => {
              return createIf(
                () => toggle.value,
                () => createComponent(AsyncComp),
              )
            },
          },
        )
      },
    }).render()

    expect(html()).toBe(`<!--async component--><!--if-->`)

    // Resolve with name 'Bar' which doesn't match include 'SomeOtherName'
    resolve!(
      defineVaporComponent({
        name: 'Bar',
        setup() {
          onMounted(mounted)
          onUnmounted(unmounted)
          onActivated(activated)
          onDeactivated(deactivated)
          return template(`<div>Bar</div>`)()
        },
      }),
    )

    await timeout()
    expect(html()).toBe(`<div>Bar</div><!--async component--><!--if-->`)
    expect(mounted).toHaveBeenCalledTimes(1)
    // Should NOT call activated because it doesn't match include
    expect(activated).toHaveBeenCalledTimes(0)

    // Toggle off - should unmount, NOT deactivate (because not cached)
    toggle.value = false
    await nextTick()
    expect(html()).toBe('<!--if-->')
    expect(unmounted).toHaveBeenCalledTimes(1)
    expect(deactivated).toHaveBeenCalledTimes(0)

    // Toggle on - should remount, NOT activate from cache
    toggle.value = true
    await nextTick()
    expect(html()).toBe(`<div>Bar</div><!--if-->`)
    expect(mounted).toHaveBeenCalledTimes(2) // Should be called again
    expect(activated).toHaveBeenCalledTimes(0)
  })

  test('should not prune cached async component when its resolved name still matches include', async () => {
    let resolve: (comp: VaporComponent) => void
    const AsyncComp = defineVaporAsyncComponent(
      () =>
        new Promise(r => {
          resolve = r as any
        }),
    )

    const include = ref('Foo')
    const toggle = ref(true)
    const { html, instance } = define({
      setup() {
        return createComponent(
          VaporKeepAlive,
          { include: () => include.value },
          {
            default: () => {
              return createIf(
                () => toggle.value,
                () => createComponent(AsyncComp),
              )
            },
          },
        )
      },
    }).render()

    resolve!(
      defineVaporComponent({
        name: 'Foo',
        setup() {
          return template(`<div>Foo</div>`)()
        },
      }),
    )
    await timeout()
    expect(html()).toBe(`<div>Foo</div><!--async component--><!--if-->`)

    toggle.value = false
    await nextTick()
    expect(html()).toBe('<!--if-->')

    const keepAliveInstance = instance!.block as any
    const cache = keepAliveInstance.__v_cache as Map<any, any>
    expect(cache.size).toBe(1)

    include.value = 'Foo,Bar'
    await nextTick()
    expect(cache.size).toBe(1)
  })

  test('should prune cached async component when its resolved name no longer matches include', async () => {
    let resolve: (comp: VaporComponent) => void
    const AsyncComp = defineVaporAsyncComponent(
      () =>
        new Promise(r => {
          resolve = r as any
        }),
    )

    const include = ref('Foo')
    const toggle = ref(true)
    const { html, instance } = define({
      setup() {
        return createComponent(
          VaporKeepAlive,
          { include: () => include.value },
          {
            default: () => {
              return createIf(
                () => toggle.value,
                () => createComponent(AsyncComp),
              )
            },
          },
        )
      },
    }).render()

    resolve!(
      defineVaporComponent({
        name: 'Foo',
        setup() {
          return template(`<div>Foo</div>`)()
        },
      }),
    )
    await timeout()
    expect(html()).toBe(`<div>Foo</div><!--async component--><!--if-->`)

    toggle.value = false
    await nextTick()
    expect(html()).toBe('<!--if-->')

    const keepAliveInstance = instance!.block as any
    const cache = keepAliveInstance.__v_cache as Map<any, any>
    expect(cache.size).toBe(1)

    // 'Foo' no longer matches include 'Bar', should be pruned
    include.value = 'Bar'
    await nextTick()
    expect(cache.size).toBe(0)
  })

  test('should stop branch scope when cache entry is pruned', async () => {
    const One = defineVaporComponent({
      name: 'One',
      setup() {
        return template('<div>one</div>')()
      },
    })

    const Two = defineVaporComponent({
      name: 'Two',
      setup() {
        return template('<div>two</div>')()
      },
    })

    const include = ref('One,Two')
    const toggle = ref(true)
    const { html, instance } = define({
      setup() {
        return createComponent(
          VaporKeepAlive,
          { include: () => include.value },
          {
            default: () =>
              createIf(
                () => toggle.value,
                () => createComponent(One),
                () => createComponent(Two),
              ),
          },
        )
      },
    }).render()

    const keepAliveInstance = instance!.block as any
    const keptAliveScopes = keepAliveInstance.__v_keptAliveScopes as Map<
      any,
      any
    >

    expect(html()).toBe('<div>one</div><!--if-->')

    // deactivate One → branch scope retained in keptAliveScopes
    toggle.value = false
    await nextTick()
    expect(html()).toBe('<div>two</div><!--if-->')
    expect(keptAliveScopes.size).toBe(1)

    // prune One from cache → keptAliveScopes should also be cleaned up
    include.value = 'Two'
    await nextTick()
    expect(keptAliveScopes.size).toBe(0)
  })

  test('should stop branch scope when cache entry is pruned (keyed branches)', async () => {
    const mountedA = vi.fn()
    const mountedB = vi.fn()

    const Comp = defineVaporComponent({
      name: 'Comp',
      props: ['id'],
      setup(props: any) {
        onMounted(() => {
          if (props.id === 'a') {
            mountedA()
          } else {
            mountedB()
          }
        })
        return template('<div></div>')()
      },
    })

    const exclude = ref('')
    const toggle = ref(true)
    const { html, instance } = define({
      setup() {
        return createComponent(
          VaporKeepAlive,
          { exclude: () => exclude.value },
          {
            default: () =>
              // index=0 makes this a keyed DynamicFragment
              createIf(
                () => toggle.value,
                () => createComponent(Comp, { id: () => 'a' }),
                () => createComponent(Comp, { id: () => 'b' }),
                ifFlags(singleRootIfElse, false, 0),
              ),
          },
        )
      },
    }).render()

    const keepAliveInstance = instance!.block as any
    const cache = keepAliveInstance.__v_cache as Map<any, any>
    const keptAliveScopes = keepAliveInstance.__v_keptAliveScopes as Map<
      any,
      any
    >

    expect(html()).toBe('<div></div><!--if-->')

    // switch from branch A to branch B
    toggle.value = false
    await nextTick()

    // both branches should be independently cached
    expect(cache.size).toBe(2)
    expect(mountedA).toHaveBeenCalledTimes(1)
    expect(mountedB).toHaveBeenCalledTimes(1)

    // switch back to branch A
    toggle.value = true
    await nextTick()
    expect(cache.size).toBe(2)
    expect(mountedA).toHaveBeenCalledTimes(1)
    expect(mountedB).toHaveBeenCalledTimes(1)

    // prune by excluding Comp — all entries should be cleaned
    exclude.value = 'Comp'
    await nextTick()
    expect(cache.size).toBe(0)
    expect(keptAliveScopes.size).toBe(0)
  })

  test('should use live keyed branch when tearing down KeepAlive after same-tick switch', async () => {
    const show = ref(true)
    const toggle = ref(true)
    let keepAlive: any
    const deactivatedA = vi.fn()
    const deactivatedB = vi.fn()
    const unmountedA = vi.fn()

    const Comp = defineVaporComponent({
      name: 'Comp',
      props: ['id'],
      setup(props: any) {
        const n0 = template('<div> </div>')() as any
        const n1 = child(n0) as any
        onBeforeMount(() => {
          if (props.id === 'b') {
            show.value = false
          }
        })
        onDeactivated(() => {
          if (props.id === 'a') {
            deactivatedA()
          } else {
            deactivatedB()
          }
        })
        onUnmounted(() => {
          if (props.id === 'a') {
            unmountedA()
          }
        })
        renderEffect(() => setText(n1, props.id))
        return n0
      },
    })

    define({
      setup() {
        return createIf(
          () => show.value,
          () => {
            keepAlive = createComponent(VaporKeepAlive, null, {
              default: () =>
                createIf(
                  () => toggle.value,
                  () => createComponent(Comp, { id: () => 'a' }),
                  () => createComponent(Comp, { id: () => 'b' }),
                  ifFlags(singleRootIfElse, false, 0),
                ),
            })
            return keepAlive
          },
        )
      },
    }).render()

    await nextTick()

    toggle.value = false
    await nextTick()

    expect(show.value).toBe(false)
    expect(deactivatedA).toHaveBeenCalledTimes(1)
    expect(unmountedA).toHaveBeenCalledTimes(1)
    expect(deactivatedB).toHaveBeenCalledTimes(1)
    expect(keepAlive.ctx.getStorageContainer().innerHTML).toBe('')
  })

  test('should not retain cached keyed branch when current branch is unresolved async during KeepAlive teardown', async () => {
    const show = ref(true)
    const toggle = ref(true)
    let keepAlive: any
    const deactivatedA = vi.fn()
    const unmountedA = vi.fn()

    const AsyncComp = defineVaporAsyncComponent(
      () =>
        new Promise(() => {
          // keep unresolved
        }),
    )

    const Comp = defineVaporComponent({
      name: 'Comp',
      props: ['id'],
      setup(props: any) {
        const n0 = template('<div> </div>')() as any
        const n1 = child(n0) as any
        onDeactivated(() => {
          if (props.id === 'a') {
            deactivatedA()
          }
        })
        onUnmounted(() => {
          if (props.id === 'a') {
            unmountedA()
          }
        })
        renderEffect(() => setText(n1, props.id))
        return n0
      },
    })

    define({
      setup() {
        return createIf(
          () => show.value,
          () => {
            keepAlive = createComponent(VaporKeepAlive, null, {
              default: () =>
                createIf(
                  () => toggle.value,
                  () => createComponent(Comp, { id: () => 'a' }),
                  () => createComponent(AsyncComp),
                  ifFlags(singleRootIfElse, false, 0),
                ),
            })
            return keepAlive
          },
        )
      },
    }).render()

    await nextTick()

    toggle.value = false
    await nextTick()

    expect(deactivatedA).toHaveBeenCalledTimes(1)
    expect(unmountedA).toHaveBeenCalledTimes(0)

    show.value = false
    await nextTick()

    expect(unmountedA).toHaveBeenCalledTimes(1)
    expect(keepAlive.ctx.getStorageContainer().innerHTML).toBe('')
  })

  test('should recreate cached entry while preserving branch cache key after max prunes keyed branch entry', async () => {
    const Comp = defineVaporComponent({
      name: 'Comp',
      props: ['id'],
      setup() {
        return template('<div></div>')()
      },
    })

    const toggle = ref(true)
    const { instance } = define({
      setup() {
        return createComponent(
          VaporKeepAlive,
          { max: () => 1 },
          {
            default: () =>
              // index=0 makes this a keyed DynamicFragment
              createIf(
                () => toggle.value,
                () => createComponent(Comp, { id: () => 'a' }),
                () => createComponent(Comp, { id: () => 'b' }),
                ifFlags(singleRootIfElse, false, 0),
              ),
          },
        )
      },
    }).render()

    const keepAliveInstance = instance!.block as any
    const cache = keepAliveInstance.__v_cache as Map<any, any>

    await nextTick()
    expect(cache.size).toBe(1)
    const keyA1 = Array.from(cache.keys())[0]
    const cachedA1 = cache.get(keyA1)

    toggle.value = false
    await nextTick()
    expect(cache.size).toBe(1)
    const keyB = Array.from(cache.keys())[0]
    expect(keyB).not.toBe(keyA1)

    toggle.value = true
    await nextTick()
    expect(cache.size).toBe(1)
    const keyA2 = Array.from(cache.keys())[0]
    const cachedA2 = cache.get(keyA2)

    expect(keyA2).toBe(keyA1)
    expect(cachedA2).not.toBe(cachedA1)
  })

  test('should recreate cached entry while preserving branch cache key after KeepAlive hmr rerender', async () => {
    const Comp = defineVaporComponent({
      name: 'Comp',
      props: ['id'],
      setup() {
        return template('<div></div>')()
      },
    })

    const toggle = ref(true)
    const { instance } = define({
      render() {
        return createComponent(VaporKeepAlive, null, {
          default: () =>
            createIf(
              () => toggle.value,
              () => createComponent(Comp, { id: () => 'a' }),
              () => createComponent(Comp, { id: () => 'b' }),
              ifFlags(singleRootIfElse, false, 0),
            ),
        })
      },
    }).render()

    const keepAliveInstance = instance!.block as any
    const cache = keepAliveInstance.__v_cache as Map<any, any>

    await nextTick()
    expect(cache.size).toBe(1)
    const keyA1 = Array.from(cache.keys())[0]
    const cachedA1 = cache.get(keyA1)

    keepAliveInstance.hmrRerender!()
    await nextTick()

    // the rerender goes through the parent, replacing the KeepAlive instance
    const newKeepAliveInstance = instance!.block as any
    expect(newKeepAliveInstance).not.toBe(keepAliveInstance)
    const newCache = newKeepAliveInstance.__v_cache as Map<any, any>
    expect(newCache.size).toBe(1)
    const keyA2 = Array.from(newCache.keys())[0]
    const cachedA2 = newCache.get(keyA2)
    expect(keyA2).toBe(keyA1)
    expect(cachedA2).not.toBe(cachedA1)
  })

  test('should not create cache entries for uncached keyed branches', async () => {
    const Comp = defineVaporComponent({
      name: 'Comp',
      setup() {
        return template('<div></div>')()
      },
    })

    const include = ref('OtherComp')
    const routeKey = ref('a')
    const { instance } = define({
      setup() {
        return createComponent(
          VaporKeepAlive,
          { include: () => include.value },
          {
            default: () =>
              createKeyedFragment(
                () => routeKey.value,
                () => createComponent(Comp),
              ),
          },
        )
      },
    }).render()

    const keepAliveInstance = instance!.block as any
    const cache = keepAliveInstance.__v_cache as Map<any, any>
    const keptAliveScopes = keepAliveInstance.__v_keptAliveScopes as Map<
      any,
      any
    >

    await nextTick()
    expect(cache.size).toBe(0)
    expect(keptAliveScopes.size).toBe(0)

    routeKey.value = 'b'
    await nextTick()
    expect(cache.size).toBe(0)
    expect(keptAliveScopes.size).toBe(0)

    routeKey.value = 'c'
    await nextTick()
    expect(cache.size).toBe(0)
    expect(keptAliveScopes.size).toBe(0)
  })

  test('should cache keyed branches with falsy key (0)', async () => {
    const mountedZero = vi.fn()
    const mountedOne = vi.fn()
    const unmountedZero = vi.fn()
    const unmountedOne = vi.fn()

    const Comp = defineVaporComponent({
      name: 'Comp',
      props: ['id'],
      setup(props: any) {
        onMounted(() => {
          if (props.id === 0) {
            mountedZero()
          } else {
            mountedOne()
          }
        })
        onUnmounted(() => {
          if (props.id === 0) {
            unmountedZero()
          } else {
            unmountedOne()
          }
        })
        const n0 = template('<div> </div>')() as any
        const n1 = child(n0) as any
        renderEffect(() => setText(n1, String(props.id)))
        return n0
      },
    })

    const routeKey = ref(0)
    const { instance } = define({
      setup() {
        return createComponent(VaporKeepAlive, null, {
          default: () =>
            createKeyedFragment(
              () => routeKey.value,
              () => createComponent(Comp, { id: () => routeKey.value }),
            ),
        })
      },
    }).render()

    const keepAliveInstance = instance!.block as any
    const cache = keepAliveInstance.__v_cache as Map<any, any>
    const keptAliveScopes = keepAliveInstance.__v_keptAliveScopes as Map<
      any,
      any
    >

    await nextTick()
    expect(cache.size).toBe(1)
    expect(cache.has(0)).toBe(true)
    expect(mountedZero).toHaveBeenCalledTimes(1)

    routeKey.value = 1
    await nextTick()
    expect(cache.size).toBe(2)
    expect(cache.has(0)).toBe(true)
    expect(cache.has(1)).toBe(true)
    // key=0 should still retain branch scope in KeepAlive bookkeeping
    // (regression guard for falsy cache key handling)
    expect(keptAliveScopes.has(0)).toBe(true)
    expect(mountedOne).toHaveBeenCalledTimes(1)
    expect(unmountedZero).toHaveBeenCalledTimes(0)

    routeKey.value = 0
    await nextTick()
    expect(mountedZero).toHaveBeenCalledTimes(1)
    expect(unmountedZero).toHaveBeenCalledTimes(0)

    routeKey.value = 1
    await nextTick()
    expect(mountedOne).toHaveBeenCalledTimes(1)
    expect(unmountedOne).toHaveBeenCalledTimes(0)
  })

  test('handle error in async onActivated', async () => {
    const err = new Error('foo')
    const handler = vi.fn()
    const Child = defineVaporComponent({
      setup() {
        onActivated(async () => {
          throw err
        })

        return template(`<span></span>`)()
      },
    })

    const { app } = define({
      setup() {
        return createComponent(VaporKeepAlive, null, {
          default: () => createComponent(Child),
        })
      },
    }).create()

    app.config.errorHandler = handler
    app.mount(document.createElement('div'))

    await nextTick()
    expect(handler).toHaveBeenCalledTimes(1)
  })

  test('should avoid unmount later included components', async () => {
    const unmountedA = vi.fn()
    const mountedA = vi.fn()
    const activatedA = vi.fn()
    const deactivatedA = vi.fn()
    const unmountedB = vi.fn()
    const mountedB = vi.fn()

    const A = defineVaporComponent({
      name: 'A',
      setup() {
        onMounted(mountedA)
        onUnmounted(unmountedA)
        onActivated(activatedA)
        onDeactivated(deactivatedA)
        return template(`<div>A</div>`)()
      },
    })

    const B = defineVaporComponent({
      name: 'B',
      setup() {
        onMounted(mountedB)
        onUnmounted(unmountedB)
        return template(`<div>B</div>`)()
      },
    })

    const include = reactive<string[]>([])
    const current = shallowRef(A)
    const { html } = define({
      setup() {
        return createComponent(
          VaporKeepAlive,
          { include: () => include },
          {
            default: () => createDynamicComponent(() => current.value),
          },
        )
      },
    }).render()

    expect(html()).toBe(`<div>A</div><!--dynamic-component-->`)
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
    expect(html()).toBe(`<div>B</div><!--dynamic-component-->`)
    expect(mountedA).toHaveBeenCalledTimes(1)
    expect(unmountedA).toHaveBeenCalledTimes(0)
    expect(activatedA).toHaveBeenCalledTimes(0)
    expect(deactivatedA).toHaveBeenCalledTimes(1)
    expect(mountedB).toHaveBeenCalledTimes(1)
    expect(unmountedB).toHaveBeenCalledTimes(0)
  })

  test('remove component from include then switching child', async () => {
    const About = defineVaporComponent({
      name: 'About',
      setup() {
        return template(`<h1>About</h1>`)()
      },
    })
    const mountedHome = vi.fn()
    const unmountedHome = vi.fn()
    const activatedHome = vi.fn()
    const deactivatedHome = vi.fn()

    const Home = defineVaporComponent({
      name: 'Home',
      setup() {
        onMounted(mountedHome)
        onUnmounted(unmountedHome)
        onDeactivated(deactivatedHome)
        onActivated(activatedHome)
        return template(`<h1>Home</h1>`)()
      },
    })

    const activeViewName = ref('Home')
    const cacheList = reactive(['Home'])

    define({
      setup() {
        return createComponent(
          VaporKeepAlive,
          { include: () => cacheList },
          {
            default: () => {
              return createIf(
                () => activeViewName.value === 'Home',
                () => createComponent(Home),
                () => createComponent(About),
              )
            },
          },
        )
      },
    }).render()

    expect(mountedHome).toHaveBeenCalledTimes(1)
    expect(activatedHome).toHaveBeenCalledTimes(1)
    cacheList.splice(0, 1)
    await nextTick()
    activeViewName.value = 'About'
    await nextTick()
    expect(deactivatedHome).toHaveBeenCalledTimes(0)
    expect(unmountedHome).toHaveBeenCalledTimes(1)
  })

  describe('vdom interop', () => {
    test('caches a keyed vdom child under its branch key', async () => {
      const Child = {
        setup() {
          onBeforeMount(() => oneHooks.beforeMount())
          onMounted(() => oneHooks.mounted())
          onActivated(() => oneHooks.activated())
          onDeactivated(() => oneHooks.deactivated())
          onUnmounted(() => oneHooks.unmounted())
          return () => h('div', 'child')
        },
      }
      const data = ref({ show: true, childKey: 'a' })
      const App = compile(
        `<script setup vapor>
          const data = _data
          const Child = _components.Child
        </script>
        <template>
          <KeepAlive>
            <Child v-if="data.show" :key="data.childKey" />
          </KeepAlive>
        </template>`,
        data,
        { Child },
      )
      const container = document.createElement('div')
      const app = createVaporApp(App)
      app.use(vaporInteropPlugin)
      app.mount(container)
      assertHookCalls(oneHooks, [1, 1, 1, 0, 0])

      data.value.show = false
      await nextTick()
      assertHookCalls(oneHooks, [1, 1, 1, 1, 0])

      data.value.show = true
      await nextTick()
      expect(container.innerHTML).toContain('child')
      assertHookCalls(oneHooks, [1, 1, 2, 1, 0])
      app.unmount()
    })

    test('should cache interop branches by explicit key', async () => {
      let cache: Map<any, any>
      let keepAlive: any

      const VdomComp = {
        props: ['id'],
        setup(props: any) {
          onBeforeMount(() => oneHooks.beforeMount())
          onMounted(() => oneHooks.mounted())
          onActivated(() => oneHooks.activated())
          onDeactivated(() => oneHooks.deactivated())
          onUnmounted(() => oneHooks.unmounted())
          return () => h('button', props.id)
        },
      }

      const App = defineVaporComponent({
        setup() {
          keepAlive = createComponent(VaporKeepAlive, null, {
            default: () => {
              const block = createComponent(VdomComp as any, {
                id: () => 'a',
              })
              setBlockKey(block, 'a')
              return block
            },
          })
          cache = (keepAlive as any).__v_cache
          return keepAlive
        },
      })

      const container = document.createElement('div')
      document.body.appendChild(container)
      const app = createVaporApp(App)
      app.use(vaporInteropPlugin)
      app.mount(container)

      expect(container.querySelector('button')!.textContent).toBe('a')
      expect(cache!.size).toBe(1)
      expect(cache!.has('a')).toBe(true)
      expect(keepAlive.ctx.getCachedComponent(VdomComp as any, 'a')).toBe(
        cache!.get('a'),
      )
      expect(keepAlive.ctx.getCachedComponent(VdomComp as any, 'b')).toBe(
        undefined,
      )

      assertHookCalls(oneHooks, [1, 1, 1, 0, 0])
    })

    test('should work', () => {
      const VdomComp = {
        setup() {
          onBeforeMount(() => oneHooks.beforeMount())
          onMounted(() => oneHooks.mounted())
          onActivated(() => oneHooks.activated())
          onDeactivated(() => oneHooks.deactivated())
          onUnmounted(() => oneHooks.unmounted())
          return () => h('div', null, 'hi')
        },
      }

      const App = defineVaporComponent({
        setup() {
          return createComponent(VaporKeepAlive, null, {
            default: () => {
              return createComponent(VdomComp)
            },
          })
        },
      })

      const container = document.createElement('div')
      document.body.appendChild(container)
      const app = createVaporApp(App)
      app.use(vaporInteropPlugin)
      app.mount(container)

      expect(container.innerHTML).toBe(`<div>hi</div>`)
      assertHookCalls(oneHooks, [1, 1, 1, 0, 0])
    })

    test('with v-if', async () => {
      const VdomComp = {
        setup() {
          const msg = ref('vdom')
          onBeforeMount(() => oneHooks.beforeMount())
          onMounted(() => oneHooks.mounted())
          onActivated(() => oneHooks.activated())
          onDeactivated(() => oneHooks.deactivated())
          onUnmounted(() => oneHooks.unmounted())
          return () => {
            return withDirectives(
              h(
                'input',
                {
                  type: 'text',
                  'onUpdate:modelValue': ($event: any) => (msg.value = $event),
                },
                [],
              ),
              [[vModelText, msg.value]],
            )
          }
        },
      }

      const show = ref(true)
      const toggle = ref(true)

      const App = defineVaporComponent({
        setup() {
          const n0 = createIf(
            () => show.value,
            () => {
              const n5 = createComponent(
                VaporKeepAlive,
                null,
                {
                  default: () => {
                    const n2 = createIf(
                      () => toggle.value,
                      () => {
                        const n4 = createComponent(VdomComp)
                        return n4
                      },
                    )
                    return n2
                  },
                },
                true,
              )
              return n5
            },
          )
          return n0
        },
      })

      const container = document.createElement('div')
      document.body.appendChild(container)
      const app = createVaporApp(App)
      app.use(vaporInteropPlugin)
      app.mount(container)

      expect(container.innerHTML).toBe(`<input type="text"><!--if--><!--if-->`)
      assertHookCalls(oneHooks, [1, 1, 1, 0, 0])

      let inputEl = container.firstChild as HTMLInputElement
      expect(inputEl.value).toBe('vdom')

      inputEl.value = 'changed'
      inputEl.dispatchEvent(new Event('input'))
      await nextTick()

      // deactivate
      toggle.value = false
      await nextTick()
      expect(container.innerHTML).toBe(`<!--if--><!--if-->`)
      assertHookCalls(oneHooks, [1, 1, 1, 1, 0])

      // activate
      toggle.value = true
      await nextTick()
      expect(container.innerHTML).toBe(`<input type="text"><!--if--><!--if-->`)
      assertHookCalls(oneHooks, [1, 1, 2, 1, 0])
      expect(inputEl.value).toBe('changed')

      // unmount keepalive
      show.value = false
      await nextTick()
      expect(container.innerHTML).toBe(`<!--if-->`)
      assertHookCalls(oneHooks, [1, 1, 2, 2, 1])

      // mount keepalive
      show.value = true
      await nextTick()
      expect(container.innerHTML).toBe(`<input type="text"><!--if--><!--if-->`)
      assertHookCalls(oneHooks, [2, 2, 3, 2, 1])
      inputEl = container.firstChild as HTMLInputElement
      expect(inputEl.value).toBe('vdom')
    })

    test('should cache interop async component and match by resolved name', async () => {
      const timeout = (n: number = 0) => new Promise(r => setTimeout(r, n))

      const InnerComp = {
        name: 'InnerComp',
        setup() {
          onActivated(() => oneHooks.activated())
          onDeactivated(() => oneHooks.deactivated())
          return () => h('div', 'async inner')
        },
      }

      const AsyncComp = defineAsyncComponent(
        () =>
          new Promise(resolve =>
            setTimeout(() => resolve(InnerComp as any), 0),
          ),
      )

      const include = ref('InnerComp')
      const toggle = ref(true)
      let cache: Map<any, any>

      const App = defineVaporComponent({
        setup() {
          const ka = createComponent(
            VaporKeepAlive,
            { include: () => include.value },
            {
              default: () =>
                createIf(
                  () => toggle.value,
                  () => createComponent(AsyncComp as any),
                ),
            },
          )
          cache = (ka as any).__v_cache
          return ka
        },
      })

      const container = document.createElement('div')
      document.body.appendChild(container)
      const app = createVaporApp(App)
      app.use(vaporInteropPlugin)
      app.mount(container)

      // wait for async component to resolve
      await timeout()
      await nextTick()
      await nextTick()

      expect(container.innerHTML).toContain('async inner')

      // deactivate — should be cached since resolved name matches include
      toggle.value = false
      await nextTick()
      expect(cache!.size).toBe(1)

      // change include — resolved name still matches
      include.value = 'InnerComp'
      await nextTick()
      expect(cache!.size).toBe(1)

      // change include to exclude — should prune by resolved name
      include.value = 'OtherComp'
      await nextTick()
      expect(cache!.size).toBe(0)
    })

    test('should preserve interop async timeout state while deactivated', async () => {
      const timeout = (n: number = 0) => new Promise(r => setTimeout(r, n))

      const loader = vi.fn(
        () =>
          new Promise(() => {
            // keep pending
          }),
      ) as any
      const AsyncComp = defineAsyncComponent({
        loader,
        timeout: 1,
        errorComponent: () => 'timed out',
      })

      const toggle = ref(true)

      const App = defineVaporComponent({
        setup() {
          return createComponent(VaporKeepAlive, null, {
            default: () =>
              createIf(
                () => toggle.value,
                () => createComponent(AsyncComp as any),
              ),
          })
        },
      })

      const container = document.createElement('div')
      document.body.appendChild(container)
      const app = createVaporApp(App)
      const handler = (app.config.errorHandler = vi.fn())
      app.use(vaporInteropPlugin)
      app.mount(container)

      expect(loader).toHaveBeenCalledTimes(1)
      expect(container.innerHTML).not.toContain('timed out')

      toggle.value = false
      await nextTick()

      await timeout(1)
      await nextTick()
      await nextTick()
      expect(handler).toHaveBeenCalled()

      toggle.value = true
      await nextTick()
      await nextTick()
      expect(container.innerHTML).toContain('timed out')
      expect(loader).toHaveBeenCalledTimes(1)
    })

    test.each([false, true])(
      'should not keep interop async component when it resolves to an excluded name while deactivated (re-entered while pending: %s)',
      async reenter => {
        let resolve: (comp: any) => void
        const loader = vi.fn(
          () =>
            new Promise(r => {
              resolve = r
            }),
        ) as any
        const AsyncComp = defineAsyncComponent(loader)

        const activated = vi.fn()
        const deactivated = vi.fn()
        let instance: any

        const InnerComp = {
          name: 'Foo',
          data: () => ({ count: 0 }),
          mounted(this: any) {
            instance = this
          },
          activated,
          deactivated,
          render(this: any) {
            return h('div', this.count)
          },
        }

        const toggle = ref(true)

        const App = defineVaporComponent({
          setup() {
            return createComponent(
              VaporKeepAlive,
              { exclude: () => 'Foo' },
              {
                default: () =>
                  createIf(
                    () => toggle.value,
                    () => createComponent(AsyncComp as any),
                  ),
              },
            )
          },
        })

        const container = document.createElement('div')
        const app = createVaporApp(App)
        app.use(vaporInteropPlugin)
        app.mount(container)

        expect(loader).toHaveBeenCalledTimes(1)

        toggle.value = false
        await nextTick()
        if (reenter) {
          toggle.value = true
          await nextTick()
        }

        resolve!(InnerComp)
        await timeout()
        await nextTick()
        await nextTick()

        if (!reenter) {
          toggle.value = true
          await nextTick()
          await nextTick()
        }
        expect(container.innerHTML).toContain('<div>0</div>')
        expect(activated).toHaveBeenCalledTimes(0)

        instance.count++
        await nextTick()
        expect(container.innerHTML).toContain('<div>1</div>')

        toggle.value = false
        await nextTick()
        expect(deactivated).toHaveBeenCalledTimes(0)

        toggle.value = true
        await nextTick()
        await nextTick()
        expect(container.innerHTML).toContain('<div>0</div>')
        expect(loader).toHaveBeenCalledTimes(1)
      },
    )

    test('should not crash when toggling off interop async before resolve', async () => {
      const timeout = (n: number = 0) => new Promise(r => setTimeout(r, n))

      let resolve: (comp: any) => void
      const AsyncComp = defineAsyncComponent(
        () =>
          new Promise(r => {
            resolve = r
          }),
      )

      const InnerComp = {
        name: 'InnerComp',
        setup() {
          return () => h('div', 'async inner')
        },
      }

      const include = ref('InnerComp')
      const toggle = ref(true)

      const App = defineVaporComponent({
        setup() {
          return createComponent(
            VaporKeepAlive,
            { include: () => include.value },
            {
              default: () =>
                createIf(
                  () => toggle.value,
                  () => createComponent(AsyncComp as any),
                ),
            },
          )
        },
      })

      const container = document.createElement('div')
      document.body.appendChild(container)
      const app = createVaporApp(App)
      app.use(vaporInteropPlugin)
      app.mount(container)

      // toggle off BEFORE async resolves
      toggle.value = false
      await nextTick()

      // resolve async component while toggled off
      resolve!(InnerComp)
      await timeout()
      await nextTick()

      // toggle back on — should remount fresh (not cached since was unresolved)
      toggle.value = true
      await nextTick()
      await timeout()
      await nextTick()

      expect(container.innerHTML).toContain('async inner')
    })

    test('should not mis-cache when interop async resolves after switching away', async () => {
      const timeout = (n: number = 0) => new Promise(r => setTimeout(r, n))

      let resolveA: (comp: any) => void
      const AsyncCompA = defineAsyncComponent(
        () =>
          new Promise(r => {
            resolveA = r
          }),
      )

      const InnerCompA = {
        name: 'CompA',
        setup() {
          return () => h('div', 'comp A')
        },
      }

      const CompB = {
        name: 'CompB',
        setup() {
          return () => h('div', 'comp B')
        },
      }

      const showA = ref(true)
      let cache: Map<any, any>

      const App = defineVaporComponent({
        setup() {
          const ka = createComponent(VaporKeepAlive, null, {
            default: () =>
              createIf(
                () => showA.value,
                () => createComponent(AsyncCompA as any),
                () => createComponent(CompB),
              ),
          })
          cache = (ka as any).__v_cache
          return ka
        },
      })

      const container = document.createElement('div')
      document.body.appendChild(container)
      const app = createVaporApp(App)
      app.use(vaporInteropPlugin)
      app.mount(container)

      // switch to CompB before AsyncCompA resolves
      showA.value = false
      await nextTick()
      expect(container.innerHTML).toContain('comp B')

      const cacheBeforeResolve = cache!.size

      // resolve A after switching away — should NOT trigger mis-cache
      resolveA!(InnerCompA)
      await timeout()
      await nextTick()

      // cache should not have grown from the stale resolution
      expect(cache!.size).toBe(cacheBeforeResolve)
    })

    test('should not update keep-alive recency for a deactivated interop async branch that resolves later', async () => {
      let resolveA!: (comp: any) => void
      const AsyncCompA = defineAsyncComponent(
        () =>
          new Promise(r => {
            resolveA = r
          }),
      )
      const unmountedA = vi.fn()

      const InnerCompA = {
        name: 'CompA',
        setup() {
          onUnmounted(unmountedA)
          return () => h('div', 'comp A')
        },
      }

      const CompB = {
        name: 'CompB',
        setup() {
          return () => h('div', 'comp B')
        },
      }

      const CompC = {
        name: 'CompC',
        setup() {
          return () => h('div', 'comp C')
        },
      }

      const current = shallowRef<any>(AsyncCompA)
      let keepAlive: any

      const App = defineVaporComponent({
        setup() {
          keepAlive = createComponent(
            VaporKeepAlive,
            { max: () => 2 },
            {
              default: () => createDynamicComponent(() => current.value),
            },
          )
          return keepAlive
        },
      })

      const container = document.createElement('div')
      document.body.appendChild(container)
      const app = createVaporApp(App)
      app.use(vaporInteropPlugin)
      try {
        app.mount(container)

        current.value = CompB
        await nextTick()
        expect(container.innerHTML).toContain('comp B')

        resolveA(InnerCompA)
        await timeout()
        await nextTick()
        await nextTick()

        expect(keepAlive.ctx.getStorageContainer().innerHTML).toContain(
          'comp A',
        )

        current.value = CompC
        await nextTick()
        await nextTick()

        expect(container.innerHTML).toContain('comp C')
        expect(keepAlive.ctx.getStorageContainer().innerHTML).not.toContain(
          'comp A',
        )
        expect(unmountedA).toHaveBeenCalledTimes(1)
      } finally {
        app.unmount()
        container.remove()
      }
    })
  })

  test('should invalidate pending mount/activated hooks when deactivated before post flush', async () => {
    const mountedSpy = vi.fn()
    const activatedSpy = vi.fn()

    const show = ref(false)

    const Child = defineVaporComponent({
      name: 'Child',
      setup() {
        onBeforeMount(() => {
          show.value = false
        })
        onMounted(mountedSpy)
        onActivated(activatedSpy)
        return template('<div>child</div>')()
      },
    })

    define({
      setup() {
        return createComponent(VaporKeepAlive, null, {
          default: () =>
            createIf(
              () => show.value,
              () => createComponent(Child),
            ),
        })
      },
    }).render()

    expect(mountedSpy).toHaveBeenCalledTimes(0)
    expect(activatedSpy).toHaveBeenCalledTimes(0)

    show.value = true
    await nextTick()

    expect(mountedSpy).toHaveBeenCalledTimes(0)
    expect(activatedSpy).toHaveBeenCalledTimes(0)
  })

  test('should clear template ref when switching to unresolved async component', async () => {
    const timeout = (n: number = 0) => new Promise(r => setTimeout(r, n))

    let resolveAsync: (comp: any) => void
    const AsyncComp = defineVaporAsyncComponent(
      () =>
        new Promise(r => {
          resolveAsync = r
        }),
    )

    const Comp = defineVaporComponent({
      name: 'Comp',
      setup() {
        return template('<div>comp</div>')()
      },
    })

    const instanceRef = ref<any>(null)
    const toggle = ref(false)

    define({
      setup() {
        const setRef = createTemplateRefSetter()
        return createComponent(VaporKeepAlive, null, {
          default: () =>
            createIf(
              () => toggle.value,
              () => {
                const comp = createComponent(AsyncComp)
                setRef(comp, instanceRef)
                return comp
              },
              () => {
                const comp = createComponent(Comp)
                setRef(comp, instanceRef)
                return comp
              },
            ),
        })
      },
    }).render()

    await nextTick()
    // Comp is mounted — ref should point to it
    expect(instanceRef.value).not.toBe(null)

    // switch to async component (unresolved)
    toggle.value = true
    await nextTick()
    // ref should be null while async is pending
    expect(instanceRef.value).toBe(null)

    // resolve async
    resolveAsync!(
      defineVaporComponent({
        name: 'AsyncResolved',
        setup() {
          return template('<div>async</div>')()
        },
      }),
    )
    await timeout()
    await nextTick()
    // ref should now point to the resolved component
    expect(instanceRef.value).not.toBe(null)

    // switch back to Comp
    toggle.value = false
    await nextTick()
    expect(instanceRef.value).not.toBe(null)
  })

  test('should keep sibling ref_for entries when switching away from unresolved async KeepAlive branch in v-for', async () => {
    let resolveAsync: (comp: VaporComponent) => void
    const AsyncComp = defineVaporAsyncComponent(
      () =>
        new Promise(r => {
          resolveAsync = r as any
        }),
    )

    const CompB = defineVaporComponent({
      name: 'CompB',
      setup(_, { expose }) {
        expose({ name: 'B' })
        return template('<div>B</div>')()
      },
    })

    const CompC = defineVaporComponent({
      name: 'CompC',
      setup(_, { expose }) {
        expose({ name: 'C' })
        return template('<div>C</div>')()
      },
    })

    const listRef = ref<any[]>([])
    const toggle = ref(true)

    define({
      setup() {
        const setRef = createTemplateRefSetter()
        const items = ['async', 'stable']
        return createFor(
          () => items,
          item => {
            if (item.value === 'async') {
              return createComponent(VaporKeepAlive, null, {
                default: () =>
                  createIf(
                    () => toggle.value,
                    () => {
                      const comp = createComponent(AsyncComp)
                      setRef(comp, listRef as any, true)
                      return comp
                    },
                    () => {
                      const comp = createComponent(CompB)
                      setRef(comp, listRef as any, true)
                      return comp
                    },
                  ),
              })
            }

            const comp = createComponent(CompC)
            setRef(comp, listRef as any, true)
            return comp
          },
          item => item,
        )
      },
    }).render()

    await nextTick()
    expect(listRef.value).toHaveLength(1)
    expect(listRef.value[0]).toMatchObject({ name: 'C' })

    toggle.value = false
    await nextTick()

    expect(listRef.value).toHaveLength(2)
    expect(listRef.value.map(item => item.name).sort()).toEqual(['B', 'C'])

    resolveAsync!(
      defineVaporComponent({
        name: 'ResolvedA',
        setup() {
          return template('<div>A</div>')()
        },
      }),
    )

    await timeout()
    await nextTick()
    expect(listRef.value).toHaveLength(2)
    expect(listRef.value.map(item => item.name).sort()).toEqual(['B', 'C'])
  })

  test('should clear old ref when switching KeepAlive branches', async () => {
    const CompA = defineVaporComponent({
      name: 'CompA',
      setup() {
        return template('<div>A</div>')()
      },
    })

    const CompB = defineVaporComponent({
      name: 'CompB',
      setup() {
        return template('<div>B</div>')()
      },
    })

    const refA = ref<any>(null)
    const refB = ref<any>(null)
    const toggle = ref(true)

    define({
      setup() {
        const setRef = createTemplateRefSetter()
        return createComponent(VaporKeepAlive, null, {
          default: () =>
            createIf(
              () => toggle.value,
              () => {
                const comp = createComponent(CompA)
                setRef(comp, refA)
                return comp
              },
              () => {
                const comp = createComponent(CompB)
                setRef(comp, refB)
                return comp
              },
            ),
        })
      },
    }).render()

    await nextTick()
    expect(refA.value).not.toBe(null)
    expect(refB.value).toBe(null)

    // switch to CompB — refA should be cleared
    toggle.value = false
    await nextTick()
    expect(refB.value).not.toBe(null)
    expect(refA.value).toBe(null)

    // switch back to CompA — refB should be cleared
    toggle.value = true
    await nextTick()
    expect(refA.value).not.toBe(null)
    expect(refB.value).toBe(null)
  })

  test('should not restore stale ref when current KeepAlive branch rerenders and then switches', async () => {
    const refresh = ref(0)
    const refA = ref<any>(null)
    const refB = ref<any>(null)
    const current = shallowRef<VaporComponent>()
    let switched = false

    const CompB = defineVaporComponent({
      name: 'CompB',
      setup(_, { expose }) {
        expose({ name: 'B' })
        return template('<div>B</div>')()
      },
    })

    const CompA = defineVaporComponent({
      name: 'CompA',
      props: ['n'],
      setup(props, { expose }) {
        expose({ name: 'A' })

        onBeforeUpdate(() => {
          if (!switched && props.n === 1) {
            switched = true
            current.value = CompB
          }
        })

        const n0 = template('<div> </div>')() as any
        const x0 = child(n0) as any
        renderEffect(() => setText(x0, `A${props.n}`))
        return n0
      },
    })

    current.value = CompA

    define({
      setup() {
        const setRef = createTemplateRefSetter()
        return createComponent(VaporKeepAlive, null, {
          default: () =>
            createIf(
              () => current.value === CompA,
              () => {
                const comp = createComponent(CompA, { n: () => refresh.value })
                setRef(comp, refA)
                return comp
              },
              () => {
                const comp = createComponent(CompB)
                setRef(comp, refB)
                return comp
              },
            ),
        })
      },
    }).render()

    await nextTick()
    expect(refA.value).toMatchObject({ name: 'A' })
    expect(refB.value).toBe(null)

    refresh.value = 1
    await nextTick()

    expect(refA.value).toBe(null)
    expect(refB.value).toMatchObject({ name: 'B' })
  })

  test('should not restore stale ref when resolved async KeepAlive branch switches away in the same tick', async () => {
    const timeout = (n: number = 0) => new Promise(r => setTimeout(r, n))

    let resolveAsync: (comp: VaporComponent) => void
    const refA = ref<any>(null)
    const refB = ref<any>(null)
    const current = shallowRef<VaporComponent>()

    const CompB = defineVaporComponent({
      name: 'CompB',
      setup(_, { expose }) {
        expose({ name: 'B' })
        return template('<div>B</div>')()
      },
    })

    const AsyncComp = defineVaporAsyncComponent(
      () =>
        new Promise(r => {
          resolveAsync = r as any
        }),
    )

    current.value = AsyncComp

    define({
      setup() {
        const setRef = createTemplateRefSetter()
        return createComponent(VaporKeepAlive, null, {
          default: () =>
            createIf(
              () => current.value === AsyncComp,
              () => {
                const comp = createComponent(AsyncComp)
                setRef(comp, refA)
                return comp
              },
              () => {
                const comp = createComponent(CompB)
                setRef(comp, refB)
                return comp
              },
            ),
        })
      },
    }).render()

    await nextTick()
    expect(refA.value).toBe(null)
    expect(refB.value).toBe(null)

    resolveAsync!(
      defineVaporComponent({
        name: 'ResolvedA',
        setup(_, { expose }) {
          expose({ name: 'A' })
          onBeforeMount(() => {
            current.value = CompB
          })
          return template('<div>A</div>')()
        },
      }),
    )

    await timeout()
    await nextTick()

    expect(refA.value).toBe(null)
    expect(refB.value).toMatchObject({ name: 'B' })
  })

  test('should clear function ref when resolved async KeepAlive branch switches away in the same tick', async () => {
    const timeout = (n: number = 0) => new Promise(r => setTimeout(r, n))

    let resolveAsync: (comp: VaporComponent) => void
    const fnA = vi.fn()
    const fnB = vi.fn()
    const current = shallowRef<VaporComponent>()

    const CompB = defineVaporComponent({
      name: 'CompB',
      setup(_, { expose }) {
        expose({ name: 'B' })
        return template('<div>B</div>')()
      },
    })

    const AsyncComp = defineVaporAsyncComponent(
      () =>
        new Promise(r => {
          resolveAsync = r as any
        }),
    )

    current.value = AsyncComp

    define({
      setup() {
        const setRef = createTemplateRefSetter()
        return createComponent(VaporKeepAlive, null, {
          default: () =>
            createIf(
              () => current.value === AsyncComp,
              () => {
                const comp = createComponent(AsyncComp)
                setRef(comp, fnA as any)
                return comp
              },
              () => {
                const comp = createComponent(CompB)
                setRef(comp, fnB as any)
                return comp
              },
            ),
        })
      },
    }).render()

    await nextTick()
    expect(fnA).toHaveBeenCalled()
    expect(fnA.mock.calls[0][0]).toBe(null)
    expect(fnB).not.toHaveBeenCalled()

    resolveAsync!(
      defineVaporComponent({
        name: 'ResolvedA',
        setup(_, { expose }) {
          expose({ name: 'A' })
          onBeforeMount(() => {
            current.value = CompB
          })
          return template('<div>A</div>')()
        },
      }),
    )

    await timeout()
    await nextTick()

    const fnAArgs = fnA.mock.calls.map(args => args[0])
    expect(fnAArgs.some(arg => arg && arg.name === 'A')).toBe(true)
    expect(fnAArgs[fnAArgs.length - 1]).toBe(null)
    expect(fnB.mock.calls[fnB.mock.calls.length - 1][0]).toMatchObject({
      name: 'B',
    })
  })

  test('should isolate dynamic slots accessed by a cached component', async () => {
    const trigger = ref(0)
    const slotKeys: string[][] = []
    const Child = compile(
      `<script setup vapor>
        import { useSlots, watchEffect } from 'vue'
        const trigger = _data.trigger
        const slotKeys = _data.slotKeys
        const slots = useSlots()
        watchEffect(() => {
          trigger.value
          slotKeys.push(Object.keys(slots))
        })
      </script>
      <template><div>child</div></template>`,
      { trigger, slotKeys } as any,
    )
    const selected = ref<{ name: string } | undefined>({ name: 'a' })
    const App = compile(
      `<script setup vapor>
        const selected = _data
        const Child = _components.Child
      </script>
      <template>
        <KeepAlive>
          <Child v-if="selected">
            <template #[selected.name]>content</template>
          </Child>
        </KeepAlive>
      </template>`,
      selected,
      { Child },
    )
    const { html } = define(App).render()

    expect(html()).toBe(`<div>child</div><!--if-->`)
    expect(slotKeys).toEqual([['a']])

    selected.value = undefined
    await nextTick()
    expect(html()).toBe(`<!--if-->`)

    trigger.value++
    await nextTick()
    expect(slotKeys).toEqual([['a'], ['a']])

    selected.value = { name: 'b' }
    await nextTick()
    expect(html()).toBe(`<div>child</div><!--if-->`)
    expect(slotKeys[slotKeys.length - 1]).toEqual(['b'])
  })

  test('should leave and enter slot outlet content with fallback across deactivation', async () => {
    const onEnter = vi.fn((_el: Element, done: () => void) => done())
    const onLeave = vi.fn((_el: Element, done: () => void) => done())
    const data = ref({
      current: 'A',
      show: true,
      slotName: 'default',
      onEnter,
      onLeave,
    })
    // a dynamic slot name with fallback resolves through a SlotFragment
    const A = compile(
      `<template><slot :name="data.slotName">fallback</slot></template>`,
      data,
    )
    const B = compile(`<template><p>B</p></template>`, data)
    const App = compile(
      `<template>
        <KeepAlive>
          <components.A v-if="data.current === 'A'">
            <Transition :css="false" @enter="data.onEnter" @leave="data.onLeave">
              <div v-if="data.show">A</div>
            </Transition>
          </components.A>
          <components.B v-else />
        </KeepAlive>
      </template>`,
      data,
      { A, B },
    )
    const { host } = define(App as any).render()
    expect(host.textContent).toContain('A')
    expect(onEnter).not.toHaveBeenCalled()

    data.value.current = 'B'
    await nextTick()
    expect(host.textContent).toContain('B')
    expect(onLeave).toHaveBeenCalledTimes(1)
    expect(onEnter).not.toHaveBeenCalled()

    data.value.current = 'A'
    await nextTick()
    expect(host.textContent).toContain('A')
    expect(onEnter).toHaveBeenCalledTimes(1)
  })

  test('should unmount a deactivated component cached after an include change', async () => {
    const data = ref({ include: 'two', view: 'one' })
    const App = compile(
      `<template>
        <KeepAlive :include="data.include">
          <component :is="components[data.view]" />
        </KeepAlive>
      </template>`,
      data,
      views,
    )
    const { app, host } = define(App).render()
    expect(host.textContent).toBe('one')
    expect(oneHooks.mounted).toHaveBeenCalledTimes(1)

    data.value.include = 'one,two'
    await nextTick()

    data.value.view = 'two'
    await nextTick()
    expect(host.textContent).toBe('two')
    expect(oneHooks.deactivated).toHaveBeenCalledTimes(1)
    expect(oneHooks.unmounted).not.toHaveBeenCalled()

    app.unmount()
    await nextTick()
    expect(oneHooks.unmounted).toHaveBeenCalledTimes(1)
  })

  test.each([
    ['string', 'key="a"', 'key="b"'],
    ['constant', `:key="'a'"`, `:key="'b'"`],
    ['numeric', ':key="1"', ':key="0"'],
  ])(
    'should cache v-if components with explicit %s keys',
    async (_, aKey, bKey) => {
      const flag = ref(true)
      const setup = vi.fn()
      const disposed = vi.fn()
      const createChild = (name: string) =>
        compile(
          `<script setup vapor>
          import { ref, onScopeDispose } from 'vue'
          const name = _data.name
          const count = ref(0)
          _data.setup(name)
          onScopeDispose(() => _data.disposed(name))
        </script>
        <template><button @click="count++">{{ name }}:{{ count }}</button></template>`,
          { name, setup, disposed } as any,
        )
      const A = createChild('A')
      const B = createChild('B')
      const App = compile(
        `<script setup vapor>
        const flag = _data
        const A = _components.A
        const B = _components.B
      </script>
      <template>
        <KeepAlive>
          <A v-if="flag" ${aKey} />
          <B v-else ${bKey} />
        </KeepAlive>
      </template>`,
        flag,
        { A, B },
      )
      const { host, app } = define(App).render()
      expect(host.textContent).toBe('A:0')

      host.querySelector('button')!.click()
      await nextTick()
      expect(host.textContent).toBe('A:1')

      flag.value = false
      await nextTick()
      expect(host.textContent).toBe('B:0')
      host.querySelector('button')!.click()
      await nextTick()
      expect(host.textContent).toBe('B:1')

      for (let i = 0; i < 2; i++) {
        flag.value = true
        await nextTick()
        expect(host.textContent).toBe('A:1')
        flag.value = false
        await nextTick()
        expect(host.textContent).toBe('B:1')
      }
      expect(setup.mock.calls).toEqual([['A'], ['B']])
      expect(disposed).not.toHaveBeenCalled()

      app.unmount()
      expect(disposed.mock.calls.sort()).toEqual([['A'], ['B']])
    },
  )

  test('should inherit fallthrough attrs through a KeepAlive root', async () => {
    const data = ref({ ok: true, title: 'one' })
    const A = compile(`<template><div>A</div></template>`, data)
    const B = compile(`<template><p>B</p></template>`, data)
    const Child = compile(
      `<script setup vapor>
        const data = _data
        const A = _components.A
        const B = _components.B
      </script>
      <template>
        <KeepAlive>
          <A v-if="data.ok" />
          <B v-else />
        </KeepAlive>
      </template>`,
      data,
      { A, B },
    )
    const App = compile(
      `<template><components.Child class="cls" :title="data.title" /></template>`,
      data,
      { Child },
    )
    const { host } = define(App).render()

    const a = host.querySelector('div')!
    expect(a.className).toBe('cls')
    expect(a.getAttribute('title')).toBe('one')

    data.value.title = 'two'
    await nextTick()
    expect(a.getAttribute('title')).toBe('two')

    // the other branch is a root too, and it is cached on the way back
    data.value.ok = false
    await nextTick()
    const b = host.querySelector('p')!
    expect(b.className).toBe('cls')
    expect(b.getAttribute('title')).toBe('two')

    data.value.ok = true
    await nextTick()
    expect(host.querySelector('div')!.getAttribute('title')).toBe('two')
  })

  test('should merge fallthrough class with the class of a KeepAlive root', async () => {
    const data = ref({ outer: 'outer', inner: 'inner' })
    const A = compile(
      `<template><div class="box" :class="data.inner">A</div></template>`,
      data,
    )
    const Child = compile(
      `<script setup vapor>
        const A = _components.A
      </script>
      <template><KeepAlive><A /></KeepAlive></template>`,
      data,
      { A },
    )
    const App = compile(
      `<template><components.Child :class="data.outer" /></template>`,
      data,
      { Child },
    )
    const { host } = define(App).render()
    const el = host.querySelector('div')!

    expect([...el.classList]).toEqual(
      expect.arrayContaining(['outer', 'box', 'inner']),
    )
    expect(el.classList).toHaveLength(3)

    data.value.inner = 'inner-next'
    data.value.outer = 'outer-next'
    await nextTick()
    expect([...el.classList]).toEqual(
      expect.arrayContaining(['outer-next', 'box', 'inner-next']),
    )
    expect(el.classList).toHaveLength(3)
  })

  test('should pass its attrs to the child of a non-root KeepAlive', async () => {
    const data = ref({ cls: 'a' })
    const A = compile(`<template><p class="y">A</p></template>`, data)
    const App = compile(
      `<script setup vapor>
        const A = _components.A
        const data = _data
      </script>
      <template>
        <div>
          <KeepAlive :class="data.cls" id="k"><A /></KeepAlive>
        </div>
      </template>`,
      data,
      { A },
    )
    const { host } = define(App).render()
    expect(host.innerHTML).toBe('<div><p class="y a" id="k">A</p></div>')

    data.value.cls = 'b'
    await nextTick()
    expect(host.innerHTML).toBe('<div><p class="y b" id="k">A</p></div>')
  })

  test('should inherit fallthrough attrs through a KeepAlive root with a dynamic component', async () => {
    const out: Record<string, string[]> = {}
    await renderParity(
      {
        A: `<template><div id="a">A</div></template>`,
        B: `<template><p id="b">B</p></template>`,
        Child: `<template><KeepAlive><component :is="data.view === 'A' ? components.A : components.B" /></KeepAlive></template>`,
        App: `<template><components.Child class="outer" :title="data.title" /></template>`,
      },
      () => ref({ view: 'A', title: 'one' }),
      async (data, root, mode) => {
        const snap = () => root.querySelector('#a, #b')!.outerHTML
        const seen = [snap()]
        data.value.view = 'B'
        await nextTick()
        seen.push(snap())
        data.value.title = 'two'
        await nextTick()
        seen.push(snap())
        // A comes back from the cache with the attrs updated meanwhile
        data.value.view = 'A'
        await nextTick()
        seen.push(snap())
        out[mode] = seen
      },
    )
    expect(out.vdom).toEqual([
      '<div id="a" class="outer" title="one">A</div>',
      '<p id="b" class="outer" title="one">B</p>',
      '<p id="b" class="outer" title="two">B</p>',
      '<div id="a" class="outer" title="two">A</div>',
    ])
    expect(out.vapor).toEqual(out.vdom)
  })

  test('should pass the attrs of the KeepAlive itself to its child', async () => {
    const out: Record<string, string> = {}
    await renderParity(
      {
        A: `<template><div id="a">A</div></template>`,
        Child: `<template><KeepAlive class="ka" data-x="1"><components.A /></KeepAlive></template>`,
        App: `<template><components.Child /></template>`,
      },
      () => ref(null),
      (_data, root, mode) => {
        out[mode] = root.querySelector('#a')!.outerHTML
      },
    )
    expect(out.vdom).toBe('<div id="a" class="ka" data-x="1">A</div>')
    expect(out.vapor).toBe(out.vdom)
  })

  test('should not pass fallthrough attrs to the fallback of a KeepAlive slot', async () => {
    const cls: Record<string, string> = {}
    const { vdom, vapor } = await renderParity(
      {
        A: `<template><div id="a">A</div></template>`,
        Child: `<template><KeepAlive><slot><components.A /></slot></KeepAlive></template>`,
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

  test('should render provided content of a KeepAlive slot as vdom does', async () => {
    const cls: Record<string, string> = {}
    const usedFallback: Record<string, boolean> = {}
    const { vdom, vapor } = await renderParity(
      {
        A: `<template><div id="a">A</div></template>`,
        B: `<template><span id="b">B</span></template>`,
        Child: `<template><KeepAlive><slot><components.A /></slot></KeepAlive></template>`,
        App: `<template><components.Child class="outer"><components.B /></components.Child></template>`,
      },
      () => ref(null),
      (_data, root, mode) => {
        cls[mode] = root.querySelector('#b')!.className
        usedFallback[mode] = !!root.querySelector('#a')
      },
    )
    expect(usedFallback.vdom).toBe(false)
    expect(usedFallback.vapor).toBe(usedFallback.vdom)
    expect(cls.vdom).toBe('')
    expect(cls.vapor).toBe(cls.vdom)
    expect(vapor.text).toBe(vdom.text)
    expect('Extraneous non-props attributes (class)').toHaveBeenWarned()
  })

  describe('v-else-if chain branch re-entry', () => {
    // a tab logging its lifecycle and keeping a click counter in its id
    const tab = (id: string) =>
      `<script setup>` +
      `import { ref, onActivated, onDeactivated } from 'vue'\n` +
      `const n = ref(0)\n` +
      `const log = _data.value.box.log\n` +
      `log.push('setup:${id}')\n` +
      `onActivated(() => log.push('act:${id}'))\n` +
      `onDeactivated(() => log.push('deact:${id}'))\n` +
      `</script>` +
      `<template><section :id="'${id}' + n" @click="n++" /></template>`
    const srcs = {
      S: tab('s'),
      A: tab('a'),
      D: tab('d'),
      O: tab('o'),
      App: `<template><KeepAlive>
        <components.S v-if="data.is('s')" />
        <components.A v-else-if="data.is('a')" />
        <components.D v-else-if="data.is('d')" />
        <components.O v-else />
      </KeepAlive></template>`,
    }

    // steps: a tab to switch to, or 'click' to bump the shown tab's counter;
    // returns the final html, the lifecycle log and how often the chain
    // conditions were evaluated
    async function run(steps: string[]) {
      const out = {} as Record<'vdom' | 'vapor', string[]>
      await renderParity(
        srcs,
        () => {
          const box = markRaw({ log: [] as string[], checks: 0 })
          const data = ref<any>({ tab: 'a', box })
          data.value.is = (id: string) => {
            box.checks++
            return data.value.tab === id
          }
          return data
        },
        async (data, root, mode) => {
          for (const step of steps) {
            if (step === 'click') root.querySelector('section')!.click()
            else data.value.tab = step
            await nextTick()
          }
          const { log, checks } = data.value.box
          out[mode] = [stripAnchors(root.innerHTML), log.join(), String(checks)]
        },
      )
      return out
    }

    test('sets up a branch component once', async () => {
      const out = await run(['s', 'a', 's', 'a', 'o'])
      expect(out.vdom).toEqual([
        '<section id="o0"></section>',
        'setup:a,act:a,setup:s,deact:a,act:s,deact:s,act:a,deact:a,act:s,' +
          'deact:s,act:a,setup:o,deact:a,act:o',
        '11',
      ])
      expect(out.vapor).toEqual(out.vdom)
    })

    test('does not keep the previous render of the branch alive', async () => {
      const out = await run(['s', 'd', 's', 'd', 's', 'd'])
      expect(out.vdom).toEqual([
        '<section id="d0"></section>',
        'setup:a,act:a,setup:s,deact:a,act:s,setup:d,deact:s,act:d,' +
          'deact:d,act:s,deact:s,act:d,deact:d,act:s,deact:s,act:d',
        '14',
      ])
      expect(out.vapor).toEqual(out.vdom)
    })

    test('keeps the state of a nested branch', async () => {
      const out = await run(['d', 'o', 'click', 's', 'o'])
      expect(out.vdom).toEqual([
        '<section id="o1"></section>',
        'setup:a,act:a,setup:d,deact:a,act:d,setup:o,deact:d,act:o,' +
          'setup:s,deact:o,act:s,deact:s,act:o',
        '12',
      ])
      expect(out.vapor).toEqual(out.vdom)
    })
  })

  describe('input delivery across cache hits', () => {
    test('keeps inactive inputs while local effects run and stops sampling on unmount', async () => {
      const selected = ref<{ name: string } | undefined>({ name: 'a' })
      const local = ref(0)
      const sample = vi.fn(() => selected.value!.name)
      const activated: unknown[] = []
      const disposed = vi.fn()
      let read!: () => unknown
      const setup = vi.fn((props: { value: string }) => {
        read = () => props.value
      })
      const Child = compile(
        `<script setup>
          import { onActivated, onUnmounted } from 'vue'
          const props = defineProps(['value'])
          const local = _data.local
          _data.setup(props)
          onActivated(() => _data.activated.push(props.value))
          onUnmounted(_data.disposed)
        </script><template><div>{{ props.value }}:{{ local }}</div></template>`,
        { local, setup, activated, disposed } as any,
      )
      const Parent = compile(
        `<template><KeepAlive>
          <components.Child v-if="data.selected.value" :value="data.sample()" />
        </KeepAlive></template>`,
        { selected, sample } as any,
        { Child },
      )
      const { host, app } = define(Parent).render()
      await nextTick()
      const node = host.querySelector('div')!
      expect(node.textContent).toBe('a:0')

      for (const [previous, value] of [
        ['a', 'b'],
        ['b', 'c'],
      ]) {
        const samples = sample.mock.calls.length
        selected.value = undefined
        await nextTick()
        expect(host.textContent).toBe('')
        expect(read()).toBe(previous)
        expect(sample).toHaveBeenCalledTimes(samples)

        local.value++
        await nextTick()
        expect(node.textContent).toBe(`${previous}:${local.value}`)
        expect(host.textContent).toBe('')
        expect(sample).toHaveBeenCalledTimes(samples)

        selected.value = { name: value }
        await nextTick()
        expect(host.querySelector('div')).toBe(node)
        expect(node.textContent).toBe(`${value}:${local.value}`)
        expect(activated[activated.length - 1]).toBe(value)
      }
      expect(activated).toEqual(['a', 'b', 'c'])
      expect(setup).toHaveBeenCalledTimes(1)
      expect(disposed).not.toHaveBeenCalled()

      selected.value = undefined
      await nextTick()
      const samples = sample.mock.calls.length
      app.unmount()
      selected.value = { name: 'after-unmount' }
      await nextTick()
      expect(sample).toHaveBeenCalledTimes(samples)
      expect(disposed).toHaveBeenCalledTimes(1)
    })

    test('rebinds a queued invalid input to another call site without retaining its old dependency', async () => {
      const view = ref<'a' | 'b' | 'none'>('a')
      const sourceA = ref<{ value: string } | undefined>({ value: 'a0' })
      const sourceB = ref({ value: 'b0' })
      const readA = vi.fn(() => sourceA.value!.value)
      const readB = vi.fn(() => sourceB.value.value)
      const activated: unknown[] = []
      const setup = vi.fn()
      let read!: () => unknown
      const Child = defineVaporComponent({
        props: ['value'],
        setup(props) {
          setup()
          read = () => props.value
          onActivated(() => activated.push(props.value))
          const node = template('<div> </div>')() as HTMLDivElement
          const text = child(node) as Text
          renderEffect(() => setText(text, props.value))
          return node
        },
      })
      // Explicit call sites let the same cache entry receive different getters.
      const Parent = defineVaporComponent(() =>
        createComponent(VaporKeepAlive, null, {
          default: () =>
            createIf(
              () => view.value === 'a',
              () => createComponent(Child, { key: 'shared', value: readA }),
              () =>
                createIf(
                  () => view.value === 'b',
                  () => createComponent(Child, { key: 'shared', value: readB }),
                ),
              singleRootIfElse,
            ),
        }),
      )
      const { host, app } = define(Parent).render()
      await nextTick()
      const node = host.querySelector('div')!
      const aCalls = readA.mock.calls.length
      expect(host.textContent).toBe('a0')

      // Queue the old getter before the structural update makes it unreachable.
      sourceA.value = undefined
      view.value = 'none'
      await nextTick()
      expect(readA).toHaveBeenCalledTimes(aCalls)
      expect(host.textContent).toBe('')
      expect(read()).toBe('a0')

      view.value = 'b'
      await nextTick()
      expect(host.querySelector('div')).toBe(node)
      expect(host.textContent).toBe('b0')
      expect(setup).toHaveBeenCalledTimes(1)
      expect(activated).toEqual(['a0', 'b0'])
      expect(readA).toHaveBeenCalledTimes(aCalls)
      const bCalls = readB.mock.calls.length

      sourceA.value = { value: 'a-after-rebind' }
      await nextTick()
      expect(readA).toHaveBeenCalledTimes(aCalls)
      expect(readB).toHaveBeenCalledTimes(bCalls)
      expect(read()).toBe('b0')

      sourceB.value.value = 'b1'
      await nextTick()
      expect(readB.mock.calls.length).toBeGreaterThan(bCalls)
      expect(host.textContent).toBe('b1')
      expect(read()).toBe('b1')
      app.unmount()
    })

    test.each([undefined, {}])(
      'adds attrs and fallthrough when an entry initially given %j is reused by another call site',
      async initialRawProps => {
        const page = ref(0)
        const title = ref('from-new-call-site')
        const setup = vi.fn()
        let attrs!: Record<string, unknown>
        const Child = defineVaporComponent({
          setup(_props, context) {
            // No initial key or inherited `$` may hide the empty-input case.
            expect(
              Object.keys((currentInstance as VaporComponentInstance).rawProps),
            ).toEqual([])
            setup()
            attrs = context.attrs
            return template('<div>child</div>')()
          },
        })
        expect(Child.props).toBeUndefined()
        const Other = defineVaporComponent(() => template('<p>other</p>')())
        // Compiled branch keys or fallthrough sources could mask no rawProps.
        const Parent = defineVaporComponent(() =>
          createComponent(VaporKeepAlive, null, {
            default: () =>
              createIf(
                () => page.value === 0,
                () => createComponent(Child, initialRawProps),
                () =>
                  createIf(
                    () => page.value === 1,
                    () => createComponent(Other),
                    () => createComponent(Child, { title: () => title.value }),
                  ),
              ),
          }),
        )
        const { host, app } = define(Parent).render()
        const node = host.querySelector('div')!
        expect(Object.keys(attrs)).toEqual([])
        expect(node.hasAttribute('title')).toBe(false)

        page.value = 1
        await nextTick()
        expect(host.textContent).toBe('other')
        page.value = 2
        await nextTick()
        expect(setup).toHaveBeenCalledTimes(1)
        expect(host.querySelector('div')).toBe(node)
        expect(attrs.title).toBe('from-new-call-site')
        expect(Object.keys(attrs)).toEqual(['title'])
        expect(node.getAttribute('title')).toBe('from-new-call-site')

        title.value = 'updated'
        await nextTick()
        expect(attrs.title).toBe('updated')
        expect(node.getAttribute('title')).toBe('updated')
        app.unmount()
      },
    )

    test('reactivates a cached component reused by another slot with the props of that slot', async () => {
      const data = ref({ tab: 'first' })
      const calls: string[] = []
      const Child = compile(
        `<script setup vapor>
          import { onActivated, onDeactivated } from 'vue'
          const { calls } = _components
          defineProps(['label'])
          onActivated(() => calls.push('activated'))
          onDeactivated(() => calls.push('deactivated'))
        </script>
        <template>
          <div>{{ label }}</div>
        </template>`,
        data,
        { calls },
      )
      const Cache = compile(
        `<template>
          <KeepAlive>
            <slot :name="data.tab" />
          </KeepAlive>
        </template>`,
        data,
      )
      const App = compile(
        `<template>
          <components.Cache>
            <template #first>
              <components.Child label="one" />
            </template>
            <template #second>
              <components.Child label="two" />
            </template>
          </components.Cache>
        </template>`,
        data,
        { Cache, Child },
      )
      const { host, app } = define(App).render()
      const node = host.querySelector('div')

      for (const [tab, label] of [
        ['second', 'two'],
        ['first', 'one'],
      ]) {
        calls.length = 0
        data.value.tab = tab
        await nextTick()
        expect(host.querySelector('div')).toBe(node)
        expect(node!.textContent).toBe(label)
        expect(calls).toEqual(['deactivated', 'activated'])
      }
      app.unmount()
    })

    test('reactivates a cached component reused by another slot while its leave is pending', async () => {
      const data = ref({ tab: 'first' })
      const calls: string[] = []
      const leaves: Array<() => void> = []
      const Child = compile(
        `<script setup vapor>
          import { onActivated, onDeactivated } from 'vue'
          const { calls } = _components
          defineProps(['label'])
          onActivated(() => calls.push('activated'))
          onDeactivated(() => calls.push('deactivated'))
        </script>
        <template>
          <div>{{ label }}</div>
        </template>`,
        data,
        { calls },
      )
      const Cache = compile(
        `<template>
          <Transition :css="false" @leave="components.onLeave">
            <KeepAlive>
              <slot :name="data.tab" />
            </KeepAlive>
          </Transition>
        </template>`,
        data,
        { onLeave: (_el: Element, done: () => void) => leaves.push(done) },
      )
      const App = compile(
        `<template>
          <components.Cache>
            <template #first>
              <components.Child label="one" />
            </template>
            <template #second>
              <components.Child label="two" />
            </template>
          </components.Cache>
        </template>`,
        data,
        { Cache, Child },
      )
      const { host, app } = define(App).render()
      const node = host.querySelector('div')

      for (const [tab, label] of [
        ['second', 'two'],
        ['first', 'one'],
      ]) {
        calls.length = 0
        data.value.tab = tab
        await nextTick()
        expect(calls).toEqual(['deactivated', 'activated'])
        expect(node!.textContent).toBe(label)
        // the reactivation cancelled the leave: its late end changes nothing
        expect(leaves).toHaveLength(1)
        leaves.pop()!()
        await nextTick()
        expect(host.querySelector('div')).toBe(node)
      }
      app.unmount()
    })
  })

  test('unmounts with a cached vdom slot branch behind a vapor KeepAlive', async () => {
    const data = ref({ show: true })
    const Wrapper = compile(
      `<template><KeepAlive><slot/></KeepAlive></template>`,
      data,
    )
    const App = compile(
      `<script setup>const data = _data; const components = _components</script>
      <template>
        <components.Wrapper>
          <div v-if="data.show">a</div><p v-else>b</p>
        </components.Wrapper>
      </template>`,
      data,
      { Wrapper },
      { vapor: false },
    )
    const container = document.createElement('div')
    const app = createApp(App).use(vaporInteropPlugin)
    app.mount(container)
    const first = container.querySelector('div')
    expect(container.textContent).toBe('a')

    data.value.show = false
    await nextTick()
    expect(container.textContent).toBe('b')
    data.value.show = true
    await nextTick()
    expect(container.textContent).toBe('a')
    // element content is not kept alive, as in vdom
    expect(container.querySelector('div')).not.toBe(first)

    app.unmount()
    expect(container.innerHTML).toBe('')
  })

  const childSrc = `<script setup vapor>
    import { onActivated, onDeactivated, onMounted, onUnmounted } from 'vue'
    const data = _data
    onMounted(() => data.value.log('mounted'))
    onActivated(() => data.value.log('activated'))
    onDeactivated(() => data.value.log('deactivated'))
    onUnmounted(() => data.value.log('unmounted'))
  </script>
  <template><span>child</span></template>`

  // vdom keeps a component (or Suspense) root alive only: a component below an
  // element root, or in a v-for, is mounted and unmounted as usual and never
  // sees activated / deactivated
  describe('content below an element root is not kept alive', () => {
    test.each([
      ['v-if below an element', `<div><Child v-if="data.show" /></div>`],
      [
        'dynamic component below an element',
        `<div><component :is="data.show ? Child : null" /></div>`,
      ],
      [
        'v-for below an element',
        `<div><Child v-for="i in (data.show ? [1] : [])" :key="i" /></div>`,
      ],
      ['v-for root', `<Child v-for="i in (data.show ? [1] : [])" :key="i" />`],
    ])('%s', async (_, inner) => {
      const calls: string[] = []
      const data = ref<any>({
        show: true,
        log: (s: string) => calls.push(s),
      })
      const Child = compile(childSrc, data)
      const App = compile(
        `<script setup vapor>
          const data = _data
          const Child = _components.Child
        </script>
        <template><KeepAlive>${inner}</KeepAlive></template>`,
        data,
        { Child },
      )
      const { html, app } = define(App).render()
      expect(stripAnchors(html())).toContain(`<span>child</span>`)
      expect(calls.splice(0)).toEqual(['mounted'])

      data.value.show = false
      await nextTick()
      expect(stripAnchors(html())).not.toContain(`<span>child</span>`)
      expect(calls.splice(0)).toEqual(['unmounted'])

      data.value.show = true
      await nextTick()
      expect(stripAnchors(html())).toContain(`<span>child</span>`)
      expect(calls.splice(0)).toEqual(['mounted'])

      app.unmount()
      expect(calls.splice(0)).toEqual(['unmounted'])
    })
  })

  // the fallback of a slot outlet on the cache-root chain is a cache root
  // rendered outside any branch render: it is marked (and re-activated)
  // before it is exposed
  test.each([
    ['root slot', `<slot><Counter /></slot>`],
    ['slot below a root v-if', `<slot v-if="data.outer"><Counter /></slot>`],
  ])('%s fallback is kept alive', async (_, outlet) => {
    const calls: string[] = []
    const data = ref<any>({
      outer: true,
      show: true,
      log: (s: string) => calls.push(s),
    })
    const Counter = compile(childSrc, data)
    const Wrapper = compile(
      `<script setup vapor>
        const data = _data
        const Counter = _components.Counter
      </script>
      <template><KeepAlive>${outlet}</KeepAlive></template>`,
      data,
      { Counter },
    )
    const App = compile(
      `<script setup vapor>
        const data = _data
        const Wrapper = _components.Wrapper
      </script>
      <template>
        <Wrapper><span v-if="data.show">content</span></Wrapper>
      </template>`,
      data,
      { Wrapper },
    )
    const { html } = define(App).render()
    expect(stripAnchors(html())).toBe(`<span>content</span>`)
    expect(calls.splice(0)).toEqual([])

    data.value.show = false
    await nextTick()
    expect(stripAnchors(html())).toBe(`<span>child</span>`)
    expect(calls.splice(0)).toEqual(['mounted', 'activated'])

    data.value.show = true
    await nextTick()
    expect(stripAnchors(html())).toBe(`<span>content</span>`)
    expect(calls.splice(0)).toEqual(['deactivated'])

    data.value.show = false
    await nextTick()
    expect(stripAnchors(html())).toBe(`<span>child</span>`)
    expect(calls.splice(0)).toEqual(['activated'])
  })

  // a keyed fragment below an element shares no cache state with a root of
  // the same key: the deactivated root's branch scope stays paused
  test('a keyed fragment below an element does not resume a cached root scope', async () => {
    const calls: string[] = []
    let cleanups = 0
    const data = ref<any>({
      root: true,
      innerKey: 'shared',
      setRef: (el: any) => calls.push(`ref1:${el ? 'set' : 'null'}`),
      onCleanup: () => cleanups++,
    })
    const Child = compile(`<template><span>child</span></template>`, data)
    const App = compile(
      `<script setup vapor>
        const data = _data
        const Child = _components.Child
        const vTrack = () => () => data.value.onCleanup()
      </script>
      <template>
        <KeepAlive>
          <Child v-if="data.root" key="shared" :ref="data.setRef" v-track />
          <div v-else><span :key="data.innerKey">nested</span></div>
        </KeepAlive>
      </template>`,
      data,
      { Child },
    )
    const { html } = define(App).render()
    expect(calls.splice(0)).toEqual(['ref1:set'])

    data.value.root = false
    await nextTick()
    expect(stripAnchors(html())).toBe(`<div><span>nested</span></div>`)
    expect(calls.splice(0)).toEqual(['ref1:null'])
    // as in vdom, a cached root keeps its directives
    expect(cleanups).toBe(0)

    // the root's ref effect is paused with its branch
    data.value.setRef = (el: any) => calls.push(`ref2:${el ? 'set' : 'null'}`)
    await nextTick()
    expect(calls.splice(0)).toEqual([])

    data.value.root = true
    await nextTick()
    expect(stripAnchors(html())).toBe(`<span>child</span>`)
    expect(calls.splice(0)).toEqual(['ref2:set'])
  })

  // not a parity cell: vdom calls a function ref twice on reactivation
  test('sets a ref changed while deactivated once per reactivation', async () => {
    const calls: string[] = []
    const refFn = (id: string) => (el: any) =>
      calls.push(`${id}:${el ? 'set' : 'null'}`)
    const data = ref<any>({ root: true, setRef: refFn('ref1') })
    const Child = compile(`<template><span>child</span></template>`, data)
    const App = compile(
      `<script setup vapor>
        const data = _data
        const Child = _components.Child
      </script>
      <template>
        <KeepAlive>
          <Child v-if="data.root" :ref="data.setRef" />
          <div v-else>plain</div>
        </KeepAlive>
      </template>`,
      data,
      { Child },
    )
    const { html } = define(App).render()
    expect(calls.splice(0)).toEqual(['ref1:set'])

    for (const [prev, id] of [
      ['ref1', 'ref2'],
      ['ref2', 'ref3'],
    ]) {
      data.value.root = false
      await nextTick()
      expect(calls.splice(0)).toEqual([`${prev}:null`])

      data.value.setRef = refFn(id)
      await nextTick()
      expect(calls.splice(0)).toEqual([])

      data.value.root = true
      await nextTick()
      expect(stripAnchors(html())).toBe('<span>child</span>')
      expect(calls.splice(0)).toEqual([`${id}:set`])
    }
  })

  // a ref inside v-for goes through the shared setter, whose state outlives
  // the branch render, unlike a binding's own
  test.each([
    [
      'binding',
      `<KeepAlive>
        <AsyncChild v-if="data.show" :ref="data.setRef" />
        <div v-else>plain</div>
      </KeepAlive>`,
    ],
    [
      'shared setter',
      `<div v-for="i in 1" :key="i">
        <KeepAlive>
          <AsyncChild v-if="data.show" :ref="data.setRef" />
          <div v-else>plain</div>
        </KeepAlive>
      </div>`,
    ],
  ])(
    'sets only the current ref when an async component re-entered while pending resolves (%s)',
    async (_, template) => {
      const calls: string[] = []
      const refFn = (id: string) => (el: any) =>
        calls.push(`${id}:${el ? 'set' : 'null'}`)
      const data = ref<any>({ show: true, setRef: refFn('ref1') })
      let resolve!: (comp: any) => void
      const AsyncChild = defineVaporAsyncComponent(
        () => new Promise<any>(r => (resolve = r)),
      )
      const App = compile(
        `<script setup vapor>
          const data = _data
          const AsyncChild = _components.AsyncChild
        </script>
        <template>${template}</template>`,
        data,
        { AsyncChild },
      )
      const { app } = define(App).render()

      data.value.show = false
      await nextTick()
      data.value.setRef = refFn('ref2')
      await nextTick()
      data.value.show = true
      await nextTick()
      calls.length = 0

      resolve(compile(`<template><span>inner</span></template>`, data))
      await timeout()
      await nextTick()
      expect(calls.splice(0)).toEqual(['ref2:set'])

      app.unmount()
      expect(calls).toEqual(['ref2:null'])
    },
  )

  // the branch an out-in Transition renders once the leave ends is cached by
  // the fragment rendering it: the rest of a v-else-if chain, slot content
  describe('behind an out-in Transition', () => {
    const tab = (id: string) => `<script setup>
      import { onActivated, onDeactivated, onMounted, onUnmounted } from 'vue'
      const log = _data.value.log
      onMounted(() => log('mounted:${id}'))
      onActivated(() => log('activated:${id}'))
      onDeactivated(() => log('deactivated:${id}'))
      onUnmounted(() => log('unmounted:${id}'))
    </script>
    <template><p>${id}</p></template>`
    const makeData = () => {
      const calls: string[] = []
      const dones: (() => void)[] = []
      return ref<any>({
        v: 'a',
        calls,
        dones,
        log: (s: string) => calls.push(s),
        leave: (_el: Element, done: () => void) => dones.push(done),
      })
    }
    const switchTo = async (data: any, v: string) => {
      data.value.v = v
      await nextTick()
      data.value.dones.shift()()
      await nextTick()
    }

    test('caches each branch of a v-else-if chain', async () => {
      const logs = {} as Record<'vdom' | 'vapor', string[]>
      await renderParity(
        {
          A: tab('a'),
          B: tab('b'),
          C: tab('c'),
          App: `<template>
            <Transition mode="out-in" :css="false" @leave="data.leave">
              <KeepAlive>
                <components.A v-if="data.v === 'a'" />
                <components.B v-else-if="data.v === 'b'" />
                <components.C v-else />
              </KeepAlive>
            </Transition>
          </template>`,
        },
        makeData,
        async (data, _root, mode) => {
          logs[mode] = data.value.calls
          for (const v of ['b', 'c', 'a', 'b', 'c']) await switchTo(data, v)
        },
      )
      expect(logs.vdom.filter(s => s.startsWith('mounted'))).toEqual([
        'mounted:a',
        'mounted:b',
        'mounted:c',
      ])
      expect(logs.vapor).toEqual(logs.vdom)
    })

    test('caches each branch of the content of a slot', async () => {
      const data = makeData()
      const Wrapper = compile(
        `<template>
          <Transition mode="out-in" :css="false" @leave="data.leave">
            <KeepAlive><slot /></KeepAlive>
          </Transition>
        </template>`,
        data,
      )
      const App = compile(
        `<script setup vapor>
          const data = _data
          const { Wrapper, A, B } = _components
        </script>
        <template><Wrapper><component :is="data.v === 'a' ? A : B" /></Wrapper></template>`,
        data,
        { Wrapper, A: compile(tab('a'), data), B: compile(tab('b'), data) },
      )
      const { html, app } = define(App).render()
      for (const v of ['b', 'a', 'b']) await switchTo(data, v)
      expect(stripAnchors(html())).toBe('<p>b</p>')
      app.unmount()
      expect(data.value.calls).toEqual([
        'mounted:a',
        'activated:a',
        'deactivated:a',
        'mounted:b',
        'activated:b',
        'deactivated:b',
        'activated:a',
        'deactivated:a',
        'activated:b',
        'unmounted:a',
        'deactivated:b',
        'unmounted:b',
      ])
    })
  })
})

describe('Transition inside a kept-alive component', () => {
  // vapor vs vdom: hook order and the DOM after every step
  const tr = (mode: string, inner: string) => `
    <template>
      <Transition
        ${mode ? `mode="${mode}"` : ''}
        :css="false"
        @before-enter="data.be"
        @enter="data.e"
        @after-enter="data.ae"
        @before-leave="data.bl"
        @leave="data.l"
        @after-leave="data.al"
        @leave-cancelled="data.lc"
      >
        ${inner}
      </Transition>
    </template>`
  const outIn = (inner: string) => tr('out-in', inner)
  const xOrY = `
    <div v-if="data.x" class="x" key="x">x</div>
    <div v-else class="y" key="y">y</div>
  `

  async function parity(
    srcs: Record<string, string>,
    init: Record<string, any>,
    steps: string[],
  ) {
    const logs: Record<string, string[]> = {}
    const dom = (root: HTMLElement) => stripAnchors(root.innerHTML)
    await renderParity(
      srcs,
      () => {
        const data: any = ref({
          ...init,
          dones: [] as (() => void)[],
          log: [] as string[],
          be: (el: Element) => data.value.log.push('be:' + el.className),
          e: (el: Element, done: () => void) => {
            data.value.log.push('e:' + el.className)
            data.value.dones.push(done)
          },
          ae: (el: Element) => data.value.log.push('ae:' + el.className),
          bl: (el: Element) => data.value.log.push('bl:' + el.className),
          l: (el: Element, done: () => void) => {
            data.value.log.push('l:' + el.className)
            data.value.dones.push(done)
          },
          al: (el: Element) => data.value.log.push('al:' + el.className),
          lc: (el: Element) => data.value.log.push('lc:' + el.className),
        })
        return data
      },
      async (data, root, m) => {
        const log: string[] = (logs[m] = data.value.log)
        for (const s of steps) {
          if (s === 'doneAll') {
            let n = 0
            while (data.value.dones.length && n++ < 10) {
              data.value.dones.shift()!()
              await nextTick()
            }
          } else {
            const [k, v] = s.split('=')
            data.value[k] = v === 'true' ? true : v === 'false' ? false : v
          }
          await nextTick()
          log.push(s + ' ' + dom(root))
        }
      },
    )
    expect(logs.vapor).toEqual(logs.vdom)
  }

  const inside = {
    A: outIn(xOrY),
    B: `<template><p class="b">b</p></template>`,
    App: `
      <template>
        <div class="root">
          <KeepAlive>
            <components.A v-if="data.which === 'a'" />
            <components.B v-else />
          </KeepAlive>
        </div>
      </template>`,
  }

  test('the pending branch renders where the fragment is after a deactivation', () =>
    parity(inside, { x: true, which: 'a' }, [
      'x=false',
      'which=b',
      'doneAll',
      'which=a',
      'doneAll',
    ]))

  test('deactivating during a leave is not a second leave, reactivating is not an enter', () =>
    parity(inside, { x: true, which: 'a' }, [
      'x=false',
      'which=b',
      'which=a',
      'doneAll',
      'doneAll',
    ]))

  const outside = {
    PA: `<template><div class="pa">A</div></template>`,
    PB: `<template><div class="pb">B</div></template>`,
    App: outIn(`
      <KeepAlive>
        <components.PA v-if="data.which === 'a'" />
        <components.PB v-else />
      </KeepAlive>
    `),
  }

  // coverage guards: green before the fix too
  test('going back to the leaving page', () =>
    parity(outside, { which: 'a' }, ['which=b', 'which=a', 'doneAll']))

  test('switching pages once the leave ended', () =>
    parity(outside, { which: 'a' }, [
      'which=b',
      'doneAll',
      'which=a',
      'doneAll',
    ]))

  // Without out-in the leaving element is still the current branch when the
  // component is deactivated: KeepAlive's move starts a second leave on it,
  // and reactivating cancels that leave while the element is back in place.
  test.each(['', 'in-out'])(
    'mode "%s": reactivating while the deactivation leave is pending',
    mode =>
      parity({ ...inside, A: tr(mode, xOrY) }, { x: true, which: 'a' }, [
        'x=false',
        'which=b',
        'which=a',
        'doneAll',
        'doneAll',
      ]),
  )

  // Only the settled DOM: vdom moves the element into the KeepAlive storage
  // when the deactivation leave ends and removes it from there when the
  // out-in leave ends; vapor skips the storage. The final DOM is the same.
  test('a branch replaced while its deactivation leave is in flight is removed, not kept', async () => {
    const settled: Record<string, string> = {}
    await renderParity(
      {
        A: `
          <template>
            <Transition mode="out-in" :css="false" @leave="data.l" @enter="data.e">
              <b v-if="data.show" key="c">c</b>
              <p v-else key="fb">fb</p>
            </Transition>
          </template>`,
        B: `<template><strong>B</strong></template>`,
        App: `
          <template>
            <main>
              <KeepAlive>
                <components.A v-if="data.which === 'a'" />
                <components.B v-else />
              </KeepAlive>
            </main>
          </template>`,
      },
      () => {
        const data: any = ref({
          which: 'a',
          show: false,
          dones: [] as (() => void)[],
          e: (_el: Element, done: () => void) => data.value.dones.push(done),
          l: (_el: Element, done: () => void) => data.value.dones.push(done),
        })
        return data
      },
      async (data, root, mode) => {
        data.value.which = 'b'
        await nextTick()
        data.value.show = true
        await nextTick()
        data.value.which = 'a'
        await nextTick()
        let n = 0
        while (data.value.dones.length && n++ < 20) {
          data.value.dones.shift()!()
          await nextTick()
        }
        settled[mode] = stripAnchors(root.innerHTML)
      },
    )
    expect(settled.vdom).toBe('<main><b>c</b></main>')
    expect(settled.vapor).toBe(settled.vdom)
  })
})

describe('KeepAlive with a long v-else-if chain', () => {
  // one component type on every branch, told apart by the branch key; each
  // tab logs its lifecycle and keeps a click counter in its id
  const srcs = {
    Tab:
      `<script setup>` +
      `import { ref, onActivated, onDeactivated } from 'vue'\n` +
      `const props = defineProps(['id'])\n` +
      `const n = ref(0)\n` +
      `const log = _data.value.box.log\n` +
      `log.push('setup:' + props.id)\n` +
      `onActivated(() => log.push('act:' + props.id))\n` +
      `onDeactivated(() => log.push('deact:' + props.id))\n` +
      `</script>` +
      `<template><section :id="props.id + n" @click="n++" /></template>`,
    App: `<template><KeepAlive>${ifChain(
      (i, dir) => `<components.Tab ${dir} id="t${i}" />`,
      { withElse: false },
    )}</KeepAlive></template>`,
  }

  // steps: a branch to switch to, or 'click' to bump the shown tab's counter
  async function run(steps: (number | 'click')[]) {
    const out = {} as Record<'vdom' | 'vapor', string[]>
    await renderParity(
      srcs,
      () => {
        const box = markRaw({ log: [] as string[] })
        return ref<any>({ k: 0, box })
      },
      async (data, root, mode) => {
        for (const step of steps) {
          if (step === 'click') root.querySelector('section')!.click()
          else data.value.k = step
          await nextTick()
        }
        out[mode] = [stripAnchors(root.innerHTML), data.value.box.log.join()]
      },
    )
    expect(out.vapor).toEqual(out.vdom)
    return out.vapor
  }

  test('caches every branch separately', async () => {
    const [html, log] = await run([11, 'click', 0, 11, 'click', 5, 11])
    expect(html).toBe('<section id="t112"></section>')
    expect(log).toBe(
      'setup:t0,act:t0,setup:t11,deact:t0,act:t11,deact:t11,act:t0,' +
        'deact:t0,act:t11,setup:t5,deact:t11,act:t5,deact:t5,act:t11',
    )
  })

  test('deactivates the shown branch when none matches', async () => {
    const [html, log] = await run([12, 11, 12, 11, 'click'])
    expect(html).toBe('<section id="t111"></section>')
    expect(log).toBe(
      'setup:t0,act:t0,deact:t0,setup:t11,act:t11,deact:t11,act:t11',
    )
  })
})

describe('KeepAlive caching a component that ends without a node', () => {
  const named = (name: string, body: string) => `<script setup>
      import { onUnmounted } from 'vue'
      const data = _data
      const components = _components
      defineOptions({ name: '${name}' })
      onUnmounted(() => data.value.box.log.push('${name}'))
    </script>
    <template>
      ${body}
    </template>`
  const shapes: Record<string, string> = {
    'renders nothing': '',
    'ends with a component rendering nothing': `<p>e</p>
      <components.Nothing />`,
  }

  // text and the components unmounted by each step
  async function run(shape: string, steps: Record<string, any>[]) {
    const out = {} as Record<'vdom' | 'vapor', string[]>
    await renderParity(
      {
        Nothing: named('Nothing', ''),
        E: named('E', shapes[shape]),
        A: named('A', '<p>a</p>'),
        B: named('B', '<p>b</p>'),
        App: `<template>
          <KeepAlive v-if="data.alive" :include="data.include" :max="data.max">
            <components.A v-if="data.view === 'A'" />
            <components.E v-else-if="data.view === 'E'" />
            <components.B v-else />
          </KeepAlive>
        </template>`,
      },
      () => {
        const box = markRaw({ log: [] as string[] })
        return ref<any>({ alive: true, view: 'E', box })
      },
      async (data, root, mode) => {
        out[mode] = []
        for (const step of steps) {
          Object.assign(data.value, step)
          await nextTick()
          const unmounted = data.value.box.log.splice(0).sort()
          out[mode].push(`${root.textContent} [${unmounted}]`)
        }
      },
    )
    expect(out.vapor).toEqual(out.vdom)
    return out.vapor
  }

  describe.each(Object.keys(shapes))('one that %s', shape => {
    const e = shape === 'renders nothing' ? '' : 'e'
    const unmountedE = shape === 'renders nothing' ? 'E' : 'E,Nothing'

    test('is unmounted with the KeepAlive', async () => {
      expect(await run(shape, [{ view: 'A' }, { alive: false }])).toEqual([
        'a []',
        ` [A,${unmountedE}]`,
      ])
    })

    test('is pruned when include stops matching it', async () => {
      expect(
        await run(shape, [
          { include: 'A,E' },
          { view: 'A' },
          { include: 'A' },
          { view: 'E' },
        ]),
      ).toEqual([`${e} []`, 'a []', `a [${unmountedE}]`, `${e} []`])
    })

    test('is pruned when the cache exceeds max', async () => {
      expect(
        await run(shape, [
          { max: 2 },
          { view: 'A' },
          { view: 'B' },
          { view: 'E' },
        ]),
      ).toEqual([`${e} []`, 'a []', `b [${unmountedE}]`, `${e} [A]`])
    })
  })
})

describe('KeepAlive caching vdom content', () => {
  test('a slot vnode used as a component tag is cached under its own key', async () => {
    const data = ref({ show: true, shared: 0 })
    const api = { inc: () => {}, watched: 0 }
    const Counter = compile(
      `<script setup>
        import { ref, watch } from 'vue'
        const data = _data
        const api = _components.api
        const n = ref(0)
        api.inc = () => n.value++
        watch(
          () => data.value.shared,
          () => api.watched++,
        )
      </script>
      <template>
        <div>{{ n }}</div>
      </template>`,
      data,
      { api },
      { vapor: false },
    )
    const Host = compile(
      `<script setup vapor>
        const props = defineProps(['node'])
        const data = _data
        const Panel = props.node
      </script>
      <template>
        <KeepAlive>
          <Panel v-if="data.show" />
          <div v-else />
        </KeepAlive>
      </template>`,
      data,
    )
    const Forward = compile(
      `<script setup>
        const Host = _components.Host
      </script>
      <template>
        <Host :node="$slots.default()[0]" />
      </template>`,
      data,
      { Host },
      { vapor: false },
    )
    const App = compile(
      `<script setup>
        const Forward = _components.Forward
        const Counter = _components.Counter
      </script>
      <template>
        <Forward>
          <Counter key="draft" />
        </Forward>
      </template>`,
      data,
      { Forward, Counter },
      { vapor: false },
    )
    const container = document.createElement('div')
    const app = createApp(App)
    app.use(vaporInteropPlugin)
    app.mount(container)

    api.inc()
    await nextTick()
    expect(container.innerHTML).toBe('<div>1</div><!--if-->')

    data.value.show = false
    await nextTick()
    data.value.show = true
    await nextTick()
    expect(container.innerHTML).toBe('<div>1</div><!--if-->')

    app.unmount()
    data.value.shared++
    await nextTick()
    expect(api.watched).toBe(0)
  })

  test('a null-keyed vnode mounts when its branch renders inside another keyed render', async () => {
    const data = ref({ first: true, side: 'initial' })
    const api: { done?: () => void } = {}
    const panel = markRaw(h({ render: () => h('p', 'panel') }))
    const A = compile(
      `<template>
        <div>A</div>
      </template>`,
      data,
    )
    // finishes the pending leave from inside the second KeepAlive's keyed render
    const Finisher = compile(
      `<script setup vapor>
        const api = _components.api
        if (api.done) {
          const done = api.done
          api.done = undefined
          done()
        }
      </script>
      <template>
        <i>f</i>
      </template>`,
      data,
      { api },
    )
    const App = compile(
      `<script setup vapor>
        const data = _data
        const { A, Finisher, panel, api } = _components
        const saveDone = (el, done) => (api.done = done)
      </script>
      <template>
        <Transition mode="out-in" :css="false" @leave="saveDone">
          <KeepAlive>
            <component
              :is="data.first ? A : panel"
              :key="data.first ? 'shared' : null"
            />
          </KeepAlive>
        </Transition>
        <KeepAlive>
          <Finisher :key="data.side" />
        </KeepAlive>
      </template>`,
      data,
      { A, Finisher, panel, api },
    )
    const container = document.createElement('div')
    const app = createVaporApp(App)
    app.use(vaporInteropPlugin)
    app.mount(container)

    data.value.first = false
    await nextTick()
    expect(container.innerHTML).toBe(
      '<div>A</div><!--dynamic-component--><i>f</i><!--keyed-->',
    )

    data.value.side = 'shared'
    await nextTick()
    expect(container.innerHTML).toBe(
      '<p>panel</p><!--dynamic-component--><i>f</i><!--keyed-->',
    )

    app.unmount()
  })
})

describe('KeepAlive with a filter that finishes a pending leave', () => {
  const settle = async () => {
    await nextTick()
    await timeout()
    await nextTick()
  }
  // a RegExp whose test() ends the held out-in leave for `name`
  const setup = (name: string, result: boolean) => {
    const api: {
      done?: () => void
      armed: boolean
      finish: () => void
      [key: string]: any
    } = {
      armed: true,
      finish() {
        const done = api.done
        api.done = undefined
        if (done) done()
      },
    }
    const rule = /never/
    rule.test = (value: string) => {
      if (value === name && api.armed) api.finish()
      return value === name ? result : !result
    }
    return { api, rule }
  }

  test('keeps the incoming branch alive when the filter evicts the entry it re-validates', async () => {
    const { api, rule } = setup('PageA', true)
    const unmountedB = vi.fn()
    const data = ref<any>({})
    const PageA = compile(
      `<script setup vapor>
        defineOptions({ name: 'PageA' })
      </script>
      <template>
        <p>page a</p>
      </template>`,
      data,
    )
    const Loading = compile(
      `<template>
        <em>loading</em>
      </template>`,
      data,
    )
    let resolvePageA!: () => void
    const AsyncPageA = defineVaporAsyncComponent({
      loader: () => new Promise<any>(r => (resolvePageA = () => r(PageA))),
      loadingComponent: Loading,
      delay: 0,
    })
    const B = compile(
      `<script setup vapor>
        import { ref, onUnmounted } from 'vue'
        defineOptions({ name: 'B' })
        const api = _components.api
        const n = ref(1)
        api.inc = () => n.value++
        onUnmounted(api.unmountedB)
      </script>
      <template>
        <button>B{{ n }}</button>
      </template>`,
      data,
      { api: extend(api, { unmountedB }) },
    )
    const App = compile(
      `<script setup vapor>
        const data = _data
        const { api, rule } = _components
        const save = (el, done) => (api.done = done)
      </script>
      <template>
        <Transition mode="out-in" :css="false" @leave="save">
          <KeepAlive :max="1" :exclude="rule">
            <component :is="data.view" />
          </KeepAlive>
        </Transition>
      </template>`,
      data,
      { api, rule },
    )
    data.value.view = markRaw(AsyncPageA)
    const container = document.createElement('div')
    const app = createVaporApp(App)
    app.mount(container)
    await settle()

    data.value.view = 'div'
    await settle()
    api.finish()
    await settle()

    // B waits for the div to leave; resolving PageA re-validates its entry
    // and the filter lets B in, which evicts PageA
    data.value.view = markRaw(B)
    await settle()
    resolvePageA()
    await settle()
    api.inc()
    await settle()
    expect(container.innerHTML).toBe(
      '<button>B2</button><!--dynamic-component-->',
    )

    data.value.view = 'div'
    await settle()
    api.finish()
    await settle()
    data.value.view = markRaw(B)
    await settle()
    api.finish()
    await settle()
    api.inc()
    await settle()
    expect(unmountedB).not.toHaveBeenCalled()
    expect(container.innerHTML).toBe(
      '<button>B3</button><!--dynamic-component-->',
    )

    app.unmount()
  })

  test('a render re-entered while a branch is marked sees its branch key', async () => {
    const { api, rule } = setup('Driver', true)
    api.armed = false
    const counterSetup = vi.fn()
    const data = ref<any>({ view: 'div' })
    const Counter = compile(
      `<script setup vapor>
        import { ref } from 'vue'
        defineOptions({ name: 'Counter' })
        const api = _components.api
        const n = ref(0)
        api.inc = () => n.value++
        api.counterSetup()
      </script>
      <template>
        <button>C{{ n }}</button>
      </template>`,
      data,
      { api: extend(api, { counterSetup }) },
    )
    const Other = compile(
      `<script setup vapor>
        defineOptions({ name: 'Other' })
      </script>
      <template>
        <i>other</i>
      </template>`,
      data,
    )
    // finishes the held leave from inside the second KeepAlive's keyed render
    const Driver = compile(
      `<script setup vapor>
        defineOptions({ name: 'Driver' })
        _components.api.finish()
      </script>
      <template>
        <i>driver</i>
      </template>`,
      data,
      { api },
    )
    const App = compile(
      `<script setup vapor>
        const data = _data
        const { api, rule } = _components
        const save = (el, done) => (api.done = done)
      </script>
      <template>
        <Transition mode="out-in" :css="false" @leave="save">
          <KeepAlive>
            <component :is="data.view" />
          </KeepAlive>
        </Transition>
        <KeepAlive :include="rule">
          <component :is="data.side" :key="data.side.name" />
        </KeepAlive>
      </template>`,
      data,
      { api, rule },
    )
    data.value.side = markRaw(Other)
    const container = document.createElement('div')
    const app = createVaporApp(App)
    app.mount(container)
    await settle()

    // Counter mounts inside Driver's keyed render
    data.value.view = markRaw(Counter)
    await settle()
    data.value.side = markRaw(Driver)
    await settle()
    api.inc()
    await settle()
    expect(container.innerHTML).toBe(
      '<button>C1</button><!--dynamic-component--><i>driver</i><!--dynamic-component-->',
    )

    data.value.view = 'div'
    await settle()
    api.finish()
    await settle()

    // and comes back while Driver is marked on its way out
    data.value.view = markRaw(Counter)
    await settle()
    api.armed = true
    data.value.side = markRaw(Other)
    await settle()
    expect(counterSetup).toHaveBeenCalledTimes(1)
    expect(container.innerHTML).toBe(
      '<button>C1</button><!--dynamic-component--><i>other</i><!--dynamic-component-->',
    )

    app.unmount()
  })
})

// the scope a branch left paused stops when its cached root is reused
describe('KeepAlive branch effects of a cached slot shown again', () => {
  const mountListener = (slots: string, vapor: boolean) => {
    const log: string[] = []
    const data = ref<any>({ tab: 'a', alt: false })
    const listen = (el: Element) => {
      const handler = () => log.push('click')
      el.addEventListener('click', handler)
      return () => el.removeEventListener('click', handler)
    }
    const Child = compile(
      `<script setup${vapor ? ' vapor' : ''}>
        const n = 1
      </script>
      <template>
        <button>{{ n }}</button>
      </template>`,
      data,
      {},
      { vapor },
    )
    const Cache = compile(
      `<template>
        <KeepAlive>
          <slot :name="data.tab" />
        </KeepAlive>
      </template>`,
      data,
    )
    const App = compile(
      `<script setup vapor>
        const data = _data
        const { Cache, Child, listen: vListen } = _components
      </script>
      <template>
        <Cache>
          ${slots}
        </Cache>
      </template>`,
      data,
      { Cache, Child, listen },
    )
    const host = document.createElement('div')
    const app = createVaporApp(App)
    if (!vapor) app.use(vaporInteropPlugin)
    app.mount(host)
    return { data, host, app, log }
  }

  test.each([true, false])(
    'binds a directive on a slot root once (vapor child: %s)',
    async vapor => {
      const { data, host, app, log } = mountListener(
        `<template #a>
          <Child v-listen key="a" />
        </template>
        <template #b>
          <Child key="b" />
        </template>`,
        vapor,
      )
      const button = host.querySelector('button')!

      data.value.tab = 'b'
      await nextTick()
      const other = host.querySelector('button')
      expect(other).toBeTruthy()
      expect(other).not.toBe(button)
      data.value.tab = 'a'
      await nextTick()
      expect(host.querySelector('button')).toBe(button)
      button.click()
      expect(log).toEqual(['click'])
      app.unmount()
    },
  )

  test.each([true, false])(
    'binds a directive on the root of a conditional slot once (vapor child: %s)',
    async vapor => {
      const { data, host, app, log } = mountListener(
        `<template #a v-if="!data.alt">
          <Child v-listen key="a" />
        </template>
        <template #a v-else>
          <Child key="b" />
        </template>`,
        vapor,
      )
      const button = host.querySelector('button')!

      data.value.alt = true
      await nextTick()
      const other = host.querySelector('button')
      expect(other).toBeTruthy()
      expect(other).not.toBe(button)
      data.value.alt = false
      await nextTick()
      expect(host.querySelector('button')).toBe(button)
      button.click()
      expect(log).toEqual(['click'])
      app.unmount()
    },
  )

  test.each([true, false])(
    'cleans up a directive when a cached component is reused by another slot (vapor child: %s)',
    async vapor => {
      const { data, host, app, log } = mountListener(
        `<template #a>
          <Child v-listen />
        </template>
        <template #b>
          <Child />
        </template>`,
        vapor,
      )
      const button = host.querySelector('button')!
      button.click()
      expect(log).toEqual(['click'])

      log.length = 0
      data.value.tab = 'b'
      await nextTick()
      expect(host.querySelector('button')).toBe(button)
      button.click()
      expect(log).toEqual([])
      app.unmount()
    },
  )

  test.each([true, false])(
    'binds a directive once when a cached component is reused by another slot with the same directive (vapor child: %s)',
    async vapor => {
      const { data, host, app, log } = mountListener(
        `<template #a>
          <Child v-listen />
        </template>
        <template #b>
          <Child v-listen />
        </template>`,
        vapor,
      )
      const button = host.querySelector('button')!

      data.value.tab = 'b'
      await nextTick()
      expect(host.querySelector('button')).toBe(button)
      button.click()
      expect(log).toEqual(['click'])
      app.unmount()
    },
  )

  test('cleans up a directive when a cached component is reused by a third slot after deactivation', async () => {
    const { data, host, app, log } = mountListener(
      `<template #a>
        <Child v-listen />
      </template>
      <template #b>
        <Child key="other" />
      </template>
      <template #c>
        <Child />
      </template>`,
      true,
    )
    const button = host.querySelector('button')!

    data.value.tab = 'b'
    await nextTick()
    expect(host.querySelector('button')).not.toBe(button)
    data.value.tab = 'c'
    await nextTick()
    expect(host.querySelector('button')).toBe(button)
    button.click()
    expect(log).toEqual([])
    app.unmount()
  })

  test('cleans up a directive when two slots share an explicit key', async () => {
    const { data, host, app, log } = mountListener(
      `<template #a>
        <Child key="shared" v-listen />
      </template>
      <template #b>
        <Child key="shared" />
      </template>`,
      true,
    )
    const button = host.querySelector('button')!

    data.value.tab = 'b'
    await nextTick()
    expect(host.querySelector('button')).toBe(button)
    button.click()
    expect(log).toEqual([])
    app.unmount()
  })

  test('only calls the new slot ref when a pending async component is reused by another slot', async () => {
    const calls: string[] = []
    const ref1 = (el: any) => calls.push(`r1:${el ? 'set' : 'null'}`)
    const ref2 = (el: any) => calls.push(`r2:${el ? 'set' : 'null'}`)
    const data = ref<any>({ tab: 'a' })
    let resolve!: (comp: any) => void
    const AsyncChild = defineVaporAsyncComponent(
      () => new Promise<any>(r => (resolve = r)),
    )
    const Cache = compile(
      `<template>
        <KeepAlive>
          <slot :name="data.tab" />
        </KeepAlive>
      </template>`,
      data,
    )
    const App = compile(
      `<script setup vapor>
        const { Cache, AsyncChild, ref1, ref2 } = _components
      </script>
      <template>
        <Cache>
          <template #a>
            <AsyncChild :ref="ref1" />
          </template>
          <template #b>
            <AsyncChild :ref="ref2" />
          </template>
        </Cache>
      </template>`,
      data,
      { Cache, AsyncChild, ref1, ref2 },
    )
    const { app } = define(App).render()

    data.value.tab = 'b'
    await nextTick()
    calls.length = 0

    resolve(compile(`<template><span>inner</span></template>`, data))
    await timeout()
    await nextTick()
    expect(calls).toEqual(['r2:set'])
    app.unmount()
  })

  test('cleans up a directive when a cached slot root is reused by a nested fragment in another slot', async () => {
    const { data, host, app, log } = mountListener(
      `<template #a>
        <Child v-listen />
      </template>
      <template #b>
        <Child v-if="!data.alt" />
      </template>`,
      true,
    )
    const button = host.querySelector('button')!

    data.value.tab = 'b'
    await nextTick()
    expect(host.querySelector('button')).toBe(button)
    button.click()
    expect(log).toEqual([])
    app.unmount()
  })
})

describe('KeepAlive rebinding inputs across call sites', () => {
  test.each([true, false])(
    'updates props and slots when a cached component is reused by another slot (vapor child: %s)',
    async vapor => {
      const data = ref({ tab: 'inbox' })
      const Tabs = compile(
        `<script setup vapor>
          defineProps(['tab'])
        </script>
        <template>
          <KeepAlive>
            <slot :name="tab" />
          </KeepAlive>
        </template>`,
        data,
      )
      const MailList = compile(
        `<script setup${vapor ? ' vapor' : ''}>
          defineProps(['folder'])
        </script>
        <template>
          <section>
            <h3>{{ folder }}</h3>
            <p><slot /></p>
            <input placeholder="搜索" />
          </section>
        </template>`,
        data,
        {},
        { vapor },
      )
      const App = compile(
        `<script setup vapor>
          const data = _data
          const { Tabs, MailList } = _components
        </script>
        <template>
          <Tabs :tab="data.tab">
            <template #inbox>
              <MailList folder="inbox">收件箱为空</MailList>
            </template>
            <template #sent>
              <MailList folder="sent">没有已发送邮件</MailList>
            </template>
          </Tabs>
        </template>`,
        data,
        { Tabs, MailList },
      )
      const host = document.createElement('div')
      const app = createVaporApp(App)
      if (!vapor) app.use(vaporInteropPlugin)
      app.mount(host)

      const section = host.querySelector('section')!
      const input = host.querySelector('input')!
      expect(host.querySelector('h3')!.textContent).toBe('inbox')
      expect(host.querySelector('p')!.textContent).toBe('收件箱为空')
      input.value = 'typed'

      data.value.tab = 'sent'
      await nextTick()
      expect(host.querySelector('section')).toBe(section)
      expect(host.querySelector('h3')!.textContent).toBe('sent')
      expect(host.querySelector('p')!.textContent).toBe('没有已发送邮件')
      expect(host.querySelector('input')!.value).toBe('typed')

      data.value.tab = 'inbox'
      await nextTick()
      expect(host.querySelector('section')).toBe(section)
      expect(host.querySelector('h3')!.textContent).toBe('inbox')
      expect(host.querySelector('p')!.textContent).toBe('收件箱为空')
      expect(host.querySelector('input')!.value).toBe('typed')

      app.unmount()
    },
  )

  test.each([true, false])(
    'preserves slot child state when re-entering the same call site (vapor child: %s)',
    async vapor => {
      const data = ref({ show: true, tab: 'inbox' })
      const Counter = compile(
        `<script setup vapor>
          import { ref } from 'vue'
          const count = ref(0)
        </script>
        <template>
          <button @click="count++">{{ count }}</button>
        </template>`,
        data,
      )
      const Wrapper = compile(
        `<script setup${vapor ? ' vapor' : ''}>
          defineProps(['label'])
        </script>
        <template>
          <section>
            <span>{{ label }}</span>
            <slot />
          </section>
        </template>`,
        data,
        {},
        { vapor },
      )
      const Other = compile(
        `<template>
          <p>other</p>
        </template>`,
        data,
      )
      const Tabs = compile(
        `<script setup vapor>
          defineProps(['tab'])
        </script>
        <template>
          <KeepAlive>
            <slot :name="tab" />
          </KeepAlive>
        </template>`,
        data,
      )
      const App = compile(
        `<script setup vapor>
          const data = _data
          const { Tabs, Wrapper, Counter, Other } = _components
        </script>
        <template>
          <div id="if-host">
            <KeepAlive>
              <Wrapper v-if="data.show" label="v-if"><Counter /></Wrapper>
            </KeepAlive>
          </div>
          <div id="slot-host">
            <Tabs :tab="data.tab">
              <template #inbox>
                <Wrapper label="inbox"><Counter /></Wrapper>
              </template>
              <template #other>
                <Other />
              </template>
            </Tabs>
          </div>
        </template>`,
        data,
        { Tabs, Wrapper, Counter, Other },
      )
      const host = document.createElement('div')
      const app = createVaporApp(App)
      if (!vapor) app.use(vaporInteropPlugin)
      app.mount(host)

      const ifHost = host.querySelector('#if-host')!
      const slotHost = host.querySelector('#slot-host')!
      const ifBtn = ifHost.querySelector('button')!
      const slotBtn = slotHost.querySelector('button')!
      ifBtn.click()
      slotBtn.click()
      slotBtn.click()
      await nextTick()
      expect(ifBtn.textContent).toBe('1')
      expect(slotBtn.textContent).toBe('2')

      data.value.show = false
      data.value.tab = 'other'
      await nextTick()
      expect(ifHost.querySelector('button')).toBeNull()
      expect(slotHost.textContent).toBe('other')

      data.value.show = true
      data.value.tab = 'inbox'
      await nextTick()
      expect(ifHost.querySelector('button')).toBe(ifBtn)
      expect(ifHost.querySelector('button')!.textContent).toBe('1')
      expect(slotHost.querySelector('button')).toBe(slotBtn)
      expect(slotHost.querySelector('button')!.textContent).toBe('2')

      app.unmount()
    },
  )

  test.each([true, false])(
    'switches between missing slot fallback and provided slot across call sites (vapor child: %s)',
    async vapor => {
      const data = ref({ tab: 'empty' })
      const activated: string[] = []
      const Tabs = compile(
        `<script setup vapor>
          defineProps(['tab'])
        </script>
        <template>
          <KeepAlive>
            <slot :name="tab" />
          </KeepAlive>
        </template>`,
        data,
      )
      const Card = compile(
        `<script setup${vapor ? ' vapor' : ''}>
          import { onActivated, useSlots } from 'vue'
          const props = defineProps(['title'])
          const slots = useSlots()
          const { activated } = _components
          onActivated(() => {
            activated.push(
              props.title + ':' + ('default' in slots) + ':' + Object.keys(slots).join(','),
            )
          })
        </script>
        <template>
          <article>
            <h3>{{ title }}</h3>
            <p><slot>fallback</slot></p>
          </article>
        </template>`,
        data,
        { activated },
        { vapor },
      )
      const App = compile(
        `<script setup vapor>
          const data = _data
          const { Tabs, Card } = _components
        </script>
        <template>
          <Tabs :tab="data.tab">
            <template #empty>
              <Card title="empty" />
            </template>
            <template #filled>
              <Card title="filled">custom body</Card>
            </template>
          </Tabs>
        </template>`,
        data,
        { Tabs, Card },
      )
      const host = document.createElement('div')
      const app = createVaporApp(App)
      if (!vapor) app.use(vaporInteropPlugin)
      app.mount(host)

      const article = host.querySelector('article')!
      expect(host.querySelector('h3')!.textContent).toBe('empty')
      expect(host.querySelector('p')!.textContent).toBe('fallback')
      expect(activated).toEqual(['empty:false:'])

      data.value.tab = 'filled'
      await nextTick()
      expect(host.querySelector('article')).toBe(article)
      expect(host.querySelector('h3')!.textContent).toBe('filled')
      expect(host.querySelector('p')!.textContent).toBe('custom body')
      expect(activated).toEqual(['empty:false:', 'filled:true:default'])

      data.value.tab = 'empty'
      await nextTick()
      expect(host.querySelector('article')).toBe(article)
      expect(host.querySelector('h3')!.textContent).toBe('empty')
      expect(host.querySelector('p')!.textContent).toBe('fallback')
      expect(activated).toEqual([
        'empty:false:',
        'filled:true:default',
        'empty:false:',
      ])

      app.unmount()
    },
  )

  test.each([true, false])(
    'rebinds scoped slots, attrs, and emit listeners across call sites (vapor child: %s)',
    async vapor => {
      const data = ref({ tab: 'a', aLabel: 'A0', bLabel: 'B0' })
      const pings: string[] = []
      const Tabs = compile(
        `<script setup vapor>
          defineProps(['tab'])
        </script>
        <template>
          <KeepAlive>
            <slot :name="tab" />
          </KeepAlive>
        </template>`,
        data,
      )
      const Child = compile(
        `<script setup${vapor ? ' vapor' : ''}>
          defineProps(['folder'])
          const emit = defineEmits(['ping'])
        </script>
        <template>
          <section>
            <p><slot :folder="folder" /></p>
            <button @click="emit('ping', folder)">ping</button>
          </section>
        </template>`,
        data,
        {},
        { vapor },
      )
      const App = compile(
        `<script setup vapor>
          const data = _data
          const { Tabs, Child, pings } = _components
        </script>
        <template>
          <Tabs :tab="data.tab">
            <template #a>
              <Child :folder="data.aLabel" @ping="v => pings.push('a:' + v)">
                <template #default="{ folder }">slotA:{{ folder }}</template>
              </Child>
            </template>
            <template #b>
              <Child :folder="data.bLabel" title="b-tip" @ping="v => pings.push('b:' + v)">
                <template #default="{ folder }">slotB:{{ folder }}</template>
              </Child>
            </template>
          </Tabs>
        </template>`,
        data,
        { Tabs, Child, pings },
      )
      const host = document.createElement('div')
      const app = createVaporApp(App)
      if (!vapor) app.use(vaporInteropPlugin)
      app.mount(host)

      const section = host.querySelector('section')!
      expect(host.querySelector('p')!.textContent).toBe('slotA:A0')
      expect(section.hasAttribute('title')).toBe(false)
      host.querySelector('button')!.click()
      expect(pings).toEqual(['a:A0'])

      data.value.tab = 'b'
      await nextTick()
      expect(host.querySelector('section')).toBe(section)
      expect(host.querySelector('p')!.textContent).toBe('slotB:B0')
      expect(section.getAttribute('title')).toBe('b-tip')
      host.querySelector('button')!.click()
      expect(pings).toEqual(['a:A0', 'b:B0'])

      data.value.bLabel = 'B1'
      await nextTick()
      expect(host.querySelector('p')!.textContent).toBe('slotB:B1')

      data.value.tab = 'a'
      await nextTick()
      expect(host.querySelector('section')).toBe(section)
      expect(host.querySelector('p')!.textContent).toBe('slotA:A0')
      expect(section.hasAttribute('title')).toBe(false)
      host.querySelector('button')!.click()
      expect(pings).toEqual(['a:A0', 'b:B0', 'a:A0'])

      app.unmount()
    },
  )

  test.each([true, false])(
    'rebinds props and dynamic slots atomically without retaining old call site deps (vapor child: %s)',
    async vapor => {
      const data = ref<any>({
        tab: 'a',
        aItem: { name: 'a0' },
        bItem: { name: 'b0' },
        aShow: true,
        bShow: true,
      })
      const seen: string[] = []
      const Tabs = compile(
        `<script setup vapor>
          defineProps(['tab'])
        </script>
        <template>
          <KeepAlive>
            <slot :name="tab" />
          </KeepAlive>
        </template>`,
        data,
      )
      const Child = compile(
        `<script setup${vapor ? ' vapor' : ''}>
          import { useSlots, watchSyncEffect } from 'vue'
          const props = defineProps(['item'])
          const slots = useSlots()
          const { seen } = _components
          watchSyncEffect(() => {
            if (slots.foo) seen.push(props.item.name)
          })
        </script>
        <template>
          <div><slot name="foo">none</slot></div>
        </template>`,
        data,
        { seen },
        { vapor },
      )
      const App = compile(
        `<script setup vapor>
          const data = _data
          const { Tabs, Child } = _components
        </script>
        <template>
          <Tabs :tab="data.tab">
            <template #a>
              <Child :item="data.aItem">
                <template v-if="data.aShow" #foo>fooA</template>
              </Child>
            </template>
            <template #b>
              <Child :item="undefined" />
            </template>
            <template #c>
              <Child :item="data.bItem">
                <template v-if="data.bShow" #foo>fooC</template>
              </Child>
            </template>
          </Tabs>
        </template>`,
        data,
        { Tabs, Child },
      )
      const host = document.createElement('div')
      const app = createVaporApp(App)
      if (!vapor) app.use(vaporInteropPlugin)
      app.mount(host)

      const div = host.querySelector('div')!
      expect(div.textContent).toBe('fooA')
      expect(seen).toEqual(['a0'])

      // switch to slot without foo and with undefined item: must update atomically
      data.value.aItem = undefined
      data.value.tab = 'b'
      await nextTick()
      expect(host.querySelector('div')).toBe(div)
      expect(div.textContent).toBe('none')
      expect(seen).toEqual(['a0'])

      // mutating old call site's refs must not affect the rebound instance
      data.value.aShow = false
      await nextTick()
      expect(div.textContent).toBe('none')

      data.value.tab = 'c'
      await nextTick()
      expect(host.querySelector('div')).toBe(div)
      expect(div.textContent).toBe('fooC')
      expect(seen).toEqual(['a0', 'b0'])

      data.value.bShow = false
      await nextTick()
      expect(div.textContent).toBe('none')

      app.unmount()
    },
  )

  test.each([true, false])(
    'updates props and slots across v-if branches sharing an explicit key (vapor child: %s)',
    async vapor => {
      const data = ref({ tab: 'inbox', keyA: 'shared', keyB: 'shared' })
      const MailList = compile(
        `<script setup${vapor ? ' vapor' : ''}>
          defineProps(['folder'])
        </script>
        <template>
          <section>
            <h3>{{ folder }}</h3>
            <p><slot /></p>
            <input />
          </section>
        </template>`,
        data,
        {},
        { vapor },
      )
      const App = compile(
        `<script setup vapor>
          const data = _data
          const { MailList } = _components
        </script>
        <template>
          <KeepAlive>
            <MailList v-if="data.tab === 'inbox'" :key="data.keyA" folder="inbox">收件箱为空</MailList>
            <MailList v-else :key="data.keyB" folder="sent">没有已发送邮件</MailList>
          </KeepAlive>
        </template>`,
        data,
        { MailList },
      )
      const host = document.createElement('div')
      const app = createVaporApp(App)
      if (!vapor) app.use(vaporInteropPlugin)
      app.mount(host)

      const section = host.querySelector('section')!
      host.querySelector('input')!.value = 'typed'
      expect(host.querySelector('h3')!.textContent).toBe('inbox')
      expect(host.querySelector('p')!.textContent).toBe('收件箱为空')

      data.value.tab = 'sent'
      await nextTick()
      expect(host.querySelector('section')).toBe(section)
      expect(host.querySelector('h3')!.textContent).toBe('sent')
      expect(host.querySelector('p')!.textContent).toBe('没有已发送邮件')
      expect(host.querySelector('input')!.value).toBe('typed')

      data.value.tab = 'inbox'
      await nextTick()
      expect(host.querySelector('section')).toBe(section)
      expect(host.querySelector('h3')!.textContent).toBe('inbox')
      expect(host.querySelector('p')!.textContent).toBe('收件箱为空')
      expect(host.querySelector('input')!.value).toBe('typed')

      app.unmount()
    },
  )

  test.each([true, false])(
    'updates props and slots when switching between slot content and slot fallback (vapor child: %s)',
    async vapor => {
      const data = ref({ tab: 'inbox' })
      const MailList = compile(
        `<script setup${vapor ? ' vapor' : ''}>
          defineProps(['folder'])
        </script>
        <template>
          <section>
            <h3>{{ folder }}</h3>
            <p><slot /></p>
          </section>
        </template>`,
        data,
        {},
        { vapor },
      )
      const Tabs = compile(
        `<script setup vapor>
          defineProps(['tab'])
          const { MailList } = _components
        </script>
        <template>
          <KeepAlive>
            <slot :name="tab">
              <MailList folder="fallback">默认空</MailList>
            </slot>
          </KeepAlive>
        </template>`,
        data,
        { MailList },
      )
      const App = compile(
        `<script setup vapor>
          const data = _data
          const { Tabs, MailList } = _components
        </script>
        <template>
          <Tabs :tab="data.tab">
            <template #inbox>
              <MailList folder="inbox">收件箱为空</MailList>
            </template>
          </Tabs>
        </template>`,
        data,
        { Tabs, MailList },
      )
      const host = document.createElement('div')
      const app = createVaporApp(App)
      if (!vapor) app.use(vaporInteropPlugin)
      app.mount(host)

      const section = host.querySelector('section')!
      expect(host.querySelector('h3')!.textContent).toBe('inbox')
      expect(host.querySelector('p')!.textContent).toBe('收件箱为空')

      data.value.tab = 'missing'
      await nextTick()
      expect(host.querySelector('section')).toBe(section)
      expect(host.querySelector('h3')!.textContent).toBe('fallback')
      expect(host.querySelector('p')!.textContent).toBe('默认空')

      data.value.tab = 'inbox'
      await nextTick()
      expect(host.querySelector('section')).toBe(section)
      expect(host.querySelector('h3')!.textContent).toBe('inbox')
      expect(host.querySelector('p')!.textContent).toBe('收件箱为空')

      app.unmount()
    },
  )

  test.each([true, false])(
    'updates props and slots when a nested v-if toggles against a slot fallback reusing the same component (vapor child: %s)',
    async vapor => {
      const data = ref({ show: true })
      const MailList = compile(
        `<script setup${vapor ? ' vapor' : ''}>
          defineProps(['folder'])
        </script>
        <template>
          <section>
            <h3>{{ folder }}</h3>
            <p><slot /></p>
          </section>
        </template>`,
        data,
        {},
        { vapor },
      )
      const Wrapper = compile(
        `<script setup vapor>
          const { MailList } = _components
        </script>
        <template>
          <KeepAlive>
            <slot>
              <MailList folder="fallback">默认空</MailList>
            </slot>
          </KeepAlive>
        </template>`,
        data,
        { MailList },
      )
      const App = compile(
        `<script setup vapor>
          const data = _data
          const { Wrapper, MailList } = _components
        </script>
        <template>
          <Wrapper>
            <MailList v-if="data.show" folder="main">主内容</MailList>
          </Wrapper>
        </template>`,
        data,
        { Wrapper, MailList },
      )
      const host = document.createElement('div')
      const app = createVaporApp(App)
      if (!vapor) app.use(vaporInteropPlugin)
      app.mount(host)

      const section = host.querySelector('section')!
      expect(host.querySelector('h3')!.textContent).toBe('main')
      expect(host.querySelector('p')!.textContent).toBe('主内容')

      data.value.show = false
      await nextTick()
      expect(host.querySelector('section')).toBe(section)
      expect(host.querySelector('h3')!.textContent).toBe('fallback')
      expect(host.querySelector('p')!.textContent).toBe('默认空')

      data.value.show = true
      await nextTick()
      expect(host.querySelector('section')).toBe(section)
      expect(host.querySelector('h3')!.textContent).toBe('main')
      expect(host.querySelector('p')!.textContent).toBe('主内容')

      app.unmount()
    },
  )

  test.each([true, false])(
    'updates props and slots for an async component reused across slots (vapor child: %s)',
    async vapor => {
      const data = ref({ tab: 'inbox' })
      let resolve!: (comp: any) => void
      const MailList = compile(
        `<script setup${vapor ? ' vapor' : ''}>
          defineProps(['folder'])
        </script>
        <template>
          <section>
            <h3>{{ folder }}</h3>
            <p><slot /></p>
          </section>
        </template>`,
        data,
        {},
        { vapor },
      )
      const AsyncMailList = vapor
        ? defineVaporAsyncComponent(() => new Promise<any>(r => (resolve = r)))
        : defineAsyncComponent(() => new Promise<any>(r => (resolve = r)))
      const Tabs = compile(
        `<script setup vapor>
          defineProps(['tab'])
        </script>
        <template>
          <KeepAlive>
            <slot :name="tab" />
          </KeepAlive>
        </template>`,
        data,
      )
      const App = compile(
        `<script setup vapor>
          const data = _data
          const { Tabs, AsyncMailList } = _components
        </script>
        <template>
          <Tabs :tab="data.tab">
            <template #inbox>
              <AsyncMailList folder="inbox">收件箱为空</AsyncMailList>
            </template>
            <template #sent>
              <AsyncMailList folder="sent">没有已发送邮件</AsyncMailList>
            </template>
          </Tabs>
        </template>`,
        data,
        { Tabs, AsyncMailList },
      )
      const host = document.createElement('div')
      const app = createVaporApp(App)
      if (!vapor) app.use(vaporInteropPlugin)
      app.mount(host)

      resolve(MailList)
      await timeout()
      await nextTick()

      const section = host.querySelector('section')!
      expect(host.querySelector('h3')!.textContent).toBe('inbox')
      expect(host.querySelector('p')!.textContent).toBe('收件箱为空')

      data.value.tab = 'sent'
      await nextTick()
      expect(host.querySelector('section')).toBe(section)
      expect(host.querySelector('h3')!.textContent).toBe('sent')
      expect(host.querySelector('p')!.textContent).toBe('没有已发送邮件')

      data.value.tab = 'inbox'
      await nextTick()
      expect(host.querySelector('section')).toBe(section)
      expect(host.querySelector('h3')!.textContent).toBe('inbox')
      expect(host.querySelector('p')!.textContent).toBe('收件箱为空')

      app.unmount()
    },
  )

  test.each([true, false])(
    'preserves slot state on nested v-if toggle while rebinding on outer slot switch (vapor child: %s)',
    async vapor => {
      const data = ref({ tab: 'a', show: true })
      const Counter = compile(
        `<script setup vapor>
          import { ref } from 'vue'
          const count = ref(0)
        </script>
        <template>
          <button @click="count++">{{ count }}</button>
        </template>`,
        data,
      )
      const MailList = compile(
        `<script setup${vapor ? ' vapor' : ''}>
          defineProps(['folder'])
        </script>
        <template>
          <section>
            <h3>{{ folder }}</h3>
            <p><slot /></p>
          </section>
        </template>`,
        data,
        {},
        { vapor },
      )
      const Tabs = compile(
        `<script setup vapor>
          defineProps(['tab'])
        </script>
        <template>
          <KeepAlive>
            <slot :name="tab" />
          </KeepAlive>
        </template>`,
        data,
      )
      const App = compile(
        `<script setup vapor>
          const data = _data
          const { Tabs, MailList, Counter } = _components
        </script>
        <template>
          <Tabs :tab="data.tab">
            <template #a>
              <MailList v-if="data.show" folder="a">A:<Counter /></MailList>
            </template>
            <template #b>
              <MailList v-if="data.show" folder="b">B:<Counter /></MailList>
            </template>
          </Tabs>
        </template>`,
        data,
        { Tabs, MailList, Counter },
      )
      const host = document.createElement('div')
      const app = createVaporApp(App)
      if (!vapor) app.use(vaporInteropPlugin)
      app.mount(host)

      const section = host.querySelector('section')!
      const btnA = host.querySelector('button')!
      btnA.click()
      await nextTick()
      expect(host.querySelector('h3')!.textContent).toBe('a')
      expect(btnA.textContent).toBe('1')

      // toggling inner v-if off and back on inside the same slot preserves Counter
      data.value.show = false
      await nextTick()
      expect(host.querySelector('section')).toBeNull()

      data.value.show = true
      await nextTick()
      expect(host.querySelector('section')).toBe(section)
      expect(host.querySelector('button')).toBe(btnA)
      expect(btnA.textContent).toBe('1')

      // switching outer slot rebinds props and slots to #b
      data.value.tab = 'b'
      await nextTick()
      expect(host.querySelector('section')).toBe(section)
      expect(host.querySelector('h3')!.textContent).toBe('b')
      expect(host.querySelector('p')!.textContent).toBe('B:0')
      const btnB = host.querySelector('button')!
      expect(btnB).not.toBe(btnA)
      btnB.click()
      await nextTick()
      expect(btnB.textContent).toBe('1')

      // toggling inner v-if inside #b preserves btnB
      data.value.show = false
      await nextTick()
      data.value.show = true
      await nextTick()
      expect(host.querySelector('button')).toBe(btnB)
      expect(btnB.textContent).toBe('1')

      app.unmount()
    },
  )

  test('updates props and slots of a VDOM child reused by another slot while its leave is pending', async () => {
    const data = ref({ tab: 'first' })
    const leaves: Array<() => void> = []
    const Child = compile(
      `<script setup>
        defineProps(['label'])
      </script>
      <template>
        <div><span>{{ label }}</span>:<p><slot /></p></div>
      </template>`,
      data,
      {},
      { vapor: false },
    )
    const Cache = compile(
      `<template>
        <Transition :css="false" @leave="components.onLeave">
          <KeepAlive>
            <slot :name="data.tab" />
          </KeepAlive>
        </Transition>
      </template>`,
      data,
      { onLeave: (_el: Element, done: () => void) => leaves.push(done) },
    )
    const App = compile(
      `<template>
        <components.Cache>
          <template #first>
            <components.Child label="one">first-body</components.Child>
          </template>
          <template #second>
            <components.Child label="two">second-body</components.Child>
          </template>
        </components.Cache>
      </template>`,
      data,
      { Cache, Child },
    )
    const host = document.createElement('div')
    const app = createVaporApp(App).use(vaporInteropPlugin)
    app.mount(host)

    const node = host.querySelector('div')!
    expect(node.textContent).toBe('one:first-body')

    for (const [tab, expected] of [
      ['second', 'two:second-body'],
      ['first', 'one:first-body'],
    ]) {
      data.value.tab = tab
      await nextTick()
      expect(host.querySelector('div')).toBe(node)
      expect(node.textContent).toBe(expected)
      expect(leaves).toHaveLength(1)
      leaves.pop()!()
      await nextTick()
      expect(host.querySelector('div')).toBe(node)
      expect(node.textContent).toBe(expected)
    }
    app.unmount()
  })

  test.each([true, false])(
    'preserves slot DOM state when <component :is :key="undefined"> switches away and back (vapor child: %s)',
    async vapor => {
      const data = ref<{
        comp: 'a' | 'b'
        id: string | undefined
        show: boolean
      }>({
        comp: 'a',
        id: undefined,
        show: true,
      })
      const Child = compile(
        `<script setup${vapor ? ' vapor' : ''}>
          const label = 'child'
        </script>
        <template>
          <section><span>{{ label }}</span><slot /></section>
        </template>`,
        data,
        {},
        { vapor },
      )
      const Other = compile(
        `<template>
          <p>other</p>
        </template>`,
        data,
      )
      const App = compile(
        `<template>
          <KeepAlive>
            <component
              v-if="data.show"
              :is="data.comp === 'a' ? components.Child : components.Other"
              :key="data.id"
            >
              <template #default v-if="data.show"><input /></template>
            </component>
          </KeepAlive>
        </template>`,
        data,
        { Child, Other },
      )
      const host = document.createElement('div')
      const app = createVaporApp(App)
      if (!vapor) app.use(vaporInteropPlugin)
      app.mount(host)

      const input = host.querySelector('input')!
      input.value = 'typed'

      data.value.comp = 'b'
      await nextTick()
      expect(host.querySelector('p')!.textContent).toBe('other')

      data.value.comp = 'a'
      await nextTick()
      expect(host.querySelector('input')).toBe(input)
      expect(host.querySelector('input')!.value).toBe('typed')

      data.value.show = false
      await nextTick()
      expect(host.querySelector('input')).toBeNull()

      data.value.show = true
      await nextTick()
      expect(host.querySelector('input')).toBe(input)
      expect(host.querySelector('input')!.value).toBe('typed')

      app.unmount()
    },
  )

  test('keeps static slot outlet without anchor or extra effect until rebound', async () => {
    const data = ref({ show: true })
    let childInstance!: VaporComponentInstance
    const Child = compile(
      `<script setup vapor>
        defineOptions({ inheritAttrs: false })
        _components.onSetup()
      </script>
      <template>
        <div><slot /></div>
      </template>`,
      data,
      {
        onSetup: () => {
          childInstance = currentInstance as VaporComponentInstance
        },
      },
    )
    const Other = compile(
      `<template>
        <p>other</p>
      </template>`,
      data,
    )
    const App = compile(
      `<template>
        <KeepAlive>
          <components.Child v-if="data.show">text</components.Child>
          <components.Other v-else />
        </KeepAlive>
      </template>`,
      data,
      { Child, Other },
    )
    const { host, app } = define(App).render()

    expect(host.innerHTML).toBe('<div>text</div><!--if-->')
    expect(childInstance.effectCount).toBe(0)

    data.value.show = false
    await nextTick()
    expect(host.innerHTML).toBe('<p>other</p><!--if-->')

    data.value.show = true
    await nextTick()
    expect(host.innerHTML).toBe('<div>text</div><!--if-->')
    expect(childInstance.effectCount).toBe(0)

    app.unmount()
  })

  test('lazily upgrades empty root static slot and static fallback slot on rebind', async () => {
    const data = ref({ tab: 'a', show: true })
    const BareSlot = compile(
      `<template>
        <slot />
      </template>`,
      data,
    )
    const FallbackSlot = compile(
      `<template>
        <div><slot>fallback</slot></div>
      </template>`,
      data,
    )
    const Cache = compile(
      `<template>
        <KeepAlive>
          <slot :name="data.tab" />
        </KeepAlive>
      </template>`,
      data,
    )
    const App1 = compile(
      `<template>
        <components.Cache>
          <template #a><components.BareSlot /></template>
          <template #b><components.BareSlot><span>bound</span></components.BareSlot></template>
        </components.Cache>
      </template>`,
      data,
      { Cache, BareSlot },
    )
    const r1 = define(App1).render()
    expect(r1.host.textContent).toBe('')

    data.value.tab = 'b'
    await nextTick()
    expect(r1.host.textContent).toBe('bound')
    r1.app.unmount()

    data.value.tab = 'a'
    const App2 = compile(
      `<template>
        <components.Cache>
          <template #a><components.FallbackSlot /></template>
          <template #b>
            <components.FallbackSlot>
              <span v-if="data.show">dynamic</span>
            </components.FallbackSlot>
          </template>
        </components.Cache>
      </template>`,
      data,
      { Cache, FallbackSlot },
    )
    const r2 = define(App2).render()
    expect(r2.host.innerHTML).toBe('<div>fallback</div><!--slot-->')

    data.value.tab = 'b'
    await nextTick()
    expect(r2.host.textContent).toBe('dynamic')

    data.value.show = false
    await nextTick()
    expect(r2.host.textContent).toBe('fallback')

    data.value.show = true
    await nextTick()
    expect(r2.host.textContent).toBe('dynamic')
    r2.app.unmount()
  })

  test('rebinds slot content when a nested v-if/v-else slot outlet was created empty', async () => {
    const data = ref({ tab: 'first', loading: false })
    const Child = compile(
      `<script setup vapor>
        defineProps(['label'])
        const data = _data
      </script>
      <template>
        <i><u v-if="data.loading">loading</u><slot v-else />{{ label }}</i>
      </template>`,
      data,
    )
    const Cache = compile(
      `<template>
        <KeepAlive>
          <slot :name="data.tab" />
        </KeepAlive>
      </template>`,
      data,
    )

    // first has content, second is empty: toggle loading on second then return to first
    const App1 = compile(
      `<template>
        <components.Cache>
          <template #first>
            <components.Child label="one">a</components.Child>
          </template>
          <template #second>
            <components.Child label="two" />
          </template>
        </components.Cache>
      </template>`,
      data,
      { Cache, Child },
    )
    const r1 = define(App1).render()
    expect(r1.host.querySelector('i')!.textContent).toBe('aone')

    data.value.tab = 'second'
    await nextTick()
    expect(r1.host.querySelector('i')!.textContent).toBe('two')

    data.value.loading = true
    await nextTick()
    expect(r1.host.querySelector('i')!.textContent).toBe('loadingtwo')

    data.value.loading = false
    await nextTick()
    expect(r1.host.querySelector('i')!.textContent).toBe('two')

    data.value.tab = 'first'
    await nextTick()
    expect(r1.host.querySelector('i')!.textContent).toBe('aone')
    r1.app.unmount()

    // first is empty, second has content
    data.value.tab = 'first'
    data.value.loading = false
    const App2 = compile(
      `<template>
        <components.Cache>
          <template #first>
            <components.Child label="one" />
          </template>
          <template #second>
            <components.Child label="two">b</components.Child>
          </template>
        </components.Cache>
      </template>`,
      data,
      { Cache, Child },
    )
    const r2 = define(App2).render()
    expect(r2.host.querySelector('i')!.textContent).toBe('one')

    data.value.tab = 'second'
    await nextTick()
    expect(r2.host.querySelector('i')!.textContent).toBe('btwo')
    r2.app.unmount()
  })

  test('releases static slot rebind callbacks when v-for outlets unmount', async () => {
    const data = ref({ tab: 'a', items: [1, 2, 3, 4] })
    let childInstance!: VaporComponentInstance
    const List = compile(
      `<script setup vapor>
        const data = _data
        _components.onSetup()
      </script>
      <template>
        <ul>
          <li v-for="n in data.items" :key="n"><slot :n="n" /></li>
        </ul>
      </template>`,
      data,
      {
        onSetup: () => {
          childInstance = currentInstance as VaporComponentInstance
        },
      },
    )
    const Cache = compile(
      `<template>
        <KeepAlive>
          <slot :name="data.tab" />
        </KeepAlive>
      </template>`,
      data,
    )
    const App = compile(
      `<template>
        <components.Cache>
          <template #a>
            <components.List v-slot="{ n }">a:{{ n }}</components.List>
          </template>
          <template #b>
            <components.List v-slot="{ n }">b:{{ n }}</components.List>
          </template>
        </components.Cache>
      </template>`,
      data,
      { Cache, List },
    )
    const { host, app } = define(App).render()
    const rebindCount = () => {
      const r = childInstance.slotRebinds as any
      return r ? (r instanceof Set ? r.size : r.length) : 0
    }
    expect(rebindCount()).toBe(4)

    for (let i = 1; i <= 50; i++) {
      data.value.items = [i * 10 + 1, i * 10 + 2, i * 10 + 3, i * 10 + 4]
      await nextTick()
    }
    expect(rebindCount()).toBe(4)

    data.value.tab = 'b'
    await nextTick()
    expect(host.querySelector('ul')!.textContent).toBe('b:501b:502b:503b:504')
    app.unmount()
  })
})
