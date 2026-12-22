import { test } from 'vite-plus/test'
import {
  type Workload,
  measureHeap,
  operations,
  options,
} from '@vue/runtime-vapor/__tests__/bench/component.fixtures'

export const modes = ['VDOM', 'Vapor'] as const

declare module 'vitest' {
  interface TaskMeta {
    heap?: Record<
      (typeof modes)[number],
      Awaited<ReturnType<typeof measureHeap>>
    >
  }
}

export function compare(vdom: Workload, vapor: Workload): void {
  const vdomTasks = operations(vdom)
  const vaporTasks = operations(vapor)
  for (const label in vdomTasks) {
    test(label, async ({ bench }) => {
      const { run: renderVDOM, ...vdomHooks } = vdomTasks[label]
      const { run: renderVapor, ...vaporHooks } = vaporTasks[label]
      await bench.compare(
        bench('VDOM', vdomHooks, renderVDOM),
        bench('Vapor', vaporHooks, renderVapor),
        options,
      )
    })
  }

  test('heap (bytes)', async ({ task }) => {
    task.meta.heap = {
      VDOM: await measureHeap(vdom),
      Vapor: await measureHeap(vapor),
    }
    console.info(task.meta.heap)
  })
}
