import {
  BindingTypes,
  NodeTypes,
  type RootNode,
  type SourceLocation,
  createSimpleExpression,
  parse,
  toValidAssetId,
} from '@vue/compiler-dom'
import {
  type CodeFragment,
  type CompilerOptions,
  type NodeTransform,
  VaporErrorCodes,
  compile as _compile,
} from '../src'
import { parse as babelParse } from '@babel/parser'
import { traverseFast } from '@babel/types'
import { type RawSourceMap, SourceMapConsumer } from 'source-map-js'
import { expectTypeOf } from 'vitest'

function compile(template: string | RootNode, options: CompilerOptions = {}) {
  let { code } = _compile(template, {
    ...options,
    mode: 'module',
    prefixIdentifiers: true,
  })
  return code
}

describe('compile', () => {
  test('static template', () => {
    const code = compile(
      `<div>
        <p>hello</p>
        <input />
        <span />
      </div>`,
    )
    expect(code).matchSnapshot()
  })

  test('dynamic root', () => {
    const code = compile(`{{ 1 }}{{ 2 }}`)
    expect(code).matchSnapshot()
  })

  test('dynamic root nodes and interpolation', () => {
    const code = compile(
      `<button @click="handleClick" :id="count">{{count}}foo{{count}}foo{{count}} </button>`,
    )
    expect(code).matchSnapshot()
  })

  test('static + dynamic root', () => {
    const code = compile(
      `{{ 1 }}{{ 2 }}3{{ 4 }}{{ 5 }}6{{ 7 }}{{ 8 }}9{{ 'A' }}{{ 'B' }}`,
    )
    expect(code).matchSnapshot()
  })

  test('fragment', () => {
    const code = compile(`<p/><span/><div/>`)
    expect(code).matchSnapshot()
  })

  test('empty literal component slot as text', () => {
    const code = compile(`<Comp>{{ '' }}</Comp>`)
    expect(code).toMatchSnapshot()
  })

  test('bindings', () => {
    const code = compile(`<div>count is {{ count }}.</div>`, {
      bindingMetadata: {
        count: BindingTypes.SETUP_REF,
      },
    })
    expect(code).matchSnapshot()
  })

  describe('directives', () => {
    describe('v-pre', () => {
      test('basic', () => {
        const code = compile(`<div v-pre :id="foo"><Comp/>{{ bar }}</div>\n`, {
          bindingMetadata: {
            foo: BindingTypes.SETUP_REF,
            bar: BindingTypes.SETUP_REF,
          },
        })

        expect(code).toMatchSnapshot()
        expect(code).contains(
          JSON.stringify('<div :id=foo><Comp></Comp>{{ bar }}'),
        )
        expect(code).not.contains('effect')
      })

      test('should not affect siblings after it', () => {
        const code = compile(
          `<div v-pre :id="foo"><Comp/>{{ bar }}</div>\n` +
            `<div :id="foo"><Comp/>{{ bar }}</div>`,
          {
            bindingMetadata: {
              foo: BindingTypes.SETUP_REF,
              bar: BindingTypes.SETUP_REF,
            },
          },
        )

        expect(code).toMatchSnapshot()
      })
    })

    describe('v-cloak', () => {
      test('basic', () => {
        const code = compile(`<div v-cloak>test</div>`)
        expect(code).toMatchSnapshot()
        expect(code).not.contains('v-cloak')
      })
    })

    describe('custom directive', () => {
      test('basic', () => {
        const code = compile(`<div v-example></div>`, {
          bindingMetadata: {
            vExample: BindingTypes.SETUP_CONST,
          },
        })
        expect(code).matchSnapshot()
      })

      test('binding value', () => {
        const code = compile(`<div v-example="msg"></div>`, {
          bindingMetadata: {
            msg: BindingTypes.SETUP_REF,
            vExample: BindingTypes.SETUP_CONST,
          },
        })
        expect(code).matchSnapshot()
      })

      test('object literal binding value', () => {
        const code = compile(
          `<div v-example="{ value: msg, other: 1 }"></div>`,
          {
            bindingMetadata: {
              msg: BindingTypes.SETUP_REF,
              vExample: BindingTypes.SETUP_CONST,
            },
          },
        )
        expect(code).matchSnapshot()
        expect(code).contains('() => ({ value: $setup.msg, other: 1 })')
      })

      test('object literal binding value w/ inline mode', () => {
        const code = compile(`<div v-example="{ value: msg }"></div>`, {
          inline: true,
          bindingMetadata: {
            msg: BindingTypes.SETUP_REF,
            vExample: BindingTypes.SETUP_CONST,
          },
        })
        expect(code).matchSnapshot()
        expect(code).contains('() => ({ value: msg.value })')
      })

      test('static parameters', () => {
        const code = compile(`<div v-example:foo="msg"></div>`, {
          bindingMetadata: {
            msg: BindingTypes.SETUP_REF,
            vExample: BindingTypes.SETUP_CONST,
          },
        })
        expect(code).matchSnapshot()
      })

      test('modifiers', () => {
        const code = compile(`<div v-example.bar="msg"></div>`, {
          bindingMetadata: {
            msg: BindingTypes.SETUP_REF,
            vExample: BindingTypes.SETUP_CONST,
          },
        })
        expect(code).matchSnapshot()
      })

      test('modifiers w/o binding', () => {
        const code = compile(`<div v-example.foo-bar></div>`, {
          bindingMetadata: {
            vExample: BindingTypes.SETUP_CONST,
          },
        })
        expect(code).matchSnapshot()
      })

      test('static parameters and modifiers', () => {
        const code = compile(`<div v-example:foo.bar="msg"></div>`, {
          bindingMetadata: {
            msg: BindingTypes.SETUP_REF,
            vExample: BindingTypes.SETUP_CONST,
          },
        })
        expect(code).matchSnapshot()
      })

      test('dynamic parameters', () => {
        const code = compile(`<div v-example:[foo]="msg"></div>`, {
          bindingMetadata: {
            foo: BindingTypes.SETUP_REF,
            vExample: BindingTypes.SETUP_CONST,
          },
        })
        expect(code).matchSnapshot()
      })
    })
  })

  describe('expression parsing', () => {
    test('interpolation', () => {
      const code = compile(`{{ a + b }}`, {
        inline: true,
        bindingMetadata: {
          a: BindingTypes.SETUP_CONST,
          b: BindingTypes.SETUP_REF,
        },
      })
      expect(code).matchSnapshot()
      expect(code).contains('a + b.value')
    })

    test('v-bind', () => {
      const code = compile(`<div :[key+1]="foo[key+1]()" />`, {
        inline: true,
        bindingMetadata: {
          key: BindingTypes.SETUP_REF,
          foo: BindingTypes.SETUP_MAYBE_REF,
        },
      })
      expect(code).matchSnapshot()
      expect(code).contains('const _key = key.value')
      expect(code).contains('_key+1')
      expect(code).contains(
        '_setDynamicProps(n0, [{ [(_key+1) || ""]: _unref(foo)[_key+1]() }])',
      )
    })

    test('v-on multi statements', () => {
      const code = compile(`<div @click="a++;b++" />`, {
        prefixIdentifiers: true,
      })
      expect(code).matchSnapshot()
    })

    test('v-slot', () => {
      const code = compile(`<Comp #foo="{ a, b }">{{ a + b }}</Comp>`, {
        prefixIdentifiers: true,
      })
      expect(code).matchSnapshot()
    })

    test('v-for', () => {
      const code = compile(`<div v-for="({ a, b }, key, index) of a.b" />`, {
        prefixIdentifiers: true,
      })
      expect(code).matchSnapshot()
    })

    test('keeps member selector source offsets after prefixing', () => {
      const code = compile(
        `<tr
          v-for="row in rows"
          :key="row.id"
          :class="row.id === state.selected ? 'danger' : ''"
        ></tr>`,
      )
      expect(code).matchSnapshot()
      expect(code).contains(
        `const _selector0 = _createSelector(() => _ctx.state.selected)`,
      )
    })

    test('does not mutate cached member expressions on reused AST', () => {
      const ast = parse(
        `<button v-on="{ click: arr[0].click }">{{ arr[0].label }}</button>`,
        { prefixIdentifiers: true },
      )
      const options = {
        bindingMetadata: {
          arr: BindingTypes.SETUP_CONST,
        },
      }

      compile(ast, options)
      expect(JSON.stringify(ast)).not.contains(`arr_0`)
      const code = compile(ast, options)

      expect(code).contains(`const _arr_0 = $setup.arr[0]`)
      expect(code).contains(`_setDynamicEvents(n0, { click: _arr_0.click })`)
      expect(code).contains(`_setText(x0, _toDisplayString(_arr_0.label))`)
      expect(code).not.contains(`$setup.arr_0`)
    })

    test('applies cached member expressions to className specialization', () => {
      const code = compile(
        `<div :class="{ active: arr[0].active }"></div><span>{{ arr[0].label }}</span>`,
        {
          bindingMetadata: {
            arr: BindingTypes.SETUP_CONST,
          },
        },
      )

      expect(code).contains(`const _arr_0 = $setup.arr[0]`)
      expect(code).contains(
        `_setClass(n0, (_arr_0.active) ? "active" : "", false, true)`,
      )
      expect(code).contains(`_setText(x1, _toDisplayString(_arr_0.label))`)
      expect(code).not.contains(`$setup.arr[0].active`)

      const multiCode = compile(
        `<div :class="{ active: arr[0].active, done: arr[0].done }"></div><span>{{ arr[0].label }}</span>`,
        {
          bindingMetadata: {
            arr: BindingTypes.SETUP_CONST,
          },
        },
      )

      expect(multiCode).contains(`const _arr_0 = _arr[0]`)
      expect(multiCode).contains(
        `_setClassName(n0, ((_arr_0.active) ? 1 : 0) | ((_arr_0.done) ? 2 : 0)`,
      )
      expect(multiCode).contains(`_setText(x1, _toDisplayString(_arr_0.label))`)
      expect(multiCode).not.contains(`$setup.arr[0].active`)
    })
  })

  describe('custom directive', () => {
    test('basic', () => {
      const code = compile(`<div v-test v-hello.world />`)
      expect(code).matchSnapshot()
    })

    test('component', () => {
      const code = compile(`
      <Comp v-test>
        <div v-if="true">
          <Bar v-hello.world />
        </div>
      </Comp>
      `)
      expect(code).matchSnapshot()
    })
  })

  describe('execution order', () => {
    test('basic', () => {
      const code = compile(`<div :id="foo">{{ bar }}</div>`)
      expect(code).matchSnapshot()
      expect(code).contains(
        `_setProp(n0, "id", _ctx.foo)
    _setText(x0, _toDisplayString(_ctx.bar))`,
      )
    })

    test('applies custom directives after props, children and v-model', () => {
      const code = compile(
        `<div v-dir :id="foo">{{ bar }}<span v-if="ok" /><Comp /><input v-model="text" /></div>`,
      )
      expect(code).matchSnapshot()
      expect(code).contains(
        `_applyTextModel(n5, () => (_ctx.text), _value => (_ctx.text = _value))
  _withVaporDirectives(n7, [[_directive_dir]])
  return n7`,
      )
    })

    test('flushes previous effects before creating child component', () => {
      const code = compile(`<div>parent: {{ useId() }}</div><Child />`, {
        bindingMetadata: {
          useId: BindingTypes.SETUP_CONST,
        },
      })
      expect(code).matchSnapshot()
      expect(code).contains(
        `_renderEffect(() => _setText(x0, "parent: " + _toDisplayString($setup.useId())))
  const n1 = _createAssetComponent("Child")`,
      )
    })

    test('flushes parent props before creating child component', () => {
      const code = compile(`<div :id="useId()"><Child /></div>`, {
        bindingMetadata: {
          useId: BindingTypes.SETUP_CONST,
        },
      })
      expect(code).contains(
        `_renderEffect(() => _setProp(n1, "id", $setup.useId()))
  _setInsertionState(n1)
  const n0 = _createAssetComponent("Child")`,
      )
      expect(code).matchSnapshot()
    })

    test('does not flush later v-for effects before child component', () => {
      const code = compile(
        `<div v-for="row of rows" :key="row.id">
          <span>{{ selected === row.id ? 'danger' : '' }}</span>
          <Child />
          <span>{{ useId() }}</span>
        </div>`,
        {
          bindingMetadata: {
            useId: BindingTypes.SETUP_CONST,
          },
        },
      )
      expect(code).matchSnapshot()
      expect(code).contains(
        `const n3 = _createComponentWithFallback(_component_Child)
    const x4 = _txt(n4)
    _renderEffect(() => _setText(x4, _toDisplayString($setup.useId())))`,
      )
    })

    describe('setInsertionState', () => {
      test('next, child and nthChild should be above the setInsertionState', () => {
        const code = compile(`
      <div>
        <div />
        <Comp />
        <div />
        <div v-if="true" />
        <div>
          <button :disabled="foo" />
        </div>
      </div>
      `)
        expect(code).toMatchSnapshot()
      })
    })

    test('with v-once', () => {
      const code = compile(
        `<div>
          <span v-once>{{ foo }}</span>
          {{ bar }}<br>
          {{ baz }}
        </div>`,
      )
      expect(code).matchSnapshot()
      expect(code).contains(
        `_setText(n1, " " + _toDisplayString(_ctx.bar))
    _setText(n2, " " + _toDisplayString(_ctx.baz))`,
      )
    })

    test('with insertionState', () => {
      const code = compile(`<div><div><slot /></div><Comp/></div>`)
      expect(code).matchSnapshot()
    })
  })

  describe('gen unique helper alias', () => {
    test('should avoid conflicts with existing variable names', () => {
      const code = compile(`<div>{{ foo }}</div>`, {
        bindingMetadata: {
          _txt: BindingTypes.LITERAL_CONST,
          _txt1: BindingTypes.SETUP_REF,
        },
      })
      expect(code).matchSnapshot()
      expect(code).contains('txt as _txt2')
      expect(code).contains('const x0 = _txt2(n0)')
    })
  })

  describe('gen unique node variables', () => {
    test('should avoid binding conflicts for node vars (n*/x*)', () => {
      const code = compile(`<div>{{ foo }}</div><div>{{ foo }}</div>`, {
        bindingMetadata: {
          n0: BindingTypes.SETUP_REACTIVE_CONST,
          x0: BindingTypes.SETUP_MAYBE_REF,
          n2: BindingTypes.SETUP_REACTIVE_CONST,
          x2: BindingTypes.SETUP_MAYBE_REF,
        },
      })

      expect(code).matchSnapshot()
      expect(code).not.contains('const n0')
      expect(code).not.contains('const x0')
      expect(code).not.contains('const n2')
      expect(code).not.contains('const x2')
      expect(code).contains('const n1 = t0()')
      expect(code).contains('const n3 = t0()')
      expect(code).contains('const x1 = _txt(n1)')
      expect(code).contains('const x3 = _txt(n3)')
    })

    test('should bump old ref var (r*) on conflict', () => {
      const code = compile(
        `<div :ref="bar" /><div :ref="bar" /><div :ref="bar" />`,
        {
          bindingMetadata: {
            r0: BindingTypes.SETUP_REF,
            r2: BindingTypes.SETUP_REF,
            bar: BindingTypes.SETUP_REF,
          },
        },
      )

      expect(code).matchSnapshot()
      expect(code).not.contains('let r0')
      expect(code).not.contains('let r2')
      expect(code).contains('_setTemplateRef(n1, _bar)')
      expect(code).contains('_setTemplateRef(n3, _bar)')
      expect(code).contains('_setTemplateRef(n4, _bar)')
    })

    test('should bump template var (t*) on conflict', () => {
      const code = compile(`<div/><span/><p/>`, {
        bindingMetadata: {
          t0: BindingTypes.SETUP_REF,
          t2: BindingTypes.SETUP_REF,
        },
      })

      expect(code).matchSnapshot()
      expect(code).not.contains('const t0 =')
      expect(code).not.contains('const t2 =')
      expect(code).contains('const t1 = _template("<div>", 2)')
      expect(code).contains('const t3 = _template("<span>", 2)')
      expect(code).contains('const t4 = _template("<p>", 2)')
    })

    test('should bump template var (t*) on a multi-digit conflict', () => {
      const code = compile(
        `<a/><b/><i/><u/>
        <s/><q/><p/><em/>
        <sub/><sup/><span/>`,
        {
          bindingMetadata: {
            t10: BindingTypes.SETUP_REF,
          },
        },
      )

      expect(code).not.contains('const t10 =')
      expect(code).contains('const t9 = _template("<sup>", 2)')
      expect(code).contains('const t11 = _template("<span>", 2)')
    })

    test('should bump placeholder cursor var (p*) on conflict', () => {
      const code = compile(
        `<div>
          <div>x</div>
          <div><span>{{ foo }}</span></div>
          <div><span>{{ foo }}</span></div>
        </div>`,
        {
          bindingMetadata: {
            p0: BindingTypes.SETUP_REF,
            p2: BindingTypes.SETUP_REF,
            foo: BindingTypes.SETUP_REF,
          },
        },
      )

      expect(code).matchSnapshot()
      expect(code).not.contains('let p0 = ')
      expect(code).not.contains('let p2 = ')
      expect(code).contains('let p1 = _next(_child(n2))')
      expect(code).contains('const n0 = _child(p1)')
      expect(code).contains('const n1 = _child((p1 = _next(p1)))')
    })

    test('should not shadow _ctx with cached identifier var', () => {
      const code = compile(
        `<div :id="ctx.a" :title="ctx.b" />
        <div v-for="ctx in list" :id="ctx.a + foo" :title="ctx.b + foo" />`,
        {
          bindingMetadata: {
            ctx: BindingTypes.SETUP_CONST,
            list: BindingTypes.SETUP_REF,
            foo: BindingTypes.SETUP_REF,
          },
        },
      )

      expect(code).not.contains('const _ctx =')
      expect(code).contains('const _ctx1 = $setup.ctx')
      expect(code).contains('const _ctx1 = _for_item0.value')
      expect(code).contains('const _foo = $setup.foo')
    })

    test('should not shadow _setTemplateRef with cached identifier var', () => {
      const code = compile(
        `<div :ref="r" :id="setTemplateRef.a" :title="setTemplateRef.b" />`,
        {
          bindingMetadata: {
            r: BindingTypes.SETUP_REF,
            setTemplateRef: BindingTypes.SETUP_CONST,
          },
        },
      )

      expect(code).contains('const _setTemplateRef1 = $setup.setTemplateRef')
      expect(code).contains('_setTemplateRef(n0, $setup.r)')
    })
  })

  test.each([
    '<div v-memo="[foo]">{{ bar }}</div>',
    '<Comp v-memo="[foo]" :value="bar" />',
    '<div v-if="ok" v-for="item in items" v-memo="[foo]">{{ item }}</div>',
    '<template v-if="ok" v-memo="[foo]"><div>{{ bar }}</div></template>',
    '<Comp><template #default v-memo="[foo]">{{ bar }}</template></Comp>',
    '<slot v-memo="[foo]">fallback</slot>',
  ])('warns and ignores v-memo: %s', source => {
    const onWarn = vi.fn()
    const code = compile(source, { onWarn })

    expect(onWarn).toHaveBeenCalledOnce()
    expect(onWarn.mock.calls[0][0]).toMatchObject({
      code: VaporErrorCodes.X_V_MEMO_NOT_SUPPORTED,
      message: 'v-memo is not supported in Vapor mode and will be ignored.',
      loc: { source: 'v-memo="[foo]"' },
    })
    expect(code).toBe(compile(source.replace(' v-memo="[foo]"', '')))
  })

  test('warns about v-memo with the production compiler', () => {
    __DEV__ = false
    try {
      const onWarn = vi.fn()
      compile('<div v-memo="[]" />', { onWarn })
      expect(onWarn).toHaveBeenCalledOnce()
      expect(onWarn.mock.calls[0][0].message).toBe(
        'v-memo is not supported in Vapor mode and will be ignored.',
      )
    } finally {
      __DEV__ = true
    }
  })

  test.each([
    `<div v-show=""></div>`,
    `<div v-example=""></div>`,
    `<div v-example:foo=""></div>`,
    `<component :is=""></component>`,
  ])('empty expression: %s', template => {
    const code = compile(template, {
      bindingMetadata: {
        vExample: BindingTypes.SETUP_CONST,
      },
    })
    expect(() => babelParse(code, { sourceType: 'module' })).not.toThrow()
    expect(code).contains('() => (void 0)')
  })

  test('empty slot spread is normalized inside its getter', () => {
    const code = compile(`<slot v-bind=""></slot>`)
    expect(() => babelParse(code, { sourceType: 'module' })).not.toThrow()
    expect(code).toContain(
      '() => (_normalizeProps(_guardReactiveProps(void 0)))',
    )
  })

  test.each([
    '<div @vue:mounted="onMounted">{{ bar }}</div>',
    '<input @vue:before-unmount="onMounted" v-model="foo" />',
    '<svg v-for="item in items" @vue:updated="onMounted" />',
  ])('warns and ignores @vue:* lifecycle events on elements: %s', source => {
    const onWarn = vi.fn()
    const code = compile(source, { onWarn })

    expect(onWarn).toHaveBeenCalledOnce()
    expect(onWarn.mock.calls[0][0]).toMatchObject({
      code: VaporErrorCodes.X_VNODE_HOOKS_NOT_SUPPORTED,
      message:
        '@vue:xxx per-element lifecycle events are not supported in Vapor mode and will be ignored.',
      loc: { source: source.match(/@vue:[\w-]+="onMounted"/)![0] },
    })
    expect(code).toBe(compile(source.replace(/ @vue:[\w-]+="onMounted"/, '')))
  })

  test.each([
    '<Comp @vue:mounted="onMounted" />',
    '<component :is="foo" @vue:mounted="onMounted" />',
    '<slot @vue:mounted="onMounted" />',
  ])('keeps @vue:* lifecycle events on non-elements: %s', source => {
    const onWarn = vi.fn()
    const code = compile(source, { onWarn })
    expect(onWarn).not.toHaveBeenCalled()
    expect(code).toContain('onVnodeMounted')
  })

  test('inline: unknown identifiers are read from props', () => {
    const code = compile(`<Foo.Bar :a="foo" :b="$foo" :c="Math.PI" />`, {
      inline: true,
      bindingMetadata: { Foo: BindingTypes.SETUP_CONST },
    })
    expect(code).contains('_createComponent(Foo.Bar, {')
    expect(code).contains('a: () => (__props.foo)')
    expect(code).contains('b: () => ($foo)')
    expect(code).contains('c: () => (Math.PI)')
  })

  describe('user transform resolving asset components', () => {
    const importComponents =
      (tags: string[]): NodeTransform =>
      (node, context) => {
        if (node.type !== NodeTypes.ROOT) return
        return () => {
          for (const tag of tags) {
            if (!context.component.has(tag)) continue
            context.imports.push({
              exp: createSimpleExpression(toValidAssetId(tag, 'component')),
              path: `/components/${tag}.vue`,
            })
            context.component.delete(tag)
          }
        }
      }

    test('single-use root component', () => {
      const code = compile(`<Foo/>`, {
        nodeTransforms: [importComponents(['Foo'])],
      })
      expect(code).matchSnapshot()
      expect(code).contains(`import _component_Foo from '/components/Foo.vue';`)
      expect(code).not.contains('_resolveComponent("Foo")')
      expect(code).not.contains('_createAssetComponent("Foo"')
      expect(code).contains(
        'const n0 = _createComponentWithFallback(_component_Foo, null, null, true)',
      )
    })

    test('component used more than once', () => {
      const code = compile(`<Foo/><div><Foo/></div>`, {
        nodeTransforms: [importComponents(['Foo'])],
      })
      expect(code).matchSnapshot()
      expect(code).contains(`import _component_Foo from '/components/Foo.vue';`)
      expect(code).not.contains('_resolveComponent("Foo")')
      expect(code).not.contains('_createAssetComponent("Foo"')
      expect(code).contains(
        'const n0 = _createComponentWithFallback(_component_Foo)',
      )
      expect(code).contains(
        'const n1 = _createComponentWithFallback(_component_Foo)',
      )
    })

    test('component inside a slot', () => {
      const code = compile(`<Parent><Foo/></Parent>`, {
        nodeTransforms: [importComponents(['Foo'])],
      })
      expect(code).matchSnapshot()
      expect(code).contains(`import _component_Foo from '/components/Foo.vue';`)
      expect(code).not.contains('_resolveComponent("Foo")')
      expect(code).not.contains('_createAssetComponent("Foo"')
      expect(code).contains(
        'const n0 = _createComponentWithFallback(_component_Foo, null, null, 2 /* SLOT */)',
      )
      expect(code).contains('_createAssetComponent("Parent"')
    })

    test('leaves self-referencing component untouched', () => {
      const code = compile(`<Example/><Foo/>`, {
        filename: `/foo/bar/Example.vue?vue&type=template`,
        nodeTransforms: [importComponents(['Foo'])],
      })
      expect(code).matchSnapshot()
      expect(code).contains(`import _component_Foo from '/components/Foo.vue';`)
      expect(code).contains(
        'const n0 = _createAssetComponent("Example", null, null, null, null, true)',
      )
      expect(code).contains(
        'const n1 = _createComponentWithFallback(_component_Foo)',
      )
    })

    test('self-referencing component', () => {
      const code = compile(`<Example/>`, {
        filename: `/foo/bar/Example.vue?vue&type=template`,
        nodeTransforms: [importComponents(['Example__self'])],
      })
      expect(code).matchSnapshot()
      expect(code).contains(
        `import _component_Example__self from '/components/Example__self.vue';`,
      )
      expect(code).not.contains('_resolveComponent("Example"')
      expect(code).not.contains('_createAssetComponent("Example"')
      expect(code).contains(
        'const n0 = _createComponentWithFallback(_component_Example__self, null, null, true)',
      )
    })
  })

  test('source map locates the statements of template nodes', () => {
    const source = `<nav>
  <RouterLink to="/">
    Home
  </RouterLink>
  <Foo />
  <Extra v-if="show" />
  <Bar v-for="i in list" />
  <Keyed
    :key="keyValue"
  />
  <slot><Default /></slot>
</nav>`
    const { code, map } = _compile(source, {
      mode: 'module',
      prefixIdentifiers: true,
      sourceMap: true,
      filename: 'foo.vue',
      bindingMetadata: {
        Foo: BindingTypes.SETUP_CONST,
        Bar: BindingTypes.SETUP_CONST,
        show: BindingTypes.PROPS,
        list: BindingTypes.PROPS,
      },
    })
    const consumer = new SourceMapConsumer(map as RawSourceMap)
    const positionOf = (text: string, token: string) => {
      const lines = text.slice(0, text.indexOf(token)).split('\n')
      return { line: lines.length, column: lines[lines.length - 1].length }
    }
    const expectMapped = (generated: string, original: string) =>
      expect(
        consumer.originalPositionFor(positionOf(code, generated)),
      ).toMatchObject(positionOf(source, original))

    // coverage tools count the initializer of each declaration as a statement
    expectMapped('t1()', '<nav>')
    expectMapped('_createAssetComponent(', '<RouterLink')
    expectMapped('t0()', 'Home')
    expectMapped('_createComponent($setup.Foo', '<Foo')
    // a block and the node it renders stay apart, so a node that never
    // renders keeps a statement of its own
    expectMapped('_createIf(', 'v-if')
    expectMapped('_createComponentWithFallback(', '<Extra')
    expectMapped('_createFor(', 'v-for')
    expectMapped('_createComponent($setup.Bar', '<Bar')
    expectMapped('_createKeyedFragment(', ':key')
    expectMapped('_createComponentWithFallback(_component_Keyed', '<Keyed')
    expectMapped('_createSlot(', '<slot>')

    // Istanbul looks up the last character of the initializer independently.
    const closingTags: Record<string, string> = {
      _createAssetComponent: '</RouterLink>',
      _createIf: 'v-if="show"',
      _createFor: 'v-for="i in list"',
      _createKeyedFragment: ':key="keyValue"',
      _createSlot: '</slot>',
    }
    traverseFast(babelParse(code, { sourceType: 'module' }), node => {
      if (node.type !== 'CallExpression' || node.callee.type !== 'Identifier')
        return
      const end = closingTags[node.callee.name]
      if (!end) return
      const expected = positionOf(source, end)
      expect(
        consumer.originalPositionFor({
          line: node.loc!.end.line,
          column: node.loc!.end.column - 1,
        }),
      ).toMatchObject({
        line: expected.line,
        column: expected.column + end.length,
      })
    })
    // a component tag binding has no location of its own: it stays within
    // its element instead of mapping to the start of the file
    expect(
      consumer.originalPositionFor(positionOf(code, '$setup.Foo')),
    ).toMatchObject({ line: positionOf(source, '<Foo').line })
  })

  test.each([
    ['<A v-if="a" />\n<B v-else-if="b" />', '_createIf', 1, 1, 11],
    ['<div>\n  <slot\n    name="foo"\n  />\n</div>', '_createSlot', 1, 4, 4],
  ])(
    'maps the closing call in %s',
    (source, helper, callIndex, line, column) => {
      const { code, map } = _compile(source, {
        mode: 'module',
        sourceMap: true,
      })
      const consumer = new SourceMapConsumer(map as RawSourceMap)
      const ends: Array<{ line: number; column: number }> = []
      traverseFast(babelParse(code, { sourceType: 'module' }), node => {
        if (
          node.type === 'CallExpression' &&
          node.callee.type === 'Identifier' &&
          node.callee.name === helper
        ) {
          const { line, column } = node.loc!.end
          ends.push({ line, column: column - 1 })
        }
      })
      expect(consumer.originalPositionFor(ends[callIndex - 1])).toMatchObject({
        line,
        column,
      })
    },
  )

  test('maps a v-else-if branch before a multiline condition', () => {
    const { code, map } = _compile(
      `<A v-if="a" />
<B v-else-if="
  b &&
  c
" />`,
      { mode: 'module', prefixIdentifiers: true, sourceMap: true },
    )
    const lines = code.split('\n')
    const line = lines.findIndex(line => line.trimStart().startsWith(': ('))
    expect(line).toBeGreaterThanOrEqual(0)
    const consumer = new SourceMapConsumer(map as RawSourceMap)
    expect(
      consumer.originalPositionFor({
        line: line + 1,
        column: lines[line].indexOf(': ('),
      }),
    ).toMatchObject({ line: 2, column: 3 })
  })

  test('maps both boundaries of a component initializer without props', () => {
    const { code, map } = _compile('<RaceList\n/>', {
      mode: 'module',
      sourceMap: true,
      filename: 'Example.vue',
    })
    const consumer = new SourceMapConsumer(map as RawSourceMap)
    // Coverage counts the initializer, whose only mappings come from the tag.
    expect.assertions(2)
    traverseFast(babelParse(code, { sourceType: 'module' }), node => {
      if (
        node.type !== 'CallExpression' ||
        node.callee.type !== 'Identifier' ||
        node.callee.name !== '_createAssetComponent'
      )
        return
      const { start, end } = node.loc!
      expect(consumer.originalPositionFor(start)).toMatchObject({
        source: 'Example.vue',
        line: 1,
        column: 0,
      })
      expect(
        consumer.originalPositionFor({
          line: end.line,
          column: end.column - 1,
        }),
      ).toMatchObject({ source: 'Example.vue', line: 2, column: 2 })
    })
  })

  test('keeps SourceLocation on the public CodeFragment type', () => {
    type Mapped = Extract<CodeFragment, [string, number, ...unknown[]]>
    expectTypeOf<Mapped[2]>().toEqualTypeOf<SourceLocation | undefined>()
  })

  test('passes bare template factory for pure static blocks and guards slot edge cases', () => {
    // static v-if / v-else, slot fallback, and keyed fragment
    const staticIfElse = compile(`<div v-if="ok">a</div><p v-else>b</p>`)
    expect(staticIfElse).toContain('const _if = _i => (_i ? t1() : t0())')
    expect(staticIfElse).toContain('_createIf(() => (_ctx.ok) ? 0 : 1, _if,')
    expect(compile(`<slot><span>fallback</span></slot>`)).toContain(
      '_createSlot("default", null, t0)',
    )
    expect(compile(`<div :key="k">x</div>`)).toContain(
      '_createKeyedFragment(() => (_ctx.k), t0)',
    )

    // distinct named static slots use bare tN; duplicate template on same component wraps the second
    const distinctSlots = compile(
      `<Card><template #a><span>1</span></template><template #b><p>2</p></template></Card>`,
    )
    expect(distinctSlots).toContain('"a": t0')
    expect(distinctSlots).toContain('"b": t1')

    const dupSlots = compile(
      `<Card><template #a><span>1</span></template><template #b><span>1</span></template></Card>`,
    )
    expect(dupSlots).toContain('"a": t0,')
    expect(dupSlots).toContain('"b": () => {')

    // dynamic slot does not reuse bare tN
    const dynSlot = compile(
      `<Card><template v-if="ok" #a><span>1</span></template></Card>`,
    )
    expect(dynSlot).not.toContain('= t0)')
  })

  test('maps each use of a shared template factory to its own branch', () => {
    const source = `<input v-if="ok" />\n<input v-else />`
    const options = {
      prefixIdentifiers: true,
      sourceMap: true,
    }
    // Dev builds keep the wrapper for coverage.
    expect(compile(source, options)).toContain(
      'if (_i === 0) {\n      const n2 = t0()',
    )

    const { code, map } = _compile(source, { ...options, isProd: true })
    expect(code).toContain('_i => (_i ? t0() : t0()),')
    const consumer = new SourceMapConsumer(map as RawSourceMap)
    const lines = code.split('\n')
    const line = lines.findIndex(line => line.includes('_createIf('))
    const columns = [lines[line].indexOf('t0'), lines[line].lastIndexOf('t0')]
    expect(
      columns.map(column =>
        consumer.originalPositionFor({ line: line + 1, column }),
      ),
    ).toMatchObject([
      { line: 2, column: 0 },
      { line: 1, column: 0 },
    ])
  })

  test.each([
    '<slot :onClick="track(), handler" />',
    '<slot @click="handler" :value="track(), value" />',
  ])(
    'preserves sequence expressions in slot props with listeners: %s',
    template => {
      const code = compile(template)
      expect(() => babelParse(code, { sourceType: 'module' })).not.toThrow()
    },
  )

  test('keeps slot prop sequences grouped without prefixIdentifiers', () => {
    const { code } = _compile(
      '<slot :onClick="track(), handler" class="base" :class="track(), cls" />',
    )
    expect(code).toContain('onClick: () => (track(), handler)')
    expect(code).toContain('_normalizeClass(["base", (track(), cls)])')
  })

  test.each([true, false])(
    'accepts a trailing semicolon on a component arrow listener (inline: %s)',
    inline => {
      const code = compile('<Comp @click="e => save(e);" />', { inline })
      expect(() =>
        babelParse(code, {
          sourceType: 'module',
          allowReturnOutsideFunction: inline,
        }),
      ).not.toThrow()
    },
  )

  test('keeps a static slot listener on the fixed-key path', () => {
    const code = compile('<slot @save="save()" />')
    expect(code).toContain('_createSlotProps(')
    expect(code).not.toContain('_createDynamicSlotProps')
  })
})
