import { getHeapSpaceStatistics } from 'node:v8'
import {
  type ComputedRef,
  computed,
  effect,
  effectScope,
  onScopeDispose,
  reactive,
  shallowRef as ref,
  toRaw,
  watch,
} from '../src/index'
import { getDepFromReactive } from '../src/dep'

describe.skipIf(!global.gc)('reactivity/gc', () => {
  const gc = () => {
    return new Promise<void>(resolve => {
      setTimeout(() => {
        global.gc!()
        resolve()
      })
    })
  }

  // #9233
  it('should release computed cache', async () => {
    const src = ref<{} | undefined>({})
    // @ts-expect-error ES2021 API
    const srcRef = new WeakRef(src.value!)

    let c: ComputedRef | undefined = computed(() => src.value)

    c.value // cache src value
    src.value = undefined // release value
    c = undefined // release computed

    await gc()
    expect(srcRef.deref()).toBeUndefined()
  })

  it.todo('should release reactive property dep', async () => {
    const src = reactive({ foo: 1 })

    let c: ComputedRef | undefined = computed(() => src.foo)

    c.value
    expect(getDepFromReactive(toRaw(src), 'foo')).not.toBeUndefined()

    c = undefined
    await gc()
    await gc()
    expect(getDepFromReactive(toRaw(src), 'foo')).toBeUndefined()
  })

  it('should not release effect for ref', async () => {
    const spy = vi.fn()
    const src = ref(0)

    effect(() => {
      spy()
      src.value
    })

    expect(spy).toHaveBeenCalledTimes(1)

    await gc()
    src.value++
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('should not release effect for reactive', async () => {
    const spy = vi.fn()
    const src = reactive({ foo: 1 })

    effect(() => {
      spy()
      src.foo
    })

    expect(spy).toHaveBeenCalledTimes(1)

    await gc()
    src.foo++
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('should release computed that untrack by effect', async () => {
    const src = ref(0)
    // @ts-expect-error ES2021 API
    const c = new WeakRef(computed(() => src.value))
    const scope = effectScope()

    scope.run(() => {
      effect(() => c.deref().value)
    })

    expect(c.deref()).toBeDefined()
    scope.stop()
    await gc()
    expect(c.deref()).toBeUndefined()
  })

  it('should release computed that untrack by effectScope', async () => {
    const src = ref(0)
    // @ts-expect-error ES2021 API
    const c = new WeakRef(computed(() => src.value))
    const scope = effectScope()

    scope.run(() => {
      c.deref().value
    })

    expect(c.deref()).toBeDefined()
    scope.stop()
    await gc()
    expect(c.deref()).toBeUndefined()
  })

  it('should release computed read outside of the effectScope it was created in', async () => {
    const src = reactive({ foo: 1 })
    const scope = effectScope()
    // @ts-expect-error ES2021 API
    const c = new WeakRef(scope.run(() => computed(() => src.foo))!)

    c.deref().value

    expect(c.deref()).toBeDefined()
    scope.stop()
    await gc()
    expect(c.deref()).toBeUndefined()
  })

  it('should not keep the cleanups of a stopped effectScope alive through its computed', async () => {
    const src = reactive({ foo: 1 })
    // e.g. a composable that cleans up when its component unmounts
    const useDisposable = () => {
      const state = { disposed: false }
      onScopeDispose(() => (state.disposed = true))
      // @ts-expect-error ES2021 API
      return new WeakRef(state)
    }
    // e.g. a component that hands a computed to a long-lived owner
    const mount = () => {
      const scope = effectScope()
      const result = scope.run(() => ({
        state: useDisposable(),
        c: computed(() => src.foo),
      }))!
      scope.stop()
      return result
    }

    const { state, c } = mount()
    await gc()
    expect(c.value).toBe(1)
    expect(state.deref()).toBeUndefined()
  })

  it('should release onStop after a successful stop while the runner is alive', async () => {
    const read = () => 1
    const create = () => {
      const payload = { stopped: false }
      const runner = effect(read, { onStop: () => (payload.stopped = true) })
      runner.effect.stop()
      expect(payload.stopped).toBe(true)
      // @ts-expect-error ES2021 API
      return { runner, weak: new WeakRef(payload) }
    }

    const { runner, weak } = create()
    await gc()
    expect(weak.deref()).toBeUndefined()
    expect(runner()).toBe(1)
  })

  // bytes that reach old space per step with only scavenges running: a major
  // GC would also free what a removed link keeps alive
  async function promotedPerStep(step: (i: number) => void) {
    const oldSpace = () =>
      getHeapSpaceStatistics().find(s => s.space_name === 'old_space')!
        .space_used_size
    const steps = 20_000
    await gc()
    const before = oldSpace()
    for (let i = 0; i < steps; i++) {
      step(i)
      if ((i & 127) === 127) global.gc!({ type: 'minor' })
    }
    global.gc!({ type: 'minor' })
    return (oldSpace() - before) / steps
  }

  // #16176
  it('should not promote stopped effects through a removed subscriber link', async () => {
    const src = ref(0)
    const live = Array.from({ length: 32 }, () => effect(() => src.value))

    const promoted = await promotedPerStep(i => {
      const payload = { a: i, b: [i, i, i, i] }
      live.push(effect(() => src.value + payload.a))
      live.shift()!.effect.stop()
    })
    expect(promoted).toBeLessThan(40)
  })

  it('should not promote stopped effects through a removed scope link', async () => {
    const scope = effectScope()
    const create = (payload: { a: number; b?: number[] }) =>
      scope.run(() => effect(() => payload.a))!
    const live = Array.from({ length: 32 }, () => create({ a: 0 }))

    const promoted = await promotedPerStep(i => {
      live.push(create({ a: i, b: [i, i, i, i] }))
      live.shift()!.effect.stop()
    })
    expect(promoted).toBeLessThan(40)
  })

  it.each(['before', 'during'])(
    'should release a watch getter result when its scope stops %s the initial read',
    async when => {
      const scope = effectScope()
      let result!: { deref(): unknown }
      const handle = scope.run(() => {
        if (when === 'before') scope.stop()
        return watch(
          () => {
            if (when === 'during') scope.stop()
            const value = {}
            // @ts-expect-error ES2021 API
            result = new WeakRef(value)
            return value
          },
          () => {},
        )
      })!

      await gc()
      expect(result.deref()).toBeUndefined()
      handle.stop()
    },
  )

  it('should release watchEffect return values while the watcher is active', async () => {
    const src = ref(0)
    const results: { deref(): unknown }[] = []
    const handle = watch(() => {
      const value = { n: src.value }
      // @ts-expect-error ES2021 API
      results.push(new WeakRef(value))
      return value
    })

    await gc()
    expect(results[0].deref()).toBeUndefined()
    src.value++
    await gc()
    expect(results[1].deref()).toBeUndefined()
    handle.stop()
  })

  // #16930
  it('should release unwatched computed created outside any scope', async () => {
    const src = reactive({ foo: 'hello' })
    const make = () => {
      const payload = { id: 1 }
      const c1 = computed(() => src.foo + payload.id)
      const c2 = computed(() => c1.value + '!')
      expect(c2.value).toBe('hello1!')
      // @ts-expect-error ES2021 API
      return new WeakRef(payload)
    }

    const payloadRef = make()
    await gc()
    expect(payloadRef.deref()).toBeUndefined()
  })

  // #16873
  it('should release a computed while its creation and reading scopes are active', async () => {
    const owner = effectScope(true)
    const reader = effectScope(true)
    const src = reactive({ foo: 1 })
    const make = () => {
      const c = owner.run(() => computed(() => src.foo))!
      expect(reader.run(() => c.value)).toBe(1)
      // @ts-expect-error ES2021 API
      return new WeakRef(c)
    }

    const weak = make()
    await gc()
    expect(weak.deref()).toBeUndefined()
    expect(src.foo).toBe(1)
    owner.stop()
    reader.stop()
  })

  // #16857
  it('should release unwatched computed created in an unstopped detached scope', async () => {
    const shared = [{ price: 10 }]
    const make = () => {
      const store = effectScope(true).run(() => {
        const state = reactive({ shared, count: 2 })
        return { total: computed(() => state.shared[0].price * state.count) }
      })!
      expect(store.total.value).toBe(20)
      // @ts-expect-error ES2021 API
      return new WeakRef(store.total)
    }

    const totalRef = make()
    await gc()
    expect(totalRef.deref()).toBeUndefined()
  })

  it('should release a computed and the missing Map key it read after its last subscriber stops', async () => {
    const map = reactive(new Map<object, number>())
    const make = () => {
      const key = {}
      const c = computed(() => map.get(key))
      const runner = effect(() => c.value)
      runner.effect.stop()
      // @ts-expect-error ES2021 API
      return [new WeakRef(c), new WeakRef(key)]
    }

    const [value, key] = make()
    await gc()
    expect(value.deref()).toBeUndefined()
    expect(key.deref()).toBeUndefined()
    expect(map.size).toBe(0)
  })
})
