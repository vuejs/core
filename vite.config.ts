import { resolve } from 'node:path'
import { configDefaults, defineConfig } from 'vite-plus'
import { playwright } from 'vite-plus/test/browser-playwright'
import { entries } from './scripts/aliases.js'

export default defineConfig({
  define: {
    __DEV__: process.env.MODE !== 'benchmark',
    __TEST__: true,
    __E2E_TEST__: false,
    __VERSION__: '"test"',
    __BROWSER__: false,
    __GLOBAL__: false,
    __ESM_BUNDLER__: true,
    __ESM_BROWSER__: false,
    __CJS__: true,
    __SSR__: true,
    __BENCHMARK__: false,
    __FEATURE_OPTIONS_API__: true,
    __FEATURE_SUSPENSE__: true,
    __FEATURE_PROD_DEVTOOLS__: false,
    __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__: false,
    __COMPAT__: true,
  },
  resolve: {
    alias: entries,
  },
  test: {
    globals: true,
    pool: 'threads',
    benchmark: {
      include: [],
    },
    sequence: {
      hooks: 'list',
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['packages/*/src/**'],
      exclude: [
        'packages/vue-compat/**',
        'packages/vue/src/dev.ts',
        'packages/vue/src/runtime.ts',
        'packages/vue/src/runtime-with-vapor.ts',
        'packages/vue/src/index-with-vapor.ts',
        'packages/runtime-core/src/profiling.ts',
        'packages/runtime-core/src/featureFlags.ts',
        'packages/runtime-core/src/customFormatter.ts',
        'packages/runtime-core/src/hydrationStrategies.ts',
        'packages/runtime-dom/src/components/Transition*',
        'packages/runtime-vapor/src/components/Transition*',
      ],
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit-gc',
          setupFiles: 'scripts/setup-vitest.ts',
          pool: 'forks',
          execArgv: ['--expose-gc'],
          include: [
            'packages/reactivity/__tests__/gc.spec.ts',
            'packages/runtime-vapor/__tests__/components/Transition.gc.spec.ts',
            'packages/runtime-vapor/__tests__/gc.spec.ts',
            'packages/server-renderer/__tests__/ssrWatch.spec.ts',
            'packages/server-renderer/__tests__/ssrRender.spec.ts',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'unit',
          setupFiles: 'scripts/setup-vitest.ts',
          exclude: [
            ...configDefaults.exclude,
            'packages/reactivity/__tests__/gc.spec.ts',
            'packages/server-renderer/__tests__/ssrWatch.spec.ts',
            'packages/server-renderer/__tests__/ssrRender.spec.ts',
            '**/e2e/**',
            '**/vapor-e2e-test/**',
            'packages/{vue,vue-compat,runtime-dom,runtime-vapor}/**',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'unit-jsdom',
          setupFiles: 'scripts/setup-vitest.ts',
          environment: 'jsdom',
          include: [
            'packages/{vue,vue-compat,runtime-dom,runtime-vapor}/**/*.spec.ts',
          ],
          exclude: [
            ...configDefaults.exclude,
            '**/e2e/**',
            'packages/runtime-vapor/__tests__/components/Transition.gc.spec.ts',
            'packages/runtime-vapor/__tests__/gc.spec.ts',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'bench-node',
          include: [],
          benchmark: {
            include: [
              'packages/{reactivity,runtime-core,server-renderer}/**/*.bench.ts',
            ],
          },
        },
      },
      {
        extends: true,
        resolve: {
          alias: {
            vue: resolve(
              'packages/vue/dist/vue.runtime-with-vapor.esm-browser.prod.js',
            ),
          },
        },
        define: {
          'process.env.BENCH_COMPARE': JSON.stringify(
            process.env.BENCH_COMPARE || '',
          ),
        },
        optimizeDeps: {
          // Native ESM: avoid late optimization reloading benchmark iframes.
          exclude: ['entities/decode'],
        },
        server: {
          // Enable cross-origin isolation so Chromium exposes 5 us timer resolution.
          headers: {
            'Cross-Origin-Opener-Policy': 'same-origin',
            'Cross-Origin-Embedder-Policy': 'require-corp',
          },
        },
        test: {
          name: 'bench-browser',
          include: [],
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
          benchmark: {
            include: ['packages/runtime-vapor/__tests__/bench/*.bench.ts'],
          },
        },
      },
      {
        extends: true,
        test: {
          name: 'e2e',
          setupFiles: 'scripts/setup-vitest.ts',
          environment: 'jsdom',
          isolate: true,
          include: ['packages/vue/__tests__/e2e/*.spec.ts'],
          exclude: [
            'packages/vue/__tests__/e2e/Transition.spec.ts',
            'packages/vue/__tests__/e2e/TransitionGroup.spec.ts',
          ],
        },
      },
      {
        extends: true,
        define: {
          __BROWSER__: true,
        },
        test: {
          name: 'e2e-browser',
          setupFiles: 'scripts/setup-vitest.ts',
          include: [
            'packages/vue/__tests__/e2e/Transition.spec.ts',
            'packages/vue/__tests__/e2e/TransitionGroup.spec.ts',
          ],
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
            instances: [{ browser: 'chromium' }],
          },
        },
      },
      {
        extends: true,
        optimizeDeps: {
          // Native ESM: avoid late optimization reloading the test iframe.
          exclude: ['entities/decode'],
        },
        test: {
          name: 'e2e-browser-vapor',
          setupFiles: 'scripts/setup-vitest.ts',
          include: ['packages/runtime-vapor/__tests__/e2e/*.spec.ts'],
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
            instances: [{ browser: 'chromium' }],
          },
        },
      },
      // @ts-expect-error - https://github.com/vuejs/core/actions/runs/23430103557/job/68154030981
      // When running `vp test --project unit*`, Vitest still initializes all projects (this is
      // expected  behavior see https://github.com/vitest-dev/vitest/issues/9849) and loads
      // `packages-private/vapor-e2e-test/vite.config.ts`. That config immediately imports
      // `vue/compiler-sfc`, but the package has not been built yet.
      // To work around this, we conditionally include the vapor e2e test project only when the
      // `VAPOR_E2E` env variable is set.
      // for Vitest VSCode extension, we can set this env variable in the `vitest.nodeEnv` config
      // to ensure the vapor e2e tests are included when running tests in VSCode.
      // "vitest.nodeEnv": {
      //   "VAPOR_E2E": "1"
      // },
      ...(process.env.VAPOR_E2E === '1'
        ? [
            {
              extends: './packages-private/vapor-e2e-test/vite.config.ts',
              root: './packages-private/vapor-e2e-test',
              test: {
                globals: true,
                isolate: true,
                name: 'e2e-vapor',
                setupFiles: ['./__tests__/setupBrowser.ts'],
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
                include: ['./__tests__/*.spec.ts'],
              },
            },
          ]
        : []),
    ],
    onConsoleLog(log) {
      if (log.startsWith('You are running a development build of Vue.')) {
        return false
      }
    },
  },
  staged: {
    '*.{js,json}': ['vp fmt --no-error-on-unmatched-pattern'],
    '*.ts?(x)': ['vp lint --fix', 'vp fmt --no-error-on-unmatched-pattern'],
  },
  lint: {
    categories: {
      correctness: 'off',
    },
    env: {
      builtin: true,
    },
    ignorePatterns: [
      '**/dist/',
      '**/temp/',
      '**/coverage/',
      'dts-build/packages',
    ],
    overrides: [
      {
        files: ['**/*.js', '**/*.ts', '**/*.tsx'],
        rules: {
          'no-debugger': 'error',
          'no-console': [
            'error',
            {
              allow: ['warn', 'error', 'info'],
            },
          ],
          'no-restricted-globals': [
            'error',
            'window',
            'document',
            'module',
            'require',
          ],
          'sort-imports': [
            'error',
            {
              ignoreDeclarationSort: true,
            },
          ],
          '@typescript-eslint/prefer-ts-expect-error': 'error',
          '@typescript-eslint/consistent-type-imports': [
            'error',
            {
              fixStyle: 'inline-type-imports',
              disallowTypeAnnotations: false,
            },
          ],
          '@typescript-eslint/no-import-type-side-effects': 'error',
        },
      },
      {
        files: ['packages/shared/**'],
        rules: {
          'no-restricted-globals': 'off',
        },
      },
      {
        files: ['packages/{vue,vue-compat,runtime-*}/**'],
        rules: {
          'no-restricted-globals': ['error', 'module', 'require'],
          'oxc/no-optional-chaining': 'error',
        },
      },
      {
        files: ['packages/{compiler-*,server-renderer}/**'],
        rules: {
          'no-restricted-globals': ['error', 'window', 'document'],
          'oxc/no-const-enum': 'error',
        },
      },
      {
        files: [
          'packages-private/template-explorer/**',
          'packages-private/sfc-playground/**',
        ],
        rules: {
          'no-restricted-globals': ['error', 'module', 'require'],
          'oxc/no-const-enum': 'error',
          'no-console': 'off',
        },
      },
      {
        files: ['*.js'],
        rules: {
          'no-unused-vars': [
            'error',
            {
              vars: 'all',
              args: 'none',
            },
          ],
        },
      },
      {
        files: [
          '**/__tests__/**',
          'packages-private/dts-test/**',
          'packages-private/dts-build-test/**',
        ],
        rules: {
          'no-console': 'off',
          'no-restricted-globals': 'off',
          'no-unused-vars': 'off',
          'oxc/no-optional-chaining': 'off',
        },
        globals: {
          suite: 'writable',
          test: 'writable',
          describe: 'writable',
          it: 'writable',
          expectTypeOf: 'writable',
          assertType: 'writable',
          expect: 'writable',
          assert: 'writable',
          chai: 'writable',
          vitest: 'writable',
          vi: 'writable',
          beforeAll: 'writable',
          afterAll: 'writable',
          beforeEach: 'writable',
          afterEach: 'writable',
          onTestFailed: 'writable',
          onTestFinished: 'writable',
        },
      },
      {
        files: [
          'scripts/**',
          './*.{js,ts}',
          'packages/*/*.js',
          'packages/vue/*/*.js',
          'packages-private/benchmark/*',
          'packages-private/e2e-utils/*',
        ],
        rules: {
          'no-restricted-globals': 'off',
          'oxc/no-const-enum': 'error',
          'no-console': 'off',
        },
      },
    ],
  },
  fmt: {
    semi: false,
    singleQuote: true,
    arrowParens: 'avoid',
    printWidth: 80,
    experimentalSortPackageJson: false,
    ignorePatterns: ['dist', 'CHANGELOG*.md', '*.toml'],
  },
})
