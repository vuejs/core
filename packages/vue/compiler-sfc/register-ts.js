if (typeof require !== 'undefined') {
  require('@vue/compiler-sfc').registerTS(
    () => require('typescript'),
    () => {
      // createRequire keeps bundlers from resolving these TypeScript 7.1-only subpaths at build time.
      // ESM bundles have no __filename, so resolve from the typescript package instead.
      const load = require('node:module').createRequire(
        typeof __filename === 'string'
          ? __filename
          : require.resolve('typescript'),
      )
      const { API } = load('typescript/sync')
      const { serverFS } = load('typescript/fs')
      return { API, serverFS }
    },
  )
}
