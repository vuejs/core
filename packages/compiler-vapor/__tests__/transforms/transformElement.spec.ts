import { makeCompile } from './_utils'
import {
  IRDynamicPropsKind,
  IRNodeTypes,
  compile,
  transformChildren,
  transformElement,
  transformText,
  transformVBind,
  transformVFor,
  transformVIf,
  transformVOn,
  transformVSlot,
} from '../../src'
import {
  type BindingMetadata,
  BindingTypes,
  ErrorCodes,
  NodeTypes,
  compile as compileDom,
} from '@vue/compiler-dom'

const compileWithElementTransform = makeCompile({
  nodeTransforms: [
    transformVIf,
    transformVFor,
    transformElement,
    transformText,
    transformChildren,
  ],
  directiveTransforms: {
    bind: transformVBind,
    on: transformVOn,
  },
})

const compileWithElementAndSlotTransform = makeCompile({
  nodeTransforms: [
    transformVIf,
    transformVFor,
    transformElement,
    transformVSlot,
    transformText,
    transformChildren,
  ],
  directiveTransforms: {
    bind: transformVBind,
    on: transformVOn,
  },
})

describe('compiler: element transform', () => {
  describe('component', () => {
    test('create single-use asset component with inline resolve', () => {
      const { code, ir, helpers } = compileWithElementTransform(`<Foo/>`)
      expect(code).toMatchSnapshot()
      expect(code).not.toContain('_resolveComponent("Foo")')
      expect(code).toContain(
        'const n0 = _createAssetComponent("Foo", null, null, 1 /* SINGLE_ROOT */)',
      )
      expect(helpers).not.toContain('resolveComponent')
      expect(helpers).toContain('createAssetComponent')
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        id: 0,
        tag: 'Foo',
        asset: true,
        root: true,
        props: [[]],
      })
    })

    test('emit single default slot as raw slot function', () => {
      const { code } = compileWithElementAndSlotTransform(`<Card><div/></Card>`)
      expect(code).toContain(
        `const n1 = _createAssetComponent("Card", null, t0, 1 /* SINGLE_ROOT */)`,
      )
      expect(code).not.toContain(`"default":`)
    })

    test('hoist repeated asset component resolve', () => {
      const { code, helpers } = compileWithElementTransform(
        `<Foo/><div><Foo/></div>`,
      )
      expect(code).toContain('const _component_Foo = _resolveComponent("Foo")')
      expect(code).toContain('_createComponentWithFallback(_component_Foo')
      expect(code).not.toContain('_createAssetComponent("Foo"')
      expect(helpers).toContain('resolveComponent')
      expect(helpers).toContain('createComponentWithFallback')
      expect(helpers).not.toContain('createAssetComponent')
    })

    test('hoist asset component in nested block', () => {
      const { code, helpers } = compileWithElementTransform(`<Foo v-if="ok"/>`)
      expect(code).toContain('const _component_Foo = _resolveComponent("Foo")')
      expect(code).toContain('_createComponentWithFallback(_component_Foo')
      expect(code).not.toContain('_createAssetComponent("Foo"')
      expect(helpers).toContain('resolveComponent')
      expect(helpers).toContain('createComponentWithFallback')
      expect(helpers).not.toContain('createAssetComponent')
    })

    test('hoist asset component also used in component slot', () => {
      const { code, helpers } = compileWithElementAndSlotTransform(
        `<Child /><Parent><Child /></Parent>`,
      )
      expect(code).toMatchSnapshot()
      expect(code).toContain(
        'const _component_Child = _resolveComponent("Child")',
      )
      expect(code).toContain('_createComponentWithFallback(_component_Child)')
      expect(code).not.toContain('_createAssetComponent("Child"')
      expect(helpers).toContain('resolveComponent')
      expect(helpers).toContain('createComponentWithFallback')
    })

    test('hoist asset component also used in conditional component slot', () => {
      const { code, helpers } = compileWithElementAndSlotTransform(
        `<Child /><Parent><template #default><Child v-if="ok" /></template></Parent>`,
      )
      expect(code).toMatchSnapshot()
      expect(code).toContain(
        'const _component_Child = _resolveComponent("Child")',
      )
      expect(code).toContain('_createComponentWithFallback(_component_Child)')
      expect(code).not.toContain('_createAssetComponent("Child"')
      expect(helpers).toContain('resolveComponent')
      expect(helpers).toContain('createComponentWithFallback')
    })

    test('resolve implicitly self-referencing component', () => {
      const { code, helpers } = compileWithElementTransform(`<Example/>`, {
        filename: `/foo/bar/Example.vue?vue&type=template`,
      })
      expect(code).toMatchSnapshot()
      expect(code).not.toContain('_resolveComponent("Example", true)')
      expect(code).toContain(
        'const n0 = _createAssetComponent("Example", null, null, 1 /* SINGLE_ROOT */, null, true)',
      )
      expect(helpers).toContain('createAssetComponent')
      expect(helpers).not.toContain('resolveComponent')
    })

    test('resolve component from setup bindings', () => {
      const { code, ir, helpers } = compileWithElementTransform(`<Example/>`, {
        bindingMetadata: {
          Example: BindingTypes.SETUP_MAYBE_REF,
        },
      })
      expect(code).toMatchSnapshot()
      expect(helpers).not.toContain('resolveComponent')
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'Example',
        asset: false,
      })
    })

    test('resolve component from setup bindings (inline)', () => {
      const { code, helpers } = compileWithElementTransform(`<Example/>`, {
        inline: true,
        bindingMetadata: {
          Example: BindingTypes.SETUP_MAYBE_REF,
        },
      })
      expect(code).toMatchSnapshot()
      expect(code).contains(`unref(Example)`)
      expect(helpers).not.toContain('resolveComponent')
      expect(helpers).toContain('unref')
    })

    test('resolve component from setup bindings (inline const)', () => {
      const { code, helpers } = compileWithElementTransform(`<Example/>`, {
        inline: true,
        bindingMetadata: {
          Example: BindingTypes.SETUP_CONST,
        },
      })
      expect(code).toMatchSnapshot()
      expect(helpers).not.toContain('resolveComponent')
    })

    test('resolve namespaced component from setup bindings', () => {
      const { code, helpers } = compileWithElementTransform(`<Foo.Example/>`, {
        bindingMetadata: {
          Foo: BindingTypes.SETUP_MAYBE_REF,
        },
      })
      expect(code).toMatchSnapshot()
      expect(code).contains(`$setup.Foo.Example`)
      expect(helpers).not.toContain('resolveComponent')
    })

    test('resolve namespaced component from setup bindings (inline const)', () => {
      const { code, helpers } = compileWithElementTransform(`<Foo.Example/>`, {
        inline: true,
        bindingMetadata: {
          Foo: BindingTypes.SETUP_CONST,
        },
      })
      expect(code).toMatchSnapshot()
      expect(code).contains(`Foo.Example`)
      expect(helpers).not.toContain('resolveComponent')
    })

    test('resolve namespaced component from props bindings (inline)', () => {
      const { code, helpers } = compileWithElementTransform(`<Foo.Example/>`, {
        inline: true,
        bindingMetadata: {
          Foo: BindingTypes.PROPS,
        },
      })
      expect(code).toMatchSnapshot()
      expect(code).contains(`__props.Foo.Example`)
      expect(helpers).not.toContain('resolveComponent')
    })

    test('resolve namespaced component from props bindings (non-inline)', () => {
      const { code, helpers } = compileWithElementTransform(`<Foo.Example/>`, {
        inline: false,
        bindingMetadata: {
          Foo: BindingTypes.PROPS,
        },
      })
      expect(code).toMatchSnapshot()
      expect(code).contains('$props.Foo.Example')
      expect(helpers).not.toContain('resolveComponent')
    })

    test('resolve namespaced component from setup ref bindings (inline)', () => {
      const { code, helpers } = compileWithElementTransform(`<Foo.Example/>`, {
        inline: true,
        bindingMetadata: {
          Foo: BindingTypes.SETUP_REF,
        },
      })
      expect(code).contains('_createComponent(Foo.value.Example')
      expect(helpers).not.toContain('resolveComponent')
    })

    test('resolve namespaced component from setup maybe-ref bindings (inline)', () => {
      const { code, helpers } = compileWithElementTransform(`<Foo.Example/>`, {
        inline: true,
        bindingMetadata: {
          Foo: BindingTypes.SETUP_MAYBE_REF,
        },
      })
      expect(code).contains('_createComponent(_unref(Foo).Example')
      expect(helpers).not.toContain('resolveComponent')
    })

    test('do not resolve component from non-script-setup bindings', () => {
      const bindingMetadata: BindingMetadata = {
        Example: BindingTypes.SETUP_MAYBE_REF,
      }
      Object.defineProperty(bindingMetadata, '__isScriptSetup', {
        value: false,
      })
      const { code, ir, helpers } = compileWithElementTransform(`<Example/>`, {
        bindingMetadata,
      })
      expect(code).toMatchSnapshot()
      expect(code).toContain(
        '_createAssetComponent("Example", null, null, 1 /* SINGLE_ROOT */)',
      )
      expect(helpers).toContain('createAssetComponent')
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        id: 0,
        tag: 'Example',
        asset: true,
      })
    })

    test('generate single root component', () => {
      const { code } = compileWithElementTransform(`<Comp/>`, {
        bindingMetadata: { Comp: BindingTypes.SETUP_CONST },
      })
      expect(code).toMatchSnapshot()
      expect(code).contains(
        '_createComponent($setup.Comp, null, null, 1 /* SINGLE_ROOT */)',
      )
    })

    test('generate multi root component', () => {
      const { code } = compileWithElementTransform(`<Comp/>123`, {
        bindingMetadata: { Comp: BindingTypes.SETUP_CONST },
      })
      expect(code).toMatchSnapshot()
      expect(code).contains('_createComponent($setup.Comp)')
    })

    test('v-for on component should not mark as single root', () => {
      const { code } = compileWithElementTransform(
        `<Comp v-for="item in items" :key="item"/>`,
        {
          bindingMetadata: { Comp: BindingTypes.SETUP_CONST },
        },
      )
      expect(code).toMatchSnapshot()
      expect(code).contains('_createComponent($setup.Comp)')
    })

    // a comment is a node the template renders: the component next to it is
    // the root for fallthrough attrs, not the template's only node
    test.each([
      [
        `<!-- c --><Comp/>`,
        `($setup.Comp, null, null, 3 /* SINGLE_ROOT, WITH_COMMENTS */)`,
      ],
      [
        `<Comp/><!-- c -->`,
        `($setup.Comp, null, null, 3 /* SINGLE_ROOT, WITH_COMMENTS */)`,
      ],
      [
        `<!-- c --><component :is="foo"/>`,
        `null, null, 3 /* SINGLE_ROOT, WITH_COMMENTS */)`,
      ],
      [
        `<Comp v-if="ok"/><Comp v-else/><!-- c -->`,
        `($setup.Comp, null, null, 3 /* SINGLE_ROOT, WITH_COMMENTS */)`,
      ],
      // between the branches of a chain it goes into the branch after it
      [
        `<Comp v-if="ok"/><!-- c --><Comp v-else/>`,
        `($setup.Comp, null, null, 1 /* SINGLE_ROOT */)`,
      ],
    ])('single root component next to a comment: %s', (template, call) => {
      const { code } = compileWithElementTransform(template, {
        comments: true,
        bindingMetadata: { Comp: BindingTypes.SETUP_CONST },
      })
      expect(code).contains(call)
    })

    test('static props', () => {
      const { code, ir } = compileWithElementTransform(
        `<Foo id="foo" class="bar" />`,
      )

      expect(code).toMatchSnapshot()
      expect(code).contains(`{
    id: "foo",
    class: "bar"
  }`)

      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'Foo',
        asset: true,
        root: true,
        props: [
          [
            {
              key: {
                type: NodeTypes.SIMPLE_EXPRESSION,
                content: 'id',
                isStatic: true,
              },
              values: [
                {
                  type: NodeTypes.SIMPLE_EXPRESSION,
                  content: 'foo',
                  isStatic: true,
                },
              ],
            },
            {
              key: {
                type: NodeTypes.SIMPLE_EXPRESSION,
                content: 'class',
                isStatic: true,
              },
              values: [
                {
                  type: NodeTypes.SIMPLE_EXPRESSION,
                  content: 'bar',
                  isStatic: true,
                },
              ],
            },
          ],
        ],
      })
    })

    test('static literal bind props', () => {
      const { code } = compileWithElementTransform(`<Foo :literal="'bar'" />`)
      expect(code).toMatchSnapshot()
      expect(code).contains(`literal: "bar"`)
    })

    test('constant bind props are direct raw prop values', () => {
      const { code } = compileWithElementTransform(
        `<Foo
          :size="16"
          :disabled="false"
          :tabindex="0"
          :nullable="null"
          :missing="undefined"
          :big="1n"
          :label="\`Save \${1}\`"
          :items="[1, 'two', false, null, undefined]"
          :options="{ placement: 'bottom', offset: 8, nested: { enabled: true } }"
        />`,
      )

      expect(code).toMatchSnapshot()
      expect(code).contains(`size: 16`)
      expect(code).contains(`disabled: false`)
      expect(code).contains(`tabindex: 0`)
      expect(code).contains(`nullable: null`)
      expect(code).contains(`missing: undefined`)
      expect(code).contains(`big: 1n`)
      expect(code).contains(`label: "Save 1"`)
      expect(code).contains(`items: [1, 'two', false, null, undefined]`)
      expect(code).contains(
        `options: { placement: 'bottom', offset: 8, nested: { enabled: true } }`,
      )
    })

    test('dynamic non-literal prop values stay as getter sources', () => {
      const { code } = compileWithElementTransform(
        `<Foo :foo="bar" :obj="{ a: bar }" :handler="onClick" :formatter="v => v.toFixed(2)" :fn="() => bar" @click="foo" />`,
      )
      expect(code).toMatchSnapshot()
      expect(code).contains(`() => ({`)
      expect(code).contains(`foo: _ctx.bar`)
      expect(code).contains(`obj: { a: _ctx.bar }`)
      expect(code).contains(`handler: _ctx.onClick`)
      expect(code).contains(`formatter: v => v.toFixed(2)`)
      expect(code).contains(`fn: () => _ctx.bar`)
      expect(code).contains(`onClick: _ctx.foo`)
    })

    test('unsupported constant prop shapes stay as getter sources', () => {
      const { code } = compileWithElementTransform(
        `<Foo :computed="{ [foo]: 1 }" :spread="{ ...{ foo: 1 } }" :list="[1, ...[2]]" />`,
      )

      expect(code).toMatchSnapshot()
      expect(code).contains(`() => ({`)
      expect(code).contains(`computed: { [_ctx.foo]: 1 }`)
      expect(code).contains(`spread: { ...{ foo: 1 } }`)
      expect(code).contains(`list: [1, ...[2]]`)
    })

    test('template literal prop values with object and array interpolations stay as getter sources', () => {
      const { code } = compileWithElementTransform(
        `<Foo :objLabel="\`\${{ __proto__: null }}\`" :arrLabel="\`\${[1]}\`" />`,
      )

      expect(code).toMatchSnapshot()
      expect(code).contains(`() => ({`)
      expect(code).contains(`objLabel: \`\${`)
      expect(code).contains(`arrLabel: \`\${`)
    })

    test('object literal v-bind props are expanded', () => {
      const { code } = compileWithElementTransform(
        `<Foo v-bind="{ foo: bar, baz: 1, id: 'x', formatter: v => v + 1 }" />`,
      )

      expect(code).toMatchSnapshot()
      expect(code).contains(`foo: _ctx.bar`)
      expect(code).contains(`baz: 1`)
      expect(code).contains(`id: "x"`)
      expect(code).contains(`formatter: v => v + 1`)
      expect(code).not.contains(`_mergeProps`)
    })

    test('object literal v-bind preserves dynamic source merge order', () => {
      const { code } = compileWithElementTransform(
        `<Foo :[name]="value" v-bind="{ foo: bar }" />`,
      )
      const { code: beforeCode } = compileWithElementTransform(
        `<Foo v-bind="{ foo: bar }" :[name]="value" />`,
      )

      expect(code).toMatchSnapshot()
      expect(code).contains(
        `() => _mergeProps({ [_ctx.name || ""]: _ctx.value }, { foo: _ctx.bar })`,
      )
      expect(beforeCode).toMatchSnapshot()
      expect(beforeCode).contains(
        `() => _mergeProps({ foo: _ctx.bar }, { [_ctx.name || ""]: _ctx.value })`,
      )
    })

    test('object literal v-bind joins existing static component props', () => {
      const { code } = compileWithElementTransform(
        `<Foo id="x" v-bind="{ foo: bar }" />`,
      )

      expect(code).toMatchSnapshot()
      expect(code).contains(`id: "x"`)
      expect(code).contains(`foo: _ctx.bar`)
      expect(code).not.contains(`_mergeProps`)
    })

    test('unsupported object literal v-bind shapes stay as dynamic sources', () => {
      const { code } = compileWithElementTransform(
        `<Foo v-bind="{ [foo]: 1, ...obj }" />`,
      )
      const { code: protoCode } = compileWithElementTransform(
        `<Foo v-bind="{ __proto__: foo }" />`,
      )
      const { code: reservedCode } = compileWithElementTransform(
        `<Foo v-bind="{ key: foo }" />`,
      )
      const { code: duplicateCode } = compileWithElementTransform(
        `<Foo v-bind="{ foo: a, foo: b }" />`,
      )
      const { code: methodCode } = compileWithElementTransform(
        `<Foo v-bind="{ foo() {} }" />`,
      )
      const { code: conflictCode } = compileWithElementTransform(
        `<Foo foo="x" v-bind="{ foo: bar }" />`,
      )
      const { code: staticBindConflictCode } = compileWithElementTransform(
        `<Foo :foo="a" v-bind="{ foo: b }" />`,
      )
      const { code: camelizedConflictCode } = compileWithElementTransform(
        `<Foo foo-bar="x" v-bind="{ fooBar: bar }" />`,
      )
      const { code: vnodeHookConflictCode } = compileWithElementTransform(
        `<Foo @vue:mounted="a" v-bind="{ onVnodeMounted: b }" />`,
      )
      const { code: clickRightConflictCode } = compileWithElementTransform(
        `<Foo @click.right="a" v-bind="{ onContextmenu: b }" />`,
      )

      expect(code).toMatchSnapshot()
      expect(code).contains(`() => _mergeProps({ [_ctx.foo]: 1, ..._ctx.obj })`)
      expect(protoCode).toMatchSnapshot()
      expect(protoCode).contains(`() => _mergeProps({ __proto__: _ctx.foo })`)
      expect(reservedCode).toMatchSnapshot()
      expect(reservedCode).contains(`() => _mergeProps({ key: _ctx.foo })`)
      expect(duplicateCode).toMatchSnapshot()
      expect(duplicateCode).contains(
        `() => _mergeProps({ foo: _ctx.a, foo: _ctx.b })`,
      )
      expect(methodCode).toMatchSnapshot()
      expect(methodCode).contains(`() => _mergeProps({ foo() {} })`)
      expect(conflictCode).toMatchSnapshot()
      expect(conflictCode).contains(
        `() => _mergeProps({ foo: "x" }, { foo: _ctx.bar })`,
      )
      expect(staticBindConflictCode).toMatchSnapshot()
      expect(staticBindConflictCode).contains(
        `() => _mergeProps({ foo: _ctx.a }, { foo: _ctx.b })`,
      )
      expect(camelizedConflictCode).toMatchSnapshot()
      expect(camelizedConflictCode).contains(
        `() => _mergeProps({ "foo-bar": "x" }, { fooBar: _ctx.bar })`,
      )
      expect(vnodeHookConflictCode).toMatchSnapshot()
      expect(vnodeHookConflictCode).contains(
        `() => _mergeProps({ onVnodeMounted: _ctx.a }, { onVnodeMounted: _ctx.b })`,
      )
      expect(clickRightConflictCode).toMatchSnapshot()
      expect(clickRightConflictCode).contains(
        `() => _mergeProps({ onContextmenu: _withModifiers(_ctx.a, ["right"]) }, { onContextmenu: _ctx.b })`,
      )
    })

    test('v-bind="obj"', () => {
      const { code, ir } = compileWithElementTransform(`<Foo v-bind="obj" />`)
      expect(code).toMatchSnapshot()
      expect(code).contains(`() => _mergeProps(_ctx.obj)`)
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'Foo',
        props: [
          {
            kind: IRDynamicPropsKind.EXPRESSION,
            value: { content: 'obj', isStatic: false },
          },
        ],
      })
    })

    test('v-bind="obj" after static prop', () => {
      const { code, ir } = compileWithElementTransform(
        `<Foo id="foo" v-bind="obj" />`,
      )
      expect(code).toMatchSnapshot()
      expect(code).contains(`() => _mergeProps({ id: "foo" }, _ctx.obj)`)
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'Foo',
        props: [
          [{ key: { content: 'id' }, values: [{ content: 'foo' }] }],
          {
            kind: IRDynamicPropsKind.EXPRESSION,
            value: { content: 'obj' },
          },
        ],
      })
    })

    test('v-bind="obj" before static prop', () => {
      const { code, ir } = compileWithElementTransform(
        `<Foo v-bind="obj" id="foo" />`,
      )
      expect(code).toMatchSnapshot()
      expect(code).contains(`() => _mergeProps(_ctx.obj, { id: "foo" })`)
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'Foo',
        props: [
          {
            kind: IRDynamicPropsKind.EXPRESSION,
            value: { content: 'obj' },
          },
          [{ key: { content: 'id' }, values: [{ content: 'foo' }] }],
        ],
      })
    })

    test('v-bind="obj" between static props', () => {
      const { code, ir } = compileWithElementTransform(
        `<Foo id="foo" v-bind="obj" class="bar" />`,
      )
      expect(code).toMatchSnapshot()
      expect(code).contains(
        `() => _mergeProps({ id: "foo" }, _ctx.obj, { class: "bar" })`,
      )
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'Foo',
        props: [
          [{ key: { content: 'id' }, values: [{ content: 'foo' }] }],
          {
            kind: IRDynamicPropsKind.EXPRESSION,
            value: { content: 'obj' },
          },
          [{ key: { content: 'class' }, values: [{ content: 'bar' }] }],
        ],
      })
    })

    test('props merging: event handlers', () => {
      const { code } = compileWithElementTransform(
        `<Foo @click.foo="a" @click.bar="b" />`,
      )
      expect(code).toMatchSnapshot()
      expect(code).contains(`() => ({ onClick: [
    _ctx.a,
    _ctx.b
  ] })`)
    })

    test('props merging: event handlers with modifiers', () => {
      const { code } = compileWithElementTransform(
        `<Foo @keydown.enter.prevent="a" @keydown.esc.prevent="b" />`,
      )
      expect(code).contains(`() => ({ onKeydown: [
    _withKeys(_withModifiers(_ctx.a, ["prevent"]), ["enter"]),
    _withKeys(_withModifiers(_ctx.b, ["prevent"]), ["esc"])
  ] })`)
    })

    test('props merging: inline event handlers', () => {
      const { code } = compileWithElementTransform(
        `<Foo @click.foo="e => a(e)" @click.bar="e => b(e)" />`,
      )
      expect(code).toMatchSnapshot()
      expect(code).contains('const _on_click = e => _ctx.a(e)')
      expect(code).contains('const _on_click1 = e => _ctx.b(e)')
      expect(code).contains(`{ onClick: [
    _on_click,
    _on_click1
  ] }`)
    })

    test('props merging: style', () => {
      const { code } = compileWithElementTransform(
        `<Foo style="color: green" :style="{ color: 'red' }" />`,
      )
      expect(code).toMatchSnapshot()
    })

    test('props merging: class', () => {
      const { code } = compileWithElementTransform(
        `<Foo class="foo" :class="{ bar: isBar }" />`,
      )
      expect(code).toMatchSnapshot()
    })

    test('v-on="obj"', () => {
      const { code, ir } = compileWithElementTransform(`<Foo v-on="obj" />`)
      expect(code).toMatchSnapshot()
      expect(code).contains(`() => _mergeProps(_toHandlers(_ctx.obj))`)
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'Foo',
        props: [
          {
            kind: IRDynamicPropsKind.EXPRESSION,
            value: { content: 'obj' },
            handler: true,
          },
        ],
      })
    })

    test('object literal v-on handlers are expanded', () => {
      const { code } = compileWithElementTransform(
        `<Foo v-on="{ click: onClick, input: onInput, 'foo-bar': onFooBar }" />`,
      )

      expect(code).toMatchSnapshot()
      expect(code).contains(`onClick: (_ctx.onClick)`)
      expect(code).contains(`onInput: (_ctx.onInput)`)
      expect(code).contains(`"onFoo-bar": (_ctx.onFooBar)`)
      expect(code).not.contains(`_toHandlers`)
      expect(code).not.contains(`_mergeProps`)
    })

    test('object literal v-on joins existing static component props', () => {
      const { code } = compileWithElementTransform(
        `<Foo id="x" v-on="{ click: onClick }" />`,
      )

      expect(code).toMatchSnapshot()
      expect(code).contains(`id: "x"`)
      expect(code).contains(`onClick: (_ctx.onClick)`)
      expect(code).not.contains(`_toHandlers`)
      expect(code).not.contains(`_mergeProps`)
    })

    test('object literal v-on conflicts with existing component handlers stay dynamic', () => {
      const { code } = compileWithElementTransform(
        `<Foo v-on="{ click: a }" @click="b" />`,
      )
      const { code: bindCode } = compileWithElementTransform(
        `<Foo v-on="{ click: a }" v-bind="{ onClick: b }" />`,
      )

      expect(code).toMatchSnapshot()
      expect(code).contains(`_toHandlers`)
      expect(code).contains(
        `() => _mergeProps(_toHandlers({ click: _ctx.a }), { onClick: _ctx.b })`,
      )
      expect(bindCode).toMatchSnapshot()
      expect(bindCode).contains(`_toHandlers`)
      expect(bindCode).contains(
        `() => _mergeProps(_toHandlers({ click: _ctx.a }), { onClick: (_ctx.b) })`,
      )
    })

    test('unsupported object literal v-on shapes stay as dynamic sources', () => {
      const { code } = compileWithElementTransform(
        `<Foo v-on="{ [event]: onClick, ...listeners }" />`,
      )
      const { code: protoCode } = compileWithElementTransform(
        `<Foo v-on="{ __proto__: onClick }" />`,
      )
      const { code: duplicateCode } = compileWithElementTransform(
        `<Foo v-on="{ click: onClick, Click: onClick2 }" />`,
      )

      expect(code).toMatchSnapshot()
      expect(code).contains(`_toHandlers`)
      expect(code).contains(
        `() => _mergeProps(_toHandlers({ [_ctx.event]: _ctx.onClick, ..._ctx.listeners }))`,
      )
      expect(protoCode).toMatchSnapshot()
      expect(protoCode).contains(`_toHandlers`)
      expect(protoCode).contains(
        `() => _mergeProps(_toHandlers({ __proto__: _ctx.onClick }))`,
      )
      expect(duplicateCode).toMatchSnapshot()
      expect(duplicateCode).contains(`_toHandlers`)
      expect(duplicateCode).contains(
        `() => _mergeProps(_toHandlers({ click: _ctx.onClick, Click: _ctx.onClick2 }))`,
      )
    })

    test('v-on="obj" before static event keeps handler getters', () => {
      const { code } = compileWithElementTransform(
        `<Foo v-on="obj" @foo="bar" />`,
      )
      expect(code).toMatchSnapshot()
      expect(code).contains(
        `() => _mergeProps(_toHandlers(_ctx.obj), { onFoo: _ctx.bar })`,
      )
    })

    test('v-on expression is inline statement', () => {
      const { code, ir } = compileWithElementTransform(
        `<Foo v-on:bar="() => handler" />`,
      )
      expect(code).toMatchSnapshot()
      expect(code).contains(`{ onBar: _on_bar }`)
      expect(code).contains(`const _on_bar = () => _ctx.handler`)
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'Foo',
        props: [
          [
            {
              key: { content: 'bar' },
              handler: true,
              values: [{ content: '() => handler' }],
            },
          ],
        ],
      })
    })

    test('component vue vnode hooks', () => {
      const { code, ir } = compileWithElementTransform(
        `<Foo @vue:mounted="handleMounted" />`,
        {
          bindingMetadata: {
            handleMounted: BindingTypes.SETUP_CONST,
          },
        },
      )
      expect(code).toMatchSnapshot()
      expect(code).contains(`onVnodeMounted`)
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'Foo',
        props: [
          [
            {
              key: { content: 'vnode-mounted' },
              handler: true,
              values: [{ content: 'handleMounted' }],
            },
          ],
        ],
      })
    })

    test('v-on expression is a function call', () => {
      const { code, ir } = compileWithElementTransform(
        `<Foo v-on:bar="handleBar($event)" />`,
      )
      expect(code).toMatchSnapshot()
      expect(code).contains(`{ onBar: _on_bar }`)
      expect(code).contains(
        `const _on_bar = $event => (_ctx.handleBar($event))`,
      )
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'Foo',
        props: [
          [
            {
              key: { content: 'bar' },
              handler: true,
              values: [{ content: 'handleBar($event)' }],
            },
          ],
        ],
      })
    })

    test('cache v-on expression with unique handler name', () => {
      const { code, ir } = compileWithElementTransform(
        `<Foo v-on:bar="handleBar($event)" /><Bar v-on:bar="() => handler" />`,
      )
      expect(code).toMatchSnapshot()
      expect(code).contains(`{ onBar: _on_bar }`)
      expect(code).contains(
        `const _on_bar = $event => (_ctx.handleBar($event))`,
      )
      expect(code).contains(`{ onBar: _on_bar1 }`)
      expect(code).contains(`const _on_bar1 = () => _ctx.handler`)
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'Foo',
        props: [
          [
            {
              key: { content: 'bar' },
              handler: true,
              values: [{ content: 'handleBar($event)' }],
            },
          ],
        ],
      })

      expect(ir.block.dynamic.children[1].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'Bar',
        props: [
          [
            {
              key: { content: 'bar' },
              handler: true,
              values: [{ content: '() => handler' }],
            },
          ],
        ],
      })
    })

    test('static style is passed as an object', () => {
      const { code } = compileWithElementTransform(
        `<Foo style="width: 200px; color: red" />`,
      )
      expect(code).toMatchSnapshot()
      expect(code).contains(`style: {"width":"200px","color":"red"}`)
    })
  })

  describe('dynamic component', () => {
    test('static binding', () => {
      const { code, ir, helpers } = compileWithElementTransform(
        `<component is="foo" />`,
      )
      expect(code).toMatchSnapshot()
      expect(helpers).toContain('resolveOwnerComponent')
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'component',
        asset: true,
        root: true,
        props: [[]],
        dynamic: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'foo',
          isStatic: true,
        },
      })
    })

    test('capitalized version w/ static binding', () => {
      const { code, ir, helpers } = compileWithElementTransform(
        `<Component is="foo" />`,
      )
      expect(code).toMatchSnapshot()
      expect(helpers).toContain('resolveOwnerComponent')
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'Component',
        asset: true,
        root: true,
        props: [[]],
        dynamic: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'foo',
          isStatic: true,
        },
      })
    })

    test('dynamic binding', () => {
      const { code, ir, helpers } = compileWithElementTransform(
        `<component :is="foo" />`,
      )
      expect(code).toMatchSnapshot()
      expect(helpers).toContain('createDynamicComponent')
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'component',
        asset: true,
        root: true,
        props: [[]],
        dynamic: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'foo',
          isStatic: false,
        },
      })
    })

    test('dynamic binding shorthand', () => {
      const { code, ir, helpers } =
        compileWithElementTransform(`<component :is />`)
      expect(code).toMatchSnapshot()
      expect(helpers).toContain('createDynamicComponent')
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'component',
        asset: true,
        root: true,
        props: [[]],
        dynamic: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'is',
          isStatic: false,
        },
      })
    })

    test('element fallback namespace', () => {
      const { code, ir } = compileWithElementTransform(
        `<svg><component :is="foo" /><component is="circle" /></svg>` +
          `<math><component :is="foo" /></math>`,
      )
      expect(code).toMatchSnapshot()
      expect(code).contains('64 /* NS_SVG */')
      expect(code).contains('128 /* NS_MATHML */')
      expect(code).contains(
        '_createComponentWithFallback(_resolveOwnerComponent("circle"), null, null, null, null, 1)',
      )
      const ops: any[] = []
      const collect = (dynamic: any) => {
        if (dynamic.operation) ops.push(dynamic.operation)
        dynamic.children.forEach(collect)
      }
      collect(ir.block.dynamic)
      expect(ops.map(op => op.ns)).toEqual([1, 1, 2])
    })

    // #3934
    test('normal component with is prop', () => {
      const { code, ir, helpers } = compileWithElementTransform(
        `<custom-input is="foo" />`,
        {
          isNativeTag: () => false,
        },
      )
      expect(code).toMatchSnapshot()
      expect(helpers).toContain('createAssetComponent')
      expect(helpers).not.toContain('resolveOwnerComponent')
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'custom-input',
        asset: true,
        root: true,
        props: [[{ key: { content: 'is' }, values: [{ content: 'foo' }] }]],
      })
    })

    test('native element with is="vue:" prefix', () => {
      const { code, ir, helpers } = compileWithElementTransform(
        `<button is="vue:foo" />`,
      )
      expect(code).toMatchSnapshot()
      expect(helpers).toContain('createAssetComponent')
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'foo',
        asset: true,
        root: true,
        props: [[]],
      })
    })

    test('normal component with dynamic :is prop', () => {
      const { code, ir, helpers } = compileWithElementTransform(
        `<custom-input :is="'foo'" />`,
        {
          isNativeTag: () => false,
        },
      )
      expect(code).toMatchSnapshot()
      expect(helpers).toContain('createAssetComponent')
      expect(helpers).not.toContain('resolveOwnerComponent')
      expect(code).toContain(
        '_createAssetComponent("custom-input", { is: "foo" }, null, 1 /* SINGLE_ROOT */)',
      )
      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        type: IRNodeTypes.CREATE_COMPONENT_NODE,
        tag: 'custom-input',
        asset: true,
        root: true,
        props: [[{ key: { content: 'is' } }]],
      })
    })

    test('component keeps both :is and is props', () => {
      const { code } = compileWithElementTransform(
        `<Comp :is="'Parent'" /><Comp is="Parent" />`,
        {
          bindingMetadata: {
            Comp: BindingTypes.SETUP_CONST,
          },
        },
      )
      expect(code).toMatchSnapshot()
      expect(
        code.match(/_createComponent\(\$setup\.Comp, \{ is: "Parent" \}\)/g)
          ?.length,
      ).toBe(2)
    })
  })

  test('checkbox with static indeterminate', () => {
    const { code } = compileWithElementTransform(
      `<input type="checkbox" indeterminate/>`,
    )

    expect(code).toContain('_setProp(n0, "indeterminate", "")')
    expect(code).toMatchSnapshot()
  })

  test('props + child', () => {
    const { code, ir } = compileWithElementTransform(
      `<div id="foo"><span/></div>`,
    )

    const template = '<div id=foo><span>'
    expect(code).toMatchSnapshot()
    expect(code).contains(JSON.stringify(template))
    expect([...ir.template.keys()]).toMatchObject([template])
    expect(ir.block.effect).lengthOf(0)
  })

  test('props + children', () => {
    const { code, ir } = compileWithElementTransform(
      `<div id="foo"><span><b/></span><main><b/><div><div><span/><span/></div></div></main></div>`,
    )

    const template =
      '<div id=foo><span><b></b></span><main><b></b><div><div><span></span><span>'
    expect(code).toMatchSnapshot()
    expect(code).contains(JSON.stringify(template))
    expect([...ir.template.keys()]).toMatchObject([template])
    expect(ir.block.effect).lengthOf(0)
  })

  test('span in nested divs', () => {
    const { code, ir } = compileWithElementTransform(
      `<div><div><span/></div><div/></div>`,
    )

    const template = '<div><div><span></div><div>'
    expect(code).toMatchSnapshot()
    expect(code).contains(JSON.stringify(template))
    expect([...ir.template.keys()]).toMatchObject([template])
    expect(ir.block.effect).lengthOf(0)
  })

  test('b in nested divs', () => {
    const { code, ir } = compileWithElementTransform(
      `<div><div><b/></div><div/></div>`,
    )

    const template = '<div><div><b></b></div><div>'
    expect(code).toMatchSnapshot()
    expect(code).contains(JSON.stringify(template))
    expect([...ir.template.keys()]).toMatchObject([template])
    expect(ir.block.effect).lengthOf(0)
  })

  test('pure nested divs', () => {
    const { code, ir } = compileWithElementTransform(
      `<div><div><div/></div><div/></div>`,
    )

    const template = '<div><div><div></div></div><div>'
    expect(code).toMatchSnapshot()
    expect(code).contains(JSON.stringify(template))
    expect([...ir.template.keys()]).toMatchObject([template])
    expect(ir.block.effect).lengthOf(0)
  })

  test('multiple roots', () => {
    const { code, ir } = compileWithElementTransform(
      `<div><span/></div><div><span /></div>`,
    )

    const template = '<div><span>'
    expect(code).toMatchSnapshot()
    expect(code).contains(JSON.stringify(template))
    expect([...ir.template.keys()]).toMatchObject([template])
    expect(ir.block.effect).lengthOf(0)
  })

  test('v-bind="obj"', () => {
    const { code, ir } = compileWithElementTransform(`<div v-bind="obj" />`)
    expect(code).toMatchSnapshot()
    expect(ir.block.effect).toMatchObject([
      {
        expressions: [
          {
            type: NodeTypes.SIMPLE_EXPRESSION,
            content: 'obj',
            isStatic: false,
          },
        ],
        operations: [
          {
            type: IRNodeTypes.SET_DYNAMIC_PROPS,
            element: 0,
            props: [
              {
                kind: IRDynamicPropsKind.EXPRESSION,
                value: {
                  type: NodeTypes.SIMPLE_EXPRESSION,
                  content: 'obj',
                  isStatic: false,
                },
              },
            ],
          },
        ],
      },
    ])
    expect(code).contains('_setDynamicProps(n0, [_ctx.obj])')
  })

  test('object literal v-bind prop is lowered to setProp', () => {
    const { code, ir } = compileWithElementTransform(
      `<div v-bind="{ id: foo }" />`,
    )

    expect(code).toMatchSnapshot()
    expect(code).contains(`_setProp(n0, "id", _ctx.foo)`)
    expect(code).not.contains(`_setDynamicProps`)
    expect(ir.block.effect).toMatchObject([
      {
        expressions: [{ content: 'foo' }],
        operations: [
          {
            type: IRNodeTypes.SET_PROP,
            element: 0,
            prop: {
              key: { content: 'id' },
              values: [{ content: 'foo' }],
            },
          },
        ],
      },
    ])
  })

  test('object literal v-bind before dynamic key tracks the original source', () => {
    const { code, ir } = compileWithElementTransform(
      `<div v-bind="{ id: foo }" :[name]="bar" />`,
    )

    expect(code).toMatchSnapshot()
    expect(code).contains(
      `_setDynamicProps(n0, [{ id: _ctx.foo }, { [_ctx.name || ""]: _ctx.bar }])`,
    )
    expect(ir.block.effect).toMatchObject([
      {
        expressions: [
          { content: '{ id: foo }' },
          { content: 'name' },
          { content: 'bar' },
        ],
      },
    ])
  })

  test('constant object literal v-bind props are lowered to template attrs', () => {
    const { code, ir } = compileWithElementTransform(
      `<div v-bind="{ id: 'foo', disabled: true }" />`,
    )

    expect(code).toMatchSnapshot()
    expect(code).contains(`_template("<div id=foo disabled>", 3)`)
    expect(code).not.contains(`_renderEffect`)
    expect(code).not.contains(`_setDynamicProps`)
    expect(ir.block.effect).lengthOf(0)
  })

  test('order-sensitive object literal v-bind props stay dynamic', () => {
    const { code } = compileWithElementTransform(
      `<div id="foo" v-bind="{ id: bar }" />`,
    )

    expect(code).toMatchSnapshot()
    expect(code).contains(
      `_setDynamicProps(n0, [{ id: "foo" }, { id: _ctx.bar }])`,
    )
  })

  test('unsafe native object literal v-bind props stay dynamic', () => {
    const { code: eventCode } = compileWithElementTransform(
      `<div v-bind="{ onClick: click }" />`,
    )
    const { code: prefixCode } = compileWithElementTransform(
      `<input v-bind="{ '.value': value }" />`,
    )
    const { code: unsafeNameCode } = compileWithElementTransform(
      `<div v-bind="{ 'foo bar': 'x' }" />`,
    )

    expect(eventCode).toMatchSnapshot()
    expect(eventCode).contains(
      `_setDynamicProps(n0, [{ onClick: _ctx.click }])`,
    )
    expect(prefixCode).toMatchSnapshot()
    expect(prefixCode).contains(
      `_setDynamicProps(n0, [{ '.value': _ctx.value }])`,
    )
    expect(unsafeNameCode).toMatchSnapshot()
    expect(unsafeNameCode).contains(
      `_setDynamicProps(n0, [{ 'foo bar': 'x' }])`,
    )
  })

  test('v-bind="obj" after static prop', () => {
    const { code, ir } = compileWithElementTransform(
      `<div id="foo" v-bind="obj" />`,
    )
    expect(code).toMatchSnapshot()
    expect(ir.block.effect).toMatchObject([
      {
        expressions: [
          {
            type: NodeTypes.SIMPLE_EXPRESSION,
            content: 'obj',
            isStatic: false,
          },
        ],
        operations: [
          {
            type: IRNodeTypes.SET_DYNAMIC_PROPS,
            element: 0,
            props: [
              [{ key: { content: 'id' }, values: [{ content: 'foo' }] }],
              {
                kind: IRDynamicPropsKind.EXPRESSION,
                value: {
                  type: NodeTypes.SIMPLE_EXPRESSION,
                  content: 'obj',
                  isStatic: false,
                },
              },
            ],
          },
        ],
      },
    ])
    expect(code).contains('_setDynamicProps(n0, [{ id: "foo" }, _ctx.obj])')
  })

  test('v-bind="obj" before static prop', () => {
    const { code, ir } = compileWithElementTransform(
      `<div v-bind="obj" id="foo" />`,
    )
    expect(code).toMatchSnapshot()
    expect(ir.block.effect).toMatchObject([
      {
        expressions: [{ content: 'obj' }],
        operations: [
          {
            type: IRNodeTypes.SET_DYNAMIC_PROPS,
            element: 0,
            props: [
              {
                kind: IRDynamicPropsKind.EXPRESSION,
                value: { content: 'obj' },
              },
              [{ key: { content: 'id' }, values: [{ content: 'foo' }] }],
            ],
          },
        ],
      },
    ])
    expect(code).contains('_setDynamicProps(n0, [_ctx.obj, { id: "foo" }])')
  })

  test('v-bind="obj" between static props', () => {
    const { code, ir } = compileWithElementTransform(
      `<div id="foo" v-bind="obj" class="bar" />`,
    )
    expect(code).toMatchSnapshot()
    expect(ir.block.effect).toMatchObject([
      {
        expressions: [{ content: 'obj' }],
        operations: [
          {
            type: IRNodeTypes.SET_DYNAMIC_PROPS,
            element: 0,
            props: [
              [{ key: { content: 'id' }, values: [{ content: 'foo' }] }],
              {
                kind: IRDynamicPropsKind.EXPRESSION,
                value: { content: 'obj' },
              },
              [{ key: { content: 'class' }, values: [{ content: 'bar' }] }],
            ],
          },
        ],
      },
    ])
    expect(code).contains(
      '_setDynamicProps(n0, [{ id: "foo" }, _ctx.obj, { class: "bar" }])',
    )
  })

  test('props merging: event handlers', () => {
    const { code, ir } = compileWithElementTransform(
      `<div @click.foo="a" @click.bar="b" />`,
    )
    expect(code).toMatchSnapshot()

    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        element: 0,
        key: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'click',
          isStatic: true,
        },
        value: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'a',
          isStatic: false,
        },
        keyOverride: undefined,
        delegate: false,
        effect: false,
      },
      {
        type: IRNodeTypes.SET_EVENT,
        element: 0,
        key: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'click',
          isStatic: true,
        },
        value: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'b',
          isStatic: false,
        },
        keyOverride: undefined,
        delegate: false,
        effect: false,
      },
    ])
  })

  test('props merging: style', () => {
    const { code, ir } = compileWithElementTransform(
      `<div style="color: green" :style="{ color: 'red' }" />`,
    )
    expect(code).toMatchSnapshot()

    expect(ir.block.operation).toMatchObject([])
  })

  test('props merging: class', () => {
    const { code, ir } = compileWithElementTransform(
      `<div class="foo" :class="{ bar: isBar }" />`,
    )

    expect(code).toMatchSnapshot()

    expect(ir.block.effect).toMatchObject([
      {
        expressions: [
          {
            type: NodeTypes.SIMPLE_EXPRESSION,
            content: `{ bar: isBar }`,
            isStatic: false,
          },
        ],
        operations: [
          {
            type: IRNodeTypes.SET_PROP,
            element: 0,
            prop: {
              key: {
                type: NodeTypes.SIMPLE_EXPRESSION,
                content: 'class',
                isStatic: true,
              },
              values: [
                {
                  type: NodeTypes.SIMPLE_EXPRESSION,
                  content: `foo`,
                  isStatic: true,
                },
                {
                  type: NodeTypes.SIMPLE_EXPRESSION,
                  content: `{ bar: isBar }`,
                  isStatic: false,
                },
              ],
            },
          },
        ],
      },
    ])
  })

  test('static listeners join the dynamic props of a native element', () => {
    const { code } = compileWithElementTransform(
      `<div @click="a" v-on="obj" v-bind="bind" @click.stop="b" @keyup.enter.once="c" @myEvent="d" />`,
    )
    expect(code).toMatchSnapshot()
    expect(code).contains(
      `_setDynamicProps(n0, [{ onClick: _on_click }, _toHandlers(_ctx.obj, true), _ctx.bind, { onClick: _on_click1, onKeyupOnce: _on_keyup, "on:myEvent": _on_myEvent }])`,
    )
    expect(code).not.contains(`_on(`)
    expect(code).not.contains(`_setDynamicEvents`)
  })

  test('a constant dynamic v-bind key keeps the static listener path', () => {
    const { code } = compileWithElementTransform(
      `<div :['id']="'btn'" @click="a" />`,
    )
    expect(code).toMatchSnapshot()
    expect(code).contains(`_on(n0, "click", `)
    expect(code).not.contains(`_setProp`)
  })

  test(':onXxx merges with the handlers of the same event', () => {
    const { code } = compileWithElementTransform(
      `<div v-bind="bind" @click="a" :onClick="b" /><div :onClick="c" v-on="obj" /><Comp @click="a" :onClick="b" />`,
    )
    expect(code).toMatchSnapshot()
    expect(code).contains(`{ onClick: [_on_click, _ctx.b] }`)
    expect(code).contains(
      `_setDynamicProps(n1, [{ onClick: _ctx.c }, _toHandlers(_ctx.obj, true)], k0)`,
    )
    expect(code).contains(`() => ({ onClick: [`)
  })

  test('an expanded v-bind object literal keeps the static listener paths', () => {
    const { code } = compileWithElementTransform(
      `<div v-bind="{ id: 'btn' }" @click="a" /><div v-bind="{ id: 'btn' }" v-on="obj" />`,
    )
    expect(code).toMatchSnapshot()
    expect(code).contains(`_template("<div id=btn>")`)
    expect(code).contains(`_on(n0, "click", `)
    expect(code).contains(`_setDynamicEvents(n1, _ctx.obj)`)
    expect(code).not.contains(`_setDynamicProps`)
  })

  test('a merged camelCase listener keeps its case and its option modifier', () => {
    const { code } = compileWithElementTransform(
      `<div v-bind="bind" @myEvent.capture.once="a" @['click']="b" />`,
    )
    expect(code).toMatchSnapshot()
    expect(code).contains(
      `{ "on:myEventCaptureOnce": _on_myEvent, onClick: _on_click }`,
    )
  })

  test('a listener bound twice in one merge arg keeps both handlers', () => {
    const { code } = compileWithElementTransform(
      `<div v-bind="bind" @click.stop="a" @click="b($event)" />`,
    )
    expect(code).toMatchSnapshot()
    expect(code).contains(`{ onClick: [_on_click, _on_click1] }`)
  })

  test('a delegated listener stays out of the merge', () => {
    const { code } = compileWithElementTransform(
      `<div @click.delegate="a" v-on="obj" />`,
    )
    expect(code).toMatchSnapshot()
    expect(code).contains(`n0.$evtclick = `)
    expect(code).contains(`_setDynamicEvents(n0, _ctx.obj)`)
    expect(code).not.contains(`_toHandlers`)
  })

  test('v-on="obj" merges into the dynamic props of a native element', () => {
    const { code, ir } = compileWithElementTransform(
      `<div id="a" v-on="obj" v-bind="bind" />`,
    )
    expect(code).toMatchSnapshot()
    expect(code).contains(
      `_setDynamicProps(n0, [{ id: "a" }, _toHandlers(_ctx.obj, true), _ctx.bind])`,
    )
    expect(code).not.contains(`_setDynamicEvents`)
    expect(ir.block.effect[0].operations[0]).toMatchObject({
      type: IRNodeTypes.SET_DYNAMIC_PROPS,
      props: [
        [{ key: { content: 'id' } }],
        {
          kind: IRDynamicPropsKind.EXPRESSION,
          value: { content: 'obj' },
          handler: true,
        },
        { kind: IRDynamicPropsKind.EXPRESSION, value: { content: 'bind' } },
      ],
    })
  })

  test('v-on="obj"', () => {
    const { code, ir } = compileWithElementTransform(`<div v-on="obj" />`)
    expect(code).toMatchSnapshot()
    expect(ir.block.effect).toMatchObject([
      {
        expressions: [
          {
            type: NodeTypes.SIMPLE_EXPRESSION,
            content: 'obj',
            isStatic: false,
          },
        ],
        operations: [
          {
            type: IRNodeTypes.SET_DYNAMIC_EVENTS,
            element: 0,
            event: {
              type: NodeTypes.SIMPLE_EXPRESSION,
              content: 'obj',
              isStatic: false,
            },
          },
        ],
      },
    ])
    expect(code).contains('_setDynamicEvents(n0, _ctx.obj)')
  })

  test('component with dynamic prop arguments', () => {
    const { code, ir } = compileWithElementTransform(
      `<Foo :[foo-bar]="bar" :[baz]="qux" />`,
    )
    expect(code).toMatchSnapshot()
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.CREATE_COMPONENT_NODE,
      tag: 'Foo',
      props: [
        {
          kind: IRDynamicPropsKind.ATTRIBUTE,
          key: { content: 'foo-bar' },
          values: [{ content: 'bar' }],
        },
        {
          kind: IRDynamicPropsKind.ATTRIBUTE,
          key: { content: 'baz' },
          values: [{ content: 'qux' }],
        },
      ],
    })
  })

  test('component event with keys modifier', () => {
    const { code, ir } = compileWithElementTransform(
      `<Foo @keyup.enter="bar" />`,
    )
    expect(code).toMatchSnapshot()
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.CREATE_COMPONENT_NODE,
      tag: 'Foo',
      props: [
        [
          {
            key: { content: 'keyup' },
            handler: true,
            handlerModifiers: {
              keys: ['enter'],
              nonKeys: [],
              options: [],
            },
          },
        ],
      ],
    })
  })

  test('component event with nonKeys modifier', () => {
    const { code, ir } = compileWithElementTransform(
      `<Foo @foo.stop.prevent="bar" />`,
    )
    expect(code).toMatchSnapshot()
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.CREATE_COMPONENT_NODE,
      tag: 'Foo',
      props: [
        [
          {
            key: { content: 'foo' },
            handler: true,
            handlerModifiers: {
              keys: [],
              nonKeys: ['stop', 'prevent'],
              options: [],
            },
          },
        ],
      ],
    })
  })

  test('component event with multiple modifiers and event options', () => {
    const { code, ir } = compileWithElementTransform(
      `<Foo @foo.enter.stop.prevent.capture.once="bar" />`,
    )
    expect(code).toMatchSnapshot()
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.CREATE_COMPONENT_NODE,
      tag: 'Foo',
      props: [
        [
          {
            key: { content: 'foo' },
            handler: true,
            handlerModifiers: {
              keys: [],
              nonKeys: ['stop', 'prevent'],
              options: ['capture', 'once'],
            },
          },
        ],
      ],
    })
  })

  test('component with dynamic event arguments', () => {
    const { code, ir } = compileWithElementTransform(
      `<Foo @[foo-bar]="bar" @[baz]="qux" />`,
    )
    expect(code).toMatchSnapshot()
    expect(code).contains('[_toHandlerKey(_ctx.foo-_ctx.bar)]: _ctx.bar')
    expect(code).contains('[_toHandlerKey(_ctx.baz)]: _ctx.qux')
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.CREATE_COMPONENT_NODE,
      tag: 'Foo',
      props: [
        {
          kind: IRDynamicPropsKind.ATTRIBUTE,
          key: { content: 'foo-bar' },
          values: [{ content: 'bar' }],
          handler: true,
        },
        {
          kind: IRDynamicPropsKind.ATTRIBUTE,
          key: { content: 'baz' },
          values: [{ content: 'qux' }],
          handler: true,
        },
      ],
    })
  })

  test('component with dynamic event arguments and inline statement', () => {
    const { code, ir } = compileWithElementTransform(
      `<Foo @[event]="bar($event)" />`,
    )
    expect(code).toMatchSnapshot()
    expect(code).contains(
      '[_toHandlerKey(_ctx.event)]: $event => (_ctx.bar($event))',
    )
    expect(ir.block.dynamic.children[0].operation).toMatchObject({
      type: IRNodeTypes.CREATE_COMPONENT_NODE,
      tag: 'Foo',
      props: [
        {
          kind: IRDynamicPropsKind.ATTRIBUTE,
          key: { content: 'event' },
          values: [{ content: 'bar($event)' }],
          handler: true,
        },
      ],
    })
  })

  test('component event with once modifier', () => {
    const { code } = compileWithElementTransform(`<Foo @foo.once="bar" />`)
    expect(code).toMatchSnapshot()
  })

  test('component dynamic event with once modifier', () => {
    const { code } = compileWithElementTransform(`<Foo @[foo].once="bar" />`)
    expect(code).toMatchSnapshot()
  })

  test('invalid html nesting', () => {
    const { code, ir } = compileWithElementTransform(
      `<p><div>123</div></p>
      <form><form/></form>`,
    )
    expect(code).toMatchSnapshot()
    expect([...ir.template.keys()]).toEqual(['<div>123', '<p>', '<form>'])
    expect(ir.block.dynamic).toMatchObject({
      children: [
        { id: 1, template: 1, children: [{ id: 0, template: 0 }] },
        { id: 3, template: 2, children: [{ id: 2, template: 2 }] },
      ],
    })

    // INSERT_NODE now lives on the moved child's own dynamic info so it is
    // emitted inline in source order, not as a block-level operation
    expect(ir.block.operation).toMatchObject([])
    expect(ir.block.dynamic.children[0].children[0].operation).toMatchObject({
      type: IRNodeTypes.INSERT_NODE,
      parent: 1,
      element: 0,
    })
    expect(ir.block.dynamic.children[1].children[0].operation).toMatchObject({
      type: IRNodeTypes.INSERT_NODE,
      parent: 3,
      element: 2,
    })
  })

  test('invalid table nesting with dynamic child', () => {
    const { code } = compileWithElementTransform(
      `<table>
        <tr>
          <td>{{ msg }}</td>
        </tr>
      </table>
      <div></div>`,
    )
    expect(code).toMatchSnapshot()
    expect(code).toContain('_insert(n1, n2)')
    expect(code).toContain('const n0 = _child(n1)')
  })

  test('empty template', () => {
    const { code } = compileWithElementTransform('')
    expect(code).toMatchSnapshot()
    expect(code).contain('return []')
  })

  test('custom element', () => {
    const { code } = compileWithElementTransform(
      '<my-custom-element></my-custom-element>',
      {
        isCustomElement: tag => tag === 'my-custom-element',
      },
    )
    expect(code).toMatchSnapshot()
    expect(code).toContain('createCustomElement')
  })

  test('custom element with dynamic child', () => {
    const { code } = compileWithElementTransform(
      '<my-custom-element><div>{{ msg }}</div></my-custom-element>',
      {
        isCustomElement: tag => tag === 'my-custom-element',
      },
    )
    expect(code).toMatchSnapshot()
    expect(code).toContain('createCustomElement')
    expect(code).toContain('_insert(')
  })

  test('plain template element', () => {
    const { code } = compileWithElementTransform(
      '<template><div>{{ msg }}</div></template>',
    )
    expect(code).toMatchSnapshot()
    expect(code).toContain('createPlainElement')
    expect(code).not.toContain('_template("<template>')
  })

  test('plain template element with static child', () => {
    const { code } = compileWithElementTransform(
      '<template><div>hi</div></template>',
    )
    expect(code).toMatchSnapshot()
    expect(code).toContain('createPlainElement')
    expect(code).not.toContain('_template("<template>')
  })

  test('plain template element with static text child', () => {
    const { code } = compileWithElementTransform('<template>hello</template>')
    expect(code).toMatchSnapshot()
    expect(code).toContain('createPlainElement')
    expect(code).not.toContain('_template("<template>')
  })

  test('plain template element with dynamic text child', () => {
    const { code } = compileWithElementTransform(
      '<template>{{ msg }}</template>',
    )
    expect(code).toMatchSnapshot()
    expect(code).toContain('createPlainElement')
    expect(code).toContain('_insert(')
    expect(code).not.toContain('_txt(n0)')
  })

  test('nested custom element with dynamic child', () => {
    const { code } = compileWithElementTransform(
      '<div><my-custom-element><span>{{ msg }}</span></my-custom-element></div>',
      {
        isCustomElement: tag => tag === 'my-custom-element',
      },
    )
    expect(code).toMatchSnapshot()
    expect(code).toContain('_setInsertionState(n')
    expect(code).toContain('createCustomElement("my-custom-element"')
    expect(code).not.toContain('_nthChild(')
  })

  test('nested plain template element with dynamic child', () => {
    const { code } = compileWithElementTransform(
      '<div><template><span>{{ msg }}</span></template></div>',
    )
    expect(code).toMatchSnapshot()
    expect(code).toContain('_setInsertionState(n')
    expect(code).toContain('createPlainElement("template"')
    expect(code).not.toContain('_nthChild(')
  })

  test('nested plain template element anchored before a template sibling', () => {
    const { code } = compileWithElementTransform(
      '<div><template><span>{{ msg }}</span></template><b/></div>',
    )
    expect(code).toMatchSnapshot()
    expect(code).toContain('_template("<div><!><b>')
    expect(code).toContain('createPlainElement("template"')
  })

  test('svg', () => {
    const t = `<svg><circle r="40"></circle></svg>`
    const { code, ir } = compileWithElementTransform(t)
    expect(code).toMatchSnapshot()
    const expectedTemplate = '<svg><circle r=40>'
    expect(code).contains(`_template("${expectedTemplate}", 3, 1)`)
    expect([...ir.template.keys()]).toMatchObject([expectedTemplate])
    expect(ir.template.entries[0].ns).toBe(1)
  })

  test('MathML', () => {
    const t = `<math><mrow><mi>x</mi></mrow></math>`
    const { code, ir } = compileWithElementTransform(t)
    expect(code).toMatchSnapshot()
    expect(code).contains('_template("<math><mrow><mi>x", 3, 2)')
    expect([...ir.template.keys()]).toMatchObject(['<math><mrow><mi>x'])
    expect(ir.template.entries[0].ns).toBe(2)
  })

  describe('static props quoting', () => {
    test('unquoted when value has no special chars', () => {
      const { code, ir } = compileWithElementTransform(
        `<div id="foo" class="bar" />`,
      )

      const template = '<div id=foo class=bar>'
      expect(code).toMatchSnapshot()
      expect(code).contains(JSON.stringify(template))
      expect([...ir.template.keys()]).toMatchObject([template])
    })

    test('quoted when value contains whitespace', () => {
      const { code, ir } = compileWithElementTransform(
        `<div title="has whitespace" />`,
      )

      const template = '<div title="has whitespace">'
      expect(code).toMatchSnapshot()
      expect(code).contains(JSON.stringify(template))
      expect([...ir.template.keys()]).toMatchObject([template])
    })

    test('quoted when value contains >', () => {
      const { code, ir } = compileWithElementTransform(
        `<div data-expr="a>b" />`,
      )

      const template = '<div data-expr="a>b">'
      expect(code).toMatchSnapshot()
      expect(code).contains(JSON.stringify(template))
      expect([...ir.template.keys()]).toMatchObject([template])
    })

    test('quoted when value contains <', () => {
      const { code, ir } = compileWithElementTransform(
        `<div data-expr="a<b" />`,
      )

      const template = '<div data-expr="a<b">'
      expect(code).toMatchSnapshot()
      expect(code).contains(JSON.stringify(template))
      expect([...ir.template.keys()]).toMatchObject([template])
    })

    test('quoted when value contains =', () => {
      const { code, ir } = compileWithElementTransform(
        `<div data-expr="a=b" />`,
      )

      const template = '<div data-expr="a=b">'
      expect(code).toMatchSnapshot()
      expect(code).contains(JSON.stringify(template))
      expect([...ir.template.keys()]).toMatchObject([template])
    })

    test('quoted when value contains single quote', () => {
      const { code, ir } = compileWithElementTransform(`<div title="it's" />`)

      const template = `<div title="it's">`
      expect(code).toMatchSnapshot()
      expect(code).contains(JSON.stringify(template))
      expect([...ir.template.keys()]).toMatchObject([template])
    })

    test('quoted when value contains backtick', () => {
      const { code, ir } = compileWithElementTransform(
        '<div title="foo`bar" />',
      )

      const template = '<div title="foo`bar">'
      expect(code).toMatchSnapshot()
      expect(code).contains(JSON.stringify(template))
      expect([...ir.template.keys()]).toMatchObject([template])
    })

    test('escapes double quotes in value', () => {
      const { code, ir } = compileWithElementTransform(
        `<div title='say "hello"' />`,
      )

      const template = '<div title="say &quot;hello&quot;">'
      expect(code).toMatchSnapshot()
      expect(code).contains(JSON.stringify(template))
      expect([...ir.template.keys()]).toMatchObject([template])
    })

    test('mixed quoting with boolean attribute', () => {
      const { code, ir } = compileWithElementTransform(
        `<div title="has whitespace" inert data-targets="foo>bar" />`,
      )

      const template =
        '<div title="has whitespace" inert data-targets="foo>bar">'
      expect(code).toMatchSnapshot()
      expect(code).contains(JSON.stringify(template))
      expect([...ir.template.keys()]).toMatchObject([template])
    })

    test('space kept after quoted attribute', () => {
      const { code, ir } = compileWithElementTransform(
        `<div title="has whitespace" alt='"contains quotes"' data-targets="foo>bar" />`,
      )

      const template =
        '<div title="has whitespace" alt="&quot;contains quotes&quot;" data-targets="foo>bar">'
      expect(code).toMatchSnapshot()
      expect(code).contains(JSON.stringify(template))
      expect([...ir.template.keys()]).toMatchObject([template])
    })
  })

  describe('character references in static prop values', () => {
    // the parser already resolved the references in the source, and the
    // template string is parsed as html again at runtime, so `&` has to be
    // escaped or the value would be resolved a second time
    test.each([
      // quoted because of the `=` in the query string
      [`<a href="/x?q=1&amp;amp;lang" />`, '<a href="/x?q=1&amp;amp;lang">'],
      [`<div title="&amp;lt;" />`, '<div title=&amp;lt;>'],
      [`<div title="&amp;nbsp;" />`, '<div title=&amp;nbsp;>'],
      [`<div title="&#38;copy;" />`, '<div title=&amp;copy;>'],
      [`<div title="&#38;#60;" />`, '<div title=&amp;#60;>'],
      [`<div title="&amp;amp;lt;" />`, '<div title=&amp;amp;lt;>'],
      [`<div title="&amp;lt" />`, '<div title=&amp;lt>'],
      // an ampersand that starts no reference is escaped all the same
      [`<div title="&amp;nope;" />`, '<div title=&amp;nope;>'],
      [`<div class="a&amp;amp;b" />`, '<div class=a&amp;amp;b>'],
      [`<div data-x=&amp;lt; />`, '<div data-x=&amp;lt;>'],
      // quoted values are escaped the same way
      [`<div title="a &amp;lt; b" />`, '<div title="a &amp;lt; b">'],
      [`<div title='a&amp;lt;"b' />`, '<div title="a&amp;lt;&quot;b">'],
    ])('%j compiles to %j', (source, template) => {
      const { code, ir } = compileWithElementTransform(source)

      expect(code).contains(JSON.stringify(template))
      expect([...ir.template.keys()]).toMatchObject([template])
    })

    test('folded values go through the same escape', () => {
      const { ir } = compileWithElementTransform(
        `<div class="a&amp;amp;b" :class="{ c: true }" />`,
      )

      expect([...ir.template.keys()]).toMatchObject([
        '<div class="a&amp;amp;b c">',
      ])
    })
  })

  describe('leading newline in <pre> and <textarea>', () => {
    // the parser already dropped the first newline per the html spec, so the
    // one left in the ast has to be doubled to survive the template string
    // being parsed as html again at runtime
    test.each([
      ['<pre>\n\nline</pre>', '<pre>\n\nline'],
      ['<pre>\n\n\nline</pre>', '<pre>\n\n\nline'],
      ['<pre>\r\n\r\nline</pre>', '<pre>\n\nline'],
      ['<textarea>\n\nline</textarea>', '<textarea>\n\nline'],
      ['<pre>\n\n<b>text</b></pre>', '<pre>\n\n<b>text'],
      ['<div><pre>\n\nline</pre></div>', '<div><pre>\n\nline'],
      // untouched
      ['<pre>\nline</pre>', '<pre>line'],
      ['<textarea>\nline</textarea>', '<textarea>line'],
      ['<pre>line\n\nmore</pre>', '<pre>line\n\nmore'],
      ['<pre></pre>', '<pre>'],
      ['<div>\n\nline</div>', '<div> line'],
    ])('%j compiles to %j', (source, template) => {
      const { code, ir } = compileWithElementTransform(source)

      expect(code).contains(JSON.stringify(template))
      expect([...ir.template.keys()]).toMatchObject([template])
    })

    test('not applied outside the html namespace', () => {
      // an svg `<pre>` is created in the svg namespace, with its text inserted
      const { ir } = compileWithElementTransform(
        `<svg><pre>\n\nline</pre></svg>`,
      )

      expect([...ir.template.keys()]).toContain(' line')
    })
  })

  describe('props the template string cannot carry', () => {
    test.each([
      // `true-value` / `false-value` are dropped from the ssr output, so a
      // checkbox that only carries them in the template has nothing left to
      // read from after hydration
      [
        '<input type="checkbox" true-value="yes" false-value="no">',
        '<input type=checkbox>',
      ],
      ['<input type="checkbox" :true-value="`0`">', '<input type=checkbox>'],
      [
        '<input type="checkbox" v-bind="{ \'true-value\': \'0\' }">',
        '<input type=checkbox>',
      ],
      // the type is only known at runtime, so it may still be a checkbox
      ['<input :type="type" true-value="yes">', '<input>'],
      ['<input v-bind="attrs" true-value="yes">', '<input>'],
      // `<textarea>` / `<select>` ignore a `value` content attribute
      ['<textarea value="1"></textarea>', '<textarea>'],
      ['<textarea :value="`x`"></textarea>', '<textarea>'],
      ['<select value="b"></select>', '<select>'],
      // untouched
      ['<div true-value="yes"></div>', '<div true-value=yes>'],
      ['<input true-value="yes">', '<input true-value=yes>'],
      [
        '<input type="text" true-value="yes">',
        '<input type=text true-value=yes>',
      ],
      ['<input value="1">', '<input value=1>'],
      ['<option value="1"></option>', '<option value=1>'],
      ['<div value="1"></div>', '<div value=1>'],
    ])('%j keeps the template %j', (source, template) => {
      const { ir } = compileWithElementTransform(source)

      expect([...ir.template.keys()]).toMatchObject([template])
    })
  })

  // #15725
  test('merged listeners are declared ahead of the render effect', () => {
    const { code } = compileWithElementTransform(
      `<div v-bind="attrs" :title="n" :id="n" @click="hit(n)" @focus="hit(n)" @blur="n++" />`,
    )
    expect(code).toMatchSnapshot()
    expect(code).contains(`const _on_click = () => (_ctx.hit(_ctx.n))`)
    expect(code).contains(`const _on_blur = () => (_ctx.n++)`)
    expect(code).contains(
      `{ title: _n, id: _n, onClick: _on_click, onFocus: _on_focus, onBlur: _on_blur }`,
    )
  })

  test('a dynamic event handler is declared ahead of the render effect', () => {
    const { code } = compileWithElementTransform(
      `<div v-bind="attrs" :title="n" :id="n" @click="n++" @[event]="n++" />`,
    )
    expect(code).toMatchSnapshot()
    expect(code).contains(`const _on_event = () => (_ctx.n++)`)
    expect(code).contains(`_onBinding(n0, _ctx.event, _on_event)`)
  })

  test('a declared handler avoids the names cached by the render effect', () => {
    const { code } = compileWithElementTransform(
      `<div v-bind="attrs" :title="on_click" :id="on_click" @click="a()" @click1="b()" />`,
    )
    expect(code).toMatchSnapshot()
    expect(code).contains(`const _on_click = _ctx.on_click`)
    expect(code).contains(`const _on_click1 = () => (_ctx.a())`)
    expect(code).contains(`const _on_click11 = () => (_ctx.b())`)
    expect(code).contains(`onClick: _on_click1, onClick1: _on_click11`)
  })

  test.each(['KeepAlive', 'keep-alive'])(
    '<%s> resolves to the built-in VaporKeepAlive',
    tag => {
      const { code, helpers } = compileWithElementAndSlotTransform(
        `<${tag}><Foo /></${tag}>`,
      )
      expect(code).toContain('_createComponent(_VaporKeepAlive,')
      expect(code).not.toContain(`_createAssetComponent("${tag}"`)
      expect(helpers).toContain('VaporKeepAlive')
    },
  )

  describe('slot-scope component tags', () => {
    test.each([
      ['{ Foo }', 'Foo', '_slotProps0.Foo'],
      ['{ fooBar }', 'foo-bar', '_slotProps0.fooBar'],
      ['{ nested: { Foo: Alias } }', 'Alias', '_slotProps0.nested.Foo'],
      ['slotProps', 'slot-props.Foo', 'slotProps.Foo'],
      ['{ parts }', 'parts.Foo', '_slotProps0.parts.Foo'],
    ])('resolves %s through <%s>', (props, tag, expression) => {
      const { code } = compileWithElementAndSlotTransform(
        `<Comp v-slot="${props}"><${tag} /></Comp>`,
      )
      expect(code).toContain(
        `_createDynamicComponent(() => (${expression}), null, null, 36 /* SLOT_SINGLE_ROOT, SLOT_ROOT */)`,
      )
      expect(code).not.toContain(`_resolveComponent("${tag}")`)
    })

    test('resolves template slot bindings before setup bindings', () => {
      const { code } = compileWithElementAndSlotTransform(
        `<Comp><template #default="{ Foo }"><foo /></template></Comp>`,
        { bindingMetadata: { foo: BindingTypes.SETUP_CONST } },
      )
      expect(code).toContain(
        '_createDynamicComponent(() => (_slotProps0.Foo), null, null, 36 /* SLOT_SINGLE_ROOT, SLOT_ROOT */)',
      )
      expect(code).not.toContain('_createComponent($setup.foo)')
    })

    test('does not leak slot bindings to the component tag or siblings', () => {
      const { code } = compileWithElementAndSlotTransform(
        `<Foo v-slot="{ Foo }"><Foo /></Foo><Foo />`,
      )
      expect(code).toContain(
        '_createDynamicComponent(() => (_slotProps0.Foo), null, null, 36 /* SLOT_SINGLE_ROOT, SLOT_ROOT */)',
      )
      expect(code).toContain('const _component_Foo = _resolveComponent("Foo")')
      expect(
        code.match(/_createComponentWithFallback\(_component_Foo/g),
      ).toHaveLength(2)
    })

    test('respects v-for shadowing and restores the outer slot binding', () => {
      const { code } = compileWithElementAndSlotTransform(
        `<Comp v-slot="{ Foo }"><template v-for="Foo in list"><Foo /></template><Foo /></Comp>`,
      )
      expect(code).toContain('_createDynamicComponent(() => (_slotProps0.Foo)')
      expect(code).toContain('_createComponentWithFallback(_component_Foo)')
    })

    test('resolves slot bindings shadowing v-for aliases', () => {
      const { code } = compileWithElementAndSlotTransform(
        `<div v-for="Foo in list"><Comp v-slot="{ Foo }"><Foo /></Comp></div>`,
      )
      expect(code).toMatch(
        /_createDynamicComponent\(\(\) => \(_slotProps\d+\.Foo\), null, null, 36 \/\* SLOT_SINGLE_ROOT, SLOT_ROOT \*\/\)/,
      )
      expect(code).not.toContain('_resolveComponent("Foo")')
    })

    test.each([
      '<div v-for="Foo in list"><Foo.Bar /></div>',
      '<Comp v-slot="{ Foo }"><div v-for="Foo in list"><Foo.Bar /></div></Comp>',
    ])('keeps setup namespace resolution under v-for: %s', source => {
      const { code } = compileWithElementAndSlotTransform(source, {
        bindingMetadata: { Foo: BindingTypes.SETUP_CONST },
      })
      expect(code).toContain('_createComponent($setup.Foo.Bar)')
      expect(code).not.toMatch(/_createComponent\(_for_item\d+\.value\.Bar\)/)
    })
  })

  describe.each([false, true])('setup lookup order (inline: %s)', inline => {
    test.each([
      [BindingTypes.SETUP_CONST, BindingTypes.SETUP_REACTIVE_CONST],
      [BindingTypes.SETUP_REACTIVE_CONST, BindingTypes.LITERAL_CONST],
      [BindingTypes.LITERAL_CONST, BindingTypes.SETUP_LET],
      [BindingTypes.SETUP_LET, BindingTypes.SETUP_REF],
      [BindingTypes.SETUP_REF, BindingTypes.SETUP_MAYBE_REF],
      [BindingTypes.SETUP_MAYBE_REF, BindingTypes.PROPS],
    ])('prefers %s over %s regardless of spelling', (preferred, other) => {
      const { code, ir } = compileWithElementTransform('<foo-bar />', {
        inline,
        bindingMetadata: { fooBar: other, FooBar: preferred },
      })

      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        tag: 'FooBar',
        asset: false,
      })
      expect(code).toContain('FooBar')
      expect(code).not.toContain('fooBar')
    })

    test('prefers exact and camelized names within the same binding type', () => {
      const { ir } = compileWithElementTransform('<fooBar /><foo-bar />', {
        inline,
        bindingMetadata: {
          fooBar: BindingTypes.SETUP_CONST,
          FooBar: BindingTypes.SETUP_CONST,
        },
      })

      for (const child of ir.block.dynamic.children) {
        expect(child.operation).toMatchObject({ tag: 'fooBar', asset: false })
      }
    })

    test('uses binding priority for namespaced components and directives', () => {
      const { code, ir } = compileWithElementTransform('<foo.Bar v-focus />', {
        inline,
        bindingMetadata: {
          foo: BindingTypes.SETUP_LET,
          Foo: BindingTypes.SETUP_CONST,
          vFocus: BindingTypes.SETUP_LET,
          VFocus: BindingTypes.SETUP_CONST,
        },
      })

      expect(ir.block.dynamic.children[0].operation).toMatchObject({
        tag: 'Foo.Bar',
        asset: false,
      })
      expect(code).toContain('VFocus')
      expect(code).not.toContain('vFocus')
    })
  })

  // #9482
  test('resolve setup component named like a known global', () => {
    const { code } = compileWithElementTransform(`<Number />`, {
      bindingMetadata: { Number: BindingTypes.SETUP_MAYBE_REF },
    })
    expect(code).contains('_createComponent($setup.Number')
  })

  describe('<KeepAlive> children', () => {
    function errors(
      compileTemplate: typeof compile | typeof compileDom,
      template: string,
    ) {
      const onError = vi.fn()
      compileTemplate(template, { onError })
      return onError.mock.calls.map(([{ code, loc }]) => ({ code, loc }))
    }

    test.each([
      // comments are kept in dev, where one makes a second child
      `<KeepAlive><!-- c --><Child v-if="ok" /></KeepAlive>`,
      `<KeepAlive><Child /><!-- c --></KeepAlive>`,
      `<KeepAlive><A /><B /></KeepAlive>`,
      `<KeepAlive><A v-if="a" /><B v-if="b" /></KeepAlive>`,
      `<KeepAlive>text<A /></KeepAlive>`,
      `<keep-alive><A /><B /></keep-alive>`,
    ])('errors on more than one child, as vdom does: %s', template => {
      const vdom = errors(compileDom, template)
      expect(vdom).toMatchObject([
        { code: ErrorCodes.X_KEEP_ALIVE_INVALID_CHILDREN },
      ])
      expect(errors(compile, template)).toEqual(vdom)
    })

    test.each([
      `<KeepAlive><Child /></KeepAlive>`,
      `<KeepAlive><A v-if="ok" /><B v-else /></KeepAlive>`,
      `<KeepAlive><A v-if="ok" /><!-- c --><B v-else /></KeepAlive>`,
      `<KeepAlive><A v-for="i in 2" :key="i" /></KeepAlive>`,
      `<KeepAlive><template v-if="ok"><A /><B /></template></KeepAlive>`,
    ])('accepts a single child, as vdom does: %s', template => {
      expect(errors(compileDom, template)).toEqual([])
      expect(errors(compile, template)).toEqual([])
    })
  })

  test('KeepAlive emits VaporSimpleKeepAlive only when non-root without include/exclude', () => {
    const compileKeepAlive = (src: string) =>
      compile(src, { prefixIdentifiers: true }).code

    // non-root without include/exclude (including :max, v-if, multi-root, parented slot) -> simple variant
    for (const src of [
      `<div><KeepAlive><CompA v-if="ok" /><CompB v-else /></KeepAlive></div>`,
      `<div><keep-alive><component :is="view" /></keep-alive></div>`,
      `<div><KeepAlive :max="2"><component :is="view" /></KeepAlive></div>`,
      `<div><KeepAlive max="5"><CompA /></KeepAlive></div>`,
      `<div><KeepAlive v-if="ok"><CompA /></KeepAlive></div>`,
      `<div /><KeepAlive><CompA /></KeepAlive>`,
      `<Comp><template #default><div><KeepAlive><CompA /></KeepAlive></div></template></Comp>`,
      `<Transition><slot><div><KeepAlive><CompA /></KeepAlive></div></slot></Transition>`,
    ]) {
      const code = compileKeepAlive(src)
      expect(code).toContain('_VaporSimpleKeepAlive')
      expect(code).not.toContain('_VaporKeepAlive')
    }

    // include / exclude / v-bind spread / dynamic attr / single root / direct slot root -> full variant
    for (const src of [
      `<div><KeepAlive include="CompA"><CompA v-if="ok" /></KeepAlive></div>`,
      `<div><KeepAlive :include="inc"><CompA v-if="ok" /></KeepAlive></div>`,
      `<div><KeepAlive exclude="CompB"><CompA v-if="ok" /></KeepAlive></div>`,
      `<div><KeepAlive :exclude="exc"><CompA v-if="ok" /></KeepAlive></div>`,
      `<div><KeepAlive v-bind="obj"><CompA v-if="ok" /></KeepAlive></div>`,
      `<div><KeepAlive :[k]="v"><CompA v-if="ok" /></KeepAlive></div>`,
      `<div><KeepAlive v-model:include="inc"><CompA v-if="ok" /></KeepAlive></div>`,
      `<KeepAlive><CompA v-if="ok" /></KeepAlive>`,
      `<KeepAlive v-if="ok"><CompA /></KeepAlive>`,
      `<Comp><KeepAlive><CompA /></KeepAlive></Comp>`,
      `<Transition><KeepAlive><component :is="view" /></KeepAlive></Transition>`,
      `<Transition><slot><KeepAlive><CompA /></KeepAlive></slot></Transition>`,
    ]) {
      const code = compileKeepAlive(src)
      expect(code).toContain('_VaporKeepAlive')
      expect(code).not.toContain('_VaporSimpleKeepAlive')
    }
  })

  test('uses the simple KeepAlive helper alias when a binding shadows it', () => {
    const { code } = compile(`<div><KeepAlive><CompA /></KeepAlive></div>`, {
      mode: 'module',
      bindingMetadata: {
        _VaporSimpleKeepAlive: BindingTypes.SETUP_CONST,
      },
    })
    expect(code).toContain('VaporSimpleKeepAlive as _VaporSimpleKeepAlive1')
    expect(code).toContain('_createComponent(_VaporSimpleKeepAlive1,')
  })

  test('Teleport emits VaporStaticTeleport only when non-root with static props and no disabled/defer', () => {
    const compileTeleport = (src: string) =>
      compile(src, { prefixIdentifiers: true }).code

    // non-root with static props and no disabled/defer -> static variant
    for (const src of [
      `<div><Teleport to="body"><span>modal</span></Teleport></div>`,
      `<div><teleport to="#modals"><span>modal</span></teleport></div>`,
      `<div><Teleport :to="'body'"><span>modal</span></Teleport></div>`,
      `<div><Teleport to="body" key="k"><span>modal</span></Teleport></div>`,
      `<div><Teleport v-if="ok" to="body"><span>modal</span></Teleport></div>`,
      `<div /><Teleport to="body"><span>modal</span></Teleport>`,
      `<Comp><template #default><div><Teleport to="body"><span>modal</span></Teleport></div></template></Comp>`,
      `<Transition><slot><div><Teleport to="body"><span>modal</span></Teleport></div></slot></Transition>`,
    ]) {
      const code = compileTeleport(src)
      expect(code).toContain('_VaporStaticTeleport')
      expect(code).not.toContain('_VaporTeleport')
    }

    // dynamic :to / disabled / defer / v-bind / dynamic attr / handler / single root / direct slot root -> full variant
    for (const src of [
      `<div><Teleport :to="target"><span>modal</span></Teleport></div>`,
      `<div><Teleport to="body" disabled><span>modal</span></Teleport></div>`,
      `<div><Teleport to="body" :disabled="disabled"><span>modal</span></Teleport></div>`,
      `<div><Teleport to="body" defer><span>modal</span></Teleport></div>`,
      `<div><Teleport to="body" :defer="defer"><span>modal</span></Teleport></div>`,
      `<div><Teleport v-bind="obj"><span>modal</span></Teleport></div>`,
      `<div><Teleport :[k]="v"><span>modal</span></Teleport></div>`,
      `<div><Teleport to="body" @click="fn"><span>modal</span></Teleport></div>`,
      `<div><Teleport to="body" :data-id="id"><span>modal</span></Teleport></div>`,
      `<Teleport to="body"><span>modal</span></Teleport>`,
      `<Teleport v-if="ok" to="body"><span>modal</span></Teleport>`,
      `<Comp><Teleport to="body"><span>modal</span></Teleport></Comp>`,
      `<Transition><slot><Teleport to="body"><span>modal</span></Teleport></slot></Transition>`,
    ]) {
      const code = compileTeleport(src)
      expect(code).toContain('_VaporTeleport')
      expect(code).not.toContain('_VaporStaticTeleport')
    }
  })

  test('uses the static Teleport helper alias when a binding shadows it', () => {
    const { code } = compile(
      `<div><Teleport to="body"><span>modal</span></Teleport></div>`,
      {
        mode: 'module',
        bindingMetadata: {
          _VaporStaticTeleport: BindingTypes.SETUP_CONST,
        },
      },
    )
    expect(code).toContain('VaporStaticTeleport as _VaporStaticTeleport1')
    expect(code).toContain('_createComponent(_VaporStaticTeleport1,')
  })

  test('hoists inline component handler with modifiers in a single const', () => {
    const { code } = compile(`<Child @click.stop="count++" :x="x" />`, {
      prefixIdentifiers: true,
      inline: true,
      bindingMetadata: {
        Child: BindingTypes.SETUP_CONST,
        count: BindingTypes.SETUP_REF,
        x: BindingTypes.SETUP_REF,
      },
    })
    expect(code).toContain(
      `const _on_click = _withModifiers(() => (count.value++), ["stop"])`,
    )
    expect(code).not.toContain('_on_click1')
    expect(code).toContain(`onClick: _on_click`)
  })

  test('emits static props object for unary literals and LITERAL_CONST bindings', () => {
    const { code } = compile(`<Child :tabindex="-1" :size="SIZE" />`, {
      prefixIdentifiers: true,
      inline: true,
      bindingMetadata: {
        Child: BindingTypes.SETUP_CONST,
        SIZE: BindingTypes.LITERAL_CONST,
      },
    })
    expect(code).toContain(`_createComponent(Child, {`)
    expect(code).not.toContain(`() => (`)
  })

  test('attaches dynamic hydration keys on fallback-capable elements only when needed', () => {
    const opts = {
      prefixIdentifiers: true,
      inline: true,
      bindingMetadata: {
        v: BindingTypes.SETUP_REF,
        attrs: BindingTypes.SETUP_REF,
        cls: BindingTypes.SETUP_REF,
      },
    }
    const mixedSpread = compile(
      `<component :is="'select'" :value="v" v-bind="attrs" />`,
      opts,
    )
    expect(mixedSpread.preamble).toContain(`extend as _extend`)
    expect(mixedSpread.preamble).toContain(`const k0 = ["value"]`)
    expect(mixedSpread.code).toContain(`_extend(() => _mergeProps(`)
    expect(mixedSpread.code).toContain(`{ _d: k0 }`)

    const spreadOnly = compile(
      `<component :is="'select'" v-bind="attrs" />`,
      opts,
    )
    expect(spreadOnly.code).not.toContain(`_d:`)

    const staticPlusDynamic = compile(
      `<component :is="'select'" selectedIndex="1" :data-x="v" />`,
      opts,
    )
    expect(staticPlusDynamic.preamble).toContain(`const k0 = ["data-x"]`)
    expect(staticPlusDynamic.code).toContain(`{ _d: k0 }`)

    const staticPlusClassOnly = compile(
      `<component :is="'select'" selectedIndex="1" :class="cls" />`,
      opts,
    )
    expect(staticPlusClassOnly.code).toContain(`{ _d: 0 }`)
  })

  test('does not treat locally shadowed setup constants or globals as static in hydration keys or factory meta', () => {
    const opts = {
      prefixIdentifiers: true,
      inline: true,
      bindingMetadata: {
        Child: BindingTypes.SETUP_CONST,
        SlotComp: BindingTypes.SETUP_CONST,
        id: BindingTypes.LITERAL_CONST,
        tag: BindingTypes.SETUP_REF,
        ids: BindingTypes.SETUP_REF,
        attrs: BindingTypes.SETUP_REF,
        v: BindingTypes.SETUP_REF,
      },
    }

    const fixedOnly = compile(
      `<component v-for="id in ids" :key="id" :is="tag" :value="id" />`,
      opts,
    )
    expect(fixedOnly.code).not.toContain(`_d:`)

    const fixedWithStatic = compile(
      `<component v-for="id in ids" :key="id" :is="tag" name="x" :value="id" />`,
      opts,
    )
    expect(fixedWithStatic.preamble).toContain(`const k0 = ["value"]`)
    expect(fixedWithStatic.code).toContain(`{ _d: k0 }`)

    const mixedSpread = compile(
      `<component v-for="id in ids" :key="id" :is="tag" :value="id" v-bind="attrs" />`,
      opts,
    )
    expect(mixedSpread.preamble).toContain(`const k0 = ["value"]`)
    expect(mixedSpread.code).toContain(`{ _d: k0 }`)

    const compoundExpr = compile(
      `<component v-for="id in ids" :key="id" :is="tag" :data-x="[id]" />`,
      opts,
    )
    expect(compoundExpr.code).not.toContain(`_d:`)

    const shadowedGlobal = compile(
      `<component v-for="Date in ids" :key="Date" :is="tag" :value="Date" />`,
      opts,
    )
    expect(shadowedGlobal.code).not.toContain(`_d:`)

    const plainElementSpread = compile(
      `<select v-for="id in ids" :key="id" :value="id" v-bind="attrs" />`,
      opts,
    )
    expect(plainElementSpread.preamble).toContain(`const k0 = ["value"]`)
    expect(plainElementSpread.code).toContain(`, k0)`)

    const slotKeyMeta = compile(
      `<SlotComp v-slot="{ id }"><Child :key="id" :value="v" /></SlotComp>`,
      opts,
    )
    expect(slotKeyMeta.code).toContain(`_createKeyedFragment(`)
    expect(slotKeyMeta.code).not.toContain(`_extend(`)
    expect(slotKeyMeta.code).not.toContain(`key:`)

    const slotElementKey = compile(
      `<SlotComp v-slot="{ id }"><div :key="id" /></SlotComp>`,
      opts,
    )
    expect(slotElementKey.code).toContain(`_createKeyedFragment(`)
    expect(slotElementKey.code).not.toContain(`_setBlockKey(`)

    const forShadowedKey = compile(
      `<div v-for="id in ids"><Child :key="id" :value="v" /></div>`,
      opts,
    )
    expect(forShadowedKey.code).toContain(`_createKeyedFragment(`)
    expect(forShadowedKey.code).not.toContain(`_extend(`)

    const renamedSlotKey = compile(
      `<SlotComp v-slot="{ id: rowId }"><Child :key="id" :value="v" /></SlotComp>`,
      opts,
    )
    expect(renamedSlotKey.code).not.toContain(`_createKeyedFragment(`)
    expect(renamedSlotKey.code).toContain(`_extend(`)
    expect(renamedSlotKey.code).toContain(`{ key: id }`)
  })
})
