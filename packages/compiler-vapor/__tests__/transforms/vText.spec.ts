import { BindingTypes, DOMErrorCodes, NodeTypes } from '@vue/compiler-dom'
import {
  IRNodeTypes,
  compile,
  transformChildren,
  transformElement,
  transformVText,
} from '../../src'
import { makeCompile } from './_utils'

const compileWithVText = makeCompile({
  nodeTransforms: [transformElement, transformChildren],
  directiveTransforms: {
    text: transformVText,
  },
})

describe('v-text', () => {
  test('should convert v-text to setText', () => {
    const { code, ir, helpers } = compileWithVText(`<div v-text="str"></div>`, {
      bindingMetadata: {
        str: BindingTypes.SETUP_REF,
      },
    })

    expect(helpers).contains('setText')
    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.GET_TEXT_CHILD,
        parent: 0,
      },
    ])

    expect(ir.block.effect).toMatchObject([
      {
        expressions: [
          {
            type: NodeTypes.SIMPLE_EXPRESSION,
            content: 'str',
            isStatic: false,
          },
        ],
        operations: [
          {
            type: IRNodeTypes.SET_TEXT,
            element: 0,
            values: [
              {
                type: NodeTypes.SIMPLE_EXPRESSION,
                content: 'str',
                isStatic: false,
              },
            ],
          },
        ],
      },
    ])

    expect(code).matchSnapshot()
  })

  test('pass textContent prop to dynamic component', () => {
    const { code } = compileWithVText(`<component :is="Comp" v-text="foo"/>`)
    expect(code).matchSnapshot()
    expect(code).contains('() => ({ textContent: _toDisplayString(_ctx.foo) })')
    expect(code).not.contains('setBlockText')
  })

  test('pass textContent prop to component', () => {
    const { code } = compileWithVText(`<Comp v-text="foo"/>`)
    expect(code).matchSnapshot()
    expect(code).contains('() => ({ textContent: _toDisplayString(_ctx.foo) })')
    expect(code).not.contains('setBlockText')
  })

  test('preserve constant component prop values', () => {
    const number = compileWithVText(`<Comp v-text="1"/>`).code
    expect(number).contains('{ textContent: 1 }')
    expect(number).not.contains('toDisplayString')

    const undefinedValue = compileWithVText(`<Comp v-text="undefined"/>`).code
    expect(undefinedValue).contains('{ textContent: undefined }')
    expect(undefinedValue).not.contains('toDisplayString')

    const setupConst = compileWithVText(`<Comp v-text="foo"/>`, {
      bindingMetadata: {
        foo: BindingTypes.SETUP_CONST,
      },
      inline: true,
    }).code
    expect(setupConst).contains('() => ({ textContent: foo })')
    expect(setupConst).not.contains('toDisplayString')

    const functionValue = compileWithVText(`<Comp v-text="() => 1"/>`).code
    expect(functionValue).contains('() => ({ textContent: () => 1 })')
    expect(functionValue).not.contains('toDisplayString')

    const functionWithReference = compileWithVText(
      `<Comp v-text="() => foo"/>`,
    ).code
    expect(functionWithReference).contains('toDisplayString')

    const setupConstExpression = compileWithVText(`<Comp v-text="foo + 1"/>`, {
      bindingMetadata: {
        foo: BindingTypes.SETUP_CONST,
      },
      inline: true,
    }).code
    expect(setupConstExpression).contains('toDisplayString')
  })

  test('escape constant text in native element templates', () => {
    const { code, ir } = compileWithVText(`<div v-text="'<b>foo</b>'"/>`)
    expect([...ir.template.keys()]).toEqual(['<div>&lt;b&gt;foo&lt;/b&gt;'])
    expect(code).contains(
      'const t0 = _template("<div>&lt;b&gt;foo&lt;/b&gt;", 3)',
    )
  })

  describe('literal v-text in foster-parenting table parts', () => {
    test.each([
      ['colgroup', `<colgroup v-text="'foo'"/>`, 'foo'],
      ['table', `<table v-text="'foo'"/>`, 'foo'],
      ['tbody', `<tbody v-text="'foo'"/>`, 'foo'],
      ['tfoot', `<tfoot v-text="'foo'"/>`, 'foo'],
      ['thead', `<thead v-text="'foo'"/>`, 'foo'],
      ['tr', `<tr v-text="'foo'"/>`, 'foo'],
      ['table', `<table v-text="1"/>`, '1'],
      ['table', `<table v-text="'\\u00a0'"/>`, '\u00a0'],
    ])('%s: %s uses _txt + _setText', (tag, source, expected) => {
      const { code, ir } = compileWithVText(source)
      expect([...ir.template.keys()]).toEqual([`<${tag}> `])
      expect(code).toContain('_txt(n0)')
      expect(code).toContain(`_setText(x0, ${JSON.stringify(expected)})`)
      expect(code).not.toContain('renderEffect')
      expect(code).not.toContain('toDisplayString')
    })

    test.each([
      [`<table v-text="'   '"/>`, '<table>   '],
      [`<table v-text="''"/>`, '<table>'],
    ])('%s stays in static template', (source, template) => {
      const { code, ir } = compileWithVText(source)
      expect([...ir.template.keys()]).toEqual([template])
      expect(code).not.toContain('_txt(')
      expect(code).not.toContain('_setText(')
    })
  })

  test('work with plain template createElement path', () => {
    const { code } = compileWithVText(`<template v-text="foo"></template>`)
    expect(code).matchSnapshot()
    expect(code).toContain('createPlainElement')
    expect(code).toContain('_insert(')
    expect(code).not.toContain('_txt(n0)')
  })

  test('should raise error and ignore children when v-text is present', () => {
    const onError = vi.fn()
    const { code, ir } = compileWithVText(`<div v-text="test">hello</div>`, {
      onError,
    })
    expect(onError.mock.calls).toMatchObject([
      [{ code: DOMErrorCodes.X_V_TEXT_WITH_CHILDREN }],
    ])

    // children should have been removed
    expect([...ir.template.keys()]).toEqual(['<div> '])

    expect(ir.block.effect).toMatchObject([
      {
        expressions: [
          {
            type: NodeTypes.SIMPLE_EXPRESSION,
            content: 'test',
            isStatic: false,
          },
        ],
        operations: [
          {
            type: IRNodeTypes.SET_TEXT,
            element: 0,
            values: [
              {
                type: NodeTypes.SIMPLE_EXPRESSION,
                content: 'test',
                isStatic: false,
              },
            ],
          },
        ],
      },
    ])

    expect(code).matchSnapshot()
    // children should have been removed
    expect(code).contains('template("<div> ", 1)')
  })

  test('should raise error if has no expression', () => {
    const onError = vi.fn()
    const { code } = compileWithVText(`<div v-text></div>`, { onError })
    expect(code).matchSnapshot()
    expect(onError.mock.calls).toMatchObject([
      [{ code: DOMErrorCodes.X_V_TEXT_NO_EXPRESSION }],
    ])
  })

  // #9482
  test('known globals are shadowed by setup bindings', () => {
    const { code } = compileWithVText(`<Comp v-text="isNaN"/>`, {
      bindingMetadata: { isNaN: BindingTypes.SETUP_REF },
      inline: true,
    })
    expect(code).contains(
      '() => ({ textContent: _toDisplayString(isNaN.value) })',
    )
  })

  test.each([true, false])(
    'shadowed globals in compound component expressions (inline: %s)',
    inline => {
      for (const name of ['JSON', 'require']) {
        const value = inline ? `${name}.value` : `$setup.${name}`
        for (const [expression, expected] of [
          [`(${name})`, `(${value})`],
          [`${name} || ''`, `${value} || ''`],
        ]) {
          const { code } = compileWithVText(`<Comp v-text="${expression}"/>`, {
            bindingMetadata: { [name]: BindingTypes.SETUP_REF },
            inline,
          })
          expect(code).contains(
            `() => ({ textContent: _toDisplayString(${expected}) })`,
          )
        }
      }
    },
  )

  test('preserve unshadowed globals in compound component expressions', () => {
    for (const expression of ['(JSON)', "JSON || ''", '(require)']) {
      const { code } = compileWithVText(`<Comp v-text="${expression}"/>`)
      expect(code).not.contains('toDisplayString')
    }
  })

  describe('ignore children in full compile pipeline', () => {
    const compileWithErrors = (template: string) => {
      const errors: DOMErrorCodes[] = []
      const { code } = compile(template, {
        prefixIdentifiers: true,
        onError: err => errors.push(err.code as DOMErrorCodes),
      })
      return { code, errors }
    }

    test('interpolation children', () => {
      const { code, errors } = compileWithErrors(
        `<div v-text="test">{{ msg }}</div>`,
      )
      expect(errors).toEqual([DOMErrorCodes.X_V_TEXT_WITH_CHILDREN])
      expect(code.match(/const x\d+ = _txt\(/g)).toHaveLength(1)
      expect(code).toContain('_setText(x0, _toDisplayString(_ctx.test))')
      expect(code).not.toContain('_ctx.msg')
    })

    test.each([
      [
        'dynamic element children',
        `<div v-text="test"><span :id="x">hi</span></div>`,
        ['_child', '_setProp', 'span', '_ctx.x'],
      ],
      [
        'child component',
        `<div v-text="test"><Child /></div>`,
        ['Child', 'createAssetComponent', '_insert'],
      ],
    ])('%s', (_label, template, forbidden) => {
      const { code, errors } = compileWithErrors(template)
      expect(errors).toEqual([DOMErrorCodes.X_V_TEXT_WITH_CHILDREN])
      for (const token of forbidden) {
        expect(code).not.toContain(token)
      }
    })

    test('component slot children', () => {
      const { code, errors } = compileWithErrors(
        `<Comp v-text="test"><span>slot</span></Comp>`,
      )
      expect(errors).toEqual([DOMErrorCodes.X_V_TEXT_WITH_CHILDREN])
      expect(code).toContain(
        '() => ({ textContent: _toDisplayString(_ctx.test) }), null, 1 /* SINGLE_ROOT */',
      )
      expect(code).not.toContain('span')
      expect(code).not.toContain('default:')
    })

    test('expressionless v-text with interpolation children', () => {
      const { code, errors } = compileWithErrors(`<div v-text>{{ msg }}</div>`)
      expect(errors).toEqual([
        DOMErrorCodes.X_V_TEXT_WITH_CHILDREN,
        DOMErrorCodes.X_V_TEXT_NO_EXPRESSION,
      ])
      expect(code).toContain('_template("<div>", 3)')
      expect(code).not.toContain('_txt(')
      expect(code).not.toContain('_setText')
      expect(code).not.toContain('_ctx.msg')
    })

    test('plain template element with interpolation children', () => {
      const { code, errors } = compileWithErrors(
        `<template v-text="test">{{ msg }}</template>`,
      )
      expect(errors).toEqual([DOMErrorCodes.X_V_TEXT_WITH_CHILDREN])
      expect(code.match(/_insert\(/g)).toHaveLength(1)
      expect(code).not.toContain('_ctx.msg')
    })

    test('structural v-if template preserves children', () => {
      const { code, errors } = compileWithErrors(
        `<template v-if="ok" v-text="test"><span>hi</span></template>`,
      )
      expect(errors).toEqual([])
      expect(code).toContain('_template("<span>hi", 3)')
    })
  })
})
