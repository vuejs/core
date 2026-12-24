// @ts-expect-error no .d.mts for index.mjs
import { jsxDEV } from '../jsx-runtime/index.mjs'

describe('vue/jsx-runtime', () => {
  test('jsxDEV should preserve a spread key when the key argument is undefined', () => {
    const vnode = jsxDEV(
      'div',
      { key: 'spread' },
      undefined,
      false,
      undefined,
      undefined,
    )
    expect(vnode.key).toBe('spread')
  })
})
