import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import type { Reporter } from 'vite-plus/test/node'

interface Comparison {
  name: string
  group: string
  vdom: number
  vapor: number
}

const heapGroup = 'Heap per row'
const reportPath = resolve(import.meta.dirname, 'dist/comparison.txt')
const change = ({ vdom, vapor }: Comparison) =>
  vdom > 0 ? (vapor / vdom - 1) * 100 : Number.NaN
const percent = (value: number) =>
  Number.isFinite(value)
    ? (value > 0 ? '+' : '') + value.toFixed(1) + '%'
    : 'n/a'

function table(rows: string[][]) {
  const widths = rows[0].map((_, i) =>
    Math.max(...rows.map(row => row[i].length)),
  )
  return rows
    .map(row =>
      row
        .map((cell, i) =>
          i === 0 ? cell.padEnd(widths[i]) : cell.padStart(widths[i]),
        )
        .join('  '),
    )
    .join('\n')
}

function details(rows: Comparison[]) {
  return table([
    ['Median', 'VDOM', 'Vapor', 'Vapor vs VDOM'],
    ...rows.map(row => {
      const format = (value: number) =>
        row.group === heapGroup ? value + ' B' : value.toFixed(2) + ' ms'
      return [
        row.name,
        format(row.vdom),
        format(row.vapor),
        percent(change(row)),
      ]
    }),
  ])
}

function summary(rows: Comparison[]) {
  const stats = [['Vapor vs VDOM', 'Lower', 'Tied', 'Higher', 'Median change']]
  for (const group of [
    'SFC time',
    'Hydration',
    'Component mount',
    'Component update',
    'Component clear',
    'Component unmount',
    heapGroup,
  ]) {
    const changes = rows
      .filter(row => row.group === group)
      .map(change)
      .filter(Number.isFinite)
      .sort((a, b) => a - b)
    if (!changes.length) continue
    const lower = changes.filter(d => d < 0).length
    const higher = changes.filter(d => d > 0).length
    const mid = Math.floor(changes.length / 2)
    const median =
      changes.length % 2 ? changes[mid] : (changes[mid - 1] + changes[mid]) / 2
    stats.push([
      group,
      String(lower),
      String(changes.length - lower - higher),
      String(higher),
      percent(median),
    ])
  }
  const times = rows.filter(row => row.group !== heapGroup)
  const heaps = rows.filter(row => row.group === heapGroup)
  const lower = (cases: Comparison[]) =>
    cases.filter(row => row.vapor < row.vdom).length + '/' + cases.length
  const lines = [table(stats), '']
  if (times.length)
    lines.push(`Vapor had lower median time in ${lower(times)} cases.`)
  if (heaps.length)
    lines.push(`Vapor used less heap per row in ${lower(heaps)} cases.`)
  const worst = times
    .filter(row => Number.isFinite(change(row)))
    .sort((a, b) => change(b) - change(a))[0]
  if (worst && change(worst) > 0) {
    lines.push(
      `Largest slowdown  ${worst.name}  ${percent(change(worst))} (${worst.vdom.toFixed(2)} to ${worst.vapor.toFixed(2)} ms)`,
    )
  }
  return lines.join('\n')
}

export const comparisonReporter: Reporter = {
  onTestRunEnd(modules, _, reason) {
    if (reason !== 'passed') return
    const apps: Comparison[] = []
    const components: Comparison[] = []
    const retained = [['Heap after unmount (bytes)', 'VDOM', 'Vapor']]
    for (const file of modules) {
      for (const suite of file.children.suites()) {
        const app = suite.name.endsWith(' SFC')
        const rows = app ? apps : components
        for (const test of suite.children.tests('passed')) {
          const heap = test.meta().heap
          if (heap) {
            rows.push({
              name: suite.name + ' / heap per row',
              group: heapGroup,
              vdom: heap.VDOM.perChild,
              vapor: heap.Vapor.perChild,
            })
            retained.push([
              suite.name,
              String(heap.VDOM.retained),
              String(heap.Vapor.retained),
            ])
            continue
          }
          const { tasks } = test.benchmarks()[0]
          const time = (name: string) =>
            tasks.find(t => t.name === name)!.latency.p50
          const phase =
            test.name === 'mount' ||
            test.name === 'unmount' ||
            test.name === 'clear' ||
            test.name === 'hydrate'
              ? test.name
              : 'update'
          rows.push({
            name: suite.name + ' / ' + test.name,
            group: app
              ? 'SFC time'
              : phase === 'hydrate'
                ? 'Hydration'
                : 'Component ' + phase,
            vdom: time('VDOM'),
            vapor: time('Vapor'),
          })
        }
      }
    }
    const rows = [...apps, ...components]
    if (!rows.length) return
    const overview = summary(rows)
    const report = [overview, details(rows)]
    if (retained.length > 1) report.push(table(retained))
    mkdirSync(dirname(reportPath), { recursive: true })
    writeFileSync(reportPath, report.join('\n\n') + '\n')

    const preview = rows.length <= 12 ? rows : apps
    if (preview.length) console.info(details(preview) + '\n')
    console.info(overview)
    console.info(
      '\nFull results  packages-private/benchmark-vdom-vapor/dist/comparison.txt\n',
    )
  },
}
