import { makeCompile } from './_utils'
import {
  type ForIRNode,
  IRNodeTypes,
  compile,
  parse,
  transformChildren,
  transformElement,
  transformKey,
  transformSlotOutlet,
  transformText,
  transformVBind,
  transformVFor,
  transformVIf,
  transformVOn,
} from '../../src'
import { BindingTypes, ErrorCodes, NodeTypes } from '@vue/compiler-dom'
import { VaporVForFlags } from '@vue/shared'

const compileWithVFor = makeCompile({
  nodeTransforms: [
    transformVIf,
    transformVFor,
    transformKey,
    transformSlotOutlet,
    transformText,
    transformElement,
    transformChildren,
  ],
  directiveTransforms: {
    bind: transformVBind,
    on: transformVOn,
  },
})

describe('compiler: v-for', () => {
  test('basic v-for', () => {
    const { code, ir, helpers } = compileWithVFor(
      `<div v-for="item of items" :key="item.id" @click="remove(item)">{{ item }}</div>`,
    )

    expect(code).matchSnapshot()
    expect(helpers).contains('createFor')
    expect(code).toContain(
      `}, (item) => (item.id), ${VaporVForFlags.IS_SINGLE_NODE} /* IS_SINGLE_NODE */)`,
    )
    expect([...ir.template.keys()]).toEqual(['<div> '])
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.FOR,
      id: 0,
      source: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'items',
      },
      value: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'item',
      },
      key: undefined,
      index: undefined,
      render: {
        type: IRNodeTypes.BLOCK,
        dynamic: {
          children: [{ template: 0 }],
        },
      },
      keyProp: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'item.id',
      },
    })
    expect(ir.block.returns).toEqual([0])
    expect(ir.block.dynamic).toMatchObject({
      children: [{ id: 0 }],
    })
    expect(ir.block.effect).toEqual([])
    expect(
      (ir.block.dynamic.children[0].operation as ForIRNode).render.effect,
    ).lengthOf(1)
  })

  test('key only binding pattern', () => {
    expect(
      compileWithVFor(
        `
          <tr
            v-for="row of rows"
            :key="row.id"
          >
            {{ row.id + row.id }}
          </tr>
      `,
      ).code,
    ).matchSnapshot()

    const reverseMemberSelector = compileWithVFor(
      `
          <tr
            v-for="row of rows"
            :key="row.id"
            :class="row.id === state.selected ? 'danger' : ''"
          ></tr>
      `,
    ).code
    expect(reverseMemberSelector).matchSnapshot()
    expect(reverseMemberSelector).contains(
      `const _selector0 = _createSelector(() => _ctx.state.selected)`,
    )
  })

  test('selector pattern', () => {
    expect(
      compileWithVFor(
        `
          <tr
            v-for="row of rows"
            :key="row.id"
          >
            {{ selected === row.id ? 'danger' : '' }}
          </tr>
      `,
      ).code,
    ).matchSnapshot()

    expect(
      compileWithVFor(
        `
          <tr
            v-for="row of rows"
            :key="row.id"
            :class="selected === row.id ? 'danger' : ''"
          ></tr>
      `,
      ).code,
    ).matchSnapshot()

    // Should not be optimized because row.label is not from parent scope
    expect(
      compileWithVFor(
        `
          <tr
            v-for="row of rows"
            :key="row.id"
            :class="row.label === row.id ? 'danger' : ''"
          ></tr>
      `,
      ).code,
    ).matchSnapshot()

    expect(
      compileWithVFor(
        `
          <tr
            v-for="row of rows"
            :key="row.id"
            :class="{ danger: row.id === selected }"
          ></tr>
      `,
      ).code,
    ).matchSnapshot()
  })

  test('multiple selector patterns on one v-for', () => {
    const { code } = compileWithVFor(
      `
          <tr
            v-for="row of rows"
            :key="row.id"
            :class="selected === row.id ? 'a' : ''"
            :title="active === row.id ? 'b' : ''"
          ></tr>
      `,
    )
    expect(code).matchSnapshot()
    // both selectors created at outer scope with sub-indexed names
    expect(code).contains(
      `const _selector0_0 = _createSelector(() => _ctx.selected)`,
    )
    expect(code).contains(
      `const _selector0_1 = _createSelector(() => _ctx.active)`,
    )
    // both wired to the same fragment's onReset
    expect(code).contains(`n0.onReset(_selector0_0.reset)`)
    expect(code).contains(`n0.onReset(_selector0_1.reset)`)
  })

  test('selector pattern requires the key itself on one side', () => {
    const compileClass = (key: string, cond: string) =>
      compileWithVFor(
        `<li v-for="(item, i) in items" :key="${key}" :class="{ active: ${cond} }"></li>`,
      ).code

    // the selector only re-runs rows whose key equals the old/new value
    expect(compileClass('i', 'i + 1 === page')).not.contains('_createSelector')
    expect(compileClass('i', 'page === i * 2')).not.contains('_createSelector')
    expect(compileClass('item.id', 'item.id + 1 === page')).not.contains(
      '_createSelector',
    )
    expect(compileClass('i', 'i === page - 1')).contains(
      'const _selector0 = _createSelector(() => _ctx.page - 1)',
    )
    // no key on either side of any comparison
    expect(compileClass('i', 'a === b === c')).not.contains('_createSelector')
  })

  test('multi effect', () => {
    const { code } = compileWithVFor(
      `<div v-for="(item, index) of items" :item="item" :index="index" />`,
    )
    expect(code).matchSnapshot()
  })

  test('multi className helper with repeated v-for value', () => {
    const { code, ir } = compileWithVFor(
      `<div v-for="todo of todos" :key="todo.id" :class="{ completed: todo.completed, editing: todo === editedTodo }" />`,
    )
    expect(ir.template.keys()).toEqual(['<div class>'])
    expect(code).matchSnapshot()
    expect(code).contains(`const _todo = _for_item0.value`)
    expect(code).contains(
      `_setClassName(n2, ((_todo.completed) ? 1 : 0) | ((_todo === _ctx.editedTodo) ? 2 : 0), [" completed", " editing"])`,
    )
  })

  test('w/o value', () => {
    const { code } = compileWithVFor(`<div v-for=" of items">item</div>`)
    expect(code).matchSnapshot()
  })

  test('nested v-for', () => {
    const { code, ir } = compileWithVFor(
      `<div v-for="i in list"><span v-for="j in i">{{ j+i }}</span></div>`,
    )
    expect(code).matchSnapshot()
    expect(code).contains(`_createFor(() => (_ctx.list), (_for_item0) => {`)
    expect(code).contains(
      `_createFor(() => (_for_item0.value), (_for_item1) => {`,
    )
    expect(code).contains(`_for_item1.value+_for_item0.value`)
    expect([...ir.template.keys()]).toEqual(['<span> ', '<div>'])
    const parentOp = ir.block.dynamic.children[0].operation
    expect(parentOp).toMatchObject({
      type: IRNodeTypes.FOR,
      id: 0,
      source: { content: 'list' },
      value: { content: 'i' },
      render: {
        type: IRNodeTypes.BLOCK,
        dynamic: {
          children: [{ template: 1 }],
        },
      },
    })
    expect(
      (parentOp as any).render.dynamic.children[0].children[0].operation,
    ).toMatchObject({
      type: IRNodeTypes.FOR,
      id: 2,
      source: { content: 'i' },
      value: { content: 'j' },
      render: {
        type: IRNodeTypes.BLOCK,
        dynamic: {
          children: [{ template: 0 }],
        },
      },
    })
  })

  test('object value, key and index', () => {
    const { code, ir } = compileWithVFor(
      `<div v-for="(value, key, index) in list" :key="key">{{ value + key + index }}</div>`,
    )
    expect(code).matchSnapshot()
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.FOR,
      source: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'list',
      },
      value: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'value',
      },
      key: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'key',
      },
      index: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'index',
      },
    })
  })

  test('object de-structured value', () => {
    const { code, ir } = compileWithVFor(
      '<span v-for="({ id, value }) in items" :key="id">{{ id }}{{ value }}</span>',
    )
    expect(code).matchSnapshot()
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.FOR,
      source: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'items',
      },
      value: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: '{ id, value }',
        ast: {
          type: 'ArrowFunctionExpression',
          params: [
            {
              type: 'ObjectPattern',
            },
          ],
        },
      },
      key: undefined,
      index: undefined,
    })
  })

  test('object de-structured value (with rest)', () => {
    const { code, ir } = compileWithVFor(
      `<div v-for="(  { id, ...other }, index) in list" :key="id">{{ id + other + index }}</div>`,
    )
    expect(code).matchSnapshot()
    expect(code).toContain('_getRestElement(_for_item0.value, ["id"])')
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.FOR,
      source: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'list',
      },
      value: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: '{ id, ...other }',
        ast: {
          type: 'ArrowFunctionExpression',
          params: [
            {
              type: 'ObjectPattern',
            },
          ],
        },
      },
      key: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'index',
      },
      index: undefined,
    })
  })

  test('array de-structured value', () => {
    const { code, ir } = compileWithVFor(
      `<div v-for="([id, other], index) in list" :key="id">{{ id + other + index }}</div>`,
    )
    expect(code).matchSnapshot()
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.FOR,
      source: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'list',
      },
      value: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: '[id, other]',
        ast: {
          type: 'ArrowFunctionExpression',
          params: [
            {
              type: 'ArrayPattern',
            },
          ],
        },
      },
      key: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'index',
      },
      index: undefined,
    })
  })

  test('array de-structured value (with rest)', () => {
    const { code, ir } = compileWithVFor(
      `<div v-for="([id, ...other], index) in list" :key="id">{{ id + other + index }}</div>`,
    )
    expect(code).matchSnapshot()
    expect(code).toContain('_for_item0.value.slice(1)')
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.FOR,
      source: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'list',
      },
      value: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: '[id, ...other]',
        ast: {
          type: 'ArrowFunctionExpression',
          params: [
            {
              type: 'ArrayPattern',
            },
          ],
        },
      },
      key: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'index',
      },
      index: undefined,
    })
  })

  test('v-for aliases w/ complex expressions', () => {
    const { code, ir } = compileWithVFor(
      `<div v-for="({ foo = bar, baz: [qux = quux] }) in list">
        {{ foo + bar + baz + qux + quux }}
      </div>`,
    )
    expect(code).matchSnapshot()
    expect(code).toContain(
      `_getDefaultValue(_for_item0.value.foo, () => (_ctx.bar))`,
    )
    expect(code).toContain(
      `_getDefaultValue(_for_item0.value.baz[0], () => (_ctx.quux))`,
    )
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.FOR,
      source: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'list',
      },
      value: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: '{ foo = bar, baz: [qux = quux] }',
        ast: {
          type: 'ArrowFunctionExpression',
          params: [
            {
              type: 'ObjectPattern',
            },
          ],
        },
      },
      key: undefined,
      index: undefined,
    })
  })

  test('v-for on component', () => {
    const { code, ir } = compileWithVFor(
      `<Comp v-for="item in list">{{item}}</Comp>`,
    )
    expect(code).matchSnapshot()
    expect(code).toContain(
      `}, undefined, ${VaporVForFlags.IS_COMPONENT} /* IS_COMPONENT */)`,
    )
    expect(
      (ir.block.dynamic.children[0].operation as ForIRNode).component,
    ).toBe(true)
  })

  test('v-for on dynamic component marks fragment block', () => {
    const { code, ir } = compileWithVFor(
      `<component :is="view" v-for="item in list" :key="item.id" />`,
    )
    expect(code).matchSnapshot()
    expect(code).toContain(
      `}, (item) => (item.id), ${
        VaporVForFlags.IS_COMPONENT | VaporVForFlags.IS_FRAGMENT
      } /* IS_COMPONENT, IS_FRAGMENT */)`,
    )
    expect(
      (ir.block.dynamic.children[0].operation as ForIRNode).component,
    ).toBe(true)
    expect(
      (ir.block.dynamic.children[0].operation as ForIRNode).render.dynamic
        .children[0].operation,
    ).toMatchObject({
      type: IRNodeTypes.CREATE_COMPONENT_NODE,
      dynamic: { content: 'view' },
    })
  })

  test('v-for on static dynamic component keeps component block', () => {
    const { code } = compileWithVFor(
      `<component is="view" v-for="item in list" :key="item.id" />`,
    )
    expect(code).matchSnapshot()
    expect(code).toContain(
      `}, (item) => (item.id), ${VaporVForFlags.IS_COMPONENT} /* IS_COMPONENT */)`,
    )
  })

  test('v-for on slot outlet marks fragment block', () => {
    const { code, ir } = compileWithVFor(
      `<slot v-for="item in list" :name="item.name" :key="item.id" />`,
    )
    expect(code).matchSnapshot()
    expect(code).toContain(
      `}, (item) => (item.id), ${VaporVForFlags.IS_FRAGMENT} /* IS_FRAGMENT */)`,
    )
    expect(
      (ir.block.dynamic.children[0].operation as ForIRNode).render.dynamic
        .children[0].operation,
    ).toMatchObject({
      type: IRNodeTypes.SLOT_OUTLET_NODE,
    })
  })

  test('v-for single node flag is not set for fragment item blocks', () => {
    const { code } = compileWithVFor(
      `<template v-for="item in list"><div>{{ item }}</div><span>{{ item }}</span></template>`,
    )
    expect(code).matchSnapshot()
    expect(code).not.toContain('IS_SINGLE_NODE')
  })

  test('v-for on template with single component child', () => {
    const { code, ir } = compileWithVFor(
      `<template v-for="item in list"><Comp>{{item}}</Comp></template>`,
    )
    expect(code).matchSnapshot()
    expect(code).toContain(
      `}, undefined, ${VaporVForFlags.IS_COMPONENT} /* IS_COMPONENT */)`,
    )
    expect(
      (ir.block.dynamic.children[0].operation as ForIRNode).component,
    ).toBe(true)
  })

  test('v-for on template with element and component v-if branches', () => {
    const { code, ir } = compileWithVFor(
      `<template v-for="item in items">
        <div v-if="item.id===1">hi</div>
        <Comp v-else></Comp>
      </template>`,
    )
    expect(code).matchSnapshot()
    expect(code).toContain(
      `}, undefined, ${VaporVForFlags.IS_FRAGMENT | VaporVForFlags.WRAPPED_ROWS} /* IS_FRAGMENT, WRAPPED_ROWS */)`,
    )
    expect(
      (ir.block.dynamic.children[0].operation as ForIRNode).component,
    ).toBe(false)
    expect(
      (ir.block.dynamic.children[0].operation as ForIRNode).render.dynamic
        .children[0].operation,
    ).toMatchObject({
      type: IRNodeTypes.IF,
    })
  })

  test('v-for on template with nested v-for child marks fragment block', () => {
    const { code, ir } = compileWithVFor(
      `<template v-for="row in rows"><div v-for="item in row">{{ item }}</div></template>`,
    )
    expect(code).matchSnapshot()
    expect(code).toContain(
      `}, undefined, ${VaporVForFlags.IS_FRAGMENT | VaporVForFlags.WRAPPED_ROWS} /* IS_FRAGMENT, WRAPPED_ROWS */)`,
    )
    expect(
      (ir.block.dynamic.children[0].operation as ForIRNode).render.dynamic
        .children[0].operation,
    ).toMatchObject({
      type: IRNodeTypes.FOR,
    })
  })

  // mirrors compiler-ssr for a vapor component: only Transition still renders
  // its children without nested fragment markers
  test('v-for on template under a transition group has wrapped rows', () => {
    const rows = `<template v-for="item in items"><li>{{ item }}</li><li>b</li></template>`
    expect(
      compileWithVFor(`<TransitionGroup tag="ul">${rows}</TransitionGroup>`)
        .code,
    ).toContain('WRAPPED_ROWS')
    expect(
      compileWithVFor(`<Transition>${rows}</Transition>`).code,
    ).not.toContain('WRAPPED_ROWS')
  })

  test('v-for on template with keyed child marks fragment block', () => {
    const { code, ir } = compileWithVFor(
      `<template v-for="item in items"><div :key="item.id">{{ item.text }}</div></template>`,
    )
    expect(code).matchSnapshot()
    expect(code).toContain(
      `}, undefined, ${VaporVForFlags.IS_FRAGMENT} /* IS_FRAGMENT */)`,
    )
    expect(
      (ir.block.dynamic.children[0].operation as ForIRNode).render.dynamic
        .children[0].operation,
    ).toMatchObject({
      type: IRNodeTypes.KEY,
    })
  })

  test('avoids cache variable collision with an existing runtime helper', () => {
    const { code } = compileWithVFor(`
      <div>
        <button
          v-for="child in items"
          :key="child.key"
          :disabled="child.disabled"
          :class="{ selected: child.key === selected }"
        >
          <span>{{ child.label }}</span>
        </button>
      </div>
    `)

    expect(code).matchSnapshot()
    expect(code).toContain('child as _child')
    expect(code).toContain('const n2 = _child(n3)')
    expect(code).toContain('let _child1')
    expect(code).toContain('_child1 = _for_item0.value')
    expect(code).toContain('_selector0(_child1.key')
  })

  // aliases are parsed as function params, so a type annotation is part of the
  // alias source - the bound name has to come from the ast
  test.each([
    '(item, index: number)',
    '(item: string, index: number)',
    '(item:string,index:number)',
    '( item : string , index : number )',
    '(item: string | number, index: number)',
    '(item: Array<string>, index: number)',
    "(item: 'a' | 'b', index: number)",
    '(item: (a: string) => void, index: number)',
    '(item?: string, index?: number)',
  ])('resolves an annotated key alias declared as %s', alias => {
    const { code } = compileWithVFor(
      `<div v-for="${alias} in items">{{ index }}</div>`,
    )
    expect(code).toContain('_toDisplayString(_for_key0.value)')
    expect(code).not.toContain('_ctx.index')
  })

  // a default value is part of the alias source too, so this is broken without
  // any typescript in the template
  test.each(['(item, index = 0)', '(item: string, index: number = 0)'])(
    'resolves a key alias with a default declared as %s',
    alias => {
      const { code } = compileWithVFor(
        `<div v-for="${alias} in items">{{ index }}</div>`,
      )
      expect(code).toContain('_getDefaultValue(_for_key0.value, () => (0))')
      expect(code).not.toContain('_ctx.index')
    },
  )

  test('resolves annotated key and index aliases of an object source', () => {
    const { code } = compileWithVFor(
      `<div v-for="(value: string, key: string, index: number) in items">{{ value }}{{ key }}{{ index }}</div>`,
    )
    expect(code).toMatchSnapshot()
    expect(code).toContain(
      '_toDisplayString(_for_item0.value) + _toDisplayString(_for_key0.value) + _toDisplayString(_for_index0.value)',
    )
    expect(code).not.toContain('_ctx.key')
    expect(code).not.toContain('_ctx.index')
  })

  test('applies a default value of the value and index aliases', () => {
    const { code } = compileWithVFor(
      `<div v-for="(item = 'x', key, index = 99) in items">{{ item }}{{ index }}</div>`,
    )
    expect(code).toMatchSnapshot()
    expect(code).toContain(
      "_toDisplayString(_getDefaultValue(_for_item0.value, () => ('x'))) + _toDisplayString(_getDefaultValue(_for_index0.value, () => (99)))",
    )
  })

  test('annotated aliases are not emitted into the key function params', () => {
    const { code } = compileWithVFor(
      `<div v-for="(item: string, index: number) in items" :key="index">{{ item }}</div>`,
    )
    expect(code).toMatchSnapshot()
    expect(code).toContain('}, (item, index) => (index)')
  })

  test('alias defaults are kept in the key function params', () => {
    const { code } = compileWithVFor(
      `<div v-for="(item, key, index: number = 99) in items" :key="index">{{ item }}</div>`,
    )
    expect(code).toContain('}, (item, key, index = 99) => (index)')
  })

  // printing the annotation of a destructured alias is deliberate vdom parity:
  // a babel `Identifier` range swallows its `typeAnnotation`, so vdom's
  // `processExpression(asParams)` drops it on a plain alias, while an
  // `ObjectPattern` keeps it in the source slice. Only `index` changes here.
  test('drops the annotation of a plain alias but keeps a pattern one', () => {
    const { code } = compileWithVFor(
      `<div v-for="({ id }: { id: number }, index: number) in items" :key="index">{{ id }}</div>`,
    )
    expect(code).toContain('}, ({ id }: { id: number }, index) => (index)')
    expect(code).toContain('_toDisplayString(_for_item0.value.id)')
  })

  // #15205-style limitation, not introduced here: `forIteratorRE` in
  // compiler-core splits the alias list on the last commas, so a comma inside a
  // generic annotation mis-splits into `item: Record<string` / `number>` /
  // `index: number`. vdom survives because it re-joins the pieces verbatim,
  // vapor re-parses each one and reports an invalid expression. Fixing the
  // regex belongs in compiler-core, where it affects vdom as well.
  test('a comma inside a generic annotation is still not supported', () => {
    const onError = vi.fn()
    compileWithVFor(
      `<div v-for="(item: Record<string, number>, index: number) in items">{{ index }}</div>`,
      { onError },
    )
    expect(onError).toHaveBeenCalled()
    expect(onError.mock.calls[0][0].code).toBe(ErrorCodes.X_INVALID_EXPRESSION)
  })

  test('avoids runtime helper collision with an existing cache variable', () => {
    const { code } = compileWithVFor(
      `<div v-for="setProp in items" :id="setProp.id" :title="setProp.title" />`,
    )

    expect(code).matchSnapshot()
    expect(code).toContain('setProp as _setProp1')
    expect(code).toContain('const _setProp = _for_item0.value')
    expect(code).toContain('_setProp1(n2, "id", _setProp.id)')
    expect(code).toContain('_setProp1(n2, "title", _setProp.title)')
  })

  test.each([
    ['(item = fallback, i)', '(item = _ctx.fallback, i)'],
    ['(item: string = fallback, i: number)', '(item = _ctx.fallback, i)'],
    ['({ id = fallback }, i)', '({ id = _ctx.fallback }, i)'],
  ])('processes key callback defaults in %s', (aliases, params) => {
    const { code } = compileWithVFor(
      `<div v-for="${aliases} in items" :key="i" />`,
    )
    expect(code).toContain(`}, ${params} => (i)`)
  })

  test('preserves callback locals while resolving defaults from an outer loop', () => {
    const { code } = compileWithVFor(
      `<div v-for="(row, item) in rows">
        <span v-for="(item = row.fallback, key, index = item.id) in row.items" :key="index" />
      </div>`,
    )
    expect(code).toContain(
      '(item = _for_item0.value.fallback, key, index = item.id) => (index)',
    )
  })

  test.each([
    [BindingTypes.SETUP_REF, 'fallback.value'],
    [BindingTypes.SETUP_MAYBE_REF, '_unref(fallback)'],
    [BindingTypes.PROPS, '__props.fallback'],
  ])('processes %s bindings in key callback defaults', (binding, fallback) => {
    const { code } = compileWithVFor(
      `<div v-for="(item = fallback, i) in items" :key="i" />`,
      { inline: true, bindingMetadata: { fallback: binding } },
    )
    expect(code).toContain(`}, (item = ${fallback}, i) => (i)`)
  })

  test('preserves the index position when the key alias is omitted', () => {
    const { code } = compileWithVFor(
      `<div v-for="(value: string, , index: number) in obj">{{ value }}:{{ index }}</div>`,
    )
    expect(code).toContain('(_for_item0, _, _for_index0) => {')
    expect(code).toContain('_toDisplayString(_for_index0.value)')
  })

  test.each([
    `<div v-for="(value, key) in obj" :key />`,
    `<div v-for="(value, key) in obj" v-bind:key />`,
    `<template v-for="(value, key) in obj" :key><div /><div /></template>`,
    `<Comp v-for="(value, key) in obj" :key />`,
    `<template v-for="({ id }, key) in obj" :key><div v-if="id" /><p v-else /></template>`,
  ])('resolves :key shorthand in %s', template => {
    const { code, ir } = compileWithVFor(template)
    expect(code).toContain(', key) => (key)')
    const op = ir.block.dynamic.children[0].operation as ForIRNode
    expect(op.keyProp).toMatchObject({ content: 'key', isStatic: false })
  })

  test('destructure reading a sibling alias', () => {
    const { code } = compileWithVFor(
      `<a v-for="({ label, title = label, [label]: extra }) in items" :title>{{ extra }}</a>`,
    )
    expect(code).toContain(
      '_getDefaultValue(_for_item0.value.title, () => (_for_item0.value.label))',
    )
    expect(code).toContain(
      '_toDisplayString(_for_item0.value[_for_item0.value.label])',
    )
  })

  test('applies nested destructure defaults at their own level', () => {
    const { code } = compileWithVFor(
      `<div v-for="{ b: { c } = { c: 1 }, d: [x = 2] = [] } in items">{{ c }}{{ x }}</div>`,
    )
    expect(code).toContain(
      '_getDefaultValue(_for_item0.value.b, () => ({ c: 1 })).c',
    )
    expect(code).toContain(
      '_getDefaultValue(_getDefaultValue(_for_item0.value.d, () => ([]))[0], () => (2))',
    )
  })

  test('applies a default of a destructured alias', () => {
    const { code } = compileWithVFor(
      `<div v-for="({ a } = { a: 1 }) in items">{{ a }}</div>`,
    )
    expect(code).toContain(
      '_getDefaultValue(_for_item0.value, () => ({ a: 1 })).a',
    )
  })

  test('object shorthand of a destructured alias', () => {
    const { code } = compileWithVFor(
      `<div v-for="{ a } in items">{{ JSON.stringify({ a }) }}</div>`,
    )
    expect(code).toContain('JSON.stringify({ a: _for_item0.value.a })')
  })

  test('object shorthand of a destructured alias with a default', () => {
    const { code } = compileWithVFor(
      `<div v-for="{ a = 3, [k]: b } in items">{{ JSON.stringify({ a, b }) }}</div>`,
    )
    expect(code).toContain(
      'JSON.stringify({ a: _getDefaultValue(_for_item0.value.a, () => (3)), b: _for_item0.value[_ctx.k] })',
    )
  })

  test('a dynamic argument named key is not the key', () => {
    const { code } = compileWithVFor(
      `<div v-for="(v, key) in attrs" :[key]="v" :key="key" />`,
    )
    expect(code).toContain('(v, key) => (key)')
    expect(code).toContain(
      '_setDynamicProps(n2, [{ [_for_key0.value || ""]: _for_item0.value }])',
    )
  })

  test('does not lift or create selector for static key', () => {
    const text = compileWithVFor(
      `<div v-for="item in items" key="foo">{{ foo + 1 }}</div>`,
    ).code
    expect(text).toContain('_renderEffect')

    const selector = compileWithVFor(
      `<div
        v-for="item in items"
        key="foo"
        :class="foo === bar ? 'a' : ''"
      ></div>`,
    ).code
    expect(selector).not.toContain('_createSelector')
    expect(selector).toContain('_renderEffect')
  })

  test('does not lift dynamic event bindings out of renderEffect', () => {
    for (const template of [
      `<button v-for="item in items" :key="item.ev" @[item.ev]="onTrigger(item)" />`,
      `<button v-for="item in items" :key="item.id" @[item.id?'click':'dblclick']="onTrigger(item)" />`,
      `<button v-for="fn in fns" :key="fn" @[fn()]="onTrigger()" />`,
    ]) {
      expect(compileWithVFor(template).code).toContain(
        '_renderEffect(() => _onBinding(',
      )
    }

    const withClassSelector = compileWithVFor(
      `<button
        v-for="item in items"
        :key="item.ev"
        :class="item.ev === active ? 'active' : ''"
        @[item.ev]="onTrigger(item)"
      />`,
    ).code
    expect(withClassSelector).toContain('_createSelector(')
    expect(withClassSelector).toContain('_renderEffect(() => _onBinding(')
  })

  test('does not create selector for dynamic event bindings', () => {
    // HTML dynamic directive args forbid `=`, so reuse a parsed selector expression
    const ast = parse(
      `<button v-for="item in items" :key="item.id" :x="item.id === active ? 'click' : 'dblclick'" @[ev]="onTrigger(item)" />`,
      { prefixIdentifiers: true },
    )
    const props = (ast.children[0] as any).props
    const onDir = props.find((p: any) => p.name === 'on')
    const bindIdx = props.findIndex(
      (p: any) => p.name === 'bind' && p.arg?.content === 'x',
    )
    onDir.arg = props.splice(bindIdx, 1)[0].exp
    const selectorEvent = compile(ast, { prefixIdentifiers: true }).code
    expect(selectorEvent).not.toContain('_createSelector(')
    expect(selectorEvent).toContain('_renderEffect(() => _onBinding(')
  })

  test('clones the empty class for a single class toggle in a list', () => {
    for (const binding of [
      '{ active: row.id === selected }',
      "row.id === selected ? 'active' : ''",
      "row.id !== selected ? '' : 'active'",
      '{ active: row.active }',
    ]) {
      const { code, ir } = compileWithVFor(
        `<li v-for="row in rows" :key="row.id" :class="${binding}" />`,
      )
      expect(ir.template.keys()).toEqual(['<li class>'])
      expect(code).toContain('_setClass(')
      expect(code).not.toContain('_setClassName(')
    }

    for (const binding of [
      'row.cls',
      '{ [row.cls]: row.active }',
      '{ active: row.active, fixed: true }',
      "row.active ? 'yes' : 'no'",
    ]) {
      const { ir } = compileWithVFor(
        `<li v-for="row in rows" :key="row.id" :class="${binding}" />`,
      )
      expect(ir.template.keys()).toEqual(['<li>'])
    }
  })

  test('sets text and props once for direct bindings to literal list items', () => {
    const { code } = compileWithVFor(
      `<option v-for="(item, i) in ['all', 'active']" :key="item" :value="item">{{ i }}: {{ item }}</option>`,
    )
    expect(code).matchSnapshot()
    expect(code).toContain('_setValue(')
    expect(code).toContain('_toDisplayString(')
    expect(code).not.toContain('_renderEffect(')
  })

  test('does not split a reactive row effect around a literal list alias', () => {
    const { code } = compileWithVFor(
      `<button v-for="i in 3" :title="title" :id="i">{{ i }}: {{ label }}</button>`,
    )
    expect(code).matchSnapshot()
    expect(code.match(/_renderEffect\(/g)).toHaveLength(1)
    expect(code).toContain('_ctx.label')
  })

  test('preserves row initialization order with a one-time select value', () => {
    const { code } = compileWithVFor(
      `<div v-for="row in rows" :key="row.id"><select value="x"><option :value="row.id">A</option></select><span :class="{ active: row.id === selected }">{{ row.id }}</span></div>`,
    )
    expect(code).not.toContain('_createSelector(')
    expect(code).not.toContain('_setTextOnce(')
    expect(code).not.toContain('_withOnce')
    expect(code.indexOf('_setValue(n2, _for_item0.value.id)')).toBeGreaterThan(
      -1,
    )
    expect(code.indexOf('_setValue(n2, _for_item0.value.id)')).toBeLessThan(
      code.indexOf('_setValue(n3, "x")'),
    )
  })

  test('lifts key-only option bindings when the select has no value to order', () => {
    const { code } = compileWithVFor(
      `<div v-for="row in rows" :key="row.id"><select><option :value="row.id">{{ row.id }}</option></select></div>`,
    )
    expect(code).toContain('_setTextOnce(')
    expect(code).not.toContain('_renderEffect(')
  })

  test('notifies the select for list and individual option changes', () => {
    const { code } = compileWithVFor(
      `<div><select :value="value"><option v-for="o in options" :value="o.id">{{ o.name }}</option></select></div>`,
    )
    expect(code.match(/_queueSelectUpdate\(n3\)/g)).toHaveLength(2)
    expect(code).toContain('_setSelectValue(n3, _ctx.value, true)')
  })

  test('keeps owner updates when a list contains components', () => {
    const { code } = compileWithVFor(
      `<div><select :value="value"><MyOption v-for="o in options" :value="o.id" /></select></div>`,
    )
    expect(code).not.toContain('_queueSelectUpdate')
    expect(code).toMatch(/_setSelectValue\(n\d+, _ctx.value\)/)
  })

  test('lifts a class selector on a select without moving its option bindings', () => {
    const { code } = compileWithVFor(
      `<div v-for="row in rows" :key="row.id"><select :value="row.val" :class="{ active: row.id === selected }"><option :value="row.id">A</option></select></div>`,
    )
    expect(code).toContain('_createSelector(')
    expect(code).toMatch(/_setValue\(n2, [^)]+\)[\s\S]*_setSelectValue\(n3, /)
  })

  test.each([':value="value"', 'v-model="value"'])(
    'keeps a local option list with static siblings and unrelated bindings for %s',
    binding => {
      const { code } = compile(
        `<div><select ${binding} @change="change" :disabled="off" :class="cls" :style="style" :id="id" v-show="show" :ref="el">
          <option value="">Choose</option><!-- options -->
          <option v-for="o in options" :value="o.id">{{ o.name }}</option>
          <option :value="0">Other</option>
        </select></div>`,
        { prefixIdentifiers: true, comments: true },
      )
      expect(code.match(/_queueSelectUpdate\(n\d+\)/g)).toHaveLength(2)
      expect(code).toContain(
        binding.startsWith(':') ? '_setSelectValue(' : '_applySelectModel(',
      )
    },
  )

  test.each([
    '<option v-for="o in options" v-option="o.value" />',
    '<option v-for="o in options" :value="o.value" /><option :value="other" />',
    '<option v-for="o in options" :value="o.value" /><option>{{ other }}</option>',
    '<option v-for="o in options" :value="o.value" /><option v-for="o in more" :value="o.value" />',
  ])('keeps owner updates for untracked option changes in %s', options => {
    const { code } = compile(
      `<div><select :value="value">${options}</select></div>`,
      { prefixIdentifiers: true },
    )
    expect(code).not.toContain('_queueSelectUpdate')
    expect(code).toMatch(/_setSelectValue\(n\d+, _ctx.value\)/)
  })

  test.each([
    'v-bind="attrs"',
    ':[key]="prop"',
    ':multiple.attr="multi"',
    ':selectedIndex="index"',
    ':selected-index.camel="index"',
    ':length="length"',
    ':innerHTML="html"',
    ':textContent="text"',
    ':value="other"',
    'v-custom="custom"',
  ])('keeps owner updates for select v-model with %s', binding => {
    const { code } = compile(
      `<div><select v-model="value" ${binding}><option v-for="o in options" :value="o">{{ o }}</option></select></div>`,
      { prefixIdentifiers: true },
    )
    expect(code).not.toContain('_queueSelectUpdate')
    expect(code).toContain('_applySelectModel(')
  })

  test.each(['@[ev]="fn"', 'v-on="listeners"'])(
    'keeps option list updates local regardless of the position of %s',
    listener => {
      for (const binding of ['v-model="value"', ':value="value"']) {
        for (const props of [
          `${listener} ${binding}`,
          `${binding} ${listener}`,
        ]) {
          const { code } = compile(
            `<div><select ${props}><option v-for="o in options" :value="o">{{ o }}</option></select></div>`,
            { prefixIdentifiers: true },
          )
          expect(code).toContain('_queueSelectUpdate(')
        }
      }
    },
  )

  test('lifts a value selector on a static-option select', () => {
    const { code } = compileWithVFor(
      `<div v-for="row in rows" :key="row.id"><select :value="row.id === active ? 'b' : 'a'"><option>a</option><option>b</option></select></div>`,
    )
    expect(code).toContain('_createSelector(')
    expect(code).not.toContain('_renderEffect(')
  })
})
