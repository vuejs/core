import { nextTick, watch, watchEffect } from '@vue/runtime-core'
import {
  type ComputedRef,
  type ComputedRefImpl,
  EffectScope,
  ReactiveEffect,
  type ReactiveEffectRunner,
  watch as baseWatch,
  computed,
  effect,
  effectScope,
  getCurrentScope,
  onEffectCleanup,
  onScopeDispose,
  reactive,
  ref,
  setCurrentScope,
  stop,
  toRaw,
} from '../src'
import { getDepFromReactive } from '../src/dep'

describe('reactivity/effect/scope', () => {
  it('should run', () => {
    const fnSpy = vi.fn(() => {})
    effectScope().run(fnSpy)
    expect(fnSpy).toHaveBeenCalledTimes(1)
  })

  it('should accept zero argument', () => {
    const scope = effectScope()
    expect(getEffectsCount(scope)).toBe(0)
  })

  it('should return run value', () => {
    expect(effectScope().run(() => 1)).toBe(1)
  })

  it('should work w/ active property', () => {
    const scope = effectScope()
    const src = computed(() => 1)
    scope.run(() => src.value)
    expect(scope.active).toBe(true)
    scope.stop()
    expect(scope.active).toBe(false)
  })

  it('should collect the effects', () => {
    const scope = effectScope()
    scope.run(() => {
      let dummy
      const counter = reactive({ num: 0 })
      effect(() => (dummy = counter.num))

      expect(dummy).toBe(0)
      counter.num = 7
      expect(dummy).toBe(7)
    })

    expect(getEffectsCount(scope)).toBe(1)
  })

  it('stop', () => {
    let dummy, doubled
    const counter = reactive({ num: 0 })

    const scope = effectScope()
    scope.run(() => {
      effect(() => (dummy = counter.num))
      effect(() => (doubled = counter.num * 2))
    })

    expect(getEffectsCount(scope)).toBe(2)

    expect(dummy).toBe(0)
    counter.num = 7
    expect(dummy).toBe(7)
    expect(doubled).toBe(14)

    scope.stop()

    counter.num = 6
    expect(dummy).toBe(7)
    expect(doubled).toBe(14)
  })

  it('should collect nested scope', () => {
    let dummy, doubled
    const counter = reactive({ num: 0 })

    const scope = effectScope()
    scope.run(() => {
      effect(() => (dummy = counter.num))
      // nested scope
      effectScope().run(() => {
        effect(() => (doubled = counter.num * 2))
      })
    })

    expect(getEffectsCount(scope)).toBe(1)
    expect(scope.deps?.nextDep?.dep).toBeInstanceOf(EffectScope)

    expect(dummy).toBe(0)
    counter.num = 7
    expect(dummy).toBe(7)
    expect(doubled).toBe(14)

    // stop the nested scope as well
    scope.stop()

    counter.num = 6
    expect(dummy).toBe(7)
    expect(doubled).toBe(14)
  })

  it('nested scope can be escaped', () => {
    let dummy, doubled
    const counter = reactive({ num: 0 })

    const scope = effectScope()
    scope.run(() => {
      effect(() => (dummy = counter.num))
      // nested scope
      effectScope(true).run(() => {
        effect(() => (doubled = counter.num * 2))
      })
    })

    expect(getEffectsCount(scope)).toBe(1)

    expect(dummy).toBe(0)
    counter.num = 7
    expect(dummy).toBe(7)
    expect(doubled).toBe(14)

    scope.stop()

    counter.num = 6
    expect(dummy).toBe(7)

    // nested scope should not be stopped
    expect(doubled).toBe(12)
  })

  it('able to run the scope', () => {
    let dummy, doubled
    const counter = reactive({ num: 0 })

    const scope = effectScope()
    scope.run(() => {
      effect(() => (dummy = counter.num))
    })

    expect(getEffectsCount(scope)).toBe(1)

    scope.run(() => {
      effect(() => (doubled = counter.num * 2))
    })

    expect(getEffectsCount(scope)).toBe(2)

    counter.num = 7
    expect(dummy).toBe(7)
    expect(doubled).toBe(14)

    scope.stop()
  })

  it('can not run an inactive scope', () => {
    let dummy, doubled
    const counter = reactive({ num: 0 })

    const scope = effectScope()
    scope.run(() => {
      effect(() => (dummy = counter.num))
    })

    expect(getEffectsCount(scope)).toBe(1)

    scope.stop()

    expect(getEffectsCount(scope)).toBe(0)

    const result = scope.run(() => {
      effect(() => (doubled = counter.num * 2))
      return 'ran'
    })

    expect(result).toBeUndefined()
    expect('[Vue warn] cannot run an inactive effect scope.').toHaveBeenWarned()

    expect(getEffectsCount(scope)).toBe(0)

    counter.num = 7
    expect(dummy).toBe(0)
    expect(doubled).toBe(undefined)
  })

  it('should fire onScopeDispose hook', () => {
    let dummy = 0

    const scope = effectScope()
    scope.run(() => {
      onScopeDispose(() => (dummy += 1))
      onScopeDispose(() => (dummy += 2))
    })

    scope.run(() => {
      onScopeDispose(() => (dummy += 4))
    })

    expect(dummy).toBe(0)

    scope.stop()
    expect(dummy).toBe(7)
  })

  it('should run onScopeDispose callback immediately when scope is stopped', () => {
    const before = vi.fn()
    const after = vi.fn()
    const scope = effectScope()
    scope.run(() => {
      onScopeDispose(before)
      scope.stop()
      onScopeDispose(after)
    })

    expect(before.mock.contexts).toStrictEqual([undefined])
    expect(after.mock.contexts).toStrictEqual([undefined])
  })

  it('should warn onScopeDispose() is called when there is no active effect scope', () => {
    const spy = vi.fn()
    const scope = effectScope()
    scope.run(() => {
      onScopeDispose(spy)
    })

    expect(spy).toHaveBeenCalledTimes(0)

    onScopeDispose(spy)

    expect(
      '[Vue warn] onScopeDispose() is called when there is no active effect scope to be associated with.',
    ).toHaveBeenWarned()

    scope.stop()
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('should dereference child scope from parent scope after stopping child scope (no memleaks)', () => {
    const parent = effectScope()
    const child = parent.run(() => effectScope())!
    expect(parent.deps?.dep).toBe(child)
    child.stop()
    expect(parent.deps).toBeUndefined()
  })

  it('test with higher level APIs', async () => {
    const r = ref(1)

    const computedSpy = vi.fn()
    const watchSpy = vi.fn()
    const watchEffectSpy = vi.fn()

    let c: ComputedRef
    const scope = effectScope()
    scope.run(() => {
      c = computed(() => {
        computedSpy()
        return r.value + 1
      })

      watch(r, watchSpy)
      watchEffect(() => {
        watchEffectSpy()
        r.value
        c.value
      })
    })

    expect(computedSpy).toHaveBeenCalledTimes(1)
    expect(watchSpy).toHaveBeenCalledTimes(0)
    expect(watchEffectSpy).toHaveBeenCalledTimes(1)

    r.value++
    await nextTick()
    expect(computedSpy).toHaveBeenCalledTimes(2)
    expect(watchSpy).toHaveBeenCalledTimes(1)
    expect(watchEffectSpy).toHaveBeenCalledTimes(2)

    scope.stop()

    r.value++
    await nextTick()
    // should not trigger anymore
    expect(computedSpy).toHaveBeenCalledTimes(2)
    expect(watchSpy).toHaveBeenCalledTimes(1)
    expect(watchEffectSpy).toHaveBeenCalledTimes(2)
  })

  it('getCurrentScope() stays valid when running a detached nested EffectScope', () => {
    const parentScope = effectScope()

    parentScope.run(() => {
      const currentScope = getCurrentScope()
      expect(currentScope).toBeDefined()
      const detachedScope = effectScope(true)
      detachedScope.run(() => {})

      expect(getCurrentScope()).toBe(currentScope)
    })
  })

  it('calling .off() of a detached scope inside an active scope should not break currentScope', () => {
    const parentScope = effectScope()

    parentScope.run(() => {
      const childScope = effectScope(true)
      setCurrentScope(setCurrentScope(childScope))
      expect(getCurrentScope()).toBe(parentScope)
    })
  })

  it('should pause/resume EffectScope', async () => {
    const counter = reactive({ num: 0 })
    const fnSpy = vi.fn(() => counter.num)
    const scope = new EffectScope()
    scope.run(() => {
      effect(fnSpy)
    })

    expect(fnSpy).toHaveBeenCalledTimes(1)

    counter.num++
    await nextTick()
    expect(fnSpy).toHaveBeenCalledTimes(2)

    scope.pause()
    counter.num++
    await nextTick()
    expect(fnSpy).toHaveBeenCalledTimes(2)

    counter.num++
    await nextTick()
    expect(fnSpy).toHaveBeenCalledTimes(2)

    scope.resume()
    expect(fnSpy).toHaveBeenCalledTimes(3)
  })

  test('removing a watcher while stopping its effectScope', async () => {
    const count = ref(0)
    const scope = effectScope()
    let watcherCalls = 0
    let cleanupCalls = 0

    scope.run(() => {
      const stop1 = watch(count, () => {
        watcherCalls++
      })
      watch(count, (val, old, onCleanup) => {
        watcherCalls++
        onCleanup(() => {
          cleanupCalls++
          stop1()
        })
      })
      watch(count, () => {
        watcherCalls++
      })
    })

    expect(watcherCalls).toBe(0)
    expect(cleanupCalls).toBe(0)

    count.value++
    await nextTick()
    expect(watcherCalls).toBe(3)
    expect(cleanupCalls).toBe(0)

    scope.stop()
    count.value++
    await nextTick()
    expect(watcherCalls).toBe(3)
    expect(cleanupCalls).toBe(1)

    expect(getEffectsCount(scope)).toBe(0)
    expect(scope.cleanupsLength).toBe(0)
  })

  it('should still trigger updates after stopping scope stored in reactive object', () => {
    const rs = ref({
      stage: 0,
      scope: null as any,
    })

    let renderCount = 0
    effect(() => {
      renderCount++
      return rs.value.stage
    })

    const handleBegin = () => {
      const status = rs.value
      status.stage = 1
      status.scope = effectScope()
      status.scope.run(() => {
        watch([() => status.stage], () => {})
      })
    }

    const handleExit = () => {
      const status = rs.value
      status.stage = 0
      const watchScope = status.scope
      status.scope = null
      if (watchScope) {
        watchScope.stop()
      }
    }

    expect(rs.value.stage).toBe(0)
    expect(renderCount).toBe(1)

    // 1. Click begin
    handleBegin()
    expect(rs.value.stage).toBe(1)
    expect(renderCount).toBe(2)

    // 2. Click add
    rs.value.stage++
    expect(rs.value.stage).toBe(2)
    expect(renderCount).toBe(3)

    // 3. Click end
    handleExit()
    expect(rs.value.stage).toBe(0)
    expect(renderCount).toBe(4)

    handleBegin()
    expect(rs.value.stage).toBe(1)
    expect(renderCount).toBe(5)
  })

  it('should still trigger updates after stopping scope stored in reactive object', () => {
    const rs = ref({
      stage: 0,
      scope: null as any,
    })

    let renderCount = 0
    effect(() => {
      renderCount++
      return rs.value.stage
    })

    const handleBegin = () => {
      const status = rs.value
      status.stage = 1
      status.scope = effectScope()
      status.scope.run(() => {
        watch([() => status.stage], () => {})
      })
    }

    const handleExit = () => {
      const status = rs.value
      status.stage = 0
      const watchScope = status.scope
      status.scope = null
      if (watchScope) {
        watchScope.stop()
      }
    }

    expect(rs.value.stage).toBe(0)
    expect(renderCount).toBe(1)

    // 1. Click begin
    handleBegin()
    expect(rs.value.stage).toBe(1)
    expect(renderCount).toBe(2)

    // 2. Click add
    rs.value.stage++
    expect(rs.value.stage).toBe(2)
    expect(renderCount).toBe(3)

    // 3. Click end
    handleExit()
    expect(rs.value.stage).toBe(0)
    expect(renderCount).toBe(4)

    handleBegin()
    expect(rs.value.stage).toBe(1)
    expect(renderCount).toBe(5)
  })

  it('should stop child scopes when cleanup stops a sibling scope', () => {
    const parent = effectScope()
    let sibling!: EffectScope
    let last!: EffectScope

    parent.run(() => {
      effectScope().run(() => {
        onScopeDispose(() => sibling.stop())
      })
      sibling = effectScope()
      last = effectScope()
    })

    expect(() => parent.stop()).not.toThrow()
    expect(sibling.active).toBe(false)
    expect(last.active).toBe(false)
  })

  it('should resume effects when a watcher stops a sibling watcher', () => {
    const count = ref(0)
    const scope = effectScope()
    let stopSecond = () => {}
    const firstSpy = vi.fn(() => stopSecond())
    const secondSpy = vi.fn()
    const lastSpy = vi.fn()

    scope.run(() => {
      watch(count, firstSpy, { flush: 'sync' })
      stopSecond = watch(count, secondSpy, { flush: 'sync' })
      watch(count, lastSpy, { flush: 'sync' })
    })

    scope.pause()
    count.value++

    expect(() => scope.resume()).not.toThrow()
    expect(firstSpy).toHaveBeenCalledTimes(1)
    expect(secondSpy).not.toHaveBeenCalled()
    expect(lastSpy).toHaveBeenCalledTimes(1)
    expect(getEffectsCount(scope)).toBe(2)
  })

  it('should resume every effect when one stops itself as it resumes', () => {
    const scope = effectScope()
    const src = ref(0)
    const seen: string[] = []

    scope.run(() => {
      const first = effect(() => {
        seen.push(`first ${src.value}`)
        if (src.value > 0) first.effect.stop()
      })
      effect(() => seen.push(`second ${src.value}`))
    })

    scope.pause()
    src.value = 1
    scope.resume()
    expect(seen).toEqual(['first 0', 'second 0', 'first 1', 'second 1'])
  })

  it('should stop every effect of a scope when a cleanup stops its parent', () => {
    const root = effectScope()
    const parent = root.run(() => effectScope())!
    const child = parent.run(() => effectScope())!
    let last!: ReactiveEffectRunner
    let nested!: ReactiveEffectRunner

    child.run(() => {
      effect(() => onEffectCleanup(() => parent.stop()))
      last = effect(() => {})
      effectScope().run(() => {
        nested = effect(() => {})
      })
    })

    child.stop()
    expect(parent.active).toBe(false)
    expect(last.effect.active).toBe(false)
    expect(nested.effect.active).toBe(false)
  })

  it('should not keep a computed read in a stopped scope subscribed', () => {
    const src = reactive({ foo: 1 })
    const scope = effectScope()
    const c = scope.run(() => computed(() => src.foo))!

    expect(scope.run(() => c.value)).toBe(1)
    expect(getDepFromReactive(toRaw(src), 'foo')?.subs).toBeUndefined()

    scope.stop()
    src.foo = 2
    expect(runWithScope(scope, () => c.value)).toBe(2)
    expect(getDepFromReactive(toRaw(src), 'foo')?.subs).toBeUndefined()
    expect((c as unknown as ComputedRefImpl).subs).toBeUndefined()
    expect(scope.deps).toBeUndefined()

    src.foo = 3
    expect(runWithScope(scope, () => c.value)).toBe(3)
    expect(getDepFromReactive(toRaw(src), 'foo')?.subs).toBeUndefined()
    expect((c as unknown as ComputedRefImpl).subs).toBeUndefined()
    expect(scope.deps).toBeUndefined()
  })

  it('should keep a computed read in a stopped scope subscribed while an effect uses it', () => {
    const src = reactive({ foo: 1 })
    const scope = effectScope()
    const c = scope.run(() => computed(() => src.foo))!
    let dummy
    const runner = effect(() => (dummy = c.value))

    scope.stop()
    expect(runWithScope(scope, () => c.value)).toBe(1)
    expect(scope.deps).toBeUndefined()
    src.foo = 2
    expect(dummy).toBe(2)

    stop(runner)
    expect(getDepFromReactive(toRaw(src), 'foo')).toBeUndefined()
    expect((c as unknown as ComputedRefImpl).subs).toBeUndefined()
  })

  it('should preserve the cache of a computed without dependencies read in a stopped scope', () => {
    const scope = effectScope()
    const getter = vi.fn(() => ({}))
    const c = computed(getter)
    const value = scope.run(() => c.value)

    scope.stop()
    expect(runWithScope(scope, () => c.value)).toBe(value)
    expect(runWithScope(scope, () => c.value)).toBe(value)
    expect(getter).toHaveBeenCalledTimes(1)
  })

  it('should release a computed read outside of the scope it was created in', () => {
    const src = reactive({ foo: 1 })
    const scope = effectScope()
    const c = scope.run(() => computed(() => src.foo))!

    // e.g. in an event handler
    expect(c.value).toBe(1)
    src.foo = 2
    expect(c.value).toBe(2)
    expect(getDepFromReactive(toRaw(src), 'foo')?.subs).toBeUndefined()

    scope.stop()
    expect(getDepFromReactive(toRaw(src), 'foo')?.subs).toBeUndefined()

    // e.g. in a timer that fires after the scope stopped
    src.foo = 3
    expect(c.value).toBe(3)
    expect(getDepFromReactive(toRaw(src), 'foo')?.subs).toBeUndefined()
    expect((c as unknown as ComputedRefImpl).subs).toBeUndefined()
  })

  it('should release a computed that throws when read outside of the scope it was created in', () => {
    const src = reactive({ foo: 1 })
    const scope = effectScope()
    const c = scope.run(() =>
      computed(() => {
        if (src.foo) throw new Error('foo')
        return src.foo
      }),
    )!

    expect(() => c.value).toThrow('foo')
    expect(getDepFromReactive(toRaw(src), 'foo')?.subs).toBeUndefined()

    scope.stop()
    src.foo = 2
    expect(() => c.value).toThrow('foo')
    expect(getDepFromReactive(toRaw(src), 'foo')?.subs).toBeUndefined()
    expect((c as unknown as ComputedRefImpl).subs).toBeUndefined()
  })

  it('should not keep a computed that throws when read in a stopped scope subscribed', () => {
    const src = reactive({ foo: 1 })
    const scope = effectScope()
    const c = scope.run(() =>
      computed(() => {
        if (src.foo) throw new Error('foo')
        return src.foo
      }),
    )!

    scope.stop()
    expect(() => runWithScope(scope, () => c.value)).toThrow('foo')
    expect(getDepFromReactive(toRaw(src), 'foo')?.subs).toBeUndefined()
    expect((c as unknown as ComputedRefImpl).subs).toBeUndefined()
    expect(scope.deps).toBeUndefined()
  })

  it('should not link unwatched computeds read in a scope', () => {
    const src = reactive({ foo: 1 })
    const scope = effectScope()
    const [a, b] = scope.run(() => [
      computed(() => src.foo),
      computed(() => src.foo + 1),
    ])!

    for (let i = 0; i < 10; i++) {
      expect(scope.run(() => a.value)).toBe(i + 1)
      expect(scope.run(() => b.value)).toBe(i + 2)
      src.foo++
    }
    expect(scope.deps).toBeUndefined()

    scope.stop()
    expect(getDepFromReactive(toRaw(src), 'foo')?.subs).toBeUndefined()
  })

  it('should release a computed once the effect that read it stops, even if also read in a scope', () => {
    const src = reactive({ foo: 1 })
    const scope = effectScope()
    const c = computed(() => src.foo)
    const runner = effect(() => c.value)

    expect(scope.run(() => c.value)).toBe(1)
    stop(runner)
    expect(getDepFromReactive(toRaw(src), 'foo')).toBeUndefined()

    src.foo = 2
    expect(scope.run(() => c.value)).toBe(2)
    expect(getDepFromReactive(toRaw(src), 'foo')?.subs).toBeUndefined()
    scope.stop()
  })

  it('should keep reading a computed in another scope after the first scope stops', () => {
    const src = reactive({ foo: 1 })
    const c = computed(() => src.foo)
    const scope1 = effectScope()
    const scope2 = effectScope()

    expect(scope1.run(() => c.value)).toBe(1)
    expect(scope2.run(() => c.value)).toBe(1)
    scope1.stop()

    src.foo = 2
    expect(scope2.run(() => c.value)).toBe(2)
    expect(getDepFromReactive(toRaw(src), 'foo')?.subs).toBeUndefined()

    scope2.stop()
    expect(getDepFromReactive(toRaw(src), 'foo')?.subs).toBeUndefined()
  })

  it.each(['value', '_dirty'] as const)(
    'should keep reading a computed in another scope after a getter stopped its scope while checking %s',
    key => {
      const src = reactive({ foo: 1 })
      const scope1 = effectScope()
      const scope2 = effectScope()
      const inner = computed(() => {
        if (src.foo > 1) scope1.stop()
        return src.foo > 0
      })
      const c = computed(() => inner.value)
      // e.g. a render effect: it keeps the computed but does not re-run in sync
      const runner = effect(() => c.value, { scheduler() {} })
      scope1.run(() => c.value)

      src.foo = 2
      scope2.run(() => (c as unknown as ComputedRefImpl)[key])
      stop(runner)

      expect(scope2.run(() => c.value)).toBe(true)
      expect(getDepFromReactive(toRaw(src), 'foo')?.subs).toBeUndefined()

      scope2.stop()
      expect(getDepFromReactive(toRaw(src), 'foo')?.subs).toBeUndefined()
    },
  )

  it('should not be made reactive', () => {
    const scope = effectScope()
    expect(reactive({ scope }).scope).toBe(scope)
    expect(ref(scope).value).toBe(scope)
  })

  it('should stop from reactive state after a computed was read in it', () => {
    const src = reactive({ n: 1 })
    const tabs = ref<any[]>([])
    const scope = effectScope()
    let runs = 0
    let disposed = 0
    tabs.value.push({ scope })
    scope.run(() => {
      void computed(() => src.n * 2).value
      effect(() => {
        void src.n
        runs++
      })
      onScopeDispose(() => disposed++)
    })

    tabs.value[0].scope.stop()
    src.n++

    expect(runs).toBe(1)
    expect(disposed).toBe(1)
    expect(getDepFromReactive(toRaw(src), 'n')?.subs).toBeUndefined()
  })

  it('should release an object computed read in it when stopped from reactive state', () => {
    const src = reactive({ n: 1 })
    const row = { a: 1 }
    const scope = effectScope()
    scope.run(() => {
      void computed(() => {
        void src.n
        return row
      }).value
    })

    reactive({ scope }).scope.stop()

    expect(getDepFromReactive(toRaw(src), 'n')?.subs).toBeUndefined()
    expect(row).toEqual({ a: 1 })
  })

  it('should pause and resume from reactive state after a computed was read in it', () => {
    const src = reactive({ n: 1 })
    const scope = effectScope()
    let runs = 0
    scope.run(() => {
      void computed(() => src.n).value
      effect(() => {
        void src.n
        runs++
      })
    })
    const state = reactive({ scope })

    state.scope.pause()
    src.n++
    expect(runs).toBe(1)

    state.scope.resume()
    expect(runs).toBe(2)
  })

  it('should stop from a method of a class instance kept in a ref', () => {
    const src = reactive({ n: 1 })
    let runs = 0
    class Editor {
      scope = effectScope()
      constructor() {
        this.scope.run(() => {
          void computed(() => src.n).value
          effect(() => {
            void src.n
            runs++
          })
        })
      }
      destroy() {
        this.scope.stop()
      }
    }
    const editor = ref(new Editor())

    editor.value.destroy()
    src.n++

    expect(runs).toBe(1)
  })

  it('should not let the scope that stops another keep a computed read in its cleanups', () => {
    const src = reactive({ foo: 1 })
    const outer = effectScope()
    const scope = effectScope(true)
    const values: number[] = []
    scope.run(() => {
      const c = computed(() => src.foo)
      effect(() => {
        onEffectCleanup(() => values.push(c.value))
      })
      effectScope().run(() => onScopeDispose(() => values.push(c.value)))
      onScopeDispose(() => values.push(c.value))
    })

    outer.run(() => scope.stop())
    expect(values).toEqual([1, 1, 1])
    expect(outer.deps).toBeUndefined()
    expect(getDepFromReactive(toRaw(src), 'foo')?.subs).toBeUndefined()
  })

  it.each(['created', 'read'])(
    'should release a computed once the scope it was %s in stops',
    where => {
      const src = reactive({ foo: 1 })
      const own = effectScope(true)
      const reader = effectScope(true)
      const c = own.run(() => computed(() => src.foo))!
      let dummy
      const runner = effect(() => (dummy = c.value))
      expect(reader.run(() => c.value)).toBe(1)

      const [stopped, other] =
        where === 'created' ? [own, reader] : [reader, own]
      stopped.stop()
      expect(other.deps).toBeUndefined()
      src.foo++
      expect(dummy).toBe(2)
      stop(runner)
      expect(getDepFromReactive(toRaw(src), 'foo')).toBeUndefined()

      src.foo++
      expect(runWithScope(reader, () => c.value)).toBe(3)
      expect(other.deps).toBeUndefined()
      expect(getDepFromReactive(toRaw(src), 'foo')?.subs).toBeUndefined()
      other.stop()
    },
  )

  it('should keep the effects subscribed to a computed when its scope stops', () => {
    const src = ref(1)
    const scope = effectScope(true)
    const c = scope.run(() => {
      const c = computed(() => src.value)
      c.value
      return c
    })!
    let dummy
    effect(() => (dummy = c.value))

    scope.stop()
    src.value++
    expect(dummy).toBe(2)
  })

  it('should restore the active scope when a cleanup throws', () => {
    const outer = effectScope()
    const scope = effectScope(true)
    scope.run(() => {
      onScopeDispose(() => {
        throw new Error('foo')
      })
    })

    outer.run(() => {
      expect(() => scope.stop()).toThrow('foo')
      expect(getCurrentScope()).toBe(outer)
    })
  })

  it('should run the cleanups of a stopping scope outside of any scope', () => {
    const src = ref(0)
    const update = vi.fn()
    const dispose = vi.fn()
    const scopes: unknown[] = []
    const cleanup = () => {
      scopes.push(getCurrentScope())
      onScopeDispose(dispose, true)
      effect(() => update(src.value))
    }
    const scope = effectScope(true)
    scope.run(() => {
      effect(() => onEffectCleanup(cleanup))
      effectScope().run(() => onScopeDispose(cleanup))
      onScopeDispose(cleanup)
    })

    effectScope().run(() => scope.stop())
    expect(scopes).toEqual([undefined, undefined, undefined])
    expect(dispose).not.toHaveBeenCalled()
    expect(update).toHaveBeenCalledTimes(3)
    src.value++
    expect(update).toHaveBeenCalledTimes(6)
  })

  it('should not throw when resuming a scope whose effect stops the scope while holding a computed', () => {
    const scope = effectScope()
    const n = ref(0)

    scope.run(() => {
      effect(() => {
        if (n.value) scope.stop()
      })
      void computed(() => n.value).value
    })

    scope.pause()
    n.value++
    expect(() => scope.resume()).not.toThrow()
    expect(scope.active).toBe(false)
  })

  // #16956
  it('should not subscribe effects or watchers created after a scope stops mid-run', async () => {
    const count = ref(0)
    const effectSpy = vi.fn(() => count.value)
    const getter = vi.fn(() => count.value)
    const immediateGetter = vi.fn(() => count.value)
    const syncSpy = vi.fn()
    const skipped = vi.fn()
    const scope = effectScope()
    const runner = scope.run(() => {
      scope.stop()
      watch(getter, skipped)
      watch(immediateGetter, skipped, { immediate: true })
      watchEffect(skipped)
      watchEffect(() => syncSpy(count.value), { flush: 'sync' })
      watchEffect(skipped, { flush: 'post' })
      return effect(effectSpy)
    })!

    expect(runner.effect.active).toBe(false)
    expect(scope.deps).toBeUndefined()
    expect(effectSpy).toHaveBeenCalledTimes(1)
    expect(getter).toHaveBeenCalledTimes(1)
    expect(syncSpy).toHaveBeenCalledExactlyOnceWith(0)

    count.value++
    await nextTick()
    expect(effectSpy).toHaveBeenCalledTimes(1)
    expect(getter).toHaveBeenCalledTimes(1)
    expect(syncSpy).toHaveBeenCalledTimes(1)
    expect(immediateGetter).not.toHaveBeenCalled()
    expect(skipped).not.toHaveBeenCalled()
  })

  it('should leave only detached scopes active when created inside a stopped scope', () => {
    const scope = effectScope()
    const count = ref(0)
    const read = vi.fn(() => count.value)
    const detached = scope.run(() => {
      scope.stop()
      const child = effectScope()
      expect(child.active).toBe(false)
      expect(child.run(read)).toBeUndefined()
      expect(read).not.toHaveBeenCalled()
      expect('cannot run an inactive effect scope.').not.toHaveBeenWarned()
      return effectScope(true)
    })!

    expect(scope.deps).toBeUndefined()
    expect(detached.active).toBe(true)
    detached.run(() => effect(read))
    count.value++
    expect(read).toHaveBeenCalledTimes(2)
    detached.stop()
  })

  it('should warn when running a child scope stopped by its parent', () => {
    const parent = effectScope()
    let child!: EffectScope
    parent.run(() => {
      child = effectScope()
    })

    parent.stop()
    expect(child.active).toBe(false)
    expect(child.run(() => 1)).toBeUndefined()
    expect('[Vue warn] cannot run an inactive effect scope.').toHaveBeenWarned()
  })

  it('should track reads of an effect created in a stopped scope in the outer effect', () => {
    const source = ref(0)
    const read = vi.fn(() => source.value)
    const outer = vi.fn(() => {
      const scope = effectScope()
      scope.run(() => {
        scope.stop()
        effect(read)
      })
    })

    const runner = effect(outer)
    source.value++
    expect(outer).toHaveBeenCalledTimes(2)
    stop(runner)
    source.value++
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('should clean up an unscheduled watch effect created in a stopped scope on explicit stop', () => {
    const scope = effectScope()
    const source = ref(0)
    const read = vi.fn()
    const cleanup = vi.fn()
    const handle = scope.run(() => {
      scope.stop()
      return baseWatch(onCleanup => {
        read(source.value)
        onCleanup(cleanup)
      })
    })!

    source.value++
    expect(read).toHaveBeenCalledExactlyOnceWith(0)
    expect(cleanup).not.toHaveBeenCalled()
    handle.stop()
    handle.stop()
    expect(cleanup).toHaveBeenCalledTimes(1)
  })

  it('should not run a late cleanup when stopping a watcher a second time', () => {
    const cleanup = vi.fn()
    let register!: (fn: () => void) => void
    const scope = effectScope()
    const handle = scope.run(() =>
      watchEffect(onCleanup => {
        register = onCleanup
      }),
    )!
    scope.stop()
    register(cleanup)
    handle.stop()
    expect(cleanup).not.toHaveBeenCalled()
  })
})

function runWithScope<T>(scope: EffectScope, fn: () => T): T {
  const prev = setCurrentScope(scope)
  try {
    return fn()
  } finally {
    setCurrentScope(prev)
  }
}

function getEffectsCount(scope: EffectScope): number {
  let n = 0
  for (let dep = scope.deps; dep !== undefined; dep = dep.nextDep) {
    if (dep.dep instanceof ReactiveEffect) {
      n++
    }
  }
  return n
}
