import {
  VaporKeepAlive,
  VaporTransition,
  createComponent,
  createIf,
  defineVaporComponent,
  insert,
  renderEffect,
  template,
  // @ts-expect-error
  withDirectives,
} from '../src'
import { nextTick, ref } from '@vue/runtime-dom'
import { VaporComponentFlags, VaporIfFlags } from '@vue/shared'
import type { Mock } from 'vite-plus/test'
import { compile, ifChain, ifFlags, makeRender, renderParity } from './_utils'
import { setElementText } from '../src/dom/prop'
import type { DynamicFragment } from '../src/fragment'
import type { TransitionBlock } from '../src/block'

const define = makeRender()

describe('createIf', () => {
  test('basic', async () => {
    // mock this template:
    //  <div>
    //    <p v-if="counter">{{counter}}</p>
    //    <p v-else>zero</p>
    //  </div>

    let spyIfFn: Mock<() => Node>
    let spyElseFn: Mock<() => Node>
    const count = ref(0)

    const spyConditionFn = vi.fn(() => (count.value ? 0 : 1))

    // templates can be reused through caching.
    const t0 = template('<div></div>')
    const t1 = template('<p></p>')
    const t2 = template('<p>zero</p>')

    const { host } = define(() => {
      const n0 = t0()
      spyIfFn = vi.fn(() => {
        const n2 = t1()
        renderEffect(() => {
          setElementText(n2, count.value)
        })
        return n2
      })
      spyElseFn = vi.fn(() => {
        const n4 = t2()
        return n4
      })

      insert(
        createIf(
          spyConditionFn,
          i => (i === 0 ? spyIfFn() : spyElseFn()),
          VaporIfFlags.CHAIN,
        ),
        n0 as any as ParentNode,
      )
      return n0
    }).render()

    expect(host.innerHTML).toBe('<div><p>zero</p></div>')
    expect(spyConditionFn).toHaveBeenCalledTimes(1)
    expect(spyIfFn!).toHaveBeenCalledTimes(0)
    expect(spyElseFn!).toHaveBeenCalledTimes(1)

    count.value++
    await nextTick()
    expect(host.innerHTML).toBe('<div><p>1</p><!--if--></div>')
    expect(spyConditionFn).toHaveBeenCalledTimes(2)
    expect(spyIfFn!).toHaveBeenCalledTimes(1)
    expect(spyElseFn!).toHaveBeenCalledTimes(1)

    count.value++
    await nextTick()
    expect(host.innerHTML).toBe('<div><p>2</p><!--if--></div>')
    expect(spyConditionFn).toHaveBeenCalledTimes(3)
    expect(spyIfFn!).toHaveBeenCalledTimes(1)
    expect(spyElseFn!).toHaveBeenCalledTimes(1)

    count.value = 0
    await nextTick()
    expect(host.innerHTML).toBe('<div><p>zero</p><!--if--></div>')
    expect(spyConditionFn).toHaveBeenCalledTimes(4)
    expect(spyIfFn!).toHaveBeenCalledTimes(1)
    expect(spyElseFn!).toHaveBeenCalledTimes(2)
  })

  test('should handle nested template', async () => {
    // mock this template:
    //  <template v-if="ok1">
    //    Hello <template v-if="ok2">Vapor</template>
    //  </template>

    const ok1 = ref(true)
    const ok2 = ref(true)

    const t0 = template('Vapor')
    const t1 = template('Hello ')
    const { host } = define(() => {
      const n1 = createIf(
        () => ok1.value,
        () => {
          const n2 = t1()
          const n3 = createIf(
            () => ok2.value,
            () => {
              const n4 = t0()
              return n4
            },
          )
          return [n2, n3]
        },
      )
      return n1
    }).render()

    expect(host.innerHTML).toBe('Hello Vapor')

    ok1.value = false
    await nextTick()
    expect(host.innerHTML).toBe('<!--if-->')

    ok1.value = true
    await nextTick()
    expect(host.innerHTML).toBe('Hello Vapor<!--if-->')

    ok2.value = false
    await nextTick()
    expect(host.innerHTML).toBe('Hello <!--if--><!--if-->')

    ok1.value = false
    await nextTick()
    expect(host.innerHTML).toBe('<!--if-->')
  })

  test('should not mount stale nested branch when parent if becomes false', async () => {
    const data = ref<{
      nodes: string[] | null
      plainText: string | null
    }>({
      nodes: ['foo'],
      plainText: 'foo',
    })
    const childSetup = vi.fn()
    const Child = defineVaporComponent({
      props: {
        nodes: { type: Array, required: true },
      },
      setup() {
        childSetup()
        return template('<div>child</div>')()
      },
    })
    const App = compile(
      `<script setup vapor>
        const data = _data
        const Child = _components.Child
      </script>
      <template>
        <template v-if="data.nodes">
          <span v-if="data.plainText !== null">{{ data.plainText }}</span>
          <Child v-else :nodes="data.nodes" />
        </template>
      </template>`,
      data,
      { Child },
    )

    const { host } = define(App).render()

    expect(host.innerHTML).toBe('<span>foo</span>')
    expect(childSetup).not.toHaveBeenCalled()

    data.value.plainText = null
    data.value.nodes = null
    await nextTick()

    expect(host.innerHTML).toBe('<!--if-->')
    expect(childSetup).not.toHaveBeenCalled()
    expect(`type check failed for prop "nodes"`).not.toHaveBeenWarned()
  })

  test('with v-once', async () => {
    const toggle = ref(false)
    const { html } = define({
      setup() {
        return createIf(
          () => (toggle.value ? 0 : 1),
          i => (i === 0 ? template('<p>foo</p>')() : template('<p>bar</p>')()),
          VaporIfFlags.ONCE | VaporIfFlags.CHAIN,
        )
      },
    }).render()

    expect(html()).toBe('<p>bar</p>')

    toggle.value = true
    await nextTick()
    // should not change
    expect(html()).toBe('<p>bar</p>')
  })

  test('should trigger fragment updated hook when branch becomes empty', async () => {
    const show = ref(true)
    const onUpdated = vi.fn()
    let frag!: DynamicFragment

    const { host } = define(() => {
      frag = createIf(
        () => show.value,
        () => template('<div>foo</div>')(),
      ) as DynamicFragment
      frag.u = [onUpdated]
      return frag
    }).render()

    expect(host.innerHTML).toBe('<div>foo</div>')

    show.value = false
    await nextTick()
    expect(host.innerHTML).toBe('<!--if-->')
    expect(onUpdated).toHaveBeenCalledTimes(1)
    expect(onUpdated).toHaveBeenLastCalledWith([])

    show.value = true
    await nextTick()
    expect(host.innerHTML).toBe('<div>foo</div><!--if-->')
    expect(onUpdated).toHaveBeenCalledTimes(2)
  })

  test('should skip branch scope for compiler-proven static single-root branch', async () => {
    const show = ref(true)
    const t0 = template('<div>foo</div>')
    let frag!: DynamicFragment

    const { host } = define(() => {
      frag = createIf(
        () => show.value,
        () => t0(),
        0,
        1,
      ) as DynamicFragment
      return frag
    }).render()

    expect(host.innerHTML).toBe('<div>foo</div>')
    expect(frag.scope).toBeUndefined()

    show.value = false
    await nextTick()
    expect(host.innerHTML).toBe('<!--if-->')
    expect(frag.scope).toBeUndefined()

    show.value = true
    await nextTick()
    expect(host.innerHTML).toBe('<div>foo</div><!--if-->')
    expect(frag.scope).toBeUndefined()
  })

  test('should keep branch scope for no-scope branch with fallthrough attrs', async () => {
    const show = ref(true)
    const id = ref('a')
    const t0 = template('<div>foo</div>')
    let frag!: DynamicFragment
    const Child = defineVaporComponent({
      setup() {
        return (frag = createIf(
          () => show.value,
          () => t0(),
          0,
          1,
        ) as DynamicFragment)
      },
    })

    const { host } = define(() =>
      createComponent(
        Child,
        () => ({ id: id.value }),
        null,
        VaporComponentFlags.SINGLE_ROOT,
      ),
    ).render()

    expect(host.innerHTML).toBe('<div id="a">foo</div>')
    // branch-owned from the first render on: the no-scope branch gets a
    // retrofitted scope so the fallthrough effect dies with the branch
    expect(frag.scope).toBeDefined()
    expect((frag as any).attrs).toBeUndefined()
    expect((frag as any).fallthrough).toBeTruthy()

    id.value = 'b'
    await nextTick()
    expect(host.innerHTML).toBe('<div id="b">foo</div>')

    show.value = false
    await nextTick()
    expect(host.innerHTML).toBe('<!--if-->')

    show.value = true
    await nextTick()
    expect(host.innerHTML).toBe('<div id="b">foo</div><!--if-->')
    expect(frag.scope).toBeDefined()
  })

  test('should skip branch scope for compiler-proven static multi-root branch', async () => {
    const show = ref(true)
    const t0 = template('<div>foo</div>')
    const t1 = template('<p>bar</p>')
    let frag!: DynamicFragment

    const { host } = define(() => {
      frag = createIf(
        () => show.value,
        () => [t0(), t1()],
        0,
        1,
        1,
      ) as DynamicFragment
      return frag
    }).render()

    expect(host.innerHTML).toBe('<div>foo</div><p>bar</p>')
    expect(frag.scope).toBeUndefined()

    show.value = false
    await nextTick()
    expect(host.innerHTML).toBe('<!--if-->')
    expect(frag.scope).toBeUndefined()
  })

  test('should replace no-scope static if and else branches', async () => {
    const show = ref(true)
    const t0 = template('<div>foo</div>')
    const t1 = template('<p>bar</p>')
    let frag!: DynamicFragment

    const { host } = define(() => {
      frag = createIf(
        () => (show.value ? 0 : 1),
        i => (i === 0 ? t0() : t1()),
        VaporIfFlags.CHAIN,
        3,
      ) as DynamicFragment
      return frag
    }).render()

    expect(host.innerHTML).toBe('<div>foo</div>')
    expect(frag.scope).toBeUndefined()

    show.value = false
    await nextTick()
    expect(host.innerHTML).toBe('<p>bar</p><!--if-->')
    expect(frag.scope).toBeUndefined()
  })

  test('should preserve no-scope pending branch during out-in transition', async () => {
    const show = ref(true)
    const onLeave = vi.fn((_: Element, done: () => void) => setTimeout(done, 0))
    const t0 = template('<div>foo</div>')
    const t1 = template('<p>bar</p>')
    let frag!: DynamicFragment

    const { host } = define(() =>
      createComponent(
        VaporTransition,
        () => ({ mode: 'out-in', onLeave: onLeave }),
        {
          default: () =>
            (frag = createIf(
              () => (show.value ? 0 : 1),
              i => (i === 0 ? t0() : t1()),
              ifFlags(VaporIfFlags.CHAIN, 0),
              3,
            ) as DynamicFragment),
        },
        VaporComponentFlags.SINGLE_ROOT,
      ),
    ).render()

    expect(host.innerHTML).toBe('<div>foo</div>')
    expect(frag.scope).toBeUndefined()

    show.value = false
    await nextTick()
    expect(host.textContent).toContain('foo')
    expect(host.textContent).not.toContain('bar')
    expect(onLeave).toHaveBeenCalledTimes(1)

    await new Promise(r => setTimeout(r, 0))
    await nextTick()
    expect(host.innerHTML).toContain('bar')
    expect(host.innerHTML).not.toContain('foo')
    expect(frag.scope).toBeUndefined()
  })

  test('should skip no-scope static branch under KeepAlive', async () => {
    const show = ref(false)
    const childSetup = vi.fn()
    const t0 = template('<p>static</p>')
    const t1 = template('<div>child</div>')
    const Child = defineVaporComponent({
      name: 'Child',
      setup() {
        childSetup()
        return t1()
      },
    })
    let frag!: DynamicFragment
    const flags = ifFlags(VaporIfFlags.CHAIN, 0)

    const { host } = define(() =>
      createComponent(VaporKeepAlive, null, {
        default: () =>
          (frag = createIf(
            () => (show.value ? 0 : 1),
            i => (i === 0 ? createComponent(Child) : t0()),
            flags,
            2,
          ) as DynamicFragment),
      }),
    ).render()

    expect(host.innerHTML).toBe('<p>static</p>')
    expect(frag.scope).toBeUndefined()

    show.value = true
    await nextTick()
    expect(host.innerHTML).toBe('<div>child</div><!--if-->')
    expect(frag.scope).toBeDefined()
    expect(childSetup).toHaveBeenCalledTimes(1)
    const componentScope = frag.scope

    show.value = false
    await nextTick()
    expect(host.innerHTML).toBe('<p>static</p><!--if-->')
    expect(frag.scope).toBeUndefined()

    show.value = true
    await nextTick()
    expect(host.innerHTML).toBe('<div>child</div><!--if-->')
    expect(frag.scope).toBeDefined()
    expect(frag.scope).not.toBe(componentScope)
    expect(childSetup).toHaveBeenCalledTimes(1)
  })

  test('should not set branch block key without Transition or KeepAlive', async () => {
    const show = ref(true)
    const t0 = template('<div>foo</div>')
    const t1 = template('<div>bar</div>')
    let branch!: any

    const { host } = define(() =>
      createIf(
        () => (show.value ? 0 : 1),
        i => (branch = i === 0 ? t0() : t1()),
        ifFlags(VaporIfFlags.CHAIN, 0),
      ),
    ).render()

    expect(host.innerHTML).toBe('<div>foo</div>')
    expect(branch.$key).toBeUndefined()

    show.value = false
    await nextTick()

    expect(host.innerHTML).toBe('<div>bar</div><!--if-->')
    expect(branch.$key).toBeUndefined()
  })

  test('should not set branch block key outside Transition after Transition is used', async () => {
    const show = ref(true)
    const transitionChild = template('<span>transition</span>')
    const t0 = template('<div>foo</div>')
    const t1 = template('<div>bar</div>')
    let branch!: any

    const { host } = define(() => [
      createComponent(
        VaporTransition,
        null,
        {
          default: () => transitionChild(),
        },
        VaporComponentFlags.SINGLE_ROOT,
      ),
      createIf(
        () => (show.value ? 0 : 1),
        i => (branch = i === 0 ? t0() : t1()),
        ifFlags(VaporIfFlags.CHAIN, 0),
      ),
    ]).render()

    expect(host.innerHTML).toBe('<span>transition</span><div>foo</div>')
    expect(branch.$key).toBeUndefined()

    show.value = false
    await nextTick()

    expect(host.innerHTML).toBe(
      '<span>transition</span><div>bar</div><!--if-->',
    )
    expect(branch.$key).toBeUndefined()
  })

  test('should resolve the branch index as the transition key', () => {
    const show = ref(true)
    const t0 = template('<div>foo</div>')
    const t1 = template('<div>bar</div>')
    let branch!: any

    define(() =>
      createComponent(
        VaporTransition,
        null,
        {
          default: () =>
            createIf(
              () => (show.value ? 0 : 1),
              i => (branch = i === 0 ? t0() : t1()),
              ifFlags(VaporIfFlags.CHAIN, 0),
            ),
        },
        VaporComponentFlags.SINGLE_ROOT,
      ),
    ).render()

    expect(branch.$key).toBeUndefined()
    expect((branch as TransitionBlock).$tkey).toBe(0)
  })

  test('should ignore key on <template v-if> like vdom', async () => {
    const reused: boolean[] = []
    const { vdom, vapor } = await renderParity(
      {
        App: `<template><template v-if="data.ok" :key="data.id"><input /><p>{{ data.id }}</p></template></template>`,
      },
      () => ref({ ok: true, id: 1 }),
      async (data, root) => {
        const input = root.querySelector('input')
        data.value.id = 2
        await nextTick()
        reused.push(root.querySelector('input') === input)
      },
    )
    // the branch is patched in place, not remounted
    expect(reused).toEqual([true, true])
    expect(vapor.text).toBe(vdom.text)
  })

  describe.each(['condense', 'preserve'] as const)(
    'branch whitespace with whitespace: %s',
    whitespace => {
      test.each([
        [
          'elements',
          '<p><b v-if="data.ok">a</b> <i v-else>b</i>{{ data.n }}</p>',
          'b1',
          'a2',
        ],
        [
          'else-if',
          '<p><b v-if="data.ok">a</b> <i v-else-if="data.n === 1">b</i> <u v-else>c</u>{{ data.n }}</p>',
          'b1',
          'a2',
        ],
        [
          'templates',
          '<p><template v-if="data.ok"><b>a</b></template> <template v-else><i>b</i></template>{{ data.n }}</p>',
          'b1',
          'a2',
        ],
        [
          'comments',
          '<p><b v-if="data.ok">a</b> <!-- branch --> <i v-else>b</i>{{ data.n }}</p>',
          'b1',
          'a2',
        ],
        [
          'pre',
          '<pre><b v-if="data.ok">a</b> <i v-else>b</i>{{ data.n }}</pre>',
          'b1',
          'a2',
        ],
        [
          'whitespace after the chain',
          '<p><b v-if="data.ok">a</b> <i v-else>b</i> <em>{{ data.n }}</em></p>',
          'b 1',
          'a 2',
        ],
        [
          'components with v-slot',
          '<p><components.Comp v-if="data.ok" v-slot>a</components.Comp> <components.Comp v-else v-slot>b</components.Comp>{{ data.n }}</p>',
          'b1',
          'a2',
        ],
      ])('matches vdom for %s', async (_, template, initial, updated) => {
        const mounted: string[] = []
        const { vdom, vapor } = await renderParity(
          {
            Comp: '<template><slot /></template>',
            App: `<template>${template}</template>`,
          },
          () => ref({ ok: false, n: 1 }),
          (data, root) => {
            expect(root.textContent).toBe(initial)
            mounted.push(root.innerHTML.replace(/<!--.*?-->/g, ''))
            data.value.ok = true
            data.value.n = 2
          },
          {},
          { whitespace },
        )
        expect(mounted[1]).toBe(mounted[0])
        expect(vapor.text).toBe(updated)
        expect(vapor.text).toBe(vdom.text)
        expect(vapor.after.replace(/<!--.*?-->/g, '')).toBe(
          vdom.after.replace(/<!--.*?-->/g, ''),
        )
      })
    },
  )

  test('materializes anchor lazily on CSR for non-empty branch', async () => {
    const data = ref({ show: true })
    const App = compile(
      `<template>
        <div v-if="data.show">a</div>
        <span v-else>b</span>
      </template>`,
      data,
    )
    const { host } = define(App).render()

    expect(host.innerHTML).toBe('<div>a</div>')
    expect(host.childNodes.length).toBe(1)

    data.value.show = false
    await nextTick()
    expect(host.innerHTML).toBe('<span>b</span><!--if-->')
    const anchor = host.lastChild

    data.value.show = true
    await nextTick()
    expect(host.innerHTML).toBe('<div>a</div><!--if-->')
    expect(host.lastChild).toBe(anchor)
  })

  test('materializes anchor immediately when initial CSR branch is empty', async () => {
    const data = ref({ show: false })
    const Child = compile(
      `<template><div v-if="data.show">a</div></template>`,
      data,
    )
    const App = compile(
      `<template><i>head</i><components.Child /><p>tail</p></template>`,
      data,
      { Child },
    )
    const { host } = define(App).render()

    expect(host.innerHTML).toBe('<i>head</i><!--if--><p>tail</p>')

    data.value.show = true
    await nextTick()
    expect(host.innerHTML).toBe('<i>head</i><div>a</div><!--if--><p>tail</p>')
  })

  test('preserves position when nested v-if empties before outer v-if toggles', async () => {
    const data = ref({ outer: true, inner: true })
    const Child = compile(
      `<template><template v-if="data.outer"><div v-if="data.inner">a</div></template></template>`,
      data,
    )
    const App = compile(
      `<template><i>head</i><components.Child /><p>tail</p></template>`,
      data,
      { Child },
    )
    const { host } = define(App).render()

    expect(host.innerHTML).toBe('<i>head</i><div>a</div><p>tail</p>')

    data.value.inner = false
    await nextTick()
    expect(host.innerHTML).toBe('<i>head</i><!--if--><p>tail</p>')

    data.value.outer = false
    await nextTick()
    expect(host.innerHTML).toBe('<i>head</i><!--if--><p>tail</p>')

    data.value.outer = true
    data.value.inner = true
    await nextTick()
    expect(host.innerHTML).toBe('<i>head</i><div>a</div><!--if--><p>tail</p>')
  })
})

describe('createIf chains', () => {
  // the text after every step, vapor against vdom
  async function parity(
    App: string,
    init: Record<string, any>,
    steps: Record<string, any>[],
    extra: Record<string, string> = {},
  ) {
    const out = {} as Record<'vdom' | 'vapor', string[]>
    const html = {} as Record<'vdom' | 'vapor', string>
    await renderParity(
      { ...extra, App },
      () => ref({ ...init }),
      async (data, root, mode) => {
        const log = (out[mode] = [root.textContent!])
        for (const step of steps) {
          Object.assign(data.value, step)
          await nextTick()
          log.push(root.textContent!)
        }
        html[mode] = root.innerHTML
      },
    )
    expect(out.vapor).toEqual(out.vdom)
    return { out: out.vapor, html }
  }

  test('switches between the branches', async () => {
    const { out, html } = await parity(
      `<template><section>${ifChain(
        (i, dir) => `<div ${dir}>${i}</div>`,
      )}</section></template>`,
      { k: 0 },
      [{ k: 11 }, { k: 12 }, { k: 5 }, { k: 0 }, { k: -1 }],
    )
    expect(out).toEqual(['0', '11', '12', '5', '0', '12'])
    // one fragment for the whole chain
    expect(html.vapor).toBe('<section><div>12</div><!--if--></section>')
  })

  test('renders nothing past the last branch without v-else', async () => {
    const { out, html } = await parity(
      `<template><section>${ifChain((i, dir) => `<div ${dir}>${i}</div>`, {
        withElse: false,
      })}</section></template>`,
      { k: -1 },
      [{ k: 11 }, { k: 12 }, { k: 0 }],
    )
    expect(out).toEqual(['', '11', '', '0'])
    expect(html.vapor).toBe('<section><div>0</div><!--if--></section>')
  })

  test('evaluates the conditions past a static false head', async () => {
    const { out } = await parity(
      `<template>${ifChain((i, dir) => `<div ${dir}>${i}</div>`, {
        cond: i => (i === 0 ? 'false' : `data.k === ${i}`),
      })}</template>`,
      { k: 0 },
      [{ k: 11 }, { k: 1 }],
    )
    expect(out).toEqual(['12', '11', '1'])
  })

  test('keeps dynamic content in every branch live', async () => {
    const { out } = await parity(
      `<template>${ifChain(
        (i, dir) => `<div ${dir}>${i}:{{ data.msg }}</div>`,
      )}</template>`,
      { k: 11, msg: 'a' },
      [{ msg: 'b' }, { k: 3 }, { msg: 'c' }],
    )
    expect(out).toEqual(['11:a', '11:b', '3:b', '3:c'])
  })

  test('comments between branches belong to the next branch', async () => {
    const out = {} as Record<'vdom' | 'vapor', string[]>
    await renderParity(
      {
        App: `<template><section>${ifChain(
          (i, dir) => `<!-- c${i} --><div ${dir}>${i}</div>`,
        )}</section></template>`,
      },
      () => ref({ k: 0 }),
      async (data, root, mode) => {
        // the comment ahead of the head is a plain sibling, the others
        // belong to their branch; drop only the fragment anchor
        const dom = () => root.innerHTML.replace(/<!--if-->/g, '')
        const log = (out[mode] = [dom()])
        for (const k of [11, 12]) {
          data.value.k = k
          await nextTick()
          log.push(dom())
        }
      },
    )
    expect(out.vdom).toEqual([
      '<section><!-- c0 --><div>0</div></section>',
      '<section><!-- c0 --><!-- c11 --><div>11</div></section>',
      '<section><!-- c0 --><!-- c12 --><div>12</div></section>',
    ])
    expect(out.vapor).toEqual(out.vdom)
  })

  test('switches between component branches of one type', async () => {
    const { out } = await parity(
      `<template>${ifChain(
        (i, dir) => `<components.Leaf ${dir} id="${i}" />`,
      )}</template>`,
      { k: 0 },
      [{ k: 11 }, { k: 12 }, { k: 0 }],
      {
        Leaf: `<script setup>const props = defineProps(['id'])</script>
        <template><i>{{ props.id }}</i></template>`,
      },
    )
    expect(out).toEqual(['0', '11', '12', '0'])
  })

  test('handles >32-branch chains with hoisted word-array noScope and multiRoot bitmasks', async () => {
    const data = ref({ k: 0 })
    const App = compile(
      `<template>${ifChain(
        (i, dir) =>
          i === 33
            ? `<template ${dir}><span>a33</span><b>b33</b></template>`
            : `<div ${dir}>${i}</div>`,
        { elseIfs: 33 },
      )}</template>`,
      data,
    )
    const { host, instance } = define(App).render()
    const frag = instance!.block as DynamicFragment

    expect(host.innerHTML).toBe('<div>0</div>')
    expect(frag.scope).toBeUndefined()

    data.value.k = 33
    await nextTick()
    expect(host.innerHTML).toBe('<span>a33</span><b>b33</b><!--if-->')
    expect(frag.scope).toBeUndefined()

    data.value.k = 34
    await nextTick()
    expect(host.innerHTML).toBe('<div>34</div><!--if-->')
    expect(frag.scope).toBeUndefined()
  })

  test('handles >32-branch chain without v-else (~N empty sentinel)', async () => {
    const { out, html } = await parity(
      `<template><section>${ifChain((i, dir) => `<div ${dir}>${i}</div>`, {
        elseIfs: 33,
        withElse: false,
      })}</section></template>`,
      { k: -1 },
      [{ k: 33 }, { k: 99 }, { k: 0 }, { k: -1 }],
    )
    expect(out).toEqual(['', '33', '', '0', ''])
    expect(html.vapor).toBe('<section><!--if--></section>')
  })

  test('lazily marks only multi-root branches uncached under KeepAlive', async () => {
    const data = ref({ mode: 'single' })
    let multiCount = 0
    let singleCount = 0
    const MultiChild = defineVaporComponent({
      setup() {
        multiCount++
        return template('<i>multi</i>')()
      },
    })
    const SingleChild = defineVaporComponent({
      setup() {
        singleCount++
        return template('<b>single</b>')()
      },
    })
    const App = compile(
      `<template>
        <KeepAlive>
          <components.SingleChild v-if="data.mode === 'single'" />
          <template v-else-if="data.mode === 'multi'">
            <components.MultiChild />
            <span>extra</span>
          </template>
          <p v-else>empty</p>
        </KeepAlive>
      </template>`,
      data,
      { MultiChild, SingleChild },
    )
    const { host } = define(App).render()
    expect(host.innerHTML).toBe('<b>single</b>')
    expect(singleCount).toBe(1)
    expect(multiCount).toBe(0)

    data.value.mode = 'multi'
    await nextTick()
    expect(host.innerHTML).toBe('<i>multi</i><span>extra</span><!--if-->')
    expect(multiCount).toBe(1)

    data.value.mode = 'single'
    await nextTick()
    expect(host.innerHTML).toBe('<b>single</b><!--if-->')
    // SingleChild was cached by KeepAlive
    expect(singleCount).toBe(1)

    data.value.mode = 'multi'
    await nextTick()
    // Multi-root branch is NOT cached by KeepAlive
    expect(multiCount).toBe(2)
  })
})
