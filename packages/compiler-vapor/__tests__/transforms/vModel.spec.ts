import { makeCompile } from './_utils'
import {
  IRNodeTypes,
  compile as compileVapor,
  transformChildren,
  transformElement,
  transformVModel,
} from '../../src'
import { BindingTypes, DOMErrorCodes, ErrorCodes } from '@vue/compiler-dom'
import { transformVOn } from '../../src/transforms/vOn'
import { parse } from '@babel/parser'

const compileWithVModel = makeCompile({
  nodeTransforms: [transformElement, transformChildren],
  directiveTransforms: {
    model: transformVModel,
    on: transformVOn,
  },
})

describe('compiler: vModel transform', () => {
  test('should support simple expression', () => {
    const { code, helpers } = compileWithVModel('<input v-model="model" />')
    expect(code).toMatchSnapshot()
    expect(helpers).toContain('applyTextModel')
  })

  test('should support input (text)', () => {
    const { code, helpers } = compileWithVModel(
      '<input type="text" v-model="model" />',
    )
    expect(code).toMatchSnapshot()
    expect(helpers).toContain('applyTextModel')
  })

  test('should support input (radio)', () => {
    const { code, helpers } = compileWithVModel(
      '<input type="radio" v-model="model" />',
    )
    expect(code).toMatchSnapshot()
    expect(helpers).toContain('applyRadioModel')
  })

  test('should support input (checkbox)', () => {
    const { code, helpers } = compileWithVModel(
      '<input type="checkbox" v-model="model" />',
    )
    expect(code).toMatchSnapshot()
    expect(helpers).toContain('applyCheckboxModel')
  })

  test('should support select', () => {
    const { code, helpers } = compileWithVModel('<select v-model="model" />')
    expect(code).toMatchSnapshot()
    expect(helpers).toContain('applySelectModel')
  })

  test('should support textarea', () => {
    const { code, helpers } = compileWithVModel('<textarea v-model="model" />')
    expect(code).toMatchSnapshot()
    expect(helpers).toContain('applyTextModel')
  })

  test('should support input (dynamic type)', () => {
    const { code, helpers } = compileWithVModel(
      '<input :type="foo" v-model="model" />',
    )
    expect(code).toMatchSnapshot()
    expect(helpers).toContain('applyDynamicModel')
  })

  test('should support w/ dynamic v-bind', () => {
    const root1 = compileWithVModel('<input v-bind="obj" v-model="model" />')
    expect(root1.code).toMatchSnapshot()
    expect(root1.helpers).toContain('applyDynamicModel')

    const root2 = compileWithVModel(
      '<input v-bind:[key]="val" v-model="model" />',
    )
    expect(root2.code).toMatchSnapshot()
    expect(root2.helpers).toContain('applyDynamicModel')
  })

  describe('errors', () => {
    test('invalid element', () => {
      const onError = vi.fn()
      compileWithVModel('<span v-model="model" />', { onError })

      expect(onError).toHaveBeenCalledTimes(1)
      expect(onError).toHaveBeenCalledWith(
        expect.objectContaining({
          code: DOMErrorCodes.X_V_MODEL_ON_INVALID_ELEMENT,
        }),
      )
    })

    test('plain elements with argument', () => {
      const onError = vi.fn()
      compileWithVModel('<input v-model:value="model" />', { onError })

      expect(onError).toHaveBeenCalledTimes(1)
      expect(onError).toHaveBeenCalledWith(
        expect.objectContaining({
          code: DOMErrorCodes.X_V_MODEL_ARG_ON_ELEMENT,
        }),
      )
    })

    test('should allow usage on custom element', () => {
      const onError = vi.fn()
      const root = compileWithVModel('<my-input v-model="model" />', {
        onError,
        isCustomElement: tag => tag.startsWith('my-'),
      })
      expect(root.helpers).toContain('applyTextModel')
      expect(onError).not.toHaveBeenCalled()
    })

    test('should raise error if used file input element', () => {
      const onError = vi.fn()
      compileWithVModel(`<input type="file" v-model="test"/>`, {
        onError,
      })
      expect(onError).toHaveBeenCalledWith(
        expect.objectContaining({
          code: DOMErrorCodes.X_V_MODEL_ON_FILE_INPUT_ELEMENT,
        }),
      )
    })

    test('should error on dynamic value binding alongside v-model', () => {
      const onError = vi.fn()
      compileWithVModel(`<input v-model="test" :value="test" />`, {
        onError,
      })
      expect(onError).toHaveBeenCalledWith(
        expect.objectContaining({
          code: DOMErrorCodes.X_V_MODEL_UNNECESSARY_VALUE,
        }),
      )
    })

    test('should error on dynamic value binding alongside v-model on <textarea>', () => {
      const onError = vi.fn()
      compileWithVModel(`<textarea v-model="test" :value="test"></textarea>`, {
        onError,
      })
      expect(onError).toHaveBeenCalledWith(
        expect.objectContaining({
          code: DOMErrorCodes.X_V_MODEL_UNNECESSARY_VALUE,
        }),
      )
    })

    // #3596
    test('should NOT error on static value binding alongside v-model', () => {
      const onError = vi.fn()
      compileWithVModel(`<input v-model="test" value="test" />`, {
        onError,
      })
      expect(onError).not.toHaveBeenCalled()
    })

    test('used on const binding', () => {
      const onError = vi.fn()
      compileWithVModel('<input v-model="c" />', {
        onError,
        bindingMetadata: {
          c: BindingTypes.LITERAL_CONST,
        },
      })

      expect(onError).toHaveBeenCalledTimes(1)
      expect(onError).toHaveBeenCalledWith(
        expect.objectContaining({
          code: ErrorCodes.X_V_MODEL_ON_CONST,
        }),
      )
    })

    test('used on scope variable', () => {
      const onError = vi.fn()
      for (const source of [
        '<div v-for="item in items"><input v-model="item" /></div>',
        '<div v-for="item in items"><input v-model=" item " /></div>',
        '<input v-for="(item, i) in items" v-model="i" />',
        '<Comp v-slot="{ value }"><input v-model="value" /></Comp>',
      ]) {
        compileVapor(source, { prefixIdentifiers: true, onError })
      }
      expect(onError).toHaveBeenCalledTimes(4)
      expect(onError).toHaveBeenCalledWith(
        expect.objectContaining({
          code: ErrorCodes.X_V_MODEL_ON_SCOPE_VARIABLE,
        }),
      )

      const onError2 = vi.fn()
      compileVapor(
        '<div v-for="item in items"><input v-model="item.name" /></div>',
        { prefixIdentifiers: true, onError: onError2 },
      )
      expect(onError2).not.toHaveBeenCalled()
    })
  })

  describe('modifiers', () => {
    test('.number', () => {
      const { code } = compileWithVModel('<input v-model.number="model" />')

      expect(code).toMatchSnapshot()
    })

    test('.trim', () => {
      const { code } = compileWithVModel('<input v-model.trim="model" />')

      expect(code).toMatchSnapshot()
    })

    test('.lazy', () => {
      const { code } = compileWithVModel('<input v-model.lazy="model" />')

      expect(code).toMatchSnapshot()
    })

    test('non-identifier modifiers should be quoted', () => {
      const { code } = compileWithVModel('<input v-model.foo-bar="model" />')

      expect(code).contains(`{ "foo-bar": true }`)
      expect(code).not.contains(`{ foo-bar: true }`)
    })
  })

  test('should support member expression', () => {
    const { code } = compileWithVModel(
      '<input v-model="setupRef.child" /><input v-model="setupLet.child" /><input v-model="setupMaybeRef.child" />',
      {
        bindingMetadata: {
          setupRef: BindingTypes.SETUP_REF,
          setupLet: BindingTypes.SETUP_LET,
          setupMaybeRef: BindingTypes.SETUP_MAYBE_REF,
        },
      },
    )

    expect(code).toMatchSnapshot()
  })

  test('should support member expression w/ inline', () => {
    const { code } = compileWithVModel(
      '<input v-model="setupRef.child" /><input v-model="setupLet.child" /><input v-model="setupMaybeRef.child" />',
      {
        bindingMetadata: {
          setupRef: BindingTypes.SETUP_REF,
          setupLet: BindingTypes.SETUP_LET,
          setupMaybeRef: BindingTypes.SETUP_MAYBE_REF,
        },
        inline: true,
      },
    )

    expect(code).toMatchSnapshot()
  })

  test('should support setup computed binding w/ inline', () => {
    const onError = vi.fn()
    const { code } = compileWithVModel('<input v-model="foo" />', {
      onError,
      inline: true,
      bindingMetadata: { foo: BindingTypes.SETUP_COMPUTED },
    })
    expect(onError).not.toHaveBeenCalled()
    expect(code).contains('_value => (foo.value = _value)')
  })

  describe('component', () => {
    test('v-model for component should work', () => {
      const { code, ir } = compileWithVModel('<Comp v-model="foo" />')
      expect(code).toMatchSnapshot()
      expect(code).contains(`modelValue: _ctx.foo,`)
      expect(code).contains(
        `const _on_update_modelValue = _value => (_ctx.foo = _value)`,
      )
      expect(code).contains(`"onUpdate:modelValue": _on_update_modelValue`)
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'Comp',
        props: [
          [
            {
              key: { content: 'modelValue', isStatic: true },
              model: true,
              modelModifiers: [],
              values: [{ content: 'foo', isStatic: false }],
            },
          ],
        ],
      })
    })

    test('v-model with arguments for component should work', () => {
      const { code, ir } = compileWithVModel('<Comp v-model:bar="foo" />')
      expect(code).toMatchSnapshot()
      expect(code).contains(`bar: _ctx.foo,`)
      expect(code).contains(
        `const _on_update_bar = _value => (_ctx.foo = _value)`,
      )
      expect(code).contains(`"onUpdate:bar": _on_update_bar`)
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'Comp',
        props: [
          [
            {
              key: { content: 'bar', isStatic: true },
              model: true,
              modelModifiers: [],
              values: [{ content: 'foo', isStatic: false }],
            },
          ],
        ],
      })
    })

    test('v-model with dynamic arguments for component should work', () => {
      const { code, ir } = compileWithVModel('<Comp v-model:[arg]="foo" />')
      expect(code).toMatchSnapshot()
      expect(code).contains(
        `() => _mergeProps({
    [_ctx.arg]: _ctx.foo,
    ["onUpdate:" + _ctx.arg]: _value => (_ctx.foo = _value)
  })`,
      )
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'Comp',
        props: [
          {
            key: { content: 'arg', isStatic: false },
            values: [{ content: 'foo', isStatic: false }],
            model: true,
            modelModifiers: [],
          },
        ],
      })
    })

    test('v-model for component should generate modelModifiers', () => {
      const { code, ir } = compileWithVModel(
        '<Comp v-model.trim.bar-baz="foo" />',
      )
      expect(code).toMatchSnapshot()
      expect(code).contain(`const _m = { trim: true, "bar-baz": true }`)
      expect(code).contain(`modelModifiers: _m`)
      expect(code).not.contain(
        `modelModifiers: () => ({ trim: true, "bar-baz": true })`,
      )
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'Comp',
        props: [
          [
            {
              key: { content: 'modelValue', isStatic: true },
              values: [{ content: 'foo', isStatic: false }],
              model: true,
              modelModifiers: ['trim', 'bar-baz'],
            },
          ],
        ],
      })
    })

    test('v-model after dynamic bind keeps model getters', () => {
      const { code } = compileWithVModel(
        '<Comp v-bind="obj" v-model.trim="foo" />',
      )
      expect(code).toMatchSnapshot()
      expect(code).contains(`() => _mergeProps(_ctx.obj, {`)
      expect(code).contains(`modelValue: _ctx.foo`)
      expect(code).contains(
        `const _on_update_modelValue = _value => (_ctx.foo = _value)`,
      )
      expect(code).contains(`"onUpdate:modelValue": _on_update_modelValue`)
      expect(code).contains(`const _m = { trim: true }`)
      expect(code).contains(`modelModifiers: _m`)
      expect(code).not.contains(`modelModifiers: () => ({ trim: true })`)
    })

    test('v-model after object literal v-bind keeps model generated props', () => {
      const { code } = compileWithVModel(
        '<Comp v-bind="{ foo: bar }" v-model:foo="foo" />',
      )

      expect(code).contains(`() => _mergeProps({ foo: _ctx.bar }, {`)
      expect(code).contains(`foo: _ctx.foo`)
      expect(code).contains(
        `const _on_update_foo = _value => (_ctx.foo = _value)`,
      )
      expect(code).contains(`"onUpdate:foo": _on_update_foo`)
      expect(code).toMatchSnapshot()
    })

    test('object literal v-bind after v-model stays dynamic to preserve merge order', () => {
      const { code } = compileWithVModel(
        '<Comp v-model:foo="foo" v-bind="{ foo: bar }" />',
      )

      expect(code).contains(`foo: _ctx.foo`)
      expect(code).contains(
        `const _on_update_foo = _value => (_ctx.foo = _value)`,
      )
      expect(code).contains(`"onUpdate:foo": _on_update_foo`)
      expect(code).contains(`}, { foo: _ctx.bar })`)
      expect(code).toMatchSnapshot()
    })

    test('v-model with arguments for component should generate modelModifiers', () => {
      const { code, ir } = compileWithVModel(
        '<Comp v-model:foo.trim="foo" v-model:bar.number="bar" />',
      )
      expect(code).toMatchSnapshot()
      expect(code).contain(`const _m = { trim: true }`)
      expect(code).contain(`const _m1 = { number: true }`)
      expect(code).contain(`fooModifiers: _m`)
      expect(code).contain(`barModifiers: _m1`)
      expect(code).not.contain(`fooModifiers: () => ({ trim: true })`)
      expect(code).not.contain(`barModifiers: () => ({ number: true })`)
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'Comp',
        props: [
          [
            {
              key: { content: 'foo', isStatic: true },
              values: [{ content: 'foo', isStatic: false }],
              model: true,
              modelModifiers: ['trim'],
            },
            {
              key: { content: 'bar', isStatic: true },
              values: [{ content: 'bar', isStatic: false }],
              model: true,
              modelModifiers: ['number'],
            },
          ],
        ],
      })
    })

    test('v-model with kebab-case argument for component should quote modelModifiers key', () => {
      const cases = [
        '<Comp v-model:foo-bar.trim="foo" />',
        '<Comp v-bind="obj" v-model:foo-bar.trim="foo" />',
      ]

      for (const source of cases) {
        const { code } = compileWithVModel(source)
        expect(code).contain(`const _m = { trim: true }`)
        expect(code).contain(`"foo-barModifiers": _m`)
      }
    })

    test('v-model:model with arguments for component should generate modelModifiers$', () => {
      const { code, ir } = compileWithVModel(
        '<Comp v-model:model.trim="foo" />',
      )
      expect(code).toMatchSnapshot()
      expect(code).contain(`const _m = { trim: true }`)
      expect(code).contain(`modelModifiers$: _m`)
      expect(code).not.contain(`modelModifiers$: () => ({ trim: true })`)
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'Comp',
        props: [
          [
            {
              key: { content: 'model', isStatic: true },
              values: [{ content: 'foo', isStatic: false }],
              model: true,
              modelModifiers: ['trim'],
            },
          ],
        ],
      })
    })

    test('v-model with dynamic arguments for component should generate modelModifiers ', () => {
      const { code, ir } = compileWithVModel(
        '<Comp v-model:[foo].trim="foo" v-model:[bar].number="bar" />',
      )
      expect(code).toMatchSnapshot()
      expect(code).contain(`const _m = { trim: true }`)
      expect(code).contain(`const _m1 = { number: true }`)
      expect(code).contain(
        '["onUpdate:" + _ctx.foo]: _value => (_ctx.foo = _value)',
      )
      expect(code).contain(`[_ctx.foo + "Modifiers"]: _m`)
      expect(code).contain(
        '["onUpdate:" + _ctx.bar]: _value => (_ctx.bar = _value)',
      )
      expect(code).contain(`[_ctx.bar + "Modifiers"]: _m1`)
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'Comp',
        props: [
          {
            key: { content: 'foo', isStatic: false },
            values: [{ content: 'foo', isStatic: false }],
            model: true,
            modelModifiers: ['trim'],
          },
          {
            key: { content: 'bar', isStatic: false },
            values: [{ content: 'bar', isStatic: false }],
            model: true,
            modelModifiers: ['number'],
          },
        ],
      })
    })

    test('component v-model should merge with explicit @update:modelValue', () => {
      const { code } = compileWithVModel(
        '<Comp v-model="counter" @update:modelValue="onUpdate" />',
        {
          inline: true,
          bindingMetadata: {
            counter: BindingTypes.SETUP_REF,
            onUpdate: BindingTypes.SETUP_CONST,
          },
        },
      )

      expect(code).toMatchSnapshot()
      expect(code).toContain(
        `const _on_update_modelValue = _value => (counter.value = _value)`,
      )
      expect(code).toContain(
        `"onUpdate:modelValue": [
      _on_update_modelValue,
      onUpdate
    ]`,
      )
    })
  })

  test('generates dynamic model after dynamic type initialization', () => {
    const source = '<input :type="type" v-model="model" />'
    const reactive = compileVapor(source, { prefixIdentifiers: true }).code
    const constant = compileVapor(source, {
      prefixIdentifiers: true,
      inline: true,
      bindingMetadata: {
        type: BindingTypes.LITERAL_CONST,
        model: BindingTypes.SETUP_REF,
      },
    }).code

    expect(reactive).toMatchSnapshot()
    expect(constant).toMatchSnapshot()
  })

  test('generates listeners on the same element after v-model', () => {
    const { code } = compileVapor(
      '<select v-model="model" @change="onChange"></select>' +
        '<input @input="onInput" v-model="text" @[event]="onEvent" v-on="handlers" />',
      { prefixIdentifiers: true },
    )

    expect(code).toMatchSnapshot()
    expect(code.indexOf('_applySelectModel(n0')).toBeLessThan(
      code.indexOf('_on(n0, "change"'),
    )
    expect(code.indexOf('_applyTextModel(n1')).toBeLessThan(
      code.indexOf('_onBinding(n1'),
    )
    expect(code.indexOf('_applyTextModel(n1')).toBeLessThan(
      code.indexOf('_setDynamicProps(n1'),
    )
  })

  test.each([
    [BindingTypes.SETUP_CONST, false, '_setListener('],
    [BindingTypes.SETUP_REF, false, '_setListener('],
    [BindingTypes.SETUP_CONST, true, '_on('],
  ])(
    'generates bound %s listeners (once: %s) after v-model',
    (binding, once, helper) => {
      const { code } = compileVapor(
        `<input ${once ? 'v-once' : ''} v-model="model" :onInput="handler" />`,
        {
          prefixIdentifiers: true,
          inline: true,
          bindingMetadata: { handler: binding },
        },
      )

      const model = code.indexOf('_applyTextModel(')
      expect(model).toBeGreaterThan(-1)
      expect(code.indexOf(helper)).toBeGreaterThan(model)
    },
  )

  test.each([
    ['prop', '_setDOMProp('],
    ['attr', '_setAttr('],
  ])('keeps explicit :onInput.%s before v-model', (modifier, helper) => {
    const { code } = compileVapor(
      `<input v-model="model" :onInput.${modifier}="handler" />`,
      { prefixIdentifiers: true },
    )

    expect(code.indexOf(helper)).toBeGreaterThan(-1)
    expect(code.indexOf(helper)).toBeLessThan(code.indexOf('_applyTextModel('))
  })

  test.each([
    ['key-only', '@[field.event]="onInput(field.value)"', '_onBinding('],
    ['key-only bound', ':onInput="field.event && (() => {})"', '_setListener('],
    [
      'selector bound',
      ':onInput="field.event === event ? () => {} : null"',
      '_setListener(',
    ],
    [
      'selector',
      'v-on="field.event === event ? { input() {} } : {}"',
      '_setDynamicEvents(',
    ],
  ])(
    'generates %s listeners after v-model in keyed v-for',
    (_, listener, helper) => {
      const { code } = compileVapor(
        `<input v-for="field in fields" :key="field.event"
        :type="field.event === event ? 'text' : 'checkbox'"
        v-model="field.value" ${listener} />`,
        { prefixIdentifiers: true },
      )

      const model = code.indexOf('_applyDynamicModel(')
      const type = code.indexOf(', "type",')
      expect(model).toBeGreaterThan(-1)
      expect(type).toBeGreaterThan(-1)
      expect(type).toBeLessThan(model)
      expect(code.indexOf(helper)).toBeGreaterThan(model)
      expect(code).toContain('_createSelector(')
      expect(code).toMatchSnapshot()
    },
  )

  test.each([false, true])(
    'member expression w/ TS expressions (inline: %s)',
    inline => {
      const { code } = compileVapor(
        `<input v-model="form.a as string" />
        <Comp v-model="form.b satisfies string" />
        <input v-model="form!.c" />
        <input v-model="state!.d" />`,
        {
          prefixIdentifiers: true,
          isTS: true,
          expressionPlugins: ['typescript'],
          inline,
          bindingMetadata: {
            form: BindingTypes.SETUP_REACTIVE_CONST,
            state: BindingTypes.SETUP_REF,
          },
        },
      )
      const form = inline ? 'form' : '$setup.form'
      const state = inline ? 'state.value' : '$setup.state'
      expect(code).toContain(`((${form}.a as string) = _value)`)
      expect(code).toContain(`((${form}.b satisfies string) = _value)`)
      expect(code).toContain(`(${form}!.c = _value)`)
      expect(code).toContain(`(${state}!.d = _value)`)
      expect(() =>
        parse(code, {
          sourceType: 'module',
          plugins: ['typescript'],
          allowReturnOutsideFunction: inline,
        }),
      ).not.toThrow()
    },
  )

  test.each([BindingTypes.SETUP_LET, BindingTypes.SETUP_MAYBE_REF])(
    'member expression w/ TS expressions and %s bindings',
    binding => {
      const { code } = compileVapor(
        `<input v-model="form!.name" />
        <Comp v-model="form![key] as string" />
        <input v-model="form" />`,
        {
          prefixIdentifiers: true,
          isTS: true,
          expressionPlugins: ['typescript'],
          inline: true,
          bindingMetadata: {
            form: binding,
            key: BindingTypes.SETUP_REF,
          },
        },
      )

      expect(code).toContain(`(_unref(form)!.name = _value)`)
      expect(code).toContain(`((_unref(form)![key.value] as string) = _value)`)
      expect(code).toContain(
        `_isRef(form) ? (form.value = _value) : ${
          binding === BindingTypes.SETUP_LET ? '(form = _value)' : 'null'
        }`,
      )
      expect(() =>
        parse(code, {
          sourceType: 'module',
          plugins: ['typescript'],
          allowReturnOutsideFunction: true,
        }),
      ).not.toThrow()
    },
  )

  test('component v-model handlers are declared once per component', () => {
    const { code } = compileVapor(
      '<Comp v-model="foo" v-model:bar="bar" @update:bar="v => log(v)" />' +
        '<Comp v-model="baz" />',
      { prefixIdentifiers: true },
    )
    expect(code).toMatchSnapshot()
    expect(code).toContain(
      'const _on_update_modelValue = _value => (_ctx.foo = _value)',
    )
    expect(code).toContain('const _on_update_bar1 = v => _ctx.log(v)')
    expect(code).toContain(
      'const _on_update_bar = _value => (_ctx.bar = _value)',
    )
    expect(code).toContain(
      'const _on_update_modelValue1 = _value => (_ctx.baz = _value)',
    )
    expect(code).toContain('"onUpdate:modelValue": _on_update_modelValue,')
    expect(code).toContain('"onUpdate:modelValue": _on_update_modelValue1')
    expect(code).not.toContain('() => _value =>')
  })

  test.each([
    ['<Comp v-for="row in rows" v-model="row.text" />', '(_for_item0) => {'],
    [
      '<Outer v-slot="{ row }"><Comp v-model="row.text" /></Outer>',
      '(_slotProps0) => {',
    ],
  ])(
    'component v-model handler is declared in the scope of %s',
    (source, scope) => {
      const { code } = compileVapor(source, { prefixIdentifiers: true })
      expect(code).toMatchSnapshot()
      const declared = code.indexOf('const _on_update_modelValue = _value => (')
      expect(declared).toBeGreaterThan(code.indexOf(scope))
      expect(code.indexOf('(_component_Comp, () => ({')).toBeGreaterThan(
        declared,
      )
      expect(code).toContain('"onUpdate:modelValue": _on_update_modelValue')
    },
  )

  test.each(['<input v-model="_value" />', '<Comp v-model="_value" />'])(
    'does not shadow a setup binding in the v-model setter of %s',
    template => {
      const { code } = compileVapor(template, {
        prefixIdentifiers: true,
        inline: true,
        bindingMetadata: {
          _value: BindingTypes.SETUP_REF,
          _value1: BindingTypes.SETUP_REF,
        },
      })
      expect(code).toContain('_value2 => (_value.value = _value2)')
    },
  )
})
