import {
  type TestElement,
  createVNode,
  dumpOps,
  h,
  serializeInner as inner,
  nodeOps,
  render,
  resetOps,
} from '@vue/runtime-test'
import { PatchFlags } from '@vue/shared'

describe('renderer: element', () => {
  let root: TestElement

  beforeEach(() => {
    root = nodeOps.createElement('div')
  })

  it('should create an element', () => {
    render(h('div'), root)
    expect(inner(root)).toBe('<div></div>')
  })

  it('should create an element with props', () => {
    render(h('div', { id: 'foo', class: 'bar' }), root)
    expect(inner(root)).toBe('<div id="foo" class="bar"></div>')
  })

  it('should create an element with direct text children', () => {
    render(h('div', ['foo', ' ', 'bar']), root)
    expect(inner(root)).toBe('<div>foo bar</div>')
  })

  it('should create an element with direct text children and props', () => {
    render(h('div', { id: 'foo' }, ['bar']), root)
    expect(inner(root)).toBe('<div id="foo">bar</div>')
  })

  it('should update an element tag which is already mounted', () => {
    render(h('div', ['foo']), root)
    expect(inner(root)).toBe('<div>foo</div>')

    render(h('span', ['foo']), root)
    expect(inner(root)).toBe('<span>foo</span>')
  })

  it('should update element props which is already mounted', () => {
    render(h('div', { id: 'bar' }, ['foo']), root)
    expect(inner(root)).toBe('<div id="bar">foo</div>')

    render(h('div', { id: 'baz', class: 'bar' }, ['foo']), root)
    expect(inner(root)).toBe('<div id="baz" class="bar">foo</div>')
  })

  it('should patch src after other image attributes', () => {
    resetOps()
    render(h('img', { src: 'a.jpg', srcset: 'b.jpg 2x', sizes: '50px' }), root)
    const mountedPatches = dumpOps()
      .filter(op => op.type === 'patch')
      .map(op => op.propKey)
    expect(mountedPatches).toEqual(['srcset', 'sizes', 'src'])

    resetOps()
    render(h('img', { src: 'c.jpg', srcset: 'd.jpg 2x', sizes: '75px' }), root)
    const updatedPatches = dumpOps()
      .filter(op => op.type === 'patch')
      .map(op => op.propKey)
    expect(updatedPatches).toEqual(['srcset', 'sizes', 'src'])
  })

  it.each(['video', 'audio'])('preserves source order for %s', tag => {
    resetOps()
    render(h(tag, { src: 'sample.mp4', playbackRate: 2 }), root)
    expect(
      dumpOps()
        .filter(op => op.type === 'patch')
        .map(op => op.propKey),
    ).toEqual(['src', 'playbackRate'])
  })

  it.each(['.src', '^src'])(
    'clears old image source before patching %s',
    key => {
      render(h('img', { src: 'a.jpg' }), root)
      resetOps()
      render(h('img', { [key]: 'b.jpg' }), root)
      expect(
        dumpOps()
          .filter(op => op.type === 'patch')
          .map(op => op.propKey),
      ).toEqual(['src', key])
    },
  )

  it('should patch dynamic src last in optimized updates', () => {
    const createImage = (src: string, srcset: string, sizes: string) =>
      createVNode('img', { src, srcset, sizes }, null, PatchFlags.PROPS, [
        'src',
        'srcset',
        'sizes',
      ])

    render(createImage('a.jpg', 'b.jpg 2x', '50px'), root)
    resetOps()
    render(createImage('c.jpg', 'd.jpg 2x', '75px'), root)

    const updatedPatches = dumpOps()
      .filter(op => op.type === 'patch')
      .map(op => op.propKey)
    expect(updatedPatches).toEqual(['srcset', 'sizes', 'src'])

    resetOps()
    render(createImage('c.jpg', 'd.jpg 2x', '75px'), root)
    expect(dumpOps().filter(op => op.type === 'patch')).toHaveLength(0)
  })
})
