import { expect } from 'vite-plus/test'
import { BindingTypes, compile as compileDOM } from '@vue/compiler-dom'
import { compile as compileVapor } from '@vue/compiler-vapor'
import * as Vue from 'vue'
import { type Workload, component } from './component.fixtures'

const { nextTick, shallowRef, useModel, watchEffect } = Vue

type DirectiveFixtureName =
  | 'vModelInput'
  | 'vModelComp'
  | 'customDirEl'
  | 'customDirComp'

export const directiveFixtureNames: DirectiveFixtureName[] = [
  'vModelInput',
  'vModelComp',
  'customDirEl',
  'customDirComp',
]

function createModelChild(isVapor: boolean) {
  const props = { modelValue: {}, modelModifiers: {} }
  const emits = ['update:modelValue']
  const bindingMetadata: Record<string, BindingTypes> = {
    modelValue: BindingTypes.PROPS,
    model: BindingTypes.SETUP_REF,
  }
  const compile = isVapor ? compileVapor : compileDOM
  const { preamble, code } = compile('<i>{{ model }}</i>', {
    mode: 'module',
    prefixIdentifiers: true,
    inline: true,
    hoistStatic: true,
    cacheHandlers: true,
    isProd: true,
    bindingMetadata,
  })
  const imports = preamble
    .replace(/\bimport {/g, 'const {')
    .replace(/ as _/g, ': _')
    .replace(/} from ['"]vue['"];?/g, '} = Vue;')
  const body = isVapor ? code : 'return ' + code
  const setup = new Function(
    'Vue',
    'useModel',
    `${imports}\nreturn function setup(__props) {\nconst model = useModel(__props, "modelValue")\n${body}\n}`,
  )(Vue, useModel)
  return { __vapor: isVapor, props, emits, setup }
}

export function createDirectiveFixture(
  name: DirectiveFixtureName,
  mode: 'VDOM' | 'Vapor',
): Workload {
  const count = 2000
  const original = Array.from({ length: count }, (_, id) => ({
    id,
    title: 'task ' + id,
  }))
  const rows = shallowRef(original)
  const isVapor = mode === 'Vapor'

  const vMark = isVapor
    ? (el: HTMLElement, value?: () => string) => {
        watchEffect(() => {
          el.dataset.mark = value!()
        })
      }
    : (el: HTMLElement, binding: { value: string }) => {
        el.dataset.mark = binding.value
      }

  let template: string
  const scope: Record<string, unknown> = { rows }
  if (name === 'vModelInput') {
    template =
      '<main><input v-for="row in rows" :key="row.id" v-model="row.title" /></main>'
  } else if (name === 'vModelComp') {
    scope.Child = createModelChild(isVapor)
    template =
      '<main><Child v-for="row in rows" :key="row.id" v-model="row.title" /></main>'
  } else if (name === 'customDirEl') {
    scope.vMark = vMark
    template =
      '<main><i v-for="row in rows" :key="row.id" v-mark="row.title">{{ row.title }}</i></main>'
  } else {
    scope.Child = component(isVapor, '<i>{{ a }}</i>', ['a'])
    scope.vMark = vMark
    template =
      '<main><Child v-for="row in rows" :key="row.id" v-mark="row.title" :a="row.title" /></main>'
  }

  const App = component(isVapor, template, [], scope)
  const createApp = isVapor ? Vue.createVaporApp : Vue.createApp
  const host = document.createElement('div')
  let app: Vue.App | undefined

  function mount() {
    app = createApp(App)
    app.mount(host)
  }
  function unmount() {
    app!.unmount()
    app = undefined
  }
  function reset() {
    unmount()
    rows.value = original
  }
  function check(el: HTMLElement, value: string) {
    if (name === 'vModelInput') {
      expect((el as HTMLInputElement).value).toBe(value)
    } else if (name === 'vModelComp') {
      expect(el.textContent).toBe(value)
    } else {
      expect(el.textContent).toBe(value)
      expect(el.dataset.mark).toBe(value)
    }
  }

  const updates: Workload['updates'] = {}
  for (const step of [10, 1]) {
    const changed = original.map((item, i) =>
      i % step === 0 ? { ...item, title: 'new ' + i } : item,
    )
    let first: HTMLElement
    updates[`update ${100 / step}%`] = {
      beforeEach() {
        mount()
        first = host.firstElementChild!.firstElementChild as HTMLElement
      },
      async run() {
        rows.value = changed
        await nextTick()
      },
      afterEach() {
        const items = host.firstElementChild!.children
        expect(items.length).toBe(count)
        expect(items[0]).toBe(first)
        check(first, 'new 0')
        check(items[count - 1] as HTMLElement, changed[count - 1].title)
        reset()
      },
    }
  }

  return { mount, unmount, updates, count }
}
