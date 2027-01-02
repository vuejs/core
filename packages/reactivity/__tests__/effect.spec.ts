import {
  computed,
  h,
  nextTick,
  nodeOps,
  ref,
  render,
  serializeInner,
} from '@vue/runtime-test'
import {
  Dep,
  ITERATE_KEY,
  getDepFromReactive,
  trackDep,
  triggerDep,
} from '../src/dep'
import { onEffectCleanup, pauseTracking, resetTracking } from '../src/effect'
import {
  type DebuggerEvent,
  type ReactiveEffectRunner,
  TrackOpTypes,
  TriggerOpTypes,
  effect,
  effectScope,
  markRaw,
  reactive,
  readonly,
  shallowReactive,
  shallowRef,
  stop,
  toRaw,
  triggerRef,
  watch,
} from '../src/index'
import { type ReactiveNode, endBatch, startBatch } from '../src/system'

describe('reactivity/effect', () => {
  it('should run the passed function once (wrapped by a effect)', () => {
    const fnSpy = vi.fn(() => {})
    effect(fnSpy)
    expect(fnSpy).toHaveBeenCalledTimes(1)
  })

  it('should observe basic properties', () => {
    let dummy
    const counter = reactive({ num: 0 })
    effect(() => (dummy = counter.num))

    expect(dummy).toBe(0)
    counter.num = 7
    expect(dummy).toBe(7)
  })

  it('should observe multiple properties', () => {
    let dummy
    const counter = reactive({ num1: 0, num2: 0 })
    effect(() => (dummy = counter.num1 + counter.num1 + counter.num2))

    expect(dummy).toBe(0)
    counter.num1 = counter.num2 = 7
    expect(dummy).toBe(21)
  })

  it('should handle multiple effects', () => {
    let dummy1, dummy2
    const counter = reactive({ num: 0 })
    effect(() => (dummy1 = counter.num))
    effect(() => (dummy2 = counter.num))

    expect(dummy1).toBe(0)
    expect(dummy2).toBe(0)
    counter.num++
    expect(dummy1).toBe(1)
    expect(dummy2).toBe(1)
  })

  it('should observe nested properties', () => {
    let dummy
    const counter = reactive({ nested: { num: 0 } })
    effect(() => (dummy = counter.nested.num))

    expect(dummy).toBe(0)
    counter.nested.num = 8
    expect(dummy).toBe(8)
  })

  it('should observe delete operations', () => {
    let dummy
    const obj = reactive<{
      prop?: string
    }>({ prop: 'value' })
    effect(() => (dummy = obj.prop))

    expect(dummy).toBe('value')
    delete obj.prop
    expect(dummy).toBe(undefined)
  })

  it('should observe has operations', () => {
    let dummy
    const obj = reactive<{ prop?: string | number }>({ prop: 'value' })
    effect(() => (dummy = 'prop' in obj))

    expect(dummy).toBe(true)
    delete obj.prop
    expect(dummy).toBe(false)
    obj.prop = 12
    expect(dummy).toBe(true)
  })

  it('should observe properties on the prototype chain', () => {
    let dummy
    const counter = reactive<{ num?: number }>({ num: 0 })
    const parentCounter = reactive({ num: 2 })
    Object.setPrototypeOf(counter, parentCounter)
    effect(() => (dummy = counter.num))

    expect(dummy).toBe(0)
    delete counter.num
    expect(dummy).toBe(2)
    parentCounter.num = 4
    expect(dummy).toBe(4)
    counter.num = 3
    expect(dummy).toBe(3)
  })

  it('should observe has operations on the prototype chain', () => {
    let dummy
    const counter = reactive<{ num?: number }>({ num: 0 })
    const parentCounter = reactive<{ num?: number }>({ num: 2 })
    Object.setPrototypeOf(counter, parentCounter)
    effect(() => (dummy = 'num' in counter))

    expect(dummy).toBe(true)
    delete counter.num
    expect(dummy).toBe(true)
    delete parentCounter.num
    expect(dummy).toBe(false)
    counter.num = 3
    expect(dummy).toBe(true)
  })

  it('should observe inherited property accessors', () => {
    let dummy, parentDummy, hiddenValue: any
    const obj = reactive<{ prop?: number }>({})
    const parent = reactive({
      set prop(value) {
        hiddenValue = value
      },
      get prop() {
        return hiddenValue
      },
    })
    Object.setPrototypeOf(obj, parent)
    effect(() => (dummy = obj.prop))
    effect(() => (parentDummy = parent.prop))

    expect(dummy).toBe(undefined)
    expect(parentDummy).toBe(undefined)
    obj.prop = 4
    expect(dummy).toBe(4)
    // this doesn't work, should it?
    // expect(parentDummy).toBe(4)
    parent.prop = 2
    expect(dummy).toBe(2)
    expect(parentDummy).toBe(2)
  })

  it('should observe function call chains', () => {
    let dummy
    const counter = reactive({ num: 0 })
    effect(() => (dummy = getNum()))

    function getNum() {
      return counter.num
    }

    expect(dummy).toBe(0)
    counter.num = 2
    expect(dummy).toBe(2)
  })

  it('should observe iteration', () => {
    let dummy
    const list = reactive(['Hello'])
    effect(() => (dummy = list.join(' ')))

    expect(dummy).toBe('Hello')
    list.push('World!')
    expect(dummy).toBe('Hello World!')
    list.shift()
    expect(dummy).toBe('World!')
  })

  it('should observe implicit array length changes', () => {
    let dummy
    const list = reactive(['Hello'])
    effect(() => (dummy = list.join(' ')))

    expect(dummy).toBe('Hello')
    list[1] = 'World!'
    expect(dummy).toBe('Hello World!')
    list[3] = 'Hello!'
    expect(dummy).toBe('Hello World!  Hello!')
  })

  it('should observe sparse array mutations', () => {
    let dummy
    const list = reactive<string[]>([])
    list[1] = 'World!'
    effect(() => (dummy = list.join(' ')))

    expect(dummy).toBe(' World!')
    list[0] = 'Hello'
    expect(dummy).toBe('Hello World!')
    list.pop()
    expect(dummy).toBe('Hello')
  })

  it('should observe enumeration', () => {
    let dummy = 0
    const numbers = reactive<Record<string, number>>({ num1: 3 })
    effect(() => {
      dummy = 0
      for (let key in numbers) {
        dummy += numbers[key]
      }
    })

    expect(dummy).toBe(3)
    numbers.num2 = 4
    expect(dummy).toBe(7)
    delete numbers.num1
    expect(dummy).toBe(4)
  })

  it('should observe symbol keyed properties', () => {
    const key = Symbol('symbol keyed prop')
    let dummy, hasDummy
    const obj = reactive<{ [key]?: string }>({ [key]: 'value' })
    effect(() => (dummy = obj[key]))
    effect(() => (hasDummy = key in obj))

    expect(dummy).toBe('value')
    expect(hasDummy).toBe(true)
    obj[key] = 'newValue'
    expect(dummy).toBe('newValue')
    delete obj[key]
    expect(dummy).toBe(undefined)
    expect(hasDummy).toBe(false)
  })

  it('should not observe well-known symbol keyed properties', () => {
    const key = Symbol.isConcatSpreadable
    let dummy
    const array: any = reactive([])
    effect(() => (dummy = array[key]))

    expect(array[key]).toBe(undefined)
    expect(dummy).toBe(undefined)
    array[key] = true
    expect(array[key]).toBe(true)
    expect(dummy).toBe(undefined)
  })

  it('should not observe well-known symbol keyed properties in has operation', () => {
    const key = Symbol.isConcatSpreadable
    const obj = reactive({
      [key]: true,
    }) as any

    const spy = vi.fn(() => {
      key in obj
    })
    effect(spy)
    expect(spy).toHaveBeenCalledTimes(1)

    obj[key] = false
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('should support manipulating an array while observing symbol keyed properties', () => {
    const key = Symbol()
    let dummy
    const array: any = reactive([1, 2, 3])
    effect(() => (dummy = array[key]))

    expect(dummy).toBe(undefined)
    array.pop()
    array.shift()
    array.splice(0, 1)
    expect(dummy).toBe(undefined)
    array[key] = 'value'
    array.length = 0
    expect(dummy).toBe('value')
  })

  it('should observe function valued properties', () => {
    const oldFunc = () => {}
    const newFunc = () => {}

    let dummy
    const obj = reactive({ func: oldFunc })
    effect(() => (dummy = obj.func))

    expect(dummy).toBe(oldFunc)
    obj.func = newFunc
    expect(dummy).toBe(newFunc)
  })

  it('should observe chained getters relying on this', () => {
    const obj = reactive({
      a: 1,
      get b() {
        return this.a
      },
    })

    let dummy
    effect(() => (dummy = obj.b))
    expect(dummy).toBe(1)
    obj.a++
    expect(dummy).toBe(2)
  })

  it('should observe methods relying on this', () => {
    const obj = reactive({
      a: 1,
      b() {
        return this.a
      },
    })

    let dummy
    effect(() => (dummy = obj.b()))
    expect(dummy).toBe(1)
    obj.a++
    expect(dummy).toBe(2)
  })

  it('should not observe set operations without a value change', () => {
    let hasDummy, getDummy
    const obj = reactive({ prop: 'value' })

    const getSpy = vi.fn(() => (getDummy = obj.prop))
    const hasSpy = vi.fn(() => (hasDummy = 'prop' in obj))
    effect(getSpy)
    effect(hasSpy)

    expect(getDummy).toBe('value')
    expect(hasDummy).toBe(true)
    obj.prop = 'value'
    expect(getSpy).toHaveBeenCalledTimes(1)
    expect(hasSpy).toHaveBeenCalledTimes(1)
    expect(getDummy).toBe('value')
    expect(hasDummy).toBe(true)
  })

  it('should not observe raw mutations', () => {
    let dummy
    const obj = reactive<{ prop?: string }>({})
    effect(() => (dummy = toRaw(obj).prop))

    expect(dummy).toBe(undefined)
    obj.prop = 'value'
    expect(dummy).toBe(undefined)
  })

  it('should not be triggered by raw mutations', () => {
    let dummy
    const obj = reactive<{ prop?: string }>({})
    effect(() => (dummy = obj.prop))

    expect(dummy).toBe(undefined)
    toRaw(obj).prop = 'value'
    expect(dummy).toBe(undefined)
  })

  it('should not be triggered by inherited raw setters', () => {
    let dummy, parentDummy, hiddenValue: any
    const obj = reactive<{ prop?: number }>({})
    const parent = reactive({
      set prop(value) {
        hiddenValue = value
      },
      get prop() {
        return hiddenValue
      },
    })
    Object.setPrototypeOf(obj, parent)
    effect(() => (dummy = obj.prop))
    effect(() => (parentDummy = parent.prop))

    expect(dummy).toBe(undefined)
    expect(parentDummy).toBe(undefined)
    toRaw(obj).prop = 4
    expect(dummy).toBe(undefined)
    expect(parentDummy).toBe(undefined)
  })

  it('should avoid implicit infinite recursive loops with itself', () => {
    const counter = reactive({ num: 0 })

    const counterSpy = vi.fn(() => counter.num++)
    effect(counterSpy)
    expect(counter.num).toBe(1)
    expect(counterSpy).toHaveBeenCalledTimes(1)
    counter.num = 4
    expect(counter.num).toBe(5)
    expect(counterSpy).toHaveBeenCalledTimes(2)
  })

  it('should avoid infinite recursive loops when use Array.prototype.push/unshift/pop/shift', () => {
    ;(['push', 'unshift'] as const).forEach(key => {
      const arr = reactive<number[]>([])
      const counterSpy1 = vi.fn(() => (arr[key] as any)(1))
      const counterSpy2 = vi.fn(() => (arr[key] as any)(2))
      effect(counterSpy1)
      effect(counterSpy2)
      expect(arr.length).toBe(2)
      expect(counterSpy1).toHaveBeenCalledTimes(1)
      expect(counterSpy2).toHaveBeenCalledTimes(1)
    })
    ;(['pop', 'shift'] as const).forEach(key => {
      const arr = reactive<number[]>([1, 2, 3, 4])
      const counterSpy1 = vi.fn(() => (arr[key] as any)())
      const counterSpy2 = vi.fn(() => (arr[key] as any)())
      effect(counterSpy1)
      effect(counterSpy2)
      expect(arr.length).toBe(2)
      expect(counterSpy1).toHaveBeenCalledTimes(1)
      expect(counterSpy2).toHaveBeenCalledTimes(1)
    })
  })

  it('should allow explicitly recursive raw function loops', () => {
    const counter = reactive({ num: 0 })
    const numSpy = vi.fn(() => {
      counter.num++
      if (counter.num < 10) {
        numSpy()
      }
    })
    effect(numSpy)
    expect(counter.num).toEqual(10)
    expect(numSpy).toHaveBeenCalledTimes(10)
  })

  it('should avoid infinite loops with other effects', () => {
    const nums = reactive({ num1: 0, num2: 1 })

    const spy1 = vi.fn(() => (nums.num1 = nums.num2))
    const spy2 = vi.fn(() => (nums.num2 = nums.num1))
    effect(spy1)
    effect(spy2)
    expect(nums.num1).toBe(1)
    expect(nums.num2).toBe(1)
    expect(spy1).toHaveBeenCalledTimes(1)
    expect(spy2).toHaveBeenCalledTimes(1)
    nums.num2 = 4
    expect(nums.num1).toBe(4)
    expect(nums.num2).toBe(4)
    expect(spy1).toHaveBeenCalledTimes(2)
    expect(spy2).toHaveBeenCalledTimes(2)
    nums.num1 = 10
    expect(nums.num1).toBe(10)
    expect(nums.num2).toBe(10)
    expect(spy1).toHaveBeenCalledTimes(3)
    expect(spy2).toHaveBeenCalledTimes(3)
  })

  it('should return a new reactive version of the function', () => {
    function greet() {
      return 'Hello World'
    }
    const effect1 = effect(greet)
    const effect2 = effect(greet)
    expect(typeof effect1).toBe('function')
    expect(typeof effect2).toBe('function')
    expect(effect1).not.toBe(greet)
    expect(effect1).not.toBe(effect2)
  })

  it('should discover new branches while running automatically', () => {
    let dummy
    const obj = reactive({ prop: 'value', run: false })

    const conditionalSpy = vi.fn(() => {
      dummy = obj.run ? obj.prop : 'other'
    })
    effect(conditionalSpy)

    expect(dummy).toBe('other')
    expect(conditionalSpy).toHaveBeenCalledTimes(1)
    obj.prop = 'Hi'
    expect(dummy).toBe('other')
    expect(conditionalSpy).toHaveBeenCalledTimes(1)
    obj.run = true
    expect(dummy).toBe('Hi')
    expect(conditionalSpy).toHaveBeenCalledTimes(2)
    obj.prop = 'World'
    expect(dummy).toBe('World')
    expect(conditionalSpy).toHaveBeenCalledTimes(3)
  })

  it('should discover new branches when running manually', () => {
    let dummy
    let run = false
    const obj = reactive({ prop: 'value' })
    const runner = effect(() => {
      dummy = run ? obj.prop : 'other'
    })

    expect(dummy).toBe('other')
    runner()
    expect(dummy).toBe('other')
    run = true
    runner()
    expect(dummy).toBe('value')
    obj.prop = 'World'
    expect(dummy).toBe('World')
  })

  it('should not be triggered by mutating a property, which is used in an inactive branch', () => {
    let dummy
    const obj = reactive({ prop: 'value', run: true })

    const conditionalSpy = vi.fn(() => {
      dummy = obj.run ? obj.prop : 'other'
    })
    effect(conditionalSpy)

    expect(dummy).toBe('value')
    expect(conditionalSpy).toHaveBeenCalledTimes(1)
    obj.run = false
    expect(dummy).toBe('other')
    expect(conditionalSpy).toHaveBeenCalledTimes(2)
    obj.prop = 'value2'
    expect(dummy).toBe('other')
    expect(conditionalSpy).toHaveBeenCalledTimes(2)
  })

  it('should handle deep effect recursion using cleanup fallback', () => {
    const results = reactive([0])
    const effects: { fx: ReactiveEffectRunner; index: number }[] = []
    for (let i = 1; i < 40; i++) {
      ;(index => {
        const fx = effect(() => {
          results[index] = results[index - 1] * 2
        })
        effects.push({ fx, index })
      })(i)
    }

    expect(results[39]).toBe(0)
    results[0] = 1
    expect(results[39]).toBe(Math.pow(2, 39))
  })

  it('should register deps independently during effect recursion', () => {
    const input = reactive({ a: 1, b: 2, c: 0 })
    const output = reactive({ fx1: 0, fx2: 0 })

    const fx1Spy = vi.fn(() => {
      let result = 0
      if (input.c < 2) result += input.a
      if (input.c > 1) result += input.b
      output.fx1 = result
    })

    const fx1 = effect(fx1Spy)

    const fx2Spy = vi.fn(() => {
      let result = 0
      if (input.c > 1) result += input.a
      if (input.c < 3) result += input.b
      output.fx2 = result + output.fx1
    })

    const fx2 = effect(fx2Spy)

    expect(fx1).not.toBeNull()
    expect(fx2).not.toBeNull()

    expect(output.fx1).toBe(1)
    expect(output.fx2).toBe(2 + 1)
    expect(fx1Spy).toHaveBeenCalledTimes(1)
    expect(fx2Spy).toHaveBeenCalledTimes(1)

    fx1Spy.mockClear()
    fx2Spy.mockClear()
    input.b = 3
    expect(output.fx1).toBe(1)
    expect(output.fx2).toBe(3 + 1)
    expect(fx1Spy).toHaveBeenCalledTimes(0)
    expect(fx2Spy).toHaveBeenCalledTimes(1)

    fx1Spy.mockClear()
    fx2Spy.mockClear()
    input.c = 1
    expect(output.fx1).toBe(1)
    expect(output.fx2).toBe(3 + 1)
    expect(fx1Spy).toHaveBeenCalledTimes(1)
    expect(fx2Spy).toHaveBeenCalledTimes(1)

    fx1Spy.mockClear()
    fx2Spy.mockClear()
    input.c = 2
    expect(output.fx1).toBe(3)
    expect(output.fx2).toBe(1 + 3 + 3)
    expect(fx1Spy).toHaveBeenCalledTimes(1)

    // Invoked due to change of fx1.
    expect(fx2Spy).toHaveBeenCalledTimes(1)

    fx1Spy.mockClear()
    fx2Spy.mockClear()
    input.c = 3
    expect(output.fx1).toBe(3)
    expect(output.fx2).toBe(1 + 3)
    expect(fx1Spy).toHaveBeenCalledTimes(1)
    expect(fx2Spy).toHaveBeenCalledTimes(1)

    fx1Spy.mockClear()
    fx2Spy.mockClear()
    input.a = 10
    expect(output.fx1).toBe(3)
    expect(output.fx2).toBe(10 + 3)
    expect(fx1Spy).toHaveBeenCalledTimes(0)
    expect(fx2Spy).toHaveBeenCalledTimes(1)
  })

  it('should not double wrap if the passed function is a effect', () => {
    const runner = effect(() => {})
    const otherRunner = effect(runner)
    expect(runner).not.toBe(otherRunner)
    expect(runner.effect.fn).toBe(otherRunner.effect.fn)
  })

  it('should wrap if the passed function is a fake effect', () => {
    const fakeRunner = () => {}
    fakeRunner.effect = {}
    const runner = effect(fakeRunner)
    expect(fakeRunner).not.toBe(runner)
    expect(runner.effect.fn).toBe(fakeRunner)
  })

  it('should not run multiple times for a single mutation', () => {
    let dummy
    const obj = reactive<Record<string, number>>({})
    const fnSpy = vi.fn(() => {
      for (const key in obj) {
        dummy = obj[key]
      }
      dummy = obj.prop
    })
    effect(fnSpy)

    expect(fnSpy).toHaveBeenCalledTimes(1)
    obj.prop = 16
    expect(dummy).toBe(16)
    expect(fnSpy).toHaveBeenCalledTimes(2)
  })

  it('should allow nested effects', () => {
    const nums = reactive({ num1: 0, num2: 1, num3: 2 })
    const dummy: any = {}

    const childSpy = vi.fn(() => (dummy.num1 = nums.num1))
    const childeffect = effect(childSpy)
    const parentSpy = vi.fn(() => {
      dummy.num2 = nums.num2
      childeffect()
      dummy.num3 = nums.num3
    })
    effect(parentSpy)

    expect(dummy).toEqual({ num1: 0, num2: 1, num3: 2 })
    expect(parentSpy).toHaveBeenCalledTimes(1)
    expect(childSpy).toHaveBeenCalledTimes(2)
    // this should only call the childeffect
    nums.num1 = 4
    expect(dummy).toEqual({ num1: 4, num2: 1, num3: 2 })
    expect(parentSpy).toHaveBeenCalledTimes(1)
    expect(childSpy).toHaveBeenCalledTimes(3)
    // this calls the parenteffect, which calls the childeffect once
    nums.num2 = 10
    expect(dummy).toEqual({ num1: 4, num2: 10, num3: 2 })
    expect(parentSpy).toHaveBeenCalledTimes(2)
    expect(childSpy).toHaveBeenCalledTimes(4)
    // this calls the parenteffect, which calls the childeffect once
    nums.num3 = 7
    expect(dummy).toEqual({ num1: 4, num2: 10, num3: 7 })
    expect(parentSpy).toHaveBeenCalledTimes(3)
    expect(childSpy).toHaveBeenCalledTimes(5)
  })

  it('should observe json methods', () => {
    let dummy = <Record<string, number>>{}
    const obj = reactive<Record<string, number>>({})
    effect(() => {
      dummy = JSON.parse(JSON.stringify(obj))
    })
    obj.a = 1
    expect(dummy.a).toBe(1)
  })

  it('should observe class method invocations', () => {
    class Model {
      count: number
      constructor() {
        this.count = 0
      }
      inc() {
        this.count++
      }
    }
    const model = reactive(new Model())
    let dummy
    effect(() => {
      dummy = model.count
    })
    expect(dummy).toBe(0)
    model.inc()
    expect(dummy).toBe(1)
  })

  it('scheduler', () => {
    let dummy
    let run: any
    const scheduler = vi.fn(() => {
      run = runner
    })
    const obj = reactive({ foo: 1 })
    const runner = effect(
      () => {
        dummy = obj.foo
      },
      { scheduler },
    )
    expect(scheduler).not.toHaveBeenCalled()
    expect(dummy).toBe(1)
    // should be called on first trigger
    obj.foo++
    expect(scheduler).toHaveBeenCalledTimes(1)
    // should not run yet
    expect(dummy).toBe(1)
    // manually run
    run()
    // should have run
    expect(dummy).toBe(2)
  })

  it('events: onTrack', () => {
    let events: DebuggerEvent[] = []
    let dummy
    const onTrack = vi.fn((e: DebuggerEvent) => {
      events.push(e)
    })
    const obj = reactive({ foo: 1, bar: 2 })
    const runner = effect(
      () => {
        dummy = obj.foo
        dummy = 'bar' in obj
        dummy = Object.keys(obj)
      },
      { onTrack },
    )
    expect(dummy).toEqual(['foo', 'bar'])
    expect(onTrack).toHaveBeenCalledTimes(3)
    expect(events).toEqual([
      {
        effect: runner.effect,
        target: toRaw(obj),
        type: TrackOpTypes.GET,
        key: 'foo',
      },
      {
        effect: runner.effect,
        target: toRaw(obj),
        type: TrackOpTypes.HAS,
        key: 'bar',
      },
      {
        effect: runner.effect,
        target: toRaw(obj),
        type: TrackOpTypes.ITERATE,
        key: ITERATE_KEY,
      },
    ])
  })

  it('debug: the call sequence of onTrack', () => {
    const seq: number[] = []
    const s = ref(0)

    const track1 = () => seq.push(1)
    const track2 = () => seq.push(2)

    effect(
      () => {
        s.value
      },
      {
        onTrack: track1,
      },
    )
    effect(
      () => {
        s.value
      },
      {
        onTrack: track2,
      },
    )
    expect(seq.toString()).toBe('1,2')
  })

  it('events: onTrigger', () => {
    let events: DebuggerEvent[] = []
    let dummy
    const onTrigger = vi.fn((e: DebuggerEvent) => {
      events.push(e)
    })
    const obj = reactive<{ foo?: number }>({ foo: 1 })
    const runner = effect(
      () => {
        dummy = obj.foo
      },
      { onTrigger },
    )

    obj.foo!++
    expect(dummy).toBe(2)
    expect(onTrigger).toHaveBeenCalledTimes(1)
    expect(events[0]).toEqual({
      effect: runner.effect,
      target: toRaw(obj),
      type: TriggerOpTypes.SET,
      key: 'foo',
      oldValue: 1,
      newValue: 2,
    })

    delete obj.foo
    expect(dummy).toBeUndefined()
    expect(onTrigger).toHaveBeenCalledTimes(2)
    expect(events[1]).toEqual({
      effect: runner.effect,
      target: toRaw(obj),
      type: TriggerOpTypes.DELETE,
      key: 'foo',
      oldValue: 2,
    })
  })

  it('debug: the call sequence of onTrigger', () => {
    const seq: number[] = []
    const s = ref(0)

    const trigger1 = () => seq.push(1)
    const trigger2 = () => seq.push(2)
    const trigger3 = () => seq.push(3)
    const trigger4 = () => seq.push(4)

    effect(
      () => {
        s.value
      },
      {
        onTrigger: trigger1,
      },
    )
    effect(
      () => {
        s.value
        effect(
          () => {
            s.value
            effect(
              () => {
                s.value
              },
              {
                onTrigger: trigger4,
              },
            )
          },
          {
            onTrigger: trigger3,
          },
        )
      },
      {
        onTrigger: trigger2,
      },
    )
    s.value++
    expect(seq.toString()).toBe('1,2,3,4')
  })

  it('stop', () => {
    let dummy
    const obj = reactive({ prop: 1 })
    const runner = effect(() => {
      dummy = obj.prop
    })
    obj.prop = 2
    expect(dummy).toBe(2)
    stop(runner)
    obj.prop = 3
    expect(dummy).toBe(2)

    // stopped effect should still be manually callable
    runner()
    expect(dummy).toBe(3)
  })

  it('stop with multiple dependencies', () => {
    let dummy1, dummy2
    const obj1 = reactive({ prop: 1 })
    const obj2 = reactive({ prop: 1 })
    const runner = effect(() => {
      dummy1 = obj1.prop
      dummy2 = obj2.prop
    })

    obj1.prop = 2
    expect(dummy1).toBe(2)

    obj2.prop = 3
    expect(dummy2).toBe(3)

    stop(runner)

    obj1.prop = 4
    obj2.prop = 5

    // Check that both dependencies have been cleared
    expect(dummy1).toBe(2)
    expect(dummy2).toBe(3)
  })

  it('should not mutate the provided options object', () => {
    const obj = reactive({ foo: 1 })
    const fn = vi.fn(() => obj.foo)
    const scheduler = vi.fn()
    const onStop = vi.fn()
    const options = { scheduler, onStop }

    const runner1 = effect(fn, options)
    const runner2 = effect(fn, options)

    expect(options.scheduler).toBe(scheduler)
    expect(options.onStop).toBe(onStop)

    obj.foo++
    expect(scheduler).toHaveBeenCalledTimes(2)
    expect(fn).toHaveBeenCalledTimes(2)

    stop(runner1)
    stop(runner2)
    expect(onStop).toHaveBeenCalledTimes(2)
  })

  it('should accept frozen options', () => {
    const obj = reactive({ foo: 1 })
    const scheduler = vi.fn()
    const onStop = vi.fn()
    const options = Object.freeze({ scheduler, onStop })

    const runner = effect(() => obj.foo, options)
    obj.foo++
    expect(scheduler).toHaveBeenCalledTimes(1)
    stop(runner)
    expect(onStop).toHaveBeenCalledTimes(1)
  })

  it('events: onStop', () => {
    const onStop = vi.fn()
    const runner = effect(() => {}, {
      onStop,
    })

    stop(runner)
    expect(onStop).toHaveBeenCalled()
  })

  it('events: onStop is only called once when stopped repeatedly', () => {
    const onStop = vi.fn()
    const runner = effect(() => {}, {
      onStop,
    })

    stop(runner)
    stop(runner)
    stop(runner)
    expect(onStop).toHaveBeenCalledTimes(1)
  })

  it('events: onStop is only called once when the scope already stopped it', () => {
    const onStop = vi.fn()
    const scope = effectScope()
    const runner = scope.run(() => effect(() => {}, { onStop }))!

    scope.stop()
    expect(onStop).toHaveBeenCalledTimes(1)

    stop(runner)
    expect(onStop).toHaveBeenCalledTimes(1)
  })

  it('should call onStop on the next stop if a cleanup threw', () => {
    const onStop = vi.fn()
    const runner = effect(
      () => {
        onEffectCleanup(() => {
          throw new Error('cleanup')
        })
      },
      { onStop },
    )
    expect(() => stop(runner)).toThrow('cleanup')
    expect(onStop).not.toHaveBeenCalled()

    stop(runner)
    expect(onStop).toHaveBeenCalledTimes(1)
    stop(runner)
    expect(onStop).toHaveBeenCalledTimes(1)
  })

  it('should retry onStop on the next stop if it threw', () => {
    const onStop = vi.fn().mockImplementationOnce(() => {
      throw new Error('onStop')
    })
    const runner = effect(() => {}, { onStop })

    expect(() => stop(runner)).toThrow('onStop')
    expect(onStop).toHaveBeenCalledTimes(1)

    stop(runner)
    expect(onStop).toHaveBeenCalledTimes(2)
    stop(runner)
    expect(onStop).toHaveBeenCalledTimes(2)
  })

  it('should not call onStop again if it calls stop', () => {
    const onStop = vi.fn().mockImplementationOnce(() => stop(runner))
    const runner = effect(() => {}, { onStop })

    stop(runner)
    expect(onStop).toHaveBeenCalledTimes(1)
  })

  it('stop: a stopped effect is nested in a normal effect', () => {
    let dummy
    const obj = reactive({ prop: 1 })
    const runner = effect(() => {
      dummy = obj.prop
    })
    stop(runner)
    obj.prop = 2
    expect(dummy).toBe(1)

    // observed value in inner stopped effect
    // will track outer effect as an dependency
    effect(() => {
      runner()
    })
    expect(dummy).toBe(2)

    // notify outer effect to run
    obj.prop = 3
    expect(dummy).toBe(3)
  })

  it('markRaw', () => {
    const obj = reactive({
      foo: markRaw({
        prop: 0,
      }),
    })
    let dummy
    effect(() => {
      dummy = obj.foo.prop
    })
    expect(dummy).toBe(0)
    obj.foo.prop++
    expect(dummy).toBe(0)
    obj.foo = { prop: 1 }
    expect(dummy).toBe(1)
  })

  it('should not be triggered when the value and the old value both are NaN', () => {
    const obj = reactive({
      foo: NaN,
    })
    const fnSpy = vi.fn(() => obj.foo)
    effect(fnSpy)
    obj.foo = NaN
    expect(fnSpy).toHaveBeenCalledTimes(1)
  })

  it('should trigger all effects when array length is set to 0', () => {
    const observed: any = reactive([1])
    let dummy, record
    effect(() => {
      dummy = observed.length
    })
    effect(() => {
      record = observed[0]
    })
    expect(dummy).toBe(1)
    expect(record).toBe(1)

    observed[1] = 2
    expect(observed[1]).toBe(2)

    observed.unshift(3)
    expect(dummy).toBe(3)
    expect(record).toBe(3)

    observed.length = 0
    expect(dummy).toBe(0)
    expect(record).toBeUndefined()
  })

  it('should not be triggered when set with the same proxy', () => {
    const obj = reactive({ foo: 1 })
    const observed: any = reactive({ obj })
    const fnSpy = vi.fn(() => observed.obj)

    effect(fnSpy)

    expect(fnSpy).toHaveBeenCalledTimes(1)
    observed.obj = obj
    expect(fnSpy).toHaveBeenCalledTimes(1)

    const obj2 = reactive({ foo: 1 })
    const observed2: any = shallowReactive({ obj2 })
    const fnSpy2 = vi.fn(() => observed2.obj2)

    effect(fnSpy2)

    expect(fnSpy2).toHaveBeenCalledTimes(1)
    observed2.obj2 = obj2
    expect(fnSpy2).toHaveBeenCalledTimes(1)
  })

  it('should be triggered when set length with string', () => {
    let ret1 = 'idle'
    let ret2 = 'idle'
    const arr1 = reactive(new Array(11).fill(0))
    const arr2 = reactive(new Array(11).fill(0))
    effect(() => {
      ret1 = arr1[10] === undefined ? 'arr[10] is set to empty' : 'idle'
    })
    effect(() => {
      ret2 = arr2[10] === undefined ? 'arr[10] is set to empty' : 'idle'
    })
    arr1.length = 2
    arr2.length = '2' as any
    expect(ret1).toBe(ret2)
  })

  describe('readonly + reactive for Map', () => {
    test('should work with readonly(reactive(Map))', () => {
      const m = reactive(new Map())
      const roM = readonly(m)
      const fnSpy = vi.fn(() => roM.get(1))

      effect(fnSpy)
      expect(fnSpy).toHaveBeenCalledTimes(1)
      m.set(1, 1)
      expect(fnSpy).toHaveBeenCalledTimes(2)
    })

    test('should work with observed value as key', () => {
      const key = reactive({})
      const m = reactive(new Map())
      m.set(key, 1)
      const roM = readonly(m)
      const fnSpy = vi.fn(() => roM.get(key))

      effect(fnSpy)
      expect(fnSpy).toHaveBeenCalledTimes(1)
      m.set(key, 1)
      expect(fnSpy).toHaveBeenCalledTimes(1)
      m.set(key, 2)
      expect(fnSpy).toHaveBeenCalledTimes(2)
    })

    test('should track hasOwnProperty', () => {
      const obj: any = reactive({})
      let has = false
      const fnSpy = vi.fn()

      effect(() => {
        fnSpy()
        has = obj.hasOwnProperty('foo')
      })
      expect(fnSpy).toHaveBeenCalledTimes(1)
      expect(has).toBe(false)

      obj.foo = 1
      expect(fnSpy).toHaveBeenCalledTimes(2)
      expect(has).toBe(true)

      delete obj.foo
      expect(fnSpy).toHaveBeenCalledTimes(3)
      expect(has).toBe(false)

      // should not trigger on unrelated key
      obj.bar = 2
      expect(fnSpy).toHaveBeenCalledTimes(3)
      expect(has).toBe(false)
    })
  })

  it('should be triggered once with batching', () => {
    const counter = reactive({ num: 0 })

    const counterSpy = vi.fn(() => counter.num)
    effect(counterSpy)

    counterSpy.mockClear()

    startBatch()
    counter.num++
    counter.num++
    endBatch()
    expect(counterSpy).toHaveBeenCalledTimes(1)
  })

  // #10082
  it('should set dirtyLevel when effect is allowRecurse and is running', async () => {
    const s = ref(0)
    const n = computed(() => s.value + 1)

    const Child = {
      setup() {
        s.value++
        return () => n.value
      },
    }

    const renderSpy = vi.fn()
    const Parent = {
      setup() {
        return () => {
          renderSpy()
          return [n.value, h(Child)]
        }
      },
    }

    const root = nodeOps.createElement('div')
    render(h(Parent), root)
    await nextTick()
    expect(serializeInner(root)).toBe('22')
    expect(renderSpy).toHaveBeenCalledTimes(2)
  })

  it('nested effect should force track in untracked zone', () => {
    const n = ref(0)
    const spy1 = vi.fn()
    const spy2 = vi.fn()

    effect(() => {
      spy1()
      pauseTracking()
      n.value
      effect(() => {
        n.value
        spy2()
      })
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

  describe('dep unsubscribe', () => {
    function getSubCount(dep: ReactiveNode | undefined) {
      let count = 0
      let sub = dep!.subs
      while (sub) {
        count++
        sub = sub.nextSub
      }
      return count
    }

    it('should remove the dep when the effect is stopped', () => {
      const obj = reactive({ prop: 1 })
      const runner = effect(() => obj.prop)
      const dep = getDepFromReactive(toRaw(obj), 'prop')
      expect(getSubCount(dep)).toBe(1)
      obj.prop = 2
      expect(getSubCount(dep)).toBe(1)
      stop(runner)
      expect(getSubCount(dep)).toBe(0)
      obj.prop = 3
      runner()
      expect(getSubCount(dep)).toBe(0)
    })

    it('should only remove the dep when the last effect is stopped', () => {
      const obj = reactive({ prop: 1 })
      const runner1 = effect(() => obj.prop)
      const dep = getDepFromReactive(toRaw(obj), 'prop')
      expect(getSubCount(dep)).toBe(1)
      const runner2 = effect(() => obj.prop)
      expect(getSubCount(dep)).toBe(2)
      obj.prop = 2
      expect(getSubCount(dep)).toBe(2)
      stop(runner1)
      expect(getSubCount(dep)).toBe(1)
      obj.prop = 3
      expect(getSubCount(dep)).toBe(1)
      stop(runner2)
      obj.prop = 4
      runner1()
      runner2()
      expect(getSubCount(dep)).toBe(0)
    })

    it('should remove the dep when it is no longer used by the effect', () => {
      const obj = reactive<{ a: number; b: number; c: 'a' | 'b' }>({
        a: 1,
        b: 2,
        c: 'a',
      })
      effect(() => obj[obj.c])
      const depC = getDepFromReactive(toRaw(obj), 'c')
      expect(getSubCount(getDepFromReactive(toRaw(obj), 'a'))).toBe(1)
      expect(getSubCount(depC)).toBe(1)
      obj.c = 'b'
      obj.a = 4
      expect(getSubCount(getDepFromReactive(toRaw(obj), 'b'))).toBe(1)
      expect(getDepFromReactive(toRaw(obj), 'c')).toBe(depC)
      expect(getSubCount(depC)).toBe(1)
    })

    it('should remove the deps read after the effect is stopped in its own run', () => {
      const a = ref(false)
      const b = ref(1)
      const c = ref(2)
      const spy = vi.fn()
      const runner = effect(() => {
        const stopped = a.value
        if (stopped) stop(runner)
        spy(b.value)
        if (stopped) c.value
      })
      expect(spy).toHaveBeenCalledTimes(1)

      // `b` was tracked in the previous run and is read after the stop
      a.value = true
      expect(spy).toHaveBeenCalledTimes(2)
      for (const r of [a, b, c]) {
        const dep = (r as any).dep
        expect(getSubCount(dep)).toBe(0)
        expect(dep.subsTail).toBeUndefined()
      }

      b.value++
      expect(spy).toHaveBeenCalledTimes(2)
    })

    it('should remove the deps when a cleanup throws while the effect stops itself', () => {
      const a = ref(0)
      const spy = vi.fn()
      const onStop = vi.fn()
      const runner = effect(
        () => {
          spy()
          if (a.value) {
            onEffectCleanup(() => {
              throw new Error('cleanup')
            })
            stop(runner)
          }
        },
        { onStop },
      )
      expect(() => a.value++).toThrow('cleanup')
      expect(spy).toHaveBeenCalledTimes(2)
      expect(getSubCount((a as any).dep)).toBe(0)

      a.value++
      expect(spy).toHaveBeenCalledTimes(2)

      expect(onStop).not.toHaveBeenCalled()
      stop(runner)
      stop(runner)
      expect(onStop).toHaveBeenCalledTimes(1)
    })

    it('should remove the deps on stop after a cleanup threw on rerun', () => {
      const count = ref(0)
      const runner = effect(() => {
        count.value
        onEffectCleanup(() => {
          throw new Error('cleanup')
        })
      })
      expect(() => count.value++).toThrow('cleanup')
      expect(getSubCount((count as any).dep)).toBe(1)

      stop(runner)
      expect(getSubCount((count as any).dep)).toBe(0)
    })

    it('should not run again on resume after it stopped itself', () => {
      const a = ref(0)
      const b = ref(0)
      const spy = vi.fn()
      const runner = effect(() => {
        spy()
        if (a.value) {
          stop(runner)
          runner.effect.resume()
        } else {
          b.value
        }
      })
      runner.effect.pause()
      a.value++
      runner()
      expect(spy).toHaveBeenCalledTimes(2)
    })
  })

  describe('onEffectCleanup', () => {
    it('should get called correctly', async () => {
      const count = ref(0)
      const cleanupEffect = vi.fn()

      const e = effect(() => {
        onEffectCleanup(cleanupEffect)
        count.value
      })

      count.value++
      await nextTick()
      expect(cleanupEffect).toHaveBeenCalledTimes(1)

      count.value++
      await nextTick()
      expect(cleanupEffect).toHaveBeenCalledTimes(2)

      // call it on stop
      e.effect.stop()
      expect(cleanupEffect).toHaveBeenCalledTimes(3)
    })

    it('should warn if called without active effect', () => {
      onEffectCleanup(() => {})
      expect(
        `onEffectCleanup() was called when there was no active effect`,
      ).toHaveBeenWarned()
    })

    it('should not warn without active effect when failSilently argument is passed', () => {
      onEffectCleanup(() => {}, true)
      expect(
        `onEffectCleanup() was called when there was no active effect`,
      ).not.toHaveBeenWarned()
    })
  })

  test('should pause/resume effect', () => {
    const obj = reactive({ foo: 1 })
    const fnSpy = vi.fn(() => obj.foo)
    const runner = effect(fnSpy)

    expect(fnSpy).toHaveBeenCalledTimes(1)
    expect(obj.foo).toBe(1)

    runner.effect.pause()
    obj.foo++
    expect(fnSpy).toHaveBeenCalledTimes(1)
    expect(obj.foo).toBe(2)

    runner.effect.resume()
    expect(fnSpy).toHaveBeenCalledTimes(2)
    expect(obj.foo).toBe(2)

    obj.foo++
    expect(fnSpy).toHaveBeenCalledTimes(3)
    expect(obj.foo).toBe(3)
  })

  test('should be executed once immediately when resume is called', () => {
    const obj = reactive({ foo: 1 })
    const fnSpy = vi.fn(() => obj.foo)
    const runner = effect(fnSpy)

    expect(fnSpy).toHaveBeenCalledTimes(1)
    expect(obj.foo).toBe(1)

    runner.effect.pause()
    obj.foo++
    expect(fnSpy).toHaveBeenCalledTimes(1)
    expect(obj.foo).toBe(2)

    obj.foo++
    expect(fnSpy).toHaveBeenCalledTimes(1)
    expect(obj.foo).toBe(3)

    runner.effect.resume()
    expect(fnSpy).toHaveBeenCalledTimes(2)
    expect(obj.foo).toBe(3)
  })

  test('should notify remaining effects when an earlier effect throws', () => {
    const a = ref(0)
    const seen: number[] = []
    effect(() => {
      if (a.value > 0) throw new Error('boom')
    })
    effect(() => {
      seen.push(a.value)
    })

    expect(() => a.value++).toThrow('boom')
    expect(seen).toEqual([0, 1])
  })

  test('should notify remaining watchers when an earlier watcher callback throws', () => {
    const a = ref(0)
    const seen: number[] = []
    watch(a, () => {
      throw new Error('cb')
    })
    watch(a, v => {
      seen.push(v)
    })

    expect(() => a.value++).toThrow('cb')
    expect(seen).toEqual([1])
  })

  test('should notify remaining subscribers when a computed throws during a dirty check', () => {
    const x = ref<any>({ y: 'a' })
    const other = ref(0)
    const y = computed(() => x.value.y)
    watch(y, () => {})

    const seen: string[] = []
    const otherSeen: number[] = []
    effect(() => {
      seen.push(x.value === undefined ? 'undefined' : 'set')
    })
    effect(() => {
      otherSeen.push(other.value)
    })
    expect(seen).toEqual(['set'])

    // the computed throws while the watcher checks whether it is dirty, which
    // happens outside of the watcher and so escapes the assignment
    expect(() => (x.value = undefined)).toThrow(TypeError)
    // the rest of the batch is notified before the error is rethrown
    expect(seen).toEqual(['set', 'undefined'])

    // an unrelated write must not deliver leftover notifications
    other.value++
    expect(otherSeen).toEqual([0, 1])
    expect(seen).toEqual(['set', 'undefined'])
  })

  test('should keep notifying an effect after a computed throws during its dirty check', () => {
    const s = ref(0)
    const c = computed(() => {
      if (s.value === 1) throw new Error('boom')
      return s.value
    })
    const seen: number[] = []
    effect(() => {
      seen.push(c.value)
    })

    expect(() => (s.value = 1)).toThrow('boom')
    s.value = 2
    s.value = 3
    expect(seen).toEqual([0, 2, 3])
  })

  test('should keep notifying an effect through a computed chain after a dep throws', () => {
    const s = ref(0)
    const c = computed(() => {
      if (s.value === 1) throw new Error('boom')
      return s.value
    })
    const c2 = computed(() => c.value + 1)
    const seen: number[] = []
    effect(() => {
      seen.push(c2.value)
    })

    expect(() => (s.value = 1)).toThrow('boom')
    s.value = 2
    s.value = 3
    expect(seen).toEqual([1, 3, 4])
  })

  test('should keep notifying an effect whose own dep changed before a computed threw', () => {
    const s = ref(0)
    const z = computed(() => s.value + 100)
    const c = computed(() => {
      if (s.value === 1) throw new Error('boom')
      return s.value
    })
    const c2 = computed(() => z.value + c.value)
    const seen: number[][] = []
    effect(() => {
      seen.push([c2.value, z.value])
    })

    // z is refreshed (and the effect marked dirty) before c throws
    expect(() => (s.value = 1)).toThrow('boom')
    s.value = 2
    expect(seen).toEqual([
      [100, 100],
      [104, 102],
    ])
  })

  test('should keep notifying an effect through a sibling computed after a throw', () => {
    const s = ref(0)
    const t = ref(0)
    const c = computed(() => {
      if (s.value === 1) throw new Error('boom')
      return s.value
    })
    const d = computed(() => s.value * 10 + t.value)
    const seen: number[][] = []
    effect(() => {
      seen.push([c.value, d.value])
    })

    // d is left unchecked when c throws
    expect(() => (s.value = 1)).toThrow('boom')
    t.value = 1
    expect(seen).toEqual([
      [0, 0],
      [0, 11],
    ])
  })

  test('should keep the dep on a computed that throws while the effect runs', () => {
    const s = ref(0)
    const c = computed(() => {
      if (s.value === 1) throw new Error('boom')
      return s.value
    })
    const seen: number[] = []
    const runner = effect(
      () => {
        seen.push(c.value)
      },
      {
        // re-run directly, so the getter throws inside run()
        scheduler: () => {
          try {
            runner()
          } catch {}
        },
      },
    )

    s.value = 1
    s.value = 2
    s.value = 3
    expect(seen).toEqual([0, 2, 3])
  })

  test('should keep the dep on a computed chain that throws while the effect runs', () => {
    const s = ref(0)
    const c = computed(() => {
      if (s.value === 1) throw new Error('boom')
      return s.value
    })
    const c2 = computed(() => c.value + 1)
    const seen: number[] = []
    const runner = effect(
      () => {
        seen.push(c2.value)
      },
      {
        scheduler: () => {
          try {
            runner()
          } catch {}
        },
      },
    )

    s.value = 1
    s.value = 2
    s.value = 3
    expect(seen).toEqual([1, 3, 4])
  })

  test('should not lose a batched write to a sibling computed after a throw', () => {
    const s = ref(0)
    const t = ref(0)
    const c = computed(() => {
      if (s.value === 1) throw new Error('boom')
      return s.value
    })
    const d = computed(() => t.value)
    const seen: number[][] = []
    effect(() => {
      seen.push([c.value, d.value])
    })

    startBatch()
    s.value = 1
    t.value = 1
    // c throws before d is checked, so the write to t is still unconsumed
    expect(() => endBatch()).toThrow('boom')
    s.value = 2
    expect(seen).toEqual([
      [0, 0],
      [2, 1],
    ])
  })

  test('should re-run an effect that hit a throw once the computed recovers to its last value', () => {
    const s = ref(0)
    const recover = ref(false)
    const c = computed(() => {
      if (s.value === 1 && !recover.value) throw new Error('boom')
      return 0
    })
    const seen: (number | string)[] = []
    effect(() => {
      s.value
      try {
        seen.push(c.value)
      } catch {
        seen.push('error')
      }
    })

    // s makes the effect run, and c throws inside that run
    s.value = 1
    recover.value = true
    expect(seen).toEqual([0, 'error', 0])
  })

  it('should only access debug options in development', () => {
    const reads: string[] = []
    const runner = effect(() => {}, {
      get onTrack() {
        reads.push('onTrack')
        return undefined
      },
      get onTrigger() {
        reads.push('onTrigger')
        return undefined
      },
    })

    expect(reads).toEqual(__DEV__ ? ['onTrack', 'onTrigger'] : [])
    stop(runner)
  })

  test('should keep notifying an effect that wrote a dep of a computed it reads', () => {
    const a = ref(0)
    const b = ref(0)
    const c = computed(() => a.value + b.value)
    const seen: number[] = []
    effect(() => {
      seen.push(c.value)
      a.value = 1
    })
    expect(seen).toEqual([0])

    b.value = 5
    expect(seen).toEqual([0, 6])
  })

  test('should keep notifying an effect that wrote two deps of a computed it reads', () => {
    const a = ref(0)
    const b = ref(0)
    const c = computed(() => a.value + b.value)
    const seen: number[] = []
    effect(() => {
      seen.push(c.value)
      a.value = 1
      b.value = 1
    })
    expect(seen).toEqual([0])

    a.value = 5
    expect(seen).toEqual([0, 6])
  })

  test('should keep notifying an effect that wrote a dep reaching its computed twice', () => {
    const a = ref(1)
    const b = ref(0)
    const c1 = computed(() => a.value)
    const c2 = computed(() => a.value)
    const c = computed(() => c1.value + c2.value + b.value)
    const seen: number[] = []
    effect(() => {
      seen.push(c.value)
      a.value = 0
    })
    expect(seen).toEqual([2])

    b.value = 5
    expect(seen).toEqual([2, 5])
  })

  // #16174
  test('should keep notifying an effect through a computed that reads a dep twice apart', () => {
    const a = ref(2)
    const b = ref(1)
    const c = computed(() => (a.value & 1 ? (b.value + a.value) % 97 : b.value))
    effect(() => {
      a.value = c.value
    })
    const seen: number[] = []
    effect(() => seen.push(a.value))

    b.value = 3
    expect(seen).toEqual([1, 4])

    b.value = 0
    expect(seen).toEqual([1, 4, 0])
  })

  test('should keep notifying through a computed that wrote its own dep', () => {
    const a = ref(1)
    const b = ref(0)
    const inner = computed(() => a.value + b.value)
    const c = computed(() => {
      const value = inner.value
      if (value === 1) a.value = 0
      return value
    })
    const seen: number[] = []
    effect(() => seen.push(c.value))
    expect(seen).toEqual([1])

    b.value = 5
    expect(seen).toEqual([1, 5])
  })

  test('should not re-enter a running effect', () => {
    const source = ref(0)
    const a = ref(0)
    const double = computed(() => a.value * 2)
    // a reaches sum twice: directly and through double
    const sum = computed(() => a.value + double.value)
    let depth = 0
    let maxDepth = 0
    effect(() => {
      maxDepth = Math.max(maxDepth, ++depth)
      if (sum.value === 3) a.value = 2
      depth--
    })
    effect(() => {
      a.value = source.value
    })

    source.value = 1
    expect(maxDepth).toBe(1)
  })

  it('should not revive an effect stopped by a computed getter while it is being checked', () => {
    const s = ref(0)
    let runner!: ReactiveEffectRunner
    let runs = 0
    const a = computed(() => {
      if (s.value === 1) stop(runner)
      return s.value
    })
    runner = effect(() => {
      a.value
      runs++
    })
    // second subscriber keeps `a` watched
    effect(() => {
      a.value
    })

    s.value = 1
    expect(runs).toBe(2)
    s.value = 2
    s.value = 3
    expect(runs).toBe(2)
    expect(runner.effect.active).toBe(false)
    expect(runner.effect.deps).toBeUndefined()
  })

  it('should keep an effect stopped by a computed getter that returned the same value', () => {
    const s = ref(0)
    let runner!: ReactiveEffectRunner
    let runs = 0
    const a = computed(() => {
      if (s.value === 1) stop(runner)
      return 0
    })
    runner = effect(() => {
      a.value
      runs++
    })

    s.value = 1
    expect(runs).toBe(1)
    expect(runner.effect.active).toBe(false)
  })

  describe('onTrigger hooks', () => {
    test('should keep notifying the subscribers of a ref when a hook stops one', () => {
      const source = ref(0)
      const seen: string[] = []
      effect(() => seen.push(`first ${source.value}`), {
        onTrigger() {
          stop(second)
        },
      })
      const second = effect(() => seen.push(`second ${source.value}`))
      effect(() => seen.push(`third ${source.value}`))

      source.value++
      expect(seen).toEqual([
        'first 0',
        'second 0',
        'third 0',
        'first 1',
        'third 1',
      ])
    })

    test('should keep notifying the subscribers of a Dep when a hook stops one', () => {
      const dep = new Dep()
      const seen: string[] = []
      let value = 0
      const first = effect(() => {
        trackDep(dep)
        seen.push(`first ${value}`)
      })
      effect(
        () => {
          trackDep(dep)
          seen.push(`second ${value}`)
        },
        { onTrigger: () => stop(first) },
      )
      effect(() => {
        trackDep(dep)
        seen.push(`third ${value}`)
      })

      value = 1
      triggerDep(dep)
      expect(seen).toEqual([
        'first 0',
        'second 0',
        'third 0',
        'second 1',
        'third 1',
      ])
    })

    test('should not call the hook of a subscriber stopped by an earlier hook', () => {
      const source = ref(0)
      const onTrigger = vi.fn()
      effect(() => source.value, {
        onTrigger() {
          stop(second)
        },
      })
      const second = effect(() => source.value, { onTrigger })

      source.value++
      expect(onTrigger).not.toHaveBeenCalled()
    })

    test('should run the hooks once every dep of the trigger has propagated', () => {
      const obj = reactive<Record<string, number>>({ a: 1 })
      const count = computed(() => Object.keys(obj).length)
      let seen = 0
      effect(() => obj.b, {
        onTrigger() {
          seen = count.value
        },
      })
      effect(() => count.value)

      // adding a key triggers its own dep before the iteration dep
      obj.b = 2
      expect(seen).toBe(2)
    })

    test('should keep notifying when a hook writes to another ref', () => {
      const source = ref(0)
      const other = ref(0)
      const onTrigger = vi.fn()
      let first = -1
      let second = ''
      effect(() => (first = source.value), {
        onTrigger() {
          other.value++
        },
      })
      effect(() => (second = `${source.value} ${other.value}`), { onTrigger })

      source.value++
      expect(first).toBe(1)
      expect(second).toBe('1 1')
      expect(onTrigger).toHaveBeenCalledTimes(1)
    })

    test('should run every hook before the effects a hook triggers', () => {
      const source = ref(0)
      const other = ref(0)
      const events: string[] = []
      effect(() => other.value)
      effect(() => source.value, {
        onTrigger() {
          events.push('first hook')
          other.value++
        },
      })
      watch(source, () => events.push('watcher'), {
        once: true,
        onTrigger: () => events.push('second hook'),
      })

      source.value++
      expect(events).toEqual(['first hook', 'second hook', 'watcher'])
    })

    test('should not throw when a hook stops the only subscriber of a triggered ref', () => {
      const source = shallowRef({ a: 0 })
      const runner = effect(() => source.value.a, {
        onTrigger() {
          stop(runner)
        },
      })

      expect(() => triggerRef(source)).not.toThrow()
    })

    test('should not throw when a hook stops the only subscriber of a reactive property', () => {
      const obj = reactive({ a: 0 })
      const other = ref(0)
      let seen = -1
      effect(() => {
        seen = other.value
      })
      const runner = effect(() => obj.a, {
        onTrigger() {
          stop(runner)
        },
      })

      expect(() => obj.a++).not.toThrow()
      other.value = 1
      expect(seen).toBe(1)
    })

    test('should not lose the hooks of a trigger when another one runs inside it', () => {
      const arr = reactive([1, 2, 3])
      const other = ref(0)
      const onTrigger = vi.fn()
      let length = -1
      effect(() => other.value)
      effect(() => (length = arr.length), { onTrigger })

      // the new length is coerced again while the array is being triggered
      expect(() => {
        arr.length = {
          valueOf() {
            other.value++
            return 1
          },
        } as any
      }).not.toThrow()
      expect(length).toBe(1)
      expect(onTrigger).toHaveBeenCalledTimes(1)
      expect(onTrigger.mock.calls[0][0].key).toBe('length')
    })
  })

  it('should not call the scheduler of an effect stopped before the flush', () => {
    const source = ref(0)
    const calls: string[] = []
    effect(() => {
      if (source.value) stop(second)
    })
    const second: ReactiveEffectRunner = effect(
      () => {
        source.value
        calls.push('run')
      },
      {
        scheduler() {
          calls.push('scheduler')
          second()
        },
      },
    )

    source.value++
    expect(calls).toEqual(['run'])
  })

  it('should not call the scheduler of an effect stopped by an onTrigger hook', () => {
    const source = ref(0)
    const calls: string[] = []
    effect(() => source.value, {
      onTrigger() {
        stop(second)
      },
    })
    const second: ReactiveEffectRunner = effect(
      () => {
        source.value
        calls.push('run')
      },
      {
        scheduler() {
          calls.push('scheduler')
          second()
        },
      },
    )

    source.value++
    expect(calls).toEqual(['run'])
  })

  // #16874
  test.each([false, true])(
    'should refresh effects invalidated by another queued effect (reader: %s)',
    withReader => {
      const source = ref(0)
      const copy = ref(0)
      const output = ref(0)
      const sum = vi.fn(() => {
        output.value = source.value + copy.value
      })

      effect(sum)
      effect(() => {
        copy.value = source.value
      })
      if (withReader) {
        effect(() => output.value)
      }

      expect([source.value, copy.value, output.value]).toEqual([0, 0, 0])
      expect(sum).toHaveBeenCalledTimes(1)

      source.value = 1
      expect([source.value, copy.value, output.value]).toEqual([1, 1, 2])
      expect(sum).toHaveBeenCalledTimes(3)

      source.value = 2
      expect([source.value, copy.value, output.value]).toEqual([2, 2, 4])
      expect(sum).toHaveBeenCalledTimes(5)
    },
  )

  test('should preserve queued effects across multiple nested flushes', () => {
    const source = ref(0)
    const inner = ref(0)
    const deepest = ref(0)
    const calls: string[] = []

    effect(() => {
      if (source.value) {
        calls.push('outer start')
        inner.value = source.value
        calls.push('outer end')
      }
    })
    effect(() => {
      if (source.value) calls.push('outer tail')
    })
    effect(() => {
      if (inner.value) {
        calls.push('inner start')
        deepest.value = inner.value
        calls.push('inner end')
      }
    })
    effect(() => {
      if (inner.value) calls.push('inner tail')
    })
    effect(() => {
      if (deepest.value) calls.push('deepest')
    })

    source.value = 1
    expect(calls).toEqual([
      'outer start',
      'inner start',
      'deepest',
      'inner end',
      'inner tail',
      'outer end',
      'outer tail',
    ])
  })

  test('should finish the writing effect before a queued sibling throws', () => {
    const source = ref(0)
    const inner = ref(0)
    const calls: string[] = []
    const outerError = new Error('outer')

    effect(() => {
      if (source.value) {
        calls.push('outer start')
        inner.value = source.value
        calls.push('outer end')
      }
    })
    effect(() => {
      if (source.value) {
        calls.push('outer throw')
        if (source.value === 1) throw outerError
      }
    })
    effect(() => {
      if (inner.value) calls.push(`reader ${inner.value}`)
    })

    expect(() => (source.value = 1)).toThrow(outerError)
    expect(calls).toEqual([
      'outer start',
      'reader 1',
      'outer end',
      'outer throw',
    ])

    calls.length = 0
    source.value = 2
    expect(calls).toEqual([
      'outer start',
      'reader 2',
      'outer end',
      'outer throw',
    ])
  })

  test('should restore nested flush ranges after notifying remaining effects when a subscriber throws', () => {
    const source = ref(0)
    const inner = ref(0)
    const unrelated = ref(0)
    const calls: string[] = []
    const innerError = new Error('inner')
    const outerError = new Error('outer')

    effect(() => {
      if (source.value) {
        calls.push('outer start')
        inner.value = source.value
        calls.push('outer end')
      }
    })
    effect(() => {
      if (source.value) calls.push('outer throw')
      if (source.value === 1) throw outerError
    })
    effect(() => {
      if (source.value) calls.push('outer tail')
    })
    effect(() => {
      if (inner.value) calls.push('inner throw')
      if (inner.value === 1) throw innerError
    })
    effect(() => {
      if (inner.value) calls.push('inner tail')
    })
    effect(() => calls.push(`unrelated ${unrelated.value}`))
    calls.length = 0

    expect(() => (source.value = 1)).toThrow(innerError)
    expect(calls).toEqual([
      'outer start',
      'inner throw',
      'inner tail',
      'outer throw',
      'outer tail',
    ])

    calls.length = 0
    unrelated.value = 1
    expect(calls).toEqual(['unrelated 1'])

    calls.length = 0
    source.value = 2
    expect(calls).toEqual([
      'outer start',
      'inner throw',
      'inner tail',
      'outer end',
      'outer throw',
      'outer tail',
    ])
  })

  test.each(['pause', 'stop'] as const)(
    'should respect %s of queued and nested notifications during a nested flush',
    method => {
      const source = ref(0)
      const inner = ref(0)
      const outerSpy = vi.fn(() => source.value)
      const innerSpy = vi.fn(() => inner.value)
      const outerScheduler = vi.fn(() => outerRunner())
      const innerScheduler = vi.fn(() => innerRunner())

      effect(() => {
        inner.value = source.value
      })
      const outerRunner = effect(outerSpy, { scheduler: outerScheduler })
      effect(() => {
        if (inner.value) {
          outerRunner.effect[method]()
          innerRunner.effect[method]()
        }
      })
      const innerRunner = effect(innerSpy, { scheduler: innerScheduler })

      source.value = 1
      expect(outerScheduler).not.toHaveBeenCalled()
      expect(innerScheduler).not.toHaveBeenCalled()
      expect(outerSpy).toHaveBeenCalledTimes(1)
      expect(innerSpy).toHaveBeenCalledTimes(1)

      if (method === 'pause') {
        outerRunner.effect.resume()
        innerRunner.effect.resume()
        expect(outerScheduler).toHaveBeenCalledTimes(1)
        expect(innerScheduler).toHaveBeenCalledTimes(1)
        expect(outerSpy).toHaveBeenCalledTimes(2)
        expect(innerSpy).toHaveBeenCalledTimes(2)
      } else {
        source.value = 2
        expect(outerScheduler).not.toHaveBeenCalled()
        expect(innerScheduler).not.toHaveBeenCalled()
      }
    },
  )

  test.each(['effect', 'scope'] as const)(
    'should not flush a queued %s early when paused and resumed during a nested flush',
    kind => {
      const src = ref(0)
      const x = ref(0)
      const y = ref(0)
      const out = ref(0)

      effect(() => {
        x.value = src.value
      })
      let handle: { pause: () => void; resume: () => void }
      if (kind === 'effect') {
        const copyY = effect(() => {
          y.value = src.value
        })
        handle = copyY.effect
      } else {
        const scope = effectScope()
        scope.run(() => {
          effect(() => {
            y.value = src.value
          })
        })
        handle = scope
      }
      effect(() => {
        handle.pause()
        try {
          out.value = x.value + y.value
        } finally {
          handle.resume()
        }
      })

      src.value = 1
      expect(out.value).toBe(2)

      src.value = 2
      expect(out.value).toBe(4)
    },
  )

  test('should not double-notify a queued scheduler when paused and resumed inside a batch', () => {
    const src = ref(0)
    const scheduler = vi.fn(() => runner())
    const runner = effect(() => src.value, { scheduler })

    startBatch()
    try {
      src.value = 1
      runner.effect.pause()
      runner.effect.resume()
      expect(scheduler).not.toHaveBeenCalled()
    } finally {
      endBatch()
    }

    expect(scheduler).toHaveBeenCalledTimes(1)
  })

  test('should still notify an effect that missed a trigger while paused when resumed inside another flush', () => {
    const a = ref(0)
    const b = ref(0)
    const calls: string[] = []

    const runner = effect(() => {
      calls.push(`a ${a.value}`)
    })
    runner.effect.pause()
    a.value = 1

    effect(() => {
      if (b.value) {
        calls.push('b start')
        runner.effect.resume()
        calls.push('b end')
      }
    })

    calls.length = 0
    b.value = 1
    expect(calls).toEqual(['b start', 'a 1', 'b end'])
  })

  test('should notify an effect that caught an error through a computed chain on recovery', () => {
    const fail = ref(false)
    const fixed = ref(false)
    const source = computed(() => {
      if (fail.value && !fixed.value) throw new Error('boom')
      return 0
    })
    const middle = computed(() => source.value)
    const shared = computed(() => middle.value)
    const seen: (number | string)[] = []
    effect(() => {
      fail.value
      try {
        seen.push(shared.value)
      } catch {
        seen.push('error')
      }
    })
    const other = vi.fn(() => shared.value)
    effect(other)

    fail.value = true
    expect(other).toHaveBeenCalledTimes(1)
    fixed.value = true
    expect(seen).toEqual([0, 'error', 0])
  })

  test('should report a new error even when a computed retries the failed read', () => {
    const fail = ref(false)
    const source = computed(() => {
      if (fail.value) throw new Error('boom')
      return 1
    })
    const retry = computed(() => {
      try {
        return source.value
      } catch {
        return source.value
      }
    })
    effect(() => retry.value)

    expect(() => (fail.value = true)).toThrow('boom')
  })

  test('should only skip a cached error that a nested computed rethrows unchanged', () => {
    const step = ref(0)
    const source = computed(() => {
      if (step.value) throw new Error('cached')
      return 1
    })
    const middle = computed(() => source.value)
    const outer = computed(() => {
      const replace = step.value === 2
      try {
        return middle.value
      } catch (error) {
        if (replace) throw new Error('new')
        throw error
      }
    })
    watch(step, value => {
      if (value) expect(() => source.value).toThrow('cached')
    })
    const read = vi.fn(() => outer.value)
    effect(read)

    step.value = 1
    expect(read).toHaveBeenCalledTimes(1)
    expect(() => (step.value = 2)).toThrow('new')
    step.value = 0
    expect(read).toHaveBeenCalledTimes(2)
  })

  test('should expose a failed dependency when an effect first reads a computed', () => {
    const text = ref('{')
    const parsed = computed(() => JSON.parse(text.value))
    const n = computed(() => parsed.value.n)
    expect(() => parsed.value).toThrow(SyntaxError)

    const seen: unknown[] = []
    effect(() => {
      try {
        seen.push(n.value)
      } catch (error) {
        seen.push(error)
      }
    })
    text.value = '{"n":2}'
    expect(seen).toEqual([expect.any(SyntaxError), 2])
  })

  test('should retain a successful undefined result after an earlier reader caught the error', () => {
    const text = ref('{}')
    const parsed = computed(() => JSON.parse(text.value))
    const n = computed(() => parsed.value.n)
    watch(text, () => {
      try {
        void parsed.value
      } catch {}
    })
    const seen: unknown[] = []
    effect(() => seen.push(text.value && n.value))

    text.value = '{'
    text.value = '{"n":2}'
    expect(seen).toEqual([undefined, undefined, 2])
  })

  test('should throw when a computed loses its last subscriber during a direct read', () => {
    const fail = ref(false)
    let runner: ReactiveEffectRunner
    const source = computed(() => {
      if (fail.value) {
        stop(runner)
        throw new Error('boom')
      }
      return 1
    })
    const reader = computed(() => source.value + 10)
    runner = effect(() => source.value, { scheduler() {} })

    fail.value = true
    expect(() => reader.value).toThrow('boom')
    fail.value = false
    expect(reader.value).toBe(11)
  })

  test('should throw when a nested computed invalidates its reader before it fails', () => {
    const count = ref(0)
    const nested = computed(() => {
      if (count.value === 1) count.value++
      return count.value
    })
    const source = computed(() => {
      const value = count.value
      nested.value
      if (value === 1) throw new Error('boom')
      return value
    })
    const reader = computed(() => source.value + 10)
    effect(() => source.value, { scheduler() {} })

    count.value = 1
    expect(() => reader.value).toThrow('boom')
    expect(reader.value).toBe(12)
  })

  test.each(['cached', 'nested', 'new'])(
    'should report a fresh error after catching another %s error',
    kind => {
      const fail = ref(false)
      const cached = computed(() => {
        throw new Error('ignored')
      })
      const fresh = computed(() => {
        if (fail.value) throw new Error('fresh')
        return 1
      })
      let ignored = cached
      const reader = computed(() => {
        try {
          ignored.value
        } catch {}
        return fresh.value
      })
      effect(() => reader.value)

      if (kind === 'nested') ignored = computed(() => cached.value)
      if (kind === 'new') {
        ignored = computed(() => {
          throw new Error('other')
        })
      }
      expect(() => (fail.value = true)).toThrow('fresh')
    },
  )

  test('should skip a cached error after the getter caught a fresh error', () => {
    const fail = ref(false)
    const cached = computed(() => {
      throw new Error('cached')
    })
    expect(() => cached.value).toThrow('cached')
    const fresh = computed(() => {
      if (fail.value) throw new Error('fresh')
      return 1
    })
    const reader = computed(() => {
      try {
        return fresh.value
      } catch {
        return cached.value
      }
    })
    const read = vi.fn(() => reader.value)
    effect(read)

    fail.value = true
    expect(read).toHaveBeenCalledTimes(1)
    fail.value = false
    expect(read).toHaveBeenCalledTimes(2)
  })

  test('should notify a queued scheduler once after a manual run and another write', () => {
    const source = ref(0)
    const calls: number[] = []
    effect(() => {
      if (source.value === 1) {
        runner()
        source.value = 2
      }
    })
    const runner = effect(() => source.value, {
      scheduler: () => calls.push(runner()),
    })

    source.value = 1
    expect(calls).toEqual([2])
    source.value = 3
    expect(calls).toEqual([2, 3])
  })

  test('should coalesce writes to a dependency tracked by a manual run of a queued effect', () => {
    const enabled = ref(false)
    const source = ref(0)
    const seen: number[] = []
    effect(() => {
      if (enabled.value) {
        runner()
        source.value = 1
        source.value = 2
      }
    })
    const runner = effect(() => {
      if (enabled.value) seen.push(source.value)
    })

    enabled.value = true
    expect(seen).toEqual([0, 2])
  })
})
