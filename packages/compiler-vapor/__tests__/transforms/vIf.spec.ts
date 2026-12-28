import { makeCompile } from './_utils'
import {
  type ForIRNode,
  IRNodeTypes,
  type IfIRNode,
  transformChildren,
  transformComment,
  transformElement,
  transformSlotOutlet,
  transformTemplateRef,
  transformText,
  transformVBind,
  transformVFor,
  transformVIf,
  transformVOn,
  transformVOnce,
  transformVShow,
  transformVText,
} from '../../src'
import {
  BindingTypes,
  ErrorCodes,
  NodeTypes,
  type RootNode,
} from '@vue/compiler-dom'
import { VaporIfFlags } from '@vue/shared'

const compileWithVIf = makeCompile({
  nodeTransforms: [
    transformVOnce,
    transformVIf,
    transformVFor,
    transformSlotOutlet,
    transformText,
    transformTemplateRef,
    transformElement,
    transformComment,
    transformChildren,
  ],
  directiveTransforms: {
    text: transformVText,
  },
})

describe('compiler: v-if', () => {
  test('basic v-if', () => {
    const { code, helpers, ir } = compileWithVIf(`<div v-if="ok">{{msg}}</div>`)

    expect(helpers).contains('createIf')

    expect([...ir.template.keys()]).toEqual(['<div> '])

    const op = ir.block.dynamic.children[0].operation
    expect(op).toMatchObject({
      type: IRNodeTypes.IF,
      id: 0,
      condition: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'ok',
        isStatic: false,
      },
      positive: {
        type: IRNodeTypes.BLOCK,
        dynamic: {
          children: [{ template: 0 }],
        },
      },
    })
    expect(ir.block.returns).toEqual([0])

    expect(ir.block.dynamic).toMatchObject({
      children: [{ id: 0 }],
    })

    expect(ir.block.effect).toEqual([])
    expect((op as IfIRNode).positive.effect).lengthOf(1)
    expect((op as IfIRNode).positiveMultiRoot).toBe(false)
    expect((op as IfIRNode).positiveNoScope).toBe(true)

    expect(code).matchSnapshot()
  })

  test('omits default single-root flags when branch needs scope', () => {
    const { code } = compileWithVIf(`<div v-if="ok" ref="el">{{ msg }}</div>`)

    expect(code).contains(`const n0 = _createIf(() => (_ctx.ok), () => {`)
    expect(code).not.contains(`}, null, 1)`)
  })

  test('marks pure static single-root branch as no-scope', () => {
    const { code } = compileWithVIf(`<div v-if="ok">static</div>`)

    expect(code).contains(`_createIf(() => (_ctx.ok), t0, 0, 1)`)
  })

  test('marks pure static multi-root branch as no-scope', () => {
    const { code } = compileWithVIf(
      `<template v-if="ok"><div>one</div><p>two</p></template>`,
    )

    expect(code).contains(`}, 0, 1, 1)`)
  })

  // SSR wraps every branch whose only child is not an element in a fragment,
  // comments included: the client branch must own that range
  test('marks a comment-only branch as multi-root', () => {
    const { code } = compileWithVIf(`<template v-if="ok"><!--C--></template>`, {
      comments: true,
    })

    expect(code).contains(`_createIf(() => (_ctx.ok), t0, 0, 1, 1)`)
  })

  test('packs once flag', () => {
    const { code } = compileWithVIf(`<div v-if="ok" v-once />`)

    expect(code).contains(`_createIf(() => (_ctx.ok), t0, 1 /* ONCE */)`)
  })

  test('packs branch index', () => {
    const { code } = compileWithVIf(
      `<div v-if="foo">foo</div><div v-else>bar</div>`,
    )

    expect(code).contains(`const _if = _i => (_i ? t1() : t0())`)
    expect(code).contains(
      `_createIf(() => (_ctx.foo) ? 0 : 1, _if, ${VaporIfFlags.CHAIN | (1 << VaporIfFlags.INDEX_SHIFT)} /* CHAIN, KEYED_INDEX_0 */, 3)`,
    )
  })

  test('does not mark scoped branches as no-scope', () => {
    const directiveTransforms = {
      text: transformVText,
      bind: transformVBind,
      on: transformVOn,
      show: transformVShow,
    }
    const cases = [
      `<div v-if="ok" @click="foo"></div>`,
      `<Comp v-if="ok" />`,
      `<div v-if="ok" ref="el"></div>`,
      `<div v-if="ok" v-show="bar"></div>`,
      `<select v-if="ok" :value="val"><option>a</option></select>`,
      `<div v-if="ok"><span v-if="bar" /></div>`,
    ]

    for (const source of cases) {
      const { ir } = compileWithVIf(source, { directiveTransforms })
      const op = ir.block.dynamic.children[0].operation as IfIRNode
      expect(op.positiveNoScope, source).toBe(false)
    }
  })

  test('marks single-effect and single-component branches as no-scope', () => {
    const directiveTransforms = {
      text: transformVText,
      bind: transformVBind,
      on: transformVOn,
      show: transformVShow,
    }
    for (const source of [
      `<div v-if="ok">{{ msg }}</div>`,
      `<div v-if="ok" :class="foo"></div>`,
      `<template v-if="ok"><div/>{{ msg }}</template>`,
    ]) {
      const { ir } = compileWithVIf(source, { directiveTransforms })
      const op = ir.block.dynamic.children[0].operation as IfIRNode
      expect(op.positiveNoScope, source).toBe(true)
    }

    const { ir: compIr } = compileWithVIf(`<Comp v-if="ok" />`, {
      directiveTransforms,
      bindingMetadata: { Comp: BindingTypes.SETUP_CONST },
    })
    expect(
      (compIr.block.dynamic.children[0].operation as IfIRNode).positiveNoScope,
    ).toBe(true)
  })

  test('multiple v-if at root', () => {
    const { code, ir } = compileWithVIf(
      `<div v-if="foo">foo</div><div v-else-if="bar">bar</div><div v-if="baz">baz</div>`,
    )

    expect(code).toMatchSnapshot()
    expect(code).contains(`_template("<div>foo", 2)`)
    expect(code).contains(`_template("<div>bar", 2)`)
    expect(code).contains(`_template("<div>baz", 2)`)
    expect([...ir.template.keys()]).toMatchObject([
      '<div>foo',
      '<div>bar',
      '<div>baz',
    ])
  })

  test('v-if and extra at root', () => {
    const { code, ir } = compileWithVIf(
      `<div v-if="foo">foo</div><div v-else-if="bar">bar</div><div>baz</div>`,
    )

    expect(code).toMatchSnapshot()
    expect(code).contains(`_template("<div>foo", 2)`)
    expect(code).contains(`_template("<div>bar", 2)`)
    expect(code).contains(`_template("<div>baz", 2)`)
    expect([...ir.template.keys()]).toMatchObject([
      '<div>foo',
      '<div>bar',
      '<div>baz',
    ])
  })

  test('template v-if', () => {
    const { code, ir } = compileWithVIf(
      `<template v-if="ok"><div/>hello<p v-text="msg"/></template>`,
    )
    expect(code).matchSnapshot()

    expect([...ir.template.keys()]).toEqual(['<div>', 'hello', '<p> '])
    expect(ir.block.effect).toEqual([])
    const op = ir.block.dynamic.children[0].operation as IfIRNode
    expect(op.positive.effect).toMatchObject([
      {
        operations: [
          {
            type: IRNodeTypes.SET_TEXT,
            element: 4,
            values: [
              {
                content: 'msg',
                type: NodeTypes.SIMPLE_EXPRESSION,
                isStatic: false,
              },
            ],
          },
        ],
      },
    ])
    expect(op.positive.dynamic).toMatchObject({
      id: 1,
      children: {
        2: {
          id: 4,
        },
      },
    })
  })

  test('template v-if (text)', () => {
    const { code, ir } = compileWithVIf(`<template v-if="foo">hello</template>`)

    expect(code).toMatchSnapshot()
    expect(code).contains(`_createIf(() => (_ctx.foo), t0, 0, 1, 1)`)
    expect(code).toContain('_template("hello", 2)')
    expect([...ir.template.keys()]).toMatchObject(['hello'])
  })

  test('template v-if (single element)', () => {
    // single element should not wrap with fragment
    const { code, ir } = compileWithVIf(
      `<template v-if="foo"><div>hi</div></template>`,
    )

    expect(code).toMatchSnapshot()
    expect(code).toContain('_template("<div>hi", 3)')
    expect([...ir.template.keys()]).toMatchObject(['<div>hi'])
  })

  test('template v-if (multiple element)', () => {
    const { code, ir } = compileWithVIf(
      `<template v-if="foo"><div>hi</div><div>ho</div></template>`,
    )

    expect(code).toMatchSnapshot()
    expect(code).toContain('_template("<div>hi", 2)')
    expect(code).toContain('_template("<div>ho", 2)')
    expect([...ir.template.keys()]).toMatchObject(['<div>hi', '<div>ho'])
    const op = ir.block.dynamic.children[0].operation as IfIRNode
    expect(op.positiveMultiRoot).toBe(true)
    expect(op.positiveNoScope).toBe(true)
  })

  test('template v-if (with v-for inside)', () => {
    const { code, ir } = compileWithVIf(
      `<template v-if="foo"><div v-for="i in list"/></template>`,
    )

    expect(code).toMatchSnapshot()
    expect(code).toContain('_template("<div>")')
    expect([...ir.template.keys()]).toMatchObject(['<div>'])
  })

  test('template v-if (with v-for on same element)', () => {
    const { code, ir, helpers } = compileWithVIf(
      `<template v-if="arr.length > 0" v-for="(item, index) in arr" :key="index">
        <div>item: {{ item }}</div>
      </template>`,
    )

    expect(code).toMatchSnapshot()
    // should generate both createIf and createFor
    expect(helpers).toContain('createIf')
    expect(helpers).toContain('createFor')
    // v-if should wrap v-for
    const op = ir.block.dynamic.children[0].operation
    expect(op).toMatchObject({
      type: IRNodeTypes.IF,
    })
  })

  test('v-if in template v-for keeps its branch shape', () => {
    const { ir, helpers } = compileWithVIf(
      `<template v-for="item in list">
        <span v-if="item.ok">
          <span>{{ item.text }}</span>
        </span>
      </template>`,
    )

    expect(helpers).toContain('createIf')
    expect(helpers).toContain('createFor')

    const forOp = ir.block.dynamic.children[0].operation
    expect(forOp).toMatchObject({
      type: IRNodeTypes.FOR,
    })

    const ifOp = (forOp as any).render.dynamic.children[0].operation as IfIRNode
    expect(ifOp.positiveMultiRoot).toBe(false)
    expect(ifOp.positiveNoScope).toBe(true)
  })

  test('template v-if + normal v-else', () => {
    const { code, ir } = compileWithVIf(
      `<template v-if="foo"><div>hi</div><div>ho</div></template><div v-else/>`,
    )

    expect(code).toMatchSnapshot()
    expect(code).toContain('_template("<div>hi", 2)')
    expect(code).toContain('_template("<div>ho", 2)')
    expect(code).toContain('_template("<div>", 3)')
    expect([...ir.template.keys()]).toMatchObject([
      '<div>hi',
      '<div>ho',
      '<div>',
    ])
    const op = ir.block.dynamic.children[0].operation as IfIRNode
    expect(op.positiveMultiRoot).toBe(true)
    expect(op.positiveNoScope).toBe(true)
    expect(op.negativeMultiRoot).toBe(false)
    expect(op.negativeNoScope).toBe(true)
  })

  test('dedupe same template', () => {
    const { code, ir } = compileWithVIf(
      `<div v-if="ok">hello</div><div v-if="ok">hello</div>`,
    )
    expect(code).matchSnapshot()
    expect([...ir.template.keys()]).toEqual(['<div>hello'])
    expect(ir.block.returns).toEqual([0, 3])
  })

  test('v-if with v-once', () => {
    const { code, ir, helpers } = compileWithVIf(
      `<div v-if="ok" v-once>{{ msg }}</div>`,
    )
    expect(code).matchSnapshot()
    expect(helpers).contains('createIf')
    expect([...ir.template.keys()]).toEqual(['<div> '])
  })

  test('component v-if', () => {
    const { code, ir, helpers } = compileWithVIf(
      `<Component v-if="ok"></Component>`,
    )
    expect(code).matchSnapshot()
    expect(helpers).contains('createIf')
    expect(ir.block.effect).lengthOf(0)
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.IF,
      id: 0,
      condition: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'ok',
        isStatic: false,
      },
      positive: {
        type: IRNodeTypes.BLOCK,
        dynamic: {
          children: [
            {
              operation: {
                asset: true,
                tag: 'Component',
                type: IRNodeTypes.CREATE_COMPONENT_NODE,
              },
            },
          ],
        },
      },
    })
    expect(ir.block.returns).toEqual([0])
  })

  test('v-if + v-else', () => {
    const { code, ir, helpers } = compileWithVIf(`<div v-if="ok"/><p v-else/>`)
    expect(code).matchSnapshot()
    expect([...ir.template.keys()]).toEqual(['<div>', '<p>'])

    expect(helpers).contains('createIf')
    expect(ir.block.effect).lengthOf(0)
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.IF,
      id: 0,
      condition: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'ok',
        isStatic: false,
      },
      positive: {
        type: IRNodeTypes.BLOCK,
        dynamic: {
          children: [{ template: 0 }],
        },
      },
      negative: {
        type: IRNodeTypes.BLOCK,
        dynamic: {
          children: [{ template: 1 }],
        },
      },
    })
    expect(ir.block.returns).toEqual([0])
  })

  test('v-if + v-else-if', () => {
    const { code, ir } = compileWithVIf(
      `<div v-if="ok"/><p v-else-if="orNot"/>`,
    )
    expect(code).matchSnapshot()
    expect([...ir.template.keys()]).toEqual(['<div>', '<p>'])

    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.IF,
      id: 0,
      condition: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'ok',
        isStatic: false,
      },
      positive: {
        type: IRNodeTypes.BLOCK,
        dynamic: {
          children: [{ template: 0 }],
        },
      },
      negative: {
        type: IRNodeTypes.IF,
        condition: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'orNot',
          isStatic: false,
        },
        positive: {
          type: IRNodeTypes.BLOCK,
          dynamic: {
            children: [{ template: 1 }],
          },
        },
      },
    })
    expect(ir.block.returns).toEqual([0])
  })

  test('v-if + v-else-if + v-else', () => {
    const { code, ir } = compileWithVIf(
      `<div v-if="ok"/><p v-else-if="orNot"/><p v-else-if="false"/><template v-else>fine</template>`,
    )
    expect(code).matchSnapshot()
    expect([...ir.template.keys()]).toEqual(['<div>', '<p>', 'fine'])

    expect(ir.block.returns).toEqual([0])
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.IF,
      id: 0,
      positive: {
        type: IRNodeTypes.BLOCK,
        dynamic: {
          children: [{ template: 0 }],
        },
      },
      negative: {
        type: IRNodeTypes.IF,
        positive: {
          type: IRNodeTypes.BLOCK,
          dynamic: {
            children: [{ template: 1 }],
          },
        },
        negative: {
          type: IRNodeTypes.IF,
          negative: {
            type: IRNodeTypes.BLOCK,
            dynamic: {
              children: [{ template: 2 }],
            },
          },
        },
      },
    })

    const op = ir.block.dynamic.children[0].operation as IfIRNode
    const nested = op.negative as IfIRNode
    const innermost = nested.negative as IfIRNode

    expect(op.positiveMultiRoot).toBe(false)
    expect(op.positiveNoScope).toBe(true)
    expect(nested.positiveMultiRoot).toBe(false)
    expect(nested.positiveNoScope).toBe(true)
    expect(innermost.positiveMultiRoot).toBe(false)
    expect(innermost.positiveNoScope).toBe(true)
    expect(innermost.negativeMultiRoot).toBe(true)
    expect(innermost.negativeNoScope).toBe(true)
  })

  test('v-if + v-if / v-else[-if]', () => {
    const { code } = compileWithVIf(
      `<div>
        <span v-if="foo">foo</span>
        <span v-if="bar">bar</span>
        <span v-else>baz</span>
      </div>`,
    )
    expect(code).toMatchSnapshot()
  })

  test('comment between branches', () => {
    const { code, ir } = compileWithVIf(`
      <div v-if="ok"/>
      <!--foo-->
      <p v-else-if="orNot"/>
      <!--bar-->
      <template v-else>fine</template>
      <div v-text="text" />
    `)
    expect(code).matchSnapshot()
    expect([...ir.template.keys()]).toEqual([
      '<div>',
      '<!--foo-->',
      '<p>',
      '<!--bar-->',
      'fine',

      '<div> ',
    ])
  })

  test('v-on with v-if', () => {
    const { code, ir } = compileWithVIf(
      `<button v-on="{ click: clickEvent }" v-if="true">w/ v-if</button>`,
    )
    expect(code).toMatchSnapshot()
    expect([...ir.template.keys()]).toEqual(['<button>w/ v-if'])

    expect(ir.block.returns).toEqual([0])
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.IF,
      condition: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'true',
        isStatic: false,
      },
      positive: {
        type: IRNodeTypes.BLOCK,
        dynamic: {
          children: [{ template: 0 }],
        },
      },
    })
  })

  describe('errors', () => {
    test('error on v-else missing adjacent v-if', () => {
      const onError = vi.fn()

      {
        const { ir } = compileWithVIf(`<div v-else/>`, { onError })
        expect(onError.mock.calls[0]).toMatchObject([
          {
            code: ErrorCodes.X_V_ELSE_NO_ADJACENT_IF,
            loc: ir.node.loc,
          },
        ])
      }

      {
        const { ir } = compileWithVIf(`<div/><div v-else/>`, {
          onError,
        })
        expect(onError.mock.calls[1]).toMatchObject([
          {
            code: ErrorCodes.X_V_ELSE_NO_ADJACENT_IF,
            loc: (ir.block.node as RootNode).children[1].loc,
          },
        ])
      }

      {
        const { ir } = compileWithVIf(`<div/>foo<div v-else/>`, { onError })
        expect(onError.mock.calls[2]).toMatchObject([
          {
            code: ErrorCodes.X_V_ELSE_NO_ADJACENT_IF,
            loc: (ir.block.node as RootNode).children[2].loc,
          },
        ])
      }

      {
        const { ir } = compileWithVIf(`<div v-if="bar"/>foo<div v-else/>`, {
          onError,
        })
        expect(onError.mock.calls[3]).toMatchObject([
          {
            code: ErrorCodes.X_V_ELSE_NO_ADJACENT_IF,
            loc: (ir.block.node as RootNode).children[2].loc,
          },
        ])
      }

      // Non-breaking space
      {
        const { ir } = compileWithVIf(`<div v-if="bar"/>\u00a0<div v-else/>`, {
          onError,
        })
        expect(onError.mock.calls[4]).toMatchObject([
          {
            code: ErrorCodes.X_V_ELSE_NO_ADJACENT_IF,
            loc: (ir.block.node as RootNode).children[2].loc,
          },
        ])
      }
    })

    test('error on v-else-if missing adjacent v-if or v-else-if', () => {
      const onError = vi.fn()
      {
        const { ir } = compileWithVIf(`<div v-else-if="foo"/>`, {
          onError,
        })
        expect(onError.mock.calls[0]).toMatchObject([
          {
            code: ErrorCodes.X_V_ELSE_NO_ADJACENT_IF,
            loc: ir.node.loc,
          },
        ])
      }
      {
        const { ir } = compileWithVIf(`<div/><div v-else-if="foo"/>`, {
          onError,
        })
        expect(onError.mock.calls[1]).toMatchObject([
          {
            code: ErrorCodes.X_V_ELSE_NO_ADJACENT_IF,
            loc: (ir.block.node as RootNode).children[1].loc,
          },
        ])
      }
      {
        const { ir } = compileWithVIf(`<div/>foo<div v-else-if="foo"/>`, {
          onError,
        })
        expect(onError.mock.calls[2]).toMatchObject([
          {
            code: ErrorCodes.X_V_ELSE_NO_ADJACENT_IF,
            loc: (ir.block.node as RootNode).children[2].loc,
          },
        ])
      }
      {
        const { ir } = compileWithVIf(
          `<div v-if="bar"/>foo<div v-else-if="foo"/>`,
          { onError },
        )
        expect(onError.mock.calls[3]).toMatchObject([
          {
            code: ErrorCodes.X_V_ELSE_NO_ADJACENT_IF,
            loc: (ir.block.node as RootNode).children[2].loc,
          },
        ])
      }
      {
        // Non-breaking space
        const { ir } = compileWithVIf(
          `<div v-if="bar"/>\u00a0<div v-else-if="foo"/>`,
          { onError },
        )
        expect(onError.mock.calls[4]).toMatchObject([
          {
            code: ErrorCodes.X_V_ELSE_NO_ADJACENT_IF,
            loc: (ir.block.node as RootNode).children[2].loc,
          },
        ])
      }

      {
        const { ir } = compileWithVIf(
          `<div v-if="notOk"/><div v-else/><div v-else-if="ok"/>`,
          { onError },
        )
        expect(onError.mock.calls[5]).toMatchObject([
          {
            code: ErrorCodes.X_V_ELSE_NO_ADJACENT_IF,
            loc: (ir.block.node as RootNode).children[2].loc,
          },
        ])
      }
    })

    test('error on adjacent v-else', () => {
      const onError = vi.fn()

      const { ir } = compileWithVIf(
        `<div v-if="false"/><div v-else/><div v-else/>`,
        { onError },
      )

      expect(onError.mock.calls[0]).toMatchObject([
        {
          code: ErrorCodes.X_V_ELSE_NO_ADJACENT_IF,
          loc: (ir.block.node as RootNode).children[2].loc,
        },
      ])
    })

    test('error on same key in v-if/else branches', () => {
      const codes = (src: string) => {
        const onError = vi.fn()
        compileWithVIf(src, { onError })
        return onError.mock.calls.map(([e]) => e.code)
      }

      expect(codes(`<Comp v-if="ok" key="k"/><Comp2 v-else key="k"/>`)).toEqual(
        [ErrorCodes.X_V_IF_SAME_KEY],
      )
      expect(
        codes(
          `<Comp v-if="ok" key="a"/><Comp2 v-else-if="ok2" key="k"/><Comp3 v-else key="k"/>`,
        ),
      ).toEqual([ErrorCodes.X_V_IF_SAME_KEY])
      expect(
        codes(
          `<Comp v-if="ok" key="k"/><Comp2 v-else-if="ok2" key="b"/><Comp3 v-else key="k"/>`,
        ),
      ).toEqual([ErrorCodes.X_V_IF_SAME_KEY])
      expect(codes(`<div v-if="ok" key="k"/><div v-else key="k"/>`)).toEqual([
        ErrorCodes.X_V_IF_SAME_KEY,
      ])
      expect(
        codes(
          `<template v-if="ok" key="k"><div/></template><template v-else key="k"><div/></template>`,
        ),
      ).toEqual([ErrorCodes.X_V_IF_SAME_KEY])

      // a duplicated dynamic key is caught as well
      expect(
        codes(`<Comp v-if="ok" :key="k"/><Comp2 v-else :key="k"/>`),
      ).toEqual([ErrorCodes.X_V_IF_SAME_KEY])
    })

    test('no error on unique keys in v-if/else branches', () => {
      const codes = (src: string) => {
        const onError = vi.fn()
        compileWithVIf(src, { onError })
        return onError.mock.calls.map(([e]) => e.code)
      }

      expect(codes(`<Comp v-if="ok" key="a"/><Comp2 v-else key="b"/>`)).toEqual(
        [],
      )
      expect(codes(`<Comp v-if="ok" key="a"/><Comp2 v-else/>`)).toEqual([])
      expect(codes(`<Comp v-if="ok"/><Comp2 v-else key="b"/>`)).toEqual([])
      expect(
        codes(`<Comp v-if="ok" :key="a"/><Comp2 v-else :key="b"/>`),
      ).toEqual([])
      // two independent v-if chains may reuse the same key
      expect(
        codes(
          `<Comp v-if="ok" key="k"/><Comp2 v-else key="q"/><Comp3 v-if="ok2" key="k"/><Comp4 v-else key="r"/>`,
        ),
      ).toEqual([])
    })
  })

  test('whitespace between branches', () => {
    const { ir } = compileWithVIf(
      `<div><span v-if="a">a</span> <span v-else-if="b">b</span> <span v-else>c</span>|</div>`,
    )
    expect([...ir.template.keys()]).toEqual([
      '<span>a',
      '<span>b',
      '<span>c',
      '<div><!>|',
    ])

    const { ir: preserved } = compileWithVIf(
      `<div>
        <span v-if="a">a</span>
        <span v-else>b</span>
      </div>`,
      { whitespace: 'preserve' },
    )
    expect([...preserved.template.keys()]).toEqual([
      '<span>a',
      '<span>b',
      '<div>',
    ])
  })

  test('slot v-if in template v-for keeps its single-root shape', () => {
    const { ir, helpers } = compileWithVIf(
      `<template v-for="item in list">
        <slot v-if="item > 0" name="item"><li>fallback {{ item }}</li></slot>
      </template>`,
    )

    expect(helpers).toContain('createSlot')
    const forOp = ir.block.dynamic.children[0].operation as ForIRNode
    expect(forOp.render.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.IF,
      positiveMultiRoot: false,
    })
  })

  test('packs branch index on chain without v-else and leaves standalone unkeyed', () => {
    const { code } = compileWithVIf(
      `<div v-if="a">{{ msg }}</div><div v-else-if="b">{{ msg }}</div><div v-if="c">{{ msg }}</div>`,
    )

    expect(code).contains(`: -3,`)
    expect(code).contains(`KEYED_INDEX_0 */`)
    expect(code).not.contains(`KEYED_INDEX_1`)
  })
})

describe('compiler: unified v-else-if chain', () => {
  // `v-if` + `elseIfs` × `v-else-if` (+ `v-else`), one `<div>` per branch
  function chain(
    elseIfs: number,
    {
      withElse = true,
      branch = (i: number, dir: string) => `<div ${dir}>${i}</div>`,
    }: {
      withElse?: boolean
      branch?: (i: number, dir: string) => string
    } = {},
  ) {
    let src = ''
    for (let i = 0; i <= elseIfs; i++) {
      src += branch(i, i === 0 ? `v-if="c${i}"` : `v-else-if="c${i}"`)
    }
    if (withElse) src += branch(elseIfs + 1, 'v-else')
    return src
  }

  test('flattens short and long chains into a single createIf call', () => {
    const short = compileWithVIf(chain(2))
    expect(short.helpers).contains('createIf')
    expect(short.code).not.contains('() => _createIf(')

    const { code, ir, helpers } = compileWithVIf(chain(11))
    expect(helpers).contains('createIf')
    expect(code).matchSnapshot()

    const op = ir.block.dynamic.children[0].operation as IfIRNode
    expect(op.index).toBe(0)
    expect(op.once).toBe(false)
    expect(code).contains(
      `${VaporIfFlags.CHAIN | (1 << VaporIfFlags.INDEX_SHIFT)} /* CHAIN, KEYED_INDEX_0 */`,
    )
  })

  test('reserves consecutive key ranges across sibling chains', () => {
    const { code } = compileWithVIf(
      `<div v-if="a">a</div><div v-else>b</div>` +
        chain(11) +
        `<div v-if="z">z</div><div v-else>y</div>`,
    )
    expect(code).contains('KEYED_INDEX_0 */')
    // 2 keys for first chain, 13 keys for 11-else-if chain -> next starts at 15
    expect(code).contains('KEYED_INDEX_2 */')
    expect(code).contains('KEYED_INDEX_15 */')
  })

  test('selects the empty sentinel (~N) without v-else and packs bitmasks', () => {
    const { code } = compileWithVIf(
      chain(11, {
        withElse: false,
        branch: (i, dir) =>
          i === 11 ? `<template ${dir}><p/><p/></template>` : `<div ${dir}/>`,
      }),
    )
    expect(code).contains(': (_ctx.c11) ? 11')
    expect(code).contains(': -13,')
    // all 12 branches are no-scope (0xfff = 4095), branch 11 is multi-root (1 << 11 = 2048)
    expect(code).contains(', 4095, 2048)')
  })

  test('omits default masks when all branches are single-root and scoped', () => {
    const { code } = compileWithVIf(
      chain(11, {
        branch: (i, dir) => `<div ${dir} ref="el">{{ m${i} }}</div>`,
      }),
    )
    expect(code).contains(`/* CHAIN, KEYED_INDEX_0 */)`)
    const { code: noElse } = compileWithVIf(
      chain(11, {
        withElse: false,
        branch: (i, dir) => `<div ${dir} ref="el">{{ m${i} }}</div>`,
      }),
    )
    expect(noElse).contains(`/* CHAIN, KEYED_INDEX_0 */)`)
  })

  test('hoists word-array bitmask for chains past 32 branches', () => {
    const { code } = compileWithVIf(chain(34))
    expect(code).contains('const _m = [-1, 15]')
    expect(code).contains(', _m)')
  })

  test('keeps each branch shape inside template v-for', () => {
    const { code } = compileWithVIf(
      `<template v-for="i in list">${chain(11, {
        withElse: false,
        branch: (i, dir) =>
          i === 11 ? `<template ${dir}><p/><p/></template>` : `<div ${dir}/>`,
      })}</template>`,
    )
    // inside v-for: all 12 static branches are no-scope (4095), branch 11 is multi-root (2048)
    expect(code).contains(', 4095, 2048)')
  })

  test('static conditions keep the selector live', () => {
    const { code } = compileWithVIf(
      chain(11).replace('v-if="c0"', 'v-if="false"'),
    )
    expect(code).contains('() => (false) ? 0')
    expect(code).not.contains('ONCE')
  })

  test('v-once on a branch is dropped, like vdom', () => {
    const { code } = compileWithVIf(
      chain(11, {
        branch: (i, dir) => `<div ${dir}>{{ m${i} }}</div>`,
      }).replace('v-else-if="c5"', 'v-else-if="c5" v-once'),
    )
    expect(code).not.contains('ONCE')
    expect(code.match(/_renderEffect\(/g)!.length).toBe(13)
  })

  test('v-once on the head freezes the whole chain', () => {
    const dynamic = {
      branch: (i: number, dir: string) => `<div ${dir}>{{ m${i} }}</div>`,
    }
    const { code } = compileWithVIf(
      chain(11, dynamic).replace('v-if="c0"', 'v-if="c0" v-once'),
    )
    expect(code).contains(', 3 /* ONCE, CHAIN */)')
    expect(code).not.contains('_renderEffect')
    expect(code.match(/_setText\(/g)!.length).toBe(13)
    const { code: inVOnce } = compileWithVIf(
      `<div v-once>${chain(11, dynamic)}</div>`,
    )
    expect(inVOnce).contains(', 3 /* ONCE, CHAIN */)')
    expect(inVOnce).not.contains('_renderEffect')
  })
})

describe('compiler: v-once on a v-else-if chain', () => {
  // vdom caches the whole conditional for `v-once` on the head and drops
  // `v-once` on the other branches
  test('v-once on the head freezes every branch', () => {
    const { code } = compileWithVIf(
      `<div v-if="a" v-once>{{ x }}</div><div v-else-if="b">{{ y }}</div><div v-else>{{ z }}</div>`,
    )
    expect(code.match(/ONCE, CHAIN \*\//g)!.length).toBe(1)
    expect(code).not.contains('_renderEffect')
    expect(code.match(/_setText\(/g)!.length).toBe(3)
  })

  test('v-once on v-else-if or v-else is dropped', () => {
    const { code } = compileWithVIf(
      `<div v-if="a">{{ x }}</div><div v-else-if="b" v-once>{{ y }}</div><div v-else v-once>{{ z }}</div>`,
    )
    expect(code).not.contains('ONCE')
    expect(code.match(/_renderEffect\(/g)!.length).toBe(3)
  })

  test('v-once on a branch behind a comment is dropped', () => {
    const { code } = compileWithVIf(
      `<div v-if="a">{{ x }}</div><!-- c --><div v-else v-once>{{ y }}</div>`,
    )
    expect(code).not.contains('ONCE')
    expect(code.match(/_renderEffect\(/g)!.length).toBe(2)
  })

  test('v-once inherited from an ancestor still freezes every branch', () => {
    const { code } = compileWithVIf(
      `<section v-once><div v-if="a">{{ x }}</div><div v-else-if="b">{{ y }}</div><div v-else>{{ z }}</div></section>`,
    )
    expect(code.match(/ONCE, CHAIN \*\//g)!.length).toBe(1)
    expect(code).not.contains('_renderEffect')
  })
})
