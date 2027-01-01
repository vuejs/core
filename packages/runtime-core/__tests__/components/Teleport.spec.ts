/**
 * @vitest-environment jsdom
 */

import {
  Teleport,
  Text,
  createApp,
  defineComponent,
  markRaw,
  nextTick,
  nodeOps,
  onMounted,
  h as originalH,
  ref,
  render,
  serialize,
  serializeInner,
  useModel,
  withDirectives,
} from '@vue/runtime-test'
import {
  Fragment,
  createBlock,
  createCommentVNode,
  createTextVNode,
  createVNode,
  openBlock,
} from '../../src/vnode'
import { toDisplayString } from '@vue/shared'
import { compile, createApp as createDOMApp, render as domRender } from 'vue'
import type { HMRRuntime } from '../../src/hmr'

declare var __VUE_HMR_RUNTIME__: HMRRuntime
const { rerender, createRecord } = __VUE_HMR_RUNTIME__

describe('renderer: teleport', () => {
  describe('eager mode', () => {
    runSharedTests(false)
  })

  describe('defer mode', () => {
    runSharedTests(true)

    const h = originalH

    test('should be able to target content appearing later than the teleport with defer', () => {
      const root = document.createElement('div')
      document.body.appendChild(root)

      createDOMApp({
        render() {
          return [
            h(Teleport, { to: '#target', defer: true }, h('div', 'teleported')),
            h('div', { id: 'target' }),
          ]
        },
      }).mount(root)

      expect(root.innerHTML).toMatchInlineSnapshot(
        `"<!--teleport start--><!--teleport end--><div id="target"><div>teleported</div></div>"`,
      )
    })

    test('defer mode should work inside suspense', async () => {
      const root = document.createElement('div')
      document.body.appendChild(root)

      let p: Promise<any>

      const Comp = defineComponent({
        template: `
        <suspense>
          <div>
            <async />
            <teleport defer to="#target-suspense">
              <div>teleported</div>
            </teleport>
            <div id="target-suspense" />
          </div>
        </suspense>`,
        components: {
          async: {
            setup() {
              p = Promise.resolve(() => 'async')
              return p
            },
          },
        },
      })

      domRender(h(Comp), root)
      expect(root.innerHTML).toBe(`<!---->`)

      await p!.then(() => Promise.resolve())
      await nextTick()
      expect(root.innerHTML).toBe(
        `<div>` +
          `async` +
          `<!--teleport start--><!--teleport end-->` +
          `<div id="target-suspense"><div>teleported</div></div>` +
          `</div>`,
      )
    })

    test('update before mounted with defer', async () => {
      const root = document.createElement('div')
      document.body.appendChild(root)

      const show = ref(false)
      const foo = ref('foo')
      const Header = {
        props: { foo: String },
        setup(props: any) {
          return () => h('div', props.foo)
        },
      }
      const Footer = {
        setup() {
          foo.value = 'bar'
          return () => h('div', 'Footer')
        },
      }
      createDOMApp({
        render() {
          return show.value
            ? [
                h(
                  Teleport,
                  { to: '#targetId', defer: true },
                  h(Header, { foo: foo.value }),
                ),
                h(Footer),
                h('div', { id: 'targetId' }),
              ]
            : [h('div')]
        },
      }).mount(root)

      expect(root.innerHTML).toMatchInlineSnapshot(`"<div></div>"`)

      show.value = true
      await nextTick()
      expect(root.innerHTML).toMatchInlineSnapshot(
        `"<!--teleport start--><!--teleport end--><div>Footer</div><div id="targetId"><div>bar</div></div>"`,
      )
    })

    test('should keep the mounted vnode as the patch base across deferred updates', async () => {
      const root = document.createElement('div')
      document.body.appendChild(root)

      const show = ref(false)
      const disabled = ref(false)
      const text = ref('A')
      const phase = ref(0)

      const Step1 = {
        setup() {
          disabled.value = true
          text.value = 'B'
          phase.value = 1
          return () => h('div', 'step1')
        },
      }

      const Step2 = {
        setup() {
          disabled.value = false
          text.value = 'C'
          return () => h('div', 'step2')
        },
      }

      createDOMApp({
        render() {
          return show.value
            ? [
                h(
                  Teleport,
                  { to: '#targetId2', defer: true, disabled: disabled.value },
                  h('div', text.value),
                ),
                phase.value === 0 ? h(Step1) : h(Step2),
                h('div', { id: 'targetId2' }),
              ]
            : [h('div')]
        },
      }).mount(root)

      show.value = true
      await nextTick()

      expect(root.innerHTML).toMatchInlineSnapshot(
        `"<!--teleport start--><!--teleport end--><div>step2</div><div id="targetId2"><div>C</div></div>"`,
      )
    })

    test('should handle disabled teleport updates before deferred mount', async () => {
      const root = document.createElement('div')
      const target = document.createElement('div')
      target.id = 'targetId3'
      document.body.appendChild(root)
      document.body.appendChild(target)

      const showTeleport = ref(false)
      const disabled = ref(false)

      const Step = {
        setup() {
          disabled.value = true
          return () => h('div', 'step')
        },
      }

      createDOMApp({
        render() {
          return showTeleport.value
            ? [
                h(
                  Teleport,
                  { to: '#targetId3', defer: true, disabled: disabled.value },
                  h('div', 'teleported'),
                ),
                h(Step),
              ]
            : [h('div')]
        },
      }).mount(root)

      expect(root.innerHTML).toMatchInlineSnapshot(`"<div></div>"`)
      expect(target.innerHTML).toBe(``)

      showTeleport.value = true
      await nextTick()

      expect(root.innerHTML).toMatchInlineSnapshot(
        `"<!--teleport start--><div>teleported</div><!--teleport end--><div>step</div>"`,
      )
      expect(target.innerHTML).toBe(``)
    })

    test('should not mount discarded teleport after deferred updates', async () => {
      const root = document.createElement('div')
      const target = document.createElement('div')
      target.id = 'targetId4'
      document.body.appendChild(root)
      document.body.appendChild(target)

      const showTeleport = ref(false)
      const phase = ref(0)

      const Step1 = {
        setup() {
          phase.value = 1
          return () => h('div', 'step1')
        },
      }

      const Step2 = {
        setup() {
          showTeleport.value = false
          return () => h('div', 'step2')
        },
      }

      createDOMApp({
        render() {
          return showTeleport.value
            ? [
                h(
                  Teleport,
                  { to: '#targetId4', defer: true },
                  h('div', 'teleported'),
                ),
                phase.value === 0 ? h(Step1) : h(Step2),
              ]
            : [h('div', 'done')]
        },
      }).mount(root)

      expect(root.innerHTML).toMatchInlineSnapshot(`"<div>done</div>"`)
      expect(target.innerHTML).toBe(``)

      showTeleport.value = true
      await nextTick()

      expect(root.innerHTML).toMatchInlineSnapshot(`"<div>done</div>"`)
      expect(target.innerHTML).toBe(``)
    })

    // #14876
    test('should not mount discarded teleport with component child after deferred updates', async () => {
      const root = document.createElement('div')
      const target = document.createElement('div')
      target.id = 'targetId4-component'
      document.body.appendChild(root)
      document.body.appendChild(target)

      const showTeleport = ref(false)
      const phase = ref(0)

      const Inner = {
        render: () => h('div', 'inner'),
      }

      const Step1 = {
        setup() {
          phase.value = 1
          return () => h('div', 'step1')
        },
      }

      const Step2 = {
        setup() {
          showTeleport.value = false
          return () => h('div', 'step2')
        },
      }

      createDOMApp({
        render() {
          return showTeleport.value
            ? [
                h(
                  Teleport,
                  { to: '#targetId4-component', defer: true },
                  h(Inner),
                ),
                phase.value === 0 ? h(Step1) : h(Step2),
              ]
            : [h('div', 'done')]
        },
      }).mount(root)

      expect(root.innerHTML).toMatchInlineSnapshot(`"<div>done</div>"`)
      expect(target.innerHTML).toBe(``)

      showTeleport.value = true
      await nextTick()

      expect(root.innerHTML).toMatchInlineSnapshot(`"<div>done</div>"`)
      expect(target.innerHTML).toBe(``)
    })

    test('should not mount discarded disabled teleport after deferred updates', async () => {
      const root = document.createElement('div')
      const target = document.createElement('div')
      target.id = 'targetId5'
      document.body.appendChild(root)
      document.body.appendChild(target)

      const showTeleport = ref(false)
      const disabled = ref(false)
      const phase = ref(0)

      const Step1 = {
        setup() {
          disabled.value = true
          phase.value = 1
          return () => h('div', 'step1')
        },
      }

      const Step2 = {
        setup() {
          showTeleport.value = false
          return () => h('div', 'step2')
        },
      }

      createDOMApp({
        render() {
          return showTeleport.value
            ? [
                h(
                  Teleport,
                  { to: '#targetId5', defer: true, disabled: disabled.value },
                  h('div', 'teleported'),
                ),
                phase.value === 0 ? h(Step1) : h(Step2),
              ]
            : [h('div', 'done')]
        },
      }).mount(root)

      expect(root.innerHTML).toMatchInlineSnapshot(`"<div>done</div>"`)
      expect(target.innerHTML).toBe(``)

      showTeleport.value = true
      await nextTick()

      expect(root.innerHTML).toMatchInlineSnapshot(`"<div>done</div>"`)
      expect(target.innerHTML).toBe(``)
    })

    // #13349
    test('handle deferred teleport updates before and after mount', async () => {
      const root = document.createElement('div')
      document.body.appendChild(root)

      const show = ref(false)
      const data2 = ref('2')
      const data3 = ref('3')

      const Comp = {
        props: {
          modelValue: {},
          modelModifiers: {},
        },
        emits: ['update:modelValue'],
        setup(props: any) {
          const data2 = useModel(props, 'modelValue')
          data2.value = '2+'
          return () => h('span')
        },
      }

      createDOMApp({
        setup() {
          setTimeout(() => (show.value = true), 5)
          setTimeout(() => (data3.value = '3+'), 10)
        },
        render() {
          return h(Fragment, null, [
            h('span', { id: 'targetId001' }),
            show.value
              ? h(Fragment, null, [
                  h(Teleport, { to: '#targetId001', defer: true }, [
                    createTextVNode(String(data3.value)),
                  ]),
                  h(Comp, {
                    modelValue: data2.value,
                    'onUpdate:modelValue': (event: any) =>
                      (data2.value = event),
                  }),
                ])
              : createCommentVNode('v-if'),
          ])
        },
      }).mount(root)

      expect(root.innerHTML).toMatchInlineSnapshot(
        `"<span id="targetId001"></span><!--v-if-->"`,
      )

      await new Promise(r => setTimeout(r, 10))
      expect(root.innerHTML).toMatchInlineSnapshot(
        `"<span id="targetId001">3+</span><!--teleport start--><!--teleport end--><span></span>"`,
      )
    })
  })

  function runSharedTests(deferMode: boolean) {
    const h = (deferMode
      ? (type: any, props: any, ...args: any[]) => {
          if (type === Teleport) {
            props.defer = true
          }
          return originalH(type, props, ...args)
        }
      : originalH) as unknown as typeof originalH

    test('should work', () => {
      const target = nodeOps.createElement('div')
      const root = nodeOps.createElement('div')

      render(
        h(() => [
          h(Teleport, { to: target }, h('div', 'teleported')),
          h('div', 'root'),
        ]),
        root,
      )

      expect(serializeInner(root)).toBe(
        `<!--teleport start--><!--teleport end--><div>root</div>`,
      )
      expect(serializeInner(target)).toBe(`<div>teleported</div>`)
    })

    test('should work with SVG', async () => {
      const root = document.createElement('div')
      const svg = ref()
      const circle = ref()

      const Comp = defineComponent({
        setup() {
          return {
            svg,
            circle,
          }
        },
        template: `
        <svg ref="svg"></svg>
        <teleport :to="svg" v-if="svg">
        <circle ref="circle"></circle>
        </teleport>`,
      })

      domRender(h(Comp), root)

      await nextTick()

      expect(root.innerHTML).toBe(
        `<svg><circle></circle></svg><!--teleport start--><!--teleport end-->`,
      )

      expect(svg.value.namespaceURI).toBe('http://www.w3.org/2000/svg')
      expect(circle.value.namespaceURI).toBe('http://www.w3.org/2000/svg')
    })

    test('should update target', async () => {
      const targetA = nodeOps.createElement('div')
      const targetB = nodeOps.createElement('div')
      const target = ref(targetA)
      const root = nodeOps.createElement('div')

      render(
        h(() => [
          h(Teleport, { to: target.value }, h('div', 'teleported')),
          h('div', 'root'),
        ]),
        root,
      )

      expect(serializeInner(root)).toBe(
        `<!--teleport start--><!--teleport end--><div>root</div>`,
      )
      expect(serializeInner(targetA)).toBe(`<div>teleported</div>`)
      expect(serializeInner(targetB)).toBe(``)

      target.value = targetB
      await nextTick()

      expect(serializeInner(root)).toBe(
        `<!--teleport start--><!--teleport end--><div>root</div>`,
      )
      expect(serializeInner(targetA)).toBe(``)
      expect(serializeInner(targetB)).toBe(`<div>teleported</div>`)
    })

    test('should move targetStart and keep appended children in order after target change', async () => {
      const root = document.createElement('div')
      const targetA = document.createElement('div')
      const targetB = document.createElement('div')
      document.body.append(root, targetA, targetB)

      const target = ref<HTMLElement>(targetA)
      const showB = ref(false)

      domRender(
        h(() =>
          h(
            Teleport,
            { to: target.value },
            showB.value ? [h('div', 'A'), h('div', 'B')] : [h('div', 'A')],
          ),
        ),
        root,
      )
      await nextTick()

      expect(targetA.innerHTML).toBe(`<div>A</div>`)

      target.value = targetB
      await nextTick()

      // targetStart must not be left behind in the old target
      expect(targetA.childNodes.length).toBe(0)
      // targetStart, A, targetAnchor
      expect(targetB.childNodes.length).toBe(3)

      showB.value = true
      await nextTick()

      expect(targetB.innerHTML).toBe(`<div>A</div><div>B</div>`)

      domRender(null, root)
      root.remove()
      targetA.remove()
      targetB.remove()
    })

    test('should not crash when root is replaced after target changed from own container', async () => {
      const root = document.createElement('div')
      const targetB = document.createElement('div')
      document.body.append(root, targetB)

      const target = ref<HTMLElement>(root)
      const swapped = ref(false)

      const Comp = {
        render: () =>
          swapped.value
            ? h('div', 'swapped')
            : [
                h(Teleport, { to: target.value }, [h('div', 'A')]),
                h('div', 'x'),
              ],
      }

      domRender(h(Comp), root)
      await nextTick()

      target.value = targetB
      await nextTick()

      swapped.value = true
      await nextTick()

      expect(root.innerHTML).toBe(`<div>swapped</div>`)
      expect(targetB.childNodes.length).toBe(0)

      domRender(null, root)
      root.remove()
      targetB.remove()
    })

    test('move cached text nodes', async () => {
      document.body.innerHTML = ''
      const root = document.createElement('div')
      document.body.appendChild(root)

      const to = ref('#teleport01')
      const disabled = ref(true)

      const App = defineComponent({
        setup() {
          return { to, disabled, deferMode }
        },
        template: `  
          <div id="teleport01">
            <Teleport :to="to" :defer="deferMode" :disabled="disabled">
              static text
            </Teleport>
          </div>
          <div id="teleport02"></div>
        `,
      })

      domRender(h(App), root)
      await nextTick()

      const target1 = root.querySelector('#teleport01') as HTMLElement
      const target2 = root.querySelector('#teleport02') as HTMLElement
      expect(target1.innerHTML).toBe(
        '<!--teleport start--> static text <!--teleport end-->',
      )
      expect(target2.innerHTML).toBe('')

      to.value = '#teleport02'
      disabled.value = false

      await nextTick()
      expect(target1.innerHTML).toBe('<!--teleport start--><!--teleport end-->')
      expect(target2.innerHTML).toContain('static text')

      domRender(null, root)
      root.remove()
    })

    test('should update children', async () => {
      const target = nodeOps.createElement('div')
      const root = nodeOps.createElement('div')
      const children = ref([h('div', 'teleported')])

      render(
        h(() => h(Teleport, { to: target }, children.value)),
        root,
      )
      expect(serializeInner(target)).toBe(`<div>teleported</div>`)

      children.value = []
      await nextTick()

      expect(serializeInner(target)).toBe(``)

      children.value = [createVNode(Text, null, 'teleported')]
      await nextTick()

      expect(serializeInner(target)).toBe(`teleported`)
    })

    test('should traverse comment node after updating in optimize mode', async () => {
      const target = nodeOps.createElement('div')
      const root = nodeOps.createElement('div')
      const count = ref(0)
      let teleport

      __DEV__ = false
      render(
        h(() => {
          teleport =
            (openBlock(),
            createBlock(Teleport, { to: target }, [
              createCommentVNode('comment in teleport'),
            ]))
          return h('div', null, [
            createTextVNode(toDisplayString(count.value)),
            teleport,
          ])
        }),
        root,
      )
      const commentNode = teleport!.children[0].el
      expect(serializeInner(root)).toBe(`<div>0</div>`)
      expect(serializeInner(target)).toBe(`<!--comment in teleport-->`)
      expect(serialize(commentNode)).toBe(`<!--comment in teleport-->`)

      count.value = 1
      await nextTick()
      __DEV__ = true
      expect(serializeInner(root)).toBe(`<div>1</div>`)
      expect(teleport!.children[0].el).toBe(commentNode)
    })

    test('should remove children when unmounted', () => {
      const target = nodeOps.createElement('div')
      const root = nodeOps.createElement('div')

      function testUnmount(props: any) {
        render(
          h(() => [
            h(Teleport, props, h('div', 'teleported')),
            h('div', 'root'),
          ]),
          root,
        )
        expect(serializeInner(target)).toBe(
          props.disabled ? `` : `<div>teleported</div>`,
        )

        render(null, root)
        expect(serializeInner(target)).toBe('')
        expect(target.children.length).toBe(0)
      }

      testUnmount({ to: target, disabled: false })
      testUnmount({ to: target, disabled: true })
      testUnmount({ to: null, disabled: true })
    })

    // #10747
    test('should unmount correctly when using top level comment in teleport', async () => {
      const target = nodeOps.createElement('div')
      const root = nodeOps.createElement('div')
      const count = ref(0)

      __DEV__ = false
      render(
        h(() => {
          return h('div', null, [
            createTextVNode(toDisplayString(count.value)),
            (openBlock(),
            createBlock(Teleport, { to: target }, [
              createCommentVNode('comment in teleport'),
            ])),
          ])
        }),
        root,
      )

      count.value = 1

      await nextTick()
      __DEV__ = true
      render(null, root)
      expect(root.children.length).toBe(0)
    })

    test('component with multi roots should be removed when unmounted', () => {
      const target = nodeOps.createElement('div')
      const root = nodeOps.createElement('div')

      const Comp = {
        render() {
          return [h('p'), h('p')]
        },
      }

      render(
        h(() => [h(Teleport, { to: target }, h(Comp)), h('div', 'root')]),
        root,
      )
      expect(serializeInner(target)).toBe(`<p></p><p></p>`)

      render(null, root)
      expect(serializeInner(target)).toBe('')
    })

    // #6347
    test('descendent component should be unmounted when teleport is disabled and unmounted', () => {
      const root = nodeOps.createElement('div')

      const CompWithHook = {
        render() {
          return [h('p'), h('p')]
        },
        beforeUnmount: vi.fn(),
        unmounted: vi.fn(),
      }

      render(
        h(() => [h(Teleport, { to: null, disabled: true }, h(CompWithHook))]),
        root,
      )
      expect(CompWithHook.beforeUnmount).toBeCalledTimes(0)
      expect(CompWithHook.unmounted).toBeCalledTimes(0)

      render(null, root)

      expect(CompWithHook.beforeUnmount).toBeCalledTimes(1)
      expect(CompWithHook.unmounted).toBeCalledTimes(1)
    })

    test('multiple teleport with same target', () => {
      const target = nodeOps.createElement('div')
      const root = nodeOps.createElement('div')

      render(
        h('div', [
          h(Teleport, { to: target }, h('div', 'one')),
          h(Teleport, { to: target }, 'two'),
        ]),
        root,
      )

      expect(serializeInner(root)).toBe(
        `<div><!--teleport start--><!--teleport end--><!--teleport start--><!--teleport end--></div>`,
      )
      expect(serializeInner(target)).toBe(`<div>one</div>two`)

      // update existing content
      render(
        h('div', [
          h(Teleport, { to: target }, [h('div', 'one'), h('div', 'two')]),
          h(Teleport, { to: target }, 'three'),
        ]),
        root,
      )
      expect(serializeInner(target)).toBe(`<div>one</div><div>two</div>three`)

      // toggling
      render(h('div', [null, h(Teleport, { to: target }, 'three')]), root)
      expect(serializeInner(root)).toBe(
        `<div><!----><!--teleport start--><!--teleport end--></div>`,
      )
      expect(serializeInner(target)).toBe(`three`)

      // toggle back
      render(
        h('div', [
          h(Teleport, { to: target }, [h('div', 'one'), h('div', 'two')]),
          h(Teleport, { to: target }, 'three'),
        ]),
        root,
      )
      expect(serializeInner(root)).toBe(
        `<div><!--teleport start--><!--teleport end--><!--teleport start--><!--teleport end--></div>`,
      )
      // should append
      expect(serializeInner(target)).toBe(`three<div>one</div><div>two</div>`)

      // toggle the other teleport
      render(
        h('div', [
          h(Teleport, { to: target }, [h('div', 'one'), h('div', 'two')]),
          null,
        ]),
        root,
      )
      expect(serializeInner(root)).toBe(
        `<div><!--teleport start--><!--teleport end--><!----></div>`,
      )
      expect(serializeInner(target)).toBe(`<div>one</div><div>two</div>`)
    })

    test('should work when using template ref as target', async () => {
      const root = nodeOps.createElement('div')
      const target = ref(null)
      const disabled = ref(true)

      const App = {
        setup() {
          return () =>
            h(Fragment, [
              h('div', { ref: target }),
              h(
                Teleport,
                { to: target.value, disabled: disabled.value },
                h('div', 'teleported'),
              ),
            ])
        },
      }
      render(h(App), root)
      expect(serializeInner(root)).toBe(
        `<div></div><!--teleport start--><div>teleported</div><!--teleport end-->`,
      )

      disabled.value = false
      await nextTick()
      expect(serializeInner(root)).toBe(
        `<div><div>teleported</div></div><!--teleport start--><!--teleport end-->`,
      )
    })

    test('disabled', () => {
      const target = nodeOps.createElement('div')
      const root = nodeOps.createElement('div')

      const renderWithDisabled = (disabled: boolean) => {
        return h(Fragment, [
          h(Teleport, { to: target, disabled }, h('div', 'teleported')),
          h('div', 'root'),
        ])
      }

      render(renderWithDisabled(false), root)
      expect(serializeInner(root)).toBe(
        `<!--teleport start--><!--teleport end--><div>root</div>`,
      )
      expect(serializeInner(target)).toBe(`<div>teleported</div>`)

      render(renderWithDisabled(true), root)
      expect(serializeInner(root)).toBe(
        `<!--teleport start--><div>teleported</div><!--teleport end--><div>root</div>`,
      )
      expect(serializeInner(target)).toBe(``)

      // toggle back
      render(renderWithDisabled(false), root)
      expect(serializeInner(root)).toBe(
        `<!--teleport start--><!--teleport end--><div>root</div>`,
      )
      expect(serializeInner(target)).toBe(`<div>teleported</div>`)
    })

    test('moving teleport while enabled', () => {
      const target = nodeOps.createElement('div')
      const root = nodeOps.createElement('div')

      render(
        h(Fragment, [
          h(Teleport, { to: target }, h('div', 'teleported')),
          h('div', 'root'),
        ]),
        root,
      )
      expect(serializeInner(root)).toBe(
        `<!--teleport start--><!--teleport end--><div>root</div>`,
      )
      expect(serializeInner(target)).toBe(`<div>teleported</div>`)

      render(
        h(Fragment, [
          h('div', 'root'),
          h(Teleport, { to: target }, h('div', 'teleported')),
        ]),
        root,
      )
      expect(serializeInner(root)).toBe(
        `<div>root</div><!--teleport start--><!--teleport end-->`,
      )
      expect(serializeInner(target)).toBe(`<div>teleported</div>`)

      render(
        h(Fragment, [
          h(Teleport, { to: target }, h('div', 'teleported')),
          h('div', 'root'),
        ]),
        root,
      )
      expect(serializeInner(root)).toBe(
        `<!--teleport start--><!--teleport end--><div>root</div>`,
      )
      expect(serializeInner(target)).toBe(`<div>teleported</div>`)
    })

    test('moving teleport while disabled', () => {
      const target = nodeOps.createElement('div')
      const root = nodeOps.createElement('div')

      render(
        h(Fragment, [
          h(Teleport, { to: target, disabled: true }, h('div', 'teleported')),
          h('div', 'root'),
        ]),
        root,
      )
      expect(serializeInner(root)).toBe(
        `<!--teleport start--><div>teleported</div><!--teleport end--><div>root</div>`,
      )
      expect(serializeInner(target)).toBe('')

      render(
        h(Fragment, [
          h('div', 'root'),
          h(Teleport, { to: target, disabled: true }, h('div', 'teleported')),
        ]),
        root,
      )
      expect(serializeInner(root)).toBe(
        `<div>root</div><!--teleport start--><div>teleported</div><!--teleport end-->`,
      )
      expect(serializeInner(target)).toBe('')

      render(
        h(Fragment, [
          h(Teleport, { to: target, disabled: true }, h('div', 'teleported')),
          h('div', 'root'),
        ]),
        root,
      )
      expect(serializeInner(root)).toBe(
        `<!--teleport start--><div>teleported</div><!--teleport end--><div>root</div>`,
      )
      expect(serializeInner(target)).toBe('')
    })

    test('should work with block tree', async () => {
      const target = nodeOps.createElement('div')
      const root = nodeOps.createElement('div')
      const disabled = ref(false)

      const App = {
        setup() {
          return {
            target: markRaw(target),
            disabled,
          }
        },
        render: compile(`
        <teleport :to="target" :disabled="disabled">
          <div>teleported</div><span>{{ disabled }}</span><span v-if="disabled"/>
        </teleport>
        <div>root</div>
        `),
      }
      render(h(App), root)
      expect(serializeInner(root)).toBe(
        `<!--teleport start--><!--teleport end--><div>root</div>`,
      )
      expect(serializeInner(target)).toBe(
        `<div>teleported</div><span>false</span><!--v-if-->`,
      )

      disabled.value = true
      await nextTick()
      expect(serializeInner(root)).toBe(
        `<!--teleport start--><div>teleported</div><span>true</span><span></span><!--teleport end--><div>root</div>`,
      )
      expect(serializeInner(target)).toBe(``)

      // toggle back
      disabled.value = false
      await nextTick()
      expect(serializeInner(root)).toBe(
        `<!--teleport start--><!--teleport end--><div>root</div>`,
      )
      expect(serializeInner(target)).toBe(
        `<div>teleported</div><span>false</span><!--v-if-->`,
      )
    })

    // #3497
    test(`the dir hooks of the Teleport's children should be called correctly`, async () => {
      const target = nodeOps.createElement('div')
      const root = nodeOps.createElement('div')
      const toggle = ref(true)
      const dir = {
        mounted: vi.fn(),
        unmounted: vi.fn(),
      }

      const app = createApp({
        setup() {
          return () => {
            return toggle.value
              ? h(Teleport, { to: target }, [
                  withDirectives(h('div', ['foo']), [[dir]]),
                ])
              : null
          }
        },
      })
      app.mount(root)

      expect(serializeInner(root)).toBe(
        `<!--teleport start--><!--teleport end-->`,
      )
      expect(serializeInner(target)).toBe(`<div>foo</div>`)
      await nextTick()
      expect(dir.mounted).toHaveBeenCalledTimes(1)
      expect(dir.unmounted).toHaveBeenCalledTimes(0)

      toggle.value = false
      await nextTick()
      expect(serializeInner(root)).toBe(`<!---->`)
      expect(serializeInner(target)).toBe(``)
      expect(dir.mounted).toHaveBeenCalledTimes(1)
      expect(dir.unmounted).toHaveBeenCalledTimes(1)
    })

    test('should use a target changed in the same patch that disables Teleport', () => {
      const root = nodeOps.createElement('div')
      const targetA = nodeOps.createElement('div')
      const targetB = nodeOps.createElement('div')
      const input = h('input')

      render(h(Teleport, { to: targetA }, [input]), root)
      expect(input.el!.parentNode).toBe(targetA)

      const props = { to: targetB, disabled: true }
      render(h(Teleport, props, [h('input')]), root)
      expect(input.el!.parentNode).toBe(root)
      expect(props.to).toBe(targetB)

      render(h(Teleport, { to: targetB }, [h('input')]), root)
      expect(input.el!.parentNode).toBe(targetB)
      expect(targetA.children).toHaveLength(0)

      render(null, root)
      expect(targetB.children).toHaveLength(0)
    })

    test('should keep its position when re-enabled at the original target', () => {
      const root = nodeOps.createElement('div')
      const target = nodeOps.createElement('div')
      const other = nodeOps.createElement('div')
      const view = (disabled: boolean) =>
        h(Fragment, [
          h(Teleport, { to: disabled ? other : target, disabled }, [
            h('div', 'first'),
          ]),
          h(Teleport, { to: target }, [h('div', 'second')]),
        ])

      render(view(false), root)
      expect(serializeInner(target)).toBe('<div>first</div><div>second</div>')
      render(view(true), root)
      expect(serializeInner(target)).toBe('<div>second</div>')
      render(view(false), root)
      expect(serializeInner(target)).toBe('<div>first</div><div>second</div>')
    })

    test('should use the held target when its selector no longer matches on re-enable', () => {
      const root = document.createElement('div')
      const target = document.createElement('div')
      target.id = 'held-teleport-target'
      document.body.appendChild(target)
      const view = (disabled: boolean, prepend = false) =>
        h(Teleport, { to: '#held-teleport-target', disabled }, [
          ...(prepend ? [h('span', { key: 'first' }, 'first')] : []),
          h('span', { key: 'last' }, 'last'),
        ])

      try {
        domRender(view(false), root)
        domRender(view(true), root)
        target.removeAttribute('id')
        domRender(view(false), root)
        expect('Failed to locate Teleport target').toHaveBeenWarned()
        expect('Invalid Teleport target on update').toHaveBeenWarned()
        // A subsequent keyed insertion must use the same container as its anchor.
        domRender(view(false, true), root)
        expect(target.innerHTML).toBe('<span>first</span><span>last</span>')
        expect(root.innerHTML).toBe('<!--teleport start--><!--teleport end-->')
      } finally {
        domRender(null, root)
        target.remove()
      }
    })

    // #7835
    test(`ensure that target changes when disabled are updated correctly when enabled`, async () => {
      const root = nodeOps.createElement('div')
      const target1 = nodeOps.createElement('div')
      const target2 = nodeOps.createElement('div')
      const target3 = nodeOps.createElement('div')
      const target = ref(target1)
      const disabled = ref(true)

      const App = {
        setup() {
          return () =>
            h(Fragment, [
              h(
                Teleport,
                { to: target.value, disabled: disabled.value },
                h('div', 'teleported'),
              ),
            ])
        },
      }
      render(h(App), root)
      disabled.value = false
      await nextTick()
      expect(serializeInner(target1)).toBe(`<div>teleported</div>`)
      expect(serializeInner(target2)).toBe(``)
      expect(serializeInner(target3)).toBe(``)

      disabled.value = true
      await nextTick()
      target.value = target2
      await nextTick()
      expect(serializeInner(target1)).toBe(``)
      expect(serializeInner(target2)).toBe(``)
      expect(serializeInner(target3)).toBe(``)

      target.value = target3
      await nextTick()
      expect(serializeInner(target1)).toBe(``)
      expect(serializeInner(target2)).toBe(``)
      expect(serializeInner(target3)).toBe(``)

      disabled.value = false
      await nextTick()
      expect(serializeInner(target1)).toBe(``)
      expect(serializeInner(target2)).toBe(``)
      expect(serializeInner(target3)).toBe(`<div>teleported</div>`)
    })

    //#9071
    test('toggle sibling node inside target node', async () => {
      const root = document.createElement('div')
      const show = ref(false)
      const App = defineComponent({
        setup() {
          return () => {
            return show.value
              ? h(Teleport, { to: root }, [h('div', 'teleported')])
              : h('div', 'foo')
          }
        },
      })

      domRender(h(App), root)
      expect(root.innerHTML).toBe('<div>foo</div>')

      show.value = true
      await nextTick()

      expect(root.innerHTML).toBe(
        '<!--teleport start--><!--teleport end--><div>teleported</div>',
      )

      show.value = false
      await nextTick()

      expect(root.innerHTML).toBe('<div>foo</div>')
    })

    test('unmount previous sibling node inside target node', async () => {
      const root = document.createElement('div')
      const parentShow = ref(false)
      const childShow = ref(true)

      const Comp = {
        setup() {
          return () => h(Teleport, { to: root }, [h('div', 'foo')])
        },
      }

      const App = defineComponent({
        setup() {
          return () => {
            return parentShow.value
              ? h(Fragment, { key: 0 }, [
                  childShow.value ? h(Comp) : createCommentVNode('v-if'),
                ])
              : createCommentVNode('v-if')
          }
        },
      })

      domRender(h(App), root)
      expect(root.innerHTML).toBe('<!--v-if-->')

      parentShow.value = true
      await nextTick()
      expect(root.innerHTML).toBe(
        '<!--teleport start--><!--teleport end--><div>foo</div>',
      )

      parentShow.value = false
      await nextTick()
      expect(root.innerHTML).toBe('<!--v-if-->')
    })

    test('replace sibling node before multiple teleports inside target node', async () => {
      const root = document.createElement('div')
      const show = ref(true)
      const open = ref(false)
      const App = {
        render: () =>
          show.value
            ? h(
                'p',
                open.value
                  ? [
                      h(Teleport, { to: root }, [h('div', 'one')]),
                      h(Teleport, { to: root }, [h('div', 'two')]),
                    ]
                  : [],
              )
            : h('div', 'replaced'),
      }

      domRender(h(App), root)
      open.value = true
      await nextTick()
      expect(root.innerHTML).toBe(
        '<p><!--teleport start--><!--teleport end-->' +
          '<!--teleport start--><!--teleport end--></p>' +
          '<div>one</div><div>two</div>',
      )

      show.value = false
      await nextTick()
      expect(root.innerHTML).toBe('<div>replaced</div>')
    })

    test('replace sibling node when another teleport comes first inside target node', async () => {
      const root = document.createElement('div')
      const show = ref(true)
      const open = ref(false)
      const App = {
        render: () =>
          show.value
            ? h(
                'p',
                open.value
                  ? [h(Teleport, { to: root }, [h('div', 'own')])]
                  : [],
              )
            : h('div', 'replaced'),
      }

      domRender(h(App), root)
      // stays mounted when the content of App is replaced
      domRender(
        h(Teleport, { to: root }, [h('div', 'other')]),
        document.createElement('div'),
      )
      open.value = true
      await nextTick()
      expect(root.innerHTML).toBe(
        '<p><!--teleport start--><!--teleport end--></p>' +
          '<div>other</div><div>own</div>',
      )

      show.value = false
      await nextTick()
      expect(root.innerHTML).toBe('<div>other</div><div>replaced</div>')
    })

    test('skip unmount children if teleport not disabled & target missing', async () => {
      const root = document.createElement('div')
      const childShow = ref(true)

      const Comp = {
        setup() {
          return () => h(Teleport, { to: null }, [h('div', 'foo')])
        },
      }

      const App = defineComponent({
        setup() {
          return () => {
            return h(Fragment, { key: 0 }, [
              childShow.value ? h(Comp) : createCommentVNode('v-if'),
            ])
          }
        },
      })

      domRender(h(App), root)
      expect('Invalid Teleport target: null').toHaveBeenWarned()
      expect('Invalid Teleport target on mount').toHaveBeenWarned()
      expect(root.innerHTML).toBe('<!--teleport start--><!--teleport end-->')

      childShow.value = false
      await nextTick()
      expect(root.innerHTML).toBe('<!--v-if-->')
    })

    test('unmount mounted children after target becomes missing', async () => {
      const root = document.createElement('div')
      const target = document.createElement('div')
      const teleportTarget = ref<Element | null>(target)
      const childShow = ref(true)

      const Comp = {
        setup() {
          return () =>
            h(Teleport, { to: teleportTarget.value }, [h('div', 'foo')])
        },
      }

      const App = defineComponent({
        setup() {
          return () => {
            return h(Fragment, { key: 0 }, [
              childShow.value ? h(Comp) : createCommentVNode('v-if'),
            ])
          }
        },
      })

      domRender(h(App), root)
      expect(root.innerHTML).toBe('<!--teleport start--><!--teleport end-->')
      expect(target.innerHTML).toBe('<div>foo</div>')

      teleportTarget.value = null
      await nextTick()
      expect('Invalid Teleport target: null').toHaveBeenWarned()
      expect('Invalid Teleport target on update').toHaveBeenWarned()
      expect(target.innerHTML).toBe('<div>foo</div>')

      childShow.value = false
      await nextTick()
      expect(root.innerHTML).toBe('<!--v-if-->')
      expect(target.innerHTML).toBe('')
      expect(target.childNodes.length).toBe(0)
    })

    test('accessing template refs inside teleport', async () => {
      const target = nodeOps.createElement('div')
      const tRef = ref()
      let tRefInMounted

      render(
        h({
          render: () => [
            h(Teleport, { to: target }, h('div', { ref: tRef }, 'teleported')),
            h('div', 'root'),
          ],
          mounted() {
            tRefInMounted = tRef.value
          },
        }),
        nodeOps.createElement('div'),
      )

      // children[0] is the start anchor
      expect(tRefInMounted).toBe(target.children[1])
    })
  }

  test('handle update and hmr rerender', async () => {
    const target = document.createElement('div')
    const root = document.createElement('div')

    const Comp = {
      setup() {
        const cls = ref('foo')
        onMounted(() => {
          // trigger update
          cls.value = 'bar'
        })
        return { cls, target }
      },
      template: `
        <Teleport :to="target">
          <div :class="cls">
            <div>
              <slot></slot>
            </div>
          </div>
        </Teleport>
      `,
    }

    const appId = 'test-app-id'
    const App = {
      __hmrId: appId,
      components: { Comp },
      render() {
        return originalH(Comp, null, { default: () => originalH('div', 'foo') })
      },
    }
    createRecord(appId, App)

    domRender(originalH(App), root)
    expect(target.innerHTML).toBe(
      '<div class="foo"><div><div>foo</div></div></div>',
    )
    await nextTick()
    expect(target.innerHTML).toBe(
      '<div class="bar"><div><div>foo</div></div></div>',
    )

    rerender(appId, () =>
      originalH(Comp, null, { default: () => originalH('div', 'bar') }),
    )
    await nextTick()
    expect(target.innerHTML).toBe(
      '<div class="bar"><div><div>bar</div></div></div>',
    )
  })
})
