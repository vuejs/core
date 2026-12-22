import { createRequire } from 'node:module'
import { defineConfig } from 'vite-plus'
import { playwright } from 'vite-plus/test/browser-playwright'
import { entries } from '../../scripts/aliases.js'
import { comparisonReporter } from './reporter'

const require = createRequire(import.meta.url)

export default defineConfig({
  // Only the template compilers run from source.
  define: {
    __DEV__: false,
    __TEST__: false,
    __BROWSER__: false,
    __COMPAT__: false,
  },
  resolve: {
    alias: {
      vue: require.resolve('vue/dist/vue.runtime-with-vapor.esm-browser.prod.js'),
      '@vue/compiler-dom': entries['@vue/compiler-dom'],
      '@vue/compiler-core': entries['@vue/compiler-core'],
      '@vue/compiler-vapor': entries['@vue/compiler-vapor'],
      '@vue/shared': entries['@vue/shared'],
      '@vue/reactivity': entries['@vue/reactivity'],
    },
  },
  optimizeDeps: { exclude: ['entities/decode'] },
  server: {
    // Enable cross-origin isolation so Chromium exposes 5 us timer resolution.
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  test: {
    reporters: [['dot', { silent: 'passed-only' }], comparisonReporter],
    browser: {
      enabled: true,
      provider: playwright({
        launchOptions: {
          args: process.env.CI
            ? ['--no-sandbox', '--disable-setuid-sandbox']
            : [],
        },
      }),
      headless: true,
      screenshotFailures: false,
      instances: [{ browser: 'chromium' }],
    },
  },
})
