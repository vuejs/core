import { describe, test } from 'vite-plus/test'
import { commands } from 'vite-plus/test/browser'
import {
  createComponentFixture,
  fixtureNames,
  measureHeap,
  operations,
  options,
} from './component.fixtures'

// vp run vapor-bench builds the production runtime and records a baseline.
// Repeat with BENCH_COMPARE=1 to compare without overwriting that baseline.
const compare = process.env.BENCH_COMPARE === '1'

for (const name of fixtureNames) {
  describe(name, () => {
    const fixture = createComponentFixture(name, 'Vapor')
    const dir = `temp/bench/vapor-props/${name}`
    const output = compare ? `${dir}/current` : dir
    for (const [label, { run, ...hooks }] of Object.entries(
      operations(fixture),
    )) {
      test(label, async ({ bench }) => {
        const current = bench(
          'Vapor',
          { ...hooks, writeResult: `${output}/${label}.json` },
          run,
        )
        if (compare) {
          await bench.compare(
            bench.from('baseline', `${dir}/${label}.json`),
            current,
            options,
          )
        } else {
          await current.run(options)
        }
      })
    }
    test('heap (bytes)', async () => {
      const result = await measureHeap(fixture)
      if (compare) {
        const baseline = JSON.parse(await commands.readFile(`${dir}/heap.json`))
        const diff = result.perChild - baseline.perChild
        const pct =
          baseline.perChild > 0
            ? `${diff > 0 ? '+' : ''}${((diff / baseline.perChild) * 100).toFixed(1)}%`
            : 'n/a'
        console.info('baseline', baseline)
        console.info(
          'Vapor',
          result,
          `(${diff >= 0 ? '+' : ''}${diff} B, ${pct})`,
        )
      } else {
        console.info('Vapor', result)
      }
      await commands.writeFile(`${output}/heap.json`, JSON.stringify(result))
    })
  })
}
