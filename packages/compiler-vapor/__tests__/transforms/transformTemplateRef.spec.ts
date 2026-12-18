import { BindingTypes } from '@vue/compiler-dom'
import {
  DynamicFlag,
  type ForIRNode,
  IRNodeTypes,
  type IfIRNode,
  transformChildren,
  transformElement,
  transformTemplateRef,
  transformVFor,
  transformVIf,
  transformVSlot,
} from '../../src'
import { makeCompile } from './_utils'

const compileWithTransformRef = makeCompile({
  nodeTransforms: [
    transformVIf,
    transformVFor,
    transformTemplateRef,
    transformElement,
    transformVSlot,
    transformChildren,
  ],
})

describe('compiler: template ref transform', () => {
  test('static ref', () => {
    const { ir, code } = compileWithTransformRef(`<div ref="foo" />`)

    expect(ir.block.dynamic.children[0]).toMatchObject({
      id: 0,
      flags: DynamicFlag.REFERENCED,
    })
    expect([...ir.template.keys()]).toEqual(['<div>'])
    expect(ir.block.operation).lengthOf(1)
    expect(ir.block.operation[0]).toMatchObject({
      type: IRNodeTypes.SET_TEMPLATE_REF,
      element: 0,
      value: {
        content: 'foo',
        isStatic: true,
        loc: {
          start: { line: 1, column: 10, offset: 9 },
          end: { line: 1, column: 15, offset: 14 },
        },
      },
    })
    expect(code).matchSnapshot()
    expect(code).contains('_setStaticTemplateRef(n0, "foo")')
    expect(code).not.contains('_createTemplateRefSetter')
  })

  test('static ref (inline mode)', () => {
    const { code } = compileWithTransformRef(`<div ref="foo" />`, {
      inline: true,
      bindingMetadata: { foo: BindingTypes.SETUP_REF },
    })
    expect(code).matchSnapshot()
    // pass the actual ref and ref key
    expect(code).contains('_setStaticTemplateRef(n0, foo, "foo")')
    expect(code).not.contains('_createTemplateRefSetter')
  })

  test('static ref (inline mode, setup computed)', () => {
    const { code } = compileWithTransformRef(`<div ref="foo" />`, {
      inline: true,
      bindingMetadata: { foo: BindingTypes.SETUP_COMPUTED },
    })
    // pass the actual ref and ref key, same as SETUP_REF
    expect(code).contains('_setStaticTemplateRef(n0, foo, null, "foo")')
  })

  test('multiple static refs', () => {
    const { code } = compileWithTransformRef(
      `<div ref="foo" /><div ref="bar" />`,
    )
    expect(code).matchSnapshot()
    // every static ref lowers to the stateless helper, regardless of how many
    // other operations the block has
    expect(code).contains('_setStaticTemplateRef(n0, "foo")')
    expect(code).contains('_setStaticTemplateRef(n1, "bar")')
    expect(code).not.contains('_createTemplateRefSetter')
    expect(code).not.contains('_setTemplateRefBinding')
  })

  test('static and dynamic refs', () => {
    const { code } = compileWithTransformRef(
      `<div ref="foo" /><div :ref="bar" />`,
    )
    expect(code).matchSnapshot()
    expect(code).not.contains('_createTemplateRefSetter')
    expect(code).contains('_setStaticTemplateRef(n0, "foo")')
    expect(code).contains('_setTemplateRefBinding(n1, () => _ctx.bar)')
    expect(code).not.contains('_setTemplateRefBinding(n1, () => _ctx.bar,')
  })

  test('dynamic and static refs', () => {
    const { code } = compileWithTransformRef(
      `<div :ref="bar" /><div ref="foo" />`,
    )
    expect(code).matchSnapshot()
    expect(code).not.contains('_createTemplateRefSetter')
    expect(code).contains('_setTemplateRefBinding(n0, () => _ctx.bar)')
    expect(code).not.contains('_setTemplateRefBinding(n0, () => _ctx.bar,')
    expect(code).contains('_setStaticTemplateRef(n1, "foo")')
  })

  test('component static ref', () => {
    const { code } = compileWithTransformRef(`<Foo ref="foo" />`)
    expect(code).matchSnapshot()
    expect(code).contains('_setStaticTemplateRef(n0, "foo")')
    expect(code).not.contains('_createTemplateRefSetter')
    expect(code).not.contains('_setTemplateRefBinding')
  })

  test('dynamic component static ref', () => {
    const { code } = compileWithTransformRef(
      `<component :is="view" ref="foo" />`,
    )
    expect(code).matchSnapshot()
    expect(code).contains('_setStaticTemplateRef(n0, "foo")')
    expect(code).not.contains('_createTemplateRefSetter')
    expect(code).not.contains('_setTemplateRefBinding')
  })

  test('dynamic ref', () => {
    const { ir, code } = compileWithTransformRef(`<div :ref="foo" />`)

    expect(ir.block.dynamic.children[0]).toMatchObject({
      id: 0,
      flags: DynamicFlag.REFERENCED,
    })
    expect([...ir.template.keys()]).toEqual(['<div>'])
    expect(ir.block.effect).toMatchObject([
      {
        operations: [
          {
            type: IRNodeTypes.SET_TEMPLATE_REF,
            element: 0,
            value: {
              content: 'foo',
              isStatic: false,
            },
          },
        ],
      },
    ])
    expect(code).matchSnapshot()
    expect(code).contains('_setTemplateRefBinding(n0, () => _ctx.foo)')
    expect(code).not.contains('_createTemplateRefSetter')
    expect(code).not.contains('_renderEffect')
  })

  test('dynamic ref (inline mode)', () => {
    const { code } = compileWithTransformRef(`<div :ref="foo" />`, {
      inline: true,
      bindingMetadata: { foo: BindingTypes.SETUP_REF },
    })
    expect(code).matchSnapshot()
    expect(code).contains(
      '_setTemplateRefBinding(n0, () => foo, undefined, "foo")',
    )
    expect(code).not.contains('_createTemplateRefSetter')
  })

  test('multiple dynamic refs', () => {
    const { code } = compileWithTransformRef(
      `<div :ref="foo" /><div :ref="bar" />`,
    )
    expect(code).matchSnapshot()
    expect(code).contains('const _setTemplateRef = _createTemplateRefSetter()')
    expect(code).contains('_renderEffect(() => {')
    expect(code).contains('_setTemplateRef(n0, _ctx.foo)')
    expect(code).contains('_setTemplateRef(n1, _ctx.bar)')
    expect(code).not.contains('_setTemplateRefBinding')
  })

  test('dynamic and function refs', () => {
    const { code } = compileWithTransformRef(
      `<div :ref="foo" /><div :ref="bar => { foo.value = bar }" />`,
    )
    expect(code).matchSnapshot()
    expect(code).contains('const _setTemplateRef = _createTemplateRefSetter()')
    expect(code).contains('_renderEffect(() => {')
    expect(code).contains('_setTemplateRef(n0, _foo)')
    expect(code).contains('_setTemplateRef(n1, bar => { _foo.value = bar })')
    expect(code).not.contains('_setTemplateRefBinding')
  })

  test('dynamic ref in slot needs no owner setter', () => {
    const { code } = compileWithTransformRef(
      `<Comp><div :ref="refName" /></Comp>`,
    )

    expect(code).toMatchSnapshot()
    // the helper resolves the ref owner at runtime via getScopeOwner(), so the
    // owner's setter no longer has to be allocated and threaded into the slot
    expect(code).contains('_setTemplateRefBinding(n0, () => _ctx.refName)')
    expect(code).not.contains('_createTemplateRefSetter')
  })

  test('static ref in slot uses the stateless helper', () => {
    const { code } = compileWithTransformRef(`<Comp><div ref="foo" /></Comp>`)

    expect(code).toMatchSnapshot()
    expect(code).contains('_setStaticTemplateRef(n0, "foo")')
    expect(code).not.contains('_createTemplateRefSetter')
  })

  test('simple function ref', () => {
    const { code } = compileWithTransformRef(
      `<div :ref="bar => { foo.value = bar }" />`,
    )

    expect(code).toMatchSnapshot()
    expect(code).contains(
      '_setTemplateRefBinding(n0, () => bar => { _ctx.foo.value = bar })',
    )
    expect(code).not.contains('_createTemplateRefSetter')
    expect(code).not.contains('_renderEffect')
  })

  test('function ref', () => {
    const { ir, code } = compileWithTransformRef(
      `<div :ref="bar => {
        foo.value = bar
        ;({ baz } = bar)
        console.log(foo.value, baz)
      }" />`,
    )
    expect(ir.block.dynamic.children[0]).toMatchObject({
      id: 0,
      flags: DynamicFlag.REFERENCED,
    })
    expect([...ir.template.keys()]).toEqual(['<div>'])
    expect(ir.block.effect).toMatchObject([
      {
        operations: [
          {
            type: IRNodeTypes.SET_TEMPLATE_REF,
            element: 0,
            value: {
              isStatic: false,
            },
          },
        ],
      },
    ])
    expect(code).toMatchSnapshot()
    expect(code).contains('const _setTemplateRef = _createTemplateRefSetter()')
    expect(code).contains(`_setTemplateRef(n0, bar => {
        _foo.value = bar
        ;({ baz: _ctx.baz } = bar)
        console.log(_foo.value, _ctx.baz)
      })`)
  })

  test('ref + v-if', () => {
    const { ir, code } = compileWithTransformRef(
      `<div ref="foo" v-if="true" />`,
    )

    const op = ir.block.dynamic.children[0].operation as IfIRNode
    expect(op.type).toBe(IRNodeTypes.IF)

    const { positive } = op
    expect(positive.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_TEMPLATE_REF,
        element: 2,
        value: {
          content: 'foo',
          isStatic: true,
        },
        effect: false,
      },
    ])
    expect(code).matchSnapshot()
    expect(code).contains('_setStaticTemplateRef(n2, "foo")')
    expect(code).not.contains('_createTemplateRefSetter')
  })

  test('ref + v-for', () => {
    const { ir, code } = compileWithTransformRef(
      `<div ref="foo" v-for="item in [1,2,3]" />`,
    )

    const { render } = ir.block.dynamic.children[0].operation as ForIRNode
    expect(render.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_TEMPLATE_REF,
        element: 2,
        value: {
          content: 'foo',
          isStatic: true,
        },
        refFor: true,
        effect: false,
      },
    ])
    expect(code).matchSnapshot()
    expect(code).contains('const _setTemplateRef = _createTemplateRefSetter()')
    expect(code).contains('_setTemplateRef(n2, "foo", true)')
  })

  test('dynamic ref + v-for', () => {
    const { code } = compileWithTransformRef(
      `<div :ref="foo" v-for="item in [1,2,3]" />`,
    )

    expect(code).matchSnapshot()
    expect(code).contains('const _setTemplateRef = _createTemplateRefSetter()')
    expect(code).contains(
      '_renderEffect(() => _setTemplateRef(n2, _ctx.foo, true))',
    )
    expect(code).not.contains('_setTemplateRefBinding')
  })

  // #9482
  test('known globals are shadowed by setup bindings', () => {
    const { code } = compileWithTransformRef(`<div :ref="isNaN" />`, {
      bindingMetadata: { isNaN: BindingTypes.SETUP_REF },
    })
    expect(code).contains('_setTemplateRefBinding(n0, () => $setup.isNaN)')
  })

  test('function ref assigning its element to a setup let binding', () => {
    const { code } = compileWithTransformRef(`<div :ref="el => foo = el" />`, {
      inline: true,
      bindingMetadata: { foo: BindingTypes.SETUP_LET },
    })
    expect(code).contains(
      '_setTemplateRefBinding(n0, () => el => _isRef(foo) ? foo.value = el : foo = el)',
    )
  })

  test.each([
    `<Comp><template #foo ref="foo"><div /></template><span /></Comp>`,
    `<template v-if="ok" ref="foo"><div /></template>`,
    `<template v-for="item in list" :ref="foo"><div /></template>`,
  ])('ref on a <template> v-if, v-for or slot: %s', template => {
    const { code } = compileWithTransformRef(template)
    // same as vdom: a ref on a <template> v-if, v-for or slot is ignored
    expect(code).not.contains('TemplateRef')
  })

  test.each([BindingTypes.SETUP_LET, BindingTypes.SETUP_MAYBE_REF])(
    'static ref with %s uses general template ref setter',
    binding => {
      const { code } = compileWithTransformRef(`<div ref="foo" />`, {
        inline: true,
        bindingMetadata: { foo: binding },
      })
      expect(code).contains('_createTemplateRefSetter()')
      expect(code).contains('_setTemplateRef(n0, foo, null, "foo")')
      expect(code).not.contains('_setStaticTemplateRef')
    },
  )
})
