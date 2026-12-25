# VDOM and Vapor browser benchmarks

Run from the Vue Core root after installing the workspace dependencies and Playwright Chromium.

```sh
vp run vapor-vdom-bench-compare
vp run vapor-vdom-bench-compare -t 'cart SFC'
```

The command rebuilds Vue's minified production browser runtime and compiles the same single-file components twice with inline templates. Vitest runs both renderers in Chromium.

The terminal shows the app results, a summary by operation and the largest slowdown. Each percentage compares Vapor with VDOM. Negative values mean less time or memory. The summary counts lower, tied and higher values and takes the median of the percentage changes in each group.

Each successful run writes all selected comparisons and post-unmount heap deltas to `packages-private/benchmark-vdom-vapor/dist/comparison.txt`. Use `-t` to focus on one scenario or `--reporter=default` to see Vitest's raw statistics instead.

- The shopping cart has 500 rows. It measures quantity changes, currency conversion across the list and item removal.
- The [Todo app](../../scripts/size-app/todo/App.vue) starts with 200 tasks. It measures checkbox changes, filtering and switching the theme. Its storage and title updates are part of the workload.
- The shared [component fixtures](../../packages/runtime-vapor/__tests__/bench/component.fixtures.ts) isolate 21 component and `v-for` patterns (including key-only props, slotted rows and full list clearing) in a separate browser file from the SFC apps so runtime feature flags stay isolated. These use detached containers, while the apps attach to the document for event handling.
  The `mixed 10` fixture binds two props each of type Object, Number, Boolean, Array and String. Half the rows use one default per pair and half supply all ten values. Updates change only the title.

Each timing uses the median of 24 samples after 8 warmups with Chromium cross-origin isolation enabled (5 us timer resolution), formatted to 0.01 ms while computing percentages from raw medians. Updates and unmounts include Vue's next tick. Setup, DOM checks and cleanup run outside the timed operation. Heap measurements report median JS heap deltas in bytes after forced GC. The mounted delta is divided by the number of rows or children. The post-unmount delta is for the entire sample and can be negative.

## Comparing Vapor revisions

Run `vp run vapor-bench` for all runtime-vapor benchmarks. To compare component mount, update, unmount and heap measurements across revisions, run these commands in the same checkout before and after the change.

```sh
vp run vapor-bench component
BENCH_COMPARE=1 vp run vapor-bench component
```

The first command replaces the baseline in `temp/bench/vapor-props/<case>/`. The second preserves it and writes new results under `current/`. Compare repeated runs on the same machine before interpreting small differences.
