import { expect } from 'vite-plus/test'
import { BindingTypes, compile as compileDOM } from '@vue/compiler-dom'
import { compile as compileVapor } from '@vue/compiler-vapor'
import * as Vue from 'vue'
import { type Workload, component } from './component.fixtures'

const { nextTick, shallowRef, useModel, watchEffect } = Vue

type DirectiveFixtureName =
  | 'vModelForm'
  | 'vModelComp'
  | 'customDirEl'
  | 'customDirComp'

export const directiveFixtureNames: DirectiveFixtureName[] = [
  'vModelForm',
  'vModelComp',
  'customDirEl',
  'customDirComp',
]

function createModelField(isVapor: boolean) {
  const props = {
    modelValue: String,
    modelModifiers: Object,
    label: String,
    hint: String,
  }
  const emits = ['update:modelValue']
  const bindingMetadata: Record<string, BindingTypes> = {
    modelValue: BindingTypes.PROPS,
    label: BindingTypes.PROPS,
    hint: BindingTypes.PROPS,
    model: BindingTypes.SETUP_REF,
  }
  const compile = isVapor ? compileVapor : compileDOM
  const { preamble, code } = compile(
    '<div class="form-field"><label class="field-label">{{ label }}</label><input class="field-input" v-model="model" /><small class="field-hint">{{ hint }}</small></div>',
    {
      mode: 'module',
      prefixIdentifiers: true,
      inline: true,
      hoistStatic: true,
      cacheHandlers: true,
      isProd: true,
      bindingMetadata,
    },
  )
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
  const count = 500
  const makeOriginal = () =>
    Array.from({ length: count }, (_, id) => ({
      id,
      fieldId: 'field-' + id,
      label: 'Setting ' + id,
      title: 'task ' + id,
      placeholder: 'Enter value ' + id,
      hint: 'Helper note #' + id,
      done: id % 2 === 0,
      meta: 'Owner ' + (id % 20),
      status: id % 2 === 0 ? 'Active' : 'Draft',
      url: '/items/' + id,
    }))
  let original = makeOriginal()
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
  if (name === 'vModelForm') {
    template =
      '<form class="settings"><div v-for="row in rows" :key="row.id" class="field-row"><label class="label" :for="row.fieldId">{{ row.label }}</label><input :id="row.fieldId" class="input" v-model="row.title" :placeholder="row.placeholder" /><label class="toggle"><input class="check" type="checkbox" v-model="row.done" /><span>Enabled</span></label><span class="hint">{{ row.hint }}</span></div></form>'
  } else if (name === 'vModelComp') {
    scope.FormField = createModelField(isVapor)
    template =
      '<form class="settings"><FormField v-for="row in rows" :key="row.id" v-model="row.title" :label="row.label" :hint="row.hint" /></form>'
  } else if (name === 'customDirEl') {
    scope.vMark = vMark
    template =
      '<div class="list"><div v-for="row in rows" :key="row.id" class="item-row"><span class="id">#{{ row.id }}</span><strong class="title" v-mark="row.title">{{ row.title }}</strong><span class="meta">{{ row.meta }}</span><span class="badge">{{ row.status }}</span><a class="action" :href="row.url">Open</a></div></div>'
  } else {
    scope.ItemCard = component(
      isVapor,
      '<article class="item-card"><header class="card-head"><strong class="title">{{ title }}</strong><span class="badge">{{ status }}</span></header><p class="meta">{{ meta }}</p></article>',
      ['title', 'meta', 'status'],
    )
    scope.vMark = vMark
    template =
      '<div class="list"><ItemCard v-for="row in rows" :key="row.id" v-mark="row.title" :title="row.title" :meta="row.meta" :status="row.status" /></div>'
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
    original = makeOriginal()
    rows.value = original
  }
  function check(el: HTMLElement, value: string, done?: boolean) {
    if (name === 'vModelForm') {
      expect(el.querySelector<HTMLInputElement>('.input')!.value).toBe(value)
      if (done !== undefined) {
        expect(el.querySelector<HTMLInputElement>('.check')!.checked).toBe(done)
      }
    } else if (name === 'vModelComp') {
      expect(el.querySelector<HTMLInputElement>('.field-input')!.value).toBe(
        value,
      )
    } else if (name === 'customDirEl') {
      const title = el.querySelector<HTMLElement>('.title')!
      expect(title.textContent).toBe(value)
      expect(title.dataset.mark).toBe(value)
    } else {
      expect(el.querySelector('.title')!.textContent).toBe(value)
      expect(el.dataset.mark).toBe(value)
    }
  }

  const updates: Workload['updates'] = {}
  for (const step of [10, 1]) {
    let first: HTMLElement
    let changed: typeof original
    updates[`update ${100 / step}%`] = {
      beforeEach() {
        changed = original.map((item, i) =>
          i % step === 0
            ? { ...item, title: 'new ' + i, done: !item.done }
            : item,
        )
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
        check(first, 'new 0', changed[0].done)
        check(
          items[count - 1] as HTMLElement,
          changed[count - 1].title,
          changed[count - 1].done,
        )
        reset()
      },
    }
  }

  if (name === 'vModelForm' || name === 'vModelComp') {
    const selector = name === 'vModelForm' ? '.input' : '.field-input'
    let inputs: HTMLInputElement[]
    updates['user input 10%'] = {
      beforeEach() {
        mount()
        inputs = Array.from(host.querySelectorAll<HTMLInputElement>(selector))
      },
      async run() {
        for (let i = 0; i < count; i += 10) {
          inputs[i].value = 'typed ' + i
          inputs[i].dispatchEvent(new Event('input', { bubbles: true }))
        }
        await nextTick()
      },
      afterEach() {
        expect(rows.value[0].title).toBe('typed 0')
        expect(rows.value[10].title).toBe('typed 10')
        expect(rows.value[1].title).toBe('task 1')
        reset()
      },
    }
  }

  return { mount, unmount, updates, count }
}
