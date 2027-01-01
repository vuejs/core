import { computed, effect, reactive, stop } from '../../src'

// #16969
describe('reactivity/collection key gc', () => {
  it.each([false, true])(
    'should release a computed key after stopping its effect (read first: %s)',
    async readFirst => {
      const set = reactive(new Set())
      const map = reactive(new Map())
      const weakSet = reactive(new WeakSet())
      const weakMap = reactive(new WeakMap())

      function mount() {
        const key = {}
        const result = computed(() => [
          set.has(key),
          map.get(key),
          weakSet.has(key),
          weakMap.get(key),
        ])
        if (readFirst) result.value
        const runner = effect(() => result.value)
        stop(runner)
        // @ts-expect-error ES2021 API
        return new WeakRef(key)
      }

      const ref = mount()
      await new Promise(resolve => setTimeout(resolve))
      global.gc!()
      expect(ref.deref()).toBeUndefined()
      // Keep the collections alive across GC.
      expect(set.size + map.size).toBe(0)
      expect(weakSet.has({}) || weakMap.has({})).toBe(false)
    },
  )
})
