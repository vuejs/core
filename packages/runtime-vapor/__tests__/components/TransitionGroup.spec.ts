import {
  VaporTransitionGroup,
  createComponent,
  createFor,
  createIf,
  createVaporApp,
  defineVaporAsyncComponent,
  defineVaporComponent,
  setBlockKey,
  template,
  vaporInteropPlugin,
} from '../../src'
import {
  type Ref,
  createApp,
  defineComponent,
  h,
  hasCSSTransform,
  nextTick,
  onMounted,
  ref,
} from '@vue/runtime-dom'
import {
  compile,
  makeInteropRender,
  makeRender,
  renderParity,
  stripAnchors,
} from '../_utils'
import type { TransitionBlock } from '../../src/block'
import { VaporIfFlags } from '@vue/shared'

const define = makeRender()
const defineInterop = makeInteropRender()
const timeout = (n = 0) => new Promise(r => setTimeout(r, n))

describe('TransitionGroup', () => {
  test('uses the component key for a single transition child', () => {
    const Child = defineVaporComponent({
      setup() {
        return template(`<div>child</div>`)() as any
      },
    })

    let child: any
    define({
      setup() {
        child = createComponent(Child)
        setBlockKey(child, 'foo')
        return createComponent(VaporTransitionGroup, null, {
          default: () => child,
        })
      },
    }).render()

    expect((child.block as TransitionBlock).$tkey).toBe('foo')
    // the resolved key never touches the block's own key
    expect(child.block.$key).toBeUndefined()
    expect(child.block.$transition).toBeDefined()
  })

  test('defaults an unkeyed single transition child to the fragment key', () => {
    let frag: any
    define({
      setup() {
        frag = createIf(
          () => true,
          () => template(`<div>child</div>`)() as any,
        )
        setBlockKey(frag, 'foo')
        return createComponent(VaporTransitionGroup, null, {
          default: () => frag,
        })
      },
    }).render()

    expect((frag.nodes as TransitionBlock).$tkey).toBe('foo')
    expect(frag.nodes.$transition).toBeDefined()
  })

  test('derives unique keys from outer key across multiple transition children', () => {
    const Child = defineVaporComponent({
      setup() {
        return [
          template(`<div>a</div>`)() as any,
          template(`<div>b</div>`)() as any,
        ]
      },
    })

    let child: any
    define({
      setup() {
        child = createComponent(Child)
        setBlockKey(child, 'foo')
        return createComponent(VaporTransitionGroup, null, {
          default: () => child,
        })
      },
    }).render()

    expect((child.block[0] as TransitionBlock).$tkey).toBe('foo0')
    expect((child.block[1] as TransitionBlock).$tkey).toBe('foo1')
    expect(child.block[0].$transition).toBeDefined()
    expect(child.block[1].$transition).toBeDefined()
  })

  test('prefixes child keys with outer key across multiple transition children', () => {
    const Child = defineVaporComponent({
      setup() {
        const a = template(`<div>a</div>`)() as any
        const b = template(`<div>b</div>`)() as any
        a.$key = 'a'
        b.$key = 'b'
        return [a, b]
      },
    })

    let child: any
    define({
      setup() {
        child = createComponent(Child)
        setBlockKey(child, 'foo')
        return createComponent(VaporTransitionGroup, null, {
          default: () => child,
        })
      },
    }).render()

    expect((child.block[0] as TransitionBlock).$tkey).toBe('fooa')
    expect((child.block[1] as TransitionBlock).$tkey).toBe('foob')
    expect(child.block[0].$transition).toBeDefined()
    expect(child.block[1].$transition).toBeDefined()
  })

  test('preserves outer key when unresolved async child resolves', async () => {
    let resolve!: (comp: any) => void
    const ResolvedChild = defineVaporComponent({
      setup() {
        return template(`<div>child</div>`)() as any
      },
    })
    const AsyncChild = defineVaporAsyncComponent(
      () =>
        new Promise(r => {
          resolve = r as any
        }),
    )

    let child: any
    define({
      setup() {
        child = createComponent(AsyncChild)
        setBlockKey(child, 'foo')
        return createComponent(VaporTransitionGroup, null, {
          default: () => child,
        })
      },
    }).render()

    expect(child.$key).toBe('foo')

    resolve(ResolvedChild)
    await timeout()
    await nextTick()
    await nextTick()

    expect((child.block.nodes.block as TransitionBlock).$tkey).toBe('foo')
    expect(child.block.nodes.block.$transition).toBeDefined()
  })

  test('inherits v-for item key when applying transition hooks to new items', async () => {
    const items = ref([1])
    let list: any

    define({
      setup() {
        list = createFor(
          () => items.value,
          item => template(`<div></div>`)(),
          item => item,
        )
        return createComponent(VaporTransitionGroup, null, {
          default: () => list,
        })
      },
    }).render()

    items.value = [1, 2]
    await nextTick()

    expect((list.nodes[0][1].nodes as TransitionBlock).$tkey).toBe(2)
    expect(list.nodes[0][1].nodes.$transition).toBeDefined()
  })

  test('preserves unique keys for multi-root v-for items', () => {
    const items = ref([1])
    let list: any

    define({
      setup() {
        list = createFor(
          () => items.value,
          () => [template(`<div></div>`)(), template(`<span></span>`)()],
          item => item,
        )
        return createComponent(VaporTransitionGroup, null, {
          default: () => list,
        })
      },
    }).render()

    const nodes = list.nodes[0][0].nodes

    expect((nodes[0] as TransitionBlock).$tkey).toBe('1.0')
    expect((nodes[1] as TransitionBlock).$tkey).toBe('1.1')
    expect(nodes[0].$transition).toBeDefined()
    expect(nodes[1].$transition).toBeDefined()
  })

  test('rows landing at the tail go after leaving rows (vdom order)', async () => {
    // leave is held open so removed rows stay in the DOM as ghosts
    const data = ref<any>({
      items: ['a', 'b', 'c'],
      onLeave: (_el: Element, _done: () => void) => {},
    })
    const App = compile(
      `<template>
        <TransitionGroup tag="div" :css="false" @leave="data.onLeave">
          <div v-for="i in data.items" :key="i">{{ i }}</div>
        </TransitionGroup>
      </template>`,
      data,
    )
    const { host } = define(App as any).render()
    const text = () => host.querySelector('div')!.textContent

    // remove the tail row and append a new one
    data.value.items = ['a', 'b', 'd']
    await nextTick()
    expect(text()).toBe('abcd')

    // move an existing row to the tail past the leaving one
    data.value.items = ['b', 'd', 'a']
    await nextTick()
    expect(text()).toBe('bcda')
  })

  // vdom re-renders the group (and measures) when the slot's own reads change,
  // which for a component child means its props; child-local state does not
  test('measures on component prop changes but not on child-local state', async () => {
    const data = ref({ items: [{ id: 1, opened: false }] })
    const Item = compile(
      `<script vapor>
        import { ref } from 'vue'
        const data = _data
        const props = defineProps({ opened: Boolean })
        const local = ref(0)
        window.__bumpLocal = () => local.value++
      </script>
      <template><div :class="{ opened: props.opened, odd: local % 2 }">item</div></template>`,
      data,
    )
    const App = compile(
      `<template>
        <TransitionGroup tag="div">
          <components.Item v-for="i in data.items" :key="i.id" :opened="i.opened" />
        </TransitionGroup>
      </template>`,
      data,
      { Item },
    )
    define(App as any).render()
    await nextTick()
    const measure = vi.spyOn(Element.prototype, 'getBoundingClientRect')

    data.value.items[0].opened = true
    await nextTick()
    expect(measure).toHaveBeenCalledTimes(1)

    ;(window as any).__bumpLocal()
    await nextTick()
    expect(measure).toHaveBeenCalledTimes(1)

    // the prop tracking dies with the row
    const removed = data.value.items[0]
    data.value.items = []
    await nextTick()
    measure.mockClear()
    removed.opened = false
    await nextTick()
    expect(measure).not.toHaveBeenCalled()

    measure.mockRestore()
    delete (window as any).__bumpLocal
  })

  test('keys rows of an unkeyed <template v-for> by the child key', async () => {
    const onBeforeEnter = vi.fn()
    const data = ref<any>({ show: false, list: [0, 1], onBeforeEnter })
    const App = compile(
      `<template>
        <TransitionGroup tag="ul" @before-enter="data.onBeforeEnter">
          <template v-for="value in data.list">
            <li v-if="data.show" :key="value">{{ value }}</li>
          </template>
        </TransitionGroup>
      </template>`,
      data,
    )
    const { host } = define(App as any).render()

    data.value.show = true
    await nextTick()
    expect(onBeforeEnter).toHaveBeenCalledTimes(2)
    const rowKeys = () =>
      Array.from(
        host.querySelectorAll('li'),
        li => (li as TransitionBlock).$tkey,
      )
    expect(rowKeys()).toEqual([0, 1])

    data.value.list.push(2)
    await nextTick()
    expect(onBeforeEnter).toHaveBeenCalledTimes(3)
    expect(rowKeys()).toEqual([0, 1, 2])
  })

  test('keeps the wrapper key and resolved type when an async child resolves', async () => {
    let resolve!: (comp: any) => void
    const Child = compile(
      `<template><div class="async">async</div></template>`,
      ref(),
    )
    const AsyncChild = defineVaporAsyncComponent(
      () => new Promise(r => (resolve = r as any)),
    )
    const leaves: (() => void)[] = []
    const data = ref<any>({
      show: true,
      onLeave: (_el: Element, done: () => void) => leaves.push(done),
    })
    const App = compile(
      `<script setup vapor>
        const data = _data
        const AsyncChild = _components.AsyncChild
      </script>
      <template>
        <TransitionGroup :css="false" @leave="data.onLeave">
          <AsyncChild v-if="data.show" key="outer" />
          <span key="fixed">fixed</span>
        </TransitionGroup>
      </template>`,
      data,
      { AsyncChild },
    )
    const { host } = define(App as any).render()

    resolve(Child)
    await timeout()
    await nextTick()
    expect((host.querySelector('.async')! as TransitionBlock).$tkey).toBe(
      'outer',
    )

    data.value.show = false
    await nextTick()
    data.value.show = true
    await nextTick()
    // "outer" re-enters while the first one is still leaving: same key and
    // type, so the leaving child is early-removed
    expect(host.querySelectorAll('.async').length).toBe(1)
    leaves.forEach(done => done())
  })

  test('keyed reorder does not run enter hooks on relocated rows', async () => {
    const onBeforeEnter = vi.fn()
    const data = ref<any>({ items: ['a', 'b', 'c'], onBeforeEnter })
    const App = compile(
      `<template>
        <TransitionGroup tag="div" :css="false" @before-enter="data.onBeforeEnter">
          <div v-for="i in data.items" :key="i">{{ i }}</div>
        </TransitionGroup>
      </template>`,
      data,
    )
    const { host } = define(App as any).render()
    await nextTick()

    data.value.items = ['c', 'a', 'b']
    await nextTick()
    expect(host.querySelector('div')!.textContent).toBe('cab')
    expect(onBeforeEnter).not.toHaveBeenCalled()

    // a new row still enters
    data.value.items = ['c', 'a', 'b', 'd']
    await nextTick()
    expect(onBeforeEnter).toHaveBeenCalledOnce()
  })

  test('skips group hook and owner bookkeeping on ForBlock wrappers', () => {
    const items = ref([1, 2])
    let list: any

    define({
      setup() {
        list = createFor(
          () => items.value,
          item => {
            const el = template(`<div></div>`)()
            el.textContent = String(item.value)
            return el
          },
          item => item,
        )
        return createComponent(VaporTransitionGroup, null, {
          default: () => list,
        })
      },
    }).render()

    const forBlock = list.nodes[0][0]
    // the wrapper itself has no transition consumers: it overrides neither
    // insert nor remove (the only fragment $transition readers) and its
    // update hook arrays are never invoked
    expect(forBlock.$transition).toBeUndefined()
    expect(forBlock.bu).toBeUndefined()
    expect(forBlock.u).toBeUndefined()
    // while its element child carries the group hooks and the derived key
    expect(forBlock.nodes.$transition).toBeDefined()
    expect((forBlock.nodes as TransitionBlock).$tkey).toBe(1)
  })

  test('mounted children should react to transition prop changes', async () => {
    const data = ref({ name: 'a', items: [1, 2, 3] })
    const App = compile(
      `<template>
        <TransitionGroup :name="data.name">
          <div v-for="item in data.items" :key="item">{{ item }}</div>
        </TransitionGroup>
      </template>`,
      data,
    )
    const { host } = define(App as any).render()
    const el = host.querySelectorAll('div')[2]

    // change the transition name reactively without touching the list
    data.value.name = 'b'
    await nextTick()

    // removing an already-mounted item must leave with the updated name
    data.value.items = [1, 2]
    await nextTick()
    expect(el.className).toBe('b-leave-from b-leave-active')
  })

  test('re-adding a leaving keyed component item early-removes the previous instance', async () => {
    let leaveDone: (() => void) | undefined
    const Comp = compile(
      `<template><div class="item">item</div></template>`,
      ref({}),
    )
    const data = ref<any>({
      list: [0],
      onLeave: (_: Element, done: () => void) => {
        leaveDone = done
      },
    })
    const App = compile(
      `<template>
        <TransitionGroup @leave="data.onLeave">
          <components.Comp v-for="i in data.list" :key="i" />
        </TransitionGroup>
      </template>`,
      data,
      { Comp },
    )
    const { host } = define(App as any).render()
    expect(host.querySelectorAll('.item').length).toBe(1)

    // remove the item -> @leave is held open by the captured done callback
    data.value.list = []
    await nextTick()
    expect(host.querySelectorAll('.item').length).toBe(1)

    // re-add the same key while the previous instance is still leaving. The
    // component child must bucket the leaving cache by component type in both
    // the leaving (group) path and the re-entering (v-for single) path so
    // earlyRemove matches and force-removes the previous instance instead of
    // leaving two elements in the DOM.
    data.value.list = [0]
    await nextTick()
    expect(host.querySelectorAll('.item').length).toBe(1)

    leaveDone && leaveDone()
    await nextTick()
    expect(host.querySelectorAll('.item').length).toBe(1)
  })

  test('preserves vdom slot children', async () => {
    const items = ref(['a', 'b'])
    const Child = compile(
      `<template>
        <TransitionGroup :css="false">
          <slot />
        </TransitionGroup>
      </template>`,
      ref({}),
    )
    const App = defineComponent({
      setup() {
        return () =>
          h(Child, null, {
            default: () =>
              items.value.map(item => h('div', { key: item }, item)),
          })
      },
    })
    const { host } = defineInterop(App).render()

    expect(
      Array.from(host.querySelectorAll('div'), el => el.textContent),
    ).toEqual(['a', 'b'])

    items.value = ['b', 'c']
    await nextTick()

    expect(
      Array.from(host.querySelectorAll('div'), el => el.textContent),
    ).toEqual(['b', 'c'])
  })

  test('registers full transition hooks when Transition is used later', async () => {
    const group = define({
      setup() {
        return createComponent(VaporTransitionGroup)
      },
    }).render()
    group.app.unmount()

    let leaveDone: (() => void) | undefined
    const data = ref({
      show: true,
      onLeave: (_: Element, done: () => void) => {
        leaveDone = done
      },
    })
    const App = compile(
      `<template>
        <Transition mode="out-in" :css="false" @leave="data.onLeave">
          <div v-if="data.show" key="a">A</div>
          <div v-else key="b">B</div>
        </Transition>
      </template>`,
      data,
    )
    const { host } = define(App as any).render()

    data.value.show = false
    await nextTick()

    expect(host.textContent).toContain('A')
    expect(host.textContent).not.toContain('B')

    leaveDone!()
    await nextTick()

    expect(host.textContent).not.toContain('A')
    expect(host.textContent).toContain('B')
  })
  test('reacts to dynamic tag changes like vdom', async () => {
    const onBeforeEnter = vi.fn()
    const onLeave = vi.fn((_el: Element, done: () => void) => done())
    const data = ref<any>({
      tag: 'ul' as string | undefined,
      items: ['a', 'b'],
      onBeforeEnter,
      onLeave,
    })
    const App = compile(
      `<template>
        <TransitionGroup
          :tag="data.tag"
          class="list"
          :css="false"
          @before-enter="data.onBeforeEnter"
          @leave="data.onLeave"
        >
          <li v-for="i in data.items" :key="i">{{ i }}</li>
        </TransitionGroup>
      </template>`,
      data,
    )
    const { host } = define(App as any).render()
    expect((host.firstChild as Element).tagName).toBe('UL')
    expect((host.firstChild as Element).className).toBe('list')
    expect(host.textContent).toBe('ab')
    expect(onBeforeEnter).not.toHaveBeenCalled()
    expect(onLeave).not.toHaveBeenCalled()

    data.value.tag = 'ol'
    await nextTick()
    expect((host.firstChild as Element).tagName).toBe('OL')
    expect((host.firstChild as Element).className).toBe('list')
    expect(host.textContent).toBe('ab')
    expect(onLeave).not.toHaveBeenCalled()

    data.value.tag = undefined
    await nextTick()
    expect(host.querySelector('ol')).toBeNull()
    expect(host.querySelectorAll('li').length).toBe(2)
    expect(host.textContent).toBe('ab')
    expect(onLeave).not.toHaveBeenCalled()

    data.value.tag = 'section'
    await nextTick()
    expect((host.firstChild as Element).tagName).toBe('SECTION')
    expect((host.firstChild as Element).className).toBe('list')
    expect(host.textContent).toBe('ab')
    expect(onLeave).not.toHaveBeenCalled()
  })

  test('renders a static default slot without a fragment anchor', () => {
    const data = ref({ items: ['a'] })
    const withTag = compile(
      `<template>
        <TransitionGroup tag="ul">
          <li v-for="i in data.items" :key="i">{{ i }}</li>
        </TransitionGroup>
      </template>`,
      data,
    )
    expect(define(withTag as any).render().host.innerHTML).toBe(
      '<ul><li>a</li><!--for--></ul>',
    )
  })

  test('renders a static default slot without tag as the bare children', () => {
    const data = ref({ items: ['a'] })
    const withoutTag = compile(
      `<template>
        <TransitionGroup>
          <li v-for="i in data.items" :key="i">{{ i }}</li>
        </TransitionGroup>
      </template>`,
      data,
    )
    expect(define(withoutTag as any).render().host.innerHTML).toBe(
      '<li>a</li><!--for-->',
    )
  })

  // coverage guard: conditional default slots keep the dynamic path
  test('re-renders a conditional default slot inside the wrapper element', async () => {
    const data = ref({ show: false, items: ['a'] })
    const App = compile(
      `<template>
        <TransitionGroup tag="ul" :css="false">
          <template v-if="data.show" #default>
            <li v-for="i in data.items" :key="i">{{ i }}</li>
          </template>
        </TransitionGroup>
      </template>`,
      data,
    )
    const { host } = define(App as any).render()
    expect(host.querySelector('ul')!.innerHTML).toBe('<!--transition-group-->')

    data.value.show = true
    await nextTick()
    expect(host.querySelector('ul')!.innerHTML).toBe(
      '<li>a</li><!--for--><!--transition-group-->',
    )

    data.value.show = false
    await nextTick()
    expect(host.querySelector('ul')!.innerHTML).toBe('<!--transition-group-->')
  })

  // A keyed <template v-for> row keys its roots under the row key on the full
  // collect and on a branch re-render inside the row alike, as vdom keys the
  // children of a keyed fragment: re-adding a branch while the previous one
  // still leaves early-removes it instead of leaving both in the DOM.
  describe('keyed <template v-for> rows re-rendered mid-leave', () => {
    const leaves: (() => void)[] = []
    const onAfterLeave = vi.fn()
    const group = (rows: string) =>
      `<template>
        <TransitionGroup tag="ul" :css="false" @leave="data.onLeave" @after-leave="data.onAfterLeave">
          <template v-for="i in data.list" :key="i">
            ${rows}
          </template>
        </TransitionGroup>
      </template>`
    const render = (rows: string, extra: Record<string, any> = {}) => {
      const data = ref<any>({
        list: ['a', 'b'],
        show: true,
        onLeave: (_: Element, done: () => void) => leaves.push(done),
        onAfterLeave,
        ...extra,
      })
      const { host } = define(compile(group(rows), data) as any).render()
      return { host, data }
    }
    const texts = (host: HTMLElement) =>
      Array.from(host.querySelectorAll('li'), li => li.textContent).join(' ')
    const toggleBack = async (
      { host, data }: { host: HTMLElement; data: Ref<any> },
      hidden: string,
      back: string,
    ) => {
      data.value.show = false
      await nextTick()
      expect(texts(host)).toBe(hidden)

      // back to the first branch while the previous one still leaves
      data.value.show = true
      await nextTick()
      expect(texts(host)).toBe(back)
      expect(onAfterLeave).toHaveBeenCalledTimes(2)

      leaves.forEach(done => done())
      await nextTick()
    }
    beforeEach(() => {
      leaves.length = 0
      onAfterLeave.mockClear()
    })

    test('unkeyed v-if/v-else row', async () => {
      const run = render(
        `<li v-if="data.show">{{ i }}-on</li>
            <li v-else>{{ i }}-off</li>`,
      )
      expect(texts(run.host)).toBe('a-on b-on')
      await toggleBack(run, 'a-on a-off b-on b-off', 'a-off a-on b-off b-on')
      expect(texts(run.host)).toBe('a-on b-on')
    })

    test('unkeyed v-if/v-else-if/v-else row', async () => {
      const run = render(
        `<li v-if="data.show">{{ i }}-on</li>
            <li v-else-if="data.alt">{{ i }}-alt</li>
            <li v-else>{{ i }}-off</li>`,
        { alt: false },
      )
      expect(texts(run.host)).toBe('a-on b-on')
      await toggleBack(run, 'a-on a-off b-on b-off', 'a-off a-on b-off b-on')
      expect(texts(run.host)).toBe('a-on b-on')
    })

    test('branches with their own keys', async () => {
      const run = render(
        `<li v-if="data.show" key="on">{{ i }}-on</li>
            <li v-else key="off">{{ i }}-off</li>`,
      )
      expect(texts(run.host)).toBe('a-on b-on')
      await toggleBack(run, 'a-on a-off b-on b-off', 'a-off a-on b-off b-on')
      expect(texts(run.host)).toBe('a-on b-on')
    })

    test('a root keyed apart from its row', async () => {
      const run = render(`<li v-if="data.show" :key="i + 'x'">{{ i }}</li>`)
      expect(texts(run.host)).toBe('a b')
      await toggleBack(run, 'a b', 'a b')
      expect(texts(run.host)).toBe('a b')
    })

    test('a conditional root beside another root of the row', async () => {
      const run = render(
        `<li v-if="data.show">{{ i }}</li>
            <li>{{ i }}-tail</li>`,
      )
      expect(texts(run.host)).toBe('a a-tail b b-tail')
      await toggleBack(run, 'a a-tail b b-tail', 'a a-tail b b-tail')
      expect(texts(run.host)).toBe('a a-tail b b-tail')
      // the roots take the row key and their position, as on the re-render
      expect(
        Array.from(
          run.host.querySelectorAll('li'),
          li => (li as TransitionBlock).$tkey,
        ),
      ).toEqual(['a.0', 'a.1', 'b.0', 'b.1'])
    })
  })

  test('a slot fallback keyed like the content leaves the content alone', async () => {
    const leaves: (() => void)[] = []
    const onAfterLeave = vi.fn()
    const data = ref<any>({
      show: true,
      onLeave: (_: Element, done: () => void) => leaves.push(done),
      onAfterLeave,
    })
    const Wrapper = compile(
      `<template>
        <TransitionGroup tag="ul" :css="false" @leave="data.onLeave" @after-leave="data.onAfterLeave">
          <slot><li key="x">fallback</li></slot>
        </TransitionGroup>
      </template>`,
      data,
    )
    const { host } = define(
      compile(
        `<template>
          <components.Wrapper>
            <li v-if="data.show" key="x">content</li>
          </components.Wrapper>
        </template>`,
        data,
        { Wrapper },
      ) as any,
    ).render()
    const texts = () =>
      Array.from(host.querySelectorAll('li'), li => li.textContent).join(' ')
    expect(texts()).toBe('content')

    // the fallback keys apart from the content: the leave keeps running
    data.value.show = false
    await nextTick()
    expect(texts()).toBe('content fallback')
    expect(onAfterLeave).not.toHaveBeenCalled()

    leaves.forEach(done => done())
    await nextTick()
    expect(texts()).toBe('fallback')
  })

  test('switches a dynamic slot between two missing names under TransitionGroup', async () => {
    const data = ref({ name: 'a' })
    const Wrapper = compile(
      `<template>
        <TransitionGroup tag="ul" :css="false">
          <slot :name="data.name"><li key="fallback">fallback</li></slot>
        </TransitionGroup>
      </template>`,
      data,
    )
    const App = compile(
      `<template><components.Wrapper><li key="content">content</li></components.Wrapper></template>`,
      data,
      { Wrapper },
    )
    const { host, app } = define(App).render()
    expect(host.textContent).toBe('fallback')
    data.value.name = 'b'
    await nextTick()
    expect(host.textContent).toBe('fallback')
    app.unmount()
  })

  test('a root rekeyed while it leaves in place enters again later', async () => {
    const log: string[] = []
    const dones: Record<string, () => void> = {}
    const data = ref<any>({
      visible: true,
      more: true,
      afterEnter: () => {},
      onEnter: (el: Element) => log.push('enter:' + el.id),
      onLeave: (el: Element, done: () => void) => {
        log.push('leave:' + el.id)
        dones[el.id] = done
      },
    })
    const Item = compile(
      `<template>
        <div id="a" v-show="data.visible">a</div>
        <span v-if="data.more" id="more">more</span>
      </template>`,
      data,
    )
    const App = compile(
      `<template>
        <TransitionGroup :css="false" @after-enter="data.afterEnter" @enter="data.onEnter" @leave="data.onLeave">
          <components.Item key="item" />
        </TransitionGroup>
      </template>`,
      data,
      { Item },
    )
    define(App as any).render()

    data.value.visible = false
    await nextTick()

    data.value.more = false
    await nextTick()
    dones.more()
    await nextTick()
    // a new handler makes the group resolve its hooks again, under the key
    // the surviving root has now
    data.value.afterEnter = () => {}
    await nextTick()

    dones.a()
    await nextTick()

    data.value.more = true
    await nextTick()
    data.value.afterEnter = () => {}
    await nextTick()

    data.value.visible = true
    await nextTick()
    expect(log).toEqual(['leave:a', 'leave:more', 'enter:more', 'enter:a'])
  })

  describe('inside ShadowRoot without tag', () => {
    afterEach(() => vi.restoreAllMocks())

    const renderInShadow = (
      tpl: string,
      data: Ref<any>,
      getTop: (el: Element, shadow: ShadowRoot) => number,
      onClone?: (el: Element) => void,
    ) => {
      const { host, render } = define(compile(tpl, data) as any)
      const shadow = host.attachShadow({ mode: 'open' })
      vi.spyOn(window, 'getComputedStyle').mockImplementation(el => {
        if (el.classList.contains('v-move')) onClone?.(el)
        return {
          transitionDelay: '0s',
          transitionDuration: '0.1s',
          transitionProperty: 'transform',
        } as CSSStyleDeclaration
      })
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
        function (this: Element) {
          return {
            left: 0,
            top: getTop(this, shadow),
            width: 0,
            height: 0,
          } as DOMRect
        },
      )
      render(undefined, shadow)
      return shadow
    }

    test('moves reordered children directly inside a ShadowRoot', async () => {
      const cloneParents: (Node | null)[] = []
      const data = ref({ items: ['a', 'b'] })
      const shadow = renderInShadow(
        `<template><TransitionGroup><div v-for="i in data.items" :key="i">{{ i }}</div></TransitionGroup></template>`,
        data,
        (el, s) => Array.from(s.children).indexOf(el) * 50,
        el => cloneParents.push(el.parentNode),
      )

      data.value.items = ['b', 'a']
      await nextTick()

      const divs = Array.from(shadow.querySelectorAll('div'))
      expect(divs.map(el => el.textContent)).toEqual(['b', 'a'])
      expect(cloneParents).toEqual([shadow])
      expect(divs.every(el => el.classList.contains('v-move'))).toBe(true)
    })

    test('compensates nested group origin shift inside a ShadowRoot', async () => {
      const data = ref({ outer: ['a', 'b'], inner: [1] })
      const shadow = renderInShadow(
        `<template><TransitionGroup><div v-for="o in data.outer" :key="o" class="outer" :data-id="o"><TransitionGroup><span v-for="i in data.inner" :key="i" class="inner">{{ i }}</span></TransitionGroup></div></TransitionGroup></template>`,
        data,
        (el, s) => {
          const outer = el.closest('.outer') as HTMLElement | null
          if (!outer) return 0
          const idx = Array.from(s.querySelectorAll('.outer')).indexOf(outer)
          const flip = outer.classList.contains('v-move')
            ? outer.dataset.id === 'a'
              ? -100
              : 100
            : 0
          return idx * 100 + flip
        },
      )

      data.value.outer = ['b', 'a']
      data.value.inner = [1, 2]
      await nextTick()

      const outerA = shadow.querySelector('.outer[data-id="a"]')!
      expect(outerA.classList.contains('v-move')).toBe(true)
      expect(outerA.querySelector('.inner')!.classList.contains('v-move')).toBe(
        false,
      )
    })

    test('returns false in hasCSSTransform for a detached fragment root', () => {
      expect(
        hasCSSTransform(
          document.createElement('div'),
          document.createTextNode(''),
          'v-move',
        ),
      ).toBe(false)
    })
  })

  describe('preserves applyGroup across dynamic branches', () => {
    test('v-if empty state <-> v-else v-for round-trip', async () => {
      const log: string[] = []
      const data = ref<any>({
        empty: true,
        items: ['a', 'b'],
        onEnter: (el: Element) => log.push('enter:' + el.textContent),
        onLeave: (el: Element, done: () => void) => {
          log.push('leave:' + el.textContent)
          done()
        },
      })
      define(
        compile(
          `<template><TransitionGroup tag="ul" :css="false" @enter="data.onEnter" @leave="data.onLeave">
            <li v-if="data.empty" key="empty">empty</li>
            <template v-else><li v-for="i in data.items" :key="i">{{ i }}</li></template>
          </TransitionGroup></template>`,
          data,
        ) as any,
      ).render()

      for (const [empty, expected] of [
        [false, ['leave:empty', 'enter:a', 'enter:b']],
        [true, ['leave:a', 'leave:b', 'enter:empty']],
        [false, ['leave:empty', 'enter:a', 'enter:b']],
      ] as const) {
        log.length = 0
        data.value.empty = empty
        await nextTick()
        expect(log).toEqual(expected)
      }

      log.length = 0
      data.value.items.push('c')
      await nextTick()
      expect(log).toEqual(['enter:c'])

      const measure = vi.spyOn(Element.prototype, 'getBoundingClientRect')
      try {
        data.value.items.reverse()
        await nextTick()
        expect(measure).toHaveBeenCalled()
      } finally {
        measure.mockRestore()
      }
    })

    test('multi-root <template v-if> / <template v-else>', async () => {
      const entered: string[] = []
      const leaves: (() => void)[] = []
      const onAfterLeave = vi.fn()
      const data = ref<any>({
        show: true,
        onEnter: (el: Element) => entered.push(el.textContent!),
        onLeave: (_: Element, done: () => void) => leaves.push(done),
        onAfterLeave,
      })
      const { host } = define(
        compile(
          `<template><TransitionGroup tag="div" :css="false" @enter="data.onEnter" @leave="data.onLeave" @after-leave="data.onAfterLeave">
            <template v-if="data.show"><span key="a1">a1</span><span key="a2">a2</span></template>
            <template v-else><span key="b1">b1</span><span key="b2">b2</span></template>
          </TransitionGroup></template>`,
          data,
        ) as any,
      ).render()
      const texts = () =>
        Array.from(host.querySelectorAll('span'), el => el.textContent)

      data.value.show = false
      await nextTick()
      expect(entered).toEqual(['b1', 'b2'])
      expect(leaves).toHaveLength(2)
      expect(texts()).toEqual(['a1', 'a2', 'b1', 'b2'])

      // toggling back mid-leave early-removes both leaving roots
      data.value.show = true
      await nextTick()
      expect(onAfterLeave).toHaveBeenCalledTimes(2)
      expect(entered).toEqual(['b1', 'b2', 'a1', 'a2'])
      expect(texts()).toEqual(['b1', 'b2', 'a1', 'a2'])
      leaves.forEach(done => done())
      await nextTick()
      expect(texts()).toEqual(['a1', 'a2'])
    })

    test('<Comp v-if> (multi-root + reactive prop) and <component :is>', async () => {
      const entered: string[] = []
      const data = ref<any>({
        show: false,
        active: false,
        view: 'A',
        onEnter: (el: Element) => entered.push(el.textContent!),
      })
      const Multi = compile(
        `<script vapor>const props = defineProps({ active: Boolean })</script>
        <template><span key="m1" :class="{ active: props.active }">m1</span><span key="m2">m2</span></template>`,
        data,
      )
      const CompA = compile(`<template><i key="ca">A</i></template>`, data)
      const CompB = compile(
        `<template><i key="cb1">B1</i><i key="cb2">B2</i></template>`,
        data,
      )
      define(
        compile(
          `<script setup vapor>
            const data = _data
            const { Multi, CompA, CompB } = _components
          </script>
          <template><TransitionGroup tag="div" :css="false" @enter="data.onEnter">
            <Multi v-if="data.show" key="multi" :active="data.active" />
            <component :is="data.view === 'A' ? CompA : CompB" :key="data.view" />
          </TransitionGroup></template>`,
          data,
          { Multi, CompA, CompB },
        ) as any,
      ).render()

      data.value.show = true
      data.value.view = 'B'
      await nextTick()
      expect(entered).toEqual(['m1', 'm2', 'B1', 'B2'])

      const measure = vi.spyOn(Element.prototype, 'getBoundingClientRect')
      try {
        data.value.active = true
        await nextTick()
        expect(measure).toHaveBeenCalled()
      } finally {
        measure.mockRestore()
      }
    })

    test('bare Comment branch -> v-for branch switch', async () => {
      const entered: string[] = []
      const show = ref(false)
      const items = ref(['a', 'b'])
      define({
        setup() {
          return createComponent(
            VaporTransitionGroup,
            () => ({
              tag: 'ul',
              css: false,
              onEnter: (el: Element) => entered.push(el.textContent!),
            }),
            {
              default: () =>
                createIf(
                  () => (show.value ? 0 : 1),
                  i =>
                    i === 0
                      ? createFor(
                          () => items.value,
                          item => {
                            const el = template(`<li></li>`)() as HTMLElement
                            el.textContent = String(item.value)
                            return el
                          },
                          item => item,
                        )
                      : document.createComment('empty'),
                  VaporIfFlags.CHAIN,
                ),
            },
          )
        },
      }).render()

      show.value = true
      await nextTick()
      show.value = false
      await nextTick()
      show.value = true
      await nextTick()
      items.value.push('c')
      await nextTick()
      expect(entered).toEqual(['a', 'b', 'a', 'b', 'c'])
    })

    test('initial-mount slot fallback keys apart from content and animates multi-root fallback', async () => {
      const entered: string[] = []
      const leaves: (() => void)[] = []
      const onAfterLeave = vi.fn()
      const data = ref<any>({
        show: false,
        onEnter: (el: Element) => entered.push(el.textContent!),
        onLeave: (_: Element, done: () => void) => leaves.push(done),
        onAfterLeave,
      })
      const Wrapper = compile(
        `<template><TransitionGroup tag="ul" :css="false" @enter="data.onEnter" @leave="data.onLeave" @after-leave="data.onAfterLeave">
          <slot><li key="x">fb1</li><li key="y">fb2</li></slot>
        </TransitionGroup></template>`,
        data,
      )
      const { host } = define(
        compile(
          `<template><components.Wrapper><li v-if="data.show" key="x">content</li></components.Wrapper></template>`,
          data,
          { Wrapper },
        ) as any,
      ).render()
      const texts = () =>
        Array.from(host.querySelectorAll('li'), li => li.textContent)
      expect(texts()).toEqual(['fb1', 'fb2'])

      // fallback keys apart from content: leaving fallback is not early-removed
      data.value.show = true
      await nextTick()
      expect(texts()).toEqual(['fb1', 'fb2', 'content'])
      expect(onAfterLeave).not.toHaveBeenCalled()
      leaves.splice(0).forEach(done => done())
      await nextTick()
      expect(texts()).toEqual(['content'])

      data.value.show = false
      await nextTick()
      expect(entered).toEqual(['content', 'fb1', 'fb2'])
      expect(texts()).toEqual(['content', 'fb1', 'fb2'])
      leaves.splice(0).forEach(done => done())
      await nextTick()
      expect(texts()).toEqual(['fb1', 'fb2'])
    })
  })

  describe('list rows keyed under their owner', () => {
    const render = (children: string, extra: Record<string, any>) => {
      const onAfterLeave = vi.fn()
      const data = ref<any>({
        // never done: the leave is held
        onLeave: (_: Element, done: () => void) => {},
        onAfterLeave,
        ...extra,
      })
      const List = compile(
        `<script setup vapor>
          const props = defineProps({ items: Array })
        </script>
        <template>
          <li v-for="item in props.items" :key="item">{{ item }}</li>
        </template>`,
        data,
      )
      const { host } = define(
        compile(
          `<template>
            <TransitionGroup tag="ul" :css="false" @leave="data.onLeave" @after-leave="data.onAfterLeave">
              ${children}
            </TransitionGroup>
          </template>`,
          data,
          { List },
        ) as any,
      ).render()
      const rows = () =>
        Array.from(host.querySelectorAll('li')) as (HTMLElement &
          TransitionBlock)[]
      const texts = () =>
        rows()
          .map(li => li.textContent)
          .join(' ')
      return { data, List, onAfterLeave, rows, texts }
    }
    const reAdd = async ({
      data,
      onAfterLeave,
      texts,
    }: ReturnType<typeof render>) => {
      data.value.items = ['b']
      await nextTick()
      expect(texts()).toBe('a b')
      expect(onAfterLeave).not.toHaveBeenCalled()

      // back while it still leaves: the row early-removes its leaving copy
      data.value.items = ['a', 'b']
      await nextTick()
      expect(texts()).toBe('a b')
      expect(onAfterLeave).toHaveBeenCalledTimes(1)
    }

    test.each([0, 1, 2])(
      'rows of a component list growing from %i',
      async n => {
        const all = ['a', 'b', 'c']
        const { data, List, rows } = render(
          `<components.List key="list" :items="data.items" />`,
          { items: all.slice(0, n) },
        )
        for (let i = n; i < all.length; i++) {
          data.value.items.push(all[i])
          await nextTick()
        }
        expect(rows().map(li => li.$tkey)).toEqual(['lista', 'listb', 'listc'])
        expect(rows().every(li => li.$ttype === List)).toBe(true)
      },
    )

    test('re-adding a leaving row of a component list', async () => {
      await reAdd(
        render(`<components.List key="list" :items="data.items" />`, {
          items: ['a', 'b'],
        }),
      )
    })

    test('re-adding a leaving row of a v-else list', async () => {
      await reAdd(
        render(
          `<li v-if="data.empty" key="empty">empty</li>
              <template v-else>
                <li v-for="item in data.items" :key="item">{{ item }}</li>
              </template>`,
          { empty: false, items: ['a', 'b'] },
        ),
      )
    })

    test('component lists sharing a row key', async () => {
      const { data, onAfterLeave, texts } = render(
        `<components.List key="one" :items="data.one" />
              <components.List key="two" :items="data.two" />`,
        { one: ['a'], two: ['b'] },
      )
      data.value.one.push('x')
      await nextTick()
      data.value.one.pop()
      await nextTick()
      expect(texts()).toBe('a x b')

      // the same row key in the other list: the leave keeps running
      data.value.two.push('x')
      await nextTick()
      expect(texts()).toBe('a x b x')
      expect(onAfterLeave).not.toHaveBeenCalled()
    })
  })

  test('another dynamic slot changing keeps the rows and enters none', async () => {
    const seen: Record<string, any> = {}
    await renderParity(
      {
        App: `<template>
          <TransitionGroup tag="ul" :css="false" @before-enter="data.onEnter">
            <template v-if="data.show" #default>
              <li v-for="i in data.items" :key="i">{{ i }}</li>
            </template>
            <template v-if="data.other" #other>x</template>
          </TransitionGroup>
        </template>`,
      },
      () => {
        const entered: string[] = []
        return ref<any>({
          show: true,
          other: false,
          items: ['a', 'b'],
          entered,
          onEnter: (el: Element) => entered.push(el.textContent!),
        })
      },
      async (data, root, mode) => {
        const rows = Array.from(root.querySelectorAll('li'))
        data.value.other = true
        await nextTick()
        const after = root.querySelectorAll('li')
        seen[mode] = {
          kept: rows.length === 2 && rows.every((el, i) => el === after[i]),
          entered: data.value.entered.slice(),
        }
      },
    )
    expect(seen.vdom).toEqual({ kept: true, entered: [] })
    expect(seen.vapor).toEqual(seen.vdom)
  })

  // without tag the rows are the group's root: what follows a component's
  // root follows them through a slot switch
  describe('a conditional default slot without tag is the root', () => {
    const group = (attrs = '') => `<TransitionGroup :css="false"${attrs}>
      <template v-if="data.show" #default>
        <b key="row">row</b>
      </template>
    </TransitionGroup>`

    test('fallthrough attrs and css vars reach the new rows', async () => {
      const data = ref<any>({ show: true, label: 'first', color: 'red' })
      const App = compile(
        `<script setup vapor>
          const data = _data
        </script>
        <template>
          ${group(' :data-label="data.label"')}
        </template>
        <style>
          b { color: v-bind('data.color') }
        </style>`,
        data,
      )
      const root = document.createElement('div')
      const app = createVaporApp(App)
      app.mount(root)
      const first = root.querySelector('b')!
      const vars = first.style.cssText
      expect(vars).toContain('red')

      data.value.show = false
      await nextTick()
      data.value.label = 'second'
      await nextTick()
      data.value.show = true
      await nextTick()
      const second = root.querySelector('b')!
      expect(second).not.toBe(first)
      expect(second.style.cssText).toBe(vars)
      expect(second.dataset.label).toBe('second')
      // the row that left is no longer written to
      expect(first.dataset.label).toBe('first')
      app.unmount()
    })

    test('a vdom parent anchors on the current rows', async () => {
      const data = ref<any>({ show: true, ids: ['panel'] })
      const Panel = compile(`<template>${group()}</template>`, data)
      const App = compile(
        `<script setup>
          const data = _data
          const components = _components
        </script>
        <template>
          <main>
            <component
              v-for="id in data.ids"
              :key="id"
              :is="id === 'panel' ? components.Panel : 'i'"
            />
          </main>
        </template>`,
        data,
        { Panel },
        { vapor: false },
      )
      const root = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin).mount(root)
      const tags = () =>
        Array.from(root.querySelector('main')!.children, el => el.tagName)

      data.value.show = false
      await nextTick()
      data.value.ids = ['before', 'panel']
      await nextTick()
      expect(tags()).toEqual(['I'])
      data.value.show = true
      await nextTick()
      expect(tags()).toEqual(['I', 'B'])
      app.unmount()
    })
  })

  // A branch that is not rendered misses the refresh a props change gives the
  // mounted rows, and resolves its next root from the hooks it holds.
  describe('hooks held by a cached branch', () => {
    const leaf = `<template>
      <i v-if="data.first">one</i>
      <b v-else>two</b>
    </template>`
    const other = `<template><em>other</em></template>`
    const makeData = () => {
      const events: string[] = []
      const enter = (label: string) => (el: Element) =>
        events.push(label + ':' + el.textContent)
      return ref<any>({ first: true, cached: true, events, enter })
    }
    // caches the leaf, replaces the handler, switches the cached root
    const switchWhileCached = async (data: Ref<any>, root: Element) => {
      data.value.onEnter = data.value.enter('old')
      await nextTick()
      data.value.cached = false
      await nextTick()
      expect(root.textContent).toBe('other')
      data.value.onEnter = data.value.enter('new')
      await nextTick()
      data.value.events.length = 0
      data.value.first = false
      await nextTick()
      const cached = data.value.events.slice()
      data.value.cached = true
      await nextTick()
      expect(root.textContent).toBe('two')
      return cached
    }

    test('a vapor group hands them its current props', async () => {
      const data = makeData()
      const Leaf = compile(leaf, data)
      const Other = compile(other, data)
      const Row = compile(
        `<script setup>
          const data = _data
          const components = _components
        </script>
        <template>
          <KeepAlive>
            <components.Leaf v-if="data.cached" />
            <components.Other v-else />
          </KeepAlive>
        </template>`,
        data,
        { Leaf, Other },
        { vapor: false },
      )
      const App = compile(
        `<template>
          <TransitionGroup tag="div" :css="false" :onBeforeEnter="data.onEnter">
            <components.Row key="row" />
          </TransitionGroup>
        </template>`,
        data,
        { Row },
      )
      const root = document.createElement('div')
      const app = createVaporApp(App)
      app.use(vaporInteropPlugin).mount(root)
      expect(await switchWhileCached(data, root)).toEqual(['new:two'])
      app.unmount()
    })

    test('a vdom group leaves them the props of its last render', async () => {
      const seen: Record<string, string[]> = {}
      for (const vapor of [false, true]) {
        const data = makeData()
        const sfc = (template: string, components = {}) =>
          compile(
            `<script setup>
              const data = _data
              const components = _components
            </script>
            ${template}`,
            data,
            components,
            { vapor },
          )
        const Group = compile(
          `<script setup>
            const data = _data
          </script>
          <template>
            <TransitionGroup tag="div" :css="false" :onBeforeEnter="data.onEnter">
              <slot />
            </TransitionGroup>
          </template>`,
          data,
          {},
          { vapor: false },
        )
        const App = sfc(
          `<template>
            <components.Group>
              <KeepAlive key="cache">
                <components.Leaf v-if="data.cached" />
                <components.Other v-else />
              </KeepAlive>
            </components.Group>
          </template>`,
          { Group, Leaf: sfc(leaf), Other: sfc(other) },
        )
        const root = document.createElement('div')
        const app = vapor ? createVaporApp(App) : createApp(App)
        app.use(vaporInteropPlugin).mount(root)
        seen[vapor ? 'vapor' : 'vdom'] = await switchWhileCached(data, root)
        app.unmount()
      }
      expect(seen.vdom).toEqual(['old:two'])
      expect(seen.vapor).toEqual(seen.vdom)
    })
  })

  // A Suspense hands the effects it buffered to a pending ancestor and also
  // queues them after its own leave, so a group's flush can arrive twice.
  test('a move flush that threw is not replayed when an outer Suspense resolves', async () => {
    let mounted = 0
    const errors: string[] = []
    const onError = (err: Error) => errors.push(err.name)
    // removes its empty clone, so measuring the move class throws
    if (!customElements.get('self-removing-row')) {
      customElements.define(
        'self-removing-row',
        class extends HTMLElement {
          connectedCallback() {
            if (!this.textContent) this.remove()
          }
        },
      )
    }

    let resolveInner!: () => void
    let resolveOuter!: () => void
    const inner = new Promise<void>(r => (resolveInner = r))
    const outer = new Promise<void>(r => (resolveOuter = r))
    let finishInnerLeave!: () => void
    let finishOuterLeave!: () => void
    const data = ref<any>({
      inner: false,
      outer: false,
      rows: ['a', 'b'],
      holdInner: (_: Element, done: () => void) => (finishInnerLeave = done),
      holdOuter: (_: Element, done: () => void) => (finishOuterLeave = done),
      outerResolved: () => nextTick().catch(onError),
    })

    const Group = compile(
      `<template>
        <TransitionGroup tag="ul" move-class="list-move" :css="false">
          <self-removing-row v-for="row in data.rows" :key="row">{{ row }}</self-removing-row>
        </TransitionGroup>
      </template>`,
      data,
      {},
      {
        compilerOptions: {
          isCustomElement: (tag: string) => tag === 'self-removing-row',
        },
      },
    )
    const vdom = (template: string, components: object) =>
      compile(
        `<script setup>
          const data = _data
          const components = _components
        </script>
        ${template}`,
        data,
        components,
        { vapor: false },
      )
    const Slow = defineComponent({
      async setup() {
        await inner
        return () => h('s', 'slow')
      },
    })
    const Next = defineComponent({
      async setup() {
        onMounted(() => mounted++)
        await outer
        return () => h('p', 'next')
      },
    })
    const Page = vdom(
      `<template>
        <div>
          <components.Group />
          <components.Slow />
        </div>
      </template>`,
      { Group, Slow },
    )
    const Layout = vdom(
      `<template>
        <section>
          <Transition mode="out-in" :css="false" @leave="data.holdInner">
            <Suspense>
              <components.Page v-if="data.inner" />
              <b v-else>old</b>
            </Suspense>
          </Transition>
        </section>
      </template>`,
      { Page },
    )
    const App = vdom(
      `<template>
        <Transition :css="false" @leave="data.holdOuter">
          <Suspense @resolve="data.outerResolved">
            <components.Next v-if="data.outer" />
            <components.Layout v-else />
          </Suspense>
        </Transition>
      </template>`,
      { Layout, Next },
    )

    const root = document.createElement('div')
    document.body.appendChild(root)
    const app = createApp(App)
    app.use(vaporInteropPlugin).mount(root)
    try {
      // reorder inside the pending inner page, then start the outer switch
      data.value.inner = true
      await nextTick()
      data.value.rows = ['b', 'a']
      await nextTick()
      data.value.outer = true
      await nextTick()
      expect(root.textContent).toBe('old')

      resolveInner()
      await timeout()
      finishInnerLeave()
      await nextTick().catch(onError)
      expect(root.textContent).toBe('baslow')
      expect(errors).toEqual(['NotFoundError'])

      resolveOuter()
      await timeout()
      finishOuterLeave()
      await nextTick()
      expect(root.textContent).toBe('next')
      expect({ errors, mounted }).toEqual({
        errors: ['NotFoundError'],
        mounted: 1,
      })
    } finally {
      app.unmount()
      root.remove()
    }
  })

  describe('wrapper namespace', () => {
    const svgNS = 'http://www.w3.org/2000/svg'
    const mathmlNS = 'http://www.w3.org/1998/Math/MathML'
    const htmlNS = 'http://www.w3.org/1999/xhtml'

    const group = (tag: string, row: string, attrs = '') =>
      `<TransitionGroup tag="${tag}" :css="false"${attrs}>
        <${row} v-for="i in data.items" :key="i" />
      </TransitionGroup>`

    // the namespace of the wrapper and of its first row, in each mode
    async function wrapperNamespaces(
      srcs: Record<string, string>,
      wrapper: string,
    ) {
      const seen: Record<string, (string | null)[]> = {}
      await renderParity(
        srcs,
        () => ref<any>({ show: true, items: [1], svg: 'svg', math: 'math' }),
        (_, root, mode) => {
          const el = root.querySelector(wrapper)!
          seen[mode] = [el.namespaceURI, el.firstElementChild!.namespaceURI]
        },
      )
      return seen
    }

    test('under <svg>', async () => {
      const seen = await wrapperNamespaces(
        {
          App: `<template>
            <svg>
              ${group('g', 'circle')}
            </svg>
          </template>`,
        },
        'g',
      )
      expect(seen.vdom).toEqual([svgNS, svgNS])
      expect(seen.vapor).toEqual(seen.vdom)
    })

    test('as a branch root under <svg>', async () => {
      const seen = await wrapperNamespaces(
        {
          App: `<template>
            <svg>
              ${group('g', 'circle', ' v-if="data.show"')}
            </svg>
          </template>`,
        },
        'g',
      )
      expect(seen.vdom).toEqual([svgNS, svgNS])
      expect(seen.vapor).toEqual(seen.vdom)
    })

    test('under <math>', async () => {
      const seen = await wrapperNamespaces(
        {
          App: `<template>
            <math>
              ${group('mrow', 'mi')}
            </math>
          </template>`,
        },
        'mrow',
      )
      expect(seen.vdom).toEqual([mathmlNS, mathmlNS])
      expect(seen.vapor).toEqual(seen.vdom)
    })

    test('under <foreignObject> is html again', async () => {
      const seen = await wrapperNamespaces(
        {
          App: `<template>
            <svg>
              <foreignObject>
                ${group('div', 'span')}
              </foreignObject>
            </svg>
          </template>`,
        },
        'div',
      )
      expect(seen.vdom).toEqual([htmlNS, htmlNS])
      expect(seen.vapor).toEqual(seen.vdom)
    })

    // the <svg> is in another template: the tag names the namespace
    test('as a component root under the <svg> of its parent', async () => {
      const seen = await wrapperNamespaces(
        {
          App: `<template>
            <svg>
              <components.Child />
            </svg>
          </template>`,
          Child: `<template>
            ${group('g', 'circle')}
          </template>`,
        },
        'g',
      )
      expect(seen.vdom).toEqual([svgNS, svgNS])
      expect(seen.vapor).toEqual(seen.vdom)
    })

    test('as slot content under the <svg> of the child', async () => {
      const seen = await wrapperNamespaces(
        {
          App: `<template>
            <components.Chart>
              ${group('g', 'circle')}
            </components.Chart>
          </template>`,
          Chart: `<template>
            <svg>
              <slot />
            </svg>
          </template>`,
        },
        'g',
      )
      expect(seen.vdom).toEqual([svgNS, svgNS])
      expect(seen.vapor).toEqual(seen.vdom)
    })

    test('an <svg> wrapper', async () => {
      const seen = await wrapperNamespaces(
        {
          App: `<template>
            ${group('svg', 'circle')}
          </template>`,
        },
        'svg',
      )
      expect(seen.vdom).toEqual([svgNS, svgNS])
      expect(seen.vapor).toEqual(seen.vdom)
    })

    // <svg> and <math> open their own namespace, whatever the tag comes from
    test.each([
      ['svg', 'circle', svgNS],
      ['math', 'mi', mathmlNS],
    ])('a bound <%s> tag', async (tag, row, ns) => {
      const seen = await wrapperNamespaces(
        {
          App: `<template>
            <TransitionGroup :tag="data.${tag}" :css="false">
              <${row} v-for="i in data.items" :key="i" />
            </TransitionGroup>
          </template>`,
        },
        tag,
      )
      expect(seen.vdom).toEqual([ns, ns])
      expect(seen.vapor).toEqual(seen.vdom)
    })

    test('an <svg> wrapper inside mathml', async () => {
      const seen = await wrapperNamespaces(
        {
          App: `<template>
            <math>
              <annotation-xml>
                ${group('svg', 'circle')}
              </annotation-xml>
            </math>
          </template>`,
        },
        'svg',
      )
      expect(seen.vdom[0]).toBe(svgNS)
      expect(seen.vapor[0]).toBe(svgNS)
    })

    // the namespace of a static tag is not the one of a tag replacing it
    test('a tag another prop source replaces', async () => {
      const seen = await wrapperNamespaces(
        {
          App: `<template>
            ${group('svg', 'span', ` v-bind="{ tag: 'button' }"`)}
          </template>`,
        },
        'button',
      )
      expect(seen.vdom).toEqual([htmlNS, htmlNS])
      expect(seen.vapor).toEqual(seen.vdom)
    })

    test('an ns attribute of the user stays an attribute', async () => {
      const seen: Record<string, (string | null)[]> = {}
      await renderParity(
        {
          App: `<template>
            ${group('button', 'span', ' ns="1"')}
          </template>`,
        },
        () => ref<any>({ items: [1] }),
        (_, root, mode) => {
          const el = root.querySelector('button')!
          seen[mode] = [el.namespaceURI, el.getAttribute('ns')]
        },
      )
      expect(seen.vdom).toEqual([htmlNS, '1'])
      expect(seen.vapor).toEqual(seen.vdom)
    })
  })

  test('static tag with conditional default slot keeps container and runs child leave', async () => {
    let leaveDone: (() => void) | undefined
    const onLeave = vi.fn((_el: Element, done: () => void) => {
      leaveDone = done
    })
    const data = ref({ show: true, items: ['a'], onLeave })
    const App = compile(
      `<template>
        <TransitionGroup tag="ul" :css="false" @leave="data.onLeave">
          <template v-if="data.show" #default>
            <li v-for="i in data.items" :key="i">{{ i }}</li>
          </template>
        </TransitionGroup>
      </template>`,
      data,
    )
    const { host } = define(App as any).render()
    const ul = host.querySelector('ul')!
    expect(ul.querySelectorAll('li').length).toBe(1)

    data.value.show = false
    await nextTick()
    expect(host.querySelector('ul')).toBe(ul)
    expect(onLeave).toHaveBeenCalledOnce()
    expect(ul.querySelectorAll('li').length).toBe(1)

    leaveDone!()
    await nextTick()
    expect(ul.querySelectorAll('li').length).toBe(0)
  })

  test('nested Transition child inside TransitionGroup keeps its own hooks', async () => {
    const groupEnter = vi.fn()
    const innerEnter = vi.fn()
    const data = ref({ show: false, groupEnter, innerEnter })
    const App = compile(
      `<template>
        <TransitionGroup tag="div" :css="false" @before-enter="data.groupEnter">
          <Transition key="t" :css="false" @before-enter="data.innerEnter">
            <span v-if="data.show">inner</span>
          </Transition>
        </TransitionGroup>
      </template>`,
      data,
    )
    const { host } = define(App as any).render()
    data.value.show = true
    await nextTick()
    expect(host.textContent).toBe('inner')
    expect(innerEnter).toHaveBeenCalledOnce()
    expect(groupEnter).not.toHaveBeenCalled()
  })

  test('appear triggers on hidden v-show row like vdom', async () => {
    const onBeforeAppear = vi.fn()
    const onAppear = vi.fn((_el: Element, done: () => void) => done())
    const data = ref({ show: false, onBeforeAppear, onAppear })
    const App = compile(
      `<template>
        <TransitionGroup
          tag="ul"
          appear
          :css="false"
          @before-appear="data.onBeforeAppear"
          @appear="data.onAppear"
        >
          <li key="a" v-show="data.show">a</li>
        </TransitionGroup>
      </template>`,
      data,
    )
    const { host } = define(App as any).render()
    await nextTick()
    expect((host.querySelector('li') as HTMLElement).style.display).toBe('none')
    expect(onBeforeAppear).toHaveBeenCalledOnce()
    expect(onAppear).toHaveBeenCalledOnce()
  })

  test('unmounts a vdom row when the wrapper tag changes', async () => {
    const unmounted = vi.fn()
    const label = ref('row')
    const Row = defineComponent({
      unmounted,
      render: () => h('li', label.value),
    })
    const data = ref({ tag: 'ul' })
    const App = compile(
      `<template>
        <TransitionGroup :tag="data.tag" :css="false">
          <components.Row key="row" />
        </TransitionGroup>
      </template>`,
      data,
      { Row },
    )
    const host = document.createElement('div')
    const app = createVaporApp(App)
    app.use(vaporInteropPlugin).mount(host)
    try {
      const previous = host.querySelector('ul li')!
      data.value.tag = 'ol'
      await nextTick()
      label.value = 'next'
      await nextTick()
      expect(host.querySelector('ol li')!.textContent).toBe('next')
      expect(previous.textContent).toBe('row')
      expect(unmounted).toHaveBeenCalledOnce()
    } finally {
      app.unmount()
    }
  })

  test.each([true, false])(
    'relays an outer Transition to each new wrapper tag (vapor parent: %s)',
    async vapor => {
      const events: string[] = []
      const data = ref({
        tag: 'ul',
        enter: (el: Element) => events.push('enter ' + el.tagName),
        leave: (el: Element) => events.push('leave ' + el.tagName),
      })
      const Group = compile(
        `<template>
          <TransitionGroup :tag="data.tag" :css="false">
            <li key="row">row</li>
          </TransitionGroup>
        </template>`,
        data,
      )
      const App = compile(
        `<script setup>
          const data = _data
          const Group = _components.Group
        </script>
        <template>
          <Transition :css="false" @enter="data.enter" @leave="data.leave">
            <Group />
          </Transition>
        </template>`,
        data,
        { Group },
        { vapor },
      )
      const { host, app } = (vapor ? define : defineInterop)(App).render()
      try {
        data.value.tag = 'ol'
        await nextTick()
        expect(host.querySelector('ol')!.textContent).toBe('row')
        expect(events).toEqual(['leave UL', 'enter OL'])
      } finally {
        app.unmount()
      }
    },
  )

  test('dynamic tag switch skips old-row hook refresh and FLIP measurement', async () => {
    const data = ref({ tag: 'ul', items: ['a', 'b', 'c'] })
    const App = compile(
      `<template>
        <TransitionGroup :tag="data.tag" :css="false">
          <li v-for="i in data.items" :key="i">{{ i }}</li>
        </TransitionGroup>
      </template>`,
      data,
    )
    const { host, app } = define(App as any).render()
    try {
      const oldRows = Array.from(host.querySelectorAll('li')) as any[]
      const oldHooks = oldRows.map(el => el.$transition)
      const rectSpies = oldRows.map(el => vi.spyOn(el, 'getBoundingClientRect'))

      data.value.tag = 'ol'
      await nextTick()

      expect(host.querySelector('ol')!.textContent).toBe('abc')
      oldRows.forEach((el, i) => {
        expect(el.$transition).toBe(oldHooks[i])
        expect(rectSpies[i]).not.toHaveBeenCalled()
      })
    } finally {
      app.unmount()
    }
  })

  test('non-root static TransitionGroup handles enter, leave, and dynamic name', async () => {
    const events: string[] = []
    const leaves: (() => void)[] = []
    const data = ref({
      name: 'a',
      items: ['1', '2'],
      onEnter: (el: Element) => events.push(`enter:${el.textContent}`),
      onLeave: (el: Element, done: () => void) => {
        events.push(`leave:${el.textContent}`)
        leaves.push(done)
      },
    })
    const App = compile(
      `<template>
        <section>
          <TransitionGroup
            tag="ul"
            :name="data.name"
            @enter="data.onEnter"
            @leave="data.onLeave"
          >
            <li v-for="i in data.items" :key="i">{{ i }}</li>
          </TransitionGroup>
        </section>
      </template>`,
      data,
    )
    const { host, app } = define(App as any).render()
    try {
      expect(host.querySelector('section > ul')!.textContent).toBe('12')

      data.value.name = 'b'
      data.value.items.push('3')
      await nextTick()
      expect(events).toEqual(['enter:3'])
      expect(host.querySelector('li:last-child')!.classList).toContain(
        'b-enter-active',
      )

      data.value.items.shift()
      await nextTick()
      expect(events).toEqual(['enter:3', 'leave:1'])
      expect(host.querySelector('ul')!.textContent).toBe('123')
      expect(host.querySelector('li')!.classList).toContain('b-leave-active')

      leaves.splice(0).forEach(done => done())
      await nextTick()
      expect(host.querySelector('ul')!.textContent).toBe('23')
    } finally {
      app.unmount()
    }
  })

  test('single-root TransitionGroup still reacts to dynamic tag via fallthrough attrs', async () => {
    const data = ref({ tag: 'ul', items: ['a', 'b'] })
    const Wrapper = compile(
      `<template>
        <TransitionGroup tag="div" :css="false">
          <li v-for="i in data.items" :key="i">{{ i }}</li>
        </TransitionGroup>
      </template>`,
      data,
    )
    const App = compile(
      `<template>
        <components.Wrapper :tag="data.tag" />
      </template>`,
      data,
      { Wrapper },
    )
    const { host, app } = define(App as any).render()
    try {
      expect(host.querySelector('ul')!.textContent).toBe('ab')

      data.value.tag = 'ol'
      await nextTick()
      expect(host.querySelector('ul')).toBeNull()
      expect(host.querySelector('ol')!.textContent).toBe('ab')
    } finally {
      app.unmount()
    }
  })

  // Rows a dynamic slot renders later belong to the Suspense boundary the
  // group renders in, as in vdom: their mounted hooks wait for it.
  describe('slot rows rendered later inside a pending Suspense', () => {
    test.each([
      ['with a wrapper', 'tag="ul"'],
      ['without a wrapper', ''],
      ['with a dynamic wrapper', ':tag="data.tag"'],
    ])('%s', async (_, tagAttr) => {
      let resolve!: () => void
      const pending = new Promise<void>(r => (resolve = r))
      const data = ref<any>({ show: false, tag: 'ul', log: [] as string[] })
      const Row = compile(
        `<script setup vapor>
          const { onMounted } = Vue
          onMounted(() => _data.value.log.push('row mounted'))
        </script>
        <template><li>row</li></template>`,
        data,
      )
      const Group = compile(
        `<template>
          <TransitionGroup ${tagAttr} :css="false">
            <template v-if="data.show" #default>
              <components.Row key="row" />
            </template>
          </TransitionGroup>
        </template>`,
        data,
        { Row },
      )
      const Slow = defineComponent({
        async setup() {
          await pending
          return () => h('s', 'slow')
        },
      })
      const App = compile(
        `<script setup>
          const data = _data
          const components = _components
        </script>
        <template>
          <Suspense>
            <div><components.Group /><components.Slow /></div>
          </Suspense>
        </template>`,
        data,
        { Group, Slow },
        { vapor: false },
      )
      const root = document.createElement('div')
      const app = createApp(App)
      app.use(vaporInteropPlugin).mount(root)
      try {
        await nextTick()
        data.value.show = true
        await nextTick()
        await nextTick()
        expect(data.value.log).toEqual([])

        resolve()
        await pending
        await timeout()
        await nextTick()
        expect(data.value.log).toEqual(['row mounted'])
        expect(root.textContent).toBe('rowslow')
      } finally {
        app.unmount()
      }
    })
  })

  // A group at the root of a component under an out-in Transition: vdom swaps
  // the wrapper inside the component's own re-render, without the
  // Transition's leave or mode.
  describe('a wrapper switch under an out-in Transition', () => {
    const run = async (vapor: boolean, vaporApp = false) => {
      let finishLeave: (() => void) | undefined
      const data = ref<any>({
        tag: 'ul',
        hold: (_: Element, done: () => void) => (finishLeave = done),
      })
      const List = compile(
        `<script setup${vapor ? ' vapor' : ''}>
          const data = _data
        </script>
        <template>
          <TransitionGroup :tag="data.tag" :css="false">
            <li key="a">a</li>
          </TransitionGroup>
        </template>`,
        data,
        {},
        { vapor },
      )
      const App = compile(
        `<script setup>
          const data = _data
          const components = _components
        </script>
        <template>
          <Transition mode="out-in" :css="false" @leave="data.hold">
            <components.List />
          </Transition>
        </template>`,
        data,
        { List },
        { vapor: vaporApp },
      )
      const root = document.createElement('div')
      const app = vaporApp ? createVaporApp(App) : createApp(App)
      if (vapor && !vaporApp) app.use(vaporInteropPlugin)
      app.mount(root)
      try {
        data.value.tag = 'ol'
        await nextTick()
        const during = [!!root.querySelector('ul'), !!root.querySelector('ol')]
        if (finishLeave) finishLeave()
        await nextTick()
        return { during, after: stripAnchors(root.innerHTML) }
      } finally {
        app.unmount()
      }
    }

    test('vdom control', async () => {
      expect(await run(false)).toEqual({
        during: [false, true],
        after: '<ol><li>a</li></ol>',
      })
    })

    test('vapor', async () => {
      const res = await run(true)
      expect(res.after).toBe('<ol><li>a</li></ol>')
      expect(res.during).toEqual([false, true])
    })

    test('vapor in a vapor Transition', async () => {
      const res = await run(true, true)
      expect(res.after).toBe('<ol><li>a</li></ol>')
      expect(res.during).toEqual([false, true])
    })
  })

  // the tag stays: only the rows inside the wrapper re-render
  test('a dynamic tag keeps its wrapper while a conditional default slot switches', async () => {
    const onLeave = vi.fn((_el: Element, done: () => void) => done())
    const data = ref<any>({ tag: 'ul', show: true, onLeave })
    const App = compile(
      `<template>
        <TransitionGroup :tag="data.tag" :css="false" @leave="data.onLeave">
          <template v-if="data.show" #default>
            <li key="a">a</li>
          </template>
        </TransitionGroup>
      </template>`,
      data,
    )
    const { host } = define(App as any).render()
    const ul = host.querySelector('ul')!
    expect(ul.textContent).toBe('a')

    data.value.show = false
    await nextTick()
    expect(host.querySelector('ul')).toBe(ul)
    expect(ul.textContent).toBe('')
    expect(onLeave).toHaveBeenCalledTimes(1)

    data.value.show = true
    await nextTick()
    expect(host.querySelector('ul')).toBe(ul)
    expect(ul.textContent).toBe('a')
  })

  test('preserves SVG tag namespace through fallthrough attrs wrapping', () => {
    const data = ref({ name: 'fade' })
    const Wrapper = compile(
      `<template>
        <TransitionGroup tag="g" :name="data.name">
          <circle key="x" />
        </TransitionGroup>
      </template>`,
      data,
    )
    const App = compile(
      `<template><svg><components.Wrapper id="test" /></svg></template>`,
      data,
      { Wrapper },
    )
    const { host, app } = define(App as any).render()
    const g = host.querySelector('g')!
    expect(g).toBeTruthy()
    expect(g.id).toBe('test')
    expect(g.namespaceURI).toBe('http://www.w3.org/2000/svg')
    app.unmount()
  })

  test('static TransitionGroup does not degrade to DynamicFragment after dynamic TransitionGroup mounts', () => {
    const data = ref({ tag: 'ul', name: 'fade' })
    const DynamicApp = compile(
      `<template>
        <TransitionGroup :tag="data.tag">
          <li key="a">a</li>
        </TransitionGroup>
      </template>`,
      data,
    )
    const StaticApp = compile(
      `<template>
        <span />
        <TransitionGroup tag="ul" :name="data.name">
          <li key="a">a</li>
        </TransitionGroup>
      </template>`,
      data,
    )
    const { app: dynApp } = define(DynamicApp as any).render()
    dynApp.unmount()
    const { instance, app: staticApp } = define(StaticApp as any).render()
    const tg = (instance!.block as any[])[1]
    // Static TransitionGroup with a static tag mounts <ul> directly without
    // wrapping it in a DynamicFragment.
    expect(tg.block).toBeInstanceOf(Element)
    staticApp.unmount()
  })

  test('skips measuring rows when their resolved inputs stay equal', async () => {
    const onUpdated = vi.fn()
    const data = ref({ items: [1, 2, 3], selected: 0, onUpdated })
    // Leave the input undeclared so dev prop validation cannot mask the update.
    const Item = compile(
      `<template><li>{{ $attrs.active }}</li></template>`,
      data,
    )
    const App = compile(
      `<template>
        <TransitionGroup tag="ul" @vue:updated="data.onUpdated">
          <components.Item
            v-for="id in data.items" :key="id" :active="id === data.selected"
          />
        </TransitionGroup>
      </template>`,
      data,
      { Item },
    )
    const { app, host } = define(App).render()
    await nextTick()
    const measure = vi.spyOn(Element.prototype, 'getBoundingClientRect')
    try {
      data.value.selected = -1
      await nextTick()
      expect(host.textContent).toBe('falsefalsefalse')
      expect(measure).not.toHaveBeenCalled()
      expect(onUpdated).not.toHaveBeenCalled()

      data.value.selected = 2
      await nextTick()
      expect(host.textContent).toBe('falsetruefalse')
      expect(measure).toHaveBeenCalled()
      expect(onUpdated).toHaveBeenCalledTimes(1)
    } finally {
      measure.mockRestore()
      app.unmount()
    }
  })

  test('recognizes a dynamic key when a v-slot binding shadows a setup constant', async () => {
    const item = ref<number | null>(99)
    const Wrap = compile(
      `<script setup vapor>
        defineProps(['id'])
      </script>
      <template><slot :id="id" /></template>`,
      item,
    )
    const Child = compile(
      `<script setup vapor>
        defineProps(['value'])
      </script>
      <template><li>{{ value }}</li></template>`,
      item,
    )
    const App = compile(
      `<script setup vapor>
        const Wrap = _components.Wrap
        const Child = _components.Child
        const id = 99
        const item = _data
      </script>
      <template>
        <Wrap :id="item" v-slot="{ id }">
          <TransitionGroup tag="ul" :css="false">
            <Child v-if="id != null" :key="id" :value="id" />
          </TransitionGroup>
        </Wrap>
      </template>`,
      item,
      { Wrap, Child },
    )
    const { app, host } = define(App).render()
    expect(host.textContent).toBe('99')
    expect('<transition-group> children must be keyed').not.toHaveBeenWarned()

    item.value = 100
    await nextTick()
    expect(host.textContent).toBe('100')
    app.unmount()
  })
})
