import { BindingTypes, ErrorCodes, NodeTypes } from '@vue/compiler-dom'
import {
  VaporComponentFlags,
  VaporSlotFlags,
  VaporVForFlags,
} from '@vue/shared'
import {
  IRNodeTypes,
  IRSlotType,
  compile as compileVapor,
  transformChildren,
  transformComment,
  transformElement,
  transformSlotOutlet,
  transformText,
  transformVBind,
  transformVFor,
  transformVIf,
  transformVOn,
  transformVSlot,
} from '../../src'
import { makeCompile } from './_utils'

const dynamicSlotRootFlag = `${
  VaporComponentFlags.SLOT_SINGLE_ROOT | VaporComponentFlags.SLOT_ROOT
} /* SLOT_SINGLE_ROOT, SLOT_ROOT */`
const slotNonStableFlag = `_markNonStableSlot(`
const forwardedFlag = `${VaporSlotFlags.FORWARDED} /* FORWARDED */`
const keyedSlotRootCallRE =
  /const (n\d+) = _createKeyedFragment\([\s\S]*?\n\s*}, true\)\n\s*return \1/

const compileWithSlots = makeCompile({
  nodeTransforms: [
    transformText,
    transformVIf,
    transformVFor,
    transformSlotOutlet,
    transformElement,
    transformVSlot,
    transformComment,
    transformChildren,
  ],
  directiveTransforms: {
    bind: transformVBind,
    on: transformVOn,
  },
})

describe('compiler: transform slot', () => {
  test('implicit default slot', () => {
    const { ir, code } = compileWithSlots(`<Comp><div/></Comp>`)
    expect(code).toMatchSnapshot()
    expect(code).not.toContain(slotNonStableFlag)

    expect([...ir.template.keys()]).toEqual(['<div>'])
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.CREATE_COMPONENT_NODE,
      id: 1,
      tag: 'Comp',
      props: [[]],
      slots: [
        {
          slotType: IRSlotType.STATIC,
          slots: {
            default: {
              type: IRNodeTypes.BLOCK,
              dynamic: {
                children: [{ template: 0 }],
              },
            },
          },
        },
      ],
    })
    expect(ir.block.returns).toEqual([1])
    expect(ir.block.dynamic).toMatchObject({
      children: [{ id: 1 }],
    })
  })

  test('default slot with v-if directive', () => {
    const { ir, code } = compileWithSlots(
      `<Comp><template # v-if="show"></template></Comp>`,
    )
    expect(code).toMatchSnapshot()
    expect(code).toContain(`$: _createDynamicSlots([`)
    expect(code).toContain(`let s\n`)
    expect(code).toContain(`fn: s || (s = () =>`)

    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.CREATE_COMPONENT_NODE,
      id: 1,
      tag: 'Comp',
      props: [[]],
      slots: [
        {
          slotType: IRSlotType.CONDITIONAL,
        },
      ],
    })
    expect(ir.block.returns).toEqual([1])
    expect(ir.block.dynamic).toMatchObject({
      children: [{ id: 1 }],
    })
    expect(code).contains(`name: "default",`)
  })

  test('default slot with v-for directive', () => {
    const { ir, code } = compileWithSlots(
      `<Comp><template # v-for="item in list">{{ item }}</template></Comp>`,
    )
    expect(code).toMatchSnapshot()
    expect(code).toContain(`$: [`)

    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.CREATE_COMPONENT_NODE,
      id: 2,
      tag: 'Comp',
      props: [[]],
      slots: [
        {
          slotType: IRSlotType.LOOP,
          name: {
            type: NodeTypes.SIMPLE_EXPRESSION,
            content: 'default',
            isStatic: true,
          },
          fn: { type: IRNodeTypes.BLOCK },
          loop: {
            source: { content: 'list' },
            value: { content: 'item' },
            index: undefined,
          },
        },
      ],
    })
    expect(ir.block.returns).toEqual([2])
    expect(ir.block.dynamic).toMatchObject({
      children: [{ id: 2 }],
    })
    expect(code).contains(`(item) => ("default")`)
  })

  test('on-component default slot', () => {
    const { ir, code } = compileWithSlots(
      `<Comp v-slot="{ foo }">{{ foo + bar }}</Comp>`,
    )
    expect(code).toMatchSnapshot()

    expect(code).contains(
      `_createAssetComponent("Comp", null, (_slotProps0) =>`,
    )
    expect(code).contains(`_slotProps0.foo + _ctx.bar`)

    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.CREATE_COMPONENT_NODE,
      tag: 'Comp',
      props: [[]],
      slots: [
        {
          slotType: IRSlotType.STATIC,
          slots: {
            default: {
              type: IRNodeTypes.BLOCK,
              props: {
                type: NodeTypes.SIMPLE_EXPRESSION,
                content: '{ foo }',
                ast: {
                  type: 'ArrowFunctionExpression',
                  params: [{ type: 'ObjectPattern' }],
                },
              },
            },
          },
        },
      ],
    })
  })

  test('on component named slot', () => {
    const { ir, code } = compileWithSlots(
      `<Comp v-slot:named="{ foo }">{{ foo + bar }}</Comp>`,
    )
    expect(code).toMatchSnapshot()

    expect(code).contains(`"named": (_slotProps0) =>`)
    expect(code).contains(`_slotProps0.foo + _ctx.bar`)

    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.CREATE_COMPONENT_NODE,
      tag: 'Comp',
      slots: [
        {
          slotType: IRSlotType.STATIC,
          slots: {
            named: {
              type: IRNodeTypes.BLOCK,
              props: {
                type: NodeTypes.SIMPLE_EXPRESSION,
                content: '{ foo }',
              },
            },
          },
        },
      ],
    })
  })

  test('on component dynamically named slot', () => {
    const { ir, code } = compileWithSlots(
      `<Comp v-slot:[named]="{ foo }">{{ foo + bar }}</Comp>`,
    )
    expect(code).toMatchSnapshot()

    expect(code).contains(`let s\n`)
    expect(code).contains(`fn: s || (s = (_slotProps0) =>`)
    expect(code).contains(`_slotProps0.foo + _ctx.bar`)

    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.CREATE_COMPONENT_NODE,
      tag: 'Comp',
      slots: [
        {
          name: {
            type: NodeTypes.SIMPLE_EXPRESSION,
            content: 'named',
            isStatic: false,
          },
          fn: {
            type: IRNodeTypes.BLOCK,
            props: {
              type: NodeTypes.SIMPLE_EXPRESSION,
              content: '{ foo }',
            },
          },
        },
      ],
    })
  })

  test('nested component should not inherit parent slots', () => {
    const { code } = compileWithSlots(`
      <Foo>
        <template #header></template>
        <Bar />
      </Foo>
    `)
    expect(code).toMatchSnapshot()
  })

  test('slot prop alias uses original key', () => {
    const { code } = compileWithSlots(
      `<Comp><template #default="{ msg: msg1 }">{{ msg1 }}</template></Comp>`,
    )

    expect(code).toMatchSnapshot()
    expect(code).contains(
      `_createAssetComponent("Comp", null, (_slotProps0) =>`,
    )
    expect(code).contains(`_slotProps0.msg`)
  })

  test('slot prop nested destructuring', () => {
    const { code } = compileWithSlots(
      `<Comp><template #default="{ foo: { bar: baz } }">{{ baz }}</template></Comp>`,
    )

    expect(code).toMatchSnapshot()
    expect(code).contains(
      `_createAssetComponent("Comp", null, (_slotProps0) =>`,
    )
    expect(code).contains(`_slotProps0.foo.bar`)
  })

  test('slot prop computed key destructuring', () => {
    const { code } = compileWithSlots(
      `<Comp><template #default="{ [key]: val }">{{ val }}</template></Comp>`,
    )

    expect(code).toMatchSnapshot()
    expect(code).contains(
      `_createAssetComponent("Comp", null, (_slotProps0) =>`,
    )
    expect(code).contains(`_slotProps0[_ctx.key]`)
  })

  test('slot prop rest destructuring', () => {
    const { code } = compileWithSlots(
      `<Comp><template #default="{ foo, ...rest }">{{ rest.bar }}</template></Comp>`,
    )

    expect(code).toMatchSnapshot()
    expect(code).contains(
      `_createAssetComponent("Comp", null, (_slotProps0) =>`,
    )
    expect(code).contains(`_getRestElement(_slotProps0`)
  })

  test('slot prop array rest destructuring', () => {
    const { code } = compileWithSlots(
      `<Comp><template #default="{ arr: [first, ...rest] }">{{ rest[0] }}</template></Comp>`,
    )

    expect(code).toMatchSnapshot()
    expect(code).contains(
      `_createAssetComponent("Comp", null, (_slotProps0) =>`,
    )
    expect(code).contains(`_slotProps0.arr.slice(1)`)
  })

  test('slot prop default value', () => {
    const { code } = compileWithSlots(
      `<Comp><template #default="{ foo = 1 }">{{ foo }}</template></Comp>`,
    )

    expect(code).toMatchSnapshot()
    expect(code).contains(
      `_createAssetComponent("Comp", null, (_slotProps0) =>`,
    )
    expect(code).contains(`_getDefaultValue(_slotProps0.foo, () => (1))`)
  })

  test('slot prop nested default value', () => {
    const { code } = compileWithSlots(
      `<Comp><template #default="{ foo: [bar = 1], baz: { qux = 2 } }">{{ bar + qux }}</template></Comp>`,
    )

    expect(code).toMatchSnapshot()
    expect(code).contains(
      `_createAssetComponent("Comp", null, (_slotProps0) =>`,
    )
    expect(code).contains(`_getDefaultValue(_slotProps0.foo[0], () => (1))`)
    expect(code).contains(`_getDefaultValue(_slotProps0.baz.qux, () => (2))`)
  })

  test('slot prop rest with computed keys preserved', () => {
    const { code } = compileWithSlots(
      `<Comp><template #default="{ foo, [key]: val, ...rest }">{{ foo + rest.other }}</template></Comp>`,
    )

    expect(code).toMatchSnapshot()
    expect(code).contains(
      `_createAssetComponent("Comp", null, (_slotProps0) =>`,
    )
    expect(code).contains(`_getRestElement(_slotProps0, ["foo", _ctx.key])`)
  })

  test('named slots w/ implicit default slot', () => {
    const { ir, code } = compileWithSlots(
      `<Comp>
        <template #one>foo</template>bar<span/>
      </Comp>`,
    )
    expect(code).toMatchSnapshot()

    expect([...ir.template.keys()]).toEqual(['foo', 'bar', '<span>'])
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.CREATE_COMPONENT_NODE,
      id: 4,
      tag: 'Comp',
      props: [[]],
      slots: [
        {
          slotType: IRSlotType.STATIC,
          slots: {
            one: {
              type: IRNodeTypes.BLOCK,
              dynamic: {
                children: [{ template: 0 }],
              },
            },
            default: {
              type: IRNodeTypes.BLOCK,
              dynamic: {
                children: [{}, { template: 1 }, { template: 2 }],
              },
            },
          },
        },
      ],
    })
  })

  test('nested slots scoping', () => {
    const { ir, code } = compileWithSlots(
      `<Comp>
        <template #default="{ foo }">
          <Inner v-slot="{ bar }">
            {{ foo + bar + baz }}
          </Inner>
          {{ foo + bar + baz }}
        </template>
      </Comp>`,
    )
    expect(code).toMatchSnapshot()

    expect(code).contains(
      `_createAssetComponent("Comp", null, (_slotProps0) =>`,
    )
    expect(code).contains(
      `_createComponentWithFallback(_component_Inner, null, (_slotProps1) =>`,
    )
    expect(code).contains(`_slotProps0.foo + _slotProps1.bar + _ctx.baz`)
    expect(code).contains(`_slotProps0.foo + _ctx.bar + _ctx.baz`)

    const outerOp = ir.block.dynamic.children[0].operation
    expect(outerOp).toMatchObject({
      type: IRNodeTypes.CREATE_COMPONENT_NODE,
      tag: 'Comp',
      props: [[]],
      slots: [
        {
          slotType: IRSlotType.STATIC,
          slots: {
            default: {
              type: IRNodeTypes.BLOCK,
              props: {
                type: NodeTypes.SIMPLE_EXPRESSION,
                content: '{ foo }',
              },
            },
          },
        },
      ],
    })
    expect(
      (outerOp as any).slots[0].slots.default.dynamic.children[0].operation,
    ).toMatchObject({
      type: IRNodeTypes.CREATE_COMPONENT_NODE,
      tag: 'Inner',
      slots: [
        {
          slotType: IRSlotType.STATIC,
          slots: {
            default: {
              type: IRNodeTypes.BLOCK,
              props: {
                type: NodeTypes.SIMPLE_EXPRESSION,
                content: '{ bar }',
              },
            },
          },
        },
      ],
    })
  })

  test('dynamic slots name', () => {
    const { ir, code } = compileWithSlots(
      `<Comp>
        <template #[name]>foo</template>
      </Comp>`,
    )
    expect(code).toMatchSnapshot()
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.CREATE_COMPONENT_NODE,
      tag: 'Comp',
      slots: [
        {
          name: {
            type: NodeTypes.SIMPLE_EXPRESSION,
            content: 'name',
            isStatic: false,
          },
          fn: { type: IRNodeTypes.BLOCK },
        },
      ],
    })
  })

  test('dynamic slots name w/ v-for', () => {
    const { ir, code } = compileWithSlots(
      `<Comp>
        <template v-for="item in list" #[item]="{ bar }">{{ bar }}</template>
      </Comp>`,
    )
    expect(code).toMatchSnapshot()

    expect(code).contains(`(_slotProps1) =>`)
    expect(code).contains(`_setText(n0, _toDisplayString(_slotProps1.bar))`)

    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.CREATE_COMPONENT_NODE,
      tag: 'Comp',
      slots: [
        {
          name: {
            type: NodeTypes.SIMPLE_EXPRESSION,
            content: 'item',
            isStatic: false,
          },
          fn: { type: IRNodeTypes.BLOCK },
          loop: {
            source: { content: 'list' },
            value: { content: 'item' },
            index: undefined,
          },
        },
      ],
    })
  })

  test('dynamic slots name w/ keyed v-for', () => {
    const { ir, code } = compileWithSlots(
      `<Comp>
        <template v-for="item in list" :key="item.id" #[item.name]>{{ item.label }}</template>
      </Comp>`,
    )
    expect(code).toMatchSnapshot()
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.CREATE_COMPONENT_NODE,
      tag: 'Comp',
      slots: [
        {
          name: { content: 'item.name' },
          loop: {
            source: { content: 'list' },
            value: { content: 'item' },
          },
          keyProp: { content: 'item.id' },
        },
      ],
    })
  })

  test('dynamic slots name w/ v-for and provide absent key', () => {
    const { ir, code } = compileWithSlots(
      `<Comp>
        <template v-for="(,,index) in list" #[index]>foo</template>
      </Comp>`,
    )
    expect(code).toMatchSnapshot()
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.CREATE_COMPONENT_NODE,
      tag: 'Comp',
      slots: [
        {
          name: {
            type: NodeTypes.SIMPLE_EXPRESSION,
            content: 'index',
            isStatic: false,
          },
          fn: { type: IRNodeTypes.BLOCK },
          loop: {
            source: { content: 'list' },
            value: undefined,
            index: {
              type: NodeTypes.SIMPLE_EXPRESSION,
            },
          },
        },
      ],
    })
  })

  test('dynamic slots name w/ v-if / v-else[-if]', () => {
    const { ir, code } = compileWithSlots(
      `<Comp>
        <template v-if="condition" #condition>condition slot</template>
        <template v-else-if="anotherCondition" #condition="{ foo, bar }">another condition</template>
        <template v-else #condition>else condition</template>
      </Comp>`,
    )
    expect(code).toMatchSnapshot()

    expect(code).contains(`let s, s1, s2\n`)
    expect(code).contains(`fn: s1 || (s1 = (_slotProps0) =>`)

    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.CREATE_COMPONENT_NODE,
      tag: 'Comp',
      slots: [
        {
          slotType: IRSlotType.CONDITIONAL,
          condition: { content: 'condition' },
          positive: {
            slotType: IRSlotType.DYNAMIC,
          },
          negative: {
            slotType: IRSlotType.CONDITIONAL,
            condition: { content: 'anotherCondition' },
            positive: {
              slotType: IRSlotType.DYNAMIC,
            },
            negative: { slotType: IRSlotType.DYNAMIC },
          },
        },
      ],
    })
  })

  test('slot v-else missing adjacent v-if should report compiler error', () => {
    const cases = [
      `<Comp><template #foo v-else>foo</template></Comp>`,
      `<Comp><template #foo v-else-if="ok">foo</template></Comp>`,
    ]

    for (const source of cases) {
      const onError = vi.fn()
      expect(() => compileWithSlots(source, { onError })).not.toThrow()
      expect(onError).toHaveBeenCalledTimes(1)
      expect(onError.mock.calls[0][0]).toMatchObject({
        code: ErrorCodes.X_V_ELSE_NO_ADJACENT_IF,
      })
    }
  })

  test('slot + v-if / v-else[-if] should not cause error', () => {
    const { code } = compileWithSlots(
      `<div>
        <slot name="foo"></slot>
        <Foo v-if="true"></Foo>
        <Bar v-else />
      </div>`,
    )
    expect(code).toMatchSnapshot()
  })

  test('quote slot name', () => {
    const { code } = compileWithSlots(
      `<Comp><template #nav-bar-title-before></template></Comp>`,
    )
    expect(code).toMatchSnapshot()
    expect(code).contains(`"nav-bar-title-before"`)
  })

  describe('slot fast path', () => {
    test('comment-only default slot is non-stable', () => {
      const { code } = compileWithSlots(
        `<Comp><template #default><!--foo--></template></Comp>`,
      )

      expect(code).toContain(slotNonStableFlag)
    })

    test('component root is stable', () => {
      const { code } = compileWithSlots(`<A><B/></A>`)

      expect(code).toMatchSnapshot()
      expect(code).not.toContain(slotNonStableFlag)
    })

    test('stable root sibling keeps slot content stable', () => {
      const { code } = compileWithSlots(
        `<Comp><span/><div v-if="show"/></Comp>`,
      )

      expect(code).not.toContain(slotNonStableFlag)
      expect(code).not.toContain('SLOT_ROOT')
    })

    test('static component root sibling keeps slot content stable', () => {
      const { code } = compileWithSlots(
        `<Comp><Foo/><component :is="view"/></Comp>`,
      )

      expect(code).not.toContain(slotNonStableFlag)
      expect(code).not.toContain(`null, null, ${dynamicSlotRootFlag})`)
    })

    test('root v-if slot content is non-stable', () => {
      const { code } = compileWithSlots(`<Comp><span v-if="show"/></Comp>`)

      expect(code).toMatchSnapshot()
      expect(code).toContain(slotNonStableFlag)
    })

    test('root v-for slot content is non-stable', () => {
      const { code } = compileWithSlots(
        `<Comp><span v-for="item in list"/></Comp>`,
      )

      expect(code).toMatchSnapshot()
      expect(code).toContain(slotNonStableFlag)
    })

    test('all dynamic root slot content is non-stable', () => {
      const { code } = compileWithSlots(
        `<Comp><div v-if="a"/><p v-if="b"/></Comp>`,
      )

      expect(code).toContain(slotNonStableFlag)
      expect(code).toContain('SLOT_ROOT')
    })

    test('root v-for with root v-if slot content is non-stable', () => {
      const { code } = compileWithSlots(
        `<Comp><div v-for="item in list"/><p v-if="ok"/></Comp>`,
      )

      expect(code).toContain(slotNonStableFlag)
      expect(code).toContain(
        `, undefined, ${
          VaporVForFlags.IS_SINGLE_NODE | VaporVForFlags.SLOT_ROOT
        } /* IS_SINGLE_NODE, SLOT_ROOT */)`,
      )
      expect(code).toContain('SLOT_ROOT')
    })

    test('comment with dynamic root slot content is non-stable', () => {
      const { code } = compileWithSlots(
        `<Comp><!--foo--><div v-if="show"/></Comp>`,
      )

      expect(code).toContain(slotNonStableFlag)
      expect(code).toContain('SLOT_ROOT')
    })

    test('runtime dynamic component root is non-stable', () => {
      // Keep VDOM parity for <Comp><component :is="view" /></Comp>:
      // fallback renders when view is null, unlike <Comp><Foo /></Comp> where
      // the static component vnode is valid even if Foo renders empty output.
      const { code } = compileWithSlots(`<Comp><component :is="view"/></Comp>`)

      expect(code).toMatchSnapshot()
      expect(code).toContain(slotNonStableFlag)
      expect(code).toContain(`null, null, ${dynamicSlotRootFlag})`)
    })

    test('non-root v-if under stable template root is stable', () => {
      const { code } = compileWithSlots(
        `<Comp><div><span v-if="show"/></div></Comp>`,
      )

      expect(code).toMatchSnapshot()
      expect(code).not.toContain(slotNonStableFlag)
    })

    test('ordinary slot outlet fallback does not track parent content', () => {
      const { code } = compileWithSlots(`<slot><span v-if="show"/></slot>`)

      expect(code).not.toContain('SLOT_ROOT')
    })

    test('forwarded root slot outlet fallback tracks root validity', () => {
      const { code } = compileWithSlots(
        `<Comp><slot><span v-if="show"/></slot></Comp>`,
      )

      expect(code).toMatchSnapshot()
      expect(code).toContain(slotNonStableFlag)
      expect(code).toContain('SLOT_ROOT')
    })
  })

  describe('forwarded slots', () => {
    test('<slot> tag only', () => {
      const { code } = compileWithSlots(`<Comp><slot/></Comp>`)
      expect(code).toContain(slotNonStableFlag)
      expect(code).toContain(
        `_createSlot("default", null, null, ${forwardedFlag})`,
      )
      expect(code).toMatchSnapshot()
    })

    test('root slot outlet with stable sibling does not notify parent', () => {
      const { code } = compileWithSlots(`<Comp><slot/><span/></Comp>`)

      expect(code).not.toContain('SLOT_ROOT')
      expect(code).not.toContain('FORWARDED')
      expect(code).not.toContain(slotNonStableFlag)
    })

    test('multiple dynamic slot roots are each forwarded', () => {
      const { code } = compileWithSlots(
        `<Comp><slot name="a"/><slot name="b"/></Comp>`,
      )

      expect(code.match(/FORWARDED/g)).toHaveLength(2)
      expect(code).toContain(forwardedFlag)
    })

    test('slot root beside a dynamic sibling is forwarded', () => {
      const { code } = compileWithSlots(`<Comp><slot/><span v-if="ok"/></Comp>`)

      expect(code).toContain(forwardedFlag)
    })

    test('v-once slot roots are forwarded without update tracking', () => {
      const { code } = compileVapor(
        `<Comp><slot v-once name="a"/><slot name="b"/></Comp>`,
      )

      expect(code.match(/FORWARDED/g)).toHaveLength(2)
      expect(code).toContain('ONCE, FORWARDED')
    })

    test('v-once unique slot root is forwarded without update tracking', () => {
      const { code } = compileVapor(`<Comp><slot v-once /></Comp>`)

      expect(code).toContain('ONCE, FORWARDED')
    })

    test.each([
      [
        'v-if branch',
        `<Comp><template v-if="ok"><slot/><span/></template></Comp>`,
      ],
      [
        'v-for item',
        `<Comp><template v-for="item in items"><slot/><span/></template></Comp>`,
      ],
    ])(
      'root slot outlet with stable sibling in %s does not notify parent',
      (_, source) => {
        const { code } = compileWithSlots(source)

        expect(code).toContain('SLOT_ROOT')
        expect(code).not.toContain('FORWARDED')
      },
    )

    test('root slot outlet with stable sibling in forwarded fallback does not notify parent', () => {
      const { code } = compileWithSlots(
        `<Comp><slot><slot/><span/></slot></Comp>`,
      )

      expect(code).toMatch(/const n\d+ = _createSlot\(\)/)
    })

    test('root slot outlet with dynamic key tracks the keyed fragment and outlet', () => {
      const { code } = compileVapor(`<Comp><slot :key="key" /></Comp>`, {
        prefixIdentifiers: true,
      })

      // the key is also a slot prop, like vdom
      expect(code).toContain(
        `_createSlot("default", () => ({ key: _ctx.key }), null, ${forwardedFlag})`,
      )
      expect(code).toMatch(keyedSlotRootCallRE)
    })

    test('the key of a slot outlet is also a slot prop', () => {
      const { code } = compileVapor(`<slot :key="id" :x="1" />`, {
        prefixIdentifiers: true,
      })
      expect(code).toContain('_createKeyedFragment(() => (_ctx.id)')
      expect(code).toMatch(
        /_createSlot\("default", \(\) => \(\{\s+key: _ctx\.id,\s+x: 1\s+\}\)\)/,
      )

      // keyed by v-for: no keyed fragment of its own
      const { code: forCode } = compileVapor(
        `<slot v-for="i in list" :key="i" />`,
        { prefixIdentifiers: true },
      )
      expect(forCode).not.toContain('_createKeyedFragment(')
      expect(forCode).toContain(
        '_createSlot("default", () => ({ key: _for_item0.value }))',
      )
    })

    test('keyed slot block with stable sibling does not track slot boundary', () => {
      const { code } = compileVapor(
        `<Comp><template :key="key"><slot /><span /></template></Comp>`,
        { prefixIdentifiers: true },
      )

      expect(code).toContain('_createKeyedFragment(')
      expect(code).not.toContain('SLOT_ROOT')
      expect(code).not.toMatch(keyedSlotRootCallRE)
    })

    test('<slot> tag w/ v-if', () => {
      const { code } = compileWithSlots(`<Comp><slot v-if="ok"/></Comp>`)
      expect(code).toMatchSnapshot()
    })

    test('<slot> tag w/ v-for', () => {
      const { code } = compileWithSlots(`<Comp><slot v-for="a in b"/></Comp>`)
      expect(code).toMatchSnapshot()
    })

    test('<slot> tag w/ template', () => {
      const { code } = compileWithSlots(
        `<Comp><template #default><slot/></template></Comp>`,
      )
      expect(code).toMatchSnapshot()
    })

    test('<slot w/ nested component>', () => {
      const { code } = compileWithSlots(`<Comp><Comp><slot/></Comp></Comp>`)
      expect(code).toMatchSnapshot()
    })
  })

  describe('errors', () => {
    test('error on extraneous children w/ named default slot', () => {
      const onError = vi.fn()
      const source = `<Comp><template #default>foo</template>bar</Comp>`
      compileWithSlots(source, { onError })
      const index = source.indexOf('bar')
      expect(onError.mock.calls[0][0]).toMatchObject({
        code: ErrorCodes.X_V_SLOT_EXTRANEOUS_DEFAULT_SLOT_CHILDREN,
        loc: {
          start: {
            offset: index,
            line: 1,
            column: index + 1,
          },
          end: {
            offset: index + 3,
            line: 1,
            column: index + 4,
          },
        },
      })
    })

    test('ignore comments when checking extraneous default slot children', () => {
      const onError = vi.fn()
      const source = `<Comp><template #default>foo</template><!--  --></Comp>`
      compileWithSlots(source, { onError })
      expect(onError).not.toHaveBeenCalled()
    })

    test('comment-only children should still generate implicit default slot', () => {
      const { ir, code } = compileWithSlots(`<Comp><!--foo--></Comp>`)

      expect(code).toContain(`<!--foo-->`)
      expect(code).toContain(slotNonStableFlag)
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        slots: [
          {
            slotType: IRSlotType.STATIC,
            slots: {
              default: {
                type: IRNodeTypes.BLOCK,
              },
            },
          },
        ],
      })
    })

    test('comments should be excluded from mixed implicit default slot content', () => {
      const { code } = compileWithSlots(
        `<Comp><template #one>foo</template><!--bar--><span/></Comp>`,
      )

      expect(code).not.toContain(`<!--bar-->`)
    })

    test('error on duplicated slot names', () => {
      const onError = vi.fn()
      const source = `<Comp><template #foo></template><template #foo></template></Comp>`
      compileWithSlots(source, { onError })
      const index = source.lastIndexOf('#foo')
      expect(onError.mock.calls[0][0]).toMatchObject({
        code: ErrorCodes.X_V_SLOT_DUPLICATE_SLOT_NAMES,
        loc: {
          start: {
            offset: index,
            line: 1,
            column: index + 1,
          },
          end: {
            offset: index + 4,
            line: 1,
            column: index + 5,
          },
        },
      })
    })

    test('error on invalid mixed slot usage', () => {
      const onError = vi.fn()
      const source = `<Comp v-slot="foo"><template #foo></template></Comp>`
      compileWithSlots(source, { onError })
      const index = source.lastIndexOf('v-slot="foo"')
      expect(onError.mock.calls[0][0]).toMatchObject({
        code: ErrorCodes.X_V_SLOT_MIXED_SLOT_USAGE,
        loc: {
          start: {
            offset: index,
            line: 1,
            column: index + 1,
          },
          end: {
            offset: index + 12,
            line: 1,
            column: index + 13,
          },
        },
      })
    })

    test('error on v-slot usage on plain elements', () => {
      const onError = vi.fn()
      const source = `<div v-slot/>`
      compileWithSlots(source, { onError })
      const index = source.indexOf('v-slot')
      expect(onError.mock.calls[0][0]).toMatchObject({
        code: ErrorCodes.X_V_SLOT_MISPLACED,
        loc: {
          start: {
            offset: index,
            line: 1,
            column: index + 1,
          },
          end: {
            offset: index + 6,
            line: 1,
            column: index + 7,
          },
        },
      })
    })
  })

  describe(`with whitespace: 'preserve'`, () => {
    test('named default slot + implicit whitespace content', () => {
      const source = `
      <Comp>
        <template #header> Header </template>
        <template #default> Default </template>
      </Comp>
      `
      const { code } = compileWithSlots(source, {
        whitespace: 'preserve',
      })

      expect(
        `Extraneous children found when component already has explicitly named default slot.`,
      ).not.toHaveBeenWarned()
      expect(code).toMatchSnapshot()
    })

    test('implicit default slot', () => {
      const source = `
      <Comp>
        <template #header> Header </template>
        <p/>
      </Comp>
      `
      const { code } = compileWithSlots(source, {
        whitespace: 'preserve',
      })

      expect(
        `Extraneous children found when component already has explicitly named default slot.`,
      ).not.toHaveBeenWarned()
      expect(code).toMatchSnapshot()
    })

    test('should not generate whitespace only default slot', () => {
      const source = `
      <Comp>
        <template #header> Header </template>
        <template #footer> Footer </template>
      </Comp>
      `
      const { code, ir } = compileWithSlots(source, {
        whitespace: 'preserve',
      })

      const slots = (ir.block.dynamic.children[0].operation as any).slots[0]
        .slots
      // should be: header, footer (no default)
      expect(Object.keys(slots).length).toBe(2)
      expect(!!slots['default']).toBe(false)

      expect(code).toMatchSnapshot()
    })
  })

  describe('slot owner context', () => {
    test('slot with only static elements is stable', () => {
      const { code } = compileWithSlots(`
        <Comp>
          <template #default>
            <div>static content</div>
          </template>
        </Comp>
      `)
      expect(code).not.toContain(slotNonStableFlag)
      expect(code).toMatchSnapshot()
    })

    test('slot with component is stable', () => {
      const { code } = compileWithSlots(`
        <Comp>
          <template #default>
            <ChildComp />
          </template>
        </Comp>
      `)
      expect(code).not.toContain(slotNonStableFlag)
      expect(code).toMatchSnapshot()
    })

    test('slot with slot outlet is non-stable', () => {
      const { code } = compileWithSlots(`
        <Comp>
          <template #default>
            <slot />
          </template>
        </Comp>
      `)
      expect(code).toContain(slotNonStableFlag)
      expect(code).toMatchSnapshot()
    })

    test('dynamic slot source with slot outlet keeps dynamic slot function', () => {
      const { code } = compileWithSlots(`
        <Comp>
          <template v-for="(_, name) in slots" #[name]>
            <slot :name="name" />
          </template>
        </Comp>
      `)
      expect(code).toContain(`$: [
      _createForSlots`)
      expect(code).toContain(`=> () =>`)
      expect(code).toMatchSnapshot()
    })

    test('dynamic slot name with annotated v-for aliases', () => {
      const { code } = compileWithSlots(`
        <Comp>
          <template v-for="(item: string, index: number) in list" #[item]>{{ index }}</template>
        </Comp>
      `)
      expect(code).toContain('_createForSlots')
      expect(code).toContain('_toDisplayString(_for_key0.value)')
      expect(code).not.toContain('_ctx.index')
      expect(code).toMatchSnapshot()
    })

    test('dynamic slot name with a v-for alias default', () => {
      const { code } = compileWithSlots(`
        <Comp>
          <template v-for="(item, key, index = 99) in list" #[item]>{{ index }}</template>
        </Comp>
      `)
      expect(code).toContain(
        '_toDisplayString(_getDefaultValue(_for_index0.value, () => (99)))',
      )
      expect(code).toContain('(item, key, index = 99) => (item)')
      expect(code).not.toContain('_ctx.index')
    })

    test('slot with component inside v-if is non-stable', () => {
      const { code } = compileWithSlots(`
        <Comp>
          <template #default>
            <div v-if="show">
              <ChildComp />
            </div>
          </template>
        </Comp>
      `)
      expect(code).toContain(slotNonStableFlag)
      expect(code).toMatchSnapshot()
    })

    test('slot with component inside v-for is non-stable', () => {
      const { code } = compileWithSlots(`
        <Comp>
          <template #default>
            <div v-for="item in items">
              <ChildComp />
            </div>
          </template>
        </Comp>
      `)
      expect(code).toContain(slotNonStableFlag)
      expect(code).toMatchSnapshot()
    })

    test('slot with nested v-if containing component is non-stable', () => {
      const { code } = compileWithSlots(`
        <Comp>
          <template #default>
            <div v-if="a">
              <span v-if="b">
                <ChildComp />
              </span>
            </div>
          </template>
        </Comp>
      `)
      expect(code).toContain(slotNonStableFlag)
      expect(code).toMatchSnapshot()
    })

    test('slot with only text interpolation is stable', () => {
      const { code } = compileWithSlots(`
        <Comp>
          <template #default>
            {{ message }}
          </template>
        </Comp>
      `)
      expect(code).not.toContain(slotNonStableFlag)
      expect(code).toMatchSnapshot()
    })

    test('slot with v-if but no component is non-stable', () => {
      const { code } = compileWithSlots(`
        <Comp>
          <template #default>
            <div v-if="show">content</div>
            <span v-else>fallback</span>
          </template>
        </Comp>
      `)
      expect(code).toContain(slotNonStableFlag)
      expect(code).toMatchSnapshot()
    })

    test('slot with v-for but no component is non-stable', () => {
      const { code } = compileWithSlots(`
        <Comp>
          <template #default>
            <div v-for="item in items">{{ item }}</div>
          </template>
        </Comp>
      `)
      expect(code).toContain(slotNonStableFlag)
      expect(code).toMatchSnapshot()
    })

    test('slot with dynamic root and stable sibling is stable', () => {
      const { code } = compileWithSlots(`
        <Comp>
          <template #default>
            <span v-for="item in items">{{ item }}</span>
            <i>tail</i>
          </template>
        </Comp>
      `)
      expect(code).not.toContain(slotNonStableFlag)
      expect(code).not.toContain(
        `, undefined, ${
          VaporVForFlags.IS_SINGLE_NODE | VaporVForFlags.SLOT_ROOT
        } /* IS_SINGLE_NODE, SLOT_ROOT */)`,
      )
      expect(code).toMatchSnapshot()
    })

    test('slot with custom element is stable', () => {
      const { code } = compileWithSlots(
        `
        <Comp>
          <template #default>
            <my-element></my-element>
          </template>
        </Comp>
      `,
        {
          isCustomElement: tag => tag.startsWith('my-'),
        },
      )
      expect(code).not.toContain(slotNonStableFlag)
      expect(code).toMatchSnapshot()
    })

    test('slot with custom element inside v-if is non-stable', () => {
      const { code } = compileWithSlots(
        `
        <Comp>
          <template #default>
            <div v-if="show">
              <my-element></my-element>
            </div>
          </template>
        </Comp>
      `,
        {
          isCustomElement: tag => tag.startsWith('my-'),
        },
      )
      expect(code).toContain(slotNonStableFlag)
      expect(code).toMatchSnapshot()
    })
  })

  test('processes defaults in dynamic slot name and key callbacks', () => {
    const { code } = compileWithSlots(`
      <Comp v-for="row in rows">
        <template
          v-for="(item = row.fallback, key, index = item.id) in row.items"
          #[item.name]
          :key="index"
        >{{ item.name }}</template>
      </Comp>
    `)
    const params = '(item = _for_item0.value.fallback, key, index = item.id)'
    expect(code).toContain(`${params} => (item.name)`)
    expect(code).toContain(`${params} => (index)`)
  })

  test('dynamic slot functions do not shadow setup bindings or sibling declarations', () => {
    const { code } = compileWithSlots(
      `<Comp><template v-if="ok" #default>{{ s }}</template></Comp>
       <Comp><template #[name]>{{ s1 }}</template></Comp>`,
      {
        inline: true,
        bindingMetadata: {
          ok: BindingTypes.SETUP_CONST,
          name: BindingTypes.SETUP_CONST,
          s: BindingTypes.SETUP_CONST,
          s1: BindingTypes.SETUP_CONST,
        },
      },
    )
    expect(code).toMatchSnapshot()
    expect(code).toContain('let s2\n')
    expect(code).toContain('let s3\n')
    expect(code).toContain('fn: s2 || (s2 = () =>')
    expect(code).toContain('fn: s3 || (s3 = () =>')
    expect(code).toContain('_toDisplayString(s)')
    expect(code).toContain('_toDisplayString(s1)')
  })

  test('plain template after a named slot template', () => {
    const { code } = compileWithSlots(
      `<Comp><template #a>x</template><template>y</template></Comp>`,
    )
    expect(code).toContain('"a": t0,')
    expect(code).toContain('"default": () => {')
    expect(code).toContain('_createPlainElement("template")\n')

    // a dynamic slot does not overflow but still leaked into the element
    const { code: dynamic } = compileWithSlots(
      `<Comp><template v-if="ok" #a>x</template><template>y</template></Comp>`,
    )
    expect(dynamic).toContain('_createPlainElement("template")\n')
  })

  test('slot prop default that reads a sibling prop', () => {
    const { code } = compileWithSlots(
      `<Comp v-slot="{ label, title = label }">{{ title }}</Comp>`,
    )
    expect(code).toContain(
      '_getDefaultValue(_slotProps0.title, () => (_slotProps0.label))',
    )
  })

  test('object shorthand of a slot prop with a default', () => {
    const { code } = compileWithSlots(
      `<Comp v-slot="{ a = 1, b }">{{ JSON.stringify({ a, b }) }}</Comp>`,
    )
    expect(code).toContain(
      'JSON.stringify({ a: _getDefaultValue(_slotProps0.a, () => (1)), b: _slotProps0.b })',
    )
  })

  test('marks the single root of a slot body', () => {
    const slotRoot = 'null, null, 4 /* SLOT_SINGLE_ROOT */)'
    const code = (src: string) => compileWithSlots(src).code
    expect(code(`<Comp><Foo /></Comp>`)).toContain(slotRoot)
    expect(code(`<Comp><template #a><Foo /></template></Comp>`)).toContain(
      slotRoot,
    )
    expect(
      code(`<Comp><Foo v-if="ok" /><Bar v-else /></Comp>`).match(
        /4 \/\* SLOT_SINGLE_ROOT/g,
      ),
    ).toHaveLength(2)
    expect(code(`<Comp><Foo /><Bar /></Comp>`)).not.toContain(slotRoot)
    expect(code(`<Comp><Foo v-for="i in l" /></Comp>`)).not.toContain(slotRoot)
    expect(code(`<Comp><div><Foo /></div></Comp>`)).not.toContain(slotRoot)
    expect(code(`<Comp><slot><Foo /></slot></Comp>`)).not.toContain(slotRoot)
    // Transition and KeepAlive pass the attrs they inherit on to their child
    for (const host of ['Transition', 'KeepAlive']) {
      const out = code(`<Comp><${host}><Foo /></${host}></Comp>`)
      expect(out).toContain(`_Vapor${host}, null, () => {`)
      expect(out).toContain('}, 4 /* SLOT_SINGLE_ROOT */)')
      expect(out).toContain(
        '_createComponentWithFallback(_component_Foo, null, null, 1 /* SINGLE_ROOT */)',
      )
    }
  })

  test('slot props do not shadow a nested static slot factory', () => {
    const { code } = compileWithSlots(
      `<List v-slot="t0">
        <Card :label="t0.label">
          <template #detail><span>child</span></template>
        </Card>
      </List>`,
      { isProd: true },
    )
    expect(code).toContain('const t1 = _template("<span>child"')
    expect(code).toContain('() => ({ label: t0.label })')
    expect(code).toContain('"detail": t1')
  })

  test('reserves slot parameters before emitting shared template factories', () => {
    const { code } = compileVapor(
      `<Card><span>child</span></Card>
       <List v-slot=" t1 ">
         <Card :label="t1.label"><span>child</span></Card>
       </List>`,
      { bindingMetadata: { t0: BindingTypes.SETUP_CONST } },
    )
    expect(code).toContain('const t2 = _template("<span>child"')
    expect(code).toContain(
      '_createComponentWithFallback(_component_Card, null, t2)',
    )
    expect(code).toContain('() => ({ label: t1.label }), t2,')
  })

  test('reserves slot parameters before hoisting shared branch renderers', () => {
    const { code } = compileVapor(
      `<span v-if="ok" /><b v-else />
       <Card v-slot=" _if1 ">
         <span v-if="_if1.ok" /><b v-else />
       </Card>`,
      { bindingMetadata: { _if: BindingTypes.SETUP_CONST } },
    )
    expect(code).toContain('const _if2 = ')
    expect(code.match(/, _if2, /g)).toHaveLength(2)
    expect(code).toContain('(_if1.ok) ? 0 : 1')
  })

  test('reserves slot parameters before hoisting shared branch masks', () => {
    const chain = Array.from(
      { length: 33 },
      (_, i) =>
        `<template v-${i ? 'else-if' : 'if'}="ok === ${i}"><i/><b/></template>`,
    ).join('')
    const { code } = compileVapor(`${chain}<Card v-slot="_m">${chain}</Card>`)
    expect(code).toContain('const _m1 = [-1, 1]')
    expect(code).toContain(', _m1, _m1)')
    expect(code).toContain(', 0, _m1)')
  })

  test('skips markNonStableSlot for built-in component slots', () => {
    for (const src of [
      `<Transition><div v-if="ok" /></Transition>`,
      `<TransitionGroup tag="ul"><li v-for="i in l" :key="i" /></TransitionGroup>`,
      `<KeepAlive><component :is="view" /></KeepAlive>`,
      `<Teleport to="body"><div v-if="ok" /></Teleport>`,
      `<Suspense><Async /><template #fallback><div v-if="ok" /></template></Suspense>`,
    ]) {
      expect(compileWithSlots(src).code).not.toContain(slotNonStableFlag)
    }
    // Pure static built-in slot still passes bare template factory
    expect(
      compileWithSlots(`<Transition><div>hi</div></Transition>`).code,
    ).toContain(
      '_createComponent(_VaporTransition, null, t0, 1 /* SINGLE_ROOT */)',
    )
    // User component non-stable slot still emits markNonStableSlot
    expect(compileWithSlots(`<Comp><div v-if="ok" /></Comp>`).code).toContain(
      slotNonStableFlag,
    )
  })
})
