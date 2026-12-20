import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as ts from 'typescript7'
import { registerTS } from '../../src'
import { normalizePath } from '../../src/script/utils'
import { compileSFCScript } from '../utils'

registerTS(() => ts)

test('resolves a relative type import with TypeScript 7', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vue-sfc-ts7-'))
  try {
    const types = join(dir, 'types.ts')
    writeFileSync(types, 'export interface Props { msg: string }')
    const result = compileSFCScript(
      `<script setup lang="ts">import type { Props } from "./types"; defineProps<Props>()</script>`,
      {},
      { filename: join(dir, 'Comp.vue') },
    )
    expect(result.content).toMatch(
      /msg:\s*\{\s*type:\s*String,\s*required:\s*true\s*\}/,
    )
    expect(result.deps).toEqual([normalizePath(types)])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
