import { compile } from '../src'

describe('compile', () => {
  it('should contain standard transforms', () => {
    const { code } = compile(`<div v-text="text"></div>
        <div v-html="html"></div>
        <div v-cloak>test</div>
        <div style="color:red">red</div>
        <div :style="{color: 'green'}"></div>`)

    expect(code).toMatchSnapshot()
  })
})

test('component names do not collide in generated declarations', () => {
  const { code } = compile('<a-b/><a_b/><a.b/><a46b/>')
  expect(() => new Function('Vue', code)).not.toThrow()
})
