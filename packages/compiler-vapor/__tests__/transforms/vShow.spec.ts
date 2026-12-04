import { makeCompile } from './_utils'
import {
  transformChildren,
  transformElement,
  transformVBind,
  transformVShow,
} from '../../src'
import { DOMErrorCodes } from '@vue/compiler-dom'

const compileWithVShow = makeCompile({
  nodeTransforms: [transformElement, transformChildren],
  directiveTransforms: {
    bind: transformVBind,
    show: transformVShow,
  },
})

describe('compiler: v-show transform', () => {
  test('simple expression', () => {
    const { code } = compileWithVShow(`<div v-show="foo"/>`)
    expect(code).toMatchSnapshot()
  })

  test('should raise error if has no expression', () => {
    const onError = vi.fn()
    compileWithVShow(`<div v-show/>`, { onError })

    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({
        code: DOMErrorCodes.X_V_SHOW_NO_EXPRESSION,
      }),
    )
  })

  // hydration restores the display a folded style authors: the runtime has a
  // root's template style, any other element's comes with its v-show
  test.each([
    [`style="display: flex"`, 'flex'],
    [`:style="{ display: 'inline-flex' }"`, 'inline-flex'],
    [`style="color: red" :style="{ display: 'grid' }"`, 'grid'],
    [`style="display: block !IMPORTANT"`, 'block !IMPORTANT'],
  ])('passes the display of a folded style: %s', (attr, display) => {
    const { code } = compileWithVShow(
      `<div>
        <span ${attr} v-show="foo"/>
      </div>`,
    )
    expect(code).toContain(`_applyVShow(n0, () => (_ctx.foo), "${display}")`)
  })

  // coverage guard: no display, a style v-show reads at runtime, or a root
  test.each([
    `<div><span style="color: red" v-show="foo"/></div>`,
    `<div><span :style="{ '--display': 'flex' }" v-show="foo"/></div>`,
    `<div><span :style="{ display: bar }" v-show="foo"/></div>`,
    `<span style="display: flex" v-show="foo"/>`,
  ])('passes no display: %s', template => {
    const { code } = compileWithVShow(template)
    expect(code).toContain(`_applyVShow(n0, () => (_ctx.foo))`)
  })
})
