import type { Node } from '@babel/types'
import { babelParse, walkIdentifiers } from '@vue/compiler-sfc'
import {
  type ExpressionNode,
  type TransformContext,
  isReferencedIdentifier,
} from '../src'
import { type Position, createSimpleExpression } from '../src/ast'
import {
  advancePositionWithClone,
  advancePositionWithMutation,
  isFnExpressionNode,
  isMemberExpressionBrowser,
  isMemberExpressionNode,
  toValidAssetId,
} from '../src/utils'

function p(line: number, column: number, offset: number): Position {
  return { column, line, offset }
}

describe('advancePositionWithClone', () => {
  test('same line', () => {
    const pos = p(1, 1, 0)
    const newPos = advancePositionWithClone(pos, 'foo\nbar', 2)

    expect(newPos.column).toBe(3)
    expect(newPos.line).toBe(1)
    expect(newPos.offset).toBe(2)
  })

  test('same line', () => {
    const pos = p(1, 1, 0)
    const newPos = advancePositionWithClone(pos, 'foo\nbar', 4)

    expect(newPos.column).toBe(1)
    expect(newPos.line).toBe(2)
    expect(newPos.offset).toBe(4)
  })

  test('multiple lines', () => {
    const pos = p(1, 1, 0)
    const newPos = advancePositionWithClone(pos, 'foo\nbar\nbaz', 10)

    expect(newPos.column).toBe(3)
    expect(newPos.line).toBe(3)
    expect(newPos.offset).toBe(10)
  })
})

describe('advancePositionWithMutation', () => {
  test('newline boundaries', () => {
    expect(advancePositionWithMutation(p(1, 1, 0), '\nfoo', 0)).toEqual(
      p(1, 1, 0),
    )
    expect(advancePositionWithMutation(p(1, 1, 0), 'foo\nbar', 3)).toEqual(
      p(1, 4, 3),
    )
    expect(advancePositionWithMutation(p(1, 1, 0), 'foo\nbar', 4)).toEqual(
      p(2, 1, 4),
    )
  })
})

describe('isMemberExpression', () => {
  function commonAssertions(raw: (exp: ExpressionNode) => boolean) {
    const fn = (str: string) => raw(createSimpleExpression(str))
    // should work
    expect(fn('obj.foo')).toBe(true)
    expect(fn('obj[foo]')).toBe(true)
    expect(fn('obj[arr[0]]')).toBe(true)
    expect(fn('obj[arr[ret.bar]]')).toBe(true)
    expect(fn('obj[arr[ret[bar]]]')).toBe(true)
    expect(fn('obj[arr[ret[bar]]].baz')).toBe(true)
    expect(fn('obj[1 + 1]')).toBe(true)
    expect(fn(`obj[x[0]]`)).toBe(true)
    expect(fn('obj[1][2]')).toBe(true)
    expect(fn('obj[1][2].foo[3].bar.baz')).toBe(true)
    expect(fn(`a[b[c.d]][0]`)).toBe(true)
    expect(fn('obj?.foo')).toBe(true)
    expect(fn('foo().test')).toBe(true)

    // strings
    expect(fn(`a['foo' + bar[baz]["qux"]]`)).toBe(true)

    // multiline whitespaces
    expect(fn('obj \n .foo \n [bar \n + baz]')).toBe(true)
    expect(fn(`\n model\n.\nfoo \n`)).toBe(true)

    // should fail
    expect(fn('a \n b')).toBe(false)
    expect(fn('obj[foo')).toBe(false)
    expect(fn('objfoo]')).toBe(false)
    expect(fn('obj[arr[0]')).toBe(false)
    expect(fn('obj[arr0]]')).toBe(false)
    expect(fn('a + b')).toBe(false)
    expect(fn('foo()')).toBe(false)
    expect(fn('a?b:c')).toBe(false)
    expect(fn(`state['text'] = $event`)).toBe(false)
  }

  test('browser', () => {
    commonAssertions(isMemberExpressionBrowser)
    expect(isMemberExpressionBrowser(createSimpleExpression('123[a]'))).toBe(
      false,
    )
  })

  test('node', () => {
    const ctx = { expressionPlugins: ['typescript'] } as any as TransformContext
    const fn = (str: string) =>
      isMemberExpressionNode(createSimpleExpression(str), ctx)
    commonAssertions(exp => isMemberExpressionNode(exp, ctx))

    // TS-specific checks
    expect(fn('foo as string')).toBe(true)
    expect(fn(`foo.bar as string`)).toBe(true)
    expect(fn(`foo['bar'] as string`)).toBe(true)
    expect(fn(`foo[bar as string]`)).toBe(true)
    expect(fn(`(foo as string)`)).toBe(true)
    expect(fn(`123[a]`)).toBe(true)
    expect(fn(`foo() as string`)).toBe(false)
    expect(fn(`a + b as string`)).toBe(false)
    // #9865
    expect(fn('""')).toBe(false)
    expect(fn('undefined')).toBe(false)
    expect(fn('null')).toBe(false)

    // simple identifiers the parser leaves unparsed (`ast === null`)
    const unparsed = (str: string) =>
      isMemberExpressionNode({ ...createSimpleExpression(str), ast: null }, ctx)
    expect(unparsed('foo')).toBe(true)
    expect(unparsed('$event')).toBe(true)
    expect(unparsed('名字')).toBe(true)
    expect(unparsed('undefined')).toBe(false)
    expect(unparsed('this')).toBe(false)
    expect(unparsed('true')).toBe(false)
    expect(unparsed('class')).toBe(false)
  })
})

describe('isFnExpression', () => {
  test('node', () => {
    const ctx = { expressionPlugins: ['typescript'] } as any as TransformContext
    const fn = (str: string) =>
      isFnExpressionNode(createSimpleExpression(str), ctx)
    expect(fn('() => foo')).toBe(true)
    expect(fn('async (a: number) => foo')).toBe(true)
    expect(fn('function () {}')).toBe(true)
    expect(fn('foo')).toBe(false)
    expect(fn('foo()')).toBe(false)

    // simple identifiers the parser leaves unparsed (`ast === null`)
    const unparsed = (str: string) =>
      isFnExpressionNode({ ...createSimpleExpression(str), ast: null }, ctx)
    expect(unparsed('foo')).toBe(false)
    expect(unparsed('function')).toBe(false)
  })
})

test('toValidAssetId', () => {
  expect(toValidAssetId('foo', 'component')).toBe('_component_foo')
  expect(toValidAssetId('p', 'directive')).toBe('_directive_p')
  expect(toValidAssetId('div', 'filter')).toBe('_filter_div')
  expect(toValidAssetId('foo-bar', 'component')).toBe('_component_foo_bar')
  expect(toValidAssetId('test-测试-1', 'component')).toBe(
    '_component_test_2797935797_1',
  )
})

describe('isReferencedIdentifier', () => {
  test('identifiers in function parameters should not be inferred as references', () => {
    expect.assertions(4)
    const ast = babelParse(`(({ title }) => [])`)
    walkIdentifiers(
      ast.program.body[0],
      (node, parent, parentStack, isReference) => {
        expect(isReference).toBe(false)
        expect(isReferencedIdentifier(node, parent, parentStack)).toBe(false)
      },
      true,
    )
  })
})

describe('walkIdentifiers', () => {
  test('keeps parentStack balanced after skipping TypeScript type nodes', () => {
    const ast = babelParse(
      'x({ a: (): string[] => [] as string[], b: guard })',
      {
        plugins: ['typescript'],
      },
    )
    const record = (ast.program.body[0] as any).expression.arguments[0]
    const seen = new Map<string, string[]>()
    walkIdentifiers(record, (id, _parent, parentStack) => {
      seen.set(
        id.name,
        parentStack.map((n: any) => n.type + (n.key ? `:${n.key.name}` : '')),
      )
    })
    expect(seen.get('guard')).toEqual(['ObjectExpression', 'ObjectProperty:b'])
  })

  test('leaves caller-provided parentStack balanced after skipping TypeScript type nodes', () => {
    const ast = babelParse(
      'x({ a: (): string[] => [] as string[], b: guard })',
      {
        plugins: ['typescript'],
      },
    )
    const stmt = ast.program.body[0]
    const record = (stmt as any).expression.arguments[0]

    const emptyStack: Node[] = []
    walkIdentifiers(record, () => {}, false, emptyStack)
    expect(emptyStack).toEqual([])

    const prePopulatedStack: Node[] = [stmt]
    let guardStack: string[] | undefined
    walkIdentifiers(
      record,
      (id, _parent, parentStack) => {
        if (id.name === 'guard') {
          guardStack = parentStack.map(
            (n: any) => n.type + (n.key ? `:${n.key.name}` : ''),
          )
        }
      },
      false,
      prePopulatedStack,
    )
    expect(guardStack).toEqual([
      'ExpressionStatement',
      'ObjectExpression',
      'ObjectProperty:b',
    ])
    expect(prePopulatedStack).toEqual([stmt])
  })
})
