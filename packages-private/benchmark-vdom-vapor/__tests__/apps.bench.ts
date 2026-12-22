import { beforeAll, describe, expect } from 'vite-plus/test'
import * as Vue from 'vue'
import type { Workload } from '@vue/runtime-vapor/__tests__/bench/component.fixtures'
import { compare, modes } from './compare'

for (const name of ['cart', 'todo']) {
  describe(`${name} SFC`, async () => {
    const cart = name === 'cart'
    const count = cart ? 500 : 200
    const todos = JSON.stringify(
      Array.from({ length: count }, (_, id) => ({
        id,
        text: 'Task ' + id,
        done: id % 2 === 1,
      })),
    )
    const apps = await Promise.all(
      modes.map(async mode => {
        const { default: App } = await import(
          /* @vite-ignore */ `/dist/${mode}/${name}.js`
        )
        const createApp = mode === 'Vapor' ? Vue.createVaporApp : Vue.createApp
        const props = cart
          ? {
              items: Array.from({ length: count }, (_, id) => ({
                id,
                name: 'Product ' + id,
                price: id + 10,
              })),
            }
          : null
        const host = document.createElement('div')
        let app: Vue.App | undefined
        async function mount() {
          app = createApp(App, props)
          app.mount(host)
          await Vue.nextTick()
        }
        function unmount() {
          app!.unmount()
          app = undefined
        }
        const updates: Workload['updates'] = {}
        function interaction(
          label: string,
          selector: string,
          check: () => void,
        ) {
          let target: HTMLElement
          updates[label] = {
            async beforeEach() {
              await mount()
              expect(host.querySelectorAll('li')).toHaveLength(count)
              target = host.querySelector<HTMLElement>(selector)!
            },
            async run() {
              if (target instanceof HTMLSelectElement) {
                target.value = 'done'
                target.dispatchEvent(new Event('change', { bubbles: true }))
              } else {
                target.click()
              }
              await Vue.nextTick()
            },
            afterEach() {
              check()
              unmount()
              if (!cart) localStorage.setItem('todos', todos)
            },
          }
        }
        if (cart) {
          interaction('increment quantity', '.increment', () => {
            expect(host.querySelector('li output')!.textContent).toBe(
              'USD 20.00',
            )
          })
          interaction('change currency', 'section > button', () => {
            expect(
              host.querySelector('li:last-child output')!.textContent,
            ).toBe('EUR 458.10')
          })
          interaction('remove item', '.remove', () => {
            expect(host.querySelectorAll('li')).toHaveLength(count - 1)
            expect(host.querySelector('li span')!.textContent).toBe('Product 1')
          })
        } else {
          interaction('toggle task', 'li input', () => {
            expect(host.querySelector('li')!.classList.contains('done')).toBe(
              true,
            )
            expect(host.querySelector('footer')!.textContent).toContain(
              '99 items left',
            )
          })
          interaction('filter completed', 'select', () => {
            expect(host.querySelectorAll('li')).toHaveLength(count / 2)
            expect(host.querySelector('li label')!.textContent).toBe('Task 1')
          })
          interaction('switch theme', 'header button', () => {
            expect(host.querySelector('li')!.style.color).toBe(
              'rgb(238, 238, 238)',
            )
          })
        }
        return { host, count, mount, unmount, updates }
      }),
    )
    beforeAll(() => {
      const title = document.title
      const saved = localStorage.getItem('todos')
      if (!cart) localStorage.setItem('todos', todos)
      for (const { host } of apps) document.body.appendChild(host)
      return () => {
        for (const { host } of apps) host.remove()
        if (!cart) {
          document.title = title
          if (saved === null) localStorage.removeItem('todos')
          else localStorage.setItem('todos', saved)
        }
      }
    })
    compare(apps[0], apps[1])
  })
}
