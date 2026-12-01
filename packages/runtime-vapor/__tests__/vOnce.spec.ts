import {
  createApp,
  createCommentVNode,
  defineComponent,
  effect,
  h,
  nextTick,
  ref,
} from '@vue/runtime-dom'
import {
  createComponent,
  createPlainElement,
  createVaporApp,
  defineVaporCustomElement,
  renderEffect,
  vaporInteropPlugin,
  withOnce,
} from '../src'
import { compile, ifChain, renderParity } from './_utils'

// Works as a vdom function directive (mounted + updated with a binding) and
// as a vapor directive (a getter), so one definition serves both modes.
const vDir = (el: Element, b: any) => {
  if (typeof b === 'function') {
    renderEffect(() => el.setAttribute('data-v', b()))
  } else {
    el.setAttribute('data-v', b.value)
  }
}
const withDir = (template: string) =>
  `<script setup>const data = _data; const components = _components; const vDir = components.vDir</script>${template}`

// The input's `.value` after a programmatic model change, per mode.
async function inputValues(srcs: Record<string, string>): Promise<string[]> {
  const values: string[] = []
  await renderParity(
    srcs,
    () => ref({ text: 'a' }),
    async (data, root) => {
      data.value.text = 'b'
      await nextTick()
      values.push((root.querySelector('input') as HTMLInputElement).value)
    },
  )
  return values
}

describe('v-once', () => {
  describe('directive helpers inside a compiled v-once region', () => {
    test('v-show on an element and on a component', async () => {
      for (const App of [
        `<template><div v-show="data.show" v-once>x</div></template>`,
        `<template><components.Leaf v-show="data.show" v-once/></template>`,
      ]) {
        const { vdom, vapor } = await renderParity(
          { Leaf: `<template><div>x</div></template>`, App },
          () => ref({ show: true }),
          data => {
            data.value.show = false
          },
        )
        expect(vdom.after).toBe('<div>x</div>')
        expect(vapor.after).toBe(vdom.after)
      }
    })

    test('native v-model', async () => {
      expect(
        await inputValues({
          App: `<template><input v-model="data.text" v-once></template>`,
        }),
      ).toEqual(['a', 'a'])
    })

    test('custom directive', async () => {
      const { vdom, vapor } = await renderParity(
        {
          App: withDir(
            `<template><div v-dir="data.val" v-once>x</div></template>`,
          ),
        },
        () => ref({ val: 'a' }),
        data => {
          data.value.val = 'b'
        },
        { vDir },
      )
      expect(vdom.after).toBe('<div data-v="a">x</div>')
      expect(vapor.after).toBe(vdom.after)
    })

    test('the same helpers stay frozen inside <slot v-once> content', async () => {
      const Child = `<template><div><slot v-once/></div></template>`
      const show = await renderParity(
        {
          Child,
          App: `<template><components.Child><div v-show="data.show">x</div></components.Child></template>`,
        },
        () => ref({ show: true }),
        data => {
          data.value.show = false
        },
      )
      expect(show.vdom.after).toBe('<div><div>x</div></div>')
      expect(show.vapor.after).toBe('<div><div>x</div><!--slot--></div>')

      const dir = await renderParity(
        {
          Child,
          App: withDir(
            `<template><components.Child><div v-dir="data.val">x</div></components.Child></template>`,
          ),
        },
        () => ref({ val: 'a' }),
        data => {
          data.value.val = 'b'
        },
        { vDir },
      )
      expect(dir.vdom.after).toBe('<div><div data-v="a">x</div></div>')
      expect(dir.vapor.after).toBe(
        '<div><div data-v="a">x</div><!--slot--></div>',
      )

      expect(
        await inputValues({
          Child,
          App: `<template><components.Child><input v-model="data.text"></components.Child></template>`,
        }),
      ).toEqual(['a', 'a'])
    })
  })

  describe('slot content of a v-once component', () => {
    const Child = `<script setup>import { ref } from 'vue'; const data = _data; const n = ref(0); data.value.bump = () => n.value++</script><template><div>{{ n }}<slot :n="n"/></div></template>`

    test('stays live for parent state (the child re-runs it)', async () => {
      const { vdom, vapor } = await renderParity(
        {
          Child,
          App: `<template><components.Child v-once><span>{{ data.msg }}</span></components.Child></template>`,
        },
        () => ref({ msg: 'a' }),
        data => {
          data.value.msg = 'b'
        },
      )
      expect(vdom.text).toBe('0b')
      expect(vapor.text).toBe(vdom.text)
    })

    test('stays live for child-driven scoped slot props', async () => {
      const { vdom, vapor } = await renderParity(
        {
          Child,
          App: `<template><components.Child v-once><template #default="{ n }"><span>{{ n }}</span></template></components.Child></template>`,
        },
        () => ref({}),
        data => data.value.bump(),
      )
      expect(vdom.text).toBe('11')
      expect(vapor.text).toBe(vdom.text)
    })

    test('props stay frozen while the slot content is live', async () => {
      const { vdom, vapor } = await renderParity(
        {
          Leaf: `<script setup>const props = defineProps(['label']); const data = _data; </script><template><div>{{ props.label }}<slot/></div></template>`,
          App: `<template><components.Leaf v-once :label="data.msg"><i>{{ data.msg }}</i></components.Leaf></template>`,
        },
        () => ref({ msg: 'a' }),
        data => {
          data.value.msg = 'b'
        },
      )
      expect(vdom.text).toBe('ab')
      expect(vapor.text).toBe(vdom.text)
    })

    test('the slot set stays frozen', async () => {
      const { vdom, vapor } = await renderParity(
        {
          Named: `<template><div><slot name="b"/></div></template>`,
          App: `<template><components.Named v-once><template v-for="n in data.names" #[n]>{{ n }}</template></components.Named></template>`,
        },
        () => ref({ names: ['a'] }),
        data => {
          data.value.names = ['a', 'b']
        },
      )
      expect(vdom.text).toBe('')
      expect(vapor.text).toBe(vdom.text)
    })
  })

  // the text after every step for a chain with `v-once` on one branch; 10
  // `v-else-if` compile to nested createIf, 11 to one createIfChain
  async function chainWithOnce(elseIfs: number, oncePos: number) {
    const out = {} as Record<string, string[]>
    await renderParity(
      {
        App: `<template>${ifChain(
          (i, dir) =>
            `<p ${dir}${i === oncePos ? ' v-once' : ''}>${i}:{{ data.msg }}</p>`,
          { elseIfs },
        )}</template>`,
      },
      () => ref({ k: 5, msg: 'a' }),
      async (data, root, mode) => {
        const log = (out[mode] = [root.textContent!])
        for (const step of [{ k: 6 }, { msg: 'b' }]) {
          Object.assign(data.value, step)
          await nextTick()
          log.push(root.textContent!)
        }
      },
    )
    expect(out.vapor).toEqual(out.vdom)
    return out.vapor
  }

  test.each([10, 11])(
    'v-once on the head of a chain with %i v-else-if freezes the whole chain',
    async elseIfs => {
      expect(await chainWithOnce(elseIfs, 0)).toEqual(['5:a', '5:a', '5:a'])
    },
  )

  test.each([10, 11])(
    'v-once on a v-else-if of a chain with %i v-else-if is dropped',
    async elseIfs => {
      expect(await chainWithOnce(elseIfs, 5)).toEqual(['5:a', '6:a', '6:b'])
    },
  )

  test('v-once on v-else is dropped', async () => {
    const { vdom, vapor } = await renderParity(
      {
        App: `<template><p v-if="data.a">A</p><p v-else v-once>{{ data.msg }}</p></template>`,
      },
      () => ref({ a: false, msg: 'x' }),
      data => {
        data.value.msg = 'y'
      },
    )
    expect(vdom.text).toBe('y')
    expect(vapor.text).toBe(vdom.text)
  })

  // vdom caches the v-once vnode per component instance (`_cache[i]`) and
  // drops v-once where nothing can be cached. Vapor freezes per creation
  // instead; these cells pin that on purpose, with the vdom result recorded.
  describe('intentionally not aligned with vdom', () => {
    test('v-once inside v-for freezes each row separately', async () => {
      const { vdom, vapor } = await renderParity(
        {
          App: `<template><div v-for="i in data.list" :key="i"><span v-once>{{ i }}</span></div></template>`,
        },
        () => ref({ list: [1, 2] }),
        data => {
          data.value.list = [1, 2, 3]
        },
      )
      expect(vdom.text).toBe('111')
      expect(vapor.text).toBe('123')
    })

    test('v-once on a slot template freezes that slot', async () => {
      const { vdom, vapor } = await renderParity(
        {
          Child: `<template><div><slot/></div></template>`,
          App: `<template><components.Child><template #default v-once><span>{{ data.msg }}</span></template></components.Child></template>`,
        },
        () => ref({ msg: 'a' }),
        data => {
          data.value.msg = 'b'
        },
      )
      expect(vdom.text).toBe('b')
      expect(vapor.text).toBe('a')
    })

    test('fallthrough attrs onto a v-once single root stay frozen', async () => {
      const { vdom, vapor } = await renderParity(
        {
          Leaf: `<template><div>leaf</div></template>`,
          Wrapper: `<template><components.Leaf v-once/></template>`,
          App: `<template><components.Wrapper :class="data.cls"/></template>`,
        },
        () => ref({ cls: 'a' }),
        data => {
          data.value.cls = 'b'
        },
      )
      expect(vdom.after).toBe('<div class="b">leaf</div>')
      expect(vapor.after).toBe('<div class="a">leaf</div>')
    })

    test('event handlers read the current binding', async () => {
      const calls: string[] = []
      await renderParity(
        {
          App: `<template><button v-once @click="data.fn">x</button></template>`,
        },
        () => ref({ fn: () => calls.push('old') }),
        async (data, root) => {
          data.value.fn = () => calls.push('new')
          await nextTick()
          ;(root.querySelector('button') as HTMLButtonElement).click()
        },
      )
      expect(calls).toEqual(['old', 'new'])
    })
  })

  test('checkbox model and value remain frozen', async () => {
    await renderParity(
      {
        App: `<template><div><input v-once type="checkbox" v-model="data.selected" :value="data.value">{{ data.value }}</div></template>`,
      },
      () => ref({ value: 1, selected: [1] }),
      async (data, root) => {
        const input = root.querySelector('input')!
        expect(input.checked).toBe(true)
        data.value.value = 2
        data.value.selected = []
        await nextTick()
        expect(input.value).toBe('1')
        expect(input.checked).toBe(true)
      },
    )
  })

  describe('untracked reads inside outer effects', () => {
    const Child = `<script setup>
      import { onMounted, onUnmounted } from 'vue'
      const data = _data
      onMounted(() => data.value.mounts++)
      onUnmounted(() => data.value.unmounts++)
    </script><template><i>child</i></template>`

    function withTeleportTarget(fn: (target: HTMLDivElement) => Promise<void>) {
      return async () => {
        const target = document.createElement('div')
        document.body.appendChild(target)
        try {
          await fn(target)
        } finally {
          target.remove()
        }
      }
    }

    test(
      'Teleport with v-once interpolation, multi-binding, and dynamic :ref does not remount sibling',
      withTeleportTarget(async target => {
        const counts = {} as Record<
          string,
          { mounts: number; unmounts: number; html: string }
        >
        await renderParity(
          {
            Child,
            App: `<template><Teleport :to="data.target"><div v-once :id="data.id" :class="data.cls" :ref="data.onEl">{{ data.count }}</div><components.Child /></Teleport></template>`,
          },
          () =>
            ref({
              target,
              count: 1,
              id: 'a',
              cls: 'c1',
              onEl: () => {},
              mounts: 0,
              unmounts: 0,
            }),
          async (data, _root, mode) => {
            expect(data.value.mounts).toBe(1)
            data.value.count = 2
            data.value.id = 'b'
            data.value.cls = 'c2'
            data.value.onEl = () => {}
            await nextTick()
            counts[mode] = {
              mounts: data.value.mounts,
              unmounts: data.value.unmounts,
              html: target.textContent!,
            }
          },
        )
        expect(counts.vapor.mounts).toBe(1)
        expect(counts.vapor.unmounts).toBe(0)
        expect(counts.vapor.html).toBe('1child')
        expect(counts.vapor).toEqual(counts.vdom)
      }),
    )

    test(
      'Teleport with v-if v-once does not remount sibling',
      withTeleportTarget(async target => {
        const counts = {} as Record<
          string,
          { mounts: number; unmounts: number; text: string }
        >
        await renderParity(
          {
            Child,
            App: `<template><Teleport :to="data.target"><div v-if="data.show" v-once>yes:{{ data.msg }}</div><div v-else>no</div><components.Child /></Teleport></template>`,
          },
          () =>
            ref({
              target,
              show: true,
              msg: 'a',
              mounts: 0,
              unmounts: 0,
            }),
          async (data, _root, mode) => {
            expect(data.value.mounts).toBe(1)
            data.value.show = false
            data.value.msg = 'b'
            await nextTick()
            counts[mode] = {
              mounts: data.value.mounts,
              unmounts: data.value.unmounts,
              text: target.textContent!,
            }
          },
        )
        expect(counts.vapor).toEqual({
          mounts: 1,
          unmounts: 0,
          text: 'yes:achild',
        })
        expect(counts.vapor).toEqual(counts.vdom)
      }),
    )

    test(
      'Teleport with 11-branch v-else-if chain (createIfChain) and v-once does not remount sibling',
      withTeleportTarget(async target => {
        const counts = {} as Record<
          string,
          { mounts: number; unmounts: number; text: string }
        >
        await renderParity(
          {
            Child,
            App: `<template><Teleport :to="data.target">${ifChain(
              (i, dir) =>
                `<p ${dir}${i === 0 ? ' v-once' : ''}>${i}:{{ data.msg }}</p>`,
              { elseIfs: 11 },
            )}<components.Child /></Teleport></template>`,
          },
          () =>
            ref({
              target,
              k: 5,
              msg: 'a',
              mounts: 0,
              unmounts: 0,
            }),
          async (data, _root, mode) => {
            expect(data.value.mounts).toBe(1)
            data.value.k = 6
            data.value.msg = 'b'
            await nextTick()
            counts[mode] = {
              mounts: data.value.mounts,
              unmounts: data.value.unmounts,
              text: target.textContent!,
            }
          },
        )
        expect(counts.vapor).toEqual({
          mounts: 1,
          unmounts: 0,
          text: '5:achild',
        })
        expect(counts.vapor).toEqual(counts.vdom)
      }),
    )

    test(
      'Teleport with v-for v-once does not remount sibling',
      withTeleportTarget(async target => {
        const counts = {} as Record<
          string,
          { mounts: number; unmounts: number; text: string }
        >
        await renderParity(
          {
            Child,
            App: `<template><Teleport :to="data.target"><div v-for="i in data.list" :key="i" v-once>{{ i }}</div><components.Child /></Teleport></template>`,
          },
          () =>
            ref({
              target,
              list: [1, 2],
              mounts: 0,
              unmounts: 0,
            }),
          async (data, _root, mode) => {
            expect(data.value.mounts).toBe(1)
            data.value.list = [3, 4, 5]
            await nextTick()
            counts[mode] = {
              mounts: data.value.mounts,
              unmounts: data.value.unmounts,
              text: target.textContent!,
            }
          },
        )
        expect(counts.vapor).toEqual({
          mounts: 1,
          unmounts: 0,
          text: '12child',
        })
        expect(counts.vapor).toEqual(counts.vdom)
      }),
    )

    test(
      'Teleport with dynamic and static <component v-once> does not remount sibling',
      withTeleportTarget(async target => {
        const counts = {} as Record<
          string,
          { mounts: number; unmounts: number; html: string }
        >
        await renderParity(
          {
            Child,
            App: `<template><Teleport :to="data.target"><component :is="data.tag" v-once>dyn</component><component is="div" :id="data.id" v-once>plain</component><components.Child /></Teleport></template>`,
          },
          () =>
            ref({
              target,
              tag: 'span',
              id: 'a',
              mounts: 0,
              unmounts: 0,
            }),
          async (data, _root, mode) => {
            expect(data.value.mounts).toBe(1)
            data.value.tag = 'p'
            data.value.id = 'b'
            await nextTick()
            counts[mode] = {
              mounts: data.value.mounts,
              unmounts: data.value.unmounts,
              html: `${target.querySelector('span')?.textContent}|${target.querySelector('#a')?.textContent}`,
            }
          },
        )
        expect(counts.vapor).toEqual({
          mounts: 1,
          unmounts: 0,
          html: 'dyn|plain',
        })
        expect(counts.vapor).toEqual(counts.vdom)
      }),
    )

    test(
      'Teleport with <Comp :label v-once> and keyed once component/plain element with KeepAlive enabled does not leak',
      withTeleportTarget(async target => {
        const counts = {} as Record<
          string,
          { mounts: number; unmounts: number; text: string }
        >
        await renderParity(
          {
            Leaf: `<script setup>const props = defineProps(['label'])</script><template><span>{{ props.label }}</span></template>`,
            Child,
            App: `<template><KeepAlive><div /></KeepAlive><Teleport :to="data.target"><components.Leaf :label="data.label" :key="data.k1" v-once /><component is="div" :key="data.k2" v-once>plain</component><components.Child /></Teleport></template>`,
          },
          () =>
            ref({
              target,
              label: 'L1',
              k1: 1,
              k2: 1,
              mounts: 0,
              unmounts: 0,
            }),
          async (data, _root, mode) => {
            expect(data.value.mounts).toBe(1)
            data.value.label = 'L2'
            data.value.k1 = 2
            data.value.k2 = 2
            await nextTick()
            counts[mode] = {
              mounts: data.value.mounts,
              unmounts: data.value.unmounts,
              text: target.textContent!,
            }
          },
        )
        expect(counts.vapor).toEqual({
          mounts: 1,
          unmounts: 0,
          text: 'L1plainchild',
        })
        expect(counts.vapor).toEqual(counts.vdom)

        // Direct runtime check: reactive rawProps.key getter with once=true
        // when KeepAlive is enabled must not track into an enclosing effect.
        const k1 = ref(1)
        const k2 = ref(1)
        const PlainComp = {
          __vapor: true,
          setup: () => document.createTextNode(''),
        }
        let runs = 0
        const runner = effect(() => {
          runs++
          createComponent(
            PlainComp as any,
            { key: () => k1.value },
            null,
            false,
            true,
          )
          createPlainElement('div', { key: () => k2.value }, null, false, true)
        })
        expect(runs).toBe(1)
        k1.value++
        k2.value++
        expect(runs).toBe(1)
        runner.effect.stop()
      }),
    )

    test(
      'Teleport with v-show, select v-model, and custom directive under v-once does not remount sibling',
      withTeleportTarget(async target => {
        const counts = {} as Record<
          string,
          { mounts: number; unmounts: number; val: string; dir: string | null }
        >
        await renderParity(
          {
            Child,
            App: withDir(
              `<template><Teleport :to="data.target"><div v-show="data.show" v-once>s</div><select v-model="data.sel" v-once><option value="a">a</option><option value="b">b</option></select><div v-dir="data.val" v-once>d</div><components.Child /></Teleport></template>`,
            ),
          },
          () =>
            ref({
              target,
              show: true,
              sel: 'a',
              val: 'v1',
              mounts: 0,
              unmounts: 0,
            }),
          async (data, _root, mode) => {
            expect(data.value.mounts).toBe(1)
            data.value.show = false
            data.value.sel = 'b'
            data.value.val = 'v2'
            await nextTick()
            counts[mode] = {
              mounts: data.value.mounts,
              unmounts: data.value.unmounts,
              val: (target.querySelector('select') as HTMLSelectElement).value,
              dir:
                target.querySelector('[data-v]')?.getAttribute('data-v') ??
                null,
            }
          },
          { vDir },
        )
        expect(counts.vapor).toEqual({
          mounts: 1,
          unmounts: 0,
          val: 'a',
          dir: 'v1',
        })
        expect(counts.vapor).toEqual(counts.vdom)
      }),
    )

    test(
      'Teleport with <slot :name :val v-once> does not remount sibling',
      withTeleportTarget(async target => {
        const counts = {} as Record<
          string,
          { mounts: number; unmounts: number; text: string }
        >
        await renderParity(
          {
            Child,
            Host: `<template><Teleport :to="data.target"><slot :name="data.name" :val="data.count" v-once /><components.Child /></Teleport></template>`,
            App: `<template><components.Host><template #a="{ val }">A:{{ val }}</template><template #b="{ val }">B:{{ val }}</template></components.Host></template>`,
          },
          () =>
            ref({
              target,
              name: 'a',
              count: 1,
              mounts: 0,
              unmounts: 0,
            }),
          async (data, _root, mode) => {
            expect(data.value.mounts).toBe(1)
            data.value.name = 'b'
            data.value.count = 2
            await nextTick()
            counts[mode] = {
              mounts: data.value.mounts,
              unmounts: data.value.unmounts,
              text: target.textContent!,
            }
          },
        )
        expect(counts.vapor).toEqual({
          mounts: 1,
          unmounts: 0,
          text: 'A:1child',
        })
        expect(counts.vapor).toEqual(counts.vdom)
      }),
    )

    test('withOnce pauses tracking inside outer and nested effects', () => {
      const count = ref(0)
      let outerRuns = 0
      const stop1 = effect(() => {
        outerRuns++
        withOnce(() => {
          void count.value
        })
      })
      expect(outerRuns).toBe(1)
      count.value++
      expect(outerRuns).toBe(1)
      stop1.effect.stop()

      let innerRuns = 0
      let innerRunner: ReturnType<typeof effect> | undefined
      withOnce(() => {
        innerRunner = effect(() => {
          innerRuns++
          withOnce(() => {
            void count.value
          })
        })
      })
      expect(innerRuns).toBe(1)
      count.value++
      expect(innerRuns).toBe(1)
      innerRunner!.effect.stop()
    })

    test('VDOM child rendering Vapor slot with v-once does not re-render on mutation', async () => {
      const count = ref(0)
      let vdomRenders = 0
      const VdomChild = defineComponent({
        setup(_props, { slots }) {
          return () => {
            vdomRenders++
            return h('div', slots.default?.())
          }
        },
      })
      const App = compile(
        `<script setup vapor>const data = _data; const components = _components</script><template><components.VdomChild><div v-once>{{ data.count }}</div></components.VdomChild></template>`,
        ref({ count }),
        { VdomChild },
        { vapor: true },
      )
      const root = document.createElement('div')
      const app = createVaporApp(App)
      app.use(vaporInteropPlugin).mount(root)
      expect(vdomRenders).toBe(1)
      expect(root.textContent).toBe('0')
      count.value++
      await nextTick()
      expect(vdomRenders).toBe(1)
      expect(root.textContent).toBe('0')
      app.unmount()
    })

    test(
      'VDOM parent passing reactive slot into Vapor child <Teleport><slot v-once /></Teleport> does not remount sibling',
      withTeleportTarget(async target => {
        const vdomRef = ref('v1')
        const data = ref({ target, count: 1, mounts: 0, unmounts: 0 })
        const VaporSibling = compile(
          `<script setup vapor>
            import { onMounted, onUnmounted } from 'vue'
            const data = _data
            onMounted(() => data.value.mounts++)
            onUnmounted(() => data.value.unmounts++)
          </script><template><i>child</i></template>`,
          data,
          {},
          { vapor: true },
        )
        const VaporChild = compile(
          `<script setup vapor>const data = _data; const components = _components</script><template><Teleport :to="data.target"><slot :val="data.count" v-once /><components.VaporSibling /></Teleport></template>`,
          data,
          { VaporSibling },
          { vapor: true },
        )
        const VdomParent = defineComponent({
          setup() {
            return () =>
              h(VaporChild, null, {
                default: ({ val }: { val: number }) =>
                  h('span', `${vdomRef.value}:${val}`),
              })
          },
        })
        const root = document.createElement('div')
        const app = createApp(VdomParent)
        app.use(vaporInteropPlugin).mount(root)
        expect(data.value.mounts).toBe(1)
        expect(data.value.unmounts).toBe(0)
        expect(target.textContent).toBe('v1:1child')

        vdomRef.value = 'v2'
        data.value.count = 2
        await nextTick()
        expect(data.value.mounts).toBe(1)
        expect(data.value.unmounts).toBe(0)
        expect(target.textContent).toBe('v1:1child')
        app.unmount()
      }),
    )

    test('withOnce and renderEffect restore activeSub and inOnce on throw', async () => {
      const untracked = ref(0)
      const tracked = ref(0)
      let outerRuns = 0
      const stop1 = effect(() => {
        outerRuns++
        try {
          withOnce(() => {
            void untracked.value
            throw new Error('boom')
          })
        } catch {}
        void tracked.value
      })
      expect(outerRuns).toBe(1)
      untracked.value++
      expect(outerRuns).toBe(1)
      tracked.value++
      expect(outerRuns).toBe(2)
      stop1.effect.stop()

      // inOnce must be restored to false so subsequent renderEffect is reactive
      const live = ref(0)
      let liveRuns = 0
      renderEffect(() => {
        liveRuns++
        void live.value
      })
      expect(liveRuns).toBe(1)
      live.value++
      await nextTick()
      expect(liveRuns).toBe(2)

      // renderEffect throwing while inOnce is true must restore activeSub
      const innerUntracked = ref(0)
      const innerTracked = ref(0)
      let innerRuns = 0
      let innerRunner: ReturnType<typeof effect> | undefined
      withOnce(() => {
        innerRunner = effect(() => {
          innerRuns++
          try {
            renderEffect(() => {
              void innerUntracked.value
              throw new Error('boom2')
            })
          } catch {}
          void innerTracked.value
        })
      })
      expect(innerRuns).toBe(1)
      innerUntracked.value++
      expect(innerRuns).toBe(1)
      innerTracked.value++
      expect(innerRuns).toBe(2)
      innerRunner!.effect.stop()
    })

    test(
      'Teleport with empty slot falling back to v-once content does not remount sibling',
      withTeleportTarget(async target => {
        const counts = {} as Record<
          string,
          { mounts: number; unmounts: number; text: string }
        >
        await renderParity(
          {
            Child,
            SlotHost: `<template><Teleport :to="data.target"><slot><div v-once>{{ data.count }}</div></slot><components.Child /></Teleport></template>`,
            App: `<template><components.SlotHost><span v-if="false" /></components.SlotHost></template>`,
          },
          () =>
            ref({
              target,
              count: 1,
              mounts: 0,
              unmounts: 0,
            }),
          async (data, _root, mode) => {
            expect(data.value.mounts).toBe(1)
            expect(target.textContent).toBe('1child')
            data.value.count = 2
            await nextTick()
            counts[mode] = {
              mounts: data.value.mounts,
              unmounts: data.value.unmounts,
              text: target.textContent!,
            }
          },
        )
        expect(counts.vapor).toEqual({
          mounts: 1,
          unmounts: 0,
          text: '1child',
        })
        expect(counts.vapor).toEqual(counts.vdom)
      }),
    )

    test('dynamic <slot :name> with unstable empty slot and v-once fallback does not re-run slot effect', async () => {
      let nameReads = 0
      const data = ref({
        slotName: 'a',
        count: 1,
        getSlotName() {
          nameReads++
          return data.value.slotName
        },
      })
      const SlotHost = compile(
        `<script setup vapor>const data = _data</script><template><slot :name="data.getSlotName()"><div v-once>{{ data.count }}</div></slot></template>`,
        data,
        {},
        { vapor: true },
      )
      const App = compile(
        `<script setup vapor>const components = _components</script><template><components.SlotHost><template #a><span v-if="false" /></template></components.SlotHost></template>`,
        data,
        { SlotHost },
        { vapor: true },
      )
      const root = document.createElement('div')
      const app = createVaporApp(App)
      app.mount(root)
      expect(nameReads).toBe(1)
      expect(root.textContent).toBe('1')

      data.value.count = 2
      await nextTick()
      expect(nameReads).toBe(1)
      expect(root.textContent).toBe('1')
      app.unmount()
    })

    test('VDOM parent passing empty slot to Vapor child with v-once fallback does not re-run slot effect', async () => {
      const count = ref(1)
      let slotCalls = 0
      const VaporChild = compile(
        `<script setup vapor>const data = _data</script><template><slot><div v-once>{{ data.count }}</div></slot></template>`,
        ref({ count }),
        {},
        { vapor: true },
      )
      const VdomParent = defineComponent({
        setup() {
          return () =>
            h(VaporChild, null, {
              default: () => {
                slotCalls++
                return [createCommentVNode('v-if')]
              },
            })
        },
      })
      const root = document.createElement('div')
      const app = createApp(VdomParent)
      app.use(vaporInteropPlugin).mount(root)
      expect(slotCalls).toBe(1)
      expect(root.textContent).toBe('1')

      count.value = 2
      await nextTick()
      expect(slotCalls).toBe(1)
      expect(root.textContent).toBe('1')
      app.unmount()
    })

    test(
      'custom element <slot> with v-once fallback inside Teleport does not remount sibling',
      withTeleportTarget(async target => {
        const data = ref({ target, count: 1, mounts: 0, unmounts: 0 })
        const VaporSibling = compile(
          `<script setup vapor>
            import { onMounted, onUnmounted } from 'vue'
            const data = _data
            onMounted(() => data.value.mounts++)
            onUnmounted(() => data.value.unmounts++)
          </script><template><i>child</i></template>`,
          data,
          {},
          { vapor: true },
        )
        const CeComp = compile(
          `<script setup vapor>const data = _data; const components = _components</script><template><Teleport :to="data.target"><slot><div v-once>{{ data.count }}</div></slot><components.VaporSibling /></Teleport></template>`,
          data,
          { VaporSibling },
          { vapor: true },
        )
        const tag = 'v-once-ce-slot-fallback'
        if (!customElements.get(tag)) {
          customElements.define(tag, defineVaporCustomElement(CeComp))
        }
        const host = document.createElement(tag)
        document.body.appendChild(host)
        try {
          expect(data.value.mounts).toBe(1)
          expect(data.value.unmounts).toBe(0)
          expect(target.textContent).toBe('1child')

          data.value.count = 2
          await nextTick()
          expect(data.value.mounts).toBe(1)
          expect(data.value.unmounts).toBe(0)
          expect(target.textContent).toBe('1child')
        } finally {
          host.remove()
        }
      }),
    )

    test(
      'Teleport with v-once dynamic event listener does not warn or remount sibling',
      withTeleportTarget(async target => {
        const counts = {} as Record<
          string,
          { mounts: number; unmounts: number; clicks: number }
        >
        await renderParity(
          {
            Child,
            App: `<template><Teleport :to="data.target"><button v-once @[data.evt]="data.onEvt">btn</button><components.Child /></Teleport></template>`,
          },
          () => {
            const state = ref({
              target,
              evt: 'click',
              clicks: 0,
              mounts: 0,
              unmounts: 0,
              onEvt() {
                state.value.clicks++
              },
            })
            return state
          },
          async (data, _root, mode) => {
            expect(data.value.mounts).toBe(1)
            const btn = target.querySelector('button')!
            btn.dispatchEvent(new Event('click'))
            expect(data.value.clicks).toBe(1)

            data.value.evt = 'dblclick'
            await nextTick()
            btn.dispatchEvent(new Event('dblclick'))
            btn.dispatchEvent(new Event('click'))
            counts[mode] = {
              mounts: data.value.mounts,
              unmounts: data.value.unmounts,
              clicks: data.value.clicks,
            }
          },
        )
        expect(counts.vapor).toEqual({
          mounts: 1,
          unmounts: 0,
          clicks: 2,
        })
        expect(counts.vapor).toEqual(counts.vdom)
      }),
    )
  })
})
