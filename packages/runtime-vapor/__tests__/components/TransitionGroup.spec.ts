import {
  VaporTransitionGroup,
  createComponent,
  createFor,
  createIf,
  defineVaporAsyncComponent,
  defineVaporComponent,
  setBlockKey,
  template,
} from '../../src'
import {
  type Ref,
  defineComponent,
  h,
  hasCSSTransform,
  nextTick,
  ref,
} from '@vue/runtime-dom'
import { compile, makeInteropRender, makeRender } from '../_utils'
import type { TransitionBlock } from '../../src/block'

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
        <TransitionGroup>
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
  test('reads tag once instead of re-mounting the children on tag change', async () => {
    const onBeforeEnter = vi.fn()
    const data = ref<any>({ tag: 'ul', items: ['a', 'b'], onBeforeEnter })
    const App = compile(
      `<template>
        <TransitionGroup :tag="data.tag" :css="false" @before-enter="data.onBeforeEnter">
          <li v-for="i in data.items" :key="i">{{ i }}</li>
        </TransitionGroup>
      </template>`,
      data,
    )
    const { host } = define(App as any).render()
    const container = host.firstChild as Element
    const rows = Array.from(container.children)
    expect(container.tagName).toBe('UL')

    data.value.tag = 'ol'
    await nextTick()
    expect(host.firstChild).toBe(container)
    expect(Array.from(container.children)).toEqual(rows)
    expect(onBeforeEnter).not.toHaveBeenCalled()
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
    expect(host.querySelector('ul')!.innerHTML).toBe('')

    data.value.show = true
    await nextTick()
    expect(host.querySelector('ul')!.innerHTML).toBe('<li>a</li><!--for-->')

    data.value.show = false
    await nextTick()
    expect(host.querySelector('ul')!.innerHTML).toBe('')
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
            {
              tag: () => 'ul',
              css: () => false,
              onEnter: () => (el: Element) => entered.push(el.textContent!),
            },
            {
              default: () =>
                createIf(
                  () => show.value,
                  () =>
                    createFor(
                      () => items.value,
                      item => {
                        const el = template(`<li></li>`)() as HTMLElement
                        el.textContent = String(item.value)
                        return el
                      },
                      item => item,
                    ),
                  () => document.createComment('empty'),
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
})
