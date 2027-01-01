import Vue from '@vue/compat'
import { nextTick } from '../../runtime-core/src/scheduler'
import {
  DeprecationTypes,
  deprecationData,
  toggleDeprecationWarning,
} from '../../runtime-core/src/compat/compatConfig'

beforeEach(() => {
  toggleDeprecationWarning(true)
  Vue.configureCompat({
    MODE: 2,
    GLOBAL_MOUNT: 'suppress-warning',
    GLOBAL_EXTEND: 'suppress-warning',
  })
})

afterEach(() => {
  toggleDeprecationWarning(false)
  Vue.configureCompat({ MODE: 3 })
})

test('root data plain object', () => {
  const vm = new Vue({
    data: { foo: 1 } as any,
    template: `{{ foo }}`,
  }).$mount()
  expect(vm.$el.textContent).toBe('1')
  expect(
    deprecationData[DeprecationTypes.OPTIONS_DATA_FN].message,
  ).toHaveBeenWarned()
})

test('data deep merge', () => {
  const mixin = {
    data() {
      return {
        foo: {
          baz: 2,
        },
      }
    },
  }

  const vm = new Vue({
    mixins: [mixin],
    data: () => ({
      foo: {
        bar: 1,
      },
      selfData: 3,
    }),
    template: `{{ { selfData, foo } }}`,
  }).$mount()

  expect(vm.$el.textContent).toBe(
    JSON.stringify({ selfData: 3, foo: { baz: 2, bar: 1 } }, null, 2),
  )
  expect(
    (deprecationData[DeprecationTypes.OPTIONS_DATA_MERGE].message as Function)(
      'foo',
    ),
  ).toHaveBeenWarned()
})

// #3852
test('data deep merge w/ extended constructor', () => {
  const App = Vue.extend({
    template: `<pre>{{ { mixinData, selfData } }}</pre>`,
    mixins: [{ data: () => ({ mixinData: 'mixinData' }) }],
    data: () => ({ selfData: 'selfData' }),
  })
  const vm = new App().$mount()
  expect(vm.$el.textContent).toBe(
    JSON.stringify(
      {
        mixinData: 'mixinData',
        selfData: 'selfData',
      },
      null,
      2,
    ),
  )
})

test('beforeDestroy/destroyed', async () => {
  const beforeDestroy = vi.fn()
  const destroyed = vi.fn()

  const child = {
    template: `foo`,
    beforeDestroy,
    destroyed,
  }

  const vm = new Vue({
    template: `<child v-if="ok"/>`,
    data() {
      return { ok: true }
    },
    components: { child },
  }).$mount() as any

  vm.ok = false
  await nextTick()
  expect(beforeDestroy).toHaveBeenCalled()
  expect(destroyed).toHaveBeenCalled()

  expect(
    deprecationData[DeprecationTypes.OPTIONS_BEFORE_DESTROY].message,
  ).toHaveBeenWarned()

  expect(
    deprecationData[DeprecationTypes.OPTIONS_DESTROYED].message,
  ).toHaveBeenWarned()
})

test('beforeDestroy/destroyed in Vue.extend components', async () => {
  const beforeDestroy = vi.fn()
  const destroyed = vi.fn()

  const child = Vue.extend({
    template: `foo`,
    beforeDestroy,
    destroyed,
  })

  const vm = new Vue({
    template: `<child v-if="ok"/>`,
    data() {
      return { ok: true }
    },
    components: { child },
  }).$mount() as any

  vm.ok = false
  await nextTick()
  expect(beforeDestroy).toHaveBeenCalled()
  expect(destroyed).toHaveBeenCalled()

  expect(
    deprecationData[DeprecationTypes.OPTIONS_BEFORE_DESTROY].message,
  ).toHaveBeenWarned()

  expect(
    deprecationData[DeprecationTypes.OPTIONS_DESTROYED].message,
  ).toHaveBeenWarned()
})

describe('beforeDestroy/destroyed alongside beforeUnmount/unmounted', () => {
  async function mountAndUnmount(child: any) {
    const vm = new Vue({
      template: `<child v-if="ok"/>`,
      data() {
        return { ok: true }
      },
      components: { child },
    }).$mount() as any
    vm.ok = false
    await nextTick()
  }

  test('should not warn when the component defines both', async () => {
    const beforeDestroy = vi.fn()
    const destroyed = vi.fn()

    await mountAndUnmount({
      template: `foo`,
      beforeDestroy,
      destroyed,
      beforeUnmount() {},
      unmounted() {},
    })
    expect(beforeDestroy).toHaveBeenCalledTimes(1)
    expect(destroyed).toHaveBeenCalledTimes(1)

    expect(
      deprecationData[DeprecationTypes.OPTIONS_BEFORE_DESTROY].message,
    ).not.toHaveBeenWarned()
    expect(
      deprecationData[DeprecationTypes.OPTIONS_DESTROYED].message,
    ).not.toHaveBeenWarned()
  })

  test('should not call the Vue 2 hooks when compat is disabled', async () => {
    const beforeDestroy = vi.fn()
    const destroyed = vi.fn()

    await mountAndUnmount({
      compatConfig: { MODE: 3 },
      template: `foo`,
      beforeDestroy,
      destroyed,
      beforeUnmount() {},
      unmounted() {},
    })
    expect(beforeDestroy).not.toHaveBeenCalled()
    expect(destroyed).not.toHaveBeenCalled()

    expect(
      deprecationData[DeprecationTypes.OPTIONS_BEFORE_DESTROY].message,
    ).not.toHaveBeenWarned()
    expect(
      deprecationData[DeprecationTypes.OPTIONS_DESTROYED].message,
    ).not.toHaveBeenWarned()
  })

  test('should still warn when only a mixin defines the Vue 3 hooks', async () => {
    await mountAndUnmount({
      mixins: [{ beforeUnmount() {}, unmounted() {} }],
      template: `foo`,
      beforeDestroy() {},
      destroyed() {},
    })

    expect(
      deprecationData[DeprecationTypes.OPTIONS_BEFORE_DESTROY].message,
    ).toHaveBeenWarned()
    expect(
      deprecationData[DeprecationTypes.OPTIONS_DESTROYED].message,
    ).toHaveBeenWarned()
  })
})
