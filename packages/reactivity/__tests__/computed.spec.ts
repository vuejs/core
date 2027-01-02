import {
  type TestElement,
  defineComponent,
  h,
  nextTick,
  nodeOps,
  onMounted,
  onUnmounted,
  render,
  serializeInner,
  triggerEvent,
} from '@vue/runtime-test'
import {
  type DebuggerEvent,
  ITERATE_KEY,
  TrackOpTypes,
  TriggerOpTypes,
  type WritableComputedRef,
  computed,
  customRef,
  effect,
  isReadonly,
  reactive,
  ref,
  shallowRef,
  toRaw,
  toRef,
  triggerRef,
} from '../src'
import type { ComputedRef, ComputedRefImpl } from '../src/computed'
import { pauseTracking, resetTracking } from '../src/effect'
import { ReactiveFlags, mutationVersion } from '../src/system'

describe('reactivity/computed', () => {
  it('should return updated value', () => {
    const value = reactive<{ foo?: number }>({})
    const cValue = computed(() => value.foo)
    expect(cValue.value).toBe(undefined)
    value.foo = 1
    expect(cValue.value).toBe(1)
  })

  it('pass oldValue to computed getter', () => {
    const count = ref(0)
    const oldValue = ref()
    const curValue = computed(pre => {
      oldValue.value = pre
      return count.value
    })
    expect(curValue.value).toBe(0)
    expect(oldValue.value).toBe(undefined)
    count.value++
    expect(curValue.value).toBe(1)
    expect(oldValue.value).toBe(0)
  })

  it('should compute lazily', () => {
    const value = reactive<{ foo?: number }>({})
    const getter = vi.fn(() => value.foo)
    const cValue = computed(getter)

    // lazy
    expect(getter).not.toHaveBeenCalled()

    expect(cValue.value).toBe(undefined)
    expect(getter).toHaveBeenCalledTimes(1)

    // should not compute again
    cValue.value
    expect(getter).toHaveBeenCalledTimes(1)

    // should not compute until needed
    value.foo = 1
    expect(getter).toHaveBeenCalledTimes(1)

    // now it should compute
    expect(cValue.value).toBe(1)
    expect(getter).toHaveBeenCalledTimes(2)

    // should not compute again
    cValue.value
    expect(getter).toHaveBeenCalledTimes(2)
  })

  it('should trigger effect', () => {
    const value = reactive<{ foo?: number }>({})
    const cValue = computed(() => value.foo)
    let dummy
    effect(() => {
      dummy = cValue.value
    })
    expect(dummy).toBe(undefined)
    value.foo = 1
    expect(dummy).toBe(1)
  })

  it('should work when chained', () => {
    const value = reactive({ foo: 0 })
    const c1 = computed(() => value.foo)
    const c2 = computed(() => c1.value + 1)
    expect(c2.value).toBe(1)
    expect(c1.value).toBe(0)
    value.foo++
    expect(c2.value).toBe(2)
    expect(c1.value).toBe(1)
  })

  it('should trigger effect when chained', () => {
    const value = reactive({ foo: 0 })
    const getter1 = vi.fn(() => value.foo)
    const getter2 = vi.fn(() => {
      return c1.value + 1
    })
    const c1 = computed(getter1)
    const c2 = computed(getter2)

    let dummy
    effect(() => {
      dummy = c2.value
    })
    expect(dummy).toBe(1)
    expect(getter1).toHaveBeenCalledTimes(1)
    expect(getter2).toHaveBeenCalledTimes(1)
    value.foo++
    expect(dummy).toBe(2)
    // should not result in duplicate calls
    expect(getter1).toHaveBeenCalledTimes(2)
    expect(getter2).toHaveBeenCalledTimes(2)
  })

  it('should trigger effect when chained (mixed invocations)', () => {
    const value = reactive({ foo: 0 })
    const getter1 = vi.fn(() => value.foo)
    const getter2 = vi.fn(() => {
      return c1.value + 1
    })
    const c1 = computed(getter1)
    const c2 = computed(getter2)

    let dummy
    effect(() => {
      dummy = c1.value + c2.value
    })
    expect(dummy).toBe(1)

    expect(getter1).toHaveBeenCalledTimes(1)
    expect(getter2).toHaveBeenCalledTimes(1)
    value.foo++
    expect(dummy).toBe(3)
    // should not result in duplicate calls
    expect(getter1).toHaveBeenCalledTimes(2)
    expect(getter2).toHaveBeenCalledTimes(2)
  })

  it('should support setter', () => {
    const n = ref(1)
    const plusOne = computed({
      get: () => n.value + 1,
      set: val => {
        n.value = val - 1
      },
    })

    expect(plusOne.value).toBe(2)
    n.value++
    expect(plusOne.value).toBe(3)

    plusOne.value = 0
    expect(n.value).toBe(-1)
  })

  it('should trigger effect w/ setter', () => {
    const n = ref(1)
    const plusOne = computed({
      get: () => n.value + 1,
      set: val => {
        n.value = val - 1
      },
    })

    let dummy
    effect(() => {
      dummy = n.value
    })
    expect(dummy).toBe(1)

    plusOne.value = 0
    expect(dummy).toBe(-1)
  })

  // #5720
  it('should invalidate before non-computed effects', () => {
    let plusOneValues: number[] = []
    const n = ref(0)
    const plusOne = computed(() => n.value + 1)
    effect(() => {
      n.value
      plusOneValues.push(plusOne.value)
    })
    // access plusOne, causing it to be non-dirty
    plusOne.value
    // mutate n
    n.value++
    // on the 2nd run, plusOne.value should have already updated.
    expect(plusOneValues).toMatchObject([1, 2])
  })

  it('should warn if trying to set a readonly computed', () => {
    const n = ref(1)
    const plusOne = computed(() => n.value + 1)
    ;(plusOne as WritableComputedRef<number>).value++ // Type cast to prevent TS from preventing the error

    expect(
      'Write operation failed: computed value is readonly',
    ).toHaveBeenWarnedLast()
  })

  it('should be readonly', () => {
    let a = { a: 1 }
    const x = computed(() => a)
    expect(isReadonly(x)).toBe(true)
    expect(isReadonly(x.value)).toBe(false)
    expect(isReadonly(x.value.a)).toBe(false)
    const z = computed<typeof a>({
      get() {
        return a
      },
      set(v) {
        a = v
      },
    })
    expect(isReadonly(z)).toBe(false)
    expect(isReadonly(z.value.a)).toBe(false)
  })

  it('debug: onTrack', () => {
    let events: DebuggerEvent[] = []
    const onTrack = vi.fn((e: DebuggerEvent) => {
      events.push(e)
    })
    const obj = reactive({ foo: 1, bar: 2 })
    const c = computed(() => (obj.foo, 'bar' in obj, Object.keys(obj)), {
      onTrack,
    })
    expect(c.value).toEqual(['foo', 'bar'])
    expect(onTrack).toHaveBeenCalledTimes(3)
    expect(events).toEqual([
      {
        effect: c,
        target: toRaw(obj),
        type: TrackOpTypes.GET,
        key: 'foo',
      },
      {
        effect: c,
        target: toRaw(obj),
        type: TrackOpTypes.HAS,
        key: 'bar',
      },
      {
        effect: c,
        target: toRaw(obj),
        type: TrackOpTypes.ITERATE,
        key: ITERATE_KEY,
      },
    ])
  })

  it('debug: onTrigger (reactive)', () => {
    let events: DebuggerEvent[] = []
    const onTrigger = vi.fn((e: DebuggerEvent) => {
      events.push(e)
    })
    const obj = reactive<{ foo?: number }>({ foo: 1 })
    const c = computed(() => obj.foo, { onTrigger })

    // computed won't track until it has a subscriber
    effect(() => c.value)

    obj.foo!++
    expect(c.value).toBe(2)
    expect(onTrigger).toHaveBeenCalledTimes(1)
    expect(events[0]).toEqual({
      effect: c,
      target: toRaw(obj),
      type: TriggerOpTypes.SET,
      key: 'foo',
      oldValue: 1,
      newValue: 2,
    })

    delete obj.foo
    expect(c.value).toBeUndefined()
    expect(onTrigger).toHaveBeenCalledTimes(2)
    expect(events[1]).toEqual({
      effect: c,
      target: toRaw(obj),
      type: TriggerOpTypes.DELETE,
      key: 'foo',
      oldValue: 2,
    })
  })

  // https://github.com/vuejs/core/pull/5912#issuecomment-1497596875
  it('should query deps dirty sequentially', () => {
    const cSpy = vi.fn()

    const a = ref<null | { v: number }>({
      v: 1,
    })
    const b = computed(() => {
      return a.value
    })
    const c = computed(() => {
      cSpy()
      return b.value?.v
    })
    const d = computed(() => {
      if (b.value) {
        return c.value
      }
      return 0
    })

    d.value
    a.value!.v = 2
    a.value = null
    d.value
    expect(cSpy).toHaveBeenCalledTimes(1)
  })

  // https://github.com/vuejs/core/pull/5912#issuecomment-1738257692
  it('chained computed dirty reallocation after querying dirty', () => {
    let _msg: string | undefined

    const items = ref<number[]>()
    const isLoaded = computed(() => {
      return !!items.value
    })
    const msg = computed(() => {
      if (isLoaded.value) {
        return 'The items are loaded'
      } else {
        return 'The items are not loaded'
      }
    })

    effect(() => {
      _msg = msg.value
    })

    items.value = [1, 2, 3]
    items.value = [1, 2, 3]
    items.value = undefined

    expect(_msg).toBe('The items are not loaded')
  })

  it('chained computed dirty reallocation after trigger computed getter', () => {
    let _msg: string | undefined

    const items = ref<number[]>()
    const isLoaded = computed(() => {
      return !!items.value
    })
    const msg = computed(() => {
      if (isLoaded.value) {
        return 'The items are loaded'
      } else {
        return 'The items are not loaded'
      }
    })

    _msg = msg.value
    items.value = [1, 2, 3]
    isLoaded.value // <- trigger computed getter
    _msg = msg.value
    items.value = undefined
    _msg = msg.value

    expect(_msg).toBe('The items are not loaded')
  })

  // https://github.com/vuejs/core/pull/5912#issuecomment-1739159832
  it('deps order should be consistent with the last time get value', () => {
    const cSpy = vi.fn()

    const a = ref(0)
    const b = computed(() => {
      return a.value % 3 !== 0
    }) as unknown as ComputedRefImpl
    const c = computed(() => {
      cSpy()
      if (a.value % 3 === 2) {
        return 'expensive'
      }
      return 'cheap'
    }) as unknown as ComputedRefImpl
    const d = computed(() => {
      return a.value % 3 === 2
    }) as unknown as ComputedRefImpl
    const e = computed(() => {
      if (b.value) {
        if (d.value) {
          return 'Avoiding expensive calculation'
        }
      }
      return c.value
    }) as unknown as ComputedRefImpl

    e.value
    a.value++
    e.value

    expect(e.deps!.dep).toBe(b)
    expect(e.deps!.nextDep!.dep).toBe(d)
    expect(e.deps!.nextDep!.nextDep!.dep).toBe(c)
    expect(cSpy).toHaveBeenCalledTimes(2)

    a.value++
    e.value

    expect(cSpy).toHaveBeenCalledTimes(2)
  })

  it('should trigger by the second computed that maybe dirty', () => {
    const cSpy = vi.fn()

    const src1 = ref(0)
    const src2 = ref(0)
    const c1 = computed(() => src1.value)
    const c2 = computed(() => (src1.value % 2) + src2.value)
    const c3 = computed(() => {
      cSpy()
      c1.value
      c2.value
    })

    c3.value
    src1.value = 2
    c3.value
    expect(cSpy).toHaveBeenCalledTimes(2)
    src2.value = 1
    c3.value
    expect(cSpy).toHaveBeenCalledTimes(3)
  })

  it('should trigger the second effect', () => {
    const fnSpy = vi.fn()
    const v = ref(1)
    const c = computed(() => v.value)

    effect(() => {
      c.value
    })
    effect(() => {
      c.value
      fnSpy()
    })

    expect(fnSpy).toBeCalledTimes(1)
    v.value = 2
    expect(fnSpy).toBeCalledTimes(2)
  })

  it('should chained recursive effects clear dirty after trigger', () => {
    const v = ref(1)
    const c1 = computed(() => v.value) as unknown as ComputedRefImpl
    const c2 = computed(() => c1.value) as unknown as ComputedRefImpl

    c2.value
    expect(c1.flags & (ReactiveFlags.Dirty | ReactiveFlags.Pending)).toBe(0)
    expect(c2.flags & (ReactiveFlags.Dirty | ReactiveFlags.Pending)).toBe(0)
  })

  it('should chained computeds dirtyLevel update with first computed effect', () => {
    const v = ref(0)
    const c1 = computed(() => {
      if (v.value === 0) {
        v.value = 1
      }
      return v.value
    })
    const c2 = computed(() => c1.value)
    const c3 = computed(() => c2.value)

    c3.value
    // expect(COMPUTED_SIDE_EFFECT_WARN).toHaveBeenWarned()
  })

  it('should work when chained(ref+computed)', () => {
    const v = ref(0)
    const c1 = computed(() => {
      if (v.value === 0) {
        v.value = 1
      }
      return 'foo'
    })
    const c2 = computed(() => v.value + c1.value)
    expect(c2.value).toBe('0foo')
    expect(c2.value).toBe('1foo')
    // expect(COMPUTED_SIDE_EFFECT_WARN).toHaveBeenWarned()
  })

  it('should trigger effect even computed already dirty', () => {
    const fnSpy = vi.fn()
    const v = ref(0)
    const c1 = computed(() => {
      if (v.value === 0) {
        v.value = 1
      }
      return 'foo'
    })
    const c2 = computed(() => v.value + c1.value)

    effect(() => {
      fnSpy(c2.value)
    })
    expect(fnSpy).toBeCalledTimes(1)
    expect(fnSpy.mock.calls).toMatchObject([['0foo']])
    expect(v.value).toBe(1)
    v.value = 2
    expect(fnSpy).toBeCalledTimes(2)
    expect(fnSpy.mock.calls).toMatchObject([['0foo'], ['2foo']])
    expect(v.value).toBe(2)
    // expect(COMPUTED_SIDE_EFFECT_WARN).toHaveBeenWarned()
  })

  // #10185
  it('should not override queried MaybeDirty result', () => {
    class Item {
      v = ref(0)
    }
    const v1 = shallowRef()
    const v2 = ref(false)
    const c1 = computed(() => {
      let c = v1.value
      if (!v1.value) {
        c = new Item()
        v1.value = c
      }
      return c.v.value
    })
    const c2 = computed(() => {
      if (!v2.value) return 'no'
      return c1.value ? 'yes' : 'no'
    })
    const c3 = computed(() => c2.value)

    c3.value
    v2.value = true

    c3.value
    v1.value.v.value = 999

    expect(c3.value).toBe('yes')
    // expect(COMPUTED_SIDE_EFFECT_WARN).toHaveBeenWarned()
  })

  it('should be not dirty after deps mutate (mutate deps in computed)', async () => {
    const state = reactive<any>({})
    const consumer = computed(() => {
      if (!('a' in state)) state.a = 1
      return state.a
    })
    const Comp = {
      setup: () => {
        nextTick().then(() => {
          state.a = 2
        })
        return () => consumer.value
      },
    }
    const root = nodeOps.createElement('div')
    render(h(Comp), root)
    await nextTick()
    await nextTick()
    expect(serializeInner(root)).toBe(`2`)
    // expect(COMPUTED_SIDE_EFFECT_WARN).toHaveBeenWarned()
  })

  it('should not trigger effect scheduler by recursive computed effect', async () => {
    const v = ref('Hello')
    const c = computed(() => {
      v.value += ' World'
      return v.value
    })
    const Comp = {
      setup: () => {
        return () => c.value
      },
    }
    const root = nodeOps.createElement('div')

    render(h(Comp), root)
    await nextTick()
    expect(serializeInner(root)).toBe('Hello World')

    v.value += ' World'
    await nextTick()
    expect(serializeInner(root)).toBe('Hello World World World World')
    // expect(COMPUTED_SIDE_EFFECT_WARN).toHaveBeenWarned()
  })

  test('should not trigger if value did not change', () => {
    const src = ref(0)
    const c = computed(() => src.value % 2)
    const spy = vi.fn()
    effect(() => {
      spy(c.value)
    })
    expect(spy).toHaveBeenCalledTimes(1)
    src.value = 2

    // should not trigger
    expect(spy).toHaveBeenCalledTimes(1)

    src.value = 3
    src.value = 5
    // should trigger because latest value changes
    expect(spy).toHaveBeenCalledTimes(2)
  })

  test('chained computed trigger', () => {
    const effectSpy = vi.fn()
    const c1Spy = vi.fn()
    const c2Spy = vi.fn()

    const src = ref(0)
    const c1 = computed(() => {
      c1Spy()
      return src.value % 2
    })
    const c2 = computed(() => {
      c2Spy()
      return c1.value + 1
    })

    effect(() => {
      effectSpy(c2.value)
    })

    expect(c1Spy).toHaveBeenCalledTimes(1)
    expect(c2Spy).toHaveBeenCalledTimes(1)
    expect(effectSpy).toHaveBeenCalledTimes(1)

    src.value = 1
    expect(c1Spy).toHaveBeenCalledTimes(2)
    expect(c2Spy).toHaveBeenCalledTimes(2)
    expect(effectSpy).toHaveBeenCalledTimes(2)
  })

  test('chained computed avoid re-compute', () => {
    const effectSpy = vi.fn()
    const c1Spy = vi.fn()
    const c2Spy = vi.fn()

    const src = ref(0)
    const c1 = computed(() => {
      c1Spy()
      return src.value % 2
    })
    const c2 = computed(() => {
      c2Spy()
      return c1.value + 1
    })

    effect(() => {
      effectSpy(c2.value)
    })

    expect(effectSpy).toHaveBeenCalledTimes(1)
    src.value = 2
    src.value = 4
    src.value = 6
    expect(c1Spy).toHaveBeenCalledTimes(4)
    // c2 should not have to re-compute because c1 did not change.
    expect(c2Spy).toHaveBeenCalledTimes(1)
    // effect should not trigger because c2 did not change.
    expect(effectSpy).toHaveBeenCalledTimes(1)
  })

  test('chained computed value invalidation', () => {
    const effectSpy = vi.fn()
    const c1Spy = vi.fn()
    const c2Spy = vi.fn()

    const src = ref(0)
    const c1 = computed(() => {
      c1Spy()
      return src.value % 2
    })
    const c2 = computed(() => {
      c2Spy()
      return c1.value + 1
    })

    effect(() => {
      effectSpy(c2.value)
    })

    expect(effectSpy).toHaveBeenCalledTimes(1)
    expect(effectSpy).toHaveBeenCalledWith(1)
    expect(c2.value).toBe(1)

    expect(c1Spy).toHaveBeenCalledTimes(1)
    expect(c2Spy).toHaveBeenCalledTimes(1)

    src.value = 1
    // value should be available sync
    expect(c2.value).toBe(2)
    expect(c2Spy).toHaveBeenCalledTimes(2)
  })

  test('sync access of invalidated chained computed should not prevent final effect from running', () => {
    const effectSpy = vi.fn()
    const c1Spy = vi.fn()
    const c2Spy = vi.fn()

    const src = ref(0)
    const c1 = computed(() => {
      c1Spy()
      return src.value % 2
    })
    const c2 = computed(() => {
      c2Spy()
      return c1.value + 1
    })

    effect(() => {
      effectSpy(c2.value)
    })
    expect(effectSpy).toHaveBeenCalledTimes(1)

    src.value = 1
    // sync access c2
    c2.value
    expect(effectSpy).toHaveBeenCalledTimes(2)
  })

  it('computed should force track in untracked zone', () => {
    const n = ref(0)
    const spy1 = vi.fn()
    const spy2 = vi.fn()

    let c: ComputedRef
    effect(() => {
      spy1()
      pauseTracking()
      n.value
      c = computed(() => n.value + 1)
      // access computed now to force refresh
      c.value
      effect(() => spy2(c.value))
      n.value
      resetTracking()
    })

    expect(spy1).toHaveBeenCalledTimes(1)
    expect(spy2).toHaveBeenCalledTimes(1)

    n.value++
    // outer effect should not trigger
    expect(spy1).toHaveBeenCalledTimes(1)
    // inner effect should trigger
    expect(spy2).toHaveBeenCalledTimes(2)
  })

  // not recommended behavior, but needed for backwards compatibility
  // used in VueUse asyncComputed
  it('computed side effect should be able trigger', () => {
    const a = ref(false)
    const b = ref(false)
    const c = computed(() => {
      a.value = true
      return b.value
    })
    effect(() => {
      if (a.value) {
        b.value = true
      }
    })
    expect(b.value).toBe(false)
    // accessing c triggers change
    c.value
    expect(b.value).toBe(true)
    expect(c.value).toBe(true)
  })

  it('chained computed should work when accessed before having subs', () => {
    const n = ref(0)
    const c = computed(() => n.value)
    const d = computed(() => c.value + 1)
    const spy = vi.fn()

    // access
    d.value

    let dummy
    effect(() => {
      spy()
      dummy = d.value
    })
    expect(spy).toHaveBeenCalledTimes(1)
    expect(dummy).toBe(1)

    n.value++
    expect(spy).toHaveBeenCalledTimes(2)
    expect(dummy).toBe(2)
  })

  // #10236
  it('chained computed should still refresh after owner component unmount', async () => {
    const a = ref(0)
    const spy = vi.fn()

    const Child = {
      setup() {
        const b = computed(() => a.value + 1)
        const c = computed(() => b.value + 1)
        // access
        c.value
        onUnmounted(() => spy(c.value))
        return () => {}
      },
    }

    const show = ref(true)
    const Parent = {
      setup() {
        return () => (show.value ? h(Child) : null)
      },
    }

    render(h(Parent), nodeOps.createElement('div'))

    a.value++
    show.value = false

    await nextTick()
    expect(spy).toHaveBeenCalledWith(3)
  })

  // case: radix-vue `useForwardExpose` sets a template ref during mount,
  // and checks for the element's closest form element in a computed.
  // the computed is expected to only evaluate after mount.
  it('computed deps should only be refreshed when the subscribing effect is run, not when scheduled', async () => {
    const calls: string[] = []
    const a = ref(0)
    const b = computed(() => {
      calls.push('b eval')
      return a.value + 1
    })

    const App = {
      setup() {
        onMounted(() => {
          calls.push('mounted')
        })
        return () =>
          h(
            'div',
            {
              ref: () => (a.value = 1),
            },
            b.value,
          )
      },
    }

    render(h(App), nodeOps.createElement('div'))

    await nextTick()
    expect(calls).toMatchObject(['b eval', 'mounted', 'b eval'])
  })

  it('should chained computeds keep reactivity when computed effect happens', async () => {
    const v = ref('Hello')
    const c = computed(() => {
      v.value += ' World'
      return v.value
    })
    const d = computed(() => c.value)
    const e = computed(() => d.value)
    const Comp = {
      setup: () => {
        return () => d.value + ' | ' + e.value
      },
    }
    const root = nodeOps.createElement('div')

    render(h(Comp), root)
    await nextTick()
    expect(serializeInner(root)).toBe('Hello World | Hello World')

    v.value += ' World'
    await nextTick()
    expect(serializeInner(root)).toBe(
      'Hello World World World World | Hello World World World World',
    )
  })

  it('should keep dirty level when side effect computed value changed', () => {
    const v = ref(0)
    const c = computed(() => {
      v.value += 1
      return v.value
    })
    const d = computed(() => {
      return { d: c.value }
    })

    const Comp = {
      setup: () => {
        return () => {
          return [d.value.d, d.value.d]
        }
      },
    }

    const root = nodeOps.createElement('div')
    render(h(Comp), root)

    expect(d.value.d).toBe(1)
    expect(serializeInner(root)).toBe('11')
  })

  it('should be recomputed without being affected by side effects', () => {
    const v = ref(0)
    const c1 = computed(() => {
      v.value = 1
      return 0
    })
    const c2 = computed(() => {
      return v.value + ',' + c1.value
    })

    expect(c2.value).toBe('0,0')
    v.value = 1
    expect(c2.value).toBe('1,0')
    // expect(COMPUTED_SIDE_EFFECT_WARN).toHaveBeenWarned()
  })

  it('debug: onTrigger (ref)', () => {
    let events: DebuggerEvent[] = []
    const onTrigger = vi.fn((e: DebuggerEvent) => {
      events.push(e)
    })
    const obj = ref(1)
    const c = computed(() => obj.value, { onTrigger })

    // computed won't track until it has a subscriber
    effect(() => c.value)

    obj.value++

    expect(c.value).toBe(2)
    expect(onTrigger).toHaveBeenCalledTimes(1)
    expect(events[0]).toEqual({
      effect: c,
      target: toRaw(obj),
      type: TriggerOpTypes.SET,
      key: 'value',
      oldValue: 1,
      newValue: 2,
    })
  })

  // #11797
  test('should prevent endless recursion in self-referencing computed getters', async () => {
    const Comp = defineComponent({
      data() {
        return {
          counter: 0,
        }
      },

      computed: {
        message(): string {
          if (this.counter === 0) {
            this.counter++
            return this.message
          } else {
            return `Step ${this.counter}`
          }
        },
      },

      render() {
        return [
          h(
            'button',
            {
              onClick: () => {
                this.counter++
              },
            },
            'Step',
          ),
          h('p', this.message),
        ]
      },
    })
    const root = nodeOps.createElement('div')
    render(h(Comp), root)
    expect(serializeInner(root)).toBe(`<button>Step</button><p>Step 1</p>`)
    triggerEvent(root.children[1] as TestElement, 'click')
    await nextTick()
    expect(serializeInner(root)).toBe(`<button>Step</button><p>Step 2</p>`)
  })

  test('manual trigger computed', () => {
    const cValue = computed(() => 1)
    triggerRef(cValue)
    expect(cValue.value).toBe(1)
  })

  test('should not recompute if computed does not track reactive data', async () => {
    const spy = vi.fn()
    const c1 = computed(() => spy())

    c1.value
    ref(0).value++ // update globalVersion
    c1.value

    expect(spy).toBeCalledTimes(1)
  })

  test('computed should remain live after losing all subscribers', () => {
    const state = reactive({ a: 1 })
    const p = computed(() => state.a + 1)
    const { effect: e } = effect(() => p.value)
    e.stop()

    expect(p.value).toBe(2)
    state.a++
    expect(p.value).toBe(3)
  })

  // #11995
  test('computed dep cleanup should not cause property dep to be deleted', () => {
    const toggle = ref(true)
    const state = reactive({ a: 1 })
    const p = computed(() => {
      return toggle.value ? state.a : 111
    })
    const pp = computed(() => state.a)
    effect(() => p.value)

    expect(pp.value).toBe(1)
    toggle.value = false
    state.a++
    expect(pp.value).toBe(2)
  })

  // #12020
  test('computed value updates correctly after dep cleanup', () => {
    const obj = reactive({ foo: 1, flag: 1 })
    const c1 = computed(() => obj.foo)

    let foo
    effect(() => {
      foo = obj.flag ? (obj.foo, c1.value) : 0
    })
    expect(foo).toBe(1)

    obj.flag = 0
    expect(foo).toBe(0)

    obj.foo = 2
    obj.flag = 1
    expect(foo).toBe(2)
  })

  // #11928
  test('should not lead to exponential perf cost with deeply chained computed', () => {
    const start = {
      prop1: shallowRef(1),
      prop2: shallowRef(2),
      prop3: shallowRef(3),
      prop4: shallowRef(4),
    }

    let layer = start

    const LAYERS = 1000

    for (let i = LAYERS; i > 0; i--) {
      const m = layer
      const s = {
        prop1: computed(() => m.prop2.value),
        prop2: computed(() => m.prop1.value - m.prop3.value),
        prop3: computed(() => m.prop2.value + m.prop4.value),
        prop4: computed(() => m.prop3.value),
      }
      effect(() => s.prop1.value)
      effect(() => s.prop2.value)
      effect(() => s.prop3.value)
      effect(() => s.prop4.value)

      s.prop1.value
      s.prop2.value
      s.prop3.value
      s.prop4.value

      layer = s
    }

    const t = performance.now()
    start.prop1.value = 4
    start.prop2.value = 3
    start.prop3.value = 2
    start.prop4.value = 1
    expect(performance.now() - t).toBeLessThan(process.env.CI ? 100 : 30)

    const end = layer
    expect([
      end.prop1.value,
      end.prop2.value,
      end.prop3.value,
      end.prop4.value,
    ]).toMatchObject([-2, -4, 2, 3])
  })

  test('performance when removing dependencies from deeply nested computeds', () => {
    const base = ref(1)
    const trigger = ref(true)
    const computeds: ComputedRef<number>[] = []

    const LAYERS = 30

    for (let i = 0; i < LAYERS; i++) {
      const earlier = [...computeds]

      computeds.push(
        computed(() => {
          return base.value + earlier.reduce((sum, c) => sum + c.value, 0)
        }),
      )
    }

    const tail = computed(() =>
      trigger.value ? computeds[computeds.length - 1].value : 0,
    )

    const t0 = performance.now()
    expect(tail.value).toBe(2 ** (LAYERS - 1))
    const t1 = performance.now()
    expect(t1 - t0).toBeLessThan(process.env.CI ? 100 : 30)

    trigger.value = false
    expect(tail.value).toBe(0)
    const t2 = performance.now()
    expect(t2 - t1).toBeLessThan(process.env.CI ? 100 : 30)
  })

  test('should keep notifying subscribers after _dirty is set', () => {
    const s = ref(0)
    const c = computed(() => s.value)
    const seen: number[] = []
    effect(() => {
      seen.push(c.value)
    })

    // backwards-compat flag that libraries set to force a re-evaluation
    ;(c as unknown as ComputedRefImpl)._dirty = true
    s.value = 1
    s.value = 2
    expect(seen).toEqual([0, 1, 2])
  })

  test('should call onTrack for a computed whose getter throws', () => {
    const s = ref(0)
    const c = computed(() => {
      if (s.value === 1) throw new Error('boom')
      return s.value
    })
    const tracked: number[] = []
    const runner = effect(
      () => {
        c.value
      },
      {
        onTrack: e => {
          if (e.target === c) tracked.push(s.value)
        },
        scheduler: () => {
          try {
            runner()
          } catch {}
        },
      },
    )

    s.value = 1
    s.value = 2
    expect(tracked).toEqual([0, 1, 2])
  })

  test('should recompute a computed that failed with its dep once the dep recovers', () => {
    const s = ref(0)
    const recover = ref(false)
    const inner = computed(() => {
      if (s.value === 1 && !recover.value) throw new Error('boom')
      return 0
    })
    const outer = computed(() => s.value + inner.value)
    const seen: number[] = []
    effect(() => {
      seen.push(outer.value)
    })

    // outer fails together with inner
    expect(() => (s.value = 1)).toThrow('boom')
    // inner recovers to its last good value
    recover.value = true
    expect(outer.value).toBe(1)
    expect(seen).toEqual([0, 1])
  })

  test('should recompute a computed that lost a dep to a throw once the thrower recovers', () => {
    const s = ref(0)
    const c = computed(() => {
      if (s.value === 1) throw new Error('boom')
      return 0
    })
    // c throws before b reads s, so b drops its dep on s
    const b = computed(() => c.value + s.value)
    const seen: number[][] = []
    effect(() => {
      seen.push([s.value, b.value])
    })

    expect(() => (s.value = 1)).toThrow('boom')
    s.value = 2
    s.value = 3
    expect(seen).toEqual([
      [0, 0],
      [2, 2],
      [3, 3],
    ])
  })

  test('should keep the fallback of a getter that caught a throw until the thrower recovers', () => {
    const s = ref(0)
    const c = computed(() => {
      if (s.value === 1) throw new Error('boom')
      return 0
    })
    const b = computed(() => {
      try {
        return c.value + s.value
      } catch {
        return -1
      }
    })
    const seen: number[][] = []
    effect(() => {
      seen.push([s.value, b.value, b.value])
    })

    s.value = 1
    s.value = 2
    expect(seen).toEqual([
      [0, 0, 0],
      [1, -1, -1],
      [2, 2, 2],
    ])
  })

  test('should mark the other subscribers dirty when the one checking is unlinked during the update', () => {
    const flip = ref(false)
    const a = computed((): number => (flip.value ? holder.value + 1 : 0))
    // subscribes `a` first and checks it below, kept linked by `holder` alone
    const first = computed(() => a.value)
    const holder = computed(() => (flip.value ? 0 : first.value))
    effect(() => holder.value, { scheduler() {} })
    const second = effect(() => a.value, { scheduler() {} })

    flip.value = true
    expect(first.value).toBe(1)
    expect(second.effect.dirty).toBe(true)
  })

  test('should recompute a computed that is unwatched while being checked', () => {
    const flip = ref(false)
    const other = ref(1)
    const a = computed((): number => (flip.value ? holder.value : 1))
    const c = computed(() => a.value)
    // the only subscriber of `c`, re-evaluated by the getter of `a`
    const holder = computed(() => (flip.value ? other.value : c.value))
    effect(() => holder.value, { scheduler() {} })

    flip.value = true
    expect(c.value).toBe(1)
    other.value = 2
    expect(c.value).toBe(2)
  })

  test('should keep the other subscribers of a dep that a self-referencing computed drops', () => {
    const toggle = ref(true)
    const src = ref(1)
    const c: ComputedRef<number> = computed(() =>
      toggle.value ? c.value + src.value : 0,
    )
    let seen = 0
    effect(() => {
      seen = src.value
    })

    c.value
    toggle.value = false
    // dropping its link to itself leaves `c` unwatched while it untracks
    c.value
    src.value = 2
    expect(seen).toBe(2)
  })

  test('should return when a self-referencing computed is read after a later dep changed', () => {
    const s = ref(0)
    const flag = ref(1)
    // reads itself between a dep that stays the same and the one that changes
    const c: ComputedRef<number> = computed(
      () => flag.value + (c.value | 0) * 0 + s.value,
    )

    expect(c.value).toBe(1)
    s.value++
    expect(c.value).toBe(2)
  })

  test('should return when computeds that read each other are read after a dep changed', () => {
    const s = ref(0)
    const a: ComputedRef<number> = computed(() => (b.value | 0) * 0 + s.value)
    const b: ComputedRef<number> = computed(() => (a.value | 0) + 1)

    expect(a.value).toBe(0)
    s.value++
    expect(a.value).toBe(1)
  })

  test('should re-run an effect that reads computeds reading each other', () => {
    const s = ref(0)
    const a: ComputedRef<number> = computed(() => (b.value | 0) * 0 + s.value)
    const b: ComputedRef<number> = computed(() => (a.value | 0) + 1)
    const seen: number[] = []
    effect(() => {
      seen.push(a.value)
    })

    s.value++
    s.value++
    expect(seen).toEqual([0, 1, 2])
  })

  test('should keep checking computeds that read each other after one of them threw', () => {
    const s = ref(0)
    const fail = ref(false)
    const k: ComputedRef<number> = computed(() => {
      m.value
      if (fail.value) throw new Error('boom')
      return s.value
    })
    const m: ComputedRef<number> = computed(() => k.value)
    const top = computed(() => m.value)
    const other = computed(() => m.value)
    top.value
    other.value

    // k throws while the check of `top` is still inside `m`
    fail.value = true
    expect(() => top.value).toThrow('boom')
    fail.value = false
    s.value = 5
    expect(other.value).toBe(5)
    expect(top.value).toBe(5)
  })

  test('should not leave a computed stale that reads back the one checking it', () => {
    const s = ref(0)
    const a: ComputedRef<number> = computed(() => (b.value | 0) * 0 + s.value)
    const b: ComputedRef<number> = computed(() => (a.value | 0) + 1)
    expect([a.value, b.value]).toEqual([0, 1])

    // b is only checked through a and sees the value a had before the write
    s.value++
    expect([a.value, b.value]).toEqual([1, 1])
    s.value++
    expect([a.value, b.value]).toEqual([2, 2])
    s.value++
    expect([a.value, b.value]).toEqual([3, 3])
  })

  test('should not leave computeds stale on the way back to the one checking them', () => {
    const s = ref(0)
    const m: ComputedRef<number> = computed(() => (x.value | 0) * 0 + s.value)
    const x: ComputedRef<number> = computed(() => y.value)
    const y: ComputedRef<number> = computed(() => (m.value | 0) + 1)
    expect([m.value, x.value, y.value]).toEqual([0, 1, 1])

    s.value++
    expect([m.value, x.value, y.value]).toEqual([1, 1, 1])
    s.value++
    expect([m.value, x.value, y.value]).toEqual([2, 2, 2])
    s.value++
    expect([m.value, x.value, y.value]).toEqual([3, 3, 3])
  })

  test('should not re-render a reader when a computed writes state created in its own run', async () => {
    // e.g. a computed that builds a store and initializes it
    const c = computed(() => {
      const s = shallowRef('')
      if (s.value !== 'en') s.value = 'en'
      return {}
    })
    const n = ref(0)
    let renders = 0
    const Comp = {
      setup: () => () => {
        renders++
        return [n.value, c.value && 'a', c.value && 'b']
      },
    }
    const root = nodeOps.createElement('div')
    render(h(Comp), root)
    expect(serializeInner(root)).toBe('0ab')

    n.value++
    await nextTick()
    expect(serializeInner(root)).toBe('1ab')
    expect(renders).toBe(2)
  })

  test('should not re-render a reader when a computed pushes to an array created in its own run', async () => {
    const c = computed(() => {
      const list = reactive<string[]>([])
      if (!list.length) list.push('en')
      return {}
    })
    const n = ref(0)
    let renders = 0
    const Comp = {
      setup: () => () => {
        renders++
        return [n.value, c.value && 'a', c.value && 'b']
      },
    }
    const root = nodeOps.createElement('div')
    render(h(Comp), root)
    expect(serializeInner(root)).toBe('0ab')

    n.value++
    await nextTick()
    expect(serializeInner(root)).toBe('1ab')
    expect(renders).toBe(2)
  })

  test('unwatched computed caches across unrelated mutations and chained unchanged values', () => {
    const src = ref(0)
    const unrelated = ref(0)
    const other = computed(() => unrelated.value)
    const innerSpy = vi.fn(() => src.value % 2)
    const outerSpy = vi.fn(() => inner.value + 10)
    const inner = computed(innerSpy)
    const outer = computed(outerSpy)

    // Ensure `unrelated` is marked PULLED so mutating it advances mutationVersion
    expect(other.value).toBe(0)
    expect(outer.value).toBe(10)
    expect(innerSpy).toHaveBeenCalledTimes(1)
    expect(outerSpy).toHaveBeenCalledTimes(1)

    unrelated.value++
    expect(outer.value).toBe(10)
    expect(innerSpy).toHaveBeenCalledTimes(1)
    expect(outerSpy).toHaveBeenCalledTimes(1)

    // inner changes from 0 -> 2 % 2 === 0 (unchanged)
    src.value = 2
    expect(outer.value).toBe(10)
    expect(innerSpy).toHaveBeenCalledTimes(2)
    expect(outerSpy).toHaveBeenCalledTimes(1)

    src.value = 3
    expect(outer.value).toBe(11)
    expect(innerSpy).toHaveBeenCalledTimes(3)
    expect(outerSpy).toHaveBeenCalledTimes(2)
  })

  test('unwatched computed tracks dep read after nested computed reading the same dep', () => {
    const a = ref(1)
    const b = ref(2)
    const inner = computed(() => b.value * 10)
    const outer = computed(() => a.value + inner.value + b.value)

    expect(outer.value).toBe(23)
    b.value = 3
    expect(outer.value).toBe(34)

    // repeated dep in same unwatched run should not create unbounded links
    const repeated = computed(
      () => a.value + b.value + a.value,
    ) as unknown as ComputedRefImpl
    expect(repeated.value).toBe(5)
    expect(repeated.deps!.nextDep!.nextDep).toBeUndefined()
    // second run hitting nextDep fast-path before repeated read
    a.value = 2
    expect(repeated.value).toBe(7)
    expect(repeated.deps!.nextDep!.nextDep).toBeUndefined()

    // reordered deps with repeat ([a, b] -> [b, a, b])
    const flip = ref(false)
    const reordered = computed(() =>
      flip.value ? b.value + a.value + b.value : a.value + b.value,
    ) as unknown as ComputedRefImpl
    expect(reordered.value).toBe(5)
    flip.value = true
    expect(reordered.value).toBe(8)
    // deps should be [flip, b, a] with no duplicate b
    expect(reordered.deps!.nextDep!.nextDep!.nextDep).toBeUndefined()
  })

  test('unwatched computed updates after property delete, map clear, triggerRef, and customRef', () => {
    const obj = reactive<{ a?: number }>({ a: 1 })
    const cObj = computed(() => obj.a ?? -1)
    expect(cObj.value).toBe(1)
    delete obj.a
    expect(cObj.value).toBe(-1)
    obj.a = 5
    expect(cObj.value).toBe(5)

    const map = reactive(new Map([['k', 1]]))
    const cMap = computed(() => map.get('k') ?? 0)
    expect(cMap.value).toBe(1)
    map.clear()
    expect(cMap.value).toBe(0)
    map.set('k', 9)
    expect(cMap.value).toBe(9)

    const s = shallowRef({ n: 1 })
    const cShallow = computed(() => s.value.n)
    expect(cShallow.value).toBe(1)
    s.value.n = 2
    triggerRef(s)
    expect(cShallow.value).toBe(2)

    let raw = 1
    let triggerCustom!: () => void
    const cr = customRef((track, trigger) => {
      triggerCustom = trigger
      return {
        get() {
          track()
          return raw
        },
        set(v: number) {
          raw = v
          trigger()
        },
      }
    })
    const cCustom = computed(() => cr.value * 2)
    expect(cCustom.value).toBe(2)
    raw = 5
    triggerCustom()
    expect(cCustom.value).toBe(10)
  })

  test('unwatched computed transitioning to watched while evaluating', () => {
    const src = ref(1)
    let seen = 0
    let innerEffect: ReturnType<typeof effect> | undefined
    const c: ComputedRef<number> = computed(() => {
      const v = src.value
      if (!innerEffect) {
        innerEffect = effect(() => {
          seen = c.value
        })
      }
      return v * 2
    })

    expect(c.value).toBe(2)
    src.value = 3
    expect(seen).toBe(6)
    expect(c.value).toBe(6)
    innerEffect!.effect.stop()
    expect((src as any).subs).toBeUndefined()
  })

  test('unwatched computed reading a watched computed with a deferred effect updates on source change', () => {
    const src = ref(1)
    const watched = computed(() => src.value * 2)
    const runner = effect(() => watched.value, { scheduler() {} })
    const unwatched = computed(() => watched.value + 1)

    expect(unwatched.value).toBe(3)
    src.value = 2
    expect(unwatched.value).toBe(5)
    runner.effect.stop()
    expect((src as any).subs).toBeUndefined()
  })

  test('unwatched computed promoted then stopped mid-evaluation still updates and does not retain deps', () => {
    const src = ref(1)
    let once = true
    const c: ComputedRef<number> = computed(() => {
      const first = src.value
      if (once) {
        once = false
        const runner = effect(() => c.value)
        runner.effect.stop()
      }
      return first + src.value
    })

    expect(c.value).toBe(2)
    expect((src as any).subs).toBeUndefined()
    src.value = 5
    expect(c.value).toBe(10)
    expect((src as any).subs).toBeUndefined()
  })

  test('should refresh an unwatched chain after the last effect stops tracking its source', () => {
    const src = ref(1)
    const inner = computed(() => src.value * 2)
    const runner = effect(() => inner.value)
    const outer = computed(() => inner.value + 1)
    expect(outer.value).toBe(3)

    runner.effect.stop()
    src.value = 2
    expect(outer.value).toBe(5)
  })

  test('should subscribe to a cached fallback after a nested getter throws', () => {
    const fail = ref(true)
    const inner = computed(() => {
      if (fail.value) throw new Error('boom')
      return 1
    })
    const outer = computed(() => {
      try {
        return inner.value
      } catch {
        return 0
      }
    })
    expect(outer.value).toBe(0)

    const seen: number[] = []
    const runner = effect(() => seen.push(outer.value))
    fail.value = false
    expect(seen).toEqual([0, 1])
    runner.effect.stop()
  })

  test('should keep the cached value when an unrelated effect stops reading the same property', () => {
    const obj = reactive({ n: 1 })
    const c = computed(() => ({ n: obj.n }))
    const first = c.value
    const runner = effect(() => obj.n)
    runner.effect.stop()
    expect(c.value).toBe(first)
  })

  // #16958
  test('should catch errors when checking a computed dependency', () => {
    const text = ref('{"n":1}')
    const parsed = computed(() => JSON.parse(text.value))
    const result = computed(() => {
      try {
        return parsed.value.n
      } catch {
        return 'invalid'
      }
    })

    expect(result.value).toBe(1)
    text.value = '{'
    expect(result.value).toBe('invalid')
    expect(result.value).toBe('invalid')
    text.value = '{"'
    expect(result.value).toBe('invalid')
    text.value = '{"n":2}'
    expect(result.value).toBe(2)
  })

  test('should let each computed catch the same error without retrying the getter', () => {
    const fail = ref(false)
    const error = new Error('boom')
    const getter = vi.fn((previous?: number) => {
      if (fail.value) throw error
      return (previous || 0) + 1
    })
    const source = computed(getter)
    const read = () => {
      try {
        return source.value
      } catch (err) {
        return err
      }
    }
    const a = computed(read)
    const b = computed(read)

    expect(a.value).toBe(1)
    expect(b.value).toBe(1)
    fail.value = true
    expect(a.value).toBe(error)
    expect(b.value).toBe(error)
    expect(getter).toHaveBeenCalledTimes(2)
    fail.value = false
    expect(a.value).toBe(2)
    expect(b.value).toBe(2)
  })

  test('should recover when a tracked computed reads back its failing dependency', () => {
    const fail = ref(false)
    const a: ComputedRef<number> = computed(() => {
      b.value
      if (fail.value) throw new Error('boom')
      return 1
    })
    const b: ComputedRef<number> = computed(() => a.value)
    const result = computed(() => {
      try {
        return b.value
      } catch {
        return -1
      }
    })
    const seen: number[] = []
    effect(() => seen.push(result.value))

    fail.value = true
    fail.value = false
    expect(seen).toEqual([1, -1, 1])
  })

  test('should refresh a deep chain of cached computeds without overflowing the call stack', () => {
    const src = ref(0)
    const depth = 50_000
    let tail: ComputedRef<number> = computed(() => src.value)
    for (let i = 0; i < depth; i++) {
      const prev = tail
      tail = computed(() => prev.value + 1)
      tail.value
    }

    src.value++
    expect(tail.value).toBe(depth + 1)
  })

  test('should track later dependencies when a nested getter subscribes to its parent', () => {
    const src = ref(1)
    let seen = 0
    let runner: ReturnType<typeof effect> | undefined
    const inner = computed(() => {
      runner = effect(() => {
        seen = outer.value
      })
      return 1
    })
    const outer: ComputedRef<number> = computed(() => inner.value + src.value)

    expect(outer.value).toBe(2)
    src.value = 2
    expect(seen).toBe(3)
    runner!.effect.stop()
  })

  test('should refresh root when an ancestor becomes dirty during a pull check', () => {
    const src = ref(0)
    let once = true
    let midCount = 0
    const leaf = computed(() => {
      if (src.value > 0 && once) {
        once = false
        const runner = effect(() => mid.value)
        runner.effect.stop()
      }
      return 0
    })
    const mid: ComputedRef<number> = computed(() => {
      leaf.value
      return ++midCount
    })
    const root = computed(() => mid.value * 10)

    expect(root.value).toBe(10)
    src.value = 1
    expect(root.value).toBe(20)
  })

  test('should preserve the previous computed value when the last effect stops', () => {
    const src = ref(1)
    const inner = computed<number>((prev = 0) => prev + src.value)
    const runner = effect(() => inner.value)
    const outer = computed(() => inner.value)
    expect(outer.value).toBe(1)

    runner.effect.stop()
    expect(outer.value).toBe(1)
    src.value = 2
    expect(outer.value).toBe(3)
  })

  test('should propagate change to subscribers added while an unwatched computed updates', () => {
    const src = ref(0)
    const other = ref(0)
    let runner: ReturnType<typeof effect> | undefined
    const c = computed(() => {
      const v = src.value
      if (v === 1 && !runner) {
        runner = effect(() => outer.value, { scheduler() {} })
        other.value = 1
        other.value = 0
      }
      return v
    })
    const outer = computed(() => c.value + other.value)

    expect(c.value).toBe(0)
    src.value = 1
    expect(c.value).toBe(1)
    expect(outer.value).toBe(1)
    runner!.effect.stop()
  })

  test('should not re-enter update when unwatched mid-evaluation and checked by an unwatched reader', () => {
    const src = ref(0)
    let runner: ReturnType<typeof effect> | undefined
    let depth = 0
    let maxDepth = 0
    let seen = 0
    const a: ComputedRef<number> = computed(() => {
      maxDepth = Math.max(maxDepth, ++depth)
      try {
        if (src.value === 1 && runner) {
          const stop = runner
          runner = undefined
          stop.effect.stop()
          seen = outer.value
          return seen
        }
        return src.value
      } finally {
        --depth
      }
    })
    const outer = computed(() => a.value + 10)
    runner = effect(() => a.value)
    expect(outer.value).toBe(10)

    src.value = 1
    expect(seen).toBe(10)
    expect(maxDepth).toBe(1)
  })

  test('should invalidate pull readers only once until they read the source again', () => {
    const src = ref(0)
    const first = computed(() => src.value)
    const second = computed(() => src.value)
    const runner = effect(() => src.value)
    expect(first.value).toBe(0)
    expect(second.value).toBe(0)

    const version = mutationVersion
    src.value++
    src.value++
    expect(mutationVersion).toBe(version + 1)
    expect(first.value).toBe(2)
    src.value++
    expect(first.value).toBe(3)
    expect(second.value).toBe(3)
    runner.effect.stop()
  })

  test('should deduplicate unwatched computed deps across reordering, nesting, and >8 deps', () => {
    const countDeps = (c: ComputedRef) => {
      let n = 0
      for (let l = (c as unknown as ComputedRefImpl).deps; l; l = l.nextDep) n++
      return n
    }

    // Reordering `[a, b, c]` -> `[a, c, b, c]` must not keep duplicate `c`.
    const a = ref(1)
    const b = ref(2)
    const c = ref(3)
    const reorder = ref(false)
    const reordered = computed(() =>
      reorder.value
        ? a.value + c.value + b.value + c.value
        : a.value + b.value + c.value,
    )
    expect(reordered.value).toBe(6)
    expect(countDeps(reordered)).toBe(4)
    reorder.value = true
    expect(reordered.value).toBe(9)
    expect(countDeps(reordered)).toBe(4)

    // Nested unwatched computed reading the same dep must not cause duplicates.
    const inner = computed(() => a.value * 2)
    const nested = computed(() => a.value + inner.value + a.value)
    expect(nested.value).toBe(4)
    expect(countDeps(nested)).toBe(2)
    a.value = 5
    expect(nested.value).toBe(20)
    expect(countDeps(nested)).toBe(2)
    const runner = effect(() => nested.value)
    expect(countDeps(nested)).toBe(2)
    a.value = 6
    expect(nested.value).toBe(24)
    runner.effect.stop()

    // Growing past the 8-dep linear scan threshold switches to Set dedup.
    const refs = Array.from({ length: 10 }, (_, i) => ref(i))
    const many = computed(() => {
      let sum = 0
      for (let i = 0; i < 10; i++) sum += refs[i].value
      for (let i = 0; i < 10; i++) sum += refs[i].value
      return sum
    })
    expect(many.value).toBe(90)
    expect(countDeps(many)).toBe(10)
    refs[9].value = 19
    expect(many.value).toBe(110)

    // Mutual recursion between unwatched computeds must still track all deps.
    const x = ref(1)
    const y = ref(10)
    const mutualB: ComputedRef<number> = computed(
      () => (mutualA.value || 0) + x.value,
    )
    const mutualA: ComputedRef<number> = computed(
      () => y.value + mutualB.value + x.value,
    )
    expect(mutualA.value).toBe(12)
    expect(countDeps(mutualA)).toBe(3)
    x.value = 2
    expect(mutualA.value).toBe(27)
    expect(countDeps(mutualA)).toBe(3)
  })

  // #16941
  test('should retry a failed first read when a cached dependency recovers to the same value', () => {
    const fail = ref(false)
    const source = computed(() => {
      if (fail.value) throw new Error('boom')
      return 0
    })
    const middle = computed(() => source.value)
    const result = computed(() => middle.value + 1)

    expect(middle.value).toBe(0)
    fail.value = true
    expect(() => result.value).toThrow('boom')
    fail.value = false
    expect(middle.value).toBe(0)
    expect(result.value).toBe(1)
  })

  test.each([ref(1), reactive({ value: 1 })])(
    'should preserve the previous value after the final subscriber stops (%#)',
    source => {
      const c = computed<number>((prev = 0) => prev + source.value)
      const runner = effect(() => c.value)
      expect(c.value).toBe(1)
      runner.effect.stop()

      expect(c.value).toBe(1)
      source.value = 2
      expect(c.value).toBe(3)
    },
  )

  test('should keep the same object on resubscribe after an unrelated change', () => {
    const source = reactive({ n: 1, other: 1 })
    const c = computed(() => ({ n: source.n }))
    const runner = effect(() => c.value)
    const initial = c.value
    runner.effect.stop()

    source.other++
    const next = effect(() => c.value)
    expect(c.value).toBe(initial)
    source.n++
    expect(c.value.n).toBe(2)
    next.effect.stop()

    const oldValue = c.value
    triggerRef(toRef(source, 'n'))
    expect(c.value).not.toBe(oldValue)
  })

  test('should invalidate a detached map key on set or clear, but not on an unrelated change', () => {
    const src = reactive(new Map<object, number>())
    const key = {}
    const c = computed(() => ({ n: src.get(key) }))
    const runner = effect(() => c.value)
    const first = c.value
    runner.effect.stop()

    src.set({}, 1)
    expect(c.value).toBe(first)
    src.set(key, 42)
    expect(c.value.n).toBe(42)
    const again = effect(() => c.value)
    again.effect.stop()
    src.clear()
    expect(c.value.n).toBeUndefined()
  })

  test('should invalidate a detached array index on truncation', () => {
    const src = reactive([1, 2, 3])
    const c = computed(() => ({ n: src[1] }))
    const runner = effect(() => c.value)
    const first = c.value
    runner.effect.stop()

    src.length = 2
    expect(c.value).toBe(first)
    src.length = 1
    expect(c.value.n).toBeUndefined()
  })

  test('should invalidate both detached and re-subscribed readers of one property once', () => {
    const src = reactive({ n: 1, unrelated: 8 })
    const a = computed(() => ({ n: src.n }))
    const b = computed(() => ({ n: src.n }))
    const wa = effect(() => a.value)
    const x = a.value
    wa.effect.stop()
    const wb = effect(() => b.value)
    const y = b.value
    wb.effect.stop()
    src.unrelated++
    expect(a.value).toBe(x)
    expect(b.value).toBe(y)

    const next = effect(() => b.value)
    const before = mutationVersion
    src.n = 2
    src.n = 3
    expect(mutationVersion).toBe(before + 1)
    expect(a.value.n).toBe(3)
    expect(b.value.n).toBe(3)
    next.effect.stop()
  })

  test('should invalidate dormant property refs when a separate effect reads the key', () => {
    const src = reactive({ n: 1 })
    const c = computed(() => ({ n: src.n }))
    const runner = effect(() => c.value)
    const first = c.value
    runner.effect.stop()
    const other = effect(() => src.n)
    triggerRef(toRef(src, 'n'))
    expect(c.value).not.toBe(first)
    other.effect.stop()
  })

  test('should forget the detached version when a subscribed property changes', () => {
    const src = reactive({ n: 1 })
    const c = computed(() => src.n)
    const first = effect(() => c.value)
    first.effect.stop()
    const next = effect(() => c.value)
    src.n++
    const d = computed<number>((prev = 0) => prev + src.n)
    expect(d.value).toBe(2)
    const other = ref(0)
    computed(() => other.value).value
    other.value++
    expect(d.value).toBe(2)
    next.effect.stop()
  })

  test('should not restore a stale property version when a getter gains a subscriber', () => {
    const src = reactive({ n: 1 })
    const cached = computed(() => src.n)
    expect(cached.value).toBe(1)

    let runner: ReturnType<typeof effect> | undefined
    const c: ComputedRef<number> = computed(() => {
      const value = src.n
      if (!runner) {
        effect(() => src.n).effect.stop()
        src.n = 2
        runner = effect(() => c.value)
      }
      return value
    })

    c.value
    expect(cached.value).toBe(2)
    runner!.effect.stop()
  })

  test('should keep invalidating a newer cached reader when reusing an older dep', () => {
    const src = reactive({ n: 1 })
    const cached = computed(() => src.n)
    let runner: ReturnType<typeof effect> | undefined
    const c: ComputedRef<number> = computed(() => {
      const value = src.n
      if (!runner) {
        const temp = effect(() => src.n)
        src.n = 2
        temp.effect.stop()
        effect(() => cached.value).effect.stop()
        runner = effect(() => c.value)
      }
      return value
    })

    c.value
    src.n = 3
    expect(cached.value).toBe(3)
    runner!.effect.stop()
  })
})
