import path from 'node:path'
import { setupPuppeteer } from './e2eUtils'

const { page, click, isChecked } = setupPuppeteer()
import { nextTick } from 'vue'

beforeEach(async () => {
  await page().addScriptTag({
    path: path.resolve(__dirname, '../../dist/vue.global.js'),
  })
  await page().setContent(`<div id="app"></div>`)
})

// #12144
test('checkbox click with v-model', async () => {
  await page().evaluate(() => {
    const { createApp } = (window as any).Vue
    createApp({
      template: `
      <label>
        <input 
          id="first"
          type="checkbox"
          v-model="first"/>
        First
      </label>
      <br>  
      <label>
        <input
          id="second"
          type="checkbox"
          v-model="second"      
          @click="secondClick"/>    
          Second
      </label> 
        `,
      data() {
        return {
          first: true,
          second: false,
        }
      },
      methods: {
        secondClick(this: any) {
          this.first = false
        },
      },
    }).mount('#app')
  })

  expect(await isChecked('#first')).toBe(true)
  expect(await isChecked('#second')).toBe(false)
  await click('#second')
  await nextTick()
  expect(await isChecked('#first')).toBe(false)
  expect(await isChecked('#second')).toBe(true)
})

// #15210: verify native value sanitization in a real browser.
test.each<[string, string, string, string | number]>([
  ['number', '1', '2.5', 2.5],
  ['range', '25', '75', '75'],
  ['color', '#112233', '#aabbcc', '#aabbcc'],
  ['date', '2026-01-01', '2026-02-02', '2026-02-02'],
  [
    'datetime-local',
    '2026-01-01T12:00',
    '2026-02-02T13:30',
    '2026-02-02T13:30',
  ],
  ['month', '2026-01', '2026-02', '2026-02'],
  ['time', '12:00', '13:30', '13:30'],
  ['week', '2026-W01', '2026-W02', '2026-W02'],
])(
  'preserves %s input entered before hydration',
  async (type, initial, entered, expected) => {
    const result = await page().evaluate(
      async ({ type, initial, entered }) => {
        const { createSSRApp, nextTick, ref } = (window as any).Vue
        const container = document.querySelector('#app')!
        container.innerHTML = `<input type="${type}" value="${initial}">`
        const input = container.firstChild as HTMLInputElement
        input.value = entered
        const value = ref(initial)
        const app = createSSRApp({
          setup: () => ({ value }),
          template: `<input type="${type}" v-model="value">`,
        })
        app.mount(container)
        await nextTick()
        const result = { value: input.value, model: value.value }
        app.unmount()
        return result
      },
      { type, initial, entered },
    )

    expect(result).toEqual({ value: entered, model: expected })
  },
)

// Constraint updates can clamp live range values during hydration.
test.each<[string, number, number, string, string, string, string]>([
  ['min', 0, 60, '25', '80', '75', '75'],
  ['max', 100, 40, '75', '20', '30', '30'],
  ['min', 0, 60, '25', '80', '30', '60'],
  ['max', 100, 40, '75', '20', '70', '40'],
])(
  'detects edits before patching range %s (%s -> %s, values: %s/%s/%s/%s)',
  async (constraint, server, client, initial, model, entered, clamped) => {
    for (const edited of [false, true]) {
      const result = await page().evaluate(
        async args => {
          const {
            constraint,
            server,
            client,
            initial,
            model,
            entered,
            edited,
          } = args
          const { createSSRApp, nextTick, ref } = (window as any).Vue
          const container = document.querySelector('#app')!
          container.innerHTML = `<input type="range" ${constraint}="${server}" step="1" value="${initial}">`
          const input = container.firstChild as HTMLInputElement
          if (edited) input.value = entered
          const value = ref(model)
          const limit = ref(client)
          const app = createSSRApp({
            setup: () => ({ value, limit }),
            template: `<input type="range" :${constraint}="limit" step="1" v-model="value">`,
          })
          app.mount(container)
          await nextTick()
          const result = { value: input.value, model: value.value }
          app.unmount()
          return result
        },
        { constraint, server, client, initial, model, entered, edited },
      )
      expect(result).toEqual({
        value: edited ? clamped : model,
        model: edited ? clamped : model,
      })
    }
  },
)
