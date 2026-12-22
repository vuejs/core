// @ts-check
import { readFile } from 'node:fs/promises'
import { relative } from 'node:path'
import { compileScript, parse } from '@vue/compiler-sfc'
import { rolldown } from 'rolldown'

// Compile the same SFCs for both renderers. Vitest resolves 'vue' to the
// production browser bundle for both applications and the test driver.
for (const mode of ['VDOM', 'Vapor']) {
  const bundle = await rolldown({
    input: {
      cart: 'cart/Cart.vue',
      todo: '../../scripts/size-app/todo/App.vue',
    },
    external: ['vue'],
    tsconfig: false,
    plugins: [
      {
        name: 'bench-sfc',
        async load(filename) {
          if (!filename.endsWith('.vue')) return
          const { descriptor, errors } = parse(
            await readFile(filename, 'utf8'),
            { filename },
          )
          if (errors.length) throw errors[0]
          const { content } = compileScript(descriptor, {
            id: relative(import.meta.dirname, filename),
            isProd: true,
            inlineTemplate: true,
            vapor: mode === 'Vapor',
          })
          return { code: content, moduleType: 'ts' }
        },
      },
    ],
  })
  await bundle.write({ dir: `dist/${mode}`, format: 'es', minify: true })
  await bundle.close()
}
