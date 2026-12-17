import { setHtml } from '../../src/dom/prop'

// a trusted types policy returns a new TrustedHTML object for every call
vi.mock('@vue/runtime-dom', async importOriginal => ({
  ...(await importOriginal<typeof import('@vue/runtime-dom')>()),
  unsafeToTrustedHTML: (value: string) => ({ toString: () => value }),
}))

describe('setHtml with trusted types', () => {
  test('should not re-set innerHTML when the html is unchanged', () => {
    const el = document.createElement('div')
    setHtml(el, '<p>foo</p>')
    const child = el.firstChild
    expect(el.innerHTML).toBe('<p>foo</p>')

    setHtml(el, '<p>foo</p>')
    expect(el.firstChild).toBe(child)

    setHtml(el, '<p>bar</p>')
    expect(el.innerHTML).toBe('<p>bar</p>')
  })
})
