import { nextTick, ref } from '@vue/runtime-dom'
import { compile, makeRender } from '../_utils'

// hoisted so the runtime creates its policy from this stub, which, like a
// real one, returns a new object for every createHTML call
vi.hoisted(() => {
  ;(window as any).trustedTypes = {
    createPolicy: (_name: string, rules: any) => ({
      createHTML: (value: string) => ({
        toString: () => rules.createHTML(value),
      }),
    }),
  }
})

const define = makeRender()

describe('setHtml with trusted types', () => {
  test('should not re-set innerHTML when the html is unchanged', async () => {
    const data = ref({ html: '<p>foo</p>', id: 'a' })
    const { host } = define(
      compile(
        `<template>
          <div v-html="data.html" :id="data.id" />
        </template>`,
        data,
      ),
    ).render()
    const div = host.firstElementChild!
    const child = div.firstChild
    expect(div.innerHTML).toBe('<p>foo</p>')

    data.value.id = 'b'
    await nextTick()
    expect(div.id).toBe('b')
    expect(div.firstChild).toBe(child)

    data.value.html = '<p>bar</p>'
    await nextTick()
    expect(div.innerHTML).toBe('<p>bar</p>')
  })
})
