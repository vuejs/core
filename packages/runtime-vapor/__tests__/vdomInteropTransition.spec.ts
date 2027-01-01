import {
  type Ref,
  Suspense,
  Transition,
  createApp,
  h,
  nextTick,
  ref,
} from '@vue/runtime-dom'
import {
  createVaporApp,
  isFlattenedSlotFragment,
  isForFragment,
  isSlotOutletFragment,
  isVaporComponent,
  vaporInteropPlugin,
} from '../src'
import { isInteropFragment } from '../src/fragment'
import { compile, makeInteropRender, runtimeDom } from './_utils'

const define = makeInteropRender()

type Run = {
  data: Ref<any>
  // ends the latest element held under a hook name
  done: Record<string, () => void>
  // every element still held under a hook name, with its `done`
  held: Record<string, [Element, () => void][]>
  step: (label: string, fn?: () => void) => Promise<void>
}

// compiles `template` as a vapor or vdom SFC over `data`
const sfc = (
  vapor: boolean,
  data: Ref<any>,
  template: string,
  components: Record<string, any> = {},
) =>
  compile(
    `<script setup${vapor ? ' vapor' : ''}>` +
      `const data = _data; const components = _components</script>` +
      `<template>${template}</template>`,
    data,
    components,
    { vapor },
  )

// Runs `act` against the App `makeApp` builds in vapor mode and in the
// all-vdom control, and checks that both record the same steps. Each step
// records the html without anchors and the transition hooks fired since the
// previous step; `enter`/`leave`/`appear` hold their `done`.
async function compareRuns(
  makeApp: (vapor: boolean, data: Ref<any>) => any,
  act: (r: Run) => Promise<void>,
) {
  const runs: string[][] = []
  for (const vapor of [false, true]) {
    const log: string[] = []
    const done: Record<string, () => void> = {}
    const heldCbs: Record<string, [Element, () => void][]> = {}
    const sync = (name: string) => (el: Element) =>
      log.push(`${name}:${el.textContent}`)
    const held = (name: string) => (el: Element, d: () => void) => {
      log.push(`${name}:${el.textContent}`)
      const entry: [Element, () => void] = [el, d]
      const cbs = (heldCbs[name] ||= [])
      cbs.push(entry)
      done[name] = () => {
        const i = cbs.indexOf(entry)
        if (i >= 0) cbs.splice(i, 1)
        d()
      }
    }
    const data = ref<any>({
      show: true,
      alt: false,
      onBeforeEnter: sync('beforeEnter'),
      onEnter: held('enter'),
      onAfterEnter: sync('afterEnter'),
      onEnterCancelled: sync('enterCancelled'),
      onBeforeLeave: sync('beforeLeave'),
      onLeave: held('leave'),
      onAfterLeave: sync('afterLeave'),
      onLeaveCancelled: sync('leaveCancelled'),
      onBeforeAppear: sync('beforeAppear'),
      onAppear: held('appear'),
      onAfterAppear: sync('afterAppear'),
      onAppearCancelled: sync('appearCancelled'),
      // the hooks a wrapper swaps in
      onEnter2: held('enter2'),
      onLeave2: held('leave2'),
    })
    const { app, host, html } = define(makeApp(vapor, data)).render()
    // v-show only leaves a connected element
    document.body.appendChild(host)
    const steps: string[] = []
    const step = async (label: string, fn?: () => void) => {
      if (fn) fn()
      await nextTick()
      steps.push(
        `${label}: ${html().replace(/<!--[^]*?-->/g, '')} | ${log.splice(0).join(' ')}`,
      )
    }
    await step('mount')
    try {
      await act({ data, done, held: heldCbs, step })
    } catch (e: any) {
      e.message += `\n${vapor ? 'vapor' : 'vdom'} steps so far:\n${steps.join('\n')}`
      throw e
    }
    app.unmount()
    host.remove()
    runs.push(steps)
  }
  expect(runs[1]).toEqual(runs[0])
  return runs[0]
}

const hooks =
  `:css="false" @before-enter="data.onBeforeEnter" @enter="data.onEnter" ` +
  `@after-enter="data.onAfterEnter" @enter-cancelled="data.onEnterCancelled" ` +
  `@before-leave="data.onBeforeLeave" @leave="data.onLeave" ` +
  `@after-leave="data.onAfterLeave" @leave-cancelled="data.onLeaveCancelled"`
const appearHooks =
  `appear @before-appear="data.onBeforeAppear" @appear="data.onAppear" ` +
  `@after-appear="data.onAfterAppear" @appear-cancelled="data.onAppearCancelled"`
const wrap = (attrs: string, child = '<slot/>') =>
  `<Transition ${attrs}>${child}</Transition>`

// The entries left in the leaving-node cache of the Transition a vapor
// element transitions under; a vdom element's hooks don't expose the state,
// so the vdom control is not checked.
const leavingEntries = (el: Element) => {
  const hooks = (el as any).$transition
  if (!hooks) return []
  const entries: string[] = []
  for (const bucket of hooks.state.leavingNodes.values()) {
    entries.push(...Object.keys(bucket))
  }
  return entries
}

describe('vapor slot content inside a vdom Transition', () => {
  // A vapor App passes `content` to a vdom Wrapper whose template is
  // `transition` (a `<Transition>` around a `<slot/>`)
  const parity = (
    transition: string,
    content: string,
    act: (r: Run) => Promise<void>,
  ) =>
    compareRuns(
      (vapor, data) =>
        sfc(
          vapor,
          data,
          `<components.Wrapper>${content}</components.Wrapper>`,
          {
            Wrapper: sfc(false, data, transition),
            Child: sfc(vapor, data, `<div v-if="!data.alt">child</div>`),
          },
        ),
      act,
    )

  test('v-if content leaves and enters', async () => {
    const steps = await parity(
      wrap(hooks),
      `<div v-if="data.show">x</div>`,
      async r => {
        await r.step('hide', () => (r.data.value.show = false))
        await r.step('leave done', () => r.done.leave())
        await r.step('show', () => (r.data.value.show = true))
        await r.step('enter done', () => r.done.enter())
      },
    )
    expect(steps).toEqual([
      'mount: <div>x</div> | ',
      'hide: <div>x</div> | beforeLeave:x leave:x',
      'leave done:  | afterLeave:x',
      'show: <div>x</div> | beforeEnter:x enter:x',
      'enter done: <div>x</div> | afterEnter:x',
    ])
  })

  test('v-show content toggles in place, cancelling the pending phase', async () => {
    const steps = await parity(
      wrap(hooks),
      `<div v-show="data.show">x</div>`,
      async r => {
        await r.step('hide', () => (r.data.value.show = false))
        await r.step('show while leaving', () => (r.data.value.show = true))
        await r.step('hide while entering', () => (r.data.value.show = false))
        await r.step('leave done', () => r.done.leave())
      },
    )
    expect(steps).toEqual([
      'mount: <div>x</div> | ',
      'hide: <div>x</div> | beforeLeave:x leave:x',
      'show while leaving: <div style="">x</div> | leaveCancelled:x beforeEnter:x enter:x',
      'hide while entering: <div style="">x</div> | enterCancelled:x beforeLeave:x leave:x',
      'leave done: <div style="display: none;">x</div> | afterLeave:x',
    ])
  })

  test.each(['default', 'out-in', 'in-out'])(
    'v-if/else branches switch under mode %s',
    async mode => {
      const steps = await parity(
        wrap(`mode="${mode}" ${hooks}`),
        `<div v-if="data.show">a</div><p v-else>b</p>`,
        async r => {
          await r.step('swap', () => (r.data.value.show = false))
          if (mode === 'in-out') {
            await r.step('enter done', () => r.done.enter())
            await r.step('leave done', () => r.done.leave())
          } else {
            await r.step('leave done', () => r.done.leave())
            await r.step('enter done', () => r.done.enter())
          }
        },
      )
      expect(steps).toEqual(
        mode === 'out-in'
          ? [
              'mount: <div>a</div> | ',
              'swap: <div>a</div> | beforeLeave:a leave:a',
              'leave done: <p>b</p> | beforeEnter:b afterLeave:a enter:b',
              'enter done: <p>b</p> | afterEnter:b',
            ]
          : mode === 'in-out'
            ? [
                'mount: <div>a</div> | ',
                'swap: <div>a</div><p>b</p> | beforeEnter:b enter:b',
                'enter done: <div>a</div><p>b</p> | afterEnter:b beforeLeave:a leave:a',
                'leave done: <p>b</p> | afterLeave:a',
              ]
            : [
                'mount: <div>a</div> | ',
                'swap: <div>a</div><p>b</p> | beforeLeave:a leave:a beforeEnter:b enter:b',
                'leave done: <p>b</p> | afterLeave:a',
                'enter done: <p>b</p> | afterEnter:b',
              ],
      )
    },
  )

  test('dynamic component content switches under out-in', async () => {
    const steps = await parity(
      wrap(`mode="out-in" ${hooks}`),
      `<component :is="data.show ? 'div' : 'p'">c</component>`,
      async r => {
        await r.step('swap', () => (r.data.value.show = false))
        await r.step('leave done', () => r.done.leave())
      },
    )
    expect(steps).toEqual([
      'mount: <div>c</div> | ',
      'swap: <div>c</div> | beforeLeave:c leave:c',
      'leave done: <p>c</p> | beforeEnter:c afterLeave:c enter:c',
    ])
  })

  test('keyed content swaps', async () => {
    const steps = await parity(
      wrap(hooks),
      `<div :key="data.show">{{ data.show }}</div>`,
      async r => {
        await r.step('swap', () => (r.data.value.show = false))
        await r.step('leave done', () => r.done.leave())
      },
    )
    expect(steps).toEqual([
      'mount: <div>true</div> | ',
      'swap: <div>true</div><div>false</div> | beforeLeave:true leave:true beforeEnter:false enter:false',
      'leave done: <div>false</div> | afterLeave:true',
    ])
  })

  test('appear hooks run on mount, and are cancelled by a leave', async () => {
    const steps = await parity(
      wrap(`${appearHooks} ${hooks}`),
      `<div v-if="data.show">x</div>`,
      async r => {
        await r.step('appear done', () => r.done.appear())
        await r.step('hide', () => (r.data.value.show = false))
      },
    )
    expect(steps).toEqual([
      'mount: <div>x</div> | beforeAppear:x appear:x',
      'appear done: <div>x</div> | afterAppear:x',
      'hide: <div>x</div> | beforeLeave:x leave:x',
    ])
    const cancelled = await parity(
      wrap(`${appearHooks} ${hooks}`),
      `<div v-if="data.show">x</div>`,
      async r => {
        await r.step('hide while appearing', () => (r.data.value.show = false))
      },
    )
    expect(cancelled[1]).toBe(
      'hide while appearing: <div>x</div> | appearCancelled:x beforeLeave:x leave:x',
    )
  })

  test('a leave cancels a pending enter; re-showing early-removes the leaving node', async () => {
    const steps = await parity(
      wrap(hooks),
      `<div v-if="data.show">x</div>`,
      async r => {
        await r.step('hide', () => (r.data.value.show = false))
        await r.step('leave done', () => r.done.leave())
        await r.step('show', () => (r.data.value.show = true))
        await r.step('hide while entering', () => (r.data.value.show = false))
        await r.step('show while leaving', () => (r.data.value.show = true))
        await r.step('enter done', () => r.done.enter())
      },
    )
    expect(steps.slice(3)).toEqual([
      'show: <div>x</div> | beforeEnter:x enter:x',
      'hide while entering: <div>x</div> | enterCancelled:x beforeLeave:x leave:x',
      'show while leaving: <div>x</div> | afterLeave:x beforeEnter:x enter:x',
      'enter done: <div>x</div> | afterEnter:x',
    ])
  })

  test('a slot the wrapper renders later enters, and leaves when the wrapper drops it', async () => {
    const steps = await parity(
      wrap(hooks, '<slot v-if="data.alt"/>'),
      `<div>x</div>`,
      async r => {
        await r.step('on', () => (r.data.value.alt = true))
        await r.step('enter done', () => r.done.enter())
        await r.step('off', () => (r.data.value.alt = false))
        await r.step('leave done', () => r.done.leave())
      },
    )
    expect(steps).toEqual([
      'mount:  | ',
      'on: <div>x</div> | beforeEnter:x enter:x',
      'enter done: <div>x</div> | afterEnter:x',
      'off: <div>x</div> | beforeLeave:x leave:x',
      'leave done:  | afterLeave:x',
    ])
  })

  test('re-resolves hooks when the wrapper re-renders with other transition props', async () => {
    const steps = await parity(
      wrap(`:css="false" :onLeave="data.alt ? data.onLeaveB : data.onLeave"`),
      `<div v-if="data.show">x</div>`,
      async r => {
        r.data.value.onLeaveB = (el: Element, d: () => void) => {
          r.data.value.leftB = el.textContent
          d()
        }
        await r.step('swap hook', () => (r.data.value.alt = true))
        await r.step('hide', () => (r.data.value.show = false))
        await r.step(`left by B: ${r.data.value.leftB}`)
      },
    )
    expect(steps).toEqual([
      'mount: <div>x</div> | ',
      'swap hook: <div>x</div> | ',
      'hide:  | ',
      'left by B: x:  | ',
    ])
  })

  test('component content, and the root the component toggles itself', async () => {
    const steps = await parity(
      wrap(hooks),
      `<components.Child v-if="data.show" />`,
      async r => {
        await r.step('hide', () => (r.data.value.show = false))
        await r.step('leave done', () => r.done.leave())
        await r.step('show', () => (r.data.value.show = true))
        await r.step('enter done', () => r.done.enter())
        await r.step('inner hide', () => (r.data.value.alt = true))
        await r.step('leave done', () => r.done.leave())
        await r.step('inner show', () => (r.data.value.alt = false))
      },
    )
    expect(steps).toEqual([
      'mount: <div>child</div> | ',
      'hide: <div>child</div> | beforeLeave:child leave:child',
      'leave done:  | afterLeave:child',
      'show: <div>child</div> | beforeEnter:child enter:child',
      'enter done: <div>child</div> | afterEnter:child',
      'inner hide: <div>child</div> | beforeLeave:child leave:child',
      'leave done:  | afterLeave:child',
      'inner show: <div>child</div> | beforeEnter:child enter:child',
    ])
  })
  // the wrapper switches between the slot and a vdom sibling: the vdom
  // Transition drives the leave, with its mode handoff on the vnode's hooks
  const sibling = (mode: string) =>
    wrap(`mode="${mode}" ${hooks}`, '<slot v-if="data.alt"/><p v-else>p</p>')

  test('out-in switch between the slot and a vdom sibling', async () => {
    const steps = await parity(
      sibling('out-in'),
      `<div v-if="data.show">x</div>`,
      async r => {
        await r.step('to slot', () => (r.data.value.alt = true))
        await r.step('leave done', () => r.done.leave())
        await r.step('enter done', () => r.done.enter())
        await r.step('to p', () => (r.data.value.alt = false))
        await r.step('leave done', () => r.done.leave())
        await r.step('enter done', () => r.done.enter())
      },
    )
    expect(steps).toEqual([
      'mount: <p>p</p> | ',
      'to slot: <p>p</p> | beforeLeave:p leave:p',
      'leave done: <div>x</div> | beforeEnter:x afterLeave:p enter:x',
      'enter done: <div>x</div> | afterEnter:x',
      'to p: <div>x</div> | beforeLeave:x leave:x',
      'leave done: <p>p</p> | beforeEnter:p afterLeave:x enter:p',
      'enter done: <p>p</p> | afterEnter:p',
    ])
  })

  test('in-out switch between the slot and a vdom sibling', async () => {
    const steps = await parity(
      sibling('in-out'),
      `<div v-if="data.show">x</div>`,
      async r => {
        await r.step('to slot', () => (r.data.value.alt = true))
        await r.step('enter done', () => r.done.enter())
        await r.step('leave done', () => r.done.leave())
        const x = document.body.querySelector('div > div')!
        await r.step('to p', () => (r.data.value.alt = false))
        await r.step('enter done', () => r.done.enter())
        await r.step('leave done', () => r.done.leave())
        // a completed leave leaves no record behind
        expect(leavingEntries(x)).toEqual([])
      },
    )
    expect(steps).toEqual([
      'mount: <p>p</p> | ',
      'to slot: <p>p</p><div>x</div> | beforeEnter:x enter:x',
      'enter done: <p>p</p><div>x</div> | afterEnter:x beforeLeave:p leave:p',
      'leave done: <div>x</div> | afterLeave:p',
      'to p: <div>x</div><p>p</p> | beforeEnter:p enter:p',
      'enter done: <div>x</div><p>p</p> | afterEnter:p beforeLeave:x leave:x',
      'leave done: <p>p</p> | afterLeave:x',
    ])
  })

  test('out-in switch away from a slot with nothing to leave', async () => {
    const steps = await parity(
      sibling('out-in'),
      `<div v-if="data.show">x</div>`,
      async r => {
        r.data.value.show = false
        await r.step('to slot', () => (r.data.value.alt = true))
        await r.step('leave done', () => r.done.leave())
        await r.step('to p', () => (r.data.value.alt = false))
        await r.step('enter done', () => r.done.enter())
      },
    )
    expect(steps).toEqual([
      'mount: <p>p</p> | ',
      'to slot: <p>p</p> | beforeLeave:p leave:p',
      'leave done:  | afterLeave:p',
      'to p: <p>p</p> | beforeEnter:p enter:p',
      'enter done: <p>p</p> | afterEnter:p',
    ])
  })

  test('reopening the whole slot early-removes its leaving content', async () => {
    const steps = await parity(
      wrap(hooks, '<slot v-if="data.show"/>'),
      `<b>x</b>`,
      async r => {
        await r.step('hide slot', () => (r.data.value.show = false))
        await r.step('reopen slot', () => (r.data.value.show = true))
        await r.step('enter done', () => r.done.enter())
      },
    )
    expect(steps).toEqual([
      'mount: <b>x</b> | ',
      'hide slot: <b>x</b> | beforeLeave:x leave:x',
      'reopen slot: <b>x</b> | afterLeave:x beforeEnter:x enter:x',
      'enter done: <b>x</b> | afterEnter:x',
    ])
  })

  test('in-out reopens the slot before the sibling finished entering', async () => {
    const steps = await parity(
      wrap(`mode="in-out" ${hooks}`, '<slot v-if="data.show"/><p v-else>p</p>'),
      `<b>x</b>`,
      async r => {
        await r.step('to sibling', () => (r.data.value.show = false))
        await r.step('back to slot', () => (r.data.value.show = true))
        await r.step('enter done', () => r.done.enter())
      },
    )
    expect(steps).toEqual([
      'mount: <b>x</b> | ',
      'to sibling: <b>x</b><p>p</p> | beforeEnter:p enter:p',
      'back to slot: <p>p</p><b>x</b> | beforeEnter:x enter:x',
      'enter done: <p>p</p><b>x</b> | afterEnter:x enterCancelled:p beforeLeave:p leave:p',
    ])
  })

  test('in-out reopens a slot holding a component', async () => {
    const steps = await parity(
      wrap(`mode="in-out" ${hooks}`, '<slot v-if="data.show"/><p v-else>p</p>'),
      `<components.Child/>`,
      async r => {
        await r.step('to sibling', () => (r.data.value.show = false))
        await r.step('back to slot', () => (r.data.value.show = true))
        await r.step('enter done', () => r.done.enter())
      },
    )
    expect(steps).toEqual([
      'mount: <div>child</div> | ',
      'to sibling: <div>child</div><p>p</p> | beforeEnter:p enter:p',
      'back to slot: <p>p</p><div>child</div> | beforeEnter:child enter:child',
      'enter done: <p>p</p><div>child</div> | afterEnter:child enterCancelled:p beforeLeave:p leave:p',
    ])
  })

  // the wrapper's outlet has a fallback: it is the Transition's child while
  // the slot content is invalid
  const withFallback = wrap(hooks, '<slot><span>fb</span></slot>')

  test('fallback enters when the content leaves, and leaves when it returns', async () => {
    const steps = await parity(
      withFallback,
      `<div v-if="data.show">x</div>`,
      async r => {
        await r.step('hide', () => (r.data.value.show = false))
        await r.step('leave done', () => r.done.leave())
        await r.step('enter done', () => r.done.enter())
        await r.step('show', () => (r.data.value.show = true))
        await r.step('leave done', () => r.done.leave())
        await r.step('enter done', () => r.done.enter())
      },
    )
    expect(steps).toEqual([
      'mount: <div>x</div> | ',
      'hide: <div>x</div><span>fb</span> | beforeLeave:x leave:x beforeEnter:fb enter:fb',
      'leave done: <span>fb</span> | afterLeave:x',
      'enter done: <span>fb</span> | afterEnter:fb',
      'show: <span>fb</span><div>x</div> | beforeLeave:fb leave:fb beforeEnter:x enter:x',
      'leave done: <div>x</div> | afterLeave:fb',
      'enter done: <div>x</div> | afterEnter:x',
    ])
  })

  test('out-in leaves an active fallback before entering a sibling', async () => {
    const steps = await parity(
      wrap(
        `mode="out-in" ${hooks}`,
        '<slot v-if="data.show"><span>fb</span></slot><p v-else>p</p>',
      ),
      `<div v-if="data.alt">x</div>`,
      async r => {
        await r.step('to sibling', () => (r.data.value.show = false))
        await r.step('leave done', () => r.done.leave())
        await r.step('enter done', () => r.done.enter())
      },
    )
    expect(steps).toEqual([
      'mount: <span>fb</span> | ',
      'to sibling: <span>fb</span> | beforeLeave:fb leave:fb',
      'leave done: <p>p</p> | beforeEnter:p afterLeave:fb enter:p',
      'enter done: <p>p</p> | afterEnter:p',
    ])
  })

  test('in-out delays the leave of an active fallback until the sibling entered', async () => {
    const steps = await parity(
      wrap(
        `mode="in-out" ${hooks}`,
        '<slot v-if="data.show"><span>fb</span></slot><p v-else>p</p>',
      ),
      `<div v-if="data.alt">x</div>`,
      async r => {
        await r.step('to sibling', () => (r.data.value.show = false))
        await r.step('enter done', () => r.done.enter())
        await r.step('leave done', () => r.done.leave())
      },
    )
    expect(steps).toEqual([
      'mount: <span>fb</span> | ',
      'to sibling: <span>fb</span><p>p</p> | beforeEnter:p enter:p',
      'enter done: <span>fb</span><p>p</p> | afterEnter:p beforeLeave:fb leave:fb',
      'leave done: <p>p</p> | afterLeave:fb',
    ])
  })

  test('in-out reopens the slot showing a fallback before the sibling finished entering', async () => {
    const steps = await parity(
      wrap(
        `mode="in-out" ${hooks}`,
        '<slot v-if="data.show"><span>fb</span></slot><p v-else>p</p>',
      ),
      `<div v-if="data.alt">x</div>`,
      async r => {
        await r.step('to sibling', () => (r.data.value.show = false))
        await r.step('back to slot', () => (r.data.value.show = true))
        await r.step('enter done', () => r.done.enter())
      },
    )
    expect(steps).toEqual([
      'mount: <span>fb</span> | ',
      'to sibling: <span>fb</span><p>p</p> | beforeEnter:p enter:p',
      'back to slot: <p>p</p><span>fb</span> | beforeEnter:fb enter:fb',
      'enter done: <p>p</p><span>fb</span> | afterEnter:fb enterCancelled:p beforeLeave:p leave:p',
    ])
  })

  test('a fallback switching its own root leaves and enters', async () => {
    const steps = await parity(
      wrap(
        hooks,
        '<slot><span v-if="!data.alt">fb</span><b v-else>fb2</b></slot>',
      ),
      `<div v-if="data.show">x</div>`,
      async r => {
        await r.step('hide', () => (r.data.value.show = false))
        await r.step('leave done', () => r.done.leave())
        await r.step('enter done', () => r.done.enter())
        await r.step('switch', () => (r.data.value.alt = true))
        await r.step('leave done', () => r.done.leave())
        await r.step('enter done', () => r.done.enter())
      },
    )
    expect(steps.slice(3)).toEqual([
      'enter done: <span>fb</span> | afterEnter:fb',
      'switch: <span>fb</span><b>fb2</b> | beforeLeave:fb leave:fb beforeEnter:fb2 enter:fb2',
      'leave done: <b>fb2</b> | afterLeave:fb',
      'enter done: <b>fb2</b> | afterEnter:fb2',
    ])
  })

  test('a fallback shown from the start leaves when the content appears', async () => {
    const steps = await parity(
      withFallback,
      `<div v-if="data.alt">x</div>`,
      async r => {
        await r.step('show', () => (r.data.value.alt = true))
        await r.step('leave done', () => r.done.leave())
        await r.step('enter done', () => r.done.enter())
        await r.step('hide', () => (r.data.value.alt = false))
        await r.step('leave done', () => r.done.leave())
        await r.step('enter done', () => r.done.enter())
      },
    )
    expect(steps).toEqual([
      'mount: <span>fb</span> | ',
      'show: <span>fb</span><div>x</div> | beforeLeave:fb leave:fb beforeEnter:x enter:x',
      'leave done: <div>x</div> | afterLeave:fb',
      'enter done: <div>x</div> | afterEnter:x',
      'hide: <div>x</div><span>fb</span> | beforeLeave:x leave:x beforeEnter:fb enter:fb',
      'leave done: <span>fb</span> | afterLeave:x',
      'enter done: <span>fb</span> | afterEnter:fb',
    ])
  })

  test('out-in content switched again while it leaves', async () => {
    const steps = await parity(
      wrap(`mode="out-in" ${hooks}`),
      `<div v-if="data.show">a</div><p v-else-if="!data.alt">b</p><i v-else>c</i>`,
      async r => {
        await r.step('to b', () => (r.data.value.show = false))
        await r.step('back to a mid-leave', () => (r.data.value.show = true))
        await r.step('leave done', () => r.done.leave())
        await r.step('enter done', () => r.done.enter())
        await r.step('to b', () => (r.data.value.show = false))
        await r.step('to c mid-leave', () => (r.data.value.alt = true))
        await r.step('leave done', () => r.done.leave())
        await r.step('enter done', () => r.done.enter())
      },
    )
    expect(steps).toEqual([
      'mount: <div>a</div> | ',
      'to b: <div>a</div> | beforeLeave:a leave:a',
      'back to a mid-leave: <div>a</div> | ',
      'leave done: <div>a</div> | beforeEnter:a afterLeave:a enter:a',
      'enter done: <div>a</div> | afterEnter:a',
      'to b: <div>a</div> | beforeLeave:a leave:a',
      'to c mid-leave: <div>a</div> | ',
      'leave done: <i>c</i> | beforeEnter:c afterLeave:a enter:c',
      'enter done: <i>c</i> | afterEnter:c',
    ])
  })

  test('out-in switch to a vdom sibling while the content leaves for its own branch', async () => {
    const steps = await parity(
      sibling('out-in'),
      `<div v-if="data.show">a</div><p v-else>b</p>`,
      async r => {
        r.data.value.alt = true
        await r.step('to slot')
        await r.step('leave done', () => r.done.leave())
        await r.step('enter done', () => r.done.enter())
        await r.step('to b', () => (r.data.value.show = false))
        await r.step('to p mid-leave', () => (r.data.value.alt = false))
        await r.step('leave done', () => r.done.leave())
        await r.step('enter done', () => r.done.enter())
        await r.step('back to slot', () => (r.data.value.alt = true))
        await r.step('leave done', () => r.done.leave())
      },
    )
    expect(steps).toEqual([
      'mount: <p>p</p> | ',
      'to slot: <p>p</p> | beforeLeave:p leave:p',
      'leave done: <div>a</div> | beforeEnter:a afterLeave:p enter:a',
      'enter done: <div>a</div> | afterEnter:a',
      'to b: <div>a</div> | beforeLeave:a leave:a',
      'to p mid-leave: <div>a</div> | ',
      'leave done: <p>p</p> | beforeEnter:p afterLeave:a enter:p',
      'enter done: <p>p</p> | afterEnter:p',
      'back to slot: <p>p</p> | beforeLeave:p leave:p',
      'leave done: <p>b</p> | beforeEnter:b afterLeave:p enter:b',
    ])
  })

  test('out-in slot taken away and back while its content leaves', async () => {
    const steps = await parity(
      wrap(`mode="out-in" ${hooks}`, '<slot v-if="!data.alt"/>'),
      `<div v-if="data.show">a</div><p v-else>b</p>`,
      async r => {
        await r.step('to b', () => (r.data.value.show = false))
        await r.step('no slot mid-leave', () => (r.data.value.alt = true))
        await r.step('slot mid-leave', () => (r.data.value.alt = false))
        await r.step('leave done', () => r.done.leave())
        await r.step('enter done', () => r.done.enter())
      },
    )
    expect(steps).toEqual([
      'mount: <div>a</div> | ',
      'to b: <div>a</div> | beforeLeave:a leave:a',
      'no slot mid-leave: <div>a</div> | ',
      'slot mid-leave: <div>a</div> | ',
      'leave done: <p>b</p> | beforeEnter:b afterLeave:a enter:b',
      'enter done: <p>b</p> | afterEnter:b',
    ])
  })

  // NuxtLayout with a `layoutTransition`: the layout is a component of its own,
  // handed the slots of the App
  describe('through a vdom component with a slot root', () => {
    // both runs warn about the root, but animate it
    afterEach(() =>
      expect(
        'Component inside <Transition> renders non-element root node that cannot be animated.',
      ).toHaveBeenWarned(),
    )

    const switchLayout = (
      mode: 'default' | 'in-out',
      suspense: boolean,
      act: (r: Run) => Promise<void>,
    ) =>
      compareRuns((vapor, data) => {
        const Blank = sfc(false, data, '<slot/>')
        const Framed = sfc(false, data, '<main>framed <slot/></main>')
        const Layouts = (_: any, { slots }: any) => {
          const { show, alt, onEnter2, onLeave2, ...hooks } = data.value
          const layout = () => h(show ? Blank : Framed, null, slots)
          return h(Transition, { mode, css: false, ...hooks }, () =>
            suspense ? h(Suspense, null, { default: layout }) : layout(),
          )
        }
        const page = '<div v-if="!data.alt">page</div>'
        const app = `<components.Layouts>${page}</components.Layouts>`
        return sfc(vapor, data, app, { Layouts })
      }, act)

    test('in-out: the content leaves after the enter', async () => {
      const steps = await switchLayout('in-out', false, async r => {
        await r.step('to framed', () => (r.data.value.show = false))
        await r.step('enter done', () => r.done.enter())
        await r.step('leave done', () => r.done.leave())
      })
      expect(steps).toEqual([
        'mount: <div>page</div> | ',
        'to framed: <div>page</div><main>framed <div>page</div></main> | beforeEnter:framed page enter:framed page',
        'enter done: <div>page</div><main>framed <div>page</div></main> | afterEnter:framed page beforeLeave:page leave:page',
        'leave done: <main>framed <div>page</div></main> | afterLeave:page',
      ])
    })

    test('inside a Suspense', async () => {
      const steps = await switchLayout('default', true, async r => {
        await r.step('to framed', () => (r.data.value.show = false))
        await r.step('leave done', () => r.done.leave())
        await r.step('back to blank', () => (r.data.value.show = true))
        await r.step('leave done', () => r.done.leave())
      })
      const blank = '<div>page</div>'
      const framed = '<main>framed <div>page</div></main>'
      expect(steps.map(s => s.replace(/^[^:]+: | \|.*/g, ''))).toEqual([
        blank,
        blank + framed,
        framed,
        framed + blank,
        blank,
      ])
    })
  })
})

describe('vapor component as the child of a vdom Transition', () => {
  // A vdom App renders `transition` (a `<Transition>` around
  // `<components.Child/>`) with `child` as the Child's template
  const parity = (
    transition: string,
    child: string,
    act: (r: Run) => Promise<void>,
    // templates of components the Child renders
    nested: Record<string, string> = {},
  ) =>
    compareRuns((vapor, data) => {
      const components: Record<string, any> = {}
      for (const name in nested) {
        components[name] = sfc(vapor, data, nested[name])
      }
      return sfc(false, data, transition, {
        Child: sfc(vapor, data, child, components),
      })
    }, act)

  const around = (attrs: string, child = '<components.Child/>') =>
    wrap(attrs, child)

  test('the root the child toggles itself leaves and enters', async () => {
    const steps = await parity(
      around(hooks),
      `<div v-if="data.show">c</div>`,
      async r => {
        await r.step('hide', () => (r.data.value.show = false))
        await r.step('leave done', () => r.done.leave())
        await r.step('show', () => (r.data.value.show = true))
        await r.step('enter done', () => r.done.enter())
        await r.step('hide again', () => (r.data.value.show = false))
      },
    )
    expect(steps).toEqual([
      'mount: <div>c</div> | ',
      'hide: <div>c</div> | beforeLeave:c leave:c',
      'leave done:  | afterLeave:c',
      'show: <div>c</div> | beforeEnter:c enter:c',
      'enter done: <div>c</div> | afterEnter:c',
      'hide again: <div>c</div> | beforeLeave:c leave:c',
    ])
  })

  test('a root hidden from the start enters', async () => {
    const steps = await parity(
      around(hooks),
      `<div v-if="data.alt">c</div>`,
      async r => {
        await r.step('show', () => (r.data.value.alt = true))
        await r.step('enter done', () => r.done.enter())
      },
    )
    expect(steps).toEqual([
      'mount:  | ',
      'show: <div>c</div> | beforeEnter:c enter:c',
      'enter done: <div>c</div> | afterEnter:c',
    ])
  })

  test.each(['default', 'out-in'])(
    'a root switched by the child early-removes the previous one under mode %s',
    async mode => {
      const steps = await parity(
        around(`mode="${mode}" ${hooks}`),
        `<div v-if="data.show">a</div><p v-else>b</p>`,
        async r => {
          await r.step('swap', () => (r.data.value.show = false))
          await r.step('enter done', () => r.done.enter())
        },
      )
      expect(steps).toEqual([
        'mount: <div>a</div> | ',
        'swap: <p>b</p> | beforeLeave:a leave:a afterLeave:a beforeEnter:b enter:b',
        'enter done: <p>b</p> | afterEnter:b',
      ])
    },
  )

  test('re-showing the child while it leaves early-removes the leaving root', async () => {
    const steps = await parity(
      around(hooks, '<components.Child v-if="data.show"/>'),
      `<div>c</div>`,
      async r => {
        await r.step('hide', () => (r.data.value.show = false))
        await r.step('show while leaving', () => (r.data.value.show = true))
        await r.step('enter done', () => r.done.enter())
      },
    )
    expect(steps).toEqual([
      'mount: <div>c</div> | ',
      'hide: <div>c</div> | beforeLeave:c leave:c',
      'show while leaving: <div>c</div> | afterLeave:c beforeEnter:c enter:c',
      'enter done: <div>c</div> | afterEnter:c',
    ])
  })

  test('a v-show root toggles in place', async () => {
    const steps = await parity(
      around(hooks),
      `<div v-show="data.show">c</div>`,
      async r => {
        await r.step('hide', () => (r.data.value.show = false))
        await r.step('leave done', () => r.done.leave())
        await r.step('show', () => (r.data.value.show = true))
      },
    )
    expect(steps).toEqual([
      'mount: <div>c</div> | ',
      'hide: <div>c</div> | beforeLeave:c leave:c',
      'leave done: <div style="display: none;">c</div> | afterLeave:c',
      'show: <div style="">c</div> | beforeEnter:c enter:c',
    ])
  })

  // no vdom control: a vdom page throws here
  test.each([
    ['an element', `<div v-else>list</div>`, false],
    ['a vdom component', `<components.List v-else/>`, false],
    ['an element inside a vdom page', `<div v-else>list</div>`, true],
  ])(
    'a kept-alive page switching to %s during its own out-in leave',
    async (_, list, throughVdom) => {
      const leaves: (() => void)[] = []
      const data = ref<any>({
        other: false,
        loading: true,
        onLeave: (_: Element, done: () => void) => leaves.push(done),
      })
      const List = sfc(false, data, `<div>list</div>`)
      const VaporPage = sfc(
        true,
        data,
        `<p v-if="data.loading">loading</p>${list}`,
        { List },
      )
      const Page = throughVdom
        ? sfc(false, data, `<components.VaporPage/>`, { VaporPage })
        : VaporPage
      const Other = sfc(false, data, `<span>other</span>`)
      const App = sfc(
        false,
        data,
        wrap(
          `mode="out-in" :css="false" @leave="data.onLeave"`,
          `<KeepAlive>
            <component :is="data.other ? components.Other : components.Page"/>
          </KeepAlive>`,
        ),
        { Page, Other },
      )
      const { host } = define(App).render()

      data.value.other = true
      await nextTick()
      data.value.other = false
      await nextTick()
      data.value.loading = false
      await nextTick()
      expect(host.textContent).toBe('loading')
      while (leaves.length) leaves.shift()!()
      await nextTick()
      expect(host.textContent).toBe('list')

      data.value.other = true
      await nextTick()
      leaves.shift()!()
      await nextTick()
      expect(host.textContent).toBe('other')
    },
  )

  // the page patches its new root in next to the leaving one, so that leave
  // ends at once
  test.each([
    [
      'a vapor component',
      `<p v-if="data.loading">loading</p>
      <components.List v-else/>`,
    ],
    [
      'a cached vapor component',
      `<KeepAlive>
        <component :is="data.loading ? components.Loading : components.List"/>
      </KeepAlive>`,
    ],
  ])(
    'a kept-alive vdom page switching to %s during its own out-in leave',
    async (_, page) => {
      const leaves: (() => void)[] = []
      const data = ref<any>({
        other: false,
        loading: false,
        onLeave: (_: Element, done: () => void) => leaves.push(done),
      })
      const Loading = sfc(false, data, `<p>loading</p>`)
      const List = sfc(true, data, `<div>list</div>`)
      const Page = sfc(false, data, page, { Loading, List })
      const Other = sfc(false, data, `<span>other</span>`)
      const App = sfc(
        false,
        data,
        wrap(
          `mode="out-in" :css="false" @leave="data.onLeave"`,
          `<KeepAlive>
            <component :is="data.other ? components.Other : components.Page"/>
          </KeepAlive>`,
        ),
        { Page, Other },
      )
      const { host } = define(App).render()
      data.value.loading = true
      await nextTick()
      leaves.shift()!()

      data.value.other = true
      await nextTick()
      data.value.other = false
      await nextTick()
      data.value.loading = false
      await nextTick()
      expect(host.textContent).toBe('list')
    },
  )

  test('a KeepAlive root switched by the child under out-in', async () => {
    const steps = await parity(
      around(`mode="out-in" ${hooks}`),
      `<KeepAlive><component :is="data.show ? components.A : components.B"/></KeepAlive>`,
      async r => {
        await r.step('swap', () => (r.data.value.show = false))
        await r.step('enter done', () => r.done.enter())
      },
      { A: '<div>a</div>', B: '<p>b</p>' },
    )
    expect(steps[1]).toBe(
      'swap: <p>b</p> | beforeLeave:a leave:a afterLeave:a beforeEnter:b enter:b',
    )
  })

  test('out-in switch away from a child rendering no element', async () => {
    const steps = await parity(
      around(
        `mode="out-in" ${hooks}`,
        '<components.Child v-if="data.alt"/><p v-else>p</p>',
      ),
      `<div v-if="data.show">c</div>`,
      async r => {
        r.data.value.show = false
        await r.step('to child', () => (r.data.value.alt = true))
        await r.step('leave done', () => r.done.leave())
        await r.step('to p', () => (r.data.value.alt = false))
        await r.step('enter done', () => r.done.enter())
      },
    )
    expect(steps.slice(2)).toEqual([
      'leave done:  | afterLeave:p',
      'to p: <p>p</p> | beforeEnter:p enter:p',
      'enter done: <p>p</p> | afterEnter:p',
    ])
  })
})

// a layout or provider: a vapor component whose root is the slot the vdom App
// fills
describe('vapor component with a slot root as the child of a Transition', () => {
  // both controls are all vdom, which warns about the root but animates it
  afterEach(() =>
    expect(
      'Component inside <Transition> renders non-element root node that cannot be animated.',
    ).toHaveBeenWarned(),
  )

  describe.each(['vdom', 'vapor'])('%s Transition', owner => {
    const switchPage = (
      attrs: string,
      login: string,
      act: (r: Run) => Promise<void>,
      // what the layout shows with nothing filling its slot
      fallback = '',
    ) =>
      compareRuns((vapor, data) => {
        const page = fallback ? '' : '<div>page</div>'
        const Layout = sfc(vapor, data, `<slot>${fallback}</slot>`)
        const switcher = (content: string) =>
          wrap(
            `${attrs} ${hooks}`,
            `<components.Layout v-if="data.show">${content}</components.Layout>${login}`,
          )
        if (owner === 'vdom')
          return sfc(false, data, switcher(page), { Layout })
        const Wrapper = sfc(vapor, data, switcher('<slot/>'), { Layout })
        const app = `<components.Wrapper>${page}</components.Wrapper>`
        return sfc(false, data, app, { Wrapper })
      }, act)

    test('out-in: the next branch enters after the leave', async () => {
      const steps = await switchPage(
        'mode="out-in"',
        '<p v-else>login</p>',
        async r => {
          await r.step('to login', () => (r.data.value.show = false))
          await r.step('leave done', () => r.done.leave())
          await r.step('to page', () => (r.data.value.show = true))
          await r.step('leave done', () => r.done.leave())
        },
      )
      expect(steps).toEqual([
        'mount: <div>page</div> | ',
        'to login: <div>page</div> | beforeLeave:page leave:page',
        'leave done: <p>login</p> | beforeEnter:login afterLeave:page enter:login',
        'to page: <p>login</p> | enterCancelled:login beforeLeave:login leave:login',
        'leave done: <div>page</div> | beforeEnter:page afterLeave:login enter:page',
      ])
    })

    test('in-out: the content leaves after the enter', async () => {
      const steps = await switchPage(
        'mode="in-out"',
        '<p v-else>login</p>',
        async r => {
          await r.step('to login', () => (r.data.value.show = false))
          await r.step('enter done', () => r.done.enter())
          await r.step('leave done', () => r.done.leave())
        },
      )
      expect(steps).toEqual([
        'mount: <div>page</div> | ',
        'to login: <div>page</div><p>login</p> | beforeEnter:login enter:login',
        'enter done: <div>page</div><p>login</p> | afterEnter:login beforeLeave:page leave:page',
        'leave done: <p>login</p> | afterLeave:page',
      ])
    })

    test('showing it again removes the leaving content', async () => {
      const steps = await switchPage('mode="out-in"', '', async r => {
        await r.step('hide', () => (r.data.value.show = false))
        await r.step('show', () => (r.data.value.show = true))
      })
      expect(steps).toEqual([
        'mount: <div>page</div> | ',
        'hide: <div>page</div> | beforeLeave:page leave:page',
        'show: <div>page</div> | afterLeave:page beforeEnter:page enter:page',
      ])
    })

    test('in-out: showing it again during the enter keeps one copy', async () => {
      const steps = await switchPage(
        'mode="in-out"',
        '<p v-else>login</p>',
        async r => {
          await r.step('to login', () => (r.data.value.show = false))
          await r.step('to page', () => (r.data.value.show = true))
        },
      )
      expect(steps).toEqual([
        'mount: <div>page</div> | ',
        'to login: <div>page</div><p>login</p> | beforeEnter:login enter:login',
        'to page: <p>login</p><div>page</div> | beforeEnter:page enter:page',
      ])
    })

    test('another layout enters while this one leaves', async () => {
      const steps = await switchPage(
        '',
        '<components.Layout v-else><p>login</p></components.Layout>',
        async r => {
          await r.step('to login', () => (r.data.value.show = false))
          await r.step('leave done', () => r.done.leave())
        },
      )
      expect(steps).toEqual([
        'mount: <div>page</div> | ',
        'to login: <div>page</div><p>login</p> | beforeLeave:page leave:page beforeEnter:login enter:login',
        'leave done: <p>login</p> | afterLeave:page',
      ])
    })

    test.runIf(owner === 'vdom')(
      'out-in: its fallback leaves and enters',
      async () => {
        const steps = await switchPage(
          'mode="out-in"',
          '<p v-else>login</p>',
          async r => {
            await r.step('to login', () => (r.data.value.show = false))
            await r.step('leave done', () => r.done.leave())
            await r.step('to page', () => (r.data.value.show = true))
            await r.step('leave done', () => r.done.leave())
          },
          '<b>loading</b>',
        )
        expect(steps).toEqual([
          'mount: <b>loading</b> | ',
          'to login: <b>loading</b> | beforeLeave:loading leave:loading',
          'leave done: <p>login</p> | beforeEnter:login afterLeave:loading enter:login',
          'to page: <p>login</p> | enterCancelled:login beforeLeave:login leave:login',
          'leave done: <b>loading</b> | beforeEnter:loading afterLeave:login enter:loading',
        ])
      },
    )

    test.runIf(owner === 'vdom')(
      'in-out: its fallback leaves after the enter',
      async () => {
        const steps = await switchPage(
          'mode="in-out"',
          '<p v-else>login</p>',
          async r => {
            await r.step('to login', () => (r.data.value.show = false))
            await r.step('enter done', () => r.done.enter())
            await r.step('leave done', () => r.done.leave())
          },
          '<b>loading</b>',
        )
        expect(steps).toEqual([
          'mount: <b>loading</b> | ',
          'to login: <b>loading</b><p>login</p> | beforeEnter:login enter:login',
          'enter done: <b>loading</b><p>login</p> | afterEnter:login beforeLeave:loading leave:loading',
          'leave done: <p>login</p> | afterLeave:loading',
        ])
      },
    )
  })
})

describe('comment-root transition removal across renderers', () => {
  test.each(
    [false, true].flatMap(parentVapor =>
      [false, true].flatMap(wrapperVapor =>
        [false, true].flatMap(dev =>
          [false, true].map(comments => ({
            parentVapor,
            wrapperVapor,
            dev,
            comments,
          })),
        ),
      ),
    ),
  )(
    'parentVapor=$parentVapor wrapperVapor=$wrapperVapor dev=$dev comments=$comments',
    async ({ parentVapor, wrapperVapor, dev, comments }) => {
      const errors: unknown[] = []
      const events: string[] = []
      const done: Record<string, () => void> = {}
      const data = ref({
        show: true,
        onEnter: (el: Element, finish: () => void) => {
          events.push(`enter:${el.textContent}`)
          done.enter = finish
        },
        onLeave: (el: Element, finish: () => void) => {
          events.push(`leave:${el.textContent}`)
          done.leave = finish
        },
        onAfterLeave: (el: Element) =>
          events.push(`afterLeave:${el.textContent}`),
      })
      __DEV__ = dev
      const Leaf = sfc(!wrapperVapor, data, '<div>A</div>')
      const One = compile(
        '<script setup>const components = _components</script>' +
          `<template>${comments ? '<!--start-->' : ''}<components.Leaf/>${comments ? '<!--end-->' : ''}</template>`,
        data,
        { Leaf },
        { vapor: wrapperVapor, compilerOptions: { comments: true } },
      )
      const Two = sfc(false, data, '<span>B</span>')
      const App = sfc(
        parentVapor,
        data,
        '<Transition mode="out-in" :css="false" @enter="data.onEnter" @leave="data.onLeave" @after-leave="data.onAfterLeave"><component :is="data.show ? components.One : components.Two"/></Transition>',
        { One, Two },
      )
      const host = document.createElement('div')
      const app = (parentVapor ? createVaporApp(App) : createApp(App)).use(
        vaporInteropPlugin,
      )
      app.config.errorHandler = error => errors.push(error)
      try {
        app.mount(host)
        data.value.show = false
        await nextTick()
        expect([...errors]).toEqual([])
        expect(events).toEqual(['leave:A'])
        expect(host.textContent).toBe('A')
        done.leave()
        await nextTick()
        expect(events).toEqual(['leave:A', 'afterLeave:A', 'enter:B'])
        expect(host.textContent).toBe('B')
        done.enter()
        data.value.show = true
        await nextTick()
        expect(events[events.length - 1]).toBe('leave:B')
        done.leave()
        await nextTick()
        expect(events.slice(-2)).toEqual(['afterLeave:B', 'enter:A'])
        expect(host.textContent).toBe('A')
        done.enter()
        expect(errors).toEqual([])
      } finally {
        try {
          app.unmount()
        } catch (error) {
          errors.push(error)
        }
        host.remove()
        __DEV__ = true
      }
      expect(errors).toEqual([])
    },
  )

  test.each(['conditional', 'slot', 'keep-alive', 'empty'])(
    'nested root: %s',
    async kind => {
      const target = document.createElement('div')
      target.id = 'transition-leave-target'
      document.body.appendChild(target)
      try {
        await compareRuns(
          (vapor, data) => {
            data.value.onDispose = vi.fn()
            data.value.onUnmounted = vi.fn()
            const Child = compile(
              '<script setup>import { onScopeDispose, onUnmounted } from "vue";' +
                'const data = _data; onScopeDispose(() => data.value.onDispose()); onUnmounted(() => data.value.onUnmounted())</script>' +
                '<template><div>A<Teleport to="#transition-leave-target"><span>T</span></Teleport></div></template>',
              data,
              {},
              { vapor },
            )
            const Leaf = sfc(
              vapor,
              data,
              kind === 'conditional'
                ? '<div v-if="!data.alt">A</div>'
                : kind === 'slot'
                  ? '<slot/>'
                  : kind === 'keep-alive'
                    ? '<KeepAlive><components.Child/></KeepAlive>'
                    : '<!--empty-->',
              { Child },
            )
            const One = compile(
              '<script setup>const components = _components</script>' +
                '<template><!--start--><components.Leaf><div>A</div></components.Leaf><!--end--></template>',
              data,
              { Leaf },
              { vapor: false, compilerOptions: { comments: true } },
            )
            const Two = sfc(false, data, '<span>B</span>')
            return sfc(
              false,
              data,
              `<Transition mode="out-in" ${hooks}><component :is="data.show ? components.One : components.Two"/></Transition>`,
              { One, Two },
            )
          },
          async r => {
            await r.step('switch to B', () => (r.data.value.show = false))
            if (kind === 'keep-alive') {
              expect(r.data.value.onDispose).toHaveBeenCalledTimes(1)
              expect(r.data.value.onUnmounted).toHaveBeenCalledTimes(1)
              expect(target.textContent).toBe('')
            }
            if (kind !== 'empty') await r.step('leave A done', r.done.leave)
            await r.step('enter B done', r.done.enter)
            await r.step('switch back to A', () => (r.data.value.show = true))
            await r.step('leave B done', r.done.leave)
            if (kind !== 'empty') await r.step('enter A done', r.done.enter)
          },
        )
        if (kind === 'slot') {
          expect(
            'Component inside <Transition> renders non-element root node that cannot be animated.',
          ).toHaveBeenWarnedTimes(2)
        }
      } finally {
        target.remove()
      }
    },
  )
})

describe('vapor slot content inside a vdom TransitionGroup', () => {
  // A vapor App passes `content` to a vdom Wrapper whose template is `group`
  // (a `<TransitionGroup>` around a `<slot/>`); `init` seeds the data of
  // each run
  const parity = (
    group: string,
    content: string,
    act: (r: Run) => Promise<void>,
    init: Record<string, any> = {},
    extra: (vapor: boolean, data: Ref<any>) => Record<string, any> = () => ({}),
  ) =>
    compareRuns((vapor, data) => {
      Object.assign(data.value, JSON.parse(JSON.stringify(init)))
      return sfc(
        vapor,
        data,
        `<components.Wrapper>${content}</components.Wrapper>`,
        { Wrapper: sfc(false, data, group), ...extra(vapor, data) },
      )
    }, act)
  // ends every held hook, the elements of a name in document order
  const settle = (r: Run) => {
    for (const name in r.held) {
      const cbs = r.held[name].splice(0)
      cbs.sort(([a], [b]) => (a.compareDocumentPosition(b) & 4 ? -1 : 1))
      for (const [, cb] of cbs) cb()
    }
  }
  const group = (attrs = '', child = '<slot/>') =>
    `<TransitionGroup tag="ul" ${hooks} ${attrs}>${child}</TransitionGroup>`
  const list = `<li v-for="i in data.list" :key="i">{{ i }}</li>`
  const abc = { list: ['a', 'b', 'c'] }

  let rects = 0
  beforeEach(() => {
    rects = 0
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      () => {
        rects++
        return { top: 0, left: 0, width: 0, height: 0 } as DOMRect
      },
    )
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  test('rows enter and leave, and are sampled for the move', async () => {
    await parity(
      group(),
      list,
      async r => {
        await r.step('push', () => r.data.value.list.push('d'))
        await r.step('enter done', r.done.enter)
        await r.step('remove a', () => r.data.value.list.shift())
        await r.step('leave done', r.done.leave)
        rects = 0
        await r.step('reverse', () => r.data.value.list.reverse())
        expect(rects).toBe(3)
      },
      abc,
    )
  })

  test('rows appear', async () => {
    await parity(
      group(appearHooks),
      list,
      async r => {
        await r.step('appear done', () => settle(r))
      },
      abc,
    )
  })

  test('a slot the wrapper renders later enters, and leaves when the wrapper drops it', async () => {
    await parity(
      group('', '<slot v-if="data.show"/>'),
      list,
      async r => {
        await r.step('show', () => (r.data.value.show = true))
        await r.step('enter done', () => settle(r))
        await r.step('hide', () => (r.data.value.show = false))
        await r.step('leave done', () => settle(r))
      },
      { ...abc, show: false },
    )
  })

  test('a vdom sibling is a child of the same group', async () => {
    await parity(
      group('', '<slot/><li key="tail">tail</li>'),
      list,
      async r => {
        await r.step('push', () => r.data.value.list.push('d'))
        await r.step('remove a', () => r.data.value.list.shift())
        rects = 0
        await r.step('reverse', () => r.data.value.list.reverse())
        expect(rects).toBe(4)
      },
      abc,
    )
  })

  // vdom re-renders the group (and samples) when a row's props change
  test('a component row samples on a prop change', async () => {
    await parity(
      group(),
      `<components.Item v-for="i in data.items" :key="i.id" :opened="i.opened" />`,
      async r => {
        rects = 0
        await r.step('open', () => (r.data.value.items[0].opened = true))
        expect(rects).toBe(2)
      },
      {
        items: [
          { id: 1, opened: false },
          { id: 2, opened: false },
        ],
      },
      (vapor, data) => ({
        Item: compile(
          `<script setup${vapor ? ' vapor' : ''}>
            const props = defineProps(['opened'])
          </script>
          <template><li>{{ props.opened ? 'open' : 'closed' }}</li></template>`,
          data,
          {},
          { vapor },
        ),
      }),
    )
  })

  test('the group samples the rows before the content effect moves them', async () => {
    const seen: string[] = []
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: Element) {
        seen.push(this.parentNode!.textContent!)
        return { top: 0, left: 0, width: 0, height: 0 } as DOMRect
      },
    )
    await parity(
      group(),
      list,
      async r => {
        seen.length = 0
        await r.step('reverse', () => r.data.value.list.reverse())
        expect(seen).toEqual(['abc', 'abc', 'abc'])
      },
      abc,
    )
  })

  test('rows entering after a hook swap use the new hook', async () => {
    await parity(
      `<TransitionGroup tag="ul" :css="false" :onEnter="data.alt ? data.onEnter2 : data.onEnter">
        <slot/>
      </TransitionGroup>`,
      list,
      async r => {
        await r.step('swap', () => (r.data.value.alt = true))
        await r.step('push', () => r.data.value.list.push('d'))
      },
      abc,
    )
  })

  test('a slot removed in the render swapping the hooks leaves under the new ones', async () => {
    await parity(
      `<TransitionGroup tag="ul" :css="false" :onLeave="data.alt ? data.onLeave2 : data.onLeave">
        <slot v-if="data.show"/>
      </TransitionGroup>`,
      list,
      async r => {
        await r.step('swap and hide', () => {
          r.data.value.alt = true
          r.data.value.show = false
        })
      },
      abc,
    )
  })

  test('one scoped slot per item', async () => {
    await parity(
      group(
        '',
        '<template v-for="it in data.list" :key="it"><slot :it="it"/></template>',
      ),
      `<template #default="{ it }"><li>{{ it }}</li></template>`,
      async r => {
        await r.step('push', () => r.data.value.list.push('d'))
        await r.step('enter done', r.done.enter)
        await r.step('remove a', () => r.data.value.list.shift())
        await r.step('leave done', r.done.leave)
        rects = 0
        await r.step('reverse', () => r.data.value.list.reverse())
        expect(rects).toBe(3)
      },
      abc,
    )
  })

  test('re-adding a leaving row of a keyed slot early-removes it', async () => {
    await parity(
      group('', '<slot key="s"/>'),
      list,
      async r => {
        await r.step('remove a', () => r.data.value.list.shift())
        await r.step('re-add a', () => r.data.value.list.unshift('a'))
        await r.step('done', () => settle(r))
      },
      abc,
    )
  })

  test('re-adding a keyed v-if branch row mid-leave early-removes it', async () => {
    await parity(
      group(),
      `<li v-if="data.show" key="a">a</li>
      <li v-else key="b">b</li>`,
      async r => {
        await r.step('hide', () => (r.data.value.show = false))
        await r.step('show', () => (r.data.value.show = true))
        await r.step('done', () => settle(r))
      },
      { show: true },
    )
  })

  test('re-adding the v-if root of a template v-for row mid-leave early-removes it', async () => {
    await parity(
      group(),
      `<template v-for="i in data.list" :key="i">
        <li v-if="data.show">{{ i }}</li>
      </template>`,
      async r => {
        await r.step('hide', () => (r.data.value.show = false))
        await r.step('show', () => (r.data.value.show = true))
        await r.step('done', () => settle(r))
      },
      { ...abc, show: true },
    )
  })

  test('re-adding the keyed v-if root of a template v-for row mid-leave early-removes it', async () => {
    await parity(
      group(),
      `<template v-for="i in data.list" :key="i">
        <li v-if="data.show" :key="i">{{ i }}</li>
      </template>`,
      async r => {
        await r.step('hide', () => (r.data.value.show = false))
        await r.step('show', () => (r.data.value.show = true))
        await r.step('done', () => settle(r))
      },
      { ...abc, show: true },
    )
  })

  test('re-adding a row of a nested v-for mid-leave early-removes it', async () => {
    await parity(
      group(),
      `<template v-for="g in data.groups" :key="g.id">
        <li v-for="i in g.items" :key="i">{{ g.id }}:{{ i }}</li>
      </template>`,
      async r => {
        await r.step('shift', () => r.data.value.groups[0].items.shift())
        await r.step('unshift', () => r.data.value.groups[0].items.unshift('a'))
        await r.step('done', () => settle(r))
      },
      { groups: [{ id: 'g', items: ['a', 'b'] }] },
    )
  })

  test('content returning from the fallback mid-leave early-removes its leaving row', async () => {
    await parity(
      group('', '<slot><li key="fb">fb</li></slot>'),
      `<li v-if="data.show" key="x">x</li>`,
      async r => {
        await r.step('hide', () => (r.data.value.show = false))
        await r.step('show', () => (r.data.value.show = true))
        await r.step('done', () => settle(r))
      },
      { show: true },
    )
  })

  test('switching to the v-else list mid-leave keeps the leaving rows', async () => {
    await parity(
      group(),
      `<template v-if="data.show">
        <li v-for="i in data.list" :key="i">A{{ i }}</li>
      </template>
      <template v-else>
        <li v-for="i in data.list" :key="i">B{{ i }}</li>
      </template>`,
      async r => {
        await r.step('switch', () => (r.data.value.show = false))
        await r.step('done', () => settle(r))
      },
      { list: ['a'], show: true },
    )
  })

  test('a slot key change keeps the old row leaving beside the new one', async () => {
    await parity(
      group('', '<slot :key="data.epoch"/>'),
      `<li key="a">a</li>`,
      async r => {
        await r.step('epoch', () => (r.data.value.epoch = 'two'))
        await r.step('done', () => settle(r))
      },
      { epoch: 'one' },
    )
  })

  test('a v-once slot remounted by a tag change enters its rows', async () => {
    await parity(
      `<TransitionGroup :tag="data.tag" ${hooks}><slot v-once/></TransitionGroup>`,
      `<li key="a">a</li><li key="b">b</li>`,
      async r => {
        await r.step('tag', () => (r.data.value.tag = 'ol'))
        await r.step('done', () => settle(r))
      },
      { tag: 'ul' },
    )
  })

  test('a tag change remounts the rows without leaving them', async () => {
    await parity(
      `<TransitionGroup :tag="data.tag" ${hooks}><slot/></TransitionGroup>`,
      list,
      async r => {
        await r.step('tag', () => (r.data.value.tag = 'ol'))
        await r.step('done', () => settle(r))
      },
      { ...abc, tag: 'ul' },
    )
  })

  test('the fallback enters when the content empties, and leaves when it refills', async () => {
    await parity(
      group('', '<slot><li key="f">fallback</li></slot>'),
      list,
      async r => {
        await r.step('empty', () => (r.data.value.list = []))
        await r.step('done', () => settle(r))
        await r.step('refill', () => (r.data.value.list = ['a']))
        await r.step('done', () => settle(r))
      },
      abc,
    )
  })

  test('v-if content and the fallback take turns', async () => {
    await parity(
      group('', '<slot><li key="fb">fb</li></slot>'),
      `<li v-if="data.show" key="x">x</li>`,
      async r => {
        await r.step('hide', () => (r.data.value.show = false))
        await r.step('leave done', r.done.leave)
        await r.step('show', () => (r.data.value.show = true))
        await r.step('done', () => settle(r))
      },
    )
  })

  test('fallback rows are children of the group', async () => {
    await parity(
      group('', '<slot><li v-for="i in data.f" :key="i">{{ i }}</li></slot>'),
      `<li v-if="data.content" key="x">x</li>`,
      async r => {
        rects = 0
        await r.step('reverse', () => r.data.value.f.reverse())
        expect(rects).toBe(3)
        await r.step('remove b', () => r.data.value.f.splice(1, 1))
        await r.step('done', () => settle(r))
      },
      { content: false, f: ['a', 'b', 'c'] },
    )
  })

  test('a nested group with tag is one row', async () => {
    await parity(
      group(),
      `<TransitionGroup v-if="data.show" key="g" tag="ol"><li key="x">x</li></TransitionGroup>`,
      async r => {
        await r.step('show', () => (r.data.value.show = true))
        await r.step('done', () => settle(r))
        await r.step('hide', () => (r.data.value.show = false))
        await r.step('done', () => settle(r))
      },
      { show: false },
    )
  })

  // the reverse host (a vdom slot inside a vapor group) resolves its fallback
  // through the same outlet code
  test('a vdom slot fallback keyed like a vapor sibling row leaves the sibling alone', async () => {
    await compareRuns(
      (vapor, data) => {
        Object.assign(data.value, { content: false, fb: false })
        return sfc(
          false,
          data,
          `<components.Wrapper>
            <li v-if="data.content">content</li>
          </components.Wrapper>`,
          {
            Wrapper: sfc(
              vapor,
              data,
              group(
                '',
                `<li v-if="data.show" key="x">sibling</li>
                <slot><li v-if="data.fb" key="x">fallback</li></slot>`,
              ),
            ),
          },
        )
      },
      async r => {
        await r.step('leave sibling', () => (r.data.value.show = false))
        await r.step('show fallback', () => (r.data.value.fb = true))
        await r.step('done', () => settle(r))
      },
    )
  })

  test('a fallback removed in the render swapping the hooks leaves under the new ones', async () => {
    await parity(
      `<TransitionGroup tag="ul" :css="false" :onLeave="data.alt ? data.onLeave2 : data.onLeave">
        <slot v-if="data.outlet"><li key="f">f</li></slot>
      </TransitionGroup>`,
      `<li v-if="data.content" key="x">x</li>`,
      async r => {
        await r.step('swap and hide', () => {
          r.data.value.alt = true
          r.data.value.outlet = false
        })
      },
      { content: false, outlet: true },
    )
  })

  test('samples a wrapped Vapor row showing its slot fallback on reorder', async () => {
    const data = ref({ list: ['a', 'b'] })
    const Row = compile(
      `<script setup vapor>defineProps(['label'])</script>
      <template><slot><li>{{ label }}</li></slot></template>`,
      data,
    )
    const Item = sfc(false, data, '<components.Row />', { Row })
    const App = sfc(
      false,
      data,
      `<TransitionGroup tag="ul">
        <components.Item v-for="i in data.list" :key="i" :label="i" />
      </TransitionGroup>`,
      { Item },
    )
    const { app, host } = define(App).render()
    try {
      expect(host.textContent).toBe('ab')
      rects = 0
      data.value.list.reverse()
      await nextTick()
      expect(host.textContent).toBe('ba')
      expect(rects).toBe(2)
    } finally {
      app.unmount()
    }
  })

  test('a VDOM row teleported outside the group has no position in the group', async () => {
    const data = ref({ list: ['a', 'b'] })
    const Row = sfc(false, data, '<Teleport to="body"><li>away</li></Teleport>')
    const Local = sfc(true, data, '<li>local</li>')
    const App = sfc(
      false,
      data,
      `<TransitionGroup tag="ul">
        <components.Local key="local" />
        <components.Row v-for="i in data.list" :key="i" />
      </TransitionGroup>`,
      { Local, Row },
    )
    const { app, host } = define(App).render()
    try {
      expect(host.textContent).toBe('local')
      rects = 0
      data.value.list.reverse()
      await nextTick()
      expect(rects).toBe(1)
    } finally {
      app.unmount()
    }
  })
})

// A vdom App uses Fade, whose template is `transition` (a `<Transition>`
// around a `<slot/>`), as `parent`: vdom flattens the slot fragment into the
// Transition's child, which inherits the attrs of both. Fade renders as vdom,
// then as vapor.
describe('fallthrough attrs through a Transition wrapping a vdom-fed slot', () => {
  const parity = (
    transition: string,
    parent: string,
    act: (r: Run) => Promise<void>,
    init: Record<string, any> = {},
  ) =>
    compareRuns((vapor, data) => {
      Object.assign(data.value, { cls: 'w', y: 1, n: 0 }, init)
      return sfc(false, data, parent, {
        Fade: sfc(vapor, data, transition),
        Child: sfc(false, data, `<span>child</span>`),
      })
    }, act)

  test('the content root inherits them and follows their updates', async () => {
    const steps = await parity(
      wrap(`:css="false" :data-y="data.y"`),
      `<components.Fade :class="data.cls" data-x="1">
        <div>a</div>
      </components.Fade>`,
      async r => {
        await r.step('wrapper attr', () => (r.data.value.cls = 'w2'))
        await r.step('transition attr', () => (r.data.value.y = 2))
      },
    )
    expect(steps).toEqual([
      'mount: <div data-y="1" class="w" data-x="1">a</div> | ',
      'wrapper attr: <div data-y="1" class="w2" data-x="1">a</div> | ',
      'transition attr: <div data-y="2" class="w2" data-x="1">a</div> | ',
    ])
    expect('Extraneous non-props attributes').not.toHaveBeenWarned()
  })

  test('a listener among them fires on the content root', async () => {
    const steps = await parity(
      wrap(`:css="false"`),
      `<components.Fade data-x="1" @click="data.n++">
        <div>{{ data.n }}</div>
      </components.Fade>`,
      async r => {
        await r.step('click', () =>
          document.body.querySelector<HTMLElement>('[data-x]')!.click(),
        )
      },
    )
    expect(steps).toEqual([
      'mount: <div data-x="1">0</div> | ',
      'click: <div data-x="1">1</div> | ',
    ])
  })

  test('a component content root inherits them', async () => {
    const steps = await parity(
      wrap(`:css="false"`),
      `<components.Fade :class="data.cls">
        <components.Child />
      </components.Fade>`,
      async r => {
        await r.step('update', () => (r.data.value.cls = 'w2'))
      },
    )
    expect(steps).toEqual([
      'mount: <span class="w">child</span> | ',
      'update: <span class="w2">child</span> | ',
    ])
  })

  test('a content root switched by v-if inherits them', async () => {
    const steps = await parity(
      wrap(hooks),
      `<components.Fade :class="data.cls">
        <div v-if="data.show">a</div>
        <p v-else>b</p>
      </components.Fade>`,
      async r => {
        await r.step('swap', () => (r.data.value.show = false))
        await r.step('leave done', () => r.done.leave())
        await r.step('update', () => (r.data.value.cls = 'w2'))
      },
    )
    expect(steps).toEqual([
      'mount: <div class="w">a</div> | ',
      'swap: <div class="w">a</div><p class="w">b</p> | beforeLeave:a leave:a beforeEnter:b enter:b',
      'leave done: <p class="w">b</p> | afterLeave:a',
      'update: <p class="w2">b</p> | ',
    ])
  })

  // the Transition's own attr: no re-render of the vdom parent brings the
  // outlet its update
  test('out-in: the root entering after the leave follows the attrs updated since', async () => {
    const steps = await parity(
      wrap(`mode="out-in" :css="false" @leave="data.onLeave" :data-y="data.y"`),
      `<components.Fade class="w">
        <div v-if="data.show">a</div>
        <p v-else>b{{ data.n }}</p>
      </components.Fade>`,
      async r => {
        await r.step('swap', () => (r.data.value.show = false))
        await r.step('attr while leaving', () => (r.data.value.y = 2))
        await r.step('content while leaving', () => (r.data.value.n = 1))
        await r.step('leave done', () => r.done.leave())
        await r.step('attr', () => (r.data.value.y = 3))
      },
    )
    expect(steps).toEqual([
      'mount: <div data-y="1" class="w">a</div> | ',
      'swap: <div data-y="1" class="w">a</div> | leave:a',
      'attr while leaving: <div data-y="1" class="w">a</div> | ',
      'content while leaving: <div data-y="1" class="w">a</div> | ',
      'leave done: <p data-y="2" class="w">b1</p> | ',
      'attr: <p data-y="3" class="w">b1</p> | ',
    ])
  })

  test('in-out: the root that entered with them lets the old one leave', async () => {
    const steps = await parity(
      wrap(`mode="in-out" ${hooks}`),
      `<components.Fade :class="data.cls">
        <div v-if="data.show">a</div>
        <p v-else>b</p>
      </components.Fade>`,
      async r => {
        await r.step('swap', () => (r.data.value.show = false))
        await r.step('enter done', () => r.done.enter())
        await r.step('leave done', () => r.done.leave())
      },
    )
    expect(steps).toEqual([
      'mount: <div class="w">a</div> | ',
      'swap: <div class="w">a</div><p class="w">b</p> | beforeEnter:b enter:b',
      'enter done: <div class="w">a</div><p class="w">b</p> | afterEnter:b beforeLeave:a leave:a',
      'leave done: <p class="w">b</p> | afterLeave:a',
    ])
  })

  test('the fallback root inherits them, then the content replacing it', async () => {
    const steps = await parity(
      wrap(hooks, `<slot><i>fb</i></slot>`),
      `<components.Fade :class="data.cls">
        <b v-if="data.show">b</b>
      </components.Fade>`,
      async r => {
        await r.step('update', () => (r.data.value.cls = 'w2'))
        await r.step('content', () => (r.data.value.show = true))
        await r.step('leave done', () => r.done.leave())
      },
      { show: false },
    )
    expect(steps).toEqual([
      'mount: <i class="w">fb</i> | ',
      'update: <i class="w2">fb</i> | ',
      'content: <i class="w2">fb</i><b class="w2">b</b> | beforeLeave:fb leave:fb beforeEnter:b enter:b',
      'leave done: <b class="w2">b</b> | afterLeave:fb',
    ])
  })

  test('a fallback root switching on its own keeps them', async () => {
    const steps = await parity(
      wrap(
        `:css="false"`,
        `<slot>
          <i v-if="!data.alt">f1</i>
          <u v-else>f2</u>
        </slot>`,
      ),
      `<components.Fade :class="data.cls" />`,
      async r => {
        await r.step('switch', () => (r.data.value.alt = true))
        await r.step('update', () => (r.data.value.cls = 'w2'))
      },
    )
    expect(steps).toEqual([
      'mount: <i class="w">f1</i> | ',
      'switch: <u class="w">f2</u> | ',
      'update: <u class="w2">f2</u> | ',
    ])
  })

  test('a text content root takes none and warns', async () => {
    const steps = await parity(
      wrap(`:css="false"`),
      `<components.Fade class="w">text</components.Fade>`,
      async () => {},
    )
    expect(steps).toEqual(['mount: text | '])
    // once in each run
    expect('Extraneous non-props attributes (class)').toHaveBeenWarnedTimes(2)
  })
})

// The vdom App puts `dirs` on Fade itself and feeds its slot: vdom hands the
// directives down to the Transition's child, the root of the slot content.
// Fade renders as vdom, then as vapor.
describe('vdom directives through a Transition wrapping a vdom-fed slot', () => {
  const hookNames = [
    'created',
    'beforeMount',
    'mounted',
    'beforeUpdate',
    'updated',
    'beforeUnmount',
    'unmounted',
  ]
  // what `v-log` saw in each run
  let logs: string[][]
  const parity = (
    transition: string,
    dirs: string,
    content: string,
    act: (r: Run) => Promise<void>,
    init: Record<string, any> = {},
  ) => {
    logs = []
    return compareRuns((vapor, data) => {
      const log: string[] = []
      logs.push(log)
      const vLog: Record<string, any> = {}
      for (const name of hookNames) {
        vLog[name] = (el: Element, { value, oldValue }: any) =>
          log.push(`${name} ${el.tagName} ${oldValue}>${value}`)
      }
      Object.assign(data.value, { n: 0 }, init)
      const App = sfc(
        false,
        data,
        `<components.Fade ${dirs}>${content}</components.Fade>`,
        {
          Fade: sfc(vapor, data, transition, {
            Inner: sfc(vapor, data, `<span>inner</span>`),
          }),
          Child: sfc(false, data, `<span>child</span>`),
        },
      )
      App.directives = {
        mark: (el: Element, { value }: any) => el.setAttribute('mark', value),
        log: vLog,
      }
      return App
    }, act)
  }

  test('v-show toggles the content root under the Transition hooks', async () => {
    const steps = await parity(
      wrap(hooks),
      `v-show="data.show"`,
      `<div>x</div>`,
      async r => {
        await r.step('hide', () => (r.data.value.show = false))
        await r.step('leave done', () => r.done.leave())
        await r.step('show', () => (r.data.value.show = true))
        await r.step('enter done', () => r.done.enter())
      },
    )
    expect(steps).toEqual([
      'mount: <div>x</div> | ',
      'hide: <div>x</div> | beforeLeave:x leave:x',
      'leave done: <div style="display: none;">x</div> | afterLeave:x',
      'show: <div style="">x</div> | beforeEnter:x enter:x',
      'enter done: <div style="">x</div> | afterEnter:x',
    ])
  })

  test('v-show keeps a content root hidden from the mount on', async () => {
    const steps = await parity(
      wrap(`:css="false"`),
      `v-show="data.show"`,
      `<div>x</div>`,
      async r => {
        await r.step('show', () => (r.data.value.show = true))
      },
      { show: false },
    )
    expect(steps).toEqual([
      'mount: <div style="display: none;">x</div> | ',
      'show: <div style="">x</div> | ',
    ])
  })

  test('a custom directive lands on the content root and follows its binding', async () => {
    const steps = await parity(
      wrap(`:css="false"`),
      `class="w" v-mark="data.n"`,
      `<div>x</div>`,
      async r => {
        await r.step('update', () => (r.data.value.n = 1))
      },
    )
    expect(steps).toEqual([
      'mount: <div class="w" mark="0">x</div> | ',
      'update: <div class="w" mark="1">x</div> | ',
    ])
    expect(
      'Runtime directive used on component with non-element root node',
    ).not.toHaveBeenWarned()
  })

  test('a content root switched by v-if is mounted with the directive', async () => {
    const steps = await parity(
      wrap(`:css="false"`),
      `v-mark="data.n"`,
      `<div v-if="!data.alt">a</div>
      <p v-else>b</p>`,
      async r => {
        await r.step('switch', () => (r.data.value.alt = true))
        await r.step('update', () => (r.data.value.n = 1))
      },
    )
    expect(steps).toEqual([
      'mount: <div mark="0">a</div> | ',
      'switch: <p mark="0">b</p> | ',
      'update: <p mark="1">b</p> | ',
    ])
  })

  test('a component content root passes the directive on to its own root', async () => {
    const steps = await parity(
      wrap(`:css="false"`),
      `v-mark="data.n"`,
      `<components.Child />`,
      async r => {
        await r.step('update', () => (r.data.value.n = 1))
      },
    )
    expect(steps).toEqual([
      'mount: <span mark="0">child</span> | ',
      'update: <span mark="1">child</span> | ',
    ])
  })

  test('the hooks run as on the root of a vdom component', async () => {
    await parity(
      wrap(`:css="false"`),
      `v-log="data.n"`,
      `<div v-if="!data.alt">a</div>
      <p v-else>b</p>`,
      async r => {
        await r.step('update', () => (r.data.value.n = 1))
        await r.step('switch', () => (r.data.value.alt = true))
      },
    )
    expect(logs[0]).toEqual([
      'created DIV undefined>0',
      'beforeMount DIV undefined>0',
      'mounted DIV undefined>0',
      'beforeUpdate DIV 0>1',
      'updated DIV 0>1',
      'beforeUnmount DIV 0>1',
      // the switch re-renders the slot alone: the bindings are the same
      'created P 0>1',
      'beforeMount P 0>1',
      'unmounted DIV 0>1',
      'mounted P undefined>1',
      'beforeUnmount P 0>1',
      'unmounted P 0>1',
    ])
    expect(logs[1]).toEqual(logs[0])
  })

  test('a text content root takes none and warns', async () => {
    await parity(
      wrap(`:css="false"`),
      `v-mark="data.n"`,
      `text`,
      async () => {},
    )
    // once in each run
    expect(
      'Runtime directive used on component with non-element root node',
    ).toHaveBeenWarnedTimes(2)
  })

  test('the fallback root takes them, then the content replacing it', async () => {
    const steps = await parity(
      wrap(`:css="false"`, `<slot><i>fb</i></slot>`),
      `v-mark="data.n" v-show="data.vis"`,
      `<b v-if="data.has">b</b>`,
      async r => {
        await r.step('update', () => (r.data.value.n = 1))
        await r.step('hide', () => (r.data.value.vis = false))
        await r.step('show', () => (r.data.value.vis = true))
        await r.step('content', () => (r.data.value.has = true))
        await r.step('update', () => (r.data.value.n = 2))
        await r.step('fallback', () => (r.data.value.has = false))
      },
      { has: false, vis: true },
    )
    expect(steps).toEqual([
      'mount: <i mark="0">fb</i> | ',
      'update: <i mark="1">fb</i> | ',
      'hide: <i mark="1" style="display: none;">fb</i> | ',
      'show: <i mark="1" style="">fb</i> | ',
      'content: <b mark="1">b</b> | ',
      'update: <b mark="2">b</b> | ',
      'fallback: <i mark="2">fb</i> | ',
    ])
  })

  test('a fallback root switching on its own keeps them', async () => {
    const steps = await parity(
      wrap(
        `:css="false"`,
        `<slot>
          <i v-if="!data.alt">f1</i>
          <u v-else>f2</u>
        </slot>`,
      ),
      `v-mark="data.n"`,
      ``,
      async r => {
        await r.step('switch', () => (r.data.value.alt = true))
        await r.step('update', () => (r.data.value.n = 1))
      },
    )
    expect(steps).toEqual([
      'mount: <i mark="0">f1</i> | ',
      'switch: <u mark="0">f2</u> | ',
      'update: <u mark="1">f2</u> | ',
    ])
  })

  test('a component fallback root passes them on to its own root', async () => {
    const steps = await parity(
      wrap(`:css="false"`, `<slot><components.Inner /></slot>`),
      `v-mark="data.n"`,
      ``,
      async r => {
        await r.step('update', () => (r.data.value.n = 1))
      },
    )
    expect(steps).toEqual([
      'mount: <span mark="0">inner</span> | ',
      'update: <span mark="1">inner</span> | ',
    ])
  })

  test('the hooks run on a fallback root as on a vapor root', async () => {
    await parity(
      wrap(`:css="false"`, `<slot><i>fb</i></slot>`),
      `v-log="data.n"`,
      `<b v-if="data.has">b</b>`,
      async r => {
        await r.step('update', () => (r.data.value.n = 1))
        await r.step('content', () => (r.data.value.has = true))
        await r.step('fallback', () => (r.data.value.has = false))
      },
      { has: false },
    )
    expect(logs[1]).toEqual([
      'created I undefined>0',
      'beforeMount I undefined>0',
      'mounted I undefined>0',
      'beforeUpdate I 0>1',
      'updated I 0>1',
      // a vapor root is patched by the re-render that goes on to replace it,
      // which a vdom one is not
      'beforeUpdate I 1>1',
      'beforeUnmount I 1>1',
      'created B 1>1',
      'beforeMount B 1>1',
      'unmounted I 1>1',
      'mounted B undefined>1',
      'beforeUnmount B 1>1',
      'created I 1>1',
      'beforeMount I 1>1',
      'unmounted B 1>1',
      'mounted I undefined>1',
      'beforeUnmount I 1>1',
      'unmounted I 1>1',
    ])
    // the vdom run differs by that patch, and the old value it leaves behind
    const names = (log: string[]) =>
      log.map(entry => entry.split(' ', 2).join(' '))
    expect(
      names(logs[1].filter(entry => entry !== 'beforeUpdate I 1>1')),
    ).toEqual(names(logs[0]))
  })

  test('out-in: the content is created before a fallback leaving at once is unmounted', async () => {
    await parity(
      wrap(`mode="out-in" :css="false"`, `<slot><i>fb</i></slot>`),
      `v-log="data.n"`,
      `<b v-if="data.has">b</b>`,
      async r => {
        await r.step('content', () => (r.data.value.has = true))
      },
      { has: false },
    )
    expect(logs[1]).toEqual([
      'created I undefined>0',
      'beforeMount I undefined>0',
      'mounted I undefined>0',
      'beforeUpdate I 0>0',
      'beforeUnmount I 0>0',
      'created B 0>0',
      'beforeMount B 0>0',
      'unmounted I 0>0',
      'mounted B undefined>0',
      'beforeUnmount B 0>0',
      'unmounted B 0>0',
    ])
    const names = (log: string[]) =>
      log.map(entry => entry.split(' ', 2).join(' '))
    expect(
      names(logs[1].filter(entry => entry !== 'beforeUpdate I 0>0')),
    ).toEqual(names(logs[0]))
  })
})

describe('vdom slot content inside a vapor Transition', () => {
  // A vdom App passes `content` to a vapor Wrapper whose template is
  // `transition` (a `<Transition>` around a `<slot/>`)
  const parity = (
    transition: string,
    content: string,
    act: (r: Run) => Promise<void>,
  ) =>
    compareRuns(
      (vapor, data) =>
        sfc(
          false,
          data,
          `<components.Wrapper>${content}</components.Wrapper>`,
          {
            Wrapper: sfc(vapor, data, transition),
          },
        ),
      act,
    )

  test('out-in enters the next branch before the left one runs afterLeave', async () => {
    const steps = await parity(
      wrap(`mode="out-in" ${hooks}`),
      `<div v-if="data.show">a</div><p v-else>b</p>`,
      async r => {
        await r.step('swap', () => (r.data.value.show = false))
        await r.step('leave done', () => r.done.leave())
        await r.step('enter done', () => r.done.enter())
      },
    )
    expect(steps).toEqual([
      'mount: <div>a</div> | ',
      'swap: <div>a</div> | beforeLeave:a leave:a',
      'leave done: <p>b</p> | beforeEnter:b afterLeave:a enter:b',
      'enter done: <p>b</p> | afterEnter:b',
    ])
  })

  test('out-in enters the content before the left fallback runs afterLeave', async () => {
    const steps = await parity(
      wrap(`mode="out-in" ${hooks}`, '<slot><p>b</p></slot>'),
      `<div v-if="data.show">a</div>`,
      async r => {
        await r.step('hide', () => (r.data.value.show = false))
        await r.step('leave done', () => r.done.leave())
        await r.step('enter done', () => r.done.enter())
        await r.step('show', () => (r.data.value.show = true))
        await r.step('leave done', () => r.done.leave())
        await r.step('enter done', () => r.done.enter())
      },
    )
    expect(steps).toEqual([
      'mount: <div>a</div> | ',
      'hide: <div>a</div> | beforeLeave:a leave:a',
      'leave done: <p>b</p> | beforeEnter:b afterLeave:a enter:b',
      'enter done: <p>b</p> | afterEnter:b',
      'show: <p>b</p> | beforeLeave:b leave:b',
      'leave done: <div>a</div> | beforeEnter:a afterLeave:b enter:a',
      'enter done: <div>a</div> | afterEnter:a',
    ])
  })

  test('out-in enters the latest branch or fallback when retargeted mid-leave', async () => {
    const steps = await parity(
      wrap(`mode="out-in" ${hooks}`, '<slot><i>fb</i></slot>'),
      `<div v-if="data.show">a</div><p v-else-if="data.alt">b</p>`,
      async r => {
        // a -> fb (held entering) -> b -> leave done
        await r.step('to fb', () => (r.data.value.show = false))
        await r.step('to b mid-leave', () => (r.data.value.alt = true))
        await r.step('leave done', () => r.done.leave())
        await r.step('enter done', () => r.done.enter())
        // b -> a (pendingOutIn) -> fb -> leave done
        await r.step('to a', () => {
          r.data.value.show = true
          r.data.value.alt = false
        })
        await r.step('to fb mid-leave', () => (r.data.value.show = false))
        await r.step('leave done', () => r.done.leave())
        await r.step('enter done', () => r.done.enter())
        // fb -> a -> fb mid-leave -> leave done
        await r.step('to a from fb', () => (r.data.value.show = true))
        await r.step('back to fb mid-leave', () => (r.data.value.show = false))
        await r.step('leave done', () => r.done.leave())
        await r.step('enter done', () => r.done.enter())
      },
    )
    expect(steps).toEqual([
      'mount: <div>a</div> | ',
      'to fb: <div>a</div> | beforeLeave:a leave:a',
      'to b mid-leave: <div>a</div> | ',
      'leave done: <p>b</p> | beforeEnter:b afterLeave:a enter:b',
      'enter done: <p>b</p> | afterEnter:b',
      'to a: <p>b</p> | beforeLeave:b leave:b',
      'to fb mid-leave: <p>b</p> | ',
      'leave done: <i>fb</i> | beforeEnter:fb afterLeave:b enter:fb',
      'enter done: <i>fb</i> | afterEnter:fb',
      'to a from fb: <i>fb</i> | beforeLeave:fb leave:fb',
      'back to fb mid-leave: <i>fb</i> | ',
      'leave done: <i>fb</i> | beforeEnter:fb afterLeave:fb enter:fb',
      'enter done: <i>fb</i> | afterEnter:fb',
    ])
  })

  test('out-in state mutation inside afterLeave triggers next swap cleanly', async () => {
    const steps = await parity(
      wrap(`mode="out-in" ${hooks}`),
      `<div v-if="data.show">a</div><p v-else-if="!data.alt">b</p><span v-else>c</span>`,
      async r => {
        const origAfterLeave = r.data.value.onAfterLeave
        r.data.value.onAfterLeave = (el: Element) => {
          origAfterLeave(el)
          if (el.textContent === 'a') {
            r.data.value.alt = true
          }
        }
        await r.step('to b', () => (r.data.value.show = false))
        await r.step('leave a done (flips to c in afterLeave)', () =>
          r.done.leave(),
        )
        await r.step('leave b done', () => r.done.leave())
        await r.step('enter c done', () => r.done.enter())
      },
    )
    expect(steps).toEqual([
      'mount: <div>a</div> | ',
      'to b: <div>a</div> | beforeLeave:a leave:a',
      'leave a done (flips to c in afterLeave): <p>b</p> | beforeEnter:b afterLeave:a beforeLeave:b leave:b',
      'leave b done: <span>c</span> | beforeEnter:c afterLeave:b enter:c',
      'enter c done: <span>c</span> | afterEnter:c',
    ])
  })

  test('out-in KeepAlive vdom slot content enters cached branch before afterLeave', async () => {
    const steps = await compareRuns(
      (vapor, data) => {
        const One = sfc(false, data, `<div>one</div>`)
        const Two = sfc(false, data, `<p>two</p>`)
        return sfc(
          false,
          data,
          `<components.Wrapper><KeepAlive><components.One v-if="data.show"/><components.Two v-else/></KeepAlive></components.Wrapper>`,
          {
            Wrapper: sfc(vapor, data, wrap(`mode="out-in" ${hooks}`)),
            One,
            Two,
          },
        )
      },
      async r => {
        await r.step('to two', () => (r.data.value.show = false))
        await r.step('leave one done', () => r.done.leave())
        await r.step('enter two done', () => r.done.enter())
        await r.step('back to one', () => (r.data.value.show = true))
        await r.step('leave two done', () => r.done.leave())
        await r.step('enter one done', () => r.done.enter())
      },
    )
    expect(steps).toEqual([
      'mount: <div>one</div> | ',
      'to two: <div>one</div> | beforeLeave:one leave:one',
      'leave one done: <p>two</p> | beforeEnter:two afterLeave:one enter:two',
      'enter two done: <p>two</p> | afterEnter:two',
      'back to one: <p>two</p> | beforeLeave:two leave:two',
      'leave two done: <div>one</div> | beforeEnter:one afterLeave:two enter:one',
      'enter one done: <div>one</div> | afterEnter:one',
    ])
  })

  // coverage guard: a vdom page patches its new root in next to the leaving
  // one, so that leave ends at once
  test('a kept-alive vdom page switched back to during its own out-in leave', async () => {
    const leaves: (() => void)[] = []
    const data = ref<any>({
      other: false,
      loading: true,
      onLeave: (_: Element, done: () => void) => leaves.push(done),
    })
    const Page = sfc(
      false,
      data,
      `<p v-if="data.loading">loading</p><div v-else>list</div>`,
    )
    const Other = sfc(true, data, `<span>other</span>`)
    const App = sfc(
      true,
      data,
      wrap(
        `mode="out-in" :css="false" @leave="data.onLeave"`,
        `<KeepAlive>
          <component :is="data.other ? components.Other : components.Page"/>
        </KeepAlive>`,
      ),
      { Page, Other },
    )
    const { host } = define(App).render()

    data.value.other = true
    await nextTick()
    data.value.other = false
    await nextTick()
    data.value.loading = false
    await nextTick()
    expect(host.textContent).toBe('list')
  })
})

describe('vdom content reactivated while its KeepAlive deactivation leaves', () => {
  const wrap = (content: string) =>
    `<Transition :css="false" @enter="data.onEnter" @leave="data.onLeave" ` +
    `@leave-cancelled="data.onLeaveCancelled">${content}</Transition>`
  const pages = `<KeepAlive><components.A v-if="data.show"/><components.B v-else/></KeepAlive>`

  // `vapor` lists the vapor components of the interop run
  test.each<[string, string[], Record<string, string>]>([
    [
      'a vdom component root of a vapor page',
      ['A'],
      {
        App: wrap(pages),
        A: `<components.Inner>a{{ data.n }}</components.Inner>`,
        Inner: `<p><slot/></p>`,
      },
    ],
    [
      'a vdom component root switched by v-if',
      ['App', 'A', 'B'],
      {
        App: wrap(pages),
        A: `<components.Inner v-if="data.n">a{{ data.n }}</components.Inner>`,
        Inner: `<p><slot/></p>`,
      },
    ],
    [
      'slot content of a vapor component',
      ['Inner'],
      {
        App: pages,
        A: `<components.Inner><p>a{{ data.n }}</p></components.Inner>`,
        Inner: wrap(`<slot/>`),
      },
    ],
  ])('%s', async (_, vapor, srcs) => {
    const steps = await compareRuns(
      (interop, data) => {
        data.value.n = 1
        const components: Record<string, any> = {}
        const make = (name: string, src: string) =>
          sfc(interop && vapor.includes(name), data, src, components)
        components.Inner = make('Inner', srcs.Inner)
        components.B = make('B', `<b>b</b>`)
        components.A = make('A', srcs.A)
        return make('App', `<div>${srcs.App}<i>{{ data.show }}</i></div>`)
      },
      async ({ data, step }) => {
        await step('to B', () => (data.value.show = false))
        await step('back to A', () => (data.value.show = true))
        await step('update A', () => data.value.n++)
      },
    )
    expect(steps[3]).toContain('<p>a2</p><i>true</i>')
  })
})

// Fade renders `<slot/>` as its root, bare or as the root of a Transition's
// content, which flattens it. A vdom App feeds the outlet vdom slot content;
// under a vapor Mid it is a native outlet.
describe('slot outlet fragment predicates', () => {
  const apps: any[] = []
  afterEach(() => apps.splice(0).forEach(app => app.unmount()))

  const outletOf = (template: string, vdomFed: boolean) => {
    // the live binding: vapor instances are not `getCurrentInstance()`'s
    const captured: any = { runtimeDom }
    const Fade = compile(
      `<script setup vapor>_data.instance = _data.runtimeDom.currentInstance</script>` +
        `<template>${template}</template>`,
      captured as any,
    )
    const content = `<components.Fade><div>a</div></components.Fade>`
    const Mid = sfc(true, ref(), content, { Fade })
    const App = sfc(false, ref(), vdomFed ? content : `<components.Mid/>`, {
      Fade,
      Mid,
    })
    apps.push(define(App).render(undefined, document.createElement('div')).app)
    let block = captured.instance.block
    if (isVaporComponent(block)) block = block.block
    return block
  }

  test.each([
    ['native', false],
    ['vdom-backed', true],
  ])('a %s outlet is flattened only at a Transition root', (_, vdomFed) => {
    const ordinary = outletOf(`<slot/>`, vdomFed)
    expect(isInteropFragment(ordinary)).toBe(vdomFed)
    expect(isSlotOutletFragment(ordinary)).toBe(true)
    expect(isFlattenedSlotFragment(ordinary)).toBe(false)
    expect(isForFragment(ordinary)).toBe(false)

    const flattened = outletOf(`<Transition><slot/></Transition>`, vdomFed)
    expect(isInteropFragment(flattened)).toBe(vdomFed)
    expect(isSlotOutletFragment(flattened)).toBe(true)
    expect(isFlattenedSlotFragment(flattened)).toBe(true)
    expect(isForFragment(flattened)).toBe(false)
  })

  test('a v-for root is not a slot outlet', () => {
    const root = outletOf(`<div v-for="i in 1">{{ i }}</div>`, false)
    expect(isForFragment(root)).toBe(true)
    expect(isSlotOutletFragment(root)).toBe(false)
    expect(isFlattenedSlotFragment(root)).toBe(false)
  })
})

describe('vdom slot content inside a vapor TransitionGroup', () => {
  // A vdom App passes `content` to a vapor Wrapper whose template is `group`
  // (a `<TransitionGroup>` around a `<slot/>`)
  const parity = (
    group: string,
    content: string,
    act: (r: Run) => Promise<void>,
    init: Record<string, any> = {},
  ) =>
    compareRuns((vapor, data) => {
      Object.assign(data.value, { list: ['a', 'b', 'c'] }, init)
      return sfc(
        false,
        data,
        `<components.Wrapper>${content}</components.Wrapper>`,
        {
          Wrapper: sfc(vapor, data, group),
          Row: sfc(false, data, `<li>{{ data.label }}<slot/></li>`),
          VaporRow: sfc(
            vapor,
            data,
            `<li v-if="data.show">{{ data.label }}<slot/></li>`,
          ),
        },
      )
    }, act)
  const settle = (r: Run) => {
    for (const name in r.held) {
      for (const [, cb] of r.held[name].splice(0)) cb()
    }
  }
  const group = (attrs = '', child = '<slot/>') =>
    `<TransitionGroup tag="ul" ${hooks} ${attrs}>${child}</TransitionGroup>`
  const list = `<li v-for="i in data.list" :key="i">{{ i }}</li>`

  let rects = 0
  beforeEach(() => {
    rects = 0
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      () => {
        rects++
        return { top: 0, left: 0, width: 0, height: 0 } as DOMRect
      },
    )
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  test('rows enter and leave, and are sampled for the move', async () => {
    const steps = await parity(group(), list, async r => {
      await r.step('push', () => r.data.value.list.push('d'))
      await r.step('enter done', r.done.enter)
      await r.step('remove a', () => r.data.value.list.shift())
      await r.step('leave done', r.done.leave)
      rects = 0
      await r.step('reverse', () => r.data.value.list.reverse())
      expect(rects).toBe(3)
    })
    expect(steps.slice(1, 5)).toEqual([
      'push: <ul><li>a</li><li>b</li><li>c</li><li>d</li></ul> | beforeEnter:d enter:d',
      'enter done: <ul><li>a</li><li>b</li><li>c</li><li>d</li></ul> | afterEnter:d',
      'remove a: <ul><li>a</li><li>b</li><li>c</li><li>d</li></ul> | beforeLeave:a leave:a',
      'leave done: <ul><li>b</li><li>c</li><li>d</li></ul> | afterLeave:a',
    ])
  })

  test('rows appear', async () => {
    await parity(group(appearHooks), list, async r => {
      await r.step('appear done', () => settle(r))
    })
  })

  test('an outlet the wrapper drops lets its rows leave one by one', async () => {
    await parity(
      group('', '<slot v-if="data.show"/>'),
      list,
      async r => {
        await r.step('show', () => (r.data.value.show = true))
        await r.step('enter done', () => settle(r))
        const ul = document.querySelector('ul')!
        await r.step('hide', () => (r.data.value.show = false))
        await r.step('leave done', () => settle(r))
        // nor are the anchors of its content left
        expect([...ul.childNodes].filter(n => n.nodeType === 3)).toEqual([])
      },
      { show: false },
    )
  })

  test('siblings of the outlet are children of the same group', async () => {
    const measure = vi.mocked(Element.prototype.getBoundingClientRect)
    await parity(
      group('', '<li key="head">head</li><slot/><li key="tail">tail</li>'),
      `${list}text`,
      async r => {
        await r.step('push', () => r.data.value.list.push('d'))
        await r.step('remove a', () => r.data.value.list.shift())
        measure.mockClear()
        await r.step('reverse', () => r.data.value.list.reverse())
        // in order: whether the group moves is read off its first child
        expect(
          measure.mock.contexts.map(el => (el as Element).textContent),
        ).toEqual(['head', 'b', 'c', 'd', 'tail'])
      },
    )
  })

  test.each(['Row', 'VaporRow'])(
    '%s components are not sampled when only a row updates',
    async row => {
      await parity(
        group(),
        `<components.${row} v-for="i in data.list" :key="i">{{ i }}</components.${row}>`,
        async r => {
          rects = 0
          await r.step('row update', () => (r.data.value.label = '-'))
          expect(rects).toBe(0)
          await r.step('reverse', () => r.data.value.list.reverse())
          expect(rects).toBe(3)
          await r.step('remove', () => r.data.value.list.pop())
        },
        { label: '' },
      )
    },
  )

  test('rows of outlets in a list keep their own keys', async () => {
    const steps = await parity(
      group(
        '',
        '<template v-for="i in data.list" :key="i"><slot :i="i"/></template>',
      ),
      `<template #default="{ i }"><li>{{ i }}</li></template>`,
      async r => {
        await r.step('replace c', () => (r.data.value.list = ['a', 'b', 'd']))
        await r.step('settle', () => settle(r))
      },
    )
    expect(steps[1]).toContain('<li>c</li>')
  })

  test('rows of outlets in a list stay when the wrapper swaps the hooks', async () => {
    await parity(
      `<TransitionGroup tag="ul" :css="false"
        :onEnter="data.alt ? data.onEnter2 : data.onEnter"
        :onLeave="data.alt ? data.onLeave2 : data.onLeave"
      ><template v-for="i in data.list" :key="i"><slot :i="i"/></template></TransitionGroup>`,
      `<template #default="{ i }"><li>{{ i }}{{ data.label }}</li></template>`,
      async r => {
        await r.step('swap', () => (r.data.value.alt = true))
        await r.step('update', () => (r.data.value.label = '-'))
      },
      { label: '' },
    )
  })

  test('the group gains its tag while an async row is pending', async () => {
    const data = ref<any>({ tag: undefined })
    const App = sfc(
      false,
      data,
      `<Suspense><components.Wrapper><components.Row key="a"/></components.Wrapper></Suspense>`,
      {
        Wrapper: sfc(
          true,
          data,
          `<TransitionGroup :tag="data.tag" :css="false"><slot/></TransitionGroup>`,
        ),
        Row: { setup: () => new Promise(() => {}) },
      },
    )
    const { app } = define(App).render()
    const onError = (app.config.errorHandler = vi.fn())
    data.value.tag = 'ul'
    await nextTick()
    expect(onError).not.toHaveBeenCalled()
    app.unmount()
  })

  test('rows run the hooks the wrapper swaps in', async () => {
    await parity(
      `<TransitionGroup tag="ul" :css="false"
        :onEnter="data.alt ? data.onEnter2 : data.onEnter"
        :onLeave="data.alt ? data.onLeave2 : data.onLeave"
      ><slot v-if="data.show"/></TransitionGroup>`,
      list,
      async r => {
        await r.step('swap', () => (r.data.value.alt = true))
        await r.step('hide', () => (r.data.value.show = false))
        await r.step('show', () => (r.data.value.show = true))
      },
    )
  })

  test('rows shared by two slots of a dynamic outlet stay', async () => {
    await parity(
      group('', `<slot :name="data.alt ? 'b' : 'a'"/>`),
      `<template #a><li v-for="i in data.list" :key="i">{{ i }}</li></template>
      <template #b><li v-for="i in data.list.slice(1)" :key="i">{{ i }}</li></template>`,
      async r => {
        await r.step('to b', () => (r.data.value.alt = true))
        await r.step('to a', () => (r.data.value.alt = false))
      },
    )
  })

  test('the fallback of the outlet joins the group', async () => {
    await parity(
      group('', '<slot><li key="x">x</li></slot>'),
      `<template v-for="i in data.list" :key="i"><li>{{ i }}</li></template>`,
      async r => {
        await r.step('to fallback', () => (r.data.value.list = []))
        await r.step('settle', () => settle(r))
        rects = 0
        await r.step('to rows', () => (r.data.value.list = ['a']))
        expect(rects).toBe(1)
      },
    )
  })

  test('rows still leaving stay when content replaces the fallback', async () => {
    const steps = await parity(
      group('', '<slot><li key="x">x</li></slot>'),
      list,
      async r => {
        await r.step('to fallback', () => (r.data.value.list = []))
        await r.step('to rows', () => (r.data.value.list = ['d']))
        await r.step('settle', () => settle(r))
      },
    )
    expect(steps[2]).toContain(
      '<ul><li>a</li><li>b</li><li>c</li><li>x</li><li>d</li></ul>',
    )
    expect(steps[3]).toContain('<ul><li>d</li></ul>')
  })

  test('rows leave without a transition when the group gains its tag', async () => {
    await parity(
      `<TransitionGroup :tag="data.tag" ${hooks}><slot/></TransitionGroup>`,
      list,
      async r => {
        await r.step('to ul', () => (r.data.value.tag = 'ul'))
      },
      { tag: undefined },
    )
  })

  test('errors in the hooks of the rows reach the app', async () => {
    const data = ref<any>({
      list: ['a'],
      onBeforeEnter: () => {
        throw new Error('hook')
      },
    })
    const App = sfc(
      false,
      data,
      `<components.Wrapper>${list}</components.Wrapper>`,
      {
        Wrapper: sfc(
          true,
          data,
          `<TransitionGroup :css="false" @before-enter="data.onBeforeEnter"><slot/></TransitionGroup>`,
        ),
      },
    )
    const { app } = define(App).render()
    const onError = (app.config.errorHandler = vi.fn())
    data.value.list.push('b')
    await nextTick()
    expect(onError).toHaveBeenCalledTimes(1)
    app.unmount()
  })

  test('a vapor slot passed on by a vdom component keeps updating', async () => {
    const data = ref<any>({ list: ['a', 'b'] })
    const Wrapper = sfc(true, data, group())
    const Mid = (_: any, { slots }: any) => h(Wrapper, null, slots)
    const App = sfc(true, data, `<components.Mid>${list}</components.Mid>`, {
      Mid,
    })
    const { app, host } = define(App).render()
    data.value.list = ['b', 'c']
    await nextTick()
    expect(host.textContent).toBe('bc')
    app.unmount()
  })
})

// #16843
describe.each(['vdom', 'vapor'])(
  '%s Transition with a vapor Suspense root',
  owner => {
    test('animates the element without warning', async () => {
      const data = ref({ show: false, enter: vi.fn(), leave: vi.fn() })
      const Child = sfc(true, data, '<Suspense><div>content</div></Suspense>')
      const App = sfc(
        owner === 'vapor',
        data,
        wrap(
          ':css="false" @before-enter="data.enter" @before-leave="data.leave"',
          '<components.Child v-if="data.show" />',
        ),
        { Child },
      )
      const { app, host } = define(App).render()
      data.value.show = true
      await nextTick()
      expect(host.textContent).toBe('content')
      expect(data.value.enter).toHaveBeenCalledTimes(1)
      data.value.show = false
      await nextTick()
      expect(data.value.leave).toHaveBeenCalledTimes(1)
      app.unmount()
    })

    test('warns on text content', () => {
      const data = ref({ enter: vi.fn() })
      const Child = sfc(true, data, '<Suspense>content</Suspense>')
      const App = sfc(
        owner === 'vapor',
        data,
        wrap(
          'appear :css="false" @before-enter="data.enter"',
          '<components.Child />',
        ),
        { Child },
      )
      const { app, host } = define(App).render()
      expect(host.textContent).toBe('content')
      expect(data.value.enter).not.toHaveBeenCalled()
      expect(
        'Component inside <Transition> renders non-element root node',
      ).toHaveBeenWarnedTimes(1)
      app.unmount()
    })
  },
)
