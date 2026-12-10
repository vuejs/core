import { BindingTypes, type CompilerOptions } from '@vue/compiler-core'
import { compile } from '@vue/compiler-dom'
import { EMPTY_ARR } from '@vue/shared'
import {
  Suspense,
  type VNode,
  createApp,
  defineComponent,
  defineCustomElement,
  h,
  nextTick,
  reactive,
  ref,
} from '../src'
import * as Vue from '../src'
import type { InternalRenderFunction } from '../../runtime-core/src/component'

function compileToFunction(template: string, options?: CompilerOptions) {
  const { code } = compile(template, {
    hoistStatic: true,
    ...options,
  })
  const render = new Function('Vue', code)(Vue) as InternalRenderFunction
  render._rc = true
  return render
}

describe('compiler + runtime integration', () => {
  it('should support runtime template compilation', () => {
    const container = document.createElement('div')
    const App = {
      template: `{{ count }}`,
      data() {
        return {
          count: 0,
        }
      },
    }
    createApp(App).mount(container)
    expect(container.innerHTML).toBe(`0`)
  })

  it('keep-alive with compiler + runtime integration', async () => {
    const container = document.createElement('div')
    const one = {
      name: 'one',
      template: 'one',
      created: vi.fn(),
      mounted: vi.fn(),
      activated: vi.fn(),
      deactivated: vi.fn(),
      unmounted: vi.fn(),
    }

    const toggle = ref(true)

    const App = {
      template: `
        <keep-alive>
          <one v-if="toggle"></one>
        </keep-alive>
      `,
      data() {
        return {
          toggle,
        }
      },
      components: {
        One: one,
      },
    }
    createApp(App).mount(container)
    expect(container.innerHTML).toBe(`one`)
    expect(one.created).toHaveBeenCalledTimes(1)
    expect(one.mounted).toHaveBeenCalledTimes(1)
    expect(one.activated).toHaveBeenCalledTimes(1)
    expect(one.deactivated).toHaveBeenCalledTimes(0)
    expect(one.unmounted).toHaveBeenCalledTimes(0)

    toggle.value = false
    await nextTick()
    expect(container.innerHTML).toBe(`<!--v-if-->`)
    expect(one.created).toHaveBeenCalledTimes(1)
    expect(one.mounted).toHaveBeenCalledTimes(1)
    expect(one.activated).toHaveBeenCalledTimes(1)
    expect(one.deactivated).toHaveBeenCalledTimes(1)
    expect(one.unmounted).toHaveBeenCalledTimes(0)

    toggle.value = true
    await nextTick()
    expect(container.innerHTML).toBe(`one`)
    expect(one.created).toHaveBeenCalledTimes(1)
    expect(one.mounted).toHaveBeenCalledTimes(1)
    expect(one.activated).toHaveBeenCalledTimes(2)
    expect(one.deactivated).toHaveBeenCalledTimes(1)
    expect(one.unmounted).toHaveBeenCalledTimes(0)
  })

  it('should support runtime template via CSS ID selector', () => {
    const container = document.createElement('div')
    const template = document.createElement('div')
    template.id = 'template'
    template.innerHTML = '{{ count }}'
    document.body.appendChild(template)

    const App = {
      template: `#template`,
      data() {
        return {
          count: 0,
        }
      },
    }
    createApp(App).mount(container)
    expect(container.innerHTML).toBe(`0`)
  })

  it('should support runtime template via direct DOM node', () => {
    const container = document.createElement('div')
    const template = document.createElement('div')
    template.id = 'template'
    template.innerHTML = '{{ count }}'

    const App = {
      template,
      data() {
        return {
          count: 0,
        }
      },
    }
    createApp(App).mount(container)
    expect(container.innerHTML).toBe(`0`)
  })

  it('should warn template compilation errors with codeframe', () => {
    const container = document.createElement('div')
    const App = {
      template: `<div v-if>`,
    }
    createApp(App).mount(container)
    expect(
      `Template compilation error: Element is missing end tag`,
    ).toHaveBeenWarned()
    expect(
      `
1  |  <div v-if>
   |  ^`.trim(),
    ).toHaveBeenWarned()
    expect(`v-if/v-else-if is missing expression`).toHaveBeenWarned()
    expect(
      `
1  |  <div v-if>
   |       ^^^^`.trim(),
    ).toHaveBeenWarned()
  })

  it('should support custom element via config.isCustomElement (deprecated)', () => {
    const app = createApp({
      template: '<custom></custom>',
    })
    const container = document.createElement('div')
    app.config.isCustomElement = tag => tag === 'custom'
    app.mount(container)
    expect(container.innerHTML).toBe('<custom></custom>')
  })

  it('should support custom element via config.compilerOptions.isCustomElement', () => {
    const app = createApp({
      template: '<custom></custom>',
    })
    const container = document.createElement('div')
    app.config.compilerOptions.isCustomElement = tag => tag === 'custom'
    app.mount(container)
    expect(container.innerHTML).toBe('<custom></custom>')
  })

  it('should support using element innerHTML as template', () => {
    const app = createApp({
      data: () => ({
        msg: 'hello',
      }),
    })
    const container = document.createElement('div')
    container.innerHTML = '{{msg}}'
    app.mount(container)
    expect(container.innerHTML).toBe('hello')
  })

  it('should support selector of rootContainer', () => {
    const container = document.createElement('div')
    const origin = document.querySelector
    document.querySelector = vi.fn().mockReturnValue(container)

    const App = {
      template: `{{ count }}`,
      data() {
        return {
          count: 0,
        }
      },
    }
    createApp(App).mount('#app')
    expect(container.innerHTML).toBe(`0`)
    document.querySelector = origin
  })

  it('should warn when template is not available', () => {
    const app = createApp({
      template: {},
    })
    const container = document.createElement('div')
    app.mount(container)
    expect('[Vue warn]: invalid template option:').toHaveBeenWarned()
  })

  it('should warn when template is not found', () => {
    const app = createApp({
      template: '#not-exist-id',
    })
    const container = document.createElement('div')
    app.mount(container)
    expect(
      '[Vue warn]: Template element not found or is empty: #not-exist-id',
    ).toHaveBeenWarned()
  })

  it('should warn when container is not found', () => {
    const origin = document.querySelector
    document.querySelector = vi.fn().mockReturnValue(null)
    const App = {
      template: `{{ count }}`,
      data() {
        return {
          count: 0,
        }
      },
    }
    createApp(App).mount('#not-exist-id')

    expect(
      '[Vue warn]: Failed to mount app: mount target selector "#not-exist-id" returned null.',
    ).toHaveBeenWarned()
    document.querySelector = origin
  })

  // #1813
  it('should not report an error when "0" as patchFlag value', async () => {
    const container = document.createElement('div')
    const target = document.createElement('div')
    const count = ref(0)
    const origin = document.querySelector
    document.querySelector = vi.fn().mockReturnValue(target)

    const App = {
      template: `
      <teleport v-if="count < 2" to="#target">
        <div>
          <div>{{ count }}</div>
        </div>
      </teleport>
      `,
      data() {
        return {
          count,
        }
      },
    }
    createApp(App).mount(container)
    expect(container.innerHTML).toBe(`<!--teleport start--><!--teleport end-->`)
    expect(target.innerHTML).toBe(`<div><div>0</div></div>`)

    count.value++
    await nextTick()
    expect(container.innerHTML).toBe(`<!--teleport start--><!--teleport end-->`)
    expect(target.innerHTML).toBe(`<div><div>1</div></div>`)

    count.value++
    await nextTick()
    expect(container.innerHTML).toBe(`<!--v-if-->`)
    expect(target.innerHTML).toBe(``)

    document.querySelector = origin
  })

  test('v-if + v-once', async () => {
    const ok = ref(true)
    const App = {
      setup() {
        return { ok }
      },
      template: `<div>{{ ok }}<div v-if="ok" v-once>{{ ok }}</div></div>`,
    }
    const container = document.createElement('div')
    createApp(App).mount(container)

    expect(container.innerHTML).toBe(`<div>true<div>true</div></div>`)
    ok.value = false
    await nextTick()
    expect(container.innerHTML).toBe(`<div>false<div>true</div></div>`)
  })

  test.each([
    '<div><Child v-once />{{ count }}</div>',
    '<Child v-once />{{ count }}',
  ])('unmounts a v-once child after rerendering: %s', async template => {
    const count = ref(0)
    const unmounted = vi.fn()
    const container = document.createElement('div')
    const app = createApp({
      components: {
        Child: { template: 'child', unmounted },
      },
      setup: () => ({ count }),
      template,
    })

    app.mount(container)
    expect(container.textContent).toBe('child0')
    count.value++
    await nextTick()
    expect(container.textContent).toBe('child1')

    app.unmount()
    expect(unmounted).toHaveBeenCalledTimes(1)
  })

  test.each([0, 1])(
    'preserves cached slot content after removing outlet %i',
    async removeIndex => {
      const show = ref(true)
      const count = ref(0)
      const tick = ref(0)
      const unmounted = vi.fn()
      let id = 0
      const container = document.createElement('div')
      const app = createApp({
        components: {
          Child: {
            props: ['value'],
            data: () => ({ id: ++id }),
            template: '<p>{{ value }}</p>',
            unmounted() {
              unmounted(this.id)
            },
          },
          Twice: {
            setup(_, { slots }) {
              return () => {
                tick.value
                return Vue.h(
                  'div',
                  ['section', 'aside'].map((tag, index) =>
                    show.value || index !== removeIndex
                      ? Vue.h(tag, slots.default!())
                      : null,
                  ),
                )
              }
            },
          },
        },
        setup: () => ({ count }),
        template: '<Twice><Child v-once :value="count" /></Twice>',
      })

      app.mount(container)
      expect(container.textContent).toBe('00')
      show.value = false
      await nextTick()
      expect(container.textContent).toBe('0')
      expect(unmounted).toHaveBeenCalledTimes(1)
      expect(unmounted).toHaveBeenLastCalledWith(removeIndex + 1)
      count.value++
      tick.value++
      await nextTick()
      expect(container.textContent).toBe('0')
      show.value = true
      await nextTick()
      expect(container.textContent).toBe('00')
      app.unmount()
      expect(unmounted.mock.calls.map(([id]) => id).sort()).toEqual([1, 2, 3])
    },
  )

  test('does not clear the receiver cache when a cloned v-once slot unmounts', async () => {
    const show = ref(true)
    const count = ref(0)
    const container = document.createElement('div')
    const app = createApp({
      components: {
        Child: { template: 'child' },
        Twice: {
          components: {
            OwnChild: { props: ['value'], template: '<p>{{ value }}</p>' },
          },
          setup: () => ({ count, show }),
          template:
            '<div><OwnChild v-once :value="count" /><slot /><slot v-if="show" /><b>{{ count }}</b></div>',
        },
      },
      setup: () => ({ enabled: true }),
      template:
        '<Twice><template #default v-if="enabled"><Child v-once /></template></Twice>',
    })

    app.mount(container)
    show.value = false
    await nextTick()
    count.value++
    await nextTick()
    expect(container.querySelector('p')!.textContent).toBe('0')
    expect(container.querySelector('b')!.textContent).toBe('1')
    app.unmount()
  })

  test('v-for + v-once', async () => {
    const list = reactive([1])
    const App = {
      setup() {
        return { list }
      },
      template: `<div>{{ list.length }}<div v-for="i in list" v-once>{{ i }}</div></div>`,
    }
    const container = document.createElement('div')
    createApp(App).mount(container)

    expect(container.innerHTML).toBe(`<div>1<div>1</div></div>`)
    list.push(2)
    await nextTick()
    expect(container.innerHTML).toBe(`<div>2<div>1</div></div>`)
  })

  // #15551
  test.each([false, true])('async setup (wrapped: %s)', async wrapped => {
    const loading = ref(false)
    const slotFilled = ref(true)
    const Dummy = defineComponent({
      async setup() {
        await new Promise(() => {})
      },
    })
    const Common = defineComponent({
      components: {
        Dummy: wrapped
          ? { components: { Dummy }, template: '<Dummy />' }
          : Dummy,
      },
      props: { loading: Boolean },
      template: `
        <div><div>
          <slot name="prepend"></slot>
          <Dummy v-if="loading" />
          <div>{{ loading }}</div>
        </div></div>`,
    })
    const Inner = defineComponent({
      components: { Common },
      setup: () => ({ loading, slotFilled }),
      template: `
        <Common :loading="loading">
          <template #prepend><div v-if="slotFilled" /></template>
        </Common>`,
    })
    const container = document.createElement('div')
    createApp({
      render: () => h(Suspense, null, () => h(Inner)),
    }).mount(container)
    expect(container.innerHTML).toBe(
      `<div><div><div></div><!--v-if--><div>false</div></div></div>`,
    )

    loading.value = true
    await nextTick()
    expect(container.innerHTML).toBe(
      `<div><div><div></div><!----><div>true</div></div></div>`,
    )

    slotFilled.value = false
    await nextTick()
    expect(container.innerHTML).toBe(
      `<div><div><!----><div>true</div></div></div>`,
    )

    loading.value = false
    await nextTick()
    expect(container.innerHTML).toBe(
      `<div><div><!--v-if--><div>false</div></div></div>`,
    )
  })

  test.each([
    {
      label: 'numeric zero and string zero',
      from: 0,
      to: '0',
      startFallback: false,
      endFallback: false,
    },
    {
      label: 'numeric zero and string zero in fallback',
      from: 0,
      to: '0',
      startFallback: true,
      endFallback: true,
    },
    {
      label: 'numeric and string keys',
      from: 1,
      to: '1',
      startFallback: false,
      endFallback: false,
    },
    {
      label: 'numeric and string keys in fallback',
      from: 1,
      to: '1',
      startFallback: true,
      endFallback: true,
    },
    {
      label: 'content and fallback with the same key',
      from: 'same',
      to: 'same',
      startFallback: false,
      endFallback: true,
    },
    {
      label: 'content key with a fallback suffix',
      from: 'x_fb',
      to: 'x',
      startFallback: false,
      endFallback: true,
    },
    {
      label: 'empty content key and fallback suffix',
      from: '_fb',
      to: '',
      startFallback: false,
      endFallback: true,
    },
  ])(
    'slot outlet distinguishes $label',
    async ({ from, to, startFallback, endFallback }) => {
      const slotKey = ref<string | number>(from)
      const fallback = ref(startFallback)
      const tick = ref(0)
      const Child = {
        props: ['slotKey', 'tick'],
        template: `<slot :key="slotKey"><input /></slot>`,
      }
      const container = document.createElement('div')
      const app = createApp({
        components: { Child },
        setup: () => ({ slotKey, fallback, tick }),
        template: `<Child :slot-key="slotKey" :tick="tick"><template v-if="!fallback" #default><input /></template></Child>`,
      })
      app.mount(container)
      try {
        const initial = container.querySelector('input')!
        initial.value = 'retained'
        tick.value++
        await nextTick()
        expect(container.querySelector('input')).toBe(initial)
        expect(initial.value).toBe('retained')

        for (const [key, useFallback] of [
          [to, endFallback],
          [from, startFallback],
        ] as const) {
          const input = container.querySelector('input')!
          input.value = 'typed'
          slotKey.value = key
          fallback.value = useFallback
          await nextTick()
          expect(container.querySelector('input')).not.toBe(input)
          expect(container.querySelector('input')!.value).toBe('')
        }
      } finally {
        app.unmount()
      }
    },
  )

  test('conditional slot branches remount inside a conditional slot outlet', async () => {
    const container = document.createElement('div')
    const toggle = ref(true)
    const Child = {
      template: `<slot v-if="$slots.default" />`,
    }
    const app = createApp({
      components: { Child },
      setup: () => ({ toggle }),
      template: `
        <Child>
          <template v-if="toggle" #default><input /></template>
          <template v-else #default><input /></template>
        </Child>
      `,
    })
    app.mount(container)

    try {
      for (const value of [false, true]) {
        const input = container.querySelector('input')!
        input.value = 'typed'
        toggle.value = value
        await nextTick()
        expect(container.querySelector('input')).not.toBe(input)
        expect(container.querySelector('input')!.value).toBe('')
      }
    } finally {
      app.unmount()
    }
  })

  test.each([0, ''])('slot outlet respects key %j', async key => {
    const slotKey = ref<number | string>()
    const Child = {
      props: ['slotKey'],
      template: `<slot :key="slotKey" />`,
    }
    const container = document.createElement('div')
    const app = createApp({
      components: { Child },
      setup: () => ({ slotKey }),
      template: `<Child :slot-key="slotKey"><input /></Child>`,
    })
    app.mount(container)

    try {
      container.querySelector('input')!.value = 'typed'
      slotKey.value = key
      await nextTick()
      expect(container.querySelector('input')!.value).toBe('')
    } finally {
      app.unmount()
    }
  })

  test('nullish v-bind on <slot>', async () => {
    const Child = {
      props: ['error', 'value'],
      template:
        `<div>` +
        `<template v-if="error">{{ error }}</template>` +
        `<template v-else><slot v-bind="value" name="scoped">fallback</slot></template>` +
        `</div>`,
    }

    const fallbackContainer = document.createElement('div')
    createApp({
      components: { Child },
      template: `<Child :error="null" :value="null"/>`,
    }).mount(fallbackContainer)
    expect(fallbackContainer.innerHTML).toBe(`<div>fallback</div>`)

    const value = ref<{ label: string } | null>(null)
    const container = document.createElement('div')
    createApp({
      components: { Child },
      setup() {
        return { value }
      },
      template:
        `<Child :error="null" :value="value">` +
        `<template #scoped="{ label }">{{ label || 'none' }}</template>` +
        `</Child>`,
    }).mount(container)
    expect(container.innerHTML).toBe(`<div>none</div>`)

    value.value = { label: 'foo' }
    await nextTick()
    expect(container.innerHTML).toBe(`<div>foo</div>`)
  })

  // #2413
  it('EMPTY_ARR should not change', () => {
    const App = {
      template: `<div v-for="v of ['a']">{{ v }}</div>`,
    }
    const container = document.createElement('div')
    createApp(App).mount(container)
    expect(EMPTY_ARR.length).toBe(0)
  })

  test('BigInt support', () => {
    const app = createApp({
      template: `<div>{{ BigInt(BigInt(100000111)) + BigInt(2000000000n) * 30000000n }}</div>`,
    })
    const root = document.createElement('div')
    app.mount(root)
    expect(root.innerHTML).toBe('<div>60000000100000111</div>')
  })

  describe('stable v-for lifecycle', () => {
    test('clears static ref arrays on branch removal', async () => {
      const show = ref(true)
      const items = ref<HTMLElement[]>([])
      const app = createApp({
        setup: () => ({ items, show }),
        render: compileToFunction(
          `<template v-if="show"><div v-for="i in 3" :key="i" ref="items" /></template>`,
          { prefixIdentifiers: true },
        ),
      })
      const container = document.createElement('div')

      app.mount(container)
      expect(items.value).toHaveLength(3)

      show.value = false
      await nextTick()
      expect(items.value).toHaveLength(0)

      app.unmount()
    })

    test('calls setup-const function refs with null on branch removal', async () => {
      const show = ref(true)
      const values: (Element | null)[] = []
      const setRef = (value: Element | null) => values.push(value)
      const app = createApp({
        setup: () => ({ setRef, show }),
        render: compileToFunction(
          `<template v-if="show"><div v-for="i in 1" :ref="setRef" /></template>`,
          {
            prefixIdentifiers: true,
            bindingMetadata: {
              setRef: BindingTypes.SETUP_CONST,
            },
          },
        ),
      })
      const container = document.createElement('div')

      app.mount(container)
      expect(values).toHaveLength(1)
      expect(values[0]).toBeInstanceOf(HTMLDivElement)

      show.value = false
      await nextTick()
      expect(values).toHaveLength(2)
      expect(values[1]).toBeNull()

      app.unmount()
    })

    test('calls directive unmounted hooks on branch removal', async () => {
      const show = ref(true)
      const unmounted = vi.fn()
      const app = createApp({
        directives: { dir: { unmounted } },
        setup: () => ({ show }),
        render: compileToFunction(
          `<template v-if="show"><div v-for="i in 1" v-dir /></template>`,
          { prefixIdentifiers: true },
        ),
      })
      const container = document.createElement('div')

      app.mount(container)
      show.value = false
      await nextTick()
      expect(unmounted).toHaveBeenCalledOnce()

      app.unmount()
    })

    test('calls vnode unmounted hooks on branch removal', async () => {
      const show = ref(true)
      const onVnodeUnmounted = vi.fn()
      const app = createApp({
        setup: () => ({ onVnodeUnmounted, show }),
        render: compileToFunction(
          `<template v-if="show"><div v-for="i in 1" @vue:unmounted="onVnodeUnmounted" /></template>`,
          { prefixIdentifiers: true },
        ),
      })
      const container = document.createElement('div')

      app.mount(container)
      show.value = false
      await nextTick()
      expect(onVnodeUnmounted).toHaveBeenCalledOnce()

      app.unmount()
    })

    test('runs directive beforeUpdate before child updates', async () => {
      const value = ref('old')
      const observed: string[] = []
      const app = createApp({
        directives: {
          dir: {
            beforeUpdate(el: HTMLElement) {
              observed.push(el.textContent!)
            },
          },
        },
        setup: () => ({ value }),
        render: compileToFunction(
          `<div v-for="i in 1" v-dir>{{ value }}</div>`,
          { prefixIdentifiers: true },
        ),
      })
      const container = document.createElement('div')

      app.mount(container)
      value.value = 'new'
      await nextTick()
      expect(observed).toEqual(['old'])

      app.unmount()
    })

    test('runs vnode beforeUpdate before nested child updates', async () => {
      const value = ref('old')
      const observed: string[] = []
      const onVnodeBeforeUpdate = (vnode: VNode) => {
        observed.push((vnode.el as HTMLElement).textContent!)
      }
      const app = createApp({
        setup: () => ({ onVnodeBeforeUpdate, value }),
        render: compileToFunction(
          `<div v-for="i in 1" @vue:beforeUpdate="onVnodeBeforeUpdate"><span>{{ value }}</span></div>`,
          { prefixIdentifiers: true },
        ),
      })
      const container = document.createElement('div')

      app.mount(container)
      value.value = 'new'
      await nextTick()
      expect(observed).toEqual(['old'])

      app.unmount()
    })

    test('keeps svg namespace for dynamic children on update', async () => {
      const active = ref(1)
      const app = createApp({
        setup: () => ({ active }),
        render: compileToFunction(
          `<div><svg v-for="i in 2" :key="i"><path :class="{ on: i === active }" /></svg></div>`,
          { prefixIdentifiers: true },
        ),
      })
      const container = document.createElement('div')

      app.mount(container)
      active.value = 2
      await nextTick()
      const paths = container.querySelectorAll('path')
      expect(paths[0].getAttribute('class')).toBe('')
      expect(paths[1].getAttribute('class')).toBe('on')

      app.unmount()
    })
  })

  test.each([false, true])(
    'unmounts all children of a nested v-once block (updated: %s)',
    async updated => {
      const count = ref(0)
      const onceUnmounted = vi.fn()
      const liveUnmounted = vi.fn()
      const container = document.createElement('div')
      const app = createApp({
        components: {
          OnceChild: { template: 'once', unmounted: onceUnmounted },
          LiveChild: { template: 'live', unmounted: liveUnmounted },
        },
        setup: () => ({ count, show: true }),
        template:
          '<div><section v-if="show"><OnceChild v-once /><LiveChild />{{ count }}</section></div>',
      })

      app.mount(container)
      expect(container.textContent).toBe('oncelive0')
      if (updated) {
        count.value++
        await nextTick()
        expect(container.textContent).toBe('oncelive1')
      }

      app.unmount()
      expect({
        once: onceUnmounted.mock.calls.length,
        live: liveUnmounted.mock.calls.length,
      }).toEqual({ once: 1, live: 1 })
    },
  )

  test('prop update while an async setup() component is pending', async () => {
    const loading = ref(false)
    const value = ref(0)
    const Dummy = defineComponent({
      props: ['value'],
      async setup() {
        await new Promise(() => {})
      },
    })
    const container = document.createElement('div')
    const app = createApp({
      components: { Dummy },
      setup: () => ({ loading, value }),
      template: `<Suspense><div><div><Dummy v-if="loading" :value="value" /><span /></div></div></Suspense>`,
    })
    app.mount(container)

    loading.value = true
    await nextTick()
    value.value++
    await nextTick()
    loading.value = false
    await nextTick()
    expect(container.innerHTML).toBe(
      `<div><div><!--v-if--><span></span></div></div>`,
    )
    app.unmount()
  })

  test.each(['template', 'div'])(
    'finishes a comment-root transition after its %s ancestor unmounts',
    async tag => {
      const outer = ref(true)
      const inner = ref(true)
      let finishLeave!: () => void
      const onLeave = vi.fn((_el: Element, done: () => void) => {
        finishLeave = done
      })
      const onAfterLeave = vi.fn()
      const container = document.createElement('div')
      document.body.appendChild(container)
      const app = createApp({
        components: {
          One: {
            render: compileToFunction('<!--a--><section>A</section><!--b-->', {
              comments: true,
            }),
          },
        },
        setup: () => ({ outer, inner, onLeave, onAfterLeave }),
        render: compileToFunction(
          `<main>
            <${tag} v-if="outer">
              <Transition :css="false" @leave="onLeave" @after-leave="onAfterLeave">
                <One v-if="inner" />
              </Transition>
              <i>S</i>
            </${tag}>
          </main>`,
          { comments: true },
        ),
      })

      try {
        app.mount(container)
        const leavingElement = container.querySelector('section')!
        const parent = leavingElement.parentNode!

        inner.value = false
        await nextTick()
        expect(onLeave).toHaveBeenCalledTimes(1)
        expect(onLeave).toHaveBeenCalledWith(
          leavingElement,
          expect.any(Function),
        )
        expect(onAfterLeave).not.toHaveBeenCalled()
        expect(leavingElement.isConnected).toBe(true)

        outer.value = false
        await nextTick()
        expect(container.innerHTML).toBe('<main><!--v-if--></main>')
        expect(leavingElement.isConnected).toBe(false)
        expect(leavingElement.parentNode).toBe(tag === 'div' ? parent : null)

        expect(() => finishLeave()).not.toThrow()
        expect(onAfterLeave).toHaveBeenCalledTimes(1)
        expect(onAfterLeave).toHaveBeenCalledWith(leavingElement)
        expect(leavingElement.parentNode).toBeNull()
        expect(parent.childNodes).toHaveLength(tag === 'div' ? 2 : 1)
      } finally {
        app.unmount()
        container.remove()
      }
    },
  )

  describe('static boolean bindings', () => {
    test('keeps native controls enabled and unchecked in stringified content', () => {
      const save = vi.fn()
      const render = compileToFunction(
        `<form @submit.prevent="save">
          ${'<p>static</p>'.repeat(20)}
          <button :disabled="0">Save</button>
          <input type="checkbox" :checked="!1">
        </form>`,
        { prefixIdentifiers: true },
      )
      expect(render.toString()).toContain('_createStaticVNode')
      const container = document.createElement('div')
      document.body.appendChild(container)
      const app = createApp({ setup: () => ({ save }), render })
      try {
        app.mount(container)
        const button = container.querySelector('button')!
        const input = container.querySelector('input')!
        expect(button.disabled).toBe(false)
        expect(button.hasAttribute('disabled')).toBe(false)
        expect(input.checked).toBe(false)
        expect(input.hasAttribute('checked')).toBe(false)
        button.click()
        expect(save).toHaveBeenCalledTimes(1)
      } finally {
        app.unmount()
        container.remove()
      }
    })

    test.each(['false', '0'])(
      'preserves custom element attribute semantics for `%s`',
      value => {
        const container = document.createElement('div')
        const app = createApp({
          render: compileToFunction(
            `<div>${`<static-plain-element :default="0" :readonly="${value}" :hidden="${value}" />`.repeat(5)}</div>`,
            {
              prefixIdentifiers: true,
              isCustomElement: tag => tag === 'static-plain-element',
            },
          ),
        })
        app.mount(container)
        const elements = container.querySelectorAll('static-plain-element')
        expect(elements).toHaveLength(5)
        for (const el of elements) {
          expect(el.getAttribute('default')).toBe('0')
          expect(el.hasAttribute('readonly')).toBe(false)
          expect(el.hasAttribute('hidden')).toBe(false)
        }
        app.unmount()
      },
    )

    test.each(['false', '0'])(
      'assigns `%s` to registered custom element boolean properties',
      value => {
        class BooleanElement extends HTMLElement {
          get disabled() {
            return this.hasAttribute('disabled')
          }
          set disabled(value: boolean) {
            this.toggleAttribute('disabled', value)
          }
        }
        const tag = `static-boolean-${value}`
        customElements.define(tag, BooleanElement)
        const container = document.createElement('div')
        document.body.appendChild(container)
        const app = createApp({
          render: compileToFunction(
            `<div>${`<${tag} :disabled="${value}" />`.repeat(5)}</div>`,
            { prefixIdentifiers: true, isCustomElement: name => name === tag },
          ),
        })
        try {
          app.mount(container)
          const elements = container.querySelectorAll<BooleanElement>(tag)
          expect(elements).toHaveLength(5)
          for (const el of elements) {
            expect(el.disabled).toBe(false)
            expect(el.hasAttribute('disabled')).toBe(false)
          }
        } finally {
          app.unmount()
          container.remove()
        }
      },
    )

    test.each(['false', '0'])(
      'keeps nested Vue custom elements enabled with disabled=`%s`',
      async value => {
        const tag = `static-vue-boolean-${value}`
        const VueButton = defineCustomElement({
          props: { disabled: Boolean },
          render() {
            return h('button', { disabled: this.disabled }, 'Save')
          },
        })
        customElements.define(tag, VueButton)
        const count = ref(0)
        const container = document.createElement('div')
        document.body.appendChild(container)
        const app = createApp({
          setup: () => ({ count }),
          render: compileToFunction(
            `<div>{{ count }}<section>${'<p>static</p>'.repeat(20)}<${tag} :disabled="${value}" /></section></div>`,
            { prefixIdentifiers: true, isCustomElement: name => name === tag },
          ),
        })
        try {
          const vm = app.mount(container)
          const subtree = vm.$.renderCache[0]
          expect(subtree).toBeDefined()
          const el = container.querySelector<
            HTMLElement & { disabled: boolean | number }
          >(tag)!
          expect(el.disabled).toBe(value === 'false' ? false : 0)
          expect(el.shadowRoot!.querySelector('button')!.disabled).toBe(false)
          expect(el.getAttribute('disabled')).toBe(value === '0' ? '0' : null)
          if (value === '0') {
            expect(
              'Invalid prop: type check failed for prop "disabled". Expected Boolean, got Number with value 0.',
            ).toHaveBeenWarned()
          }

          count.value++
          await nextTick()
          expect(container.textContent).toBe(`1${'static'.repeat(20)}`)
          expect(vm.$.renderCache[0]).toBe(subtree)
          expect(container.querySelector(tag)).toBe(el)
          expect(el.shadowRoot!.querySelector('button')!.disabled).toBe(false)
        } finally {
          app.unmount()
          container.remove()
        }
      },
    )
  })

  test.each([
    [`<b>{{ i }}</b> <i>.</i>`, ['a .b .c .', 'c .b .a .', 'd .c .b .a .']],
    [
      `<b v-if="show">{{ i }}</b> <i>.</i>`,
      ['a .b .c .', 'c .b .a .', 'd .c .b .a .'],
    ],
    [
      `<b v-for="j in 2">{{ i }}</b> <i>.</i>`,
      ['aa .bb .cc .', 'cc .bb .aa .', 'dd .cc .bb .aa .'],
    ],
  ])(
    'keeps cached whitespace text in place when a keyed fragment moves: %s',
    async (item, [mounted, reversed, prepended]) => {
      const list = ref(['a', 'b', 'c'])
      const container = document.createElement('div')
      createApp({
        setup: () => ({ list, show: true }),
        template: `<template v-for="i in list" :key="i">${item}</template>`,
      }).mount(container)
      expect(container.textContent).toBe(mounted)

      list.value.reverse()
      await nextTick()
      expect(container.textContent).toBe(reversed)

      list.value.unshift('d')
      await nextTick()
      expect(container.textContent).toBe(prepended)
    },
  )

  test('keeps stringified static content in place when a keyed fragment moves', async () => {
    const list = ref(['a', 'b', 'c'])
    const render = compileToFunction(
      `<template v-for="i in list" :key="i">
        <b>{{ i }}</b>
        <i class="x">1</i>
        <i class="x">2</i>
        <i class="x">3</i>
        <i class="x">4</i>
        <i class="x">5</i>
      </template>`,
      { prefixIdentifiers: true },
    )
    expect(render.toString()).toContain('_createStaticVNode')
    const container = document.createElement('div')
    createApp({ setup: () => ({ list }), render }).mount(container)
    expect(container.textContent).toBe('a12345b12345c12345')

    list.value.reverse()
    await nextTick()
    expect(container.textContent).toBe('c12345b12345a12345')

    list.value.unshift('d')
    await nextTick()
    expect(container.textContent).toBe('d12345c12345b12345a12345')

    list.value = ['b', 'd']
    await nextTick()
    expect(container.textContent).toBe('b12345d12345')
  })
})
