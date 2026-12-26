import * as nodeFs from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import * as ts from 'typescript7'
import { API } from 'typescript7/sync'
import { serverFS } from 'typescript7/fs'
import {
  type SFCScriptCompileOptions,
  invalidateTypeCache,
  registerTS,
} from '../../src'
import { normalizePath } from '../../src/script/utils'
import { compileSFCScript } from '../utils'

const startAPI = vi.fn()
const parseConfig = vi.fn()
class TestAPI extends API {
  constructor(options: ConstructorParameters<typeof API>[0]) {
    super(options)
    startAPI()
    const parse = this.parseConfigFile
    Object.defineProperty(this, 'parseConfigFile', {
      value: (file: string) => {
        parseConfig(file)
        return parse(file)
      },
    })
  }
}
registerTS(
  () => ts,
  () => ({ API: TestAPI, serverFS }),
)

let closeFresh: (() => void) | undefined
afterEach(() => {
  // Invalidating any .json file closes the TypeScript 7 session.
  invalidateTypeCache('/tsconfig.json')
  closeFresh?.()
  closeFresh = undefined
})

const props = 'export interface Props { msg: string }'
const msgRe = /msg:\s*\{\s*type:\s*String,\s*required:\s*true\s*\}/
const tsconfig =
  '{"compilerOptions":{"module":"esnext","moduleResolution":"bundler","paths":{"@/*":["./*"]}}}'
const sfc = (src: string) =>
  `<script setup lang="ts">import type { Props } from "${src}"; defineProps<Props>()</script>`
const compileType = (
  src: string,
  filename: string,
  fs?: SFCScriptCompileOptions['fs'],
) => compileSFCScript(sfc(src), { fs }, { filename })

function expectType(res: ReturnType<typeof compileType>, expected: string) {
  expect(res.content).toMatch(msgRe)
  expect(res.deps).toEqual([normalizePath(expected)])
}

async function withProject(
  files: Record<string, string>,
  run: (dir: string) => unknown,
) {
  // The native realpath expands Windows short names such as RUNNER~1.
  const dir = nodeFs.realpathSync.native(
    nodeFs.mkdtempSync(join(tmpdir(), 'vue-sfc-ts7-')),
  )
  try {
    for (const [name, content] of Object.entries(files)) {
      const file = join(dir, name)
      nodeFs.mkdirSync(dirname(file), { recursive: true })
      nodeFs.writeFileSync(file, content)
    }
    await run(dir)
  } finally {
    nodeFs.rmSync(dir, { recursive: true, force: true })
  }
}

async function freshCompiler(dir: string) {
  vi.resetModules()
  const { invalidateTypeCache, registerTS } = await import('../../src')
  const { compileSFCScript } = await import('../utils')
  closeFresh = () => invalidateTypeCache(join(dir, 'tsconfig.json'))
  return {
    registerTS,
    compile: () =>
      compileSFCScript(sfc('@/types'), {}, { filename: join(dir, 'Comp.vue') })
        .deps,
  }
}

test.each<[string, Record<string, string>, string, string, string]>([
  [
    'alias',
    { 'tsconfig.json': tsconfig, 'types.ts': props },
    '@/types',
    'Comp.vue',
    'types.ts',
  ],
  [
    'referenced project',
    {
      'tsconfig.json':
        '{"files":[],"references":[{"path":"./app/tsconfig.app.json"}]}',
      'app/tsconfig.app.json':
        '{"extends":"../configs/base.json","include":["**/*.vue"]}',
      'configs/base.json': '{"compilerOptions":{"paths":{"@/*":["../app/*"]}}}',
      'app/types.ts': props,
    },
    '@/types',
    'app/Comp.vue',
    'app/types.ts',
  ],
  [
    'aliased Vue file',
    {
      'tsconfig.json': tsconfig,
      'Other.vue': `<script lang="ts">${props}</script>`,
    },
    '@/Other.vue',
    'Comp.vue',
    'Other.vue',
  ],
  [
    'package exports',
    {
      'tsconfig.json': tsconfig,
      'node_modules/sfc-types/package.json':
        '{"name":"sfc-types","type":"module","exports":{".":{"types":"./dist/index.d.ts"}}}',
      'node_modules/sfc-types/dist/index.d.ts': props,
    },
    'sfc-types',
    'Comp.vue',
    'node_modules/sfc-types/dist/index.d.ts',
  ],
])('resolves %s', (_, files, source, entry, expected) =>
  withProject(files, dir =>
    expectType(compileType(source, join(dir, entry)), join(dir, expected)),
  ),
)

test('reports a missing module', () =>
  withProject({ 'tsconfig.json': tsconfig }, dir => {
    expect(() => compileType('missing-pkg', join(dir, 'Comp.vue'))).toThrow(
      'Failed to resolve import source "missing-pkg".',
    )
  }))

test('rejects non-relative imports with a custom filesystem', () => {
  const fs: SFCScriptCompileOptions['fs'] = {
    fileExists: () => false,
    readFile: () => undefined,
  }
  expect(() => compileType('@/types', '/app/Comp.vue', fs)).toThrow(
    'With TypeScript 7, a custom `fs` option supports relative file imports only.',
  )
})

test('reuses the sync API and reloads invalidated configs', () =>
  withProject(
    {
      'a/tsconfig.json': tsconfig,
      'a/types.ts': props,
      'b/tsconfig.json': tsconfig,
      'b/types.ts': props,
    },
    dir => {
      const check = (f: string, d: string) =>
        expectType(compileType('@/types', join(dir, f)), join(dir, d))
      const started = startAPI.mock.calls.length
      check('a/1.vue', 'a/types.ts')
      check('b/1.vue', 'b/types.ts')
      check('a/2.vue', 'a/types.ts')
      expect(startAPI.mock.calls.length - started).toBe(1)

      const cfg = join(dir, 'a/tsconfig.json')
      nodeFs.writeFileSync(join(dir, 'a/updated.ts'), props)
      nodeFs.writeFileSync(
        cfg,
        '{"compilerOptions":{"paths":{"@/types":["./updated.ts"]}}}',
      )
      invalidateTypeCache(cfg)
      check('a/3.vue', 'a/updated.ts')
      expect(startAPI.mock.calls.length - started).toBe(2)
    },
  ))

test('parses a config referenced by several projects once', () =>
  withProject(
    {
      'a/tsconfig.json': '{"files":[],"references":[{"path":"../shared"}]}',
      'b/tsconfig.json': '{"files":[],"references":[{"path":"../shared"}]}',
      'shared/tsconfig.json':
        '{"compilerOptions":{"paths":{"@/*":["./*"]}},"include":["../**/*"]}',
      'shared/types.ts': props,
      'shared/updated.ts': props,
    },
    dir => {
      const check = (f: string, d: string) =>
        expectType(compileType('@/types', join(dir, f)), join(dir, d))
      const shared = join(dir, 'shared/tsconfig.json')
      const parses = () =>
        parseConfig.mock.calls.filter(([f]) => f === normalizePath(shared))
      check('a/1.vue', 'shared/types.ts')
      check('b/1.vue', 'shared/types.ts')
      expect(parses().length).toBe(1)

      nodeFs.writeFileSync(
        shared,
        '{"compilerOptions":{"paths":{"@/*":["./updated.ts"]}},"include":["../**/*"]}',
      )
      invalidateTypeCache(shared)
      check('a/2.vue', 'shared/updated.ts')
      check('b/2.vue', 'shared/updated.ts')
      expect(parses().length).toBe(2)
    },
  ))

test('registers the TypeScript 7 sync API from an ESM bundle without __filename', () =>
  withProject({ 'tsconfig.json': tsconfig, 'types.ts': props }, async dir => {
    const { compile, registerTS } = await freshCompiler(dir)
    const req = createRequire(import.meta.url)
    const wrapper = req.resolve('../../../vue/compiler-sfc/register-ts.js')
    const map = (n: string) => (n === 'typescript' ? 'typescript7' : n)
    const stub = Object.assign(
      (n: string) => (n === '@vue/compiler-sfc' ? { registerTS } : req(map(n))),
      { resolve: (n: string) => req.resolve(map(n)) },
    )
    new Function('require', nodeFs.readFileSync(wrapper, 'utf8'))(stub)
    expect(compile()).toEqual([normalizePath(join(dir, 'types.ts'))])
  }))

test('keeps the TypeScript 7 sync loader when a tool registers only TypeScript', () =>
  withProject({ 'tsconfig.json': tsconfig, 'types.ts': props }, async dir => {
    const { compile, registerTS } = await freshCompiler(dir)
    registerTS(
      () => ts,
      () => ({ API, serverFS }),
    )
    registerTS(() => ts)
    expect(compile()).toEqual([normalizePath(join(dir, 'types.ts'))])
  }))

test.each<[string | undefined, string]>([
  [
    undefined,
    'requires the TypeScript 7.1 sync API, which `vue/compiler-sfc` registers.',
  ],
  [
    'ERR_REQUIRE_ESM',
    'Loading typescript/sync requires Node.js 20.19+ or 22.12+.',
  ],
  ['ERR_PACKAGE_PATH_NOT_EXPORTED', 'requires TypeScript 7.1 or later.'],
])('reports sync API load error (%s)', (code, expected) =>
  withProject({ 'tsconfig.json': tsconfig }, async dir => {
    const { compile, registerTS } = await freshCompiler(dir)
    const fail = () => {
      throw Object.assign(new Error('sync fail'), { code })
    }
    registerTS(() => ts, code ? fail : undefined)
    expect(() => compile()).toThrow(code ? expected + ' sync fail' : expected)
  }),
)
